import { z } from 'zod';
import type { BaseCatalogo } from './ligacoes.ts';
import type { ConteudoProjeto } from './projeto.ts';

const Quantidade = z.number().int().min(0).max(9999);
const Preco = z.number().int().min(0).max(100_000_000);

export const Materiais = z.strictObject({
  /** Ajustes do usuário por linha calculada. As peças em si vêm de placaId e itens. */
  ajustes: z.record(z.string().max(400), z.strictObject({
    quantidade: Quantidade.optional(), precoCentavos: Preco.optional(), disponivel: z.boolean().optional(),
  })).refine((r) => Object.keys(r).length <= 600, 'ajustes demais'),
  extras: z.array(z.strictObject({
    id: z.string().min(1).max(64), descricao: z.string().trim().min(1).max(200), especificacao: z.string().max(200),
    quantidade: Quantidade, precoCentavos: Preco.nullable(), disponivel: z.boolean(),
  })).max(200),
});
export type Materiais = z.infer<typeof Materiais>;

export interface LinhaMaterial {
  /** Chave do ajuste ou id do item extra. */
  id: string;
  extra: boolean;
  refs: string[];
  descricao: string;
  especificacao: string;
  usadas: number;
  quantidade: number;
  precoCentavos: number | null;
  disponivel: boolean;
  datasheet: string | null;
}
export type AjusteMaterial = { quantidade?: number; precoCentavos?: number | null; disponivel?: boolean };

export function listarMateriais(c: ConteudoProjeto, cat: BaseCatalogo): LinhaMaterial[] {
  const linhas = new Map<string, LinhaMaterial>();
  const somar = (id: string, ref: string, dados: Pick<LinhaMaterial, 'descricao' | 'especificacao' | 'datasheet'>) => {
    const existente = linhas.get(id);
    if (existente) { existente.refs.push(ref); existente.usadas++; return; }
    linhas.set(id, { id, extra: false, refs: [ref], usadas: 1, quantidade: 0, precoCentavos: null, disponivel: false, ...dados });
  };
  if (c.placaId) {
    const p = cat.placas.find((x) => x.id === c.placaId);
    somar(`placa|${c.placaId}`, 'Placa', { descricao: p?.nome ?? c.placaId, especificacao: p ? `${p.mcu.modelo}, lógica de ${p.tensaoLogica.toLocaleString('pt-BR')} V` : 'Fora do catálogo', datasheet: p?.datasheet.url ?? null });
  }
  for (const i of c.itens) {
    const comp = cat.componentes.find((x) => x.id === i.componenteId);
    const params = comp ? comp.parametros.map((p) => i.parametros[p.id] ?? p.padrao) : Object.values(i.parametros);
    somar([i.componenteId, ...params].join('|'), i.ref, {
      descricao: comp?.nome ?? i.componenteId, especificacao: comp ? params.join(', ') : 'Fora do catálogo', datasheet: comp?.datasheet?.url ?? null,
    });
  }
  for (const l of linhas.values()) {
    const a = c.materiais.ajustes[l.id];
    l.quantidade = a?.quantidade ?? l.usadas;
    l.precoCentavos = a?.precoCentavos ?? null;
    l.disponivel = a?.disponivel ?? false;
  }
  return [...linhas.values(), ...c.materiais.extras.map((e) => ({ ...e, extra: true, refs: [], usadas: 0, datasheet: null }))];
}

export function ajustarMaterial(c: ConteudoProjeto, linha: Pick<LinhaMaterial, 'id' | 'extra'>, ajuste: AjusteMaterial): ConteudoProjeto {
  const { ajustes, extras } = c.materiais;
  if (linha.extra) return { ...c, materiais: { ajustes, extras: extras.map((e) => (e.id === linha.id ? { ...e, ...ajuste } : e)) } };
  const { precoCentavos, ...resto } = { ...ajustes[linha.id], ...ajuste };
  return { ...c, materiais: { extras, ajustes: { ...ajustes, [linha.id]: { ...resto, ...(precoCentavos == null ? {} : { precoCentavos }) } } } };
}

/** Só entra na soma o que falta comprar e tem preço informado. */
export function resumirMateriais(linhas: LinhaMaterial[]): { totalCentavos: number; semPreco: number; aComprar: number } {
  const faltam = linhas.filter((l) => !l.disponivel && l.quantidade > 0);
  return {
    aComprar: faltam.length,
    semPreco: faltam.filter((l) => l.precoCentavos === null).length,
    totalCentavos: faltam.reduce((s, l) => s + (l.precoCentavos ?? 0) * l.quantidade, 0),
  };
}

/** Busca geral na web, sem loja nem afiliado. */
export function linkPesquisa(l: Pick<LinhaMaterial, 'descricao' | 'especificacao'>): string {
  return `https://duckduckgo.com/?q=${encodeURIComponent(`comprar ${l.descricao} ${l.especificacao}`.trim())}`;
}

/** Lê "12,50", "1.234,56" ou "12.5". Vazio vira null; texto inválido vira undefined. */
export function lerPreco(texto: string): number | null | undefined {
  const t = texto.replace(/R\$|\s/g, '');
  if (!t) return null;
  const n = t.includes(',') || /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replaceAll('.', '').replace(',', '.') : t;
  if (!/^\d+(\.\d{1,2})?$/.test(n)) return undefined;
  const centavos = Math.round(Number(n) * 100);
  return centavos <= 100_000_000 ? centavos : undefined;
}
export const formatarPreco = (centavos: number) => (centavos / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 });

/** CSV para planilhas em português: ponto e vírgula, vírgula decimal e marca UTF-8. */
export function materiaisParaCsv(linhas: LinhaMaterial[]): string {
  const texto = (s: string) => {
    // Impede que a planilha execute como fórmula um texto digitado por alguém.
    const seguro = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[";\r\n]/.test(seguro) ? `"${seguro.replaceAll('"', '""')}"` : seguro;
  };
  const preco = (n: number | null) => (n === null ? '' : (n / 100).toFixed(2).replace('.', ','));
  const cabecalho = ['Referências', 'Descrição', 'Especificação', 'No projeto', 'Quantidade', 'Preço unitário (R$)', 'Total (R$)', 'Já disponível', 'Datasheet', 'Pesquisa de compra'];
  const corpo = linhas.map((l) => [
    texto(l.refs.join(', ')), texto(l.descricao), texto(l.especificacao), l.usadas, l.quantidade, preco(l.precoCentavos),
    preco(l.precoCentavos === null ? null : l.precoCentavos * l.quantidade), l.disponivel ? 'Sim' : 'Não', l.datasheet ?? '', linkPesquisa(l),
  ].join(';'));
  return `\uFEFF${[cabecalho.join(';'), ...corpo].join('\r\n')}\r\n`;
}
