import { compararTextos, type Arquivo } from '@openlab/core';

const CONTEXTO = 3;
/** Diferenças linha a linha entre dois programas. */
export function Comparacao({ antes, depois, legenda }: { antes: Arquivo[]; depois: Arquivo[]; legenda: string }) {
  const nomes = [...new Set([...depois, ...antes].map((a) => a.nome))];
  const partes = nomes.map((nome) => {
    const linhas = compararTextos(antes.find((a) => a.nome === nome)?.texto ?? '', depois.find((a) => a.nome === nome)?.texto ?? '');
    const perto = linhas.map((_, i) => linhas.slice(Math.max(0, i - CONTEXTO), i + CONTEXTO + 1).some((l) => l.tipo !== 'igual'));
    return { nome, linhas, perto, mudou: perto.some(Boolean) };
  }).filter((p) => p.mudou);
  if (!partes.length) return <p className="mt-3">Os dois códigos são iguais.</p>;
  return (
    <div className="mt-3 space-y-3" role="region" aria-label="Comparação">
      <p className="text-grafite">{legenda}</p>
      {partes.map(({ nome, linhas, perto }) => (
        <div key={nome}><h3>{nome}</h3>
          <pre className="mt-1 max-h-96 overflow-auto border border-linha bg-white text-sm">{linhas.map((l, i) => perto[i]
            ? <div key={i} className={`w-max min-w-full px-2 ${l.tipo === 'mais' ? 'bg-[#dff1e4]' : l.tipo === 'menos' ? 'bg-[#fbe3e1]' : ''}`}>{l.tipo === 'mais' ? '+ ' : l.tipo === 'menos' ? '- ' : '  '}{l.texto}</div>
            : perto[i - 1] ? <div key={i} className="px-2 text-grafite">…</div> : null)}</pre>
        </div>
      ))}
    </div>
  );
}
