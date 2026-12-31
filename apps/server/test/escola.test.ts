import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { atividadeDeProjeto, conteudoVazio, type ConteudoProjeto } from '@openlab/core';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { criarApp } from '../src/app.ts';
import { carregarCatalogo } from '../src/catalogo.ts';
import { RepositorioProjetos } from '../src/repositorio.ts';

const catalogo = carregarCatalogo(resolve(import.meta.dirname, '../../../catalogo'));
const irrigacao = catalogo.modelos.find((m) => m.id === 'irrigacao-automatica')!.conteudo;
let app: FastifyInstance, repo: RepositorioProjetos;
beforeEach(() => { repo = new RepositorioProjetos(':memory:'); app = criarApp({ repositorio: repo, catalogo, codigoInstalacao: '12345678' }); });
afterEach(async () => { await app.close(); repo.fechar(); });

type Metodo = 'GET' | 'POST' | 'PUT' | 'DELETE';
class Pessoa {
  cookie = '';
  async pedir(method: Metodo, url: string, payload?: object, extra: object = {}) {
    const r = await app.inject({ method, url: `/api${url}`, payload, headers: { ...(this.cookie && { cookie: this.cookie }), ...extra } });
    const c = r.headers['set-cookie']; if (c) this.cookie = String(c).split(';')[0]!;
    return { status: r.statusCode, corpo: r.body ? r.json() : null, cabecalhos: r.headers };
  }
}
const SENHA = 'segredo-longo';
async function professor(): Promise<Pessoa> { const p = new Pessoa(); expect((await p.pedir('POST', '/contas/primeira', { nome: 'Prof. Um', login: 'prof', senha: SENHA })).status).toBe(201); return p; }
async function entrar(login: string, senha: string, nova = `${login}-nova-senha`): Promise<Pessoa> {
  const p = new Pessoa();
  expect((await p.pedir('POST', '/sessao', { login, senha })).status).toBe(200);
  expect((await p.pedir('POST', '/sessao/senha', { atual: senha, nova })).status).toBe(200);
  return p;
}
async function turma(prof: Pessoa, nomes = ['Ana Lima', 'Beto Sá', 'Cris Paz']) {
  const t = (await prof.pedir('POST', '/turmas', { nome: 'Eletrônica 1', periodo: '2027/1' })).corpo as { id: string };
  const contas = (await prof.pedir('POST', `/turmas/${t.id}/alunos`, { alunos: nomes.map((nome) => ({ nome })) })).corpo as { login: string; senha: string }[];
  return { id: t.id, contas, alunos: await Promise.all(contas.map((c) => entrar(c.login, c.senha))) };
}
const publicacao = { modo: 'individual', prazo: null, aceitaAtraso: true, publicada: true };
const atividade = async (prof: Pessoa, turmaId: string, p: object = {}, c: object = {}) =>
  (await prof.pedir('POST', `/turmas/${turmaId}/atividades`, { conteudo: { ...atividadeDeProjeto(irrigacao, catalogo), ...c }, publicacao: { ...publicacao, ...p } })).corpo as { id: string };

describe('contas', () => {
  it('sem contas, funciona aberto; a primeira conta recebe os projetos e fecha o acesso', async () => {
    const ninguem = new Pessoa(), p = (await ninguem.pedir('POST', '/projetos', { nome: 'Antigo' })).corpo;
    expect((await ninguem.pedir('GET', '/turmas')).status).toBe(409);
    const prof = await professor();
    expect((await ninguem.pedir('GET', '/projetos')).status).toBe(401);
    expect((await ninguem.pedir('GET', `/projetos/${p.id}`)).status).toBe(401);
    expect((await prof.pedir('GET', '/projetos')).corpo).toMatchObject([{ nome: 'Antigo' }]);
    expect((await ninguem.pedir('POST', '/contas/primeira', { nome: 'Outro', login: 'outro', senha: SENHA })).status).toBe(403);
  });
  it('de outro computador, a primeira conta exige o código do servidor', async () => {
    const p = new Pessoa(), d = { nome: 'X', login: 'xis', senha: SENHA }, fora = { 'x-forwarded-for': '10.0.0.9' };
    expect((await p.pedir('POST', '/contas/primeira', d, fora)).status).toBe(403);
    expect((await p.pedir('POST', '/contas/primeira', { ...d, codigo: '12345678' }, fora)).status).toBe(201);
  });
  it('cookie protegido, saída encerra a sessão e senhas não ficam legíveis no banco', async () => {
    const prof = await professor(), velho = prof.cookie;
    expect(repo.db.prepare('SELECT senha FROM usuarios').get()!.senha).not.toContain(SENHA);
    expect(velho.length).toBeGreaterThan(50);
    expect(JSON.stringify(repo.db.prepare('SELECT * FROM sessoes').all())).not.toContain(velho.split('=')[1]);
    const r = await prof.pedir('POST', '/sessao', { login: 'PROF', senha: SENHA });
    expect(String(r.cabecalhos['set-cookie'])).toMatch(/HttpOnly; SameSite=Strict/);
    const antigo = new Pessoa(); antigo.cookie = prof.cookie;
    await prof.pedir('DELETE', '/sessao');
    expect((await antigo.pedir('GET', '/projetos')).status).toBe(401);
  });
  it('freia tentativas e recusa pedidos de outro site', async () => {
    const prof = await professor(), p = new Pessoa();
    for (let i = 0; i < 8; i++) expect((await p.pedir('POST', '/sessao', { login: 'prof', senha: 'errada' })).status).toBe(401);
    expect((await p.pedir('POST', '/sessao', { login: 'prof', senha: SENHA })).status).toBe(429);
    expect((await prof.pedir('POST', '/projetos', { nome: 'X' }, { 'sec-fetch-site': 'cross-site' })).status).toBe(403);
  });
  it('obriga a trocar a senha provisória e deixa o professor criar outra', async () => {
    const prof = await professor(), t = await turma(prof, ['Ana Lima', 'Ana B. Lima']);
    expect(t.contas.map((c) => c.login)).toEqual(['ana.lima', 'ana.lima2']);
    const { alunos } = (await prof.pedir('GET', `/turmas/${t.id}`)).corpo, id = alunos.find((a: { login: string }) => a.login === 'ana.lima').id;
    const nova = (await prof.pedir('POST', `/contas/${id}/senha`)).corpo.senha as string;
    expect((await t.alunos[0]!.pedir('GET', '/projetos')).status).toBe(401);
    const ana = new Pessoa();
    expect((await ana.pedir('POST', '/sessao', { login: 'ana.lima', senha: nova })).corpo.trocarSenha).toBe(true);
    expect((await ana.pedir('GET', '/projetos')).status).toBe(403);
    expect((await t.alunos[1]!.pedir('POST', `/contas/${id}/senha`)).status).toBe(403);
  });
});

describe('turmas e entregas', () => {
  it('percorre uma atividade completa, da criação à nota', async () => {
    const prof = await professor(), t = await turma(prof), [ana, beto] = t.alunos as [Pessoa, Pessoa];
    const a = await atividade(prof, t.id);
    expect((await ana.pedir('GET', '/turmas')).corpo.atividades).toMatchObject([{ id: a.id, comecou: false }]);
    const vista = (await ana.pedir('GET', `/atividades/${a.id}`)).corpo;
    expect(vista.atividade.conteudo.referencia).toBeNull();
    expect(vista.atividade.conteudo.textos.requisitos).toContain('umidade');

    const { projetoId } = (await ana.pedir('POST', `/atividades/${a.id}/comecar`)).corpo;
    expect((await ana.pedir('POST', `/atividades/${a.id}/comecar`)).corpo.projetoId).toBe(projetoId);
    const p = (await ana.pedir('GET', `/projetos/${projetoId}`)).corpo;
    expect(p).toMatchObject({ acesso: 'editar', trabalho: { atividadeId: a.id }, conteudo: { autor: 'Ana Lima', turma: 'Eletrônica 1', placaId: null } });
    expect(p.conteudo.ideia.requisitos).toHaveLength(3);
    const feito: ConteudoProjeto = { ...irrigacao, ideia: p.conteudo.ideia };
    expect((await ana.pedir('PUT', `/projetos/${projetoId}`, { revisao: 1, conteudo: feito })).status).toBe(200);
    expect((await ana.pedir('DELETE', `/projetos/${projetoId}`)).status).toBe(403);

    // O colega não vê; o professor vê e não altera.
    expect((await beto.pedir('GET', `/projetos/${projetoId}`)).status).toBe(404);
    expect((await prof.pedir('GET', `/projetos/${projetoId}`)).corpo.acesso).toBe('ver');
    expect((await prof.pedir('PUT', `/projetos/${projetoId}`, { revisao: 2, conteudo: feito })).status).toBe(403);
    expect((await prof.pedir('GET', `/atividades/${a.id}`)).corpo.trabalhos).toMatchObject([{ nome: 'Ana Lima', resumo: { pecas: irrigacao.itens.length, erros: 0 } }]);

    const e1 = (await ana.pedir('POST', `/trabalhos/${p.trabalho.id}/entregas`, { comentario: 'Pronto' })).corpo;
    await ana.pedir('PUT', `/projetos/${projetoId}`, { revisao: 2, conteudo: { ...feito, itens: feito.itens, nome: 'Mudou depois' } });
    const e2 = (await ana.pedir('POST', `/trabalhos/${p.trabalho.id}/entregas`, {})).corpo;
    expect([e1.numero, e2.numero, e1.atrasada]).toEqual([1, 2, false]);
    expect((await prof.pedir('GET', `/entregas/${e1.id}`)).corpo.conteudo.nome).toBe(irrigacao.nome);
    expect((await beto.pedir('GET', `/entregas/${e1.id}`)).status).toBe(404);

    const notas = { circuito: 3, funcionamento: 2, programacao: 2, organizacao: 2, documentacao: 1 };
    const url = `/entregas/${e2.id}/avaliacao`;
    expect((await ana.pedir('PUT', url, { notas, comentario: '', publicada: true })).status).toBe(403);
    expect((await prof.pedir('PUT', url, { notas, comentario: 'Bom', publicada: true })).status).toBe(400);
    expect((await prof.pedir('PUT', url, { notas, comentario: 'Bom', publicada: false })).status).toBe(200);
    expect((await ana.pedir('GET', `/trabalhos/${p.trabalho.id}`)).corpo.trabalho.entregas[0].avaliacao).toBeNull();
    await prof.pedir('PUT', url, { notas: { ...notas, equipe: 3 }, comentario: 'Bom', publicada: true });
    expect((await ana.pedir('GET', `/trabalhos/${p.trabalho.id}`)).corpo.trabalho.entregas[0].avaliacao).toMatchObject({ comentario: 'Bom', notas: { equipe: 3 } });
  });

  it('equipes dividem o mesmo projeto, e quem não tem equipe não começa', async () => {
    const prof = await professor(), t = await turma(prof), [ana, beto, cris] = t.alunos as [Pessoa, Pessoa, Pessoa];
    const a = await atividade(prof, t.id, { modo: 'equipe' }, { inicio: 'referencia' });
    const { alunos } = (await prof.pedir('GET', `/atividades/${a.id}`)).corpo as { alunos: { id: string }[] };
    expect((await ana.pedir('POST', `/atividades/${a.id}/comecar`)).status).toBe(400);
    const equipe = { id: null, nome: 'Equipe 1', membros: [alunos[0]!.id, alunos[1]!.id] };
    expect((await prof.pedir('PUT', `/atividades/${a.id}/equipes`, { equipes: [equipe, { id: null, nome: 'E2', membros: [alunos[0]!.id] }] })).status).toBe(400);
    expect((await prof.pedir('PUT', `/atividades/${a.id}/equipes`, { equipes: [equipe] })).status).toBe(204);
    const x = (await ana.pedir('POST', `/atividades/${a.id}/comecar`)).corpo.projetoId;
    expect((await beto.pedir('POST', `/atividades/${a.id}/comecar`)).corpo.projetoId).toBe(x);
    expect((await beto.pedir('GET', `/projetos/${x}`)).corpo).toMatchObject({ acesso: 'editar', conteudo: { autor: 'Equipe 1: Ana Lima, Beto Sá', placaId: irrigacao.placaId } });
    expect((await cris.pedir('POST', `/atividades/${a.id}/comecar`)).status).toBe(400);
    expect((await prof.pedir('PUT', `/atividades/${a.id}/equipes`, { equipes: [] })).status).toBe(400);
  });

  it('respeita prazo, publicação e turma', async () => {
    const prof = await professor(), t = await turma(prof), [ana] = t.alunos as [Pessoa];
    const rascunho = await atividade(prof, t.id, { publicada: false });
    expect((await ana.pedir('GET', `/atividades/${rascunho.id}`)).status).toBe(404);
    for (const [aceitaAtraso, status] of [[false, 400], [true, 201]] as const) {
      const a = await atividade(prof, t.id, { prazo: '2020-01-01T00:00:00.000Z', aceitaAtraso });
      await ana.pedir('POST', `/atividades/${a.id}/comecar`);
      const w = (await ana.pedir('GET', `/atividades/${a.id}`)).corpo.trabalho.id, r = await ana.pedir('POST', `/trabalhos/${w}/entregas`, {});
      expect(r.status).toBe(status);
      if (aceitaAtraso) expect(r.corpo.atrasada).toBe(true);
    }
    // Outro professor não alcança a turma nem os alunos.
    const outra = (await prof.pedir('POST', '/contas/professores', { nome: 'Prof. Dois', login: 'dois' })).corpo, dois = await entrar('dois', outra.senha);
    expect((await dois.pedir('GET', `/turmas/${t.id}`)).status).toBe(404);
    expect((await dois.pedir('GET', '/contas/professores')).status).toBe(403);
    const alunoId = (await prof.pedir('GET', `/turmas/${t.id}`)).corpo.alunos[0].id;
    expect((await dois.pedir('POST', `/contas/${alunoId}/senha`)).status).toBe(404);
  });

  it('compartilha para leitura, guarda na biblioteca e exclui sem deixar restos', async () => {
    const prof = await professor(), t = await turma(prof), [ana, beto] = t.alunos as [Pessoa, Pessoa];
    const p = (await prof.pedir('POST', '/projetos', { modeloId: 'sistema-alarme' })).corpo;
    expect((await ana.pedir('GET', `/projetos/${p.id}`)).status).toBe(404);
    await prof.pedir('PUT', `/turmas/${t.id}/projetos/${p.id}`);
    expect((await ana.pedir('GET', '/compartilhados')).corpo[0].projetos[0].id).toBe(p.id);
    expect((await ana.pedir('GET', `/projetos/${p.id}`)).corpo.acesso).toBe('ver');
    expect((await ana.pedir('PUT', `/projetos/${p.id}`, { revisao: 1, conteudo: p.conteudo })).status).toBe(403);
    expect((await ana.pedir('POST', `/projetos/${p.id}/duplicar`)).status).toBe(201);

    const b = (await prof.pedir('POST', '/biblioteca', atividadeDeProjeto(irrigacao, catalogo))).corpo;
    expect((await prof.pedir('GET', '/biblioteca')).corpo).toMatchObject([{ id: b.id, temProjeto: true }]);
    expect((await ana.pedir('GET', `/biblioteca/${b.id}`)).status).toBe(403);

    const a = await atividade(prof, t.id), px = (await ana.pedir('POST', `/atividades/${a.id}/comecar`)).corpo.projetoId;
    const py = (await beto.pedir('POST', `/atividades/${a.id}/comecar`)).corpo.projetoId;
    const { alunos } = (await prof.pedir('GET', `/turmas/${t.id}`)).corpo as { alunos: { id: string; nome: string }[] };
    expect((await prof.pedir('DELETE', `/contas/${alunos.find((x) => x.nome === 'Beto Sá')!.id}`)).status).toBe(204);
    expect(repo.obter(py)).toBeNull();
    expect((await prof.pedir('DELETE', `/turmas/${t.id}`)).status).toBe(400);
    expect((await prof.pedir('DELETE', `/atividades/${a.id}`)).status).toBe(204);
    expect((await ana.pedir('GET', `/projetos/${px}`)).corpo.acesso).toBe('dono');
    expect((await prof.pedir('DELETE', `/turmas/${t.id}`)).status).toBe(204);
  });
});

it('atualiza um banco da versão anterior, guarda uma cópia e não perde projetos', () => {
  const pasta = mkdtempSync(join(tmpdir(), 'openlab-mig-')), caminho = join(pasta, 'b.sqlite');
  try {
    const db = new DatabaseSync(caminho);
    db.exec('CREATE TABLE projetos (id TEXT PRIMARY KEY, revisao INTEGER NOT NULL, criado_em TEXT NOT NULL, atualizado_em TEXT NOT NULL, excluido_em TEXT, conteudo TEXT NOT NULL) STRICT');
    const { documentacao: _, ...antigo } = conteudoVazio('Da versão anterior');
    db.prepare("INSERT INTO projetos VALUES ('a', 4, 'x', 'x', NULL, ?)").run(JSON.stringify(antigo)); db.close();
    for (let i = 0; i < 2; i++) { const r = new RepositorioProjetos(caminho); expect(r.obter('a')).toMatchObject({ revisao: 4, conteudo: { nome: 'Da versão anterior', documentacao: { rubrica: null } } }); r.fechar(); }
    expect(existsSync(`${caminho}.antes-da-versao-1`)).toBe(true);
  } finally { rmSync(pasta, { recursive: true }); }
});
