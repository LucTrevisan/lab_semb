import { CircleAlert, CircleCheck } from 'lucide-react';
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, mensagem, type Catalogo, type EstadoIa } from './api.ts';

const CatalogoCtx = createContext<Catalogo | null>(null);
export function useCatalogo(): Catalogo {
  const c = use(CatalogoCtx);
  if (!c) throw new Error('useCatalogo fora do provedor');
  return c;
}

export function ProvedorCatalogo({ children }: { children: ReactNode }) {
  const [catalogo, setCatalogo] = useState<Catalogo | null>(null);
  const [erro, setErro] = useState('');
  const carregar = useCallback(() => {
    setErro('');
    api.catalogo().then(setCatalogo, (e) => setErro(mensagem(e)));
  }, []);
  useEffect(carregar, [carregar]);
  if (erro) return (
    <main className="mx-auto mt-24 max-w-md p-6">
      <h1>O Lab IoT não carregou</h1>
      <p className="my-4">{erro}</p>
      <button type="button" className="botao botao-principal" onClick={carregar}>Tentar de novo</button>
    </main>
  );
  return catalogo ? <CatalogoCtx value={catalogo}>{children}</CatalogoCtx> : <p className="p-8">Carregando…</p>;
}

/** Estado da IA neste servidor, consultado ao abrir a tela que a usa. null enquanto carrega ou se a consulta falhar. */
export function useIa(): EstadoIa | null {
  const [ia, setIa] = useState<EstadoIa | null>(null);
  useEffect(() => { let ativo = true; api.ia().then((e) => { if (ativo) setIa(e); }, () => {}); return () => { ativo = false; }; }, []);
  return ia;
}

interface Aviso { id: number; texto: string; erro?: boolean; acao?: { rotulo: string; executar: () => void } }
type Avisar = (a: Omit<Aviso, 'id'>) => void;
const AvisoCtx = createContext<Avisar>(() => {});
export const useAvisar = () => use(AvisoCtx);

export function ProvedorAvisos({ children }: { children: ReactNode }) {
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const avisar = useMemo<Avisar>(() => (a) => setAviso({ ...a, id: Date.now() }), []);
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), aviso.erro ? 12_000 : 8_000);
    return () => clearTimeout(t);
  }, [aviso]);
  return (
    <AvisoCtx value={avisar}>
      {children}
      <div role="status" className="pointer-events-none fixed print:hidden inset-x-4 bottom-4 z-50 flex justify-center">
        {aviso && (
          <div key={aviso.id} className="pointer-events-auto flex max-w-xl items-center gap-4 rounded-md border border-white/20 bg-marinho px-4 py-2 text-white shadow-lg">
            {aviso.erro ? <CircleAlert size={20} className="shrink-0 text-multimetro" aria-label="Erro" /> : <CircleCheck size={20} className="shrink-0 text-ciano" aria-hidden />}
            <span className="max-h-40 overflow-auto whitespace-pre-wrap">{aviso.texto}</span>
            {aviso.acao && <button type="button" className="min-h-10 font-semibold text-ciano underline underline-offset-4" onClick={() => { aviso.acao!.executar(); setAviso(null); }}>{aviso.acao.rotulo}</button>}
            <button type="button" className="min-h-10 px-1 underline underline-offset-4" onClick={() => setAviso(null)}>Fechar</button>
          </div>
        )}
      </div>
    </AvisoCtx>
  );
}
