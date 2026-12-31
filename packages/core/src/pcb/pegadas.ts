import type { Componente, PinoComponente, Placa } from '../catalogo.ts';
import type { ItemProjeto } from '../projeto.ts';

/** Medidas em milímetros, com origem no centro da peça e y para baixo, como no KiCad. */
export interface Ret { x: number; y: number; w: number; h: number }
export interface Ilha { pino: string; x: number; y: number; diametro: number; furo: number; quadrada: boolean }
export interface Pegada {
  nome: string; descricao: string;
  ilhas: Ilha[];
  /** Contorno do corpo, desenhado na serigrafia. */
  corpo: Ret;
  /** Espaço que nenhuma outra peça pode ocupar. */
  areas: Ret[];
  /** Nome de cada pino junto do conector. */
  legendas: { texto: string; x: number; y: number }[];
  marcas: [number, number, number, number][];
  /** Altura acima da face da placa. */
  altura: number;
}
export type Conexao = 'placa' | 'fios';

const PASSO = 2.54, PASSO_BORNE = 5.08, FOLGA_AREA = 0.75;
export const crescer = (r: Ret, m: number): Ret => ({ x: r.x - m, y: r.y - m, w: r.w + 2 * m, h: r.h + 2 * m });
export function envolver(rs: Ret[]): Ret {
  const x = Math.min(...rs.map((r) => r.x)), y = Math.min(...rs.map((r) => r.y));
  return { x, y, w: Math.max(...rs.map((r) => r.x + r.w)) - x, h: Math.max(...rs.map((r) => r.y + r.h)) - y };
}
export const seTocam = (a: Ret, b: Ret) => a.x < b.x + b.w - 1e-6 && b.x < a.x + a.w - 1e-6 && a.y < b.y + b.h - 1e-6 && b.y < a.y + a.h - 1e-6;
const centrado = (w: number, h: number): Ret => ({ x: -w / 2, y: -h / 2, w, h });
const daIlha = (i: Ilha): Ret => ({ x: i.x - i.diametro / 2, y: i.y - i.diametro / 2, w: i.diametro, h: i.diametro });

/** Pinos por onde passa a corrente da carga: vão em borne de parafuso, e não em barra de pinos. */
function emBorne(c: Componente, p: PinoComponente): boolean {
  return p.tipo === 'potencia' || ['motor', 'bateria', 'fonte'].includes(c.forma) || ((c.corrente?.maximaMa ?? 0) >= 1000 && (p.tipo === 'gnd' || p.tipo === 'alimentacao'));
}
/** Peças que ficam melhor longe da placa: fora da caixa ou na tampa. */
export const conexaoPadrao = (c: Componente): Conexao => (c.fisico?.encaixe === 'fora' || ['oled', 'lcd', 'ultrassom'].includes(c.forma) ? 'fios' : 'placa');

function linha(pinos: string[], passo: number, x0: number, y: number, diametro: number, furo: number): Ilha[] {
  return pinos.map((pino, i) => ({ pino, x: x0 + i * passo, y, diametro, furo, quadrada: i === 0 }));
}
function centralizar(p: Omit<Pegada, 'areas'> & { areas?: Ret[] }): Pegada {
  const areas = p.areas ?? [crescer(envolver([p.corpo, ...p.ilhas.map(daIlha)]), FOLGA_AREA)], t = envolver(areas), dx = -(t.x + t.w / 2), dy = -(t.y + t.h / 2);
  const m = (r: Ret) => ({ ...r, x: r.x + dx, y: r.y + dy });
  return { ...p, ilhas: p.ilhas.map((i) => ({ ...i, x: i.x + dx, y: i.y + dy })), corpo: m(p.corpo), areas: areas.map(m), legendas: p.legendas.map((l) => ({ ...l, x: l.x + dx, y: l.y + dy })), marcas: p.marcas.map(([a, b, c, d]) => [a + dx, b + dy, c + dx, d + dy]) };
}

/** Conector para uma peça ligada por fios. Os terminais ficam junto da borda de baixo, e os nomes, para dentro. */
function conector(nomes: { sinal: string[]; borne: string[] }, nome: string, descricao: string): Pegada {
  const s = linha(nomes.sinal, PASSO, 0, 0, 1.7, 1), fimSinal = nomes.sinal.length ? (nomes.sinal.length - 1) * PASSO + 1.3 : 0;
  const x0 = nomes.sinal.length ? fimSinal + 4 : 0, b = linha(nomes.borne, PASSO_BORNE, x0, 0, 2.6, 1.3), corpos: Ret[] = [];
  if (s.length) corpos.push({ x: -1.27, y: -1.27, w: s.length * PASSO, h: PASSO });
  if (b.length) corpos.push({ x: x0 - 2.54, y: -4, w: b.length * PASSO_BORNE, h: 8 });
  const corpo = envolver(corpos), ilhas = [...s, ...b], topo = b.length ? -4 : -1.27;
  const maior = Math.max(...ilhas.map((i) => i.pino.length)) * 0.8 + 0.6;
  return centralizar({
    nome, descricao, ilhas, corpo, altura: s.length ? 16 : 12, marcas: s.length && b.length ? [[fimSinal, corpo.y, fimSinal, corpo.y + corpo.h], [x0 - 2.54, corpo.y, x0 - 2.54, corpo.y + corpo.h]] : [],
    legendas: ilhas.map((i) => ({ texto: i.pino, x: i.x, y: topo - 0.3 - maior / 2 })),
    areas: [crescer({ x: corpo.x, y: topo - maior, w: corpo.w, h: corpo.y + corpo.h - topo + maior }, FOLGA_AREA)],
  });
}

export function pegadaDaPeca(item: ItemProjeto, c: Componente, conexao: Conexao, ligados: Set<string>): Pegada {
  const pinos = c.pinos.filter((p) => p.tipo !== 'nc' || conexao === 'placa'), borne = pinos.filter((p) => emBorne(c, p));
  if (conexao === 'fios') {
    const usados = pinos.filter((p) => ligados.has(p.id));
    const nomes = { sinal: usados.filter((p) => !borne.includes(p)).map((p) => p.id), borne: usados.filter((p) => borne.includes(p)).map((p) => p.id) };
    return conector(nomes, `Conector_${c.id}_${usados.map((p) => p.id.replace(/[^A-Za-z0-9]/g, (x) => ({ '+': 'P', '-': 'N' })[x] ?? '_')).join('_')}`, `Conector para ${c.nome}, ligado por fios`);
  }
  const [w, d, altura] = c.fisico!.corpoMm, nome = c.id, descricao = c.nome, sem = { legendas: [], marcas: [] as Pegada['marcas'] };
  if (c.fisico!.encaixe === 'flexivel') {
    const [a, b] = pinos as [PinoComponente, PinoComponente], furo = c.forma === 'diodo' ? 1 : 0.8;
    return centralizar({ nome, descricao, ilhas: linha([a.id, b.id], 10.16, -5.08, 0, 1.8, furo), corpo: centrado(w, d), altura: 3, legendas: [], marcas: [[-3.9, 0, -w / 2, 0], [w / 2, 0, 3.9, 0], ...(c.forma === 'diodo' ? [[w / 2 - 0.9, -d / 2, w / 2 - 0.9, d / 2]] as Pegada['marcas'] : [])] });
  }
  if (c.forma === 'botao') {
    // Botão de 6 × 6 mm: os dois terminais de cada lado comprido são o mesmo contato.
    const par = (pino: string, y: number, q: boolean): Ilha[] => [-3.25, 3.25].map((x, i) => ({ pino, x, y, diametro: 1.9, furo: 1, quadrada: q && i === 0 }));
    return centralizar({ nome, descricao, ilhas: [...par(pinos[0]!.id, -2.25, true), ...par(pinos[1]!.id, 2.25, false)], corpo: centrado(6, 6), altura, ...sem });
  }
  // Módulos em pé, em barra de pinos. O que leva corrente alta sai por um borne à parte, na frente.
  const barra = pinos.filter((p) => !borne.includes(p)), passo = c.fisico!.passo * PASSO, meio = ((barra.length - 1) * passo) / 2;
  const grosso = c.forma === 'to220', ilhas = linha(barra.map((p) => p.id), passo, -meio, 0, grosso ? 1.8 : 1.7, grosso ? 1.1 : 1), corpo = centrado(w, d);
  if (!borne.length || grosso) return centralizar({ nome, descricao, ilhas: grosso ? linha(pinos.map((p) => p.id), passo, -((pinos.length - 1) * passo) / 2, 0, 1.8, 1.1) : ilhas, corpo, altura: altura + (c.forma === 'led' || c.forma === 'led-rgb' ? 1 : 0), ...sem });
  const yb = d / 2 + 5.5, bs = linha(borne.map((p) => p.id), PASSO_BORNE, -((borne.length - 1) * PASSO_BORNE) / 2, yb, 2.6, 1.3), cb: Ret = { x: -(borne.length * PASSO_BORNE) / 2, y: yb - 4, w: borne.length * PASSO_BORNE, h: 8 };
  return centralizar({ nome, descricao, ilhas: [...ilhas, ...bs], corpo: envolver([corpo, cb]), altura, legendas: [], marcas: [[cb.x, cb.y, cb.x + cb.w, cb.y]] });
}

/** Posição de cada pino do Uno ao longo da placa, contada do pino NC. O vão entre D7 e D8 não é múltiplo de 2,54 mm. */
const UNO = { esq: [0, 2.54, 5.08, 7.62, 10.16, 12.7, 15.24, 17.78, 22.86, 25.4, 27.94, 30.48, 33.02, 35.56], dir: [-9.14, -6.6, -4.06, -1.52, 1.02, 3.56, 6.1, 8.64, 11.18, 13.72, 17.78, 20.32, 22.86, 25.4, 27.94, 30.48, 33.02, 35.56] };
export const ehEscudo = (p: Placa) => p.id === 'arduino-uno';
/** Altura do soquete em que a placa controladora é encaixada. */
export const SOQUETE_MM = 8.5;
export const fileirasDe = (p: Placa) => (ehEscudo(p) ? 48.26 : p.fileirasMm ?? (p.entreFileiras ?? Math.round(p.dimensoesMm.largura / PASSO) - 1) * PASSO);

/** Controladora vista de cima, com o USB para cima quando ladoUsb é "topo". O Uno fica por baixo: a PCB encaixa sobre ele. */
export function pegadaDaPlaca(p: Placa, fileirasMm: number | null): Pegada {
  const entre = ehEscudo(p) ? 48.26 : fileirasMm ?? fileirasDe(p), { largura, comprimento } = p.dimensoesMm;
  const ilhas = (['esq', 'dir'] as const).flatMap((lado) => {
    const lista = p.pinos.filter((x) => x.lado === lado);
    return lista.map((x, i): Ilha => ({ pino: x.id, x: lado === 'esq' ? -entre / 2 : entre / 2, y: ehEscudo(p) ? UNO[lado][i]! - 6.35 : (i - (lista.length - 1) / 2) * PASSO, diametro: 1.7, furo: 1, quadrada: i === 0 && lado === 'esq' }));
  });
  const corpo = centrado(Math.max(largura, entre + PASSO), comprimento);
  // Sob o conector USB e o de energia do Uno não pode haver terminais: eles são altos.
  const areas = ehEscudo(p) ? [{ x: -26.7, y: -34.3, w: 53.4, h: 18.5 }, ...[-entre / 2, entre / 2].map((x) => { const ys = ilhas.filter((i) => i.x === x).map((i) => i.y), y = Math.min(...ys) - 1.5; return { x: x - 1.5, y, w: 3, h: Math.max(...ys) + 1.5 - y }; })] : [crescer(corpo, 0.5)];
  return { nome: p.id, descricao: `${p.nome}, ${ehEscudo(p) ? 'por baixo, em barras de pinos longas' : 'em barras de soquete fêmea'}`, ilhas, corpo, areas, legendas: [], marcas: [], altura: ehEscudo(p) ? 3 : SOQUETE_MM + 6 };
}
