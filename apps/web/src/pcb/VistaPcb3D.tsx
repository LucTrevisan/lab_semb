import type { Pcb, Rotas } from '@openlab/core';
import { Play } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useCatalogo } from '../dados/contexto.tsx';
import { Marcar, Quadro3D, semMovimento } from '../partes/Quadro3D.tsx';
import { CenaPcb } from './cena.ts';

export default function VistaPcb3D({ pcb, rotas, titulo, arquivo }: { pcb: Pcb; rotas: Rotas | null; titulo: string; arquivo: string }) {
  const catalogo = useCatalogo(), [cena, setCena] = useState<CenaPcb | null>(null), [baixo, setBaixo] = useState(false), [pecas, setPecas] = useState(true), [girando, setGirando] = useState(false);
  useEffect(() => { cena?.mostrar(catalogo, pcb, rotas, titulo); }, [cena, catalogo, pcb, rotas, titulo]);
  useEffect(() => { if (cena && !semMovimento()) cena.montar(); }, [cena]);
  useEffect(() => { cena?.virar(baixo); }, [cena, baixo]);
  useEffect(() => { cena?.comPecas(pecas); }, [cena, pecas]);
  useEffect(() => { cena?.girarSozinho(girando); }, [cena, girando]);
  return <>
    <Quadro3D<CenaPcb> criar={(c) => new CenaPcb(c)} aoAbrir={setCena} rotulo="Placa de circuito em 3D" arquivo={`${arquivo}-placa`} global="pcbOpenLab" falhou="Use as outras vistas, que mostram a mesma placa." altura="h-[34rem]" />
    <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
      <button type="button" className="botao" disabled={!cena} onClick={() => { setBaixo(false); setPecas(true); cena?.montar(); }}><Play size={18} aria-hidden />Animar montagem</button>
      <button type="button" className="botao" disabled={!cena} onClick={() => cena?.olhar()}>Centralizar</button>
      <Marcar rotulo="Virar a placa" valor={baixo} aoMudar={setBaixo} /><Marcar rotulo="Peças" valor={pecas} aoMudar={setPecas} /><Marcar rotulo="Girar sozinho" valor={girando} aoMudar={setGirando} />
    </div>
  </>;
}
