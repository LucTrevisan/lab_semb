import { PassThrough } from 'node:stream';
import { Arquivo, ARQUIVO_PRINCIPAL } from '@openlab/core';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Catalogo } from './catalogo.ts';
import { ErroFirmware, type AdaptadorFirmware, type AoSair } from './firmware.ts';
import { ErroHttp, nesteComputador, validar } from './http.ts';

const Arquivos = z.array(Arquivo).min(1).max(12).refine((l) => l.some((a) => a.nome === ARQUIVO_PRINCIPAL), `falta o arquivo ${ARQUIVO_PRINCIPAL}`)
  .refine((l) => new Set(l.map((a) => a.nome.toLowerCase())).size === l.length, 'há arquivos com o mesmo nome');
const Compilar = z.strictObject({ placaId: z.string().max(80), arquivos: Arquivos });
const Gravar = z.strictObject({ placaId: z.string().max(80), arquivos: Arquivos, porta: z.string().regex(/^(COM\d{1,3}|\/dev\/[\w.-]{1,80})$/, 'porta inválida') });
const Instalar = z.strictObject({ nomes: z.array(z.string().min(1).max(80)).min(1).max(20) });

/** Compilar ocupa o processador inteiro: um pedido por vez, e os demais esperam na fila. O limite de tempo cobre a primeira compilação de um ESP32 em um computador lento. */
const MAX_FILA = 10, TEMPO_MS = 40 * 60_000;
/** Bibliotecas usadas pelo gerador que não pertencem a uma peça. */
const DE_REDE = ['PubSubClient'];

export function rotasFirmware(app: FastifyInstance, firmware: AdaptadorFirmware | null, catalogo: Catalogo): void {
  let ultima: Promise<unknown> = Promise.resolve(), naFila = 0;
  const conhecidas = new Set([...DE_REDE, ...catalogo.componentes.flatMap((c) => [...c.bibliotecas, ...Object.values(c.codigo?.variantes ?? {}).flatMap((v) => v?.bibliotecas ?? [])])]);
  const exigir = (): AdaptadorFirmware => { if (!firmware) throw new ErroHttp(503, 'compilador-desligado', 'O arduino-cli não foi encontrado neste servidor.'); return firmware; };
  const exigirLocal = (req: FastifyRequest) => { if (!nesteComputador(req)) throw new ErroHttp(403, 'so-neste-computador', 'As portas USB do servidor só podem ser usadas no próprio computador dele.'); };
  const fqbnDe = (id: string) => { const p = catalogo.placas.find((x) => x.id === id); if (!p) throw new ErroHttp(404, 'placa-nao-encontrada', 'Placa não encontrada no catálogo.'); return p.fqbn; };

  /** Responde uma linha JSON por evento: "saida" durante a tarefa e, no fim, "fim" ou "erro". */
  function acompanhar<T>(res: FastifyReply, tarefa: (sinal: AbortSignal, aoSair: AoSair) => Promise<T>): FastifyReply {
    if (naFila >= MAX_FILA) throw new ErroHttp(429, 'compilador-ocupado', 'Há muitos programas na fila do compilador. Tente de novo em instantes.');
    const fluxo = new PassThrough(), saiu = new AbortController();
    res.raw.once('close', () => saiu.abort());
    const enviar = (e: object) => { if (!saiu.signal.aborted) fluxo.write(`${JSON.stringify(e)}\n`); };
    if (naFila > 0) enviar({ tipo: 'fila', antes: naFila });
    naFila++;
    ultima = ultima.then(async () => {
      if (saiu.signal.aborted) return;
      try { enviar({ tipo: 'fim', resultado: await tarefa(AbortSignal.any([saiu.signal, AbortSignal.timeout(TEMPO_MS)]), (texto) => enviar({ tipo: 'saida', texto })) }); }
      catch (e) { if (!(e instanceof ErroFirmware)) app.log.error(e); enviar({ tipo: 'erro', mensagem: e instanceof ErroFirmware ? e.message : 'Falha interna ao usar o arduino-cli. Consulte o log do servidor.' }); }
    }).finally(() => { naFila--; fluxo.end(); });
    return res.type('application/x-ndjson; charset=utf-8').header('cache-control', 'no-store').send(fluxo);
  }

  app.get('/api/firmware', async (req) => {
    if (!firmware) return { ativo: false, local: nesteComputador(req) };
    try {
      const e = await firmware.estado(AbortSignal.timeout(30_000)), nucleos = new Set(e.nucleos.map((n) => n.id));
      return { ativo: true, local: nesteComputador(req), versao: e.versao, bibliotecas: e.bibliotecas, placas: catalogo.placas.filter((p) => nucleos.has(p.fqbn.split(':').slice(0, 2).join(':'))).map((p) => p.id), problema: null };
    } catch (e) { return { ativo: true, local: nesteComputador(req), versao: '', bibliotecas: [], placas: [], problema: (e as Error).message }; }
  });
  app.post('/api/firmware/compilar', (req, res) => {
    const f = exigir(), { placaId, arquivos } = validar(Compilar, req.body), fqbn = fqbnDe(placaId);
    return acompanhar(res, (sinal, aoSair) => f.compilar(fqbn, arquivos, sinal, aoSair));
  });
  app.post('/api/firmware/bibliotecas', (req, res) => {
    if (req.usuario?.papel === 'aluno') throw new ErroHttp(403, 'so-professor', 'Peça ao professor para instalar a biblioteca no servidor.');
    const f = exigir(), { nomes } = validar(Instalar, req.body), fora = nomes.filter((n) => !conhecidas.has(n));
    if (fora.length) throw new ErroHttp(400, 'biblioteca-desconhecida', `O Lab IoT instala só as bibliotecas do catálogo. Instale pelo Arduino IDE: ${fora.join(', ')}.`);
    return acompanhar(res, async (sinal, aoSair) => { await f.instalarBibliotecas(nomes, sinal, aoSair); return { nomes }; });
  });
  app.get('/api/firmware/portas', async (req) => {
    const f = exigir(); exigirLocal(req);
    try { return await f.portas(AbortSignal.timeout(20_000)); } catch (e) { throw new ErroHttp(502, 'portas-falharam', (e as Error).message); }
  });
  app.post('/api/firmware/gravar', (req, res) => {
    const f = exigir(); exigirLocal(req);
    const { placaId, arquivos, porta } = validar(Gravar, req.body), fqbn = fqbnDe(placaId);
    return acompanhar(res, (sinal, aoSair) => f.gravar(fqbn, arquivos, porta, sinal, aoSair));
  });
}
