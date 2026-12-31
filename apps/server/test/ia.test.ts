import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { aplicarProposta, conteudoVazio, type Proposta } from '@openlab/core';
import { afterEach, describe, expect, it } from 'vitest';
import { criarApp } from '../src/app.ts';
import { carregarCatalogo } from '../src/catalogo.ts';
import { criarIa } from '../src/ia.ts';
import { RepositorioProjetos } from '../src/repositorio.ts';

// Serviço simulado: confere o protocolo e o tratamento da resposta, não a qualidade de um modelo real.
const catalogo = carregarCatalogo(resolve(import.meta.dirname, '../../../catalogo'));
const RESPOSTA = {
  explicacao: 'Irrigação com relé', limitacoes: ['Calibre o sensor'], operacoes: [
    { tipo: 'placa', placaId: 'esp32-c3-super-mini', motivo: 'Tem Wi-Fi' },
    { tipo: 'adicionar', ref: 'U1', componenteId: 'umidade-solo-capacitivo', motivo: 'Mede o solo' },
    { tipo: 'adicionar', ref: 'K1', componenteId: 'rele-5v-1ch' }, { tipo: 'adicionar', ref: 'X1', componenteId: 'valvula-que-nao-existe' },
    { tipo: 'regra', condicoes: [{ ref: 'U1', leitura: 'umidade', op: 'menor', valor: 35 }], acao: { ref: 'K1', comando: 'ligar' } },
    { tipo: 'explodir' },
  ],
};
const fechar: (() => Promise<unknown> | void)[] = [];
afterEach(async () => { for (const f of fechar.splice(0).reverse()) await f(); });

async function servico(responder: (corpo: any, url: string) => { status?: number; corpo: unknown } | null) {
  const pedidos: { url: string; corpo: any; chave?: string }[] = [];
  const s: Server = createServer(async (req, res) => {
    let t = ''; for await (const p of req) t += p;
    const corpo = t ? JSON.parse(t) : null;
    pedidos.push({ url: req.url!, corpo, chave: req.headers.authorization });
    const r = responder(corpo, req.url!);
    if (r) res.writeHead(r.status ?? 200, { 'content-type': 'application/json' }).end(typeof r.corpo === 'string' ? r.corpo : JSON.stringify(r.corpo));
  });
  await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok));
  fechar.push(() => { s.closeAllConnections(); s.close(); });
  return { pedidos, url: `http://127.0.0.1:${(s.address() as AddressInfo).port}` };
}
function app(ia: ReturnType<typeof criarIa>, tempoIaMs?: number) {
  const repositorio = new RepositorioProjetos(':memory:');
  const a = criarApp({ repositorio, catalogo, ia, tempoIaMs });
  fechar.push(async () => { await a.close(); repositorio.fechar(); });
  return a;
}
const conteudo = { ...conteudoVazio('Horta'), autor: 'Fulano de Tal', turma: 'Turma Secreta' };
const pedir = (a: ReturnType<typeof app>) => a.inject({ method: 'POST', url: '/api/ia/proposta', payload: { pedido: 'irrigação', conteudo } });

describe('IA', () => {
  it('desligada, informa que não está configurada', async () => {
    const a = app(null);
    expect((await a.inject('/api/ia')).json()).toEqual({ ativa: false });
    expect((await pedir(a)).statusCode).toBe(503);
  });

  it('Ollama: a proposta passa pelas regras e o que não existe é recusado', async () => {
    const s = await servico((_, url) => ({ corpo: url === '/api/tags' ? { models: [{ name: 'teste:latest' }] } : { message: { content: JSON.stringify(RESPOSTA) } } }));
    const a = app(criarIa({ adaptador: 'ollama', url: s.url, modelo: 'teste' }));
    expect((await a.inject('/api/ia')).json()).toMatchObject({ ativa: true, local: true, problema: null });
    const p = (await pedir(a)).json<Proposta>();
    expect(p.descartadas).toHaveLength(1);
    let n = 0;
    const r = aplicarProposta(conteudo, p.operacoes, catalogo, () => `i${++n}`);
    expect(r.recusadas).toMatchObject([{ motivo: expect.stringMatching(/não existe no catálogo/) }]);
    expect(r.conteudo.itens.map((i) => i.ref)).toEqual(['U1', 'K1']);
    expect(r.conteudo.logica.regras).toHaveLength(1);
    expect(r.conteudo.ligacoes.length).toBeGreaterThan(5);
    const enviado = s.pedidos.at(-1)!;
    expect(enviado.corpo).toMatchObject({ model: 'teste', stream: false, format: { type: 'object' } });
    expect(JSON.stringify(enviado.corpo)).not.toMatch(/Fulano|Secreta/);
  });

  it('API compatível: envia a chave, tenta de novo com JSON inválido e aceita texto em volta', async () => {
    let vez = 0;
    const s = await servico(() => ({ corpo: { choices: [{ message: { content: vez++ ? `Claro!\n\`\`\`json\n${JSON.stringify(RESPOSTA)}\n\`\`\`` : 'não sei' } }] } }));
    const a = app(criarIa({ adaptador: 'openai', url: `${s.url}/v1/`, modelo: 'm', chave: 'segredo' }));
    expect((await pedir(a)).json<Proposta>().operacoes).toHaveLength(5);
    expect(s.pedidos.map((p) => [p.url, p.chave])).toEqual([['/v1/chat/completions', 'Bearer segredo'], ['/v1/chat/completions', 'Bearer segredo']]);
    expect((await a.inject('/api/ia')).body).not.toContain('segredo');
  });

  it('falhas do serviço viram mensagens claras, sem repassar o corpo do erro', async () => {
    const s = await servico(() => ({ status: 401, corpo: 'conta 123' }));
    const r = await pedir(app(criarIa({ adaptador: 'openai', url: s.url, modelo: 'm' })));
    expect(r.statusCode).toBe(502);
    expect(r.json().mensagem).toBe('O serviço de IA recusou a chave.');
    const lento = await servico(() => null);
    expect((await pedir(app(criarIa({ adaptador: 'ollama', url: lento.url, modelo: 'm' }), 200))).json().mensagem).toMatch(/demorou/);
    const fora = app(criarIa({ adaptador: 'ollama', url: 'http://127.0.0.1:9', modelo: 'm' }));
    expect((await fora.inject('/api/ia')).json().problema).toMatch(/não respondeu/);
  });

  it('recusa configuração incompleta', () => {
    expect(criarIa({})).toBeNull();
    expect(() => criarIa({ adaptador: 'outro', modelo: 'm' })).toThrow(/ollama/);
    expect(() => criarIa({ adaptador: 'ollama' })).toThrow(/OPENLAB_IA_MODELO/);
    expect(() => criarIa({ adaptador: 'openai', modelo: 'm' })).toThrow(/OPENLAB_IA_URL/);
  });
});
