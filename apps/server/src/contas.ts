import { createHash, randomBytes, randomInt, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

export interface Usuario { id: string; login: string; nome: string; papel: 'professor' | 'aluno'; admin: boolean; ativo: boolean; trocarSenha: boolean }
interface Linha { id: string; login: string; nome: string; papel: 'professor' | 'aluno'; admin: number; ativo: number; trocar_senha: number; senha: string }
const DURACAO_MS = 12 * 3600_000;
const derivar = (senha: string, sal: Buffer) => new Promise<Buffer>((ok, falha) => scrypt(senha.normalize('NFKC'), sal, 32, { N: 16384, r: 8, p: 1 }, (e, k) => (e ? falha(e) : ok(k))));
export async function cifrarSenha(senha: string): Promise<string> { const sal = randomBytes(16); return `${sal.toString('hex')}:${(await derivar(senha, sal)).toString('hex')}`; }
async function conferir(senha: string, guardada: string): Promise<boolean> {
  const [sal = '', chave = ''] = guardada.split(':'), k = await derivar(senha, Buffer.from(sal, 'hex'));
  return chave.length === 64 && timingSafeEqual(k, Buffer.from(chave, 'hex'));
}
const SILABAS = 'ba be bo ca co cu da de do fa fe fo ga go la le lo ma me mo na ne no pa pe po ra re ro sa se so ta te to va ve vo'.split(' ');
/** Fácil de ler em papel: sem letras que se confundem. */
export const senhaSorteada = () => `${Array.from({ length: 4 }, () => SILABAS[randomInt(SILABAS.length)]).join('')}-${randomInt(1000, 10_000)}`;
const resumo = (token: string) => createHash('sha256').update(token).digest('hex');
const SENHA_FALSA = `${'0'.repeat(32)}:${'0'.repeat(64)}`;

export function transacao<T>(db: DatabaseSync, f: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try { const r = f(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

export class RepositorioContas {
  private db: DatabaseSync;
  constructor(db: DatabaseSync) { this.db = db; }
  private ler = (l: Linha | undefined): Usuario | null => l ? { id: l.id, login: l.login, nome: l.nome, papel: l.papel, admin: !!l.admin, ativo: !!l.ativo, trocarSenha: !!l.trocar_senha } : null;

  existem(): boolean { return this.db.prepare('SELECT 1 FROM usuarios LIMIT 1').get() !== undefined; }
  obter(id: string): Usuario | null { return this.ler(this.db.prepare('SELECT * FROM usuarios WHERE id = ?').get(id) as Linha | undefined); }
  porLogin(login: string): Usuario | null { return this.ler(this.db.prepare('SELECT * FROM usuarios WHERE login = ?').get(login) as Linha | undefined); }
  professores(): Usuario[] { return (this.db.prepare("SELECT * FROM usuarios WHERE papel = 'professor' ORDER BY nome").all() as unknown as Linha[]).map((l) => this.ler(l)!); }

  inserir(d: { login: string; nome: string; papel: 'professor' | 'aluno'; admin?: boolean; trocarSenha: boolean }, cifrada: string): Usuario {
    const id = randomUUID();
    this.db.prepare('INSERT INTO usuarios (id, login, nome, papel, admin, ativo, trocar_senha, senha, criado_em) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)')
      .run(id, d.login, d.nome, d.papel, d.admin ? 1 : 0, d.trocarSenha ? 1 : 0, cifrada, new Date().toISOString());
    return this.obter(id)!;
  }
  /** A primeira conta administra o servidor e recebe os projetos que já existiam. null se outra pessoa foi mais rápida. */
  async primeira(d: { login: string; nome: string; senha: string }): Promise<Usuario | null> {
    const cifrada = await cifrarSenha(d.senha);
    return transacao(this.db, () => {
      if (this.existem()) return null;
      const u = this.inserir({ login: d.login, nome: d.nome, papel: 'professor', admin: true, trocarSenha: false }, cifrada);
      this.db.prepare('UPDATE projetos SET dono_id = ? WHERE dono_id IS NULL').run(u.id);
      return u;
    });
  }
  renomear(id: string, nome: string): void { this.db.prepare('UPDATE usuarios SET nome = ? WHERE id = ?').run(nome, id); }
  ativar(id: string, ativo: boolean): void {
    this.db.prepare('UPDATE usuarios SET ativo = ? WHERE id = ?').run(ativo ? 1 : 0, id);
    if (!ativo) this.db.prepare('DELETE FROM sessoes WHERE usuario_id = ?').run(id);
  }
  /** Encerra todas as sessões da pessoa. */
  async definirSenha(id: string, senha: string, trocar: boolean): Promise<void> {
    const cifrada = await cifrarSenha(senha);
    this.db.prepare('UPDATE usuarios SET senha = ?, trocar_senha = ? WHERE id = ?').run(cifrada, trocar ? 1 : 0, id);
    this.db.prepare('DELETE FROM sessoes WHERE usuario_id = ?').run(id);
  }
  async senhaConfere(login: string, senha: string): Promise<Usuario | null> {
    const l = this.db.prepare('SELECT * FROM usuarios WHERE login = ?').get(login) as Linha | undefined;
    // Calcula mesmo sem conta: o tempo da resposta não revela quais usuários existem.
    const ok = await conferir(senha, l?.senha ?? SENHA_FALSA);
    return ok && l?.ativo ? this.ler(l) : null;
  }
  abrirSessao(id: string): string {
    const token = randomBytes(32).toString('base64url'), agora = Date.now();
    this.db.prepare('DELETE FROM sessoes WHERE expira_em < ?').run(agora);
    this.db.prepare('INSERT INTO sessoes VALUES (?, ?, ?)').run(resumo(token), id, agora + DURACAO_MS);
    return token;
  }
  daSessao(token: string): Usuario | null {
    const chave = resumo(token), agora = Date.now();
    const l = this.db.prepare('SELECT u.*, s.expira_em FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id WHERE s.token = ? AND s.expira_em > ? AND u.ativo = 1').get(chave, agora) as (Linha & { expira_em: number }) | undefined;
    // Quem está usando não é desconectado no meio da aula.
    if (l && l.expira_em - agora < DURACAO_MS / 2) this.db.prepare('UPDATE sessoes SET expira_em = ? WHERE token = ?').run(agora + DURACAO_MS, chave);
    return this.ler(l);
  }
  fecharSessao(token: string): void { this.db.prepare('DELETE FROM sessoes WHERE token = ?').run(resumo(token)); }
}

/** Freia a tentativa de adivinhar senhas. */
export class LimiteTentativas {
  private falhas = new Map<string, { n: number; ate: number }>();
  private max: number;
  private janelaMs: number;
  constructor(max: number, janelaMs: number) { this.max = max; this.janelaMs = janelaMs; }
  bloqueado(chave: string): boolean { const f = this.falhas.get(chave); return !!f && f.ate > Date.now() && f.n >= this.max; }
  falhou(chave: string): void {
    const agora = Date.now(), f = this.falhas.get(chave);
    if (this.falhas.size > 5000) for (const [k, x] of this.falhas) if (x.ate < agora) this.falhas.delete(k);
    this.falhas.set(chave, f && f.ate > agora ? { n: f.n + 1, ate: f.ate } : { n: 1, ate: agora + this.janelaMs });
  }
  acertou(chave: string): void { this.falhas.delete(chave); }
}
