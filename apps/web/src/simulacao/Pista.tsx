import { nomeSketch, type ConteudoProjeto } from '@openlab/core';
import type { Retrato } from '@openlab/simulador';
import { Flag } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CenaCarro } from '../carro/cena.ts';
import { andar, ladosDoCarrinho, PARTIDA, type Pose } from '../carro/movimento.ts';
import { useCatalogo } from '../dados/contexto.tsx';
import { Marcar, Quadro3D } from '../partes/Quadro3D.tsx';
import type { Situacao } from './useSimulacao.ts';

const n = (x: number) => (Math.abs(x) < 0.05 ? 0 : x).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
/** Velocidade da borda da roda, em radianos por segundo, com o motor a pleno. */
const RAD = (200 / 60) * 2 * Math.PI;

/** O carrinho do projeto em uma pista. Ele anda conforme a tensão que chega a cada motor na simulação. */
export default function Pista({ conteudo, retrato, situacao }: { conteudo: ConteudoProjeto; retrato: Retrato | null; situacao: Situacao }) {
  const catalogo = useCatalogo(), [cena, setCena] = useState<CenaCarro | null>(null), [seguir, setSeguir] = useState(true), [bateu, setBateu] = useState(false);
  const atual = useRef(conteudo); atual.current = conteudo;
  const { itens, ligacoes, placaId } = conteudo, chave = useMemo(() => JSON.stringify([itens, ligacoes, placaId]), [itens, ligacoes, placaId]);
  const lados = useMemo(() => ladosDoCarrinho(atual.current, catalogo)!, [chave, catalogo]); // eslint-disable-line
  const andando = useRef<{ pose: Pose; us: number }>({ pose: PARTIDA, us: 0 });
  const motor = (id: string) => { const e = retrato?.pecas.find((p) => p.itemId === id)?.estado; return e?.tipo === 'motor' ? e : null; };
  const [e, d] = [motor(lados.esquerda), motor(lados.direita)];

  useEffect(() => { if (cena) cena.seguir = seguir; }, [cena, seguir]);
  useEffect(() => {
    if (!cena) return;
    const a = andando.current;
    if (!retrato || retrato.us < a.us) { a.pose = PARTIDA; a.us = retrato?.us ?? 0; setBateu(false); cena.mover(PARTIDA, 0, 0); return; }
    const dt = (retrato.us - a.us) / 1e6, [ve, vd] = [e?.velocidade ?? 0, d?.velocidade ?? 0];
    a.us = retrato.us;
    if (!dt || (!ve && !vd)) { if (bateu) setBateu(false); return; }
    const p = andar(a.pose, ve, vd, dt); a.pose = p; setBateu(p.bateu);
    cena.mover(p, ve * RAD * dt, vd * RAD * dt);
  }, [cena, retrato]); // eslint-disable-line

  return <>
    <Quadro3D<CenaCarro> key={chave} criar={(k) => new CenaCarro(k, catalogo, atual.current, { pista: true })} aoAbrir={(c) => { setCena(c); andando.current = { pose: PARTIDA, us: 0 }; }} rotulo="Carrinho na pista" arquivo={`${nomeSketch(conteudo.nome)}-pista`} global="pistaOpenLab" falhou="A simulação funciona sem ele." altura="h-[34rem]">
      {retrato && <dl className="pointer-events-none absolute top-2 left-2 flex flex-wrap gap-x-4 rounded bg-marinho px-2.5 py-1 text-sm text-white">
        {([['Motor esquerdo', e], ['Motor direito', d]] as const).map(([nome, m]) => <div key={nome} className="flex gap-1.5"><dt>{nome}</dt><dd className="serigrafia min-w-12">{n(m?.volts ?? 0)} V</dd></div>)}
        {bateu && <div className="font-medium text-multimetro">Encostou em um obstáculo</div>}
      </dl>}
    </Quadro3D>
    <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1">
      <button type="button" className="botao" disabled={!cena} onClick={() => { andando.current.pose = PARTIDA; cena?.mover(PARTIDA, 0, 0); cena?.olhar('livre'); }}><Flag size={18} aria-hidden />Voltar à partida</button>
      <button type="button" className="botao" disabled={!cena} onClick={() => cena?.olhar('livre')}>Centralizar</button><button type="button" className="botao" disabled={!cena} onClick={() => cena?.olhar('cima')}>Ver de cima</button>
      <Marcar rotulo="Seguir o carrinho" valor={seguir} aoMudar={setSeguir} />
    </div>
    <p className="mt-1 text-sm text-grafite">{situacao === 'parada' ? 'Inicie a simulação e use o celular para dirigir. ' : ''}O movimento vem da tensão de cada motor. Peso, derrapagem e inércia não são simulados, e os sensores do projeto não enxergam a pista.</p>
  </>;
}
