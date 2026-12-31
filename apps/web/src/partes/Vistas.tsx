import { Link } from 'react-router';

/** Alternador de vistas de uma etapa. A escolha fica no endereço, para poder ser compartilhada. */
export function Vistas({ opcoes, atual, rotulo }: { opcoes: Record<string, string>; atual: string; rotulo: string }) {
  return (
    <nav aria-label={rotulo} className="flex w-max max-w-full gap-1 overflow-x-auto rounded border border-linha bg-manta p-1 print:hidden">
      {Object.entries(opcoes).map(([id, nome]) => (
        <Link key={id} to={`?vista=${id}`} replace aria-current={id === atual ? 'page' : undefined}
          className="flex min-h-9 shrink-0 items-center rounded-sm px-3.5 font-medium text-grafite transition-colors hover:text-mascara aria-[current=page]:bg-folha aria-[current=page]:text-mascara aria-[current=page]:shadow-sm">{nome}</Link>
      ))}
    </nav>
  );
}
