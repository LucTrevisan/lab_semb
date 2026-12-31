import type { Componente, Placa } from '@openlab/core';
import { publico } from '../dados/edicao.ts';
import figuras from '../dados/figuras.json';
import { FiguraComponente } from './FiguraComponente.tsx';

const prontas = new Set<string>(figuras);
export const temFigura = (nome: string) => prontas.has(nome);
export const urlFigura = (nome: string) => publico(`figuras/${nome}.webp`);

/** Figura feita com o modelo 3D da peça. Peças novas no catálogo, ou com cor ou faixas próprias, usam o desenho simples. */
export function FiguraReal({ componente: c, parametros, className }: { componente: Componente; parametros?: Record<string, string>; className?: string }) {
  const outra = c.forma === 'led' || c.forma === 'resistor' ? c.parametros.some((p) => (parametros?.[p.id] ?? p.padrao) !== p.padrao) : false;
  if (outra || !temFigura(c.id)) return <FiguraComponente componente={c} parametros={parametros} className={className} />;
  return <img src={urlFigura(c.id)} width={360} height={270} loading="lazy" decoding="async" alt={`Ilustração: ${c.nome}`} className={`object-contain ${className ?? ''}`} />;
}
export function FotoPlaca({ placa, className }: { placa: Placa; className?: string }) {
  return temFigura(placa.id) ? <img src={urlFigura(placa.id)} width={360} height={270} loading="lazy" decoding="async" alt={`Ilustração: ${placa.nome}`} className={`object-contain ${className ?? ''}`} /> : null;
}
