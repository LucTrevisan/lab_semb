import { z } from 'zod';
import type { Componente, Placa } from './catalogo.ts';
import { chavePonta, Ligacao, PLACA, resolverPonta } from './ligacoes.ts';
import { CODIGO_PADRAO, CodigoProjeto } from './codigo.ts';
import { Documentacao, DOCUMENTACAO_PADRAO } from './documentacao.ts';
import { Logica, LOGICA_PADRAO } from './logica.ts';
import { Materiais } from './materiais.ts';
import { GABINETE_PADRAO, OpcoesGabinete } from './gabinete/opcoes.ts';
import { OpcoesPcb, PCB_PADRAO } from './pcb/opcoes.ts';

/** 1: fase 1. 2: ligações, posições e materiais. 3: funcionamento e código. 4: furos da protoboard e revisão. 5: PCB e gabinete. 6: textos, rubrica e testes dos documentos. As anteriores são lidas com os campos novos vazios. */
export const VERSAO_ESQUEMA = 6;

const texto = (max: number) => z.string().max(max);

export const ItemProjeto = z.strictObject({
  id: z.string().min(1).max(64),
  /** Designador único no projeto, como R1 ou LED2. */
  ref: z.string().regex(/^[A-Z]{1,4}[1-9]\d{0,4}$/),
  componenteId: z.string().min(1).max(100),
  parametros: z.record(z.string().max(100), texto(100)),
});
export type ItemProjeto = z.infer<typeof ItemProjeto>;

const Posicao = z.strictObject({
  x: z.number().min(-100_000).max(100_000),
  y: z.number().min(-100_000).max(100_000),
  /** Lado do desenho em que ficam os pinos. Na placa, não tem efeito. */
  lado: z.enum(['esq', 'dir']),
});
export type Posicao = z.infer<typeof Posicao>;

/** Parte do projeto que o usuário edita. */
export const ConteudoProjeto = z.strictObject({
  nome: z.string().trim().min(1, 'Informe o nome do projeto').max(120),
  autor: texto(120),
  turma: texto(120),
  ideia: z.strictObject({
    descricao: texto(10_000),
    requisitos: z.array(z.strictObject({ id: z.string().min(1).max(64), texto: texto(500) })).max(200),
  }),
  placaId: z.string().min(1).max(100).nullable(),
  itens: z.array(ItemProjeto).max(500),
  ligacoes: z.array(Ligacao).max(2000).default([]),
  /** Posição no diagrama, por id de peça ou "placa". Quem não consta é posicionado automaticamente. */
  posicoes: z.record(z.string().max(64), Posicao).default({}),
  materiais: Materiais.default({ ajustes: {}, extras: [] }),
  logica: Logica.default(LOGICA_PADRAO),
  codigo: CodigoProjeto.default(CODIGO_PADRAO),
  /** Furos escolhidos pelo usuário na protoboard: o primeiro e o segundo terminal. Quem não consta é encaixado automaticamente. */
  encaixes: z.record(z.string().max(64), z.array(z.strictObject({ l: z.string().max(2), c: z.number().int().min(1).max(300) })).min(1).max(2)).default({}),
  pcb: OpcoesPcb.default(PCB_PADRAO),
  gabinete: OpcoesGabinete.default(GABINETE_PADRAO),
  documentacao: Documentacao.default(DOCUMENTACAO_PADRAO),
  /** Revisão humana do circuito. Só vale enquanto a assinatura corresponder ao circuito atual. */
  revisao: z.strictObject({ responsavel: z.string().trim().min(1).max(120), data: z.string().max(40), assinatura: z.string().max(40), observacao: texto(2000), alertas: z.array(z.string().max(200)).max(500) }).nullable().default(null),
}).superRefine((p, ctx) => {
  for (const [campo, valores] of [
    ['ref', p.itens.map((i) => i.ref)], ['id', p.itens.map((i) => i.id)],
  ] as const) {
    const repetido = valores.find((v, i) => valores.indexOf(v) !== i);
    if (repetido) ctx.addIssue({ code: 'custom', path: ['itens'], message: `${campo} repetido: ${repetido}` });
  }
  const donos = new Set(p.itens.map((i) => i.id));
  if (donos.has(PLACA)) ctx.addIssue({ code: 'custom', path: ['itens'], message: `o id "${PLACA}" é reservado` });
  p.logica.regras.forEach((r, i) => {
    for (const id of [...r.condicoes.map((k) => k.item), r.acao.item])
      if (!donos.has(id)) ctx.addIssue({ code: 'custom', path: ['logica', 'regras', i], message: `a peça "${id}" não existe no projeto` });
  });
  if (p.placaId) donos.add(PLACA);
  const vistos = new Set<string>();
  p.ligacoes.forEach((l, i) => {
    const erro = (message: string) => ctx.addIssue({ code: 'custom', path: ['ligacoes', i], message });
    for (const ponta of [l.de, l.para]) if (!donos.has(ponta.item)) erro(`a ponta "${ponta.item}" não existe no projeto`);
    const par = [chavePonta(l.de), chavePonta(l.para)].sort();
    if (par[0] === par[1]) erro('as duas pontas são o mesmo pino');
    for (const chave of [l.id, par.join('\n')]) {
      if (vistos.has(chave)) erro('ligação repetida');
      vistos.add(chave);
    }
  });
});
export type ConteudoProjeto = z.infer<typeof ConteudoProjeto>;

export interface Projeto {
  id: string;
  revisao: number;
  criadoEm: string;
  atualizadoEm: string;
  excluidoEm: string | null;
  conteudo: ConteudoProjeto;
  /** Presente quando o servidor usa contas. "ver": as mudanças não são gravadas. */
  acesso?: 'dono' | 'editar' | 'ver';
  /** Atividade da qual o projeto faz parte. */
  trabalho?: { id: string; atividadeId: string; titulo: string; prazo: string | null } | null;
}

export interface ResumoProjeto {
  id: string;
  nome: string;
  autor: string;
  turma: string;
  placaId: string | null;
  totalItens: number;
  atualizadoEm: string;
  excluidoEm: string | null;
  trabalho?: Projeto['trabalho'];
}

export const ArquivoProjeto = z.strictObject({
  formato: z.literal('openlab-projeto'),
  versaoEsquema: z.literal([1, 2, 3, 4, 5, VERSAO_ESQUEMA]),
  conteudo: ConteudoProjeto,
});
export type ArquivoProjeto = z.infer<typeof ArquivoProjeto>;

/** Projeto pronto distribuído em catalogo/modelos. */
export const ModeloProjeto = z.strictObject({
  id: z.string().min(1),
  resumo: z.string().min(1),
  conteudo: ConteudoProjeto,
});
export type ModeloProjeto = z.infer<typeof ModeloProjeto>;

export function conteudoVazio(nome: string): ConteudoProjeto {
  return { nome, autor: '', turma: '', ideia: { descricao: '', requisitos: [] }, placaId: null, itens: [], ligacoes: [], posicoes: {}, materiais: { ajustes: {}, extras: [] }, logica: LOGICA_PADRAO, codigo: CODIGO_PADRAO, encaixes: {}, pcb: PCB_PADRAO, gabinete: GABINETE_PADRAO, documentacao: DOCUMENTACAO_PADRAO, revisao: null };
}

export function paraArquivo(conteudo: ConteudoProjeto): ArquivoProjeto {
  return { formato: 'openlab-projeto', versaoEsquema: VERSAO_ESQUEMA, conteudo };
}

/** Menor designador livre para o prefixo. */
export function proximaRef(itens: ItemProjeto[], prefixo: string): string {
  const usadas = new Set(itens.map((i) => i.ref));
  let n = 1;
  while (usadas.has(`${prefixo}${n}`)) n++;
  return `${prefixo}${n}`;
}

export function adicionarItem(conteudo: ConteudoProjeto, componente: Componente, id: string): ConteudoProjeto {
  const item: ItemProjeto = {
    id,
    ref: proximaRef(conteudo.itens, componente.prefixo),
    componenteId: componente.id,
    parametros: Object.fromEntries(componente.parametros.map((p) => [p.id, p.padrao])),
  };
  return { ...conteudo, itens: [...conteudo.itens, item] };
}

const semChave = <T>(r: Record<string, T>, k: string): Record<string, T> => { const { [k]: _, ...resto } = r; return resto; };
export function removerItem(conteudo: ConteudoProjeto, itemId: string): ConteudoProjeto {
  const { [itemId]: _, ...posicoes } = conteudo.posicoes;
  const { [itemId]: __, ...encaixes } = conteudo.encaixes;
  return {
    ...conteudo, posicoes, encaixes,
    pcb: { ...conteudo.pcb, posicoes: semChave(conteudo.pcb.posicoes, itemId), conexoes: semChave(conteudo.pcb.conexoes, itemId) },
    gabinete: { ...conteudo.gabinete, locais: semChave(conteudo.gabinete.locais, itemId), naTampa: semChave(conteudo.gabinete.naTampa, itemId) },
    itens: conteudo.itens.filter((i) => i.id !== itemId),
    ligacoes: conteudo.ligacoes.filter((l) => l.de.item !== itemId && l.para.item !== itemId),
    logica: { ...conteudo.logica, regras: conteudo.logica.regras.filter((r) => r.acao.item !== itemId && !r.condicoes.some((k) => k.item === itemId)) },
  };
}

export function alterarParametro(conteudo: ConteudoProjeto, itemId: string, parametro: string, valor: string): ConteudoProjeto {
  return {
    ...conteudo,
    itens: conteudo.itens.map((i) => (i.id === itemId ? { ...i, parametros: { ...i.parametros, [parametro]: valor } } : i)),
  };
}

export function nomeArquivo(nome: string): string {
  return nome.normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'projeto';
}

export interface Pendencia { itemRef: string | null; texto: string }

/** Itens que este projeto cita e o catálogo desta instalação não tem. Ocorre ao importar de outra escola. */
export function pendenciasDeCatalogo(conteudo: ConteudoProjeto, placas: Placa[], componentes: Componente[]): Pendencia[] {
  const pendencias: Pendencia[] = [];
  if (conteudo.placaId && !placas.some((p) => p.id === conteudo.placaId))
    pendencias.push({ itemRef: null, texto: `A placa "${conteudo.placaId}" não existe no catálogo desta instalação.` });
  for (const item of conteudo.itens)
    if (!componentes.some((c) => c.id === item.componenteId))
      pendencias.push({ itemRef: item.ref, texto: `${item.ref}: o componente "${item.componenteId}" não existe no catálogo desta instalação.` });
  for (const l of conteudo.ligacoes)
    for (const ponta of [l.de, l.para]) {
      const item = conteudo.itens.find((i) => i.id === ponta.item);
      const donoConhecido = item ? componentes.some((c) => c.id === item.componenteId) : placas.some((p) => p.id === conteudo.placaId);
      if (donoConhecido && !resolverPonta(conteudo, { placas, componentes }, ponta))
        pendencias.push({ itemRef: item?.ref ?? null, texto: `Uma ligação usa o pino "${ponta.pino}" de ${item?.ref ?? 'placa'}, que não existe no catálogo desta instalação.` });
    }
  return pendencias;
}
