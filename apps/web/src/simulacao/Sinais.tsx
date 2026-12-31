import type { Retrato } from '@openlab/simulador';
import { useState, type PointerEvent } from 'react';

const ALTURA = 44, MAX_VISIVEIS = 8;
export const JANELAS = [[20_000, '20 ms'], [200_000, '200 ms'], [2_000_000, '2 s'], [10_000_000, '10 s'], [60_000_000, '1 min']] as const;
const volts = (v: number) => `${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} V`;
const tempo = (us: number) => (us < 1e6 ? `${(us / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} ms` : `${(us / 1e6).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} s`);

/** Tensão de cada pino usado ao longo do tempo simulado, um gráfico por pino na mesma escala. */
export function Sinais({ retrato, tensao, janelaUs, aoMudarJanela }: { retrato: Retrato; tensao: number; janelaUs: number; aoMudarJanela: (us: number) => void }) {
  const { tracos, pinos } = retrato;
  const [escondidos, setEscondidos] = useState<Set<number>>(new Set());
  const [cursor, setCursor] = useState<number | null>(null);
  const n = Math.round(janelaUs / tracos.passoUs), visiveis = pinos.filter((p) => !escondidos.has(p.gpio)).slice(0, MAX_VISIVEIS);
  const x = (i: number) => (i / n) * 100, y = (v: number) => ALTURA - 4 - (Math.max(0, Math.min(tensao * 1.1, v)) / (tensao * 1.1)) * (ALTURA - 8);
  const mover = (e: PointerEvent<HTMLElement>) => { const r = e.currentTarget.getBoundingClientRect(); setCursor(Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - r.left) / r.width) * n)))); };
  if (!pinos.length) return null;
  return (
    <section aria-label="Sinais">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2>Sinais nos pinos</h2>
        <label className="flex items-center gap-2">Tempo mostrado<select aria-label="Tempo mostrado" className="campo w-auto" value={janelaUs} onChange={(e) => aoMudarJanela(Number(e.target.value))}>{JANELAS.map(([us, nome]) => <option key={us} value={us}>{nome}</option>)}</select></label>
      </div>
      {pinos.length > 1 && <div role="group" aria-label="Pinos mostrados" className="mt-2 flex flex-wrap gap-x-4">{pinos.map((p) => <label key={p.gpio} className="flex min-h-9 items-center gap-2"><input type="checkbox" className="size-4 accent-mascara" checked={!escondidos.has(p.gpio)} onChange={() => setEscondidos((s) => { const c = new Set(s); if (!c.delete(p.gpio)) c.add(p.gpio); return c; })} />{p.nome}</label>)}</div>}
      <ul className="mt-2 divide-y divide-linha border-y border-linha" onPointerLeave={() => setCursor(null)}>
        {visiveis.map((p) => {
          const s = tracos.sinais.find((k) => k.gpio === p.gpio);
          const i = cursor !== null && s && cursor < s.min.length ? cursor : null;
          // A faixa clara vai do menor ao maior valor de cada trecho; a linha é a média.
          const faixa = s?.min.length ? `M${s.max.map((v, k) => `${x(k)} ${y(v)}`).join('L')}L${s.min.map((v, k) => `${x(k)} ${y(v)}`).reverse().join('L')}Z` : '';
          return (
            <li key={p.gpio} className="grid grid-cols-[7.5rem_minmax(0,1fr)] items-center gap-3 py-1 sm:grid-cols-[11rem_minmax(0,1fr)_6rem]">
              <span className="leading-tight"><strong className="font-medium">{p.nome}</strong><span className="block truncate text-sm text-grafite" title={p.usadoPor}>{p.usadoPor}</span></span>
              <div className="relative cursor-crosshair touch-pan-y" onPointerMove={mover}>
                <svg viewBox={`0 0 100 ${ALTURA}`} preserveAspectRatio="none" className="block h-11 w-full" role="img" aria-label={`Tensão em ${p.nome}: agora ${volts(p.volts)}`}>
                  <path d={`M0 ${y(0)}H100M0 ${y(tensao)}H100`} stroke="var(--color-linha)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
                  <path d={faixa} fill="var(--color-mascara-clara)" fillOpacity=".25" stroke="var(--color-mascara-clara)" strokeOpacity=".35" strokeWidth="1" vectorEffect="non-scaling-stroke" />
                  {s && s.med.length > 1 && <path d={`M${s.med.map((v, k) => `${x(k)} ${y(v)}`).join('L')}`} fill="none" stroke="var(--color-mascara-clara)" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />}
                  {i !== null && <path d={`M${x(i)} 0V${ALTURA}`} stroke="var(--color-tinta)" strokeWidth="1" vectorEffect="non-scaling-stroke" />}
                </svg>
              </div>
              <span className="serigrafia hidden text-right sm:block">{i !== null ? volts(s!.med[i]!) : volts(p.volts)}</span>
            </li>
          );
        })}
      </ul>
      <p className="mt-1 text-sm text-grafite" aria-live="off">{cursor !== null ? `Em ${tempo(tracos.inicioUs + cursor * tracos.passoUs)} de simulação. ` : ''}Cada faixa vai de 0 a {tensao.toLocaleString('pt-BR')} V. A linha é a média e a área clara vai do menor ao maior valor.{pinos.length > MAX_VISIVEIS && visiveis.length === MAX_VISIVEIS ? ` São mostrados até ${MAX_VISIVEIS} pinos: desmarque um para ver outro.` : ''}</p>
      <details className="mt-2"><summary className="min-h-9 font-medium">Valores em tabela</summary>
        <div className="overflow-x-auto"><table className="mt-1 w-full max-w-2xl text-left"><thead><tr className="border-b border-linha">{['Pino', 'Peça', 'Modo', 'Nível', 'Tensão'].map((t) => <th key={t} className="py-1 pr-4 font-medium">{t}</th>)}</tr></thead>
          <tbody>{pinos.map((p) => <tr key={p.gpio} className="border-b border-linha"><td className="py-1 pr-4">{p.nome}</td><td className="pr-4">{p.usadoPor}</td><td className="pr-4">{p.pwm !== null ? `PWM ${Math.round(p.pwm * 100)} %` : { entrada: 'Entrada', 'pull-up': 'Entrada com pull-up', 'pull-down': 'Entrada com pull-down', saida: 'Saída' }[p.modo]}</td><td className="pr-4">{p.nivel ? 'Alto' : 'Baixo'}</td><td>{volts(p.volts)}</td></tr>)}</tbody></table></div>
      </details>
    </section>
  );
}
