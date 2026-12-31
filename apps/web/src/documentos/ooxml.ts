import { zipar } from '@openlab/core';

// O XML 1.0 não aceita caracteres de controle.
export const x = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
export const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
export const REL = 'application/vnd.openxmlformats-package.relationships+xml';
export const relacoes = (l: [id: string, tipo: string, alvo: string][]) => `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${l.map(([id, t, a]) => `<Relationship Id="${id}" Type="${t.startsWith('http') ? t : `${R}/${t}`}" Target="${a}"/>`).join('')}</Relationships>`;
export const propriedades = (titulo: string) => `${XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${x(titulo)}</dc:title><dc:creator>lab_IoT</dc:creator><dc:language>pt-BR</dc:language><dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().slice(0, 19)}Z</dcterms:created></cp:coreProperties>`;
export const NUCLEO: [string, string, string] = ['rIdP', 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties', 'docProps/core.xml'];

/** Junta as partes em um pacote do Office. "tipos" associa cada parte ao tipo de conteúdo. */
export function pacote(partes: Record<string, string | Uint8Array>, tipos: Record<string, string>): Uint8Array<ArrayBuffer> {
  const txt = new TextEncoder();
  const conteudo = `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="${REL}"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>${Object.entries(tipos).map(([p, t]) => `<Override PartName="/${p}" ContentType="application/vnd.openxmlformats-officedocument.${t}+xml"/>`).join('')}</Types>`;
  return zipar([['[Content_Types].xml', conteudo] as const, ...Object.entries(partes)].map(([nome, d]) => ({ nome, dados: typeof d === 'string' ? txt.encode(d) : d })));
}
