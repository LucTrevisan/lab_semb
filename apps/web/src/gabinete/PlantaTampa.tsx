import type { Gabinete } from '@openlab/core';
import { useRef, useState } from 'react';

/** Tampa vista de cima. As peças presas a ela podem ser arrastadas. */
export function PlantaTampa({ g, parede, aoMover }: { g: Omit<Gabinete, 'base' | 'tampa'>; parede: number; aoMover: (id: string, x: number, y: number) => void }) {
  const svg = useRef<SVGSVGElement>(null), [arrasto, setArrasto] = useState<{ id: string; x0: number; y0: number; dx: number; dy: number } | null>(null);
  const { x: W, y: H } = g.interno, p = parede;
  const ponto = (e: React.PointerEvent) => { const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse()); return { x: q.x, y: q.y }; };
  const limitar = (v: number, min: number, max: number) => Math.round(Math.min(max, Math.max(min, v)) * 2) / 2;
  const mover = (k: Gabinete['pecasTampa'][number], x: number, y: number) => aoMover(k.id, limitar(x, k.w / 2, W - k.w / 2), limitar(y, k.h / 2, H - k.h / 2));
  return (
    <svg ref={svg} viewBox={`${-p - 1} ${-p - 1} ${W + 2 * p + 2} ${H + 2 * p + 2}`} className="papel mt-2 max-h-80 w-full touch-none select-none rounded border border-linha bg-caixa p-2" role="group" aria-label="Tampa vista de cima"
      onPointerMove={(e) => { if (arrasto) { const q = ponto(e); setArrasto({ ...arrasto, dx: q.x - arrasto.x0, dy: q.y - arrasto.y0 }); } }}
      onPointerUp={() => { const k = arrasto && g.pecasTampa.find((q) => q.id === arrasto.id); if (k && Math.hypot(arrasto.dx, arrasto.dy) > 0.5) mover(k, k.x + arrasto.dx, k.y + arrasto.dy); setArrasto(null); }}
      onPointerCancel={() => setArrasto(null)}>
      <rect x={-p} y={-p} width={W + 2 * p} height={H + 2 * p} rx="3" fill="#dfe7ea" stroke="#4b5d67" strokeWidth="0.5" />
      {g.recortes.filter((r) => r.face === 'tampa' && !g.pecasTampa.some((k) => k.ref === r.motivo)).map((r, i) => <Furo key={i} r={r} />)}
      {g.pecasTampa.map((k) => (
        <g key={k.id} data-tampa={k.id} tabIndex={0} role="button" aria-label={`${k.ref}. Use as setas para mover.`} className="cursor-move" transform={arrasto?.id === k.id ? `translate(${arrasto.dx} ${arrasto.dy})` : undefined}
          onPointerDown={(e) => { if (e.button) return; svg.current!.setPointerCapture(e.pointerId); const q = ponto(e); setArrasto({ id: k.id, x0: q.x, y0: q.y, dx: 0, dy: 0 }); }}
          onKeyDown={(e) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (d) { e.preventDefault(); mover(k, k.x + d[0]!, k.y + d[1]!); } }}>
          <rect x={k.x - k.w / 2} y={k.y - k.h / 2} width={k.w} height={k.h} fill="#f2b705" fillOpacity="0.25" stroke="#8a6a00" strokeWidth="0.4" strokeDasharray="1.6 1" />
          {g.recortes.filter((r) => r.face === 'tampa' && r.motivo === k.ref).map((r, i) => <Furo key={i} r={r} />)}
          <text x={k.x} y={k.y} fontSize={Math.min(5, W / 14)} textAnchor="middle" dominantBaseline="central" className="serigrafia" fill="#17262e">{k.ref}</text>
        </g>
      ))}
      {g.texto?.linhas.map((l, i) => <text key={i} x={g.texto!.x} y={g.texto!.y + (i - (g.texto!.linhas.length - 1) / 2) * g.texto!.h * 1.5} fontSize={g.texto!.h / 0.7} textAnchor="middle" dominantBaseline="central" fontWeight="600" fill="#4b5d67" pointerEvents="none">{l}</text>)}
    </svg>
  );
}
const Furo = ({ r }: { r: Gabinete['recortes'][number] }) => (r.forma === 'circulo' ? <circle cx={r.x} cy={r.y} r={r.largura / 2} fill="#fff" stroke="#4b5d67" strokeWidth="0.3" /> : <rect x={r.x - r.largura / 2} y={r.y - r.altura / 2} width={r.largura} height={r.altura} fill="#fff" stroke="#4b5d67" strokeWidth="0.3" />);
