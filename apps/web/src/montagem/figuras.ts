// Gera as figuras da biblioteca e dos projetos prontos. Aberto por scripts/gerar-figuras.ts, fora do programa publicado.
import '@fontsource-variable/archivo/wdth.css';
import { montarProtoboard, type BaseCatalogo, type ConteudoProjeto } from '@openlab/core';
import { Cena } from './cena.ts';
import { CenaPeca, montagemDe, TEM_MODELO_PROPRIO } from './peca3d.ts';

const canvas = () => { const c = document.createElement('canvas'); document.querySelector('canvas')!.replaceWith(c); return c; };
const tamanho = (c: HTMLCanvasElement, w: number, h: number) => { c.style.cssText = `width:${w}px;height:${h}px;display:block`; c.width = w; c.height = h; };
async function paraWebp(png: Blob, qualidade: number): Promise<string> {
  const img = await createImageBitmap(png), t = document.createElement('canvas'); t.width = img.width; t.height = img.height; t.getContext('2d')!.drawImage(img, 0, 0);
  return t.toDataURL('image/webp', qualidade).split(',')[1]!;
}
const api = {
  async peca(cat: BaseCatalogo, id: string, w: number, h: number) {
    await document.fonts.load('600 20px "Archivo Variable"');
    const m = TEM_MODELO_PROPRIO.has(id) ? id : montagemDe(cat, id); if (!m) return null;
    const c = canvas(); tamanho(c, w, h);
    const cena = new CenaPeca(c, m, { fundo: false });
    try { return await paraWebp(await cena.fotografar(), 0.86); } finally { cena.fechar(); }
  },
  async projeto(cat: BaseCatalogo, conteudo: ConteudoProjeto, w: number, h: number) {
    await document.fonts.load('600 20px "Archivo Variable"');
    const r = montarProtoboard(conteudo, cat); if (!r.ok) throw new Error(r.motivo);
    const c = canvas(); tamanho(c, w, h);
    const cena = new Cena(c, r.montagem, () => {});
    try { cena.aplicar({ explosao: 0, fios: true, interior: false, visiveis: null, pecaId: null, redes: new Set(), animar: false }); return await paraWebp(await cena.fotografar(), 0.82); } finally { cena.fechar(); }
  },
};
(window as unknown as { figuras: typeof api }).figuras = api;
