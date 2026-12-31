import { ArquivoProjeto, ConteudoProjeto, conteudoVazio, type Projeto, type ResumoProjeto } from '@openlab/core';
import type { Catalogo } from '../dados/api.ts';
import { publico } from '../dados/edicao.ts';
import { novoId } from '../dados/ids.ts';

// Faz, no navegador, o papel das rotas de projeto do servidor (apps/server/src/app.ts), com as mesmas regras e respostas.

class Erro extends Error { readonly status: number; constructor(status: number, mensagem: string) { super(mensagem); this.status = status; } }
const naoEncontrado = () => new Erro(404, 'Projeto não encontrado.');

let banco: Promise<IDBDatabase> | null = null;
const abrir = () => (banco ??= new Promise<IDBDatabase>((ok, falha) => {
  const p = indexedDB.open('openlab-demo', 1);
  p.onupgradeneeded = () => { p.result.createObjectStore('projetos', { keyPath: 'id' }); };
  p.onsuccess = () => { p.result.onversionchange = () => { p.result.close(); banco = null; }; ok(p.result); };
  p.onerror = () => { banco = null; falha(new Erro(500, 'O navegador não permitiu guardar projetos. Saia da janela anônima ou libere o armazenamento deste site.')); };
}));

/** Uma transação por pedido: duas abas nunca gravam uma por cima da outra. */
async function usar<T>(modo: IDBTransactionMode, tarefa: (s: IDBObjectStore, devolver: (v: T) => void, recusar: (e: Erro) => void) => void): Promise<T> {
  const t = (await abrir()).transaction('projetos', modo);
  return new Promise<T>((ok, falha) => {
    let valor: T, erro: Erro | null = null;
    t.oncomplete = () => ok(valor);
    t.onabort = () => falha(erro ?? new Erro(500, t.error?.name === 'QuotaExceededError' ? 'O espaço deste navegador acabou. Exporte e exclua projetos antigos.' : 'O navegador não gravou o projeto.'));
    tarefa(t.objectStore('projetos'), (v) => { valor = v; }, (e) => { erro = e; t.abort(); });
  });
}
/** Projetos gravados por versões anteriores recebem aqui os campos novos. */
const completar = (p: Projeto): Projeto => ({ ...p, conteudo: ConteudoProjeto.parse(p.conteudo) });
const agora = () => new Date().toISOString();

async function criar(conteudo: ConteudoProjeto): Promise<Projeto> {
  const p: Projeto = { id: novoId(), revisao: 1, criadoEm: agora(), atualizadoEm: agora(), excluidoEm: null, conteudo };
  return usar<Projeto>('readwrite', (s, ok) => { s.add(p); ok(p); });
}
const mudar = (id: string, f: (p: Projeto) => Projeto | null) => usar<Projeto>('readwrite', (s, ok, recusar) => {
  const r = s.get(id);
  r.onsuccess = () => {
    if (!r.result) { recusar(naoEncontrado()); return; }
    try { const novo = f(completar(r.result as Projeto)); if (novo) { s.put(novo); ok(novo); } else s.delete(id); }
    catch (e) { recusar(e instanceof Erro ? e : new Erro(500, 'O projeto guardado está danificado.')); }
  };
});
async function obter(id: string): Promise<Projeto> {
  const p = await usar<Projeto | undefined>('readonly', (s, ok) => { const r = s.get(id); r.onsuccess = () => ok(r.result as Projeto | undefined); });
  if (!p || p.excluidoEm) throw naoEncontrado();
  return completar(p);
}
async function listar(lixeira: boolean): Promise<ResumoProjeto[]> {
  const todos = await usar<Projeto[]>('readonly', (s, ok) => { const r = s.getAll(); r.onsuccess = () => ok(r.result as Projeto[]); });
  return todos.filter((p) => !!p.excluidoEm === lixeira).sort((a, b) => b.atualizadoEm.localeCompare(a.atualizadoEm))
    .map(({ id, atualizadoEm, excluidoEm, conteudo: c }) => ({ id, nome: c.nome, autor: c.autor, turma: c.turma, placaId: c.placaId, totalItens: c.itens.length, atualizadoEm, excluidoEm }));
}

let catalogo: Promise<Catalogo> | null = null;
const lerCatalogo = () => (catalogo ??= fetch(publico('catalogo.json')).then((r) => { if (!r.ok) throw new Error(); return r.json() as Promise<Catalogo>; }).catch(() => { catalogo = null; throw new Erro(500, 'O catálogo não carregou. Verifique a conexão com a internet.'); }));

function importar(bruto: unknown): Promise<Projeto> {
  const r = ArquivoProjeto.safeParse(bruto);
  if (!r.success) throw new Erro(400, r.error.issues.map((i) => `${i.path.join('.') || 'arquivo'}: ${i.message}`).join('\n'));
  return criar(r.data.conteudo);
}

async function rota(metodo: string, url: URL, corpo: unknown): Promise<unknown> {
  const caminho = url.pathname, [, id, acao] = /^\/api\/projetos\/([^/]+)(?:\/(\w+))?$/.exec(caminho) ?? [];
  if (metodo === 'GET') {
    if (caminho === '/api/catalogo') return lerCatalogo();
    if (caminho === '/api/sessao') return { contas: false, usuario: null, precisaCodigo: false };
    if (caminho === '/api/ia') return { ativa: false };
    if (caminho === '/api/firmware') return { ativo: false, local: false };
    if (caminho === '/api/kicad') return { ativo: false };
    if (caminho === '/api/projetos') return listar(url.searchParams.get('lixeira') === '1');
    if (id && !acao) return obter(id);
  }
  if (metodo === 'POST') {
    if (caminho === '/api/projetos') {
      const { nome, modeloId } = corpo as { nome?: string; modeloId?: string };
      if (modeloId === undefined) return criar(conteudoVazio(nome!.trim()));
      const m = (await lerCatalogo()).modelos.find((x) => x.id === modeloId);
      if (!m) throw new Erro(404, 'Projeto pronto não encontrado.');
      return criar(m.conteudo);
    }
    if (id === 'importar') return importar(corpo);
    if (id && acao === 'duplicar') { const { conteudo } = await obter(id); return criar({ ...conteudo, nome: `${conteudo.nome.slice(0, 112)} (cópia)` }); }
    if (id && acao === 'restaurar') return mudar(id, (p) => ({ ...p, excluidoEm: null }));
  }
  if (metodo === 'PUT' && id && !acao) {
    const { revisao, conteudo } = corpo as { revisao: number; conteudo: ConteudoProjeto }, r = ConteudoProjeto.safeParse(conteudo);
    if (!r.success) throw new Erro(400, r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n'));
    return mudar(id, (p) => {
      if (p.excluidoEm) throw naoEncontrado();
      if (p.revisao !== revisao) throw new Erro(409, 'O projeto foi alterado em outra janela.');
      return { ...p, revisao: revisao + 1, atualizadoEm: agora(), conteudo: r.data };
    });
  }
  if (metodo === 'DELETE' && id && !acao) {
    const definitivo = url.searchParams.get('definitivo') === '1';
    await mudar(id, (p) => { if (!!p.excluidoEm !== definitivo) throw naoEncontrado(); return definitivo ? null : { ...p, excluidoEm: agora() }; });
    return undefined;
  }
  throw new Erro(404, 'Disponível só na versão instalada do Lab IoT.');
}

export async function responder(url: string, init: RequestInit = {}): Promise<Response> {
  try {
    const r = await rota(init.method ?? 'GET', new URL(url, 'http://demo'), typeof init.body === 'string' ? JSON.parse(init.body) : undefined);
    return r === undefined ? new Response(null, { status: 204 }) : Response.json(r);
  } catch (e) {
    if (!(e instanceof Erro)) console.error(e);
    return Response.json({ mensagem: e instanceof Erro ? e.message : 'Falha interna da demonstração.' }, { status: e instanceof Erro ? e.status : 500 });
  }
}
