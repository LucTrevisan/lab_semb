import { Trash2 } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';

const FINAIS = { nl: ['Nova linha', '\n'], crlf: ['CR e nova linha', '\r\n'], nada: ['Sem final', ''] } as const;

/** Mensagens da serial, da simulação ou de uma placa real. */
export function MonitorSerial({ titulo = 'Monitor serial', texto, vazio, aoEnviar, aoLimpar, children }: { titulo?: string; texto: string; vazio: string; aoEnviar: ((t: string) => void) | null; aoLimpar: () => void; children?: ReactNode }) {
  const caixa = useRef<HTMLPreElement>(null), noFim = useRef(true);
  const [envio, setEnvio] = useState('');
  const [final, setFinal] = useState<keyof typeof FINAIS>('nl');
  // Acompanha as mensagens novas, a menos que a pessoa tenha rolado para cima para ler.
  useLayoutEffect(() => { const c = caixa.current; if (c && noFim.current) c.scrollTop = c.scrollHeight; }, [texto]);
  function enviar(e: FormEvent) { e.preventDefault(); aoEnviar?.(envio + FINAIS[final][1]); setEnvio(''); }
  return (
    <section aria-label={titulo}>
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-2"><h2>{titulo}</h2><span className="flex items-center gap-1">{children}<button type="button" className="botao-icone" title="Limpar mensagens" aria-label="Limpar mensagens" onClick={aoLimpar}><Trash2 size={18} /></button></span></div>
      <pre ref={caixa} tabIndex={0} aria-label="Mensagens recebidas" onScroll={(e) => { const c = e.currentTarget; noFim.current = c.scrollHeight - c.scrollTop - c.clientHeight < 24; }}
        className="mt-1 h-56 overflow-auto rounded border border-linha bg-caixa p-3 text-sm whitespace-pre-wrap">{texto.replaceAll('\r', '') || <span className="text-grafite">{vazio}</span>}</pre>
      <form onSubmit={enviar} className="mt-2 flex flex-wrap gap-2">
        <input className="campo min-w-32 flex-1" aria-label="Mensagem para a placa" placeholder="Mensagem para a placa" value={envio} onChange={(e) => setEnvio(e.target.value)} disabled={!aoEnviar} />
        <select className="campo w-auto" aria-label="Final da mensagem" value={final} onChange={(e) => setFinal(e.target.value as keyof typeof FINAIS)}>{Object.entries(FINAIS).map(([k, [n]]) => <option key={k} value={k}>{n}</option>)}</select>
        <button className="botao" disabled={!aoEnviar}>Enviar</button>
      </form>
    </section>
  );
}
