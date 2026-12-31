import type { ConteudoProjeto, Pcb, ProblemaPcb, Rotas } from '@openlab/core';
import { useEffect, useState } from 'react';
import { useCatalogo } from '../dados/contexto.tsx';
import type { RespostaPcb } from './trabalhador.ts';

export interface PlacaCalculada { pcb: Pcb; /** null enquanto as trilhas são traçadas. */ rotas: Rotas | null; problemas: ProblemaPcb[] }
/** Refaz a placa quando muda algo que a afeta. A anterior continua na tela até a nova chegar. */
export function usePcb(c: ConteudoProjeto, ativo: boolean) {
  const { placas, componentes } = useCatalogo();
  const [placa, setPlaca] = useState<PlacaCalculada | null>(null), [motivo, setMotivo] = useState(''), [calculando, setCalculando] = useState(true);
  const { itens, ligacoes, placaId, pcb } = c;
  useEffect(() => {
    if (!ativo) return;
    setCalculando(true);
    const w = new Worker(new URL('./trabalhador.ts', import.meta.url), { type: 'module' });
    let atual: Pcb | null = null;
    w.onmessage = (e: MessageEvent<RespostaPcb>) => {
      const r = e.data;
      if (r.etapa === 'trilhas') { setPlaca({ pcb: atual!, rotas: r.rotas, problemas: r.problemas }); setCalculando(false); return; }
      if (r.resultado.ok) { atual = r.resultado.pcb; setPlaca({ pcb: atual, rotas: null, problemas: [] }); setMotivo(''); }
      else { setPlaca(null); setMotivo(r.resultado.motivo); setCalculando(false); }
    };
    w.onerror = (e) => { console.error(e.message); setPlaca(null); setMotivo('Não foi possível calcular a placa. Recarregue a página e tente de novo.'); setCalculando(false); };
    w.postMessage({ conteudo: { ...c }, catalogo: { placas, componentes } });
    return () => w.terminate();
    // Só estas partes do projeto mudam a placa.
  }, [itens, ligacoes, placaId, pcb, placas, componentes, ativo]);
  return { placa, motivo, calculando };
}
