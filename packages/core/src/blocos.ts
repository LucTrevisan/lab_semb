import type { Componente } from './catalogo.ts';
import { calcularRedes, chavePonta, NOMES_SINAL, PLACA, Uniao, type BaseCatalogo, type Rede } from './ligacoes.ts';
import type { ConteudoProjeto, ItemProjeto } from './projeto.ts';

export type GrupoBloco = 'entrada' | 'saida' | 'comunicacao' | 'alimentacao';
export interface Bloco {
  item: ItemProjeto; componente: Componente; grupo: GrupoBloco;
  /** Saltos até a placa. 0 quando não há caminho de sinal ou de alimentação. */
  distancia: number;
}
export interface Elo { a: string; b: string; rotulo: string }

const GRUPO: Partial<Record<Componente['categoria'], GrupoBloco>> = {
  sensor: 'entrada', entrada: 'entrada', atuador: 'saida', display: 'saida', comunicacao: 'comunicacao', alimentacao: 'alimentacao',
};

/** Visão funcional: passivos e semicondutores são atravessados, e só aparecem os blocos com função própria. */
export function diagramaBlocos(c: ConteudoProjeto, cat: BaseCatalogo, redes: Rede[] = calcularRedes(c, cat)): { blocos: Bloco[]; elos: Elo[] } {
  const blocos: Bloco[] = [];
  const atravessaveis = new Set<string>();
  for (const item of c.itens) {
    const componente = cat.componentes.find((x) => x.id === item.componenteId);
    if (!componente?.pinos.length) continue;
    const grupo = GRUPO[componente.categoria];
    if (grupo) blocos.push({ item, componente, grupo, distancia: 0 });
    else atravessaveis.add(item.id);
  }
  const ehBloco = new Set([PLACA, ...blocos.map((b) => b.item.id)]);

  const deSinal = redes.filter((r) => r.sinal !== 'gnd' && r.sinal !== 'alimentacao');
  const uniao = new Uniao();
  for (const r of deSinal) {
    for (const p of r.pontas) {
      uniao.unir(chavePonta(p), chavePonta(r.pontas[0]!));
      if (atravessaveis.has(p.item)) uniao.unir(chavePonta(p), p.item);
    }
  }

  const elos = new Map<string, { a: string; b: string; rotulos: Set<string> }>();
  const ligar = (a: string, b: string, rotulo: string) => {
    if (a === b) return;
    const [x, y] = a === PLACA || (b !== PLACA && a < b) ? [a, b] : [b, a];
    const chave = `${x}\n${y}`;
    if (!elos.has(chave)) elos.set(chave, { a: x, b: y, rotulos: new Set() });
    elos.get(chave)!.rotulos.add(rotulo);
  };

  const trechos = new Map<string, { itens: Set<string>; redes: Rede[] }>();
  for (const r of deSinal) {
    const raiz = uniao.raiz(chavePonta(r.pontas[0]!));
    if (!trechos.has(raiz)) trechos.set(raiz, { itens: new Set(), redes: [] });
    const t = trechos.get(raiz)!;
    t.redes.push(r);
    for (const p of r.pontas) if (ehBloco.has(p.item)) t.itens.add(p.item);
  }
  for (const t of trechos.values()) {
    const itens = [...t.itens];
    const pares = t.itens.has(PLACA) ? itens.map((i) => [PLACA, i] as const) : itens.flatMap((a, i) => itens.slice(i + 1).map((b) => [a, b] as const));
    for (const [a, b] of pares) ligar(a, b, rotuloDe(t.redes, b, cat, c));
  }

  for (const r of redes.filter((x) => x.sinal === 'alimentacao'))
    for (const f of blocos.filter((b) => b.grupo === 'alimentacao' && r.pontas.some((p) => p.item === b.item.id)))
      for (const p of r.pontas) if (ehBloco.has(p.item)) ligar(f.item.id, p.item, NOMES_SINAL.alimentacao);

  const lista = [...elos.values()].map((e) => ({ a: e.a, b: e.b, rotulo: [...e.rotulos].join(', ') }));
  const distancia = new Map([[PLACA, 0]]);
  for (const fila = [PLACA]; fila.length;) {
    const atual = fila.shift()!;
    for (const e of lista) {
      const outro = e.a === atual ? e.b : e.b === atual ? e.a : null;
      if (outro && !distancia.has(outro)) { distancia.set(outro, distancia.get(atual)! + 1); fila.push(outro); }
    }
  }
  for (const b of blocos) b.distancia = distancia.get(b.item.id) ?? 0;
  return { blocos, elos: lista };
}

function rotuloDe(redes: Rede[], itemId: string, cat: BaseCatalogo, c: ConteudoProjeto): string {
  const componente = cat.componentes.find((x) => x.id === c.itens.find((i) => i.id === itemId)?.componenteId);
  for (const r of redes)
    for (const p of r.pontas.filter((x) => x.item === itemId)) {
      const tipo = componente?.pinos.find((x) => x.id === p.pino)?.tipo;
      if (tipo === 'i2c' || tipo === 'spi' || tipo === 'uart') return tipo.toUpperCase();
      return NOMES_SINAL[r.sinal];
    }
  return NOMES_SINAL.digital;
}
