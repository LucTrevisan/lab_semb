import { linhasDe, TEXTOS, type ChaveTexto, type Textos } from '@openlab/core';

/** Mostra só os textos que foram escritos. */
export function TextosAtividade({ textos, chaves }: { textos: Textos; chaves: readonly ChaveTexto[] }) {
  return <>{chaves.map((k) => { const l = linhasDe(textos[k] ?? ''); return l.length > 0 && (
    <section key={k} className="mt-5 max-w-prose"><h2>{TEXTOS[k].nome}</h2>
      {TEXTOS[k].tipo === 'lista' ? k === 'requisitos' ? <ol className="mt-1 list-decimal space-y-1 pl-6">{l.map((x, i) => <li key={i}>{x}</li>)}</ol> : <ul className="mt-1 list-disc space-y-1 pl-6">{l.map((x, i) => <li key={i}>{x}</li>)}</ul> : l.map((x, i) => <p key={i} className="mt-1">{x}</p>)}
    </section>); })}</>;
}
