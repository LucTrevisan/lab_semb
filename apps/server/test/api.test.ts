import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { conteudoVazio, type Projeto } from '@openlab/core';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { criarApp } from '../src/app.ts';
import { carregarCatalogo } from '../src/catalogo.ts';
import { RepositorioProjetos } from '../src/repositorio.ts';

const catalogo = carregarCatalogo(resolve(import.meta.dirname, '../../../catalogo'));
let app: FastifyInstance;
let repositorio: RepositorioProjetos;

beforeEach(() => {
  repositorio = new RepositorioProjetos(':memory:');
  app = criarApp({ repositorio, catalogo });
});
afterEach(async () => { await app.close(); repositorio.fechar(); });

const pedir = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: object) => app.inject({ method, url, payload });
const criar = async (nome = 'Teste') => (await pedir('POST', '/api/projetos', { nome })).json<Projeto>();

describe('projetos', () => {
  it('cria, grava e lê de volta', async () => {
    const p = await criar();
    const r = await pedir('PUT', `/api/projetos/${p.id}`, { revisao: 1, conteudo: { ...p.conteudo, turma: 'Técnico 1' } });
    expect(r.json().revisao).toBe(2);
    expect((await pedir('GET', `/api/projetos/${p.id}`)).json().conteudo.turma).toBe('Técnico 1');
    expect((await pedir('GET', '/api/projetos')).json()).toMatchObject([{ nome: 'Teste', turma: 'Técnico 1', totalItens: 0 }]);
  });

  it('não sobrescreve alteração feita em outra janela', async () => {
    const p = await criar();
    const url = `/api/projetos/${p.id}`;
    await pedir('PUT', url, { revisao: 1, conteudo: { ...p.conteudo, nome: 'Primeira' } });
    const r = await pedir('PUT', url, { revisao: 1, conteudo: { ...p.conteudo, nome: 'Segunda' } });
    expect(r.statusCode).toBe(409);
    expect((await pedir('GET', url)).json().conteudo.nome).toBe('Primeira');
  });

  it('cria a partir do projeto de validação, exporta e importa sem perda', async () => {
    const p = (await pedir('POST', '/api/projetos', { modeloId: 'monitor-ambiente-esp32c3' })).json<Projeto>();
    expect(p.conteudo.placaId).toBe('esp32-c3-super-mini');
    const exp = await pedir('GET', `/api/projetos/${p.id}/exportar`);
    expect(exp.headers['content-disposition']).toMatch(/filename="[a-z0-9-]+\.openlab\.json"/);
    const imp = (await pedir('POST', '/api/projetos/importar', exp.json())).json<Projeto>();
    expect(imp.id).not.toBe(p.id);
    expect(imp.conteudo).toEqual(p.conteudo);
  });

  it('duplica sem alterar o original', async () => {
    const p = await criar();
    const copia = (await pedir('POST', `/api/projetos/${p.id}/duplicar`)).json<Projeto>();
    expect(copia.conteudo.nome).toBe('Teste (cópia)');
    expect((await pedir('GET', '/api/projetos')).json()).toHaveLength(2);
  });

  it('passa pela lixeira antes da exclusão definitiva', async () => {
    const { id } = await criar();
    expect((await pedir('DELETE', `/api/projetos/${id}?definitivo=1`)).statusCode).toBe(404);
    expect((await pedir('DELETE', `/api/projetos/${id}`)).statusCode).toBe(204);
    expect((await pedir('GET', `/api/projetos/${id}`)).statusCode).toBe(404);
    expect((await pedir('GET', '/api/projetos?lixeira=1')).json()).toHaveLength(1);
    expect((await pedir('POST', `/api/projetos/${id}/restaurar`)).statusCode).toBe(200);
    await pedir('DELETE', `/api/projetos/${id}`);
    expect((await pedir('DELETE', `/api/projetos/${id}?definitivo=1`)).statusCode).toBe(204);
    expect((await pedir('GET', '/api/projetos?lixeira=1')).json()).toEqual([]);
  });

  it('recusa dados inválidos com mensagem', async () => {
    const p = await criar();
    for (const r of [
      await pedir('POST', '/api/projetos', { nome: ' ' }),
      await pedir('POST', '/api/projetos/importar', { qualquer: 1 }),
      await pedir('PUT', `/api/projetos/${p.id}`, { revisao: 1, conteudo: { nome: 'x' } }),
    ]) {
      expect(r.statusCode).toBe(400);
      expect(r.json().mensagem).toBeTruthy();
    }
    expect((await pedir('POST', '/api/projetos', { modeloId: 'nao-existe' })).statusCode).toBe(404);
  });
});

describe('persistência', () => {
  it('mantém os projetos ao reabrir o banco', () => {
    const pasta = mkdtempSync(join(tmpdir(), 'openlab-'));
    const arquivo = join(pasta, 'b.sqlite');
    const a = new RepositorioProjetos(arquivo);
    const { id, conteudo } = a.criar(conteudoVazio('Persistente'));
    a.fechar();
    const b = new RepositorioProjetos(arquivo);
    expect(b.obter(id)?.conteudo).toEqual(conteudo);
    b.fechar();
    rmSync(pasta, { recursive: true });
  });
});

describe('compatibilidade com a fase 1', () => {
  const antigo = {
    nome: 'Antigo', autor: 'Ana', turma: '', ideia: { descricao: '', requisitos: [] }, placaId: 'arduino-uno',
    itens: [{ id: 'a', ref: 'R1', componenteId: 'resistor', parametros: { valor: '220 Ω' } }],
  };
  const { ligacoes, posicoes, materiais, logica, codigo, encaixes, pcb, gabinete, documentacao, revisao } = conteudoVazio('x');
  const novos = { ligacoes, posicoes, materiais, logica, codigo, encaixes, pcb, gabinete, documentacao, revisao };

  it('abre projeto gravado antes das ligações', () => {
    const pasta = mkdtempSync(join(tmpdir(), 'openlab-'));
    const arquivo = join(pasta, 'b.sqlite');
    new RepositorioProjetos(arquivo).fechar();
    const db = new DatabaseSync(arquivo);
    db.prepare("INSERT INTO projetos (id, revisao, criado_em, atualizado_em, excluido_em, conteudo) VALUES ('p', 3, '2026-01-01', '2026-01-01', NULL, ?)").run(JSON.stringify(antigo));
    db.close();
    const r = new RepositorioProjetos(arquivo);
    expect(r.obter('p')).toMatchObject({ revisao: 3, conteudo: { ...antigo, ...novos } });
    expect(r.listar(false)).toHaveLength(1);
    r.fechar();
    rmSync(pasta, { recursive: true });
  });

  it('importa arquivo de versão 1', async () => {
    const r = await pedir('POST', '/api/projetos/importar', { formato: 'openlab-projeto', versaoEsquema: 1, conteudo: antigo });
    expect(r.json().conteudo).toEqual({ ...antigo, ...novos });
  });
});

describe('catálogo', () => {
  it('não tem arquivos com problema', () => expect(catalogo.problemas).toEqual([]));

  it('tem as sete placas do escopo', () => expect(catalogo.placas.map((p) => p.id).sort()).toEqual([
    'arduino-nano', 'arduino-uno', 'esp32-c3-super-mini', 'esp32-devkit', 'esp32-s3-devkitc-1', 'raspberry-pi-pico', 'raspberry-pi-pico-w',
  ]));

  it('tem GND e alimentação em toda placa, e os pinos citados na alimentação existem', () => {
    for (const p of catalogo.placas) {
      expect(p.pinos.some((x) => x.tipo === 'gnd'), p.id).toBe(true);
      for (const a of p.alimentacao.filter((x) => x.pino !== 'USB'))
        expect(p.pinos.some((x) => x.rotulo === a.pino), `${p.id}: ${a.pino}`).toBe(true);
    }
  });

  it('não repete GPIO na mesma placa', () => {
    for (const p of catalogo.placas) {
      const n = p.pinos.flatMap((x) => (x.gpio === undefined ? [] : [x.gpio]));
      expect(new Set(n).size, p.id).toBe(n.length);
    }
  });

  it('isola um arquivo inválido e mantém os demais', () => {
    const pasta = mkdtempSync(join(tmpdir(), 'openlab-'));
    for (const d of ['placas', 'componentes', 'modelos']) mkdirSync(join(pasta, d));
    writeFileSync(join(pasta, 'placas/quebrada.json'), '{ "id": ');
    writeFileSync(join(pasta, 'placas/arduino-uno.json'), JSON.stringify(catalogo.placas.find((p) => p.id === 'arduino-uno')));
    const c = carregarCatalogo(pasta);
    expect(c.placas).toHaveLength(1);
    expect(c.problemas.map((p) => p.arquivo)).toEqual(['placas/quebrada.json']);
    rmSync(pasta, { recursive: true });
  });
});
