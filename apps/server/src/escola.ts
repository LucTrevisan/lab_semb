import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { ConteudoAtividade, ConteudoProjeto, projetoInicial, type Notas, type Publicacao, type Projeto, type ResumoProjeto, type Rubrica } from '@openlab/core';
import { transacao, type Usuario } from './contas.ts';
import type { RepositorioProjetos } from './repositorio.ts';

type L = Record<string, string | number | null>;
const agora = () => new Date().toISOString();
export interface Pessoa { id: string; nome: string; login: string }
export interface Turma { id: string; nome: string; periodo: string; arquivada: boolean; professorId: string; professor: string; alunos: number; atividades: number }
export interface Atividade { id: string; turmaId: string; turma: string; professorId: string; conteudo: ConteudoAtividade; publicacao: Publicacao; criadaEm: string }
export interface Avaliacao { rubrica: Rubrica; notas: Notas; comentario: string; publicada: boolean; atualizadaEm: string }
export interface Entrega { id: string; trabalhoId: string; numero: number; entregueEm: string; entreguePor: string; comentario: string; atrasada: boolean; avaliacao: Avaliacao | null }
export interface Trabalho { id: string; atividadeId: string; nome: string; projetoId: string | null; membros: Pessoa[]; entregas: Entrega[] }

/** Turmas, atividades, entregas e biblioteca. As permissões são conferidas em rotasEscola.ts. */
export class RepositorioEscola {
  private db: DatabaseSync;
  private projetos: RepositorioProjetos;
  constructor(projetos: RepositorioProjetos) { this.projetos = projetos; this.db = projetos.db; }
  private todos = (sql: string, ...p: (string | number | null)[]) => this.db.prepare(sql).all(...p) as L[];
  private um = (sql: string, ...p: (string | number | null)[]) => this.db.prepare(sql).get(...p) as L | undefined;
  private fazer = (sql: string, ...p: (string | number | null)[]) => Number(this.db.prepare(sql).run(...p).changes);

  // Turmas
  private lerTurma = (l: L): Turma => ({ id: String(l.id), nome: String(l.nome), periodo: String(l.periodo), arquivada: !!l.arquivada, professorId: String(l.professor_id), professor: String(l.professor), alunos: Number(l.alunos), atividades: Number(l.atividades) });
  private static TURMA = `SELECT t.*, u.nome AS professor, (SELECT count(*) FROM matriculas m WHERE m.turma_id = t.id) AS alunos,
    (SELECT count(*) FROM atividades a WHERE a.turma_id = t.id) AS atividades FROM turmas t JOIN usuarios u ON u.id = t.professor_id`;
  turmasDe(u: Usuario): Turma[] {
    return (u.papel === 'professor' ? this.todos(`${RepositorioEscola.TURMA} WHERE t.professor_id = ? ORDER BY t.arquivada, t.nome`, u.id)
      : this.todos(`${RepositorioEscola.TURMA} JOIN matriculas mm ON mm.turma_id = t.id AND mm.aluno_id = ? WHERE t.arquivada = 0 ORDER BY t.nome`, u.id)).map(this.lerTurma);
  }
  turma(id: string): Turma | null { const l = this.um(`${RepositorioEscola.TURMA} WHERE t.id = ?`, id); return l ? this.lerTurma(l) : null; }
  criarTurma(professorId: string, nome: string, periodo: string): Turma {
    const id = randomUUID();
    this.fazer('INSERT INTO turmas VALUES (?, ?, ?, ?, 0, ?)', id, professorId, nome, periodo, agora());
    return this.turma(id)!;
  }
  editarTurma(id: string, d: { nome: string; periodo: string; arquivada: boolean }): void { this.fazer('UPDATE turmas SET nome = ?, periodo = ?, arquivada = ? WHERE id = ?', d.nome, d.periodo, d.arquivada ? 1 : 0, id); }
  excluirTurma(id: string): boolean { return this.fazer('DELETE FROM turmas WHERE id = ? AND NOT EXISTS (SELECT 1 FROM atividades WHERE turma_id = ?)', id, id) === 1; }

  private pessoa = (l: L): Pessoa => ({ id: String(l.id), nome: String(l.nome), login: String(l.login) });
  alunos(turmaId: string): (Pessoa & { ativo: boolean; entrou: boolean })[] {
    return this.todos('SELECT u.* FROM matriculas m JOIN usuarios u ON u.id = m.aluno_id WHERE m.turma_id = ? ORDER BY u.nome', turmaId).map((l) => ({ ...this.pessoa(l), ativo: !!l.ativo, entrou: !l.trocar_senha }));
  }
  matricular(turmaId: string, alunoId: string): void { this.fazer('INSERT OR IGNORE INTO matriculas VALUES (?, ?)', turmaId, alunoId); }
  desmatricular(turmaId: string, alunoId: string): boolean { return this.fazer('DELETE FROM matriculas WHERE turma_id = ? AND aluno_id = ?', turmaId, alunoId) === 1; }
  matriculado(turmaId: string, alunoId: string): boolean { return !!this.um('SELECT 1 FROM matriculas WHERE turma_id = ? AND aluno_id = ?', turmaId, alunoId); }
  professorDoAluno(professorId: string, alunoId: string): boolean { return !!this.um('SELECT 1 FROM matriculas m JOIN turmas t ON t.id = m.turma_id WHERE t.professor_id = ? AND m.aluno_id = ?', professorId, alunoId); }

  // Projetos compartilhados com a turma, só para leitura e cópia
  compartilhar(turmaId: string, projetoId: string): void { this.fazer('INSERT OR IGNORE INTO compartilhamentos VALUES (?, ?)', turmaId, projetoId); }
  descompartilhar(turmaId: string, projetoId: string): boolean { return this.fazer('DELETE FROM compartilhamentos WHERE turma_id = ? AND projeto_id = ?', turmaId, projetoId) === 1; }
  compartilhados(turmaId: string): ResumoProjeto[] { return this.projetos.resumos('excluido_em IS NULL AND id IN (SELECT projeto_id FROM compartilhamentos WHERE turma_id = ?)', turmaId); }

  // Atividades
  private lerAtividade = (l: L): Atividade => ({
    id: String(l.id), turmaId: String(l.turma_id), turma: String(l.turma), professorId: String(l.professor_id), criadaEm: String(l.criada_em), conteudo: ConteudoAtividade.parse(JSON.parse(String(l.conteudo))),
    publicacao: { modo: l.modo as Publicacao['modo'], prazo: l.prazo === null ? null : String(l.prazo), aceitaAtraso: !!l.aceita_atraso, publicada: !!l.publicada },
  });
  private static ATIVIDADE = 'SELECT a.*, t.nome AS turma, t.professor_id FROM atividades a JOIN turmas t ON t.id = a.turma_id';
  atividades(turmaId: string): Atividade[] { return this.todos(`${RepositorioEscola.ATIVIDADE} WHERE a.turma_id = ? ORDER BY a.criada_em DESC, a.rowid DESC`, turmaId).map(this.lerAtividade); }
  atividade(id: string): Atividade | null { const l = this.um(`${RepositorioEscola.ATIVIDADE} WHERE a.id = ?`, id); return l ? this.lerAtividade(l) : null; }
  criarAtividade(turmaId: string, c: ConteudoAtividade, p: Publicacao): Atividade {
    const id = randomUUID();
    this.fazer('INSERT INTO atividades VALUES (?, ?, ?, ?, ?, ?, ?, ?)', id, turmaId, JSON.stringify(c), p.modo, p.prazo, p.aceitaAtraso ? 1 : 0, p.publicada ? 1 : 0, agora());
    return this.atividade(id)!;
  }
  editarAtividade(id: string, c: ConteudoAtividade, p: Publicacao): void { this.fazer('UPDATE atividades SET conteudo = ?, modo = ?, prazo = ?, aceita_atraso = ?, publicada = ? WHERE id = ?', JSON.stringify(c), p.modo, p.prazo, p.aceitaAtraso ? 1 : 0, p.publicada ? 1 : 0, id); }
  /** As entregas e as notas são apagadas. Os projetos ficam com os alunos. */
  excluirAtividade(id: string): void {
    transacao(this.db, () => {
      this.fazer(`UPDATE projetos SET dono_id = (SELECT m.aluno_id FROM trabalhos w JOIN trabalho_membros m ON m.trabalho_id = w.id WHERE w.projeto_id = projetos.id ORDER BY m.rowid LIMIT 1)
        WHERE id IN (SELECT projeto_id FROM trabalhos WHERE atividade_id = ?)`, id);
      this.fazer('DELETE FROM atividades WHERE id = ?', id);
    });
  }

  // Trabalhos: uma pessoa ou uma equipe em uma atividade
  private lerEntrega = (l: L): Entrega => ({
    id: String(l.id), trabalhoId: String(l.trabalho_id), numero: Number(l.numero), entregueEm: String(l.entregue_em), entreguePor: String(l.por ?? 'Conta removida'), comentario: String(l.comentario), atrasada: !!l.atrasada,
    avaliacao: l.avaliacao === null ? null : JSON.parse(String(l.avaliacao)) as Avaliacao,
  });
  private static ENTREGA = 'SELECT e.id, e.trabalho_id, e.numero, e.entregue_em, e.comentario, e.atrasada, e.avaliacao, u.nome AS por FROM entregas e LEFT JOIN usuarios u ON u.id = e.entregue_por';
  private lerTrabalho = (l: L): Trabalho => ({
    id: String(l.id), atividadeId: String(l.atividade_id), nome: String(l.nome), projetoId: l.projeto_id === null ? null : String(l.projeto_id),
    membros: this.todos('SELECT u.* FROM trabalho_membros m JOIN usuarios u ON u.id = m.aluno_id WHERE m.trabalho_id = ? ORDER BY u.nome', String(l.id)).map(this.pessoa),
    entregas: this.todos(`${RepositorioEscola.ENTREGA} WHERE e.trabalho_id = ? ORDER BY e.numero DESC`, String(l.id)).map(this.lerEntrega),
  });
  trabalhos(atividadeId: string): Trabalho[] { return this.todos('SELECT * FROM trabalhos WHERE atividade_id = ? ORDER BY nome', atividadeId).map(this.lerTrabalho); }
  trabalho(id: string): Trabalho | null { const l = this.um('SELECT * FROM trabalhos WHERE id = ?', id); return l ? this.lerTrabalho(l) : null; }
  trabalhoDoAluno(atividadeId: string, alunoId: string): Trabalho | null {
    const l = this.um('SELECT w.* FROM trabalhos w JOIN trabalho_membros m ON m.trabalho_id = w.id WHERE w.atividade_id = ? AND m.aluno_id = ?', atividadeId, alunoId);
    return l ? this.lerTrabalho(l) : null;
  }
  trabalhoDoProjeto(projetoId: string): { trabalho: Trabalho; atividade: Atividade } | null {
    const l = this.um('SELECT * FROM trabalhos WHERE projeto_id = ?', projetoId);
    return l ? { trabalho: this.lerTrabalho(l), atividade: this.atividade(String(l.atividade_id))! } : null;
  }
  /** Cria o projeto na primeira vez e devolve o mesmo nas seguintes. */
  comecar(a: Atividade, u: Usuario): string | null {
    return transacao(this.db, () => {
      let w = this.trabalhoDoAluno(a.id, u.id);
      if (!w && a.publicacao.modo === 'equipe') return null;
      if (!w) {
        const id = randomUUID();
        this.fazer('INSERT INTO trabalhos VALUES (?, ?, ?, NULL)', id, a.id, u.nome);
        this.fazer('INSERT INTO trabalho_membros VALUES (?, ?)', id, u.id);
        w = this.trabalho(id)!;
      }
      if (w.projetoId) return w.projetoId;
      const autor = a.publicacao.modo === 'equipe' ? `${w.nome}: ${w.membros.map((m) => m.nome).join(', ')}` : u.nome;
      const p = this.projetos.criar(projetoInicial(a.conteudo, autor, a.turma), null);
      this.fazer('UPDATE trabalhos SET projeto_id = ? WHERE id = ?', p.id, w.id);
      return p.id;
    });
  }
  /** Substitui a divisão. Equipes que já começaram são mantidas e podem trocar de integrantes. Devolve o motivo da recusa. */
  definirEquipes(atividadeId: string, equipes: { id: string | null; nome: string; membros: string[] }[]): string | null {
    const atuais = this.trabalhos(atividadeId), ficam = new Set(equipes.map((e) => e.id));
    const perdida = atuais.find((w) => w.projetoId && !ficam.has(w.id));
    if (perdida) return `${perdida.nome} já começou a atividade e não pode ser removida.`;
    const estranha = equipes.find((e) => e.id && !atuais.some((w) => w.id === e.id));
    if (estranha) return `${estranha.nome} não pertence a esta atividade.`;
    const vazia = equipes.find((e) => !e.membros.length && atuais.find((w) => w.id === e.id)?.projetoId);
    if (vazia) return `${vazia.nome} já começou a atividade e precisa de um integrante.`;
    transacao(this.db, () => {
      for (const w of atuais) if (!ficam.has(w.id)) this.fazer('DELETE FROM trabalhos WHERE id = ?', w.id); else this.fazer('DELETE FROM trabalho_membros WHERE trabalho_id = ?', w.id);
      for (const e of equipes) {
        const id = e.id ?? randomUUID();
        if (e.id) this.fazer('UPDATE trabalhos SET nome = ? WHERE id = ?', e.nome, id); else this.fazer('INSERT INTO trabalhos VALUES (?, ?, ?, NULL)', id, atividadeId, e.nome);
        for (const m of e.membros) this.fazer('INSERT INTO trabalho_membros VALUES (?, ?)', id, m);
      }
    });
    return null;
  }

  // Entregas: uma cópia do projeto no momento do envio
  entregar(w: Trabalho, u: Usuario, conteudo: ConteudoProjeto, comentario: string, atrasada: boolean): Entrega {
    const id = randomUUID();
    this.fazer('INSERT INTO entregas VALUES (?, ?, (SELECT coalesce(max(numero), 0) + 1 FROM entregas WHERE trabalho_id = ?), ?, ?, ?, ?, ?, NULL)', id, w.id, w.id, JSON.stringify(conteudo), comentario, agora(), u.id, atrasada ? 1 : 0);
    return this.entrega(id)!.entrega;
  }
  entrega(id: string): { entrega: Entrega; conteudo: ConteudoProjeto } | null {
    const l = this.um(`${RepositorioEscola.ENTREGA} WHERE e.id = ?`, id);
    return l ? { entrega: this.lerEntrega(l), conteudo: this.conteudoEntrega(id) } : null;
  }
  conteudoEntrega(id: string): ConteudoProjeto { return ConteudoProjeto.parse(JSON.parse(String(this.um('SELECT conteudo FROM entregas WHERE id = ?', id)!.conteudo))); }
  avaliar(entregaId: string, a: Avaliacao): void { this.fazer('UPDATE entregas SET avaliacao = ? WHERE id = ?', JSON.stringify(a), entregaId); }

  // Biblioteca didática, comum aos professores do servidor
  biblioteca(): { id: string; titulo: string; resumo: string; autorId: string; autor: string; criadaEm: string; temProjeto: boolean }[] {
    return this.todos(`SELECT b.id, b.autor_id, b.criada_em, u.nome AS autor, b.conteudo ->> '$.titulo' AS titulo, b.conteudo ->> '$.textos.desafio' AS resumo, (b.conteudo ->> '$.referencia') IS NOT NULL AS tem
      FROM biblioteca b LEFT JOIN usuarios u ON u.id = b.autor_id ORDER BY titulo`).map((l) => ({ id: String(l.id), titulo: String(l.titulo), resumo: String(l.resumo ?? ''), autorId: String(l.autor_id ?? ''), autor: String(l.autor ?? 'Conta removida'), criadaEm: String(l.criada_em), temProjeto: !!l.tem }));
  }
  daBiblioteca(id: string): { conteudo: ConteudoAtividade; autorId: string } | null { const l = this.um('SELECT * FROM biblioteca WHERE id = ?', id); return l ? { conteudo: ConteudoAtividade.parse(JSON.parse(String(l.conteudo))), autorId: String(l.autor_id ?? '') } : null; }
  guardarNaBiblioteca(autorId: string, c: ConteudoAtividade): string { const id = randomUUID(); this.fazer('INSERT INTO biblioteca VALUES (?, ?, ?, ?)', id, autorId, JSON.stringify(c), agora()); return id; }
  tirarDaBiblioteca(id: string): void { this.fazer('DELETE FROM biblioteca WHERE id = ?', id); }

  // Acesso a projetos quando há contas
  projetosDe(u: Usuario, lixeira: boolean): ResumoProjeto[] {
    const lista = this.projetos.resumos(`(excluido_em IS NOT NULL) = ? AND (dono_id = ? OR id IN (SELECT w.projeto_id FROM trabalhos w JOIN trabalho_membros m ON m.trabalho_id = w.id WHERE m.aluno_id = ?))`, lixeira ? 1 : 0, u.id, u.id);
    return lista.map((p) => ({ ...p, trabalho: this.vinculo(p.id) }));
  }
  vinculo(projetoId: string): Projeto['trabalho'] {
    const l = this.um("SELECT w.id, a.id AS atividade, a.prazo, a.conteudo ->> '$.titulo' AS titulo FROM trabalhos w JOIN atividades a ON a.id = w.atividade_id WHERE w.projeto_id = ?", projetoId);
    return l ? { id: String(l.id), atividadeId: String(l.atividade), titulo: String(l.titulo), prazo: l.prazo === null ? null : String(l.prazo) } : null;
  }
  acesso(u: Usuario, projetoId: string): 'dono' | 'editar' | 'ver' | null {
    const p = this.um('SELECT dono_id FROM projetos WHERE id = ?', projetoId);
    if (!p) return null;
    if (p.dono_id === u.id) return 'dono';
    if (this.um('SELECT 1 FROM trabalhos w JOIN trabalho_membros m ON m.trabalho_id = w.id WHERE w.projeto_id = ? AND m.aluno_id = ?', projetoId, u.id)) return 'editar';
    if (this.um('SELECT 1 FROM trabalhos w JOIN atividades a ON a.id = w.atividade_id JOIN turmas t ON t.id = a.turma_id WHERE w.projeto_id = ? AND t.professor_id = ?', projetoId, u.id)) return 'ver';
    return this.um('SELECT 1 FROM compartilhamentos c JOIN matriculas m ON m.turma_id = c.turma_id JOIN turmas t ON t.id = c.turma_id WHERE c.projeto_id = ? AND m.aluno_id = ? AND t.arquivada = 0', projetoId, u.id) ? 'ver' : null;
  }

  /** Apaga a conta e tudo que é só dela: projetos próprios e trabalhos individuais, com as entregas. Trabalhos de equipe ficam com os colegas. */
  excluirAluno(id: string): void {
    transacao(this.db, () => {
      const so = 'SELECT m.trabalho_id FROM trabalho_membros m GROUP BY m.trabalho_id HAVING count(*) = 1 AND max(m.aluno_id) = ?';
      this.fazer(`DELETE FROM projetos WHERE dono_id = ? OR id IN (SELECT projeto_id FROM trabalhos WHERE id IN (${so}))`, id, id);
      this.fazer(`DELETE FROM trabalhos WHERE id IN (${so})`, id);
      this.fazer('DELETE FROM usuarios WHERE id = ?', id);
    });
  }
}
