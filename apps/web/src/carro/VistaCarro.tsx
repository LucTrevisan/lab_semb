import { montarProtoboard, nomeSketch, type ConteudoProjeto } from '@openlab/core';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useCatalogo } from '../dados/contexto.tsx';
import type { Marca } from '../montagem/cena.ts';
import { Etiquetas, type PosicaoEtiquetas } from '../montagem/Etiquetas.tsx';
import { Marcar, Quadro3D, semMovimento } from '../partes/Quadro3D.tsx';
import { CenaCarro } from './cena.ts';

/** O carrinho montado, com as peças e os fios do projeto. */
export function VistaCarro({ conteudo, pecaId, aoSelecionar }: { conteudo: ConteudoProjeto; pecaId: string | null; aoSelecionar: (id: string | null) => void }) {
  const catalogo = useCatalogo(), [cena, setCena] = useState<CenaCarro | null>(null), nomes = useRef<PosicaoEtiquetas>(null), atual = useRef(conteudo), tocar = useRef(aoSelecionar);
  const [etiquetas, setEtiquetas] = useState(true), [girando, setGirando] = useState(false), [separadas, setSeparadas] = useState(false);
  atual.current = conteudo; tocar.current = aoSelecionar;
  const { itens, ligacoes, placaId } = conteudo, chave = useMemo(() => JSON.stringify([itens, ligacoes, placaId]), [itens, ligacoes, placaId]);
  const montagem = useMemo(() => { const r = montarProtoboard(atual.current, catalogo); return r.ok ? r.montagem : null; }, [chave, catalogo]); // eslint-disable-line
  useEffect(() => { cena?.girarSozinho(girando); }, [cena, girando]);
  useEffect(() => { cena?.separar(separadas, !semMovimento()); }, [cena, separadas]);
  return <>
    <Quadro3D<CenaCarro> key={chave} criar={(k) => new CenaCarro(k, catalogo, atual.current, { aoTocar: (id) => tocar.current(id), aoMarcar: (m: Marca[]) => nomes.current?.atualizar(m) })} aoAbrir={setCena} rotulo="Carrinho montado, em 3D" arquivo={`${nomeSketch(conteudo.nome)}-carrinho`} global="carroOpenLab" falhou="Use o diagrama para ver as ligações." altura="h-[32rem]">
      {montagem && <Etiquetas ref={nomes} montagem={montagem} pecaId={pecaId} visivel={etiquetas} aoSelecionar={aoSelecionar} />}
    </Quadro3D>
    <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1">
      <button type="button" className="botao" disabled={!cena} onClick={() => cena?.olhar('livre')}>Centralizar</button><button type="button" className="botao" disabled={!cena} onClick={() => cena?.olhar('cima')}>Ver de cima</button>
      <Marcar rotulo="Etiquetas" valor={etiquetas} aoMudar={setEtiquetas} /><Marcar rotulo="Separar peças" valor={separadas} aoMudar={setSeparadas} /><Marcar rotulo="Girar sozinho" valor={girando} aoMudar={setGirando} />
    </div>
  </>;
}
