import { z } from 'zod';
import type { Componente, PinoComponente, PinoPlaca, Placa } from './catalogo.ts';
import type { ConteudoProjeto, ItemProjeto } from './projeto.ts';

/** Identificador da placa controladora nas pontas das ligações. As peças usam o próprio id. */
export const PLACA = 'placa';

export const SINAIS = ['alimentacao', 'gnd', 'digital', 'analogico', 'comunicacao', 'potencia'] as const;
export type Sinal = (typeof SINAIS)[number];
export const CORES_FIO = ['vermelho', 'preto', 'verde', 'roxo', 'azul', 'laranja', 'amarelo', 'branco', 'cinza', 'marrom'] as const;
export type CorFio = (typeof CORES_FIO)[number];

export const NOMES_SINAL: Record<Sinal, string> = {
  alimentacao: 'Alimentação', gnd: 'GND', digital: 'Digital', analogico: 'Analógico', comunicacao: 'Comunicação', potencia: 'Potência',
};
export const COR_DO_SINAL: Record<Sinal, CorFio> = {
  alimentacao: 'vermelho', gnd: 'preto', digital: 'verde', analogico: 'roxo', comunicacao: 'azul', potencia: 'laranja',
};

export const Ponta = z.strictObject({ item: z.string().min(1).max(64), pino: z.string().min(1).max(40) });
export type Ponta = z.infer<typeof Ponta>;

export const Ligacao = z.strictObject({
  id: z.string().min(1).max(64),
  de: Ponta,
  para: Ponta,
  /** null: calculado a partir dos pinos da rede. */
  sinal: z.enum(SINAIS).nullable().default(null),
  /** null: cor padrão do sinal. */
  cor: z.enum(CORES_FIO).nullable().default(null),
});
export type Ligacao = z.infer<typeof Ligacao>;

export interface BaseCatalogo { placas: Placa[]; componentes: Componente[] }

export const chavePonta = (p: Ponta) => `${p.item}\n${p.pino}`;
export const mesmaPonta = (a: Ponta, b: Ponta) => a.item === b.item && a.pino === b.pino;
const mesmoPar = (l: Ligacao, a: Ponta, b: Ponta) =>
  (mesmaPonta(l.de, a) && mesmaPonta(l.para, b)) || (mesmaPonta(l.de, b) && mesmaPonta(l.para, a));

export type PinoResolvido =
  | { dono: 'placa'; placa: Placa; pino: PinoPlaca }
  | { dono: 'peca'; item: ItemProjeto; componente: Componente; pino: PinoComponente };

export function resolverPonta(c: ConteudoProjeto, cat: BaseCatalogo, ponta: Ponta): PinoResolvido | null {
  if (ponta.item === PLACA) {
    const placa = cat.placas.find((p) => p.id === c.placaId);
    const pino = placa?.pinos.find((p) => p.id === ponta.pino);
    return placa && pino ? { dono: 'placa', placa, pino } : null;
  }
  const item = c.itens.find((i) => i.id === ponta.item);
  const componente = cat.componentes.find((x) => x.id === item?.componenteId);
  const pino = componente?.pinos.find((p) => p.id === ponta.pino);
  return item && componente && pino ? { dono: 'peca', item, componente, pino } : null;
}

/** Texto curto de uma ponta, como "U1.DATA" ou "Placa.GPIO10". */
export function nomePonta(c: ConteudoProjeto, cat: BaseCatalogo, ponta: Ponta): string {
  const r = resolverPonta(c, cat, ponta);
  if (r?.dono === 'placa') return `Placa.${nomePinoPlaca(r.placa, r.pino)}`;
  const ref = r?.item.ref ?? c.itens.find((i) => i.id === ponta.item)?.ref ?? 'Placa';
  return `${ref}.${ponta.pino}`;
}

export function nomePinoPlaca(placa: Placa, pino: PinoPlaca): string {
  if (pino.gpio === undefined) return pino.rotulo;
  const numero = placa.prefixoGpio + pino.gpio;
  return /^\d+$/.test(pino.rotulo) || pino.rotulo === numero ? numero : `${pino.rotulo} (${numero})`;
}

/** Motivo pelo qual a ligação não pode ser feita, ou null se for aceita. */
export function impedimento(c: ConteudoProjeto, cat: BaseCatalogo, de: Ponta, para: Ponta, ignorarId?: string): string | null {
  const [a, b] = [resolverPonta(c, cat, de), resolverPonta(c, cat, para)];
  if (!a || !b) return 'Escolha os dois pinos.';
  if (mesmaPonta(de, para)) return 'Escolha dois pinos diferentes.';
  for (const [r, p] of [[a, de], [b, para]] as const)
    if (r.pino.tipo === 'nc') return `${nomePonta(c, cat, p)} não tem conexão interna.`;
  if (c.ligacoes.some((l) => l.id !== ignorarId && mesmoPar(l, de, para))) return 'Esses pinos já estão ligados.';
  return null;
}

export function conectar(c: ConteudoProjeto, id: string, de: Ponta, para: Ponta): ConteudoProjeto {
  return { ...c, ligacoes: [...c.ligacoes, { id, de, para, sinal: null, cor: null }] };
}
export function editarLigacao(c: ConteudoProjeto, id: string, parte: Partial<Omit<Ligacao, 'id'>>): ConteudoProjeto {
  return { ...c, ligacoes: c.ligacoes.map((l) => (l.id === id ? { ...l, ...parte } : l)) };
}
export function removerLigacao(c: ConteudoProjeto, id: string): ConteudoProjeto {
  return { ...c, ligacoes: c.ligacoes.filter((l) => l.id !== id) };
}

/** Pinos de placas diferentes não se equivalem: ao trocar de placa, as ligações com a anterior saem. */
export function trocarPlaca(c: ConteudoProjeto, placaId: string | null): ConteudoProjeto {
  if (placaId === c.placaId) return c;
  return { ...c, placaId, ligacoes: c.ligacoes.filter((l) => l.de.item !== PLACA && l.para.item !== PLACA) };
}

export interface Rede {
  nome: string;
  sinal: Sinal;
  pontas: Ponta[];
  ligacoes: string[];
  /** Erro evidente de ligação. A verificação elétrica completa é outro módulo. */
  problema: string | null;
}

export class Uniao {
  private pai = new Map<string, string>();
  raiz(x: string): string {
    let r = x;
    while (this.pai.has(r)) r = this.pai.get(r)!;
    return r;
  }
  unir(a: string, b: string): void {
    const [ra, rb] = [this.raiz(a), this.raiz(b)];
    if (ra !== rb) this.pai.set(ra, rb);
  }
}

/** Agrupa as pontas que ficam no mesmo potencial, contando as trilhas internas da placa. */
export function calcularRedes(c: ConteudoProjeto, cat: BaseCatalogo): Rede[] {
  const uniao = new Uniao();
  for (const l of c.ligacoes) uniao.unir(chavePonta(l.de), chavePonta(l.para));
  const primeiro = new Map<string, string>();
  for (const p of cat.placas.find((x) => x.id === c.placaId)?.pinos ?? []) {
    const chave = chavePonta({ item: PLACA, pino: p.id });
    if (p.equivale) uniao.unir(chave, chavePonta({ item: PLACA, pino: p.equivale }));
    if (p.tipo !== 'gnd' && p.tipo !== 'alimentacao') continue;
    const grupo = p.tipo === 'gnd' ? 'gnd' : p.rotulo;
    const outro = primeiro.get(grupo);
    if (outro) uniao.unir(chave, outro); else primeiro.set(grupo, chave);
  }

  const grupos = new Map<string, { pontas: Map<string, Ponta>; ligacoes: string[] }>();
  for (const l of c.ligacoes) {
    const raiz = uniao.raiz(chavePonta(l.de));
    let g = grupos.get(raiz);
    if (!g) grupos.set(raiz, g = { pontas: new Map(), ligacoes: [] });
    g.ligacoes.push(l.id);
    for (const p of [l.de, l.para]) g.pontas.set(chavePonta(p), p);
  }
  return [...grupos.values()].map((g) => {
    const pontas = [...g.pontas.values()];
    return { pontas, ligacoes: g.ligacoes, ...classificar(c, cat, pontas) };
  });
}

function classificar(c: ConteudoProjeto, cat: BaseCatalogo, pontas: Ponta[]): Pick<Rede, 'nome' | 'sinal' | 'problema'> {
  const pinos = pontas.flatMap((p) => { const r = resolverPonta(c, cat, p); return r ? [r] : []; });
  const tem = (...tipos: string[]) => pinos.some((r) => tipos.includes(r.pino.tipo));
  const fonte = (tipo: string) => pinos.filter((r) => r.pino.tipo === tipo && (r.dono === 'placa' || r.componente.categoria === 'alimentacao'));
  const nomeSimples = pontas[0] ? nomePonta(c, cat, pontas[0]) : '';

  const positivos = fonte('alimentacao');
  // O negativo de uma carga comutada por transistor ou relé não é o GND do circuito.
  const comutada = tem('passivo', 'potencia');
  const gnd = fonte('gnd').length > 0 || (!comutada && tem('gnd'));
  const alimentacao = positivos.length > 0 || (!comutada && tem('alimentacao'));

  const daPlaca = positivos.filter((r) => r.dono === 'placa');
  const rotulos = [...new Set(daPlaca.map((r) => (r.pino as PinoPlaca).rotulo))];
  const problema = gnd && alimentacao ? 'Esta rede une alimentação e GND: curto-circuito ou módulo sem alimentação.'
    : rotulos.length > 1 ? `Esta rede une ${rotulos.join(' e ')}, que são alimentações diferentes da placa.` : null;

  if (gnd) return { nome: 'GND', sinal: 'gnd', problema };
  if (alimentacao) return { nome: rotulos[0] ?? nomeSimples, sinal: 'alimentacao', problema };
  const sinal: Sinal = tem('i2c', 'spi', 'uart') ? 'comunicacao' : tem('potencia', 'gnd', 'alimentacao') ? 'potencia' : tem('analogico') ? 'analogico' : 'digital';
  return { nome: nomeSimples, sinal, problema };
}

export interface LigacaoDetalhada { ligacao: Ligacao; sinal: Sinal; cor: CorFio; rede: Rede }

export function detalharLigacoes(c: ConteudoProjeto, redes: Rede[]): LigacaoDetalhada[] {
  const porLigacao = new Map(redes.flatMap((r) => r.ligacoes.map((id) => [id, r] as const)));
  return c.ligacoes.map((ligacao) => {
    const rede = porLigacao.get(ligacao.id)!;
    const sinal = ligacao.sinal ?? rede.sinal;
    return { ligacao, sinal, cor: ligacao.cor ?? COR_DO_SINAL[sinal], rede };
  });
}
