import { Maximize, ZoomIn, ZoomOut } from 'lucide-react';
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type PointerEvent, type ReactNode, type Ref } from 'react';
import type { Caixa } from './geometria.ts';

export interface QuadroRef { paraMundo: (clientX: number, clientY: number) => { x: number; y: number } }
interface Props {
  ref?: Ref<QuadroRef>;
  rotulo: string;
  limites: Caixa;
  /** Muda quando o conteúdo deve ser enquadrado de novo. */
  chave: string;
  children: ReactNode;
  /** Devolve true quando o gesto foi assumido e o fundo não deve se mover. */
  aoPressionar?: (e: PointerEvent<SVGSVGElement>) => boolean;
  aoMover?: (e: PointerEvent<SVGSVGElement>) => void;
  aoSoltar?: (e: PointerEvent<SVGSVGElement>) => void;
  aoCancelar?: () => void;
  aoClicarFundo?: () => void;
}

const MIN = 0.2, MAX = 3;

/** Área com zoom e deslocamento, usada pelas três vistas. */
export function Quadro({ ref, rotulo, limites, chave, children, aoPressionar, aoMover, aoSoltar, aoCancelar, aoClicarFundo }: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const [vista, setVista] = useState({ x: 0, y: 0, k: 1 });
  const pan = useRef<{ x: number; y: number; moveu: boolean } | null>(null);
  const caixa = useRef(limites);
  caixa.current = limites;

  const enquadrar = useCallback(() => {
    const r = svg.current?.getBoundingClientRect();
    if (!r?.width) return;
    const l = caixa.current, margem = 26;
    const k = Math.min(1.4, Math.max(MIN, Math.min(r.width / (l.w + margem * 2), r.height / (l.h + margem * 2))));
    setVista({ k, x: r.width / 2 - (l.x + l.w / 2) * k, y: r.height / 2 - (l.y + l.h / 2) * k });
  }, []);
  useEffect(enquadrar, [enquadrar, chave]);

  const ampliar = useCallback((fator: number, cx?: number, cy?: number) => setVista((v) => {
    const r = svg.current!.getBoundingClientRect();
    const px = cx === undefined ? r.width / 2 : cx - r.left, py = cy === undefined ? r.height / 2 : cy - r.top;
    const k = Math.min(MAX, Math.max(MIN, v.k * fator));
    return { k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k };
  }), []);

  useEffect(() => {
    const el = svg.current!;
    // Registro manual: o React trata "wheel" como passivo e não deixaria impedir a rolagem da página.
    const rodar = (e: WheelEvent) => { e.preventDefault(); ampliar(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY); };
    el.addEventListener('wheel', rodar, { passive: false });
    return () => el.removeEventListener('wheel', rodar);
  }, [ampliar]);

  useImperativeHandle(ref, () => ({
    paraMundo: (cx, cy) => {
      const r = svg.current!.getBoundingClientRect();
      return { x: (cx - r.left - vista.x) / vista.k, y: (cy - r.top - vista.y) / vista.k };
    },
  }), [vista]);

  return (
    <div className="papel relative h-[34rem] overflow-hidden rounded border border-linha bg-caixa">
      <svg ref={svg} role="group" aria-label={rotulo} className="size-full touch-none select-none"
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          if (!aoPressionar?.(e)) pan.current = { x: e.clientX, y: e.clientY, moveu: false };
        }}
        onPointerMove={(e) => {
          const p = pan.current;
          if (!p) { aoMover?.(e); return; }
          const [dx, dy] = [e.clientX - p.x, e.clientY - p.y];
          if (!p.moveu && Math.hypot(dx, dy) < 4) return;
          pan.current = { x: e.clientX, y: e.clientY, moveu: true };
          setVista((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
        }}
        onPointerUp={(e) => {
          if (pan.current) { if (!pan.current.moveu) aoClicarFundo?.(); pan.current = null; }
          else aoSoltar?.(e);
        }}
        onPointerCancel={() => { pan.current = null; aoCancelar?.(); }}>
        <g transform={`translate(${vista.x} ${vista.y}) scale(${vista.k})`}>{children}</g>
      </svg>
      <div className="absolute right-2 bottom-2 flex rounded border border-linha bg-folha print:hidden">
        <button type="button" className="botao-icone" title="Afastar" aria-label="Afastar" onClick={() => ampliar(1 / 1.25)}><ZoomOut size={18} /></button>
        <button type="button" className="botao-icone" title="Aproximar" aria-label="Aproximar" onClick={() => ampliar(1.25)}><ZoomIn size={18} /></button>
        <button type="button" className="botao-icone" title="Enquadrar tudo" aria-label="Enquadrar tudo" onClick={enquadrar}><Maximize size={18} /></button>
      </div>
    </div>
  );
}
