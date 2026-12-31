import { montarGabinete, paraScad, type BaseCatalogo, type ConteudoProjeto, type Gabinete } from '@openlab/core';
import urlFonte from '@fontsource/archivo/files/archivo-latin-600-normal.woff?url';
import Modulo from 'manifold-3d';
import urlWasm from 'manifold-3d/manifold.wasm?url';
import { parse } from 'opentype.js';
import { criarLetras } from './letras.ts';
import { avaliar, malhaDe, naMesa, paraStl, type Malha } from './solido.ts';

export interface Parte { malha: Malha; stl: Uint8Array<ArrayBuffer>; scad: string }
export type RespostaGabinete = { ok: true; gabinete: Omit<Gabinete, 'base' | 'tampa'>; base: Parte; tampa: Parte } | { ok: false; motivo: string };

self.onmessage = async (e: MessageEvent<{ conteudo: ConteudoProjeto; catalogo: BaseCatalogo }>) => {
  const responder = (r: RespostaGabinete) => { (self as unknown as { postMessage(m: RespostaGabinete): void }).postMessage(r); };
  try {
    const r = montarGabinete(e.data.conteudo, e.data.catalogo);
    if (!r.ok) { responder(r); return; }
    const [m, fonte] = await Promise.all([Modulo({ locateFile: () => urlWasm }), fetch(urlFonte).then((x) => x.arrayBuffer())]);
    m.setup();
    const letras = criarLetras(parse, fonte), { base, tampa, ...gabinete } = r.gabinete;
    const parte = (s: typeof base, virar: boolean): Parte => { const solido = avaliar(m, s, letras); return { malha: malhaDe(solido), stl: paraStl(malhaDe(naMesa(solido, virar))), scad: `// Lab IoT. Medidas em milímetros.\n$fn = 48;\n${paraScad(s, letras)}\n` }; };
    responder({ ok: true, gabinete, base: parte(base, false), tampa: parte(tampa, true) });
  } catch (erro) { console.error(erro); responder({ ok: false, motivo: 'Não foi possível calcular o gabinete. Recarregue a página e tente de novo.' }); }
};
