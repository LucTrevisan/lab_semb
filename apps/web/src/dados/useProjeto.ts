import type { ConteudoProjeto, Projeto } from '@openlab/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { aguardarAntesDeLer, api, mensagem } from './api.ts';
import { escola, type Entrega } from './escola.ts';
import { Gravador, type EstadoGravacao } from './gravador.ts';

/** "grupo" junta edições seguidas do mesmo campo, como a digitação de um texto, em um só passo do desfazer. */
export type Alterar = (mudar: (c: ConteudoProjeto) => ConteudoProjeto, grupo?: string) => void;
export interface PropsAba { conteudo: ConteudoProjeto; alterar: Alterar; desfazer: () => void }

const MAX_PASSOS = 100, JANELA_GRUPO_MS = 1500;

export interface Origem { acesso: NonNullable<Projeto['acesso']>; trabalho: Projeto['trabalho']; entrega: Entrega | null }
type Aberto = Origem & { revisao: number; conteudo: ConteudoProjeto };
async function abrir(id: string, entrega: boolean): Promise<Aberto> {
  if (!entrega) { const p = await api.obter(id); return { revisao: p.revisao, conteudo: p.conteudo, acesso: p.acesso ?? 'dono', trabalho: p.trabalho ?? null, entrega: null }; }
  const { conteudo, entrega: e, trabalho } = await escola.entrega(id);
  return { revisao: 0, conteudo, acesso: 'ver', trabalho: { ...trabalho, prazo: null }, entrega: e };
}

/** Projetos só para ver abrem do mesmo jeito e podem ser simulados e alterados na tela, mas nada é gravado. */
export function useProjeto(id: string, entrega = false) {
  const [origem, setOrigem] = useState<Origem>({ acesso: 'dono', trabalho: null, entrega: null });
  const [conteudo, setConteudo] = useState<ConteudoProjeto | null>(null);
  const [gravacao, setGravacao] = useState<{ estado: EstadoGravacao; erro?: string }>({ estado: 'salvo' });
  const [erroCarga, setErroCarga] = useState('');
  const [tentativa, setTentativa] = useState(0);
  const gravador = useRef<Gravador | null>(null);
  const atual = useRef<ConteudoProjeto | null>(null);
  const passos = useRef({ antes: [] as ConteudoProjeto[], depois: [] as ConteudoProjeto[], grupo: '', hora: 0 });

  useEffect(() => {
    let ativo = true;
    let g: Gravador | null = null;
    setConteudo(null); setErroCarga(''); setGravacao({ estado: 'salvo' });
    abrir(id, entrega).then((p) => {
      if (!ativo) return;
      if (p.acesso !== 'ver') g = new Gravador(p.revisao, (r, c) => api.gravar(id, r, c), (estado, erro) => { if (ativo) setGravacao({ estado, erro }); });
      gravador.current = g;
      atual.current = p.conteudo;
      passos.current = { antes: [], depois: [], grupo: '', hora: 0 };
      setOrigem({ acesso: p.acesso, trabalho: p.trabalho, entrega: p.entrega });
      setConteudo(p.conteudo);
    }, (e) => { if (ativo) setErroCarga(mensagem(e)); });

    const antesDeSair = (e: BeforeUnloadEvent) => { if (g?.temPendencia) { void g.gravarAgora(); e.preventDefault(); } };
    window.addEventListener('beforeunload', antesDeSair);
    return () => {
      ativo = false;
      window.removeEventListener('beforeunload', antesDeSair);
      if (g?.temPendencia) aguardarAntesDeLer(g.gravarAgora());
      gravador.current = null;
    };
  }, [id, entrega, tentativa]);

  const aplicar = useCallback((novo: ConteudoProjeto) => {
    atual.current = novo;
    setConteudo(novo);
    gravador.current?.alterar(novo);
  }, []);

  const alterar = useCallback<Alterar>((mudar, grupo = '') => {
    if (!atual.current) return;
    const novo = mudar(atual.current);
    if (novo === atual.current) return;
    const p = passos.current, agora = Date.now();
    if (!grupo || grupo !== p.grupo || agora - p.hora > JANELA_GRUPO_MS) p.antes = [...p.antes.slice(1 - MAX_PASSOS), atual.current];
    passos.current = { antes: p.antes, depois: [], grupo, hora: agora };
    aplicar(novo);
  }, [aplicar]);

  const voltar = useCallback((de: 'antes' | 'depois', para: 'antes' | 'depois') => {
    const alvo = passos.current[de].at(-1);
    if (!alvo || !atual.current) return;
    passos.current = { ...passos.current, grupo: '', [de]: passos.current[de].slice(0, -1), [para]: [...passos.current[para], atual.current] };
    aplicar(alvo);
  }, [aplicar]);

  return {
    conteudo, origem, gravacao, erroCarga, alterar,
    desfazer: useCallback(() => voltar('antes', 'depois'), [voltar]),
    refazer: useCallback(() => voltar('depois', 'antes'), [voltar]),
    podeDesfazer: passos.current.antes.length > 0,
    podeRefazer: passos.current.depois.length > 0,
    gravarAgora: useCallback(() => gravador.current?.gravarAgora(), []),
    recarregar: useCallback(() => setTentativa((n) => n + 1), []),
  };
}
