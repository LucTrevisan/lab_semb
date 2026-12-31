import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { ConteudoProjeto, type Projeto, type ResumoProjeto } from '@openlab/core';

interface Linha {
  id: string; revisao: number; criado_em: string; atualizado_em: string; excluido_em: string | null; conteudo: string;
}

/** Cada posição é uma mudança no banco, aplicada uma vez. Nunca altere uma que já foi publicada: acrescente outra. */
const MIGRACOES = [`
  ALTER TABLE projetos ADD COLUMN dono_id TEXT;
  CREATE INDEX projetos_por_dono ON projetos (dono_id);
  CREATE TABLE usuarios (id TEXT PRIMARY KEY, login TEXT NOT NULL UNIQUE, nome TEXT NOT NULL, papel TEXT NOT NULL, admin INTEGER NOT NULL, ativo INTEGER NOT NULL, trocar_senha INTEGER NOT NULL, senha TEXT NOT NULL, criado_em TEXT NOT NULL) STRICT;
  CREATE TABLE sessoes (token TEXT PRIMARY KEY, usuario_id TEXT NOT NULL REFERENCES usuarios ON DELETE CASCADE, expira_em INTEGER NOT NULL) STRICT;
  CREATE TABLE turmas (id TEXT PRIMARY KEY, professor_id TEXT NOT NULL REFERENCES usuarios, nome TEXT NOT NULL, periodo TEXT NOT NULL, arquivada INTEGER NOT NULL, criada_em TEXT NOT NULL) STRICT;
  CREATE TABLE matriculas (turma_id TEXT NOT NULL REFERENCES turmas ON DELETE CASCADE, aluno_id TEXT NOT NULL REFERENCES usuarios ON DELETE CASCADE, PRIMARY KEY (turma_id, aluno_id)) STRICT;
  CREATE TABLE compartilhamentos (turma_id TEXT NOT NULL REFERENCES turmas ON DELETE CASCADE, projeto_id TEXT NOT NULL REFERENCES projetos ON DELETE CASCADE, PRIMARY KEY (turma_id, projeto_id)) STRICT;
  CREATE TABLE atividades (id TEXT PRIMARY KEY, turma_id TEXT NOT NULL REFERENCES turmas, conteudo TEXT NOT NULL, modo TEXT NOT NULL, prazo TEXT, aceita_atraso INTEGER NOT NULL, publicada INTEGER NOT NULL, criada_em TEXT NOT NULL) STRICT;
  CREATE INDEX atividades_por_turma ON atividades (turma_id);
  CREATE TABLE trabalhos (id TEXT PRIMARY KEY, atividade_id TEXT NOT NULL REFERENCES atividades ON DELETE CASCADE, nome TEXT NOT NULL, projeto_id TEXT REFERENCES projetos ON DELETE SET NULL) STRICT;
  CREATE INDEX trabalhos_por_atividade ON trabalhos (atividade_id);
  CREATE INDEX trabalhos_por_projeto ON trabalhos (projeto_id);
  CREATE TABLE trabalho_membros (trabalho_id TEXT NOT NULL REFERENCES trabalhos ON DELETE CASCADE, aluno_id TEXT NOT NULL REFERENCES usuarios ON DELETE CASCADE, PRIMARY KEY (trabalho_id, aluno_id)) STRICT;
  CREATE INDEX membros_por_aluno ON trabalho_membros (aluno_id);
  CREATE TABLE entregas (id TEXT PRIMARY KEY, trabalho_id TEXT NOT NULL REFERENCES trabalhos ON DELETE CASCADE, numero INTEGER NOT NULL, conteudo TEXT NOT NULL, comentario TEXT NOT NULL, entregue_em TEXT NOT NULL, entregue_por TEXT REFERENCES usuarios ON DELETE SET NULL, atrasada INTEGER NOT NULL, avaliacao TEXT, UNIQUE (trabalho_id, numero)) STRICT;
  CREATE TABLE biblioteca (id TEXT PRIMARY KEY, autor_id TEXT REFERENCES usuarios ON DELETE SET NULL, conteudo TEXT NOT NULL, criada_em TEXT NOT NULL) STRICT;
`];

export type ResultadoGravacao =
  | { tipo: 'ok'; projeto: Projeto } | { tipo: 'inexistente' } | { tipo: 'conflito'; revisaoAtual: number };

export class RepositorioProjetos {
  /** Compartilhado com as contas e as turmas, que ficam no mesmo arquivo. */
  readonly db: DatabaseSync;

  constructor(caminho: string) {
    if (caminho !== ':memory:') mkdirSync(dirname(caminho), { recursive: true });
    this.db = new DatabaseSync(caminho);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS projetos (
        id TEXT PRIMARY KEY,
        revisao INTEGER NOT NULL,
        criado_em TEXT NOT NULL,
        atualizado_em TEXT NOT NULL,
        excluido_em TEXT,
        conteudo TEXT NOT NULL
      ) STRICT;
      CREATE INDEX IF NOT EXISTS projetos_por_data ON projetos (excluido_em, atualizado_em DESC);
    `);
    this.migrar(caminho);
  }

  private migrar(caminho: string) {
    const { user_version: versao } = this.db.prepare('PRAGMA user_version').get() as { user_version: number };
    if (versao > MIGRACOES.length) throw new Error('Este banco de dados foi criado por uma versão mais nova do Lab IoT. Atualize o programa.');
    if (versao < MIGRACOES.length) {
      const temDados = this.db.prepare('SELECT 1 FROM projetos LIMIT 1').get();
      const copia = `${caminho}.antes-da-versao-${versao + 1}`;
      if (temDados && caminho !== ':memory:' && !existsSync(copia)) this.db.prepare('VACUUM INTO ?').run(copia);
      for (let v = versao; v < MIGRACOES.length; v++) {
        this.db.exec('BEGIN IMMEDIATE');
        try { this.db.exec(MIGRACOES[v]!); this.db.exec(`PRAGMA user_version = ${v + 1}`); this.db.exec('COMMIT'); } catch (e) { this.db.exec('ROLLBACK'); throw e; }
      }
    }
    this.db.exec('PRAGMA foreign_keys = ON');
  }

  listar(lixeira: boolean): ResumoProjeto[] { return this.resumos('(excluido_em IS NOT NULL) = ?', lixeira ? 1 : 0); }

  /** "filtro" é um trecho de SQL escrito no próprio servidor, com os valores em "parametros". */
  resumos(filtro: string, ...parametros: (string | number)[]): ResumoProjeto[] {
    const linhas = this.db.prepare(`
      SELECT id, atualizado_em, excluido_em,
        conteudo ->> '$.nome' AS nome, conteudo ->> '$.autor' AS autor, conteudo ->> '$.turma' AS turma,
        conteudo ->> '$.placaId' AS placa, json_array_length(conteudo, '$.itens') AS total
      FROM projetos WHERE ${filtro} ORDER BY atualizado_em DESC, rowid DESC
    `).all(...parametros) as Record<string, string | number | null>[];
    return linhas.map((l) => ({
      id: String(l.id), nome: String(l.nome), autor: String(l.autor), turma: String(l.turma),
      placaId: l.placa === null ? null : String(l.placa), totalItens: Number(l.total),
      atualizadoEm: String(l.atualizado_em), excluidoEm: l.excluido_em === null ? null : String(l.excluido_em),
    }));
  }

  obter(id: string): Projeto | null {
    const l = this.db.prepare('SELECT * FROM projetos WHERE id = ?').get(id) as Linha | undefined;
    return l ? {
      id: l.id, revisao: l.revisao, criadoEm: l.criado_em, atualizadoEm: l.atualizado_em, excluidoEm: l.excluido_em,
      // Projetos gravados por versões anteriores recebem aqui os campos novos.
      conteudo: ConteudoProjeto.parse(JSON.parse(l.conteudo)),
    } : null;
  }

  criar(conteudo: ConteudoProjeto, donoId: string | null = null): Projeto {
    const id = randomUUID();
    const agora = new Date().toISOString();
    this.db.prepare('INSERT INTO projetos (id, revisao, criado_em, atualizado_em, conteudo, dono_id) VALUES (?, 1, ?, ?, ?, ?)').run(id, agora, agora, JSON.stringify(conteudo), donoId);
    return this.obter(id)!;
  }

  /** Só grava se ninguém alterou o projeto desde a revisão informada. */
  gravar(id: string, revisao: number, conteudo: ConteudoProjeto): ResultadoGravacao {
    const r = this.db.prepare(`
      UPDATE projetos SET conteudo = ?, revisao = revisao + 1, atualizado_em = ?
      WHERE id = ? AND revisao = ? AND excluido_em IS NULL
    `).run(JSON.stringify(conteudo), new Date().toISOString(), id, revisao);
    const atual = this.obter(id);
    if (!atual || atual.excluidoEm) return { tipo: 'inexistente' };
    return r.changes === 1 ? { tipo: 'ok', projeto: atual } : { tipo: 'conflito', revisaoAtual: atual.revisao };
  }

  moverParaLixeira(id: string): boolean {
    return this.db.prepare('UPDATE projetos SET excluido_em = ? WHERE id = ? AND excluido_em IS NULL')
      .run(new Date().toISOString(), id).changes === 1;
  }

  restaurar(id: string): boolean {
    return this.db.prepare('UPDATE projetos SET excluido_em = NULL WHERE id = ? AND excluido_em IS NOT NULL').run(id).changes === 1;
  }

  /** Só alcança projetos que já estão na lixeira. */
  excluirDefinitivamente(id: string): boolean {
    return this.db.prepare('DELETE FROM projetos WHERE id = ? AND excluido_em IS NOT NULL').run(id).changes === 1;
  }

  fechar(): void {
    this.db.close();
  }
}
