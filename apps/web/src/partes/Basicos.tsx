import { LoaderCircle } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';

export function Tabela({ rotulo, colunas, children, largura = 'min-w-2xl' }: { rotulo: string; colunas: string[]; children: ReactNode; largura?: string }) {
  return (
    <div className="relative overflow-x-auto">
      <table aria-label={rotulo} className={`w-full text-left ${largura}`}>
        <thead className="border-b border-linha text-sm text-grafite"><tr>{colunas.map((t, i) => <th key={i} scope="col" className="py-2 pr-4 align-bottom font-semibold">{t || <span className="sr-only">Ações</span>}</th>)}</tr></thead>
        <tbody className="divide-y divide-linha [&_tr:hover]:bg-manta [&_td]:py-1.5 [&_td]:pr-4">{children}</tbody>
      </table>
    </div>
  );
}
export const Carregando = ({ children = 'Carregando…' }: { children?: ReactNode }) => <p role="status" className="flex items-center gap-2 text-grafite"><LoaderCircle size={18} className="animate-spin" aria-hidden />{children}</p>;
export function Estado({ erro, recarregar }: { erro: string; recarregar: () => void }) {
  return erro ? <p role="alert">{erro} <button type="button" className="link min-h-10" onClick={recarregar}>Tentar de novo</button></p> : <Carregando />;
}
/** Pede confirmação do que não pode ser desfeito. */
export function Confirmar({ aberto, titulo, texto, botao, aoConfirmar, aoFechar }: { aberto: boolean; titulo: string; texto: string; botao: string; aoConfirmar: () => void; aoFechar: () => void }) {
  const d = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (aberto) d.current?.showModal(); else d.current?.close(); }, [aberto]);
  return (
    <dialog ref={d} aria-label={titulo} onClose={aoFechar} className="m-auto max-w-md rounded-md bg-folha p-6 text-tinta backdrop:bg-tinta/60">
      <h2>{titulo}</h2><p className="mt-2 mb-5">{texto}</p>
      <form method="dialog" className="flex flex-wrap justify-end gap-2"><button className="botao">Cancelar</button><button className="botao botao-perigo" onClick={aoConfirmar}>{botao}</button></form>
    </dialog>
  );
}
