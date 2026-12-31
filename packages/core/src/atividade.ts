import { z } from 'zod';
import { analisarCodigo } from './analise.ts';
import { codigoAtual } from './codigo.ts';
import { calcularNota, linhasDe, NIVEIS_RUBRICA, paraCsv, Rubrica, Textos, type ChaveTexto, type Notas } from './documentacao.ts';
import { rubricaDe, rubricaPadrao, textosGerados } from './documentos.ts';
import { nomePonta, type BaseCatalogo } from './ligacoes.ts';
import { descreverRegra } from './logica.ts';
import { ConteudoProjeto, conteudoVazio } from './projeto.ts';
import { REGRAS, verificar, type RegraVerificacao, type Verificacao } from './verificacao.ts';

/** Textos que o aluno lê na atividade. */
export const TEXTOS_ATIVIDADE = ['contextualizacao', 'situacao', 'desafio', 'requisitos', 'restricoes', 'entregaveis'] as const satisfies ChaveTexto[];
export const ConteudoAtividade = z.strictObject({
  titulo: z.string().trim().min(1, 'dê um título à atividade').max(160),
  textos: Textos,
  rubrica: Rubrica,
  /** Projeto de apoio. Só o professor vê, salvo quando os alunos começam dele. */
  referencia: ConteudoProjeto.nullable(),
  /** O que o aluno recebe ao começar: um projeto só com os requisitos ou uma cópia do projeto de apoio. */
  inicio: z.enum(['vazio', 'referencia']),
}).refine((a) => a.inicio === 'vazio' || a.referencia, 'escolha o projeto que os alunos vão receber');
export type ConteudoAtividade = z.infer<typeof ConteudoAtividade>;
export const Publicacao = z.strictObject({
  modo: z.enum(['individual', 'equipe']), prazo: z.iso.datetime().nullable(), aceitaAtraso: z.boolean(), publicada: z.boolean(),
});
export type Publicacao = z.infer<typeof Publicacao>;
export const ArquivoAtividade = z.strictObject({ formato: z.literal('openlab-atividade'), versao: z.literal(1), conteudo: ConteudoAtividade });

export function atividadeDeProjeto(c: ConteudoProjeto, cat: BaseCatalogo): ConteudoAtividade {
  const t = { ...textosGerados(c, cat), ...c.documentacao.textos };
  return { titulo: c.nome, textos: Object.fromEntries(TEXTOS_ATIVIDADE.map((k) => [k, t[k]])), rubrica: rubricaDe(c), referencia: c, inicio: 'vazio' };
}
export function atividadeVazia(titulo: string): ConteudoAtividade {
  return { titulo, textos: {}, rubrica: rubricaPadrao(conteudoVazio('x')), referencia: null, inicio: 'vazio' };
}

/** Projeto que a pessoa ou a equipe recebe ao começar. A revisão e os nomes do professor não são copiados. */
export function projetoInicial(a: ConteudoAtividade, autor: string, turma: string): ConteudoProjeto {
  const base = a.inicio === 'referencia' && a.referencia ? a.referencia : conteudoVazio(a.titulo.slice(0, 120));
  const requisitos = linhasDe(a.textos.requisitos ?? '').slice(0, 200).map((texto, i) => ({ id: base.ideia.requisitos.find((r) => r.texto === texto)?.id ?? `atividade-${i + 1}`, texto: texto.slice(0, 500) }));
  return {
    ...base, nome: a.titulo.slice(0, 120), autor: autor.slice(0, 120), turma: turma.slice(0, 120), revisao: null,
    ideia: { descricao: (a.textos.desafio || base.ideia.descricao).slice(0, 10_000), requisitos }, codigo: { ...base.codigo, versoes: [] },
    documentacao: { textos: {}, rubrica: a.rubrica, testes: {} },
  };
}

export interface ResumoTrabalho {
  pecas: number; ligacoes: number; situacao: Verificacao['situacao']; erros: number; alertas: number; errosCodigo: number;
  requisitos: number; testados: number; /** Regras elétricas com erro. */ regras: RegraVerificacao[];
}
export function resumirTrabalho(c: ConteudoProjeto, cat: BaseCatalogo): ResumoTrabalho {
  const v = verificar(c, cat), codigo = c.placaId ? codigoAtual(c, cat) : null;
  return {
    pecas: c.itens.length, ligacoes: c.ligacoes.length, situacao: v.situacao, erros: v.erros, alertas: v.alertas,
    errosCodigo: codigo ? analisarCodigo(codigo).filter((a) => a.nivel === 'erro').length + codigo.gerado.problemas.filter((p) => p.nivel === 'erro').length : 0,
    requisitos: c.ideia.requisitos.length, testados: c.ideia.requisitos.filter((r) => c.documentacao.testes[r.id]?.situacao).length,
    regras: [...new Set(v.achados.filter((a) => a.nivel === 'erro').map((a) => a.regra))],
  };
}
/** Erros elétricos da turma, do mais comum para o menos comum. */
export function errosDaTurma(resumos: (ResumoTrabalho | null)[]): { regra: string; trabalhos: number }[] {
  const n = new Map<RegraVerificacao, number>();
  for (const r of resumos) for (const x of r?.regras ?? []) n.set(x, (n.get(x) ?? 0) + 1);
  return [...n].map(([r, trabalhos]) => ({ regra: REGRAS[r], trabalhos })).sort((a, b) => b.trabalhos - a.trabalhos);
}

export interface Mudanca { tipo: 'mais' | 'menos' | 'mudou'; texto: string }
/** Diferenças de circuito, regras e requisitos. O código é comparado linha a linha por compararTextos. */
export function compararProjetos(a: ConteudoProjeto, b: ConteudoProjeto, cat: BaseCatalogo): Mudanca[] {
  const m: Mudanca[] = [], comp = (id: string) => cat.componentes.find((x) => x.id === id);
  const placa = (c: ConteudoProjeto) => cat.placas.find((p) => p.id === c.placaId)?.nome ?? c.placaId ?? 'nenhuma';
  if (a.placaId !== b.placaId) m.push({ tipo: 'mudou', texto: `Placa: ${placa(a)}, agora ${placa(b)}` });
  const nome = (i: ConteudoProjeto['itens'][number]) => `${i.ref}, ${comp(i.componenteId)?.nome ?? i.componenteId}`;
  for (const i of b.itens) {
    const antes = a.itens.find((x) => x.id === i.id);
    if (!antes) m.push({ tipo: 'mais', texto: `Peça ${nome(i)}` });
    else if (antes.componenteId !== i.componenteId) m.push({ tipo: 'mudou', texto: `Peça ${nome(antes)}, agora ${nome(i)}` });
    else for (const k of new Set([...Object.keys(antes.parametros), ...Object.keys(i.parametros)]))
      if (antes.parametros[k] !== i.parametros[k]) m.push({ tipo: 'mudou', texto: `${i.ref}, ${(comp(i.componenteId)?.parametros.find((p) => p.id === k)?.nome ?? k).toLowerCase()}: ${antes.parametros[k] ?? 'padrão'}, agora ${i.parametros[k] ?? 'padrão'}` });
  }
  for (const i of a.itens) if (!b.itens.some((x) => x.id === i.id)) m.push({ tipo: 'menos', texto: `Peça ${nome(i)}` });
  const conjunto = (tipo: string, x: string[], y: string[]) => {
    for (const t of y) if (!x.includes(t)) m.push({ tipo: 'mais', texto: `${tipo} ${t}` });
    for (const t of x) if (!y.includes(t)) m.push({ tipo: 'menos', texto: `${tipo} ${t}` });
  };
  const fios = (c: ConteudoProjeto) => c.ligacoes.map((l) => [nomePonta(c, cat, l.de), nomePonta(c, cat, l.para)].sort().join(' com '));
  conjunto('Ligação', fios(a), fios(b));
  const regras = (c: ConteudoProjeto) => c.logica.regras.map((r) => descreverRegra(c, cat.componentes, r));
  conjunto('Regra:', regras(a), regras(b));
  conjunto('Requisito:', a.ideia.requisitos.map((r) => r.texto), b.ideia.requisitos.map((r) => r.texto));
  return m;
}

export interface LinhaResultado { aluno: string; login: string; equipe: string; situacao: string; entregueEm: string; atrasada: boolean; rubrica: Rubrica | null; notas: Notas | null; comentario: string; resumo: ResumoTrabalho | null }
export function resultadosParaCsv(rubrica: Rubrica, linhas: LinhaResultado[]): string {
  return paraCsv(['Aluno', 'Usuário', 'Equipe', 'Situação', 'Última entrega', 'Atrasada', ...rubrica.map((c) => `${c.nome} (peso ${c.peso})`), 'Nota', 'Erros elétricos', 'Erros de código', 'Comentário'],
    linhas.map((l) => {
      const nota = l.notas && l.rubrica ? calcularNota(l.rubrica, l.notas) : null;
      return [l.aluno, l.login, l.equipe, l.situacao, l.entregueEm, l.entregueEm ? (l.atrasada ? 'Sim' : 'Não') : '', ...rubrica.map((c) => NIVEIS_RUBRICA[l.notas?.[c.id] ?? -1]?.nome ?? ''), nota ?? '', l.resumo?.erros ?? '', l.resumo?.errosCodigo ?? '', l.comentario];
    }));
}
