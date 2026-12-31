import { publico } from '../dados/edicao.ts';
import { useTema } from '../dados/tema.ts';

/** O logo tem versão para fundo escuro, porque o marinho some nele. */
export function Logo({ marca = false, alt = '', className }: { marca?: boolean; alt?: string; className: string }) {
  const nome = `${marca ? 'marca' : 'logo'}${useTema() === 'escuro' ? '-escuro' : ''}.png`;
  return <img src={publico(nome)} alt={alt} width={marca ? 250 : 745} height={marca ? 250 : 233} className={className} />;
}
