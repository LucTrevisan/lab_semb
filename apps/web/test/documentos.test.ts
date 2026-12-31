import { resolve } from 'node:path';
import { DOCUMENTOS, gerarDocumento, type IdDocumento } from '@openlab/core';
import { inflateSync } from 'node:zlib';
import { PDFDocument, PDFRawStream } from 'pdf-lib';
import { expect, it } from 'vitest';
import { carregarCatalogo } from '../../server/src/catalogo.ts';
import { gerarDocx } from '../src/documentos/docx.ts';
import { gerarPdf } from '../src/documentos/pdf.ts';
import { gerarPptx } from '../src/documentos/pptx.ts';

const cat = carregarCatalogo(resolve(import.meta.dirname, '../../../catalogo'));
const png = new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
const imagens = { esquematico: { dados: png, tipo: 'png' as const, w: 1, h: 1 } };
/** O pacote não usa compressão: as partes podem ser lidas direto. */
function partes(zip: Uint8Array): Map<string, string> {
  const b = Buffer.from(zip), m = new Map<string, string>();
  for (let i = 0; b.readUInt32LE(i) === 0x04034b50;) { const t = b.readUInt32LE(i + 18), n = b.readUInt16LE(i + 26); m.set(b.toString('utf8', i + 30, i + 30 + n), b.toString('utf8', i + 30 + n, i + 30 + n + t)); i += 30 + n + t; }
  return m;
}
it('gera os arquivos de todos os documentos, com texto difícil e imagens ausentes', async () => {
  const base = cat.modelos.find((m) => m.id === 'irrigacao-automatica')!.conteudo, c = { ...base, nome: 'Irrigação <A&B> "≥ 5 Ω" 日本 \u0001' };
  for (const id of Object.keys(DOCUMENTOS) as IdDocumento[]) {
    const d = gerarDocumento(id, c, cat), pdf = await PDFDocument.load(await gerarPdf(d, imagens));
    expect(pdf.getPageCount()).toBeGreaterThan(0);
    for (const zip of [gerarDocx(d, imagens), gerarPptx(d, imagens)]) {
      const p = partes(zip);
      for (const [nome, xml] of p) if (/\.(xml|rels)$/.test(nome)) {
        expect(xml, nome).not.toMatch(/undefined|NaN|<A&|[\u0000-\u0008]/);
        // Toda relação aponta para uma parte que existe.
        if (nome.endsWith('.rels')) for (const [, alvo] of xml.matchAll(/Target="([^"]+)"/g)) expect([...p.keys()], `${nome}: ${alvo}`).toContain(resolve('/', nome.replace(/_rels\/[^/]+$/, ''), alvo!).replace(/^[A-Z]:/i, '').replaceAll('\\', '/').slice(1));
      }
    }
  }
}, 60_000);

it('mantém no PDF uma linha de código por linha', async () => {
  const c = cat.modelos.find((m) => m.id === 'irrigacao-automatica')!.conteudo, pdf = await PDFDocument.load(await gerarPdf(gerarDocumento('relatorio', c, cat), imagens));
  const textos = pdf.context.enumerateIndirectObjects().flatMap(([, o]) => { if (!(o instanceof PDFRawStream)) return []; try { return [inflateSync(o.contents).toString('latin1')]; } catch { return []; } }).join('\n');
  const escritos = [...textos.matchAll(/<([0-9A-F]+)> Tj/g)].map((m) => Buffer.from(m[1]!, 'hex').toString('latin1'));
  expect(escritos).toContain('void setup() {');
  expect(escritos).toContain('void loop() {');
});
