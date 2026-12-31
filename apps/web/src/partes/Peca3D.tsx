import { RotateCcw, RotateCw, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useCatalogo } from '../dados/contexto.tsx';
import type { CenaPeca } from '../montagem/peca3d.ts';

/** Modelo 3D de uma peça da biblioteca. Enquanto carrega, ou sem 3D no navegador, mostra a figura. */
export function Peca3D({ id, nome, reserva }: { id: string; nome: string; reserva: ReactNode }) {
  const catalogo = useCatalogo(), canvas = useRef<HTMLCanvasElement>(null);
  const [cena, setCena] = useState<CenaPeca | null>(null);
  useEffect(() => {
    let c: CenaPeca | null = null, saiu = false;
    // A biblioteca 3D é grande: só é carregada aqui.
    void import('../montagem/peca3d.ts').then(({ CenaPeca, montagemDe, TEM_MODELO_PROPRIO }) => {
      const m = TEM_MODELO_PROPRIO.has(id) ? id : montagemDe(catalogo, id);
      if (saiu || !m || !canvas.current) return;
      c = new CenaPeca(canvas.current, m); setCena(c);
      (window as { pecaOpenLab?: CenaPeca }).pecaOpenLab = c;
    }).catch((e) => console.warn('3D indisponível', e));
    return () => { saiu = true; setCena(null); c?.fechar(); delete (window as { pecaOpenLab?: CenaPeca }).pecaOpenLab; };
  }, [catalogo, id]);
  const botoes = [['Girar para a esquerda', RotateCcw, () => cena?.girar(-30)], ['Girar para a direita', RotateCw, () => cena?.girar(30)], ['Afastar', ZoomOut, () => cena?.aproximar(1.25)], ['Aproximar', ZoomIn, () => cena?.aproximar(0.8)]] as const;
  return (
    <div className="relative mb-4 h-72 overflow-hidden rounded border border-linha bg-manta">
      {!cena && <div className="absolute inset-0 p-4">{reserva}</div>}
      <canvas ref={canvas} tabIndex={cena ? 0 : -1} className={`size-full touch-none outline-none focus-visible:ring-2 focus-visible:ring-mascara ${cena ? '' : 'invisible'}`} aria-label={`${nome} em 3D. Use as setas para girar.`} />
      {cena && <div className="absolute right-2 bottom-2 flex rounded border border-linha bg-folha">{botoes.map(([rotulo, Icone, acao]) => <button key={rotulo} type="button" className="botao-icone" title={rotulo} aria-label={rotulo} onClick={acao}><Icone size={18} /></button>)}</div>}
    </div>
  );
}
