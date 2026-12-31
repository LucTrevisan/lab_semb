import type { BlocoDocumento, Documento } from '@openlab/core';
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib';
import { caber, SEM_IMAGEM, type Imagens } from './tipos.ts';

const cor = (h: string) => rgb(parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255);
const TINTA = cor('17262e'), GRAFITE = cor('4b5d67'), LINHA = cor('c3cfd4'), MASCARA = cor('14294b'), FUNDO = cor('eef2f3');
const W = 595.28, H = 841.89, MARGEM = 54, UTIL = W - MARGEM * 2, BASE = 60;
// As fontes padrão do PDF não têm estes sinais.
const TROCAS: Record<string, string> = { '\u03a9': 'ohm', '≥': '>=', '≤': '<=', '−': '-', '→': '->', '←': '<-', '≈': '~', 'μ': 'µ', '✓': 'v', '\t': '  ' };

export async function gerarPdf(d: Documento, imagens: Imagens): Promise<Uint8Array<ArrayBuffer>> {
  const pdf = await PDFDocument.create();
  const normal = await pdf.embedFont(StandardFonts.Helvetica), negrito = await pdf.embedFont(StandardFonts.HelveticaBold), mono = await pdf.embedFont(StandardFonts.Courier);
  const conhecidos = new Set(normal.getCharacterSet());
  const limpar = (t: string) => [...t.normalize('NFC')].map((c) => TROCAS[c] ?? (c === '\n' || conhecidos.has(c.codePointAt(0)!) ? c : '?')).join('');
  pdf.setTitle(`${d.titulo}: ${d.projeto}`); pdf.setLanguage('pt-BR'); pdf.setCreator('Lab IoT');
  let pagina: PDFPage = pdf.addPage([W, H]), y = H - MARGEM;
  const nova = () => { pagina = pdf.addPage([W, H]); y = H - MARGEM; };
  const garantir = (h: number) => { if (y - h < BASE) nova(); };

  function quebrar(texto: string, f: PDFFont, t: number, largura: number): string[] {
    const linhas: string[] = [];
    for (const par of limpar(texto).split('\n')) {
      let atual = '';
      for (let p of par.split(' ')) {
        if (atual && f.widthOfTextAtSize(`${atual} ${p}`, t) <= largura) { atual += ` ${p}`; continue; }
        if (atual) linhas.push(atual);
        // Palavra maior que a coluna, como um endereço.
        while (f.widthOfTextAtSize(p, t) > largura && p.length > 1) { let n = p.length - 1; while (n > 1 && f.widthOfTextAtSize(p.slice(0, n), t) > largura) n--; linhas.push(p.slice(0, n)); p = p.slice(n); }
        atual = p;
      }
      linhas.push(atual);
    }
    return linhas;
  }
  function escrever(texto: string, o: { f?: PDFFont; t?: number; x?: number; largura?: number; c?: typeof TINTA; antes?: number; depois?: number; junto?: number } = {}) {
    const { f = normal, t = 10.5, x = 0, largura = UTIL - x, c = TINTA, antes = 0, depois = 5, junto = 0 } = o, passo = t * 1.4;
    y -= antes; garantir(passo + junto);
    for (const l of quebrar(texto, f, t, largura)) { garantir(passo); pagina.drawText(l, { x: MARGEM + x, y: y - t, size: t, font: f, color: c }); y -= passo; }
    y -= depois;
  }
  function tabela(b: Extract<BlocoDocumento, { t: 'tabela' }>) {
    const t = b.colunas.length > 5 ? 7.5 : 9, passo = t * 1.32, pad = 4, soma = b.larguras.reduce((s, n) => s + n, 0), larguras = b.larguras.map((l) => (l / soma) * UTIL);
    const linha = (celulas: string[], cabeca: boolean) => {
      const f = cabeca ? negrito : normal, textos = celulas.map((c, i) => quebrar(c, f, t, larguras[i]! - pad * 2)), h = Math.max(...textos.map((x) => x.length), 1) * passo + pad * 2;
      if (y - h < BASE) { nova(); if (!cabeca) linha(b.colunas, true); }
      if (cabeca) pagina.drawRectangle({ x: MARGEM, y: y - h, width: UTIL, height: h, color: FUNDO });
      let x = MARGEM;
      textos.forEach((ls, i) => { ls.forEach((l, k) => pagina.drawText(l, { x: x + pad, y: y - pad - t - k * passo + 1, size: t, font: f, color: TINTA })); x += larguras[i]!; });
      pagina.drawLine({ start: { x: MARGEM, y: y - h }, end: { x: MARGEM + UTIL, y: y - h }, thickness: 0.6, color: cabeca ? GRAFITE : LINHA });
      y -= h;
    };
    garantir(60); linha(b.colunas, true); for (const l of b.linhas) linha(l, false);
    y -= 10;
  }

  escrever(d.titulo, { f: normal, t: 12, c: GRAFITE, depois: 1 });
  escrever(d.projeto, { f: negrito, t: 21, c: MASCARA, depois: 6 });
  for (const [k, v] of d.dados) escrever(`${k}: ${v}`, { t: 10, c: GRAFITE, depois: 0 });
  y -= 8;
  for (const s of d.secoes) {
    // O título acompanha a imagem que vem logo depois dele.
    const b0 = s.blocos[0], im = b0?.t === 'imagem' ? imagens[b0.id] : undefined;
    escrever(s.titulo, { f: negrito, t: 14, c: MASCARA, antes: 12, depois: 4, junto: im ? caber(im, UTIL, 330).h + 30 : 45 });
    for (const b of s.blocos) switch (b.t) {
      case 'p': escrever(b.texto); break;
      case 'sub': escrever(b.texto, { f: negrito, t: 11, antes: 5, depois: 2, junto: 24 }); break;
      case 'aviso': { const n = quebrar(b.texto, normal, 9.5, UTIL - 16).length; garantir(Math.min(n * 13.3, 300)); const topo = y, de = pagina; escrever(b.texto, { t: 9.5, x: 12, depois: 6 }); if (de === pagina) pagina.drawRectangle({ x: MARGEM, y: y + 5, width: 3, height: topo - y - 5, color: cor('f2b705') }); break; }
      case 'lista': b.itens.forEach((i, k) => { garantir(15); const de = pagina, topo = y; escrever(i, { x: 18, depois: 2 }); de.drawText(b.ordenada ? `${k + 1}.` : '•', { x: MARGEM + (b.ordenada ? 0 : 6), y: topo - 10.5, size: 10.5, font: normal, color: GRAFITE }); }); y -= 5; break;
      case 'tabela': tabela(b); break;
      case 'codigo': {
        escrever(b.arquivo, { f: negrito, t: 10, antes: 4, depois: 3, junto: 30 });
        const t = 7.5, max = Math.floor((UTIL - 8) / mono.widthOfTextAtSize('m', t));
        for (const l of limpar(b.texto).split('\n')) for (let i = 0; i === 0 || i < l.length; i += max) { garantir(10); pagina.drawText(l.slice(i, i + max), { x: MARGEM + 4, y: y - t, size: t, font: mono, color: TINTA }); y -= 9.6; }
        y -= 8; break;
      }
      case 'imagem': {
        const i = imagens[b.id];
        if (!i) { escrever(`${b.legenda}. ${SEM_IMAGEM}`); break; }
        const e = i.tipo === 'png' ? await pdf.embedPng(i.dados) : await pdf.embedJpg(i.dados), m = caber(i, UTIL, 330);
        garantir(m.h + 22);
        pagina.drawImage(e, { x: MARGEM + (UTIL - m.w) / 2, y: y - m.h, width: m.w, height: m.h }); y -= m.h + 4;
        escrever(b.legenda, { t: 9, c: GRAFITE, depois: 10 }); break;
      }
    }
  }
  const paginas = pdf.getPages(), rodape = quebrar(`${d.titulo}: ${d.projeto}`, normal, 8.5, UTIL - 80)[0]!;
  paginas.forEach((p, i) => { p.drawText(rodape, { x: MARGEM, y: 34, size: 8.5, font: normal, color: GRAFITE }); const n = `${i + 1} de ${paginas.length}`; p.drawText(n, { x: W - MARGEM - normal.widthOfTextAtSize(n, 8.5), y: 34, size: 8.5, font: normal, color: GRAFITE }); });
  return new Uint8Array(await pdf.save());
}
