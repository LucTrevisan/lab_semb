import fonteArchivo from '@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2?url';
import { calcularRedes, detalharLigacoes, montarProtoboard, type BaseCatalogo, type ConteudoProjeto, type IdImagem } from '@openlab/core';
import type { ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { Diagrama } from '../diagrama/Diagrama.tsx';
import { posicionar } from '../diagrama/geometria.ts';
import { VistaProtoboard } from '../montagem/VistaProtoboard.tsx';
import type { Imagem, Imagens } from './tipos.ts';

const nada = () => {};
const emBase64 = (b: Blob) => new Promise<string>((ok, falha) => { const l = new FileReader(); l.onload = () => ok(String(l.result)); l.onerror = () => falha(l.error); l.readAsDataURL(b); });
let fonte: Promise<string> | null = null;
/** Uma imagem SVG não enxerga as fontes da página: ela vai dentro do arquivo. */
const lerFonte = () => (fonte ??= fetch(fonteArchivo).then((r) => r.blob()).then(emBase64).catch((e) => { fonte = null; throw e; }));

async function paraBytes(c: HTMLCanvasElement, tipo: Imagem['tipo']): Promise<Imagem> {
  const b = await new Promise<Blob>((ok, falha) => c.toBlob((x) => (x ? ok(x) : falha(new Error('O navegador não gerou a imagem.'))), `image/${tipo}`, 0.9));
  return { dados: new Uint8Array(await b.arrayBuffer()), tipo, w: c.width, h: c.height };
}
function foraDaTela(w: number, h: number) { const d = document.createElement('div'); d.className = 'papel'; d.style.cssText = `position:fixed;left:-20000px;top:0;width:${w}px;height:${h}px`; d.setAttribute('aria-hidden', 'true'); document.body.append(d); return d; }

const COPIAR = ['fill', 'stroke', 'font-size', 'font-weight', 'font-stretch', 'font-variant-numeric'];
/** Desenha uma vista do Lab IoT em PNG, do mesmo jeito que aparece na tela. */
async function fotografarSvg(vista: ReactNode): Promise<Imagem> {
  const area = foraDaTela(1200, 800), raiz = createRoot(area);
  try {
    flushSync(() => raiz.render(vista));
    const svg = area.querySelector('svg')!, grupo = svg.querySelector('g')!, b = grupo.getBBox(), m = 14;
    const originais = svg.querySelectorAll('[class], text'), copia = svg.cloneNode(true) as SVGSVGElement;
    copia.querySelectorAll('[class], text').forEach((e, i) => { const s = getComputedStyle(originais[i]!); (e as SVGElement).style.cssText += COPIAR.map((p) => `${p}:${s.getPropertyValue(p)}`).join(';'); });
    copia.querySelector('g')!.removeAttribute('transform');
    const [w, h] = [b.width + m * 2, b.height + m * 2], k = Math.min(3, 2400 / Math.max(w, h));
    for (const [a, v] of Object.entries({ xmlns: 'http://www.w3.org/2000/svg', viewBox: `${b.x - m} ${b.y - m} ${w} ${h}`, width: w * k, height: h * k, 'font-family': 'ArchivoDoc, sans-serif' })) copia.setAttribute(a, String(v));
    const estilo = document.createElementNS('http://www.w3.org/2000/svg', 'style');
    estilo.textContent = `@font-face{font-family:ArchivoDoc;src:url(${await lerFonte()});font-weight:100 900;font-stretch:62% 125%}`;
    copia.prepend(estilo);
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copia))}`;
    await img.decode();
    const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
    const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
    return await paraBytes(c, 'png');
  } finally { raiz.unmount(); area.remove(); }
}

async function fotografar3D(montagem: Parameters<typeof VistaProtoboard>[0]['montagem']): Promise<Imagem> {
  const { Cena } = await import('../montagem/cena.ts');
  const area = foraDaTela(1280, 800), canvas = document.createElement('canvas'); canvas.style.cssText = 'width:1280px;height:800px;display:block'; canvas.width = 1280; canvas.height = 800; area.append(canvas);
  try {
    const cena = new Cena(canvas, montagem, nada);
    try {
      cena.aplicar({ explosao: 0, fios: true, interior: false, visiveis: null, pecaId: null, redes: new Set(), animar: false });
      const foto = await createImageBitmap(await cena.fotografar()), c = document.createElement('canvas'); c.width = foto.width; c.height = foto.height; c.getContext('2d')!.drawImage(foto, 0, 0);
      return await paraBytes(c, 'jpeg');
    } finally { cena.fechar(); }
  } finally { area.remove(); }
}

/** Gera só as imagens pedidas. A que falhar fica de fora, e o documento diz isso. */
export async function gerarImagens(c: ConteudoProjeto, cat: BaseCatalogo, ids: IdImagem[]): Promise<Imagens> {
  const r: Imagens = {};
  if (!ids.length) return r;
  await document.fonts.ready;
  const m = ids.some((i) => i !== 'esquematico') ? montarProtoboard(c, cat) : null;
  const tentar = async (id: IdImagem, f: () => Promise<Imagem>) => { if (!ids.includes(id)) return; try { r[id] = await f(); } catch (e) { console.warn(`Imagem ${id} não gerada`, e); } };
  await tentar('esquematico', () => fotografarSvg(<Diagrama estilo="esquematico" elementos={posicionar(c, cat)} ligacoes={detalharLigacoes(c, calcularRedes(c, cat))} selecao={null} chave="documento" aoSelecionar={nada} aoMover={nada} aoConectar={nada} aoReligar={nada} />));
  if (m?.ok) {
    await tentar('protoboard', () => fotografarSvg(<VistaProtoboard montagem={m.montagem} pecaId={null} redes={new Set()} visiveis={null} aoSelecionarPeca={nada} aoSelecionarFio={nada} aoMover={nada} />));
    await tentar('3d', () => fotografar3D(m.montagem));
  }
  return r;
}
