import type { Arquivo, BaseCatalogo, ConteudoProjeto } from '@openlab/core';
import type { EstadoWeb, Publicacao, RespostaWeb, Retrato } from '@openlab/simulador';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ErroSimulacao, GrupoControles, Pedido, Resposta } from './mensagens.ts';

const MAX_SERIAL = 60_000;
export type Situacao = 'parada' | 'abrindo' | 'rodando' | 'pausada' | 'erro';

export function useSimulacao() {
  const trabalhador = useRef<Worker | null>(null);
  const [situacao, setSituacao] = useState<Situacao>('parada');
  const [erro, setErro] = useState<ErroSimulacao | null>(null);
  const [grupos, setGrupos] = useState<GrupoControles[]>([]);
  const [semModelo, setSemModelo] = useState<string[]>([]);
  const [retrato, setRetrato] = useState<Retrato | null>(null);
  const [serial, setSerial] = useState('');
  const [publicacoes, setPublicacoes] = useState<Publicacao[]>([]);
  const [ritmo, setRitmo] = useState(1);
  const [web, setWeb] = useState<EstadoWeb | null>(null);
  const esperas = useRef(new Map<number, (r: RespostaWeb) => void>()), serie = useRef(0);

  const enviar = useCallback((p: Pedido) => trabalhador.current?.postMessage(p), []);
  const encerrar = useCallback(() => {
    trabalhador.current?.terminate(); trabalhador.current = null; setWeb(null);
    for (const [id, f] of esperas.current) f({ id, falha: 'A simulação parou.' });
    esperas.current.clear();
  }, []);
  /** Pedido do celular à placa simulada. */
  const pedirWeb = useCallback((caminho: string, metodo: 'GET' | 'POST' = 'GET', corpo = '') => new Promise<RespostaWeb>((ok) => {
    const id = ++serie.current;
    if (!trabalhador.current) { ok({ id, falha: 'A simulação está parada.' }); return; }
    esperas.current.set(id, ok);
    trabalhador.current.postMessage({ tipo: 'web', pedido: { id, metodo, caminho, corpo } } satisfies Pedido);
  }), []);
  useEffect(() => encerrar, [encerrar]);

  const iniciar = useCallback((conteudo: ConteudoProjeto, catalogo: BaseCatalogo, arquivos: Arquivo[], hex: string | null, velocidade: number, janelaUs: number) => {
    encerrar();
    setErro(null); setRetrato(null); setSerial(''); setPublicacoes([]); setGrupos([]); setSituacao('abrindo');
    const w = trabalhador.current = new Worker(new URL('./trabalhador.ts', import.meta.url), { type: 'module' });
    w.onmessage = ({ data: r }: MessageEvent<Resposta>) => {
      if (trabalhador.current !== w) return;
      if (r.tipo === 'pronto') { setGrupos(r.controles); setSemModelo(r.semModelo); setSituacao('rodando'); }
      else if (r.tipo === 'erro') { setErro(r.erro); setSituacao('erro'); }
      else { setRetrato(r.retrato); setRitmo(r.ritmo); setPublicacoes(r.publicacoes); setWeb((w) => (JSON.stringify(w) === JSON.stringify(r.web) ? w : r.web)); for (const x of r.respostas) { esperas.current.get(x.id)?.(x); esperas.current.delete(x.id); } if (r.serial) setSerial((s) => (s + r.serial).slice(-MAX_SERIAL)); }
    };
    w.onerror = () => { if (trabalhador.current === w) { setErro({ mensagem: 'A simulação não abriu neste navegador. Atualize a página e tente de novo.' }); setSituacao('erro'); } };
    w.postMessage({ tipo: 'iniciar', conteudo, catalogo: { placas: catalogo.placas.filter((p) => p.id === conteudo.placaId), componentes: catalogo.componentes }, arquivos, hex, velocidade, janelaUs } satisfies Pedido);
  }, [encerrar]);

  const parar = useCallback(() => { encerrar(); setSituacao('parada'); setErro(null); setRetrato(null); setGrupos([]); }, [encerrar]);
  const rodar = useCallback((rodando: boolean) => { enviar({ tipo: 'rodar', rodando }); setSituacao(rodando ? 'rodando' : 'pausada'); }, [enviar]);
  const definir = useCallback((itemId: string, id: string, valor: number | string) => {
    setGrupos((l) => l.map((g) => (g.itemId === itemId ? { ...g, controles: g.controles.map((c) => (c.id === id && !(id === 'enviar') ? { ...c, valor } : c)) } : g)));
    enviar({ tipo: 'controle', itemId, id, valor });
  }, [enviar]);
  return { situacao, erro, grupos, semModelo, retrato, serial, publicacoes, ritmo, web, pedirWeb, iniciar, parar, rodar, definir, enviar, limparSerial: useCallback(() => setSerial(''), []) };
}
