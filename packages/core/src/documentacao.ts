import { z } from 'zod';

/** Fator da nota em cada nível. "Atende" vale 7 em 10. */
export const NIVEIS_RUBRICA = [
  { nome: 'Não atende', fator: 0 }, { nome: 'Atende em parte', fator: 0.4 }, { nome: 'Atende', fator: 0.7 }, { nome: 'Supera', fator: 1 },
] as const;
const descritor = z.string().max(500);
export const Criterio = z.strictObject({
  id: z.string().min(1).max(64), nome: z.string().trim().min(1, 'dê um nome ao critério').max(120), peso: z.number().int().min(1).max(100),
  niveis: z.tuple([descritor, descritor, descritor, descritor]),
});
export type Criterio = z.infer<typeof Criterio>;
export const Rubrica = z.array(Criterio).min(1, 'inclua um critério').max(20).refine((r) => new Set(r.map((c) => c.id)).size === r.length, 'há critérios com o mesmo id');
export type Rubrica = z.infer<typeof Rubrica>;

/** Textos que o lab_IoT propõe e a pessoa pode reescrever. Em "lista", cada linha é um item. */
export const TEXTOS = {
  objetivos: { nome: 'Objetivos de aprendizagem', tipo: 'lista' }, competencias: { nome: 'Competências desenvolvidas', tipo: 'lista' },
  tempo: { nome: 'Tempo estimado', tipo: 'texto' }, procedimentos: { nome: 'Procedimentos', tipo: 'lista' },
  seguranca: { nome: 'Cuidados de segurança', tipo: 'lista' }, testes: { nome: 'Procedimentos de teste', tipo: 'lista' },
  contextualizacao: { nome: 'Contextualização', tipo: 'texto' }, situacao: { nome: 'Situação de aprendizagem', tipo: 'texto' }, desafio: { nome: 'Desafio técnico', tipo: 'texto' },
  requisitos: { nome: 'Requisitos funcionais', tipo: 'lista' }, restricoes: { nome: 'Restrições', tipo: 'lista' }, entregaveis: { nome: 'Entregáveis', tipo: 'lista' },
  introducao: { nome: 'Introdução', tipo: 'texto' }, funcionamento: { nome: 'Funcionamento', tipo: 'texto' }, resultados: { nome: 'Resultados', tipo: 'texto' }, conclusao: { nome: 'Conclusão', tipo: 'texto' },
} as const satisfies Record<string, { nome: string; tipo: 'lista' | 'texto' }>;
export type ChaveTexto = keyof typeof TEXTOS;
const CHAVES = Object.keys(TEXTOS) as [ChaveTexto, ...ChaveTexto[]];
export const Textos = z.partialRecord(z.enum(CHAVES), z.string().max(20_000));
export type Textos = z.infer<typeof Textos>;

export const SITUACOES_TESTE = { sim: 'Atende', parcial: 'Atende em parte', nao: 'Não atende' } as const;
export type SituacaoTeste = keyof typeof SITUACOES_TESTE;
export const Documentacao = z.strictObject({
  /** Só os textos que a pessoa reescreveu. Os demais são gerados a partir do projeto. */
  textos: Textos.default({}),
  rubrica: Rubrica.nullable().default(null),
  /** Resultado do teste de cada requisito, por id. */
  testes: z.record(z.string().max(64), z.strictObject({ situacao: z.enum(['sim', 'parcial', 'nao']).nullable(), observacao: z.string().max(1000) })).default({}),
});
export type Documentacao = z.infer<typeof Documentacao>;
export const DOCUMENTACAO_PADRAO: Documentacao = { textos: {}, rubrica: null, testes: {} };

export type Notas = Record<string, number>;
/** Nota de 0 a 10, com uma casa. null se algum critério ainda não tem nível. */
export function calcularNota(rubrica: Rubrica, notas: Notas): number | null {
  let soma = 0, pesos = 0;
  for (const c of rubrica) {
    const n = NIVEIS_RUBRICA[notas[c.id] ?? -1];
    if (!n) return null;
    soma += c.peso * n.fator; pesos += c.peso;
  }
  return Math.round((soma / pesos) * 100) / 10;
}
export const formatarNota = (n: number | null) => (n === null ? '' : n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
export const linhasDe = (texto: string) => texto.split('\n').map((l) => l.trim()).filter(Boolean);

/** CSV para planilhas em português: ponto e vírgula e marca UTF-8. */
export function paraCsv(colunas: string[], linhas: (string | number)[][]): string {
  const celula = (v: string | number) => {
    if (typeof v === 'number') return String(v).replace('.', ',');
    // Impede que a planilha execute como fórmula um texto digitado por alguém.
    const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
    return /[";\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  return `\uFEFF${[colunas, ...linhas].map((l) => l.map(celula).join(';')).join('\r\n')}\r\n`;
}
