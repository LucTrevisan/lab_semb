import {
  calcularRedes, nomePinoPlaca, PLACA, type BaseCatalogo, type Componente, type ConteudoProjeto, type ItemProjeto, type Placa,
  type Ponta, type Posicao,
} from '@openlab/core';

export const PASSO = 20;
const LARGURA_PLACA = 200, LARGURA_MODULO = 190, LARGURA_DOIS = 100, ALTURA_DOIS = 40, TOPO = 40;

export interface PinoDesenho { id: string; rotulo: string; tipo: string; x: number; y: number; lado: 'esq' | 'dir'; nc: boolean }
interface Base { id: string; ref: string; x: number; y: number; w: number; h: number; lado: 'esq' | 'dir'; pinos: PinoDesenho[] }
export type Elemento = Base & ({ tipo: 'placa'; placa: Placa } | { tipo: 'modulo' | 'dois'; item: ItemProjeto; componente: Componente });
export interface Caixa { x: number; y: number; w: number; h: number }

type Posicoes = Record<string, Posicao>;

function daPlaca(placa: Placa, pos: Posicao): Elemento {
  const lados = { esq: placa.pinos.filter((p) => p.lado === 'esq'), dir: placa.pinos.filter((p) => p.lado === 'dir') };
  const linhas = Math.max(lados.esq.length, lados.dir.length);
  const pinos = (['esq', 'dir'] as const).flatMap((lado) => lados[lado].map((p, i) => ({
    id: p.id, rotulo: nomePinoPlaca(placa, p), tipo: p.tipo, lado, nc: p.tipo === 'nc',
    x: pos.x + (lado === 'esq' ? 0 : LARGURA_PLACA),
    y: pos.y + TOPO + 10 + (i + (placa.ladoUsb === 'topo' ? linhas - lados[lado].length : 0)) * PASSO,
  })));
  return { id: PLACA, ref: 'Placa', tipo: 'placa', placa, x: pos.x, y: pos.y, w: LARGURA_PLACA, h: TOPO + linhas * PASSO + 10, lado: 'esq', pinos };
}

function daPeca(item: ItemProjeto, componente: Componente, pos: Posicao): Elemento {
  const base = { id: item.id, ref: item.ref, item, componente, x: pos.x, y: pos.y, lado: pos.lado };
  const pino = (i: number, x: number, y: number, lado: 'esq' | 'dir'): PinoDesenho => {
    const p = componente.pinos[i]!;
    return { id: p.id, rotulo: p.nome, tipo: p.tipo, x, y, lado, nc: p.tipo === 'nc' };
  };
  if (componente.pinos.length === 2) {
    const [a, b] = pos.lado === 'esq' ? [0, 1] : [1, 0];
    const y = pos.y + ALTURA_DOIS / 2;
    return { ...base, tipo: 'dois', w: LARGURA_DOIS, h: ALTURA_DOIS, pinos: [pino(a!, pos.x, y, 'esq'), pino(b!, pos.x + LARGURA_DOIS, y, 'dir')] };
  }
  const x = pos.x + (pos.lado === 'esq' ? 0 : LARGURA_MODULO);
  return {
    ...base, tipo: 'modulo', w: LARGURA_MODULO, h: Math.max(110, TOPO + componente.pinos.length * PASSO + 10),
    pinos: componente.pinos.map((_, i) => pino(i, x, pos.y + TOPO + 10 + i * PASSO, pos.lado)),
  };
}

/** Peças que têm pinos. Protoboard e jumpers ficam só na lista de materiais. */
function desenhaveis(c: ConteudoProjeto, cat: BaseCatalogo): { item: ItemProjeto; componente: Componente }[] {
  return c.itens.flatMap((item) => {
    const componente = cat.componentes.find((x) => x.id === item.componenteId);
    return componente?.pinos.length ? [{ item, componente }] : [];
  });
}

/** Disposição automática: a placa no centro e cada peça no lado e na altura do pino a que se liga. */
export function organizar(c: ConteudoProjeto, cat: BaseCatalogo): Posicoes {
  const posicoes: Posicoes = {};
  const placa = cat.placas.find((p) => p.id === c.placaId);
  const elPlaca = placa && daPlaca(placa, { x: 0, y: 0, lado: 'esq' });
  if (elPlaca) posicoes[PLACA] = { x: 0, y: 0, lado: 'esq' };
  const pecas = desenhaveis(c, cat);

  const caminhos = new Set(calcularRedes(c, cat).filter((r) => r.sinal !== 'gnd' && r.sinal !== 'alimentacao').flatMap((r) => r.ligacoes));
  type No = { nivel: number; lado: 'esq' | 'dir'; alturas: number[]; pino: string | null };
  const nos = new Map<string, No>();
  // Resistor de pull-up ou capacitor de filtro: um terminal no sinal e o outro sem caminho de sinal.
  const lateral = (id: string) => {
    const pinos = pecas.find((p) => p.item.id === id)?.componente.pinos.length;
    return pinos === 2 && new Set(c.ligacoes.filter((l) => caminhos.has(l.id)).flatMap((l) => [l.de, l.para]).filter((p) => p.item === id).map((p) => p.pino)).size === 1;
  };
  let frente: string[] = [PLACA];
  for (let nivel = 1; frente.length; nivel++) {
    const proxima: string[] = [];
    for (const l of c.ligacoes.filter((x) => caminhos.has(x.id)))
      for (const [de, para] of [[l.de, l.para], [l.para, l.de]] as [Ponta, Ponta][]) {
        if (!frente.includes(de.item) || para.item === PLACA) continue;
        const pai = nos.get(de.item);
        const pinoPlaca = elPlaca?.pinos.find((p) => p.id === de.pino);
        const altura = de.item === PLACA ? pinoPlaca?.y ?? 0 : media(pai!.alturas);
        const existente = nos.get(para.item);
        if (existente) { if (existente.nivel === nivel) existente.alturas.push(altura); continue; }
        if (pai && lateral(para.item)) { nos.set(para.item, { ...pai, alturas: [media(pai.alturas) + 1], pino: para.pino }); continue; }
        nos.set(para.item, { nivel, lado: de.item === PLACA ? pinoPlaca?.lado ?? 'dir' : pai!.lado, alturas: [altura], pino: para.pino });
        proxima.push(para.item);
      }
    frente = proxima;
  }
  const contagem = { esq: 0, dir: 0 };
  for (const n of nos.values()) contagem[n.lado]++;
  for (const { item } of pecas) {
    if (nos.has(item.id)) continue;
    const lado = contagem.dir <= contagem.esq ? 'dir' : 'esq';
    contagem[lado]++;
    nos.set(item.id, { nivel: 1, lado, alturas: [Number.MAX_SAFE_INTEGER], pino: null });
  }

  const centro = elPlaca ? elPlaca.h / 2 : 0;
  for (const lado of ['esq', 'dir'] as const) {
    let afastamento = (elPlaca ? LARGURA_PLACA / 2 : 0) + 90;
    for (let nivel = 1; ; nivel++) {
      const coluna = pecas.filter((p) => nos.get(p.item.id)!.lado === lado && nos.get(p.item.id)!.nivel === nivel)
        .sort((a, b) => media(nos.get(a.item.id)!.alturas) - media(nos.get(b.item.id)!.alturas));
      if (!coluna.length) break;
      const medidas = coluna.map((p) => daPeca(p.item, p.componente, { x: 0, y: 0, lado: 'esq' }));
      const vao = 50;
      let y = centro - (medidas.reduce((s, m) => s + m.h, 0) + vao * (coluna.length - 1)) / 2;
      coluna.forEach((p, i) => {
        const m = medidas[i]!;
        const x = LARGURA_PLACA / 2 + (lado === 'dir' ? afastamento : -afastamento - m.w);
        // Os pinos ficam voltados para a placa. Em peças de dois terminais, o que recebe o sinal.
        let voltado: 'esq' | 'dir' = lado === 'dir' ? 'esq' : 'dir';
        if (m.tipo === 'dois' && nos.get(p.item.id)!.pino === p.componente.pinos[1]!.id) voltado = voltado === 'esq' ? 'dir' : 'esq';
        posicoes[p.item.id] = { x: arredondar(x), y: arredondar(y), lado: voltado };
        y += m.h + vao;
      });
      afastamento += Math.max(...medidas.map((m) => m.w)) + 70;
    }
  }
  return posicoes;
}

const media = (n: number[]) => n.reduce((a, b) => a + b, 0) / (n.length || 1);
export const arredondar = (n: number) => Math.round(n / 10) * 10;

/** Posição de cada elemento: a salva ou, para os novos, um espaço livre. */
export function posicionar(c: ConteudoProjeto, cat: BaseCatalogo): Elemento[] {
  const auto = organizar(c, cat);
  const placa = cat.placas.find((p) => p.id === c.placaId);
  const elementos: Elemento[] = [];
  const semLugar: ((pos: Posicao) => Elemento)[] = [];
  const temSalvas = Object.keys(auto).some((id) => c.posicoes[id]);
  const incluir = (id: string, criar: (pos: Posicao) => Elemento) => {
    const pos = c.posicoes[id] ?? (temSalvas ? undefined : auto[id]);
    if (pos) elementos.push(criar(pos)); else semLugar.push(criar);
  };
  if (placa) incluir(PLACA, (pos) => daPlaca(placa, pos));
  for (const { item, componente } of desenhaveis(c, cat)) incluir(item.id, (pos) => daPeca(item, componente, pos));
  for (const criar of semLugar) {
    const l = limites(elementos);
    // Tenta a coluna à direita da última peça, de cima para baixo, e só então abre outra coluna.
    const x = arredondar(l.x + l.w - LARGURA_MODULO);
    let el = criar({ x, y: arredondar(l.y), lado: 'esq' });
    while (elementos.some((o) => sobrepoe(o, el))) el = criar({ x, y: el.y + 20, lado: 'esq' });
    elementos.push(el);
  }
  return elementos;
}

const sobrepoe = (a: Caixa, b: Caixa) => a.x < b.x + b.w + 30 && b.x < a.x + a.w + 30 && a.y < b.y + b.h + 30 && b.y < a.y + a.h + 30;

export function limites(caixas: Caixa[]): Caixa {
  if (!caixas.length) return { x: 0, y: 0, w: 400, h: 300 };
  const x = Math.min(...caixas.map((c) => c.x)), y = Math.min(...caixas.map((c) => c.y));
  return { x, y, w: Math.max(...caixas.map((c) => c.x + c.w)) - x, h: Math.max(...caixas.map((c) => c.y + c.h)) - y };
}

/** Grava as posições visíveis, para que nada mude de lugar sozinho depois da primeira edição no diagrama. */
export function fixarPosicoes(c: ConteudoProjeto, cat: BaseCatalogo): ConteudoProjeto {
  return { ...c, posicoes: Object.fromEntries(posicionar(c, cat).map((e) => [e.id, { x: e.x, y: e.y, lado: e.lado }])) };
}

export function acharPino(elementos: Elemento[], ponta: Ponta): PinoDesenho | undefined {
  return elementos.find((e) => e.id === ponta.item)?.pinos.find((p) => p.id === ponta.pino);
}

type Extremo = Pick<PinoDesenho, 'x' | 'y' | 'lado'>;
const sentido = (p: Extremo) => (p.lado === 'dir' ? 1 : -1);

export function fioCurvo(a: Extremo, b: Extremo): string {
  const alcance = Math.min(160, Math.max(40, Math.abs(a.x - b.x) / 2, Math.abs(a.y - b.y) / 4));
  return `M${a.x} ${a.y}C${a.x + sentido(a) * alcance} ${a.y} ${b.x + sentido(b) * alcance} ${b.y} ${b.x} ${b.y}`;
}

/** Traçado em ângulo reto que sempre sai do pino para fora da peça. "faixa" separa fios paralelos. */
export function fioReto(a: Extremo, b: Extremo, faixa: number): string {
  const recuo = 16 + (faixa % 10) * 8;
  const xa = a.x + sentido(a) * recuo, xb = b.x + sentido(b) * recuo;
  if ((xa - b.x) * sentido(b) > 0) return `M${a.x} ${a.y}H${xa}V${b.y}H${b.x}`;
  if ((xb - a.x) * sentido(a) > 0) return `M${a.x} ${a.y}H${xb}V${b.y}H${b.x}`;
  return `M${a.x} ${a.y}H${xa}V${(a.y + b.y) / 2}H${xb}V${b.y}H${b.x}`;
}

/** Rótulo do pino com o nome da peça, para listas e leitores de tela. */
export function opcoesDePinos(c: ConteudoProjeto, cat: BaseCatalogo, itemId: string): { id: string; nome: string }[] {
  if (itemId === PLACA) {
    const placa = cat.placas.find((p) => p.id === c.placaId);
    return placa?.pinos.filter((p) => p.tipo !== 'nc').map((p) => ({ id: p.id, nome: nomePinoPlaca(placa, p) })) ?? [];
  }
  const item = c.itens.find((i) => i.id === itemId);
  const componente = cat.componentes.find((x) => x.id === item?.componenteId);
  return componente?.pinos.filter((p) => p.tipo !== 'nc').map((p) => ({ id: p.id, nome: p.nome })) ?? [];
}
