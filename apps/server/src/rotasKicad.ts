import { Worker } from 'node:worker_threads';
import { ConteudoProjeto, verificar, zipar, type ArquivoZip } from '@openlab/core';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import type { Catalogo } from './catalogo.ts';
import { ErroHttp, validar } from './http.ts';
import { ErroKicad, type AdaptadorKicad } from './kicad.ts';

const Pedido = z.strictObject({ conteudo: ConteudoProjeto });
const MAX_FILA = 10, TEMPO_MS = 3 * 60_000;
type Montado = { ok: true; nome: string; arquivos: ArquivoZip[]; problemas: string[] } | { ok: false; motivo: string };

function montar(conteudo: ConteudoProjeto, { placas, componentes }: Catalogo, sinal: AbortSignal): Promise<Montado> {
  return new Promise((ok, falhou) => {
    const w = new Worker(new URL('./trabalhadorPcb.ts', import.meta.url), { workerData: { conteudo, catalogo: { placas, componentes } } });
    const parar = () => { void w.terminate(); falhou(new ErroKicad('O traçado da placa demorou demais e foi interrompido.')); };
    sinal.addEventListener('abort', parar, { once: true });
    w.once('message', (m: Montado) => ok(m)).once('error', falhou).once('exit', () => sinal.removeEventListener('abort', parar));
  });
}

/** O servidor gera os arquivos a partir do projeto. Arquivos do KiCad vindos de fora não são aceitos. */
export function rotasKicad(app: FastifyInstance, kicad: AdaptadorKicad | null, catalogo: Catalogo): void {
  let ultima: Promise<unknown> = Promise.resolve(), naFila = 0;
  async function comKicad<T>(res: FastifyReply, conteudo: ConteudoProjeto, tarefa: (k: AdaptadorKicad, m: Montado & { ok: true }, sinal: AbortSignal) => Promise<T>): Promise<T> {
    if (!kicad) throw new ErroHttp(503, 'kicad-desligado', 'O KiCad não foi encontrado neste servidor.');
    if (naFila >= MAX_FILA) throw new ErroHttp(429, 'kicad-ocupado', 'Há muitas placas na fila. Tente de novo em instantes.');
    const v = verificar(conteudo, catalogo);
    if (v.situacao === 'com-erros') throw new ErroHttp(409, 'circuito-com-erros', 'A verificação encontrou erros no circuito. Corrija-os antes de fazer a placa.');
    const saiu = new AbortController();
    res.raw.once('close', () => saiu.abort());
    naFila++;
    const vez = ultima.then(async () => {
      if (saiu.signal.aborted) throw new ErroKicad('Pedido cancelado.');
      const sinal = AbortSignal.any([saiu.signal, AbortSignal.timeout(TEMPO_MS)]), m = await montar(conteudo, catalogo, sinal);
      if (!m.ok) throw new ErroHttp(409, 'placa-indisponivel', m.motivo);
      return tarefa(kicad, m, sinal);
    }).finally(() => { naFila--; });
    ultima = vez.catch(() => undefined);
    try { return await vez; } catch (e) { throw e instanceof ErroKicad ? new ErroHttp(502, 'kicad-falhou', e.message) : e; }
  }

  app.get('/api/kicad', async () => {
    if (!kicad) return { ativo: false };
    try {
      const versao = await kicad.versao(AbortSignal.timeout(30_000));
      return { ativo: true, versao, problema: Number.parseInt(versao) >= 8 ? null : `O KiCad ${versao} é antigo. Instale a versão 8 ou mais nova.` };
    } catch (e) { return { ativo: true, versao: '', problema: (e as Error).message }; }
  });
  app.post('/api/kicad/conferir', (req, res) => {
    const { conteudo } = validar(Pedido, req.body);
    return comKicad(res, conteudo, async (k, m, sinal) => ({ achados: await k.conferir(m.nome, m.arquivos, sinal) }));
  });
  app.post('/api/kicad/fabricacao', async (req, res) => {
    const { conteudo } = validar(Pedido, req.body);
    if (kicad && verificar(conteudo, catalogo).situacao === 'aguardando-revisao') throw new ErroHttp(409, 'falta-revisao', 'Registre a revisão do circuito em Verificação antes de gerar os arquivos de fabricação.');
    const zip = await comKicad(res, conteudo, async (k, m, sinal) => {
      if (m.problemas.length) throw new ErroHttp(409, 'placa-com-erros', `A placa ainda tem ${m.problemas.length} ${m.problemas.length === 1 ? 'problema' : 'problemas'}. ${m.problemas[0]}`);
      const erros = (await k.conferir(m.nome, m.arquivos, sinal)).filter((a) => a.nivel === 'erro');
      if (erros.length) throw new ErroHttp(409, 'placa-com-erros', `O KiCad encontrou ${erros.length} ${erros.length === 1 ? 'erro' : 'erros'} na placa. ${erros[0]!.texto}: ${erros[0]!.itens.join('; ')}`);
      return { nome: m.nome, dados: zipar(await k.fabricar(m.nome, m.arquivos, conteudo.pcb.camadas, sinal)) };
    });
    return res.type('application/zip').header('content-disposition', `attachment; filename="${zip.nome}-gerber.zip"`).send(Buffer.from(zip.dados));
  });
}
