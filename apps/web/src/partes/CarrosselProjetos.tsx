import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useCatalogo } from '../dados/contexto.tsx';
import { FiguraReal, temFigura, urlFigura } from './FiguraReal.tsx';

/** Projetos prontos, com a foto da montagem. Passa com as setas, o dedo, a roda ou o teclado. */
export function CarrosselProjetos({ aoCriar }: { aoCriar: (id: string) => Promise<unknown> }) {
  const { placas, componentes, modelos } = useCatalogo();
  const lista = useRef<HTMLUListElement>(null);
  const [borda, setBorda] = useState({ inicio: true, fim: false });
  const [criando, setCriando] = useState(false);
  useEffect(() => {
    const el = lista.current!, medir = () => setBorda({ inicio: el.scrollLeft < 8, fim: el.scrollLeft + el.clientWidth > el.scrollWidth - 8 });
    const o = new ResizeObserver(medir); o.observe(el); el.addEventListener('scroll', medir, { passive: true });
    return () => { o.disconnect(); el.removeEventListener('scroll', medir); };
  }, []);
  const passar = (s: number) => { const el = lista.current!, cartao = el.firstElementChild!.clientWidth + 16; el.scrollBy({ left: s * Math.max(cartao, Math.floor(el.clientWidth / cartao) * cartao), behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); };
  return (
    <section aria-labelledby="projetos-prontos" className="mt-8">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 id="projetos-prontos">Projetos prontos</h2>
          <p className="text-grafite">Já vêm com ligações e código. Cada um abre como uma cópia sua.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" className="botao w-10 px-0" title="Projetos anteriores" aria-label="Projetos anteriores" disabled={borda.inicio} onClick={() => passar(-1)}><ChevronLeft size={20} /></button>
          <button type="button" className="botao w-10 px-0" title="Próximos projetos" aria-label="Próximos projetos" disabled={borda.fim} onClick={() => passar(1)}><ChevronRight size={20} /></button>
        </div>
      </div>
      <ul ref={lista} className="mt-3 flex snap-x snap-mandatory gap-4 overflow-x-auto pb-3">
        {modelos.map((m) => {
          const placa = placas.find((x) => x.id === m.conteudo.placaId), n = m.conteudo.itens.length, figura = `projeto-${m.id}`;
          return (
            <li key={m.id} className="flex w-[min(21rem,85vw)] shrink-0 snap-start flex-col overflow-hidden rounded-md border border-linha bg-folha transition-colors hover:border-mascara">
              {temFigura(figura)
                ? <img src={urlFigura(figura)} width={720} height={450} loading="lazy" decoding="async" alt={`Montagem em 3D: ${m.conteudo.nome}`} className="aspect-[8/5] w-full object-cover" />
                : <div className="flex aspect-[8/5] items-center justify-center gap-2 bg-manta">{[...new Set(m.conteudo.itens.map((i) => i.componenteId))].flatMap((id) => componentes.find((c) => c.id === id) ?? []).slice(0, 3).map((c) => <FiguraReal key={c.id} componente={c} className="h-20 w-24" />)}</div>}
              <div className="flex flex-1 flex-col p-4">
                <h3>{m.conteudo.nome}</h3>
                <p className="mt-1 flex-1">{m.resumo}</p>
                <div className="mt-3 flex items-center justify-between gap-3">
                  <span className="text-sm text-grafite">{placa?.nome}<span className="block">{n} {n === 1 ? 'peça' : 'peças'}</span></span>
                  <button type="button" className="botao" disabled={criando} aria-label={`Criar a partir de ${m.conteudo.nome}`} onClick={() => { setCriando(true); void aoCriar(m.id).finally(() => setCriando(false)); }}>Usar este projeto</button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
