import { PLACA, type Montagem } from '@openlab/core';
import { useImperativeHandle, useRef, type Ref } from 'react';
import type { Marca } from './cena.ts';

export interface PosicaoEtiquetas { atualizar: (marcas: Marca[]) => void }
const ALTURA = 28, MARGEM = 10;

/** Nomes nas laterais, com uma linha até cada peça. A posição muda a cada quadro, por isso é aplicada direto nos elementos. */
export function Etiquetas({ ref, montagem, pecaId, visivel, aoSelecionar }: { ref: Ref<PosicaoEtiquetas>; montagem: Montagem; pecaId: string | null; visivel: boolean; aoSelecionar: (id: string) => void }) {
  const raiz = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref, () => ({
    atualizar(marcas) {
      const el = raiz.current;
      if (!el || !el.clientWidth) return;
      const W = el.clientWidth, H = el.clientHeight - 8, por = new Map(marcas.map((m) => [m.id, m]));
      const lados = { esq: [] as { m: Marca; b: HTMLElement }[], dir: [] as { m: Marca; b: HTMLElement }[] };
      for (const b of el.querySelectorAll<HTMLElement>('[data-etiqueta]')) {
        const m = por.get(b.dataset.etiqueta!), fora = !m || m.x < 0 || m.x > W || m.y < 0 || m.y > el.clientHeight;
        b.style.visibility = fora ? 'hidden' : '';
        el.querySelector<SVGElement>(`[data-linha="${b.dataset.etiqueta}"]`)!.style.visibility = fora ? 'hidden' : '';
        if (!fora) lados[m.x < W / 2 ? 'esq' : 'dir'].push({ m, b });
      }
      // Equilibra as colunas: quem está mais perto do meio passa para o lado vazio.
      const cabe = Math.floor(H / ALTURA);
      for (const [de, para] of [['esq', 'dir'], ['dir', 'esq']] as const) { lados[de].sort((a, b) => Math.abs(a.m.x - W / 2) - Math.abs(b.m.x - W / 2)); while (lados[de].length > cabe && lados[para].length < cabe) lados[para].push(lados[de].shift()!); }
      for (const lado of ['esq', 'dir'] as const) {
        const lista = lados[lado].sort((a, b) => a.m.y - b.m.y), passo = Math.min(ALTURA, H / Math.max(1, lista.length));
        const y = lista.map(({ m }) => m.y - ALTURA / 2);
        for (let i = 0; i < y.length; i++) y[i] = Math.max(y[i]!, i ? y[i - 1]! + passo : MARGEM / 2);
        for (let i = y.length - 1; i >= 0; i--) y[i] = Math.min(y[i]!, i === y.length - 1 ? H - ALTURA + 4 : y[i + 1]! - passo);
        lista.forEach(({ m, b }, i) => {
          const x = lado === 'esq' ? MARGEM : W - MARGEM - b.offsetWidth, borda = lado === 'esq' ? x + b.offsetWidth : x;
          b.style.transform = `translate(${x}px, ${y[i]}px)`;
          const g = el.querySelector<SVGGElement>(`[data-linha="${m.id}"]`)!, meio = y[i]! + 12;
          for (const p of g.querySelectorAll('polyline')) p.setAttribute('points', `${borda},${meio} ${borda + (lado === 'esq' ? 12 : -12)},${meio} ${m.x},${m.y}`);
          const c = g.querySelector('circle')!; c.setAttribute('cx', String(m.x)); c.setAttribute('cy', String(m.y));
        });
      }
    },
  }), []);
  return (
    <div ref={raiz} hidden={!visivel} className="pointer-events-none absolute inset-0 overflow-hidden">
      <svg className="absolute inset-0 size-full" aria-hidden>
        {montagem.pecas.map((p) => <g key={p.id} data-linha={p.id} fill="none"><polyline stroke="#fff" strokeWidth="3.5" strokeOpacity=".7" /><polyline stroke={p.id === pecaId ? '#b98900' : '#14294b'} strokeWidth="1.4" /><circle r="3.5" fill="#fff" stroke="#14294b" strokeWidth="1.5" /></g>)}
      </svg>
      {montagem.pecas.map((p) => (
        <button key={p.id} type="button" data-etiqueta={p.id} aria-pressed={p.id === pecaId} onClick={() => aoSelecionar(p.id)}
          className="pointer-events-auto absolute top-0 left-0 flex h-6 max-w-28 items-center gap-1.5 rounded-sm bg-marinho px-2 text-xs text-white hover:bg-acao aria-pressed:bg-multimetro aria-pressed:text-marinho sm:max-w-52">
          {p.id === PLACA ? <span className="truncate font-semibold">{montagem.placa!.nome}</span> : <><strong className="serigrafia">{p.ref}</strong><span className="truncate max-sm:hidden">{p.componente!.nome}</span></>}
        </button>
      ))}
    </div>
  );
}
