import type { ConteudoAtividade, ConteudoProjeto, Notas, Publicacao, ResumoProjeto, ResumoTrabalho, Rubrica } from '@openlab/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { mensagem, pedir } from './api.ts';

export interface Usuario { id: string; login: string; nome: string; papel: 'professor' | 'aluno'; admin: boolean; ativo: boolean; trocarSenha: boolean }
export interface EstadoSessao { contas: boolean; usuario: Usuario | null; precisaCodigo: boolean }
export interface Turma { id: string; nome: string; periodo: string; arquivada: boolean; professor: string; alunos: number; atividades: number }
export interface Pessoa { id: string; nome: string; login: string }
export interface Aluno extends Pessoa { ativo: boolean; entrou: boolean }
export interface Credencial { nome: string; login: string; senha: string | null }
export interface Atividade { id: string; turmaId: string; turma: string; conteudo: ConteudoAtividade; publicacao: Publicacao; criadaEm: string }
export interface Avaliacao { rubrica: Rubrica; notas: Notas; comentario: string; publicada: boolean; atualizadaEm: string }
export interface Entrega { id: string; trabalhoId: string; numero: number; entregueEm: string; entreguePor: string; comentario: string; atrasada: boolean; avaliacao: Avaliacao | null }
export interface Trabalho { id: string; atividadeId: string; nome: string; projetoId: string | null; membros: Pessoa[]; entregas: Entrega[]; resumo?: ResumoTrabalho | null; atualizadoEm?: string | null }
export interface AtividadeDoAluno { id: string; turma: string; titulo: string; prazo: string | null; modo: Publicacao['modo']; comecou: boolean; entregas: number; avaliada: boolean }
export interface DetalheTurma { turma: Turma; alunos: Aluno[]; atividades: { id: string; titulo: string; publicacao: Publicacao; trabalhos: number; entregues: number; avaliados: number }[]; compartilhados: ResumoProjeto[] }
export interface ItemBiblioteca { id: string; titulo: string; resumo: string; autorId: string; autor: string; criadaEm: string; temProjeto: boolean }
type DadosTurma = Pick<Turma, 'nome' | 'periodo' | 'arquivada'>;
type DadosAtividade = { conteudo: ConteudoAtividade; publicacao: Publicacao };

export const escola = {
  sessao: () => pedir<EstadoSessao>('GET', '/api/sessao'),
  primeira: (d: { nome: string; login: string; senha: string; codigo: string }) => pedir<Usuario>('POST', '/api/contas/primeira', d),
  entrar: (login: string, senha: string) => pedir<Usuario>('POST', '/api/sessao', { login, senha }),
  sair: () => pedir<void>('DELETE', '/api/sessao'),
  trocarSenha: (atual: string, nova: string) => pedir<Usuario>('POST', '/api/sessao/senha', { atual, nova }),
  professores: () => pedir<Usuario[]>('GET', '/api/contas/professores'),
  novoProfessor: (nome: string, login: string) => pedir<Usuario & { senha: string }>('POST', '/api/contas/professores', { nome, login }),
  novaSenha: (id: string) => pedir<Credencial>('POST', `/api/contas/${id}/senha`),
  editarConta: (id: string, nome: string, ativo: boolean) => pedir<Usuario>('PUT', `/api/contas/${id}`, { nome, ativo }),
  excluirConta: (id: string) => pedir<void>('DELETE', `/api/contas/${id}`),
  turmas: () => pedir<{ turmas: Turma[]; atividades: AtividadeDoAluno[] }>('GET', '/api/turmas'),
  turma: (id: string) => pedir<DetalheTurma>('GET', `/api/turmas/${id}`),
  criarTurma: (nome: string, periodo: string) => pedir<Turma>('POST', '/api/turmas', { nome, periodo }),
  editarTurma: (id: string, d: DadosTurma) => pedir<Turma>('PUT', `/api/turmas/${id}`, d),
  excluirTurma: (id: string) => pedir<void>('DELETE', `/api/turmas/${id}`),
  compartilhados: () => pedir<{ turma: string; projetos: ResumoProjeto[] }[]>('GET', '/api/compartilhados'),
  incluirAlunos: (id: string, alunos: { nome: string; login: string | null }[]) => pedir<Credencial[]>('POST', `/api/turmas/${id}/alunos`, { alunos }),
  tirarAluno: (id: string, aluno: string) => pedir<void>('DELETE', `/api/turmas/${id}/alunos/${aluno}`),
  compartilhar: (id: string, projeto: string) => pedir<void>('PUT', `/api/turmas/${id}/projetos/${projeto}`),
  descompartilhar: (id: string, projeto: string) => pedir<void>('DELETE', `/api/turmas/${id}/projetos/${projeto}`),
  criarAtividade: (turma: string, d: DadosAtividade) => pedir<Atividade>('POST', `/api/turmas/${turma}/atividades`, d),
  atividade: (id: string) => pedir<{ atividade: Atividade; alunos?: Aluno[]; trabalhos?: Trabalho[]; trabalho?: Trabalho | null }>('GET', `/api/atividades/${id}`),
  editarAtividade: (id: string, d: DadosAtividade) => pedir<Atividade>('PUT', `/api/atividades/${id}`, d),
  excluirAtividade: (id: string) => pedir<void>('DELETE', `/api/atividades/${id}`),
  equipes: (id: string, equipes: { id: string | null; nome: string; membros: string[] }[]) => pedir<void>('PUT', `/api/atividades/${id}/equipes`, { equipes }),
  comecar: (id: string) => pedir<{ projetoId: string }>('POST', `/api/atividades/${id}/comecar`),
  trabalho: (id: string) => pedir<{ trabalho: Trabalho; atividade: Atividade; professor: boolean }>('GET', `/api/trabalhos/${id}`),
  entregar: (id: string, comentario: string) => pedir<Entrega>('POST', `/api/trabalhos/${id}/entregas`, { comentario }),
  entrega: (id: string) => pedir<{ entrega: Entrega; conteudo: ConteudoProjeto; trabalho: { id: string; atividadeId: string; titulo: string; nome: string } }>('GET', `/api/entregas/${id}`),
  avaliar: (id: string, d: { notas: Notas; comentario: string; publicada: boolean }) => pedir<Entrega>('PUT', `/api/entregas/${id}/avaliacao`, d),
  biblioteca: () => pedir<ItemBiblioteca[]>('GET', '/api/biblioteca'),
  daBiblioteca: (id: string) => pedir<ConteudoAtividade>('GET', `/api/biblioteca/${id}`),
  guardar: (c: ConteudoAtividade) => pedir<{ id: string }>('POST', '/api/biblioteca', c),
  tirarDaBiblioteca: (id: string) => pedir<void>('DELETE', `/api/biblioteca/${id}`),
};

/** Carrega ao abrir e quando "chave" muda. Mantém o último dado enquanto recarrega. */
export function useCarga<T>(chave: string, carregar: () => Promise<T>) {
  const [dado, setDado] = useState<T | null>(null);
  const [erro, setErro] = useState('');
  const n = useRef(0), f = useRef(carregar);
  f.current = carregar;
  const recarregar = useCallback(async () => {
    const vez = ++n.current;
    try { const d = await f.current(); if (vez === n.current) { setDado(d); setErro(''); } } catch (e) { if (vez === n.current) setErro(mensagem(e)); }
  }, []);
  useEffect(() => { setDado(null); void recarregar(); return () => { n.current++; }; }, [chave, recarregar]);
  return { dado, erro, recarregar };
}
