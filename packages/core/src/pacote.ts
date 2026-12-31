import { ARQUIVO_PRINCIPAL, type Arquivo } from './codigo.ts';
import { nomeArquivo } from './projeto.ts';

/** Nome da pasta do sketch: o Arduino IDE exige que ela tenha o mesmo nome do .ino principal. */
export function nomeSketch(projeto: string): string {
  const n = nomeArquivo(projeto).replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 60);
  return /^[A-Za-z0-9]/.test(n) ? n : `sketch-${n}`;
}
export const nomeNoSketch = (a: Arquivo, sketch: string) => (a.nome === ARQUIVO_PRINCIPAL ? `${sketch}.ino` : a.nome);

const TABELA = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
function crc32(d: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of d) c = TABELA[(c ^ b) & 255]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Pasta do sketch em ZIP. */
export function zipDoSketch(projeto: string, arquivos: Arquivo[]): Uint8Array<ArrayBuffer> {
  const sketch = nomeSketch(projeto), txt = new TextEncoder();
  return zipar(arquivos.map((a) => ({ nome: `${sketch}/${nomeNoSketch(a, sketch)}`, dados: txt.encode(a.texto) })));
}

export interface ArquivoZip { nome: string; dados: Uint8Array }
/** ZIP sem compressão. */
export function zipar(arquivos: ArquivoZip[]): Uint8Array<ArrayBuffer> {
  const txt = new TextEncoder();
  const partes: Uint8Array[] = [], central: Uint8Array[] = [];
  let posicao = 0;
  const campos = (...v: [number, 2 | 4][]) => {
    const b = new DataView(new ArrayBuffer(v.reduce((s, [, n]) => s + n, 0)));
    let i = 0;
    for (const [x, n] of v) { if (n === 2) b.setUint16(i, x, true); else b.setUint32(i, x, true); i += n; }
    return new Uint8Array(b.buffer);
  };
  for (const a of arquivos) {
    const nome = txt.encode(a.nome), { dados } = a;
    // Versão 2.0, nomes em UTF-8, sem compressão, data 01/01/1980.
    const comum: [number, 2 | 4][] = [[20, 2], [0x800, 2], [0, 2], [0, 2], [0x21, 2], [crc32(dados), 4], [dados.length, 4], [dados.length, 4], [nome.length, 2], [0, 2]];
    const local = campos([0x04034b50, 4], ...comum);
    central.push(campos([0x02014b50, 4], [20, 2], ...comum, [0, 2], [0, 2], [0, 2], [0, 4], [posicao, 4]), nome);
    partes.push(local, nome, dados);
    posicao += local.length + nome.length + dados.length;
  }
  const tamanhoCentral = central.reduce((s, p) => s + p.length, 0);
  const tudo = [...partes, ...central, campos([0x06054b50, 4], [0, 2], [0, 2], [arquivos.length, 2], [arquivos.length, 2], [tamanhoCentral, 4], [posicao, 4], [0, 2])];
  const saida = new Uint8Array(tudo.reduce((s, p) => s + p.length, 0));
  let i = 0;
  for (const p of tudo) { saida.set(p, i); i += p.length; }
  return saida;
}
