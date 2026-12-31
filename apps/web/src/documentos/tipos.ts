import type { IdImagem } from '@openlab/core';

export interface Imagem { dados: Uint8Array<ArrayBuffer>; tipo: 'png' | 'jpeg'; w: number; h: number }
export type Imagens = Partial<Record<IdImagem, Imagem>>;
export const SEM_IMAGEM = 'A imagem não pôde ser gerada neste navegador. Veja a etapa Ligações do projeto.';
/** Maior tamanho com a mesma proporção dentro de uma área. */
export const caber = (i: Pick<Imagem, 'w' | 'h'>, w: number, h: number) => { const k = Math.min(w / i.w, h / i.h); return { w: i.w * k, h: i.h * k }; };
