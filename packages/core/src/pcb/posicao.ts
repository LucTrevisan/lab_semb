import type { Componente, Placa } from '../catalogo.ts';
import { calcularRedes, PLACA, type BaseCatalogo, type Sinal } from '../ligacoes.ts';
import type { ConteudoProjeto, ItemProjeto } from '../projeto.ts';
import { conexaoPadrao, crescer, ehEscudo, envolver, pegadaDaPeca, pegadaDaPlaca, seTocam, type Conexao, type Pegada, type Ret } from './pegadas.ts';

export type Giro = 0 | 90 | 180 | 270;
export interface PecaPcb { id: string; ref: string; valor: string; pegada: Pegada; x: number; y: number; giro: Giro; conexao: Conexao; componente: Componente | null; item: ItemProjeto | null }
export interface RedePcb { nome: string; sinal: Sinal; larga: boolean; ilhas: { peca: number; ilha: number }[] }
export interface Pcb {
  largura: number; altura: number;
  pecas: PecaPcb[]; redes: RedePcb[];
  /** Furos de fixação, sem metal. */
  furos: { x: number; y: number; d: number }[];
  /** Peças que não vão para a placa, com o motivo. */
  ausentes: { ref: string; motivo: string }[];
  placa: Placa;
  camadas: 1 | 2; trilha: number; trilhaLarga: number; folga: number;
}
export const FURO_M3 = 3.2, RECUO_FURO = 3.8, BORDA = 0.5;
const GRADE = 1.27, MARGEM = 1.5;

/** Gira no sentido anti-horário, como o KiCad, com y para baixo. */
export const girar = (x: number, y: number, g: Giro): [number, number] => (g === 0 ? [x, y] : g === 90 ? [y, -x] : g === 180 ? [-x, -y] : [-y, x]);
export function noLugar(r: Ret, p: { x: number; y: number; giro: Giro }): Ret {
  const [a, b] = [girar(r.x, r.y, p.giro), girar(r.x + r.w, r.y + r.h, p.giro)];
  return { x: p.x + Math.min(a[0], b[0]), y: p.y + Math.min(a[1], b[1]), w: Math.abs(a[0] - b[0]), h: Math.abs(a[1] - b[1]) };
}
export function centroDaIlha(p: PecaPcb, i: number): [number, number] { const k = p.pegada.ilhas[i]!, [x, y] = girar(k.x, k.y, p.giro); return [p.x + x, p.y + y]; }
export const areasDe = (p: PecaPcb) => p.pegada.areas.map((r) => noLugar(r, p));
const centrosFuros = (w: number, h: number) => [[RECUO_FURO, RECUO_FURO], [w - RECUO_FURO, RECUO_FURO], [RECUO_FURO, h - RECUO_FURO], [w - RECUO_FURO, h - RECUO_FURO]] as const;
const areaDoFuro = ([x, y]: readonly [number, number]): Ret => ({ x: x - RECUO_FURO, y: y - RECUO_FURO, w: 2 * RECUO_FURO, h: 2 * RECUO_FURO });

export type ResultadoPcb = { ok: true; pcb: Pcb } | { ok: false; motivo: string };

/** Monta a placa a partir das redes do projeto. Quem o usuário não moveu é posicionado automaticamente. */
export function montarPcb(c: ConteudoProjeto, cat: BaseCatalogo): ResultadoPcb {
  const placa = cat.placas.find((p) => p.id === c.placaId);
  if (!placa) return { ok: false, motivo: 'Escolha a placa controladora em Componentes.' };
  if (!c.ligacoes.length) return { ok: false, motivo: 'Faça as ligações antes: a placa de circuito é derivada delas.' };
  const op = c.pcb, redes = calcularRedes(c, cat), ligados = new Map<string, Set<string>>();
  for (const p of redes.flatMap((r) => r.pontas)) ligados.set(p.item, (ligados.get(p.item) ?? new Set()).add(p.pino));

  const ausentes: Pcb['ausentes'] = [], pecas: PecaPcb[] = [];
  pecas.push({ id: PLACA, ref: 'A1', valor: placa.nome, pegada: pegadaDaPlaca(placa, op.fileirasMm), x: 0, y: 0, giro: 0, conexao: 'placa', componente: null, item: null });
  for (const item of c.itens) {
    const k = cat.componentes.find((x) => x.id === item.componenteId);
    if (!k) { ausentes.push({ ref: item.ref, motivo: 'fora do catálogo' }); continue; }
    if (!k.pinos.length) { ausentes.push({ ref: item.ref, motivo: 'só serve para a montagem em protoboard' }); continue; }
    if (!ligados.has(item.id)) { ausentes.push({ ref: item.ref, motivo: 'sem ligações' }); continue; }
    const conexao = op.conexoes[item.id] === 'placa' && k.fisico!.encaixe === 'fora' ? 'fios' : op.conexoes[item.id] ?? conexaoPadrao(k);
    pecas.push({ id: item.id, ref: item.ref, valor: item.parametros.valor ?? k.nome, pegada: pegadaDaPeca(item, k, conexao, ligados.get(item.id)!), x: 0, y: 0, giro: 0, conexao, componente: k, item });
  }
  const indice = new Map(pecas.map((p, i) => [p.id, i])), nomes = new Set<string>();
  const redesPcb: RedePcb[] = redes.flatMap((r) => {
    const ilhas = r.pontas.flatMap((p) => { const i = indice.get(p.item); return i === undefined ? [] : pecas[i]!.pegada.ilhas.flatMap((k, n) => (k.pino === p.pino ? [{ peca: i, ilha: n }] : [])); });
    if (!ilhas.length) return [];
    let nome = r.nome.replace(/^Placa\./, '').replace(/[^\p{L}\p{N}+._()-]/gu, '_');
    for (let n = 2; nomes.has(nome); n++) nome = `${nome.replace(/#\d+$/, '')}#${n}`;
    nomes.add(nome);
    return [{ nome, sinal: r.sinal, larga: ['alimentacao', 'gnd', 'potencia'].includes(r.sinal), ilhas }];
  });

  const daIlha = new Map(redesPcb.flatMap((r, n) => r.ilhas.map((k) => [`${k.peca}:${k.ilha}`, n] as const)));
  const postas = new Set<number>();
  const fixar = (i: number, x: number, y: number, giro: Giro) => { Object.assign(pecas[i]!, { x, y, giro }); postas.add(i); };
  pecas.forEach((p, i) => { const s = op.posicoes[p.id]; if (s) fixar(i, s.x, s.y, s.giro); });
  const manual = postas.size > 0;
  const g0: Giro = placa.ladoUsb === 'topo' ? 90 : 270;
  // O USB fica na borda esquerda.
  if (!postas.has(0)) { const r = noLugar(pecas[0]!.pegada.corpo, { x: 0, y: 0, giro: g0 }); fixar(0, -r.x, 0, g0); }

  const furosUsuario = manual && op.largura && op.altura && op.furosFixacao ? centrosFuros(op.largura, op.altura).map(areaDoFuro) : [];
  const livre = (i: number, x: number, y: number, giro: Giro, margem: number) => {
    const minhas = pecas[i]!.pegada.areas.map((r) => crescer(noLugar(r, { x, y, giro }), margem));
    return !furosUsuario.some((f) => minhas.some((m) => seTocam(m, f))) && [...postas].every((j) => !areasDe(pecas[j]!).some((r) => minhas.some((m) => seTocam(m, r))));
  };
  /** Comprimento aproximado das trilhas até as peças já posicionadas. */
  const fios = (i: number, x: number, y: number, giro: Giro) => {
    let soma = 0;
    pecas[i]!.pegada.ilhas.forEach((k, n) => {
      const r = daIlha.get(`${i}:${n}`);
      if (r === undefined) return;
      const [dx, dy] = girar(k.x, k.y, giro);
      let melhor = Infinity;
      for (const q of redesPcb[r]!.ilhas) if (postas.has(q.peca) && q.peca !== i) { const [a, b] = centroDaIlha(pecas[q.peca]!, q.ilha); melhor = Math.min(melhor, Math.abs(a - x - dx) + Math.abs(b - y - dy)); }
      if (melhor < Infinity) soma += melhor * (redesPcb[r]!.sinal === 'gnd' ? 0.4 : 1);
    });
    return soma;
  };
  const limites = () => envolver([...postas].flatMap((j) => areasDe(pecas[j]!)));
  const x0 = ehEscudo(placa) ? 0 : MARGEM;
  const grade = (v: number) => Math.round(v / GRADE) * GRADE;

  const area = (i: number) => envolver(pecas[i]!.pegada.areas), restam = pecas.map((_, i) => i).filter((i) => !postas.has(i));
  const nas = restam.filter((i) => pecas[i]!.conexao === 'placa').sort((a, b) => area(b).w * area(b).h - area(a).w * area(a).h || a - b), conectores = restam.filter((i) => pecas[i]!.conexao === 'fios');
  for (const i of nas) {
    const b = limites(), alcance = 45;
    let melhor: { custo: number; x: number; y: number; giro: Giro } | null = null;
    for (const giro of [0, 90, 180, 270] as const) {
      const r = noLugar(area(i), { x: 0, y: 0, giro });
      for (let x = grade(x0 - r.x + GRADE); x < b.x + b.w + alcance; x += GRADE) for (let y = grade(b.y - alcance); y < b.y + b.h + alcance; y += GRADE) {
        const n = envolver([b, { ...r, x: r.x + x, y: r.y + y }]);
        const custo = fios(i, x, y, giro) + (n.w - b.w) * 1.5 + (n.h - b.h) * 1.5 + Math.max(0, n.w * n.h - b.w * b.h) * 0.02;
        if ((!melhor || custo < melhor.custo - 1e-6) && livre(i, x, y, giro, MARGEM)) melhor = { custo, x, y, giro };
      }
    }
    if (melhor) fixar(i, melhor.x, melhor.y, melhor.giro);
  }
  // Conectores na borda: embaixo, em cima ou à direita.
  const miolo = limites();
  for (const i of conectores.sort((a, b) => area(b).w - area(a).w || a - b)) {
    const b = limites();
    let melhor: { custo: number; x: number; y: number; giro: Giro } | null = null;
    for (const giro of [0, 180, 90] as const) {
      const r = noLugar(area(i), { x: 0, y: 0, giro });
      const testar = (x: number, y: number) => { const n = envolver([b, { ...r, x: r.x + x, y: r.y + y }]), custo = fios(i, x, y, giro) + (n.w - b.w + n.h - b.h) * 3; if ((!melhor || custo < melhor.custo - 1e-6) && livre(i, x, y, giro, MARGEM)) melhor = { custo, x, y, giro }; };
      if (giro === 90) for (let y = grade(miolo.y - 30); y < miolo.y + miolo.h + 30; y += GRADE) testar(grade(miolo.x + miolo.w + MARGEM - r.x + GRADE), y);
      else for (let x = grade(x0 - r.x + GRADE); x < b.x + b.w + 60; x += GRADE) testar(x, grade(giro === 0 ? miolo.y + miolo.h + MARGEM - r.y + GRADE : miolo.y - MARGEM - r.y - r.h - GRADE));
    }
    const m = melhor as { x: number; y: number; giro: Giro } | null;
    if (m) fixar(i, m.x, m.y, m.giro);
  }

  let largura = op.largura ?? 0, altura = op.altura ?? 0;
  if (!manual) {
    const b = limites(), areas = pecas.flatMap(areasDe);
    const minW = Math.ceil(b.x + b.w + 1), minH = Math.ceil(b.h + 2);
    let melhor = { w: Infinity, h: Infinity, dy: 0 };
    for (let w = Math.max(minW, largura); w <= Math.max(minW, largura) + 16; w++) for (let h = Math.max(minH, altura); h <= Math.max(minH, altura) + 18; h++) {
      if (w * h >= melhor.w * melhor.h) continue;
      const dy = Math.round((-b.y + (h - b.h) / 2) / GRADE) * GRADE;
      if (!op.furosFixacao || !centrosFuros(w, h).map(areaDoFuro).some((f) => areas.some((a) => seTocam({ ...a, y: a.y + dy }, f)))) melhor = { w, h, dy };
    }
    if (melhor.w === Infinity) melhor = { w: Math.max(minW, largura) + 16, h: Math.max(minH, altura) + 18, dy: grade(-b.y + 9) };
    for (const p of pecas) p.y += melhor.dy;
    largura = op.largura ?? melhor.w; altura = op.altura ?? melhor.h;
  } else {
    const b = limites();
    largura ||= Math.ceil(b.x + b.w + 1); altura ||= Math.ceil(b.y + b.h + 1);
  }
  return { ok: true, pcb: { largura, altura, pecas, redes: redesPcb, ausentes, placa, furos: op.furosFixacao ? centrosFuros(largura, altura).map(([x, y]) => ({ x, y, d: FURO_M3 })) : [], camadas: op.camadas, trilha: op.trilhaMm, trilhaLarga: op.trilhaLargaMm, folga: op.folgaMm } };
}

const arredondar = (v: number) => Math.round(v * 1000) / 1000;
/** Fixa o arranjo atual, para que mover uma peça não mude as outras. */
export function fixarPcb(c: ConteudoProjeto, pcb: Pcb): ConteudoProjeto {
  return { ...c, pcb: { ...c.pcb, largura: pcb.largura, altura: pcb.altura, posicoes: Object.fromEntries(pcb.pecas.map((p) => [p.id, { x: arredondar(p.x), y: arredondar(p.y), giro: p.giro }])) } };
}
export function moverNaPcb(c: ConteudoProjeto, pcb: Pcb, id: string, x: number, y: number, giro: Giro): ConteudoProjeto {
  const n = fixarPcb(c, pcb);
  return { ...n, pcb: { ...n.pcb, posicoes: { ...n.pcb.posicoes, [id]: { x: arredondar(Math.round(x / GRADE) * GRADE), y: arredondar(Math.round(y / GRADE) * GRADE), giro } } } };
}
