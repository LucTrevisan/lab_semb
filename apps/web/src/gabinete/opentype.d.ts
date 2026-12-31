// O pacote não publica os tipos. Aqui estão só as partes usadas.
declare module 'opentype.js' {
  type Comando = { type: 'M' | 'L'; x: number; y: number } | { type: 'Q'; x1: number; y1: number; x: number; y: number } | { type: 'C'; x1: number; y1: number; x2: number; y2: number; x: number; y: number } | { type: 'Z' };
  export interface Font { charToGlyphIndex(c: string): number; getPath(texto: string, x: number, y: number, tamanho: number): { commands: Comando[] } }
  export function parse(dados: ArrayBuffer): Font;
}
