import { existsSync } from 'node:fs';
import fastifyStatic from '@fastify/static';
import { ArquivoProjeto, ConteudoProjeto, conteudoVazio, nomeArquivo, paraArquivo, type Projeto } from '@openlab/core';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Catalogo } from './catalogo.ts';
import type { AdaptadorFirmware } from './firmware.ts';
import { ErroHttp, validar } from './http.ts';
import { ErroIa, explicarComIa, proporComIa, type AdaptadorIa } from './ia.ts';
import type { AdaptadorKicad } from './kicad.ts';
import type { RepositorioProjetos } from './repositorio.ts';
import { rotasEscola } from './rotasEscola.ts';
import { rotasFirmware } from './rotasFirmware.ts';
import { rotasKicad } from './rotasKicad.ts';

const naoEncontrado = () => new ErroHttp(404, 'nao-encontrado', 'Projeto não encontrado.');

const NovoProjeto = z.union([
  z.strictObject({ nome: z.string().trim().min(1).max(120) }),
  z.strictObject({ modeloId: z.string() }),
]);
const Gravacao = z.strictObject({ revisao: z.number().int().positive(), conteudo: ConteudoProjeto });

const PedidoIa = z.strictObject({ pedido: z.string().trim().min(1).max(10_000), conteudo: ConteudoProjeto });
const PedidoExplicacao = z.strictObject({ trecho: z.string().trim().min(1).max(5000), codigo: z.string().max(60_000) });
/** Um modelo local atende poucos pedidos por vez. */
const MAX_IA = 3;

interface Opcoes { https?: { key: string; cert: string } | null; /** Exigido para criar a primeira conta a partir de outro computador. */ codigoInstalacao?: string | null; ia?: AdaptadorIa | null; firmware?: AdaptadorFirmware | null; kicad?: AdaptadorKicad | null; tempoIaMs?: number; repositorio: RepositorioProjetos; catalogo: Catalogo; pastaWeb?: string; log?: boolean }

export function criarApp({ repositorio, catalogo, pastaWeb, https = null, codigoInstalacao = null, log = false, ia = null, firmware = null, kicad = null, tempoIaMs = 180_000 }: Opcoes): FastifyInstance {
  const app = Fastify({ logger: log ? { level: 'warn' } : false, bodyLimit: 20 * 1024 * 1024, ...(https && { https }) }) as unknown as FastifyInstance;

  app.setErrorHandler((erro: Error & { statusCode?: number; codigo?: string }, req, res) => {
    const status = erro.statusCode ?? 500;
    if (status >= 500 && !(erro instanceof ErroHttp)) req.log.error(erro);
    res.status(status).send({
      codigo: erro.codigo ?? (status >= 500 ? 'erro-interno' : 'requisicao-invalida'),
      mensagem: status >= 500 && !(erro instanceof ErroHttp) ? 'Falha interna do servidor. Consulte o log.' : erro.message,
    });
  });

  app.addHook('onSend', async (_req, res) => { res.header('x-content-type-options', 'nosniff').header('x-frame-options', 'DENY'); });
  const { contas, escola } = rotasEscola(app, repositorio, catalogo, codigoInstalacao);
  type Acesso = NonNullable<Projeto['acesso']>;
  /** Sem contas, todos os projetos são de quem usa o computador. */
  const acesso = (req: FastifyRequest, id: string): Acesso | null => (req.usuario ? escola.acesso(req.usuario, id) : contas.existem() ? null : 'dono');
  const exigir = (req: FastifyRequest, id: string, ...tipos: Acesso[]): void => {
    const a = acesso(req, id);
    if (!a) throw naoEncontrado();
    if (!tipos.includes(a)) throw new ErroHttp(403, 'sem-permissao', a === 'editar' ? 'Este projeto pertence a uma atividade e não pode ser excluído.' : 'Você pode ver este projeto, mas não mudar.');
  };
  const ativo = (req: FastifyRequest, id: string): Projeto => {
    const a = acesso(req, id), p = a && repositorio.obter(id);
    if (!p || p.excluidoEm) throw naoEncontrado();
    return req.usuario ? { ...p, acesso: a, trabalho: escola.vinculo(id) } : p;
  };
  const meu = (req: FastifyRequest) => req.usuario?.id ?? null;

  app.get('/api/saude', () => ({ ok: true, problemasCatalogo: catalogo.problemas.length }));
  app.get('/api/catalogo', () => catalogo);

  app.get<{ Querystring: { lixeira?: string } }>('/api/projetos', (req) => { const l = req.query.lixeira === '1'; return req.usuario ? escola.projetosDe(req.usuario, l) : repositorio.listar(l); });

  app.post('/api/projetos', (req, res) => {
    const novo = validar(NovoProjeto, req.body);
    let conteudo: ConteudoProjeto;
    if ('modeloId' in novo) {
      const modelo = catalogo.modelos.find((m) => m.id === novo.modeloId);
      if (!modelo) throw new ErroHttp(404, 'modelo-nao-encontrado', 'Projeto pronto não encontrado.');
      conteudo = modelo.conteudo;
    } else conteudo = conteudoVazio(novo.nome);
    return res.status(201).send(repositorio.criar(req.usuario ? { ...conteudo, autor: conteudo.autor || req.usuario.nome } : conteudo, meu(req)));
  });

  app.post('/api/projetos/importar', (req, res) =>
    res.status(201).send(repositorio.criar(validar(ArquivoProjeto, req.body).conteudo, meu(req))));

  app.get<{ Params: { id: string } }>('/api/projetos/:id', (req) => ativo(req, req.params.id));

  app.put<{ Params: { id: string } }>('/api/projetos/:id', (req) => {
    const { revisao, conteudo } = validar(Gravacao, req.body);
    exigir(req, req.params.id, 'dono', 'editar');
    const r = repositorio.gravar(req.params.id, revisao, conteudo);
    if (r.tipo === 'inexistente') throw naoEncontrado();
    if (r.tipo === 'conflito') throw new ErroHttp(409, 'conflito', 'O projeto foi alterado em outra janela ou por outra pessoa.');
    return r.projeto;
  });

  app.post<{ Params: { id: string } }>('/api/projetos/:id/duplicar', (req, res) => {
    const { conteudo } = ativo(req, req.params.id);
    return res.status(201).send(repositorio.criar({ ...conteudo, nome: `${conteudo.nome.slice(0, 112)} (cópia)` }, meu(req)));
  });

  app.get<{ Params: { id: string } }>('/api/projetos/:id/exportar', (req, res) => {
    const { conteudo } = ativo(req, req.params.id);
    return res.header('content-disposition', `attachment; filename="${nomeArquivo(conteudo.nome)}.openlab.json"`)
      .type('application/json').send(JSON.stringify(paraArquivo(conteudo), null, 2));
  });

  app.delete<{ Params: { id: string }; Querystring: { definitivo?: string } }>('/api/projetos/:id', (req, res) => {
    const { id } = req.params;
    exigir(req, id, 'dono');
    const feito = req.query.definitivo === '1' ? repositorio.excluirDefinitivamente(id) : repositorio.moverParaLixeira(id);
    if (!feito) throw naoEncontrado();
    return res.status(204).send();
  });

  app.post<{ Params: { id: string } }>('/api/projetos/:id/restaurar', (req) => {
    exigir(req, req.params.id, 'dono');
    if (!repositorio.restaurar(req.params.id)) throw naoEncontrado();
    return ativo(req, req.params.id);
  });

  let emUso = 0;
  async function comIa<T>(res: FastifyReply, tarefa: (ia: AdaptadorIa, sinal: AbortSignal) => Promise<T>): Promise<T> {
    if (!ia) throw new ErroHttp(503, 'ia-desligada', 'A IA não está configurada neste servidor.');
    if (emUso >= MAX_IA) throw new ErroHttp(429, 'ia-ocupada', 'A IA está atendendo outros pedidos. Tente de novo em instantes.');
    const saiu = new AbortController();
    res.raw.once('close', () => saiu.abort());
    emUso++;
    try { return await tarefa(ia, AbortSignal.any([saiu.signal, AbortSignal.timeout(tempoIaMs)])); }
    catch (e) { throw e instanceof ErroIa ? new ErroHttp(502, 'ia-falhou', e.message) : e; }
    finally { emUso--; }
  }
  app.get('/api/ia', async () => {
    if (!ia) return { ativa: false };
    const problema = await ia.verificar(AbortSignal.timeout(3000)).catch((e: Error) => e.message);
    return { ativa: true, nome: ia.nome, modelo: ia.modelo, destino: ia.destino, local: ia.local, problema };
  });
  app.post('/api/ia/proposta', (req, res) => {
    const { pedido, conteudo } = validar(PedidoIa, req.body);
    return comIa(res, (x, sinal) => proporComIa(x, pedido, conteudo, catalogo, sinal));
  });
  app.post('/api/ia/explicar', (req, res) => {
    const { trecho, codigo } = validar(PedidoExplicacao, req.body);
    return comIa(res, async (x, sinal) => ({ texto: await explicarComIa(x, trecho, codigo, sinal) }));
  });

  rotasFirmware(app, firmware, catalogo);
  rotasKicad(app, kicad, catalogo);

  const servirWeb = pastaWeb !== undefined && existsSync(pastaWeb);
  if (servirWeb) app.register(fastifyStatic, { root: pastaWeb });
  app.setNotFoundHandler((req, res) => {
    if (servirWeb && req.method === 'GET' && !req.url.startsWith('/api/')) return res.sendFile('index.html');
    return res.status(404).send({ codigo: 'nao-encontrado', mensagem: 'Endereço não encontrado.' });
  });
  return app;
}
