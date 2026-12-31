import { parentPort, workerData } from 'node:worker_threads';
import { conferirPcb, montarPcb, projetoKicad, rotear, type BaseCatalogo, type ConteudoProjeto } from '@openlab/core';

// O traçado ocupa o processador por alguns segundos: aqui ele não atrasa os outros pedidos.
const { conteudo, catalogo } = workerData as { conteudo: ConteudoProjeto; catalogo: BaseCatalogo };
const r = montarPcb(conteudo, catalogo);
if (!r.ok) parentPort!.postMessage({ ok: false, motivo: r.motivo });
else { const rotas = rotear(r.pcb); parentPort!.postMessage({ ok: true, ...projetoKicad(conteudo, r.pcb, rotas), problemas: conferirPcb(r.pcb, rotas).filter((p) => p.nivel === 'erro').map((p) => p.texto) }); }
