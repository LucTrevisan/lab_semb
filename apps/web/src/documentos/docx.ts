import type { Documento } from '@openlab/core';
import { NUCLEO, pacote, propriedades, R, relacoes, x, XML } from './ooxml.ts';
import { caber, SEM_IMAGEM, type Imagens } from './tipos.ts';

const NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
/** Largura útil em twips: A4 com margens de 2 cm. */
const UTIL = 9638, EMU = 635;
const linhas = (t: string) => t.split('\n').map((l, i) => `${i ? '<w:br/>' : ''}<w:t xml:space="preserve">${x(l)}</w:t>`).join('');
const par = (texto: string, estilo = '', props = '') => `<w:p><w:pPr>${estilo ? `<w:pStyle w:val="${estilo}"/>` : ''}${props}</w:pPr><w:r>${linhas(texto)}</w:r></w:p>`;

export function gerarDocx(d: Documento, imagens: Imagens): Uint8Array<ArrayBuffer> {
  const rels: [string, string, string][] = [['rIdE', 'styles', 'styles.xml'], ['rIdN', 'numbering', 'numbering.xml'], ['rIdF', 'footer', 'footer1.xml']], midia: Record<string, Uint8Array> = {};
  let listas = 0;
  const imagem = (id: keyof Imagens, legenda: string) => {
    const i = imagens[id];
    if (!i) return par(`${legenda}. ${SEM_IMAGEM}`);
    const n = Object.keys(midia).length + 1, m = caber(i, UTIL, 7000), cx = Math.round(m.w * EMU), cy = Math.round(m.h * EMU);
    midia[`word/media/imagem${n}.${i.tipo}`] = i.dados; rels.push([`rIdI${n}`, 'image', `media/imagem${n}.${i.tipo}`]);
    return `<w:p><w:pPr><w:keepNext/><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="Imagem ${n}" descr="${x(legenda)}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${n}" name="Imagem ${n}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdI${n}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>${par(legenda, 'Legenda')}`;
  };
  const tabela = (colunas: string[], corpo: string[][], larguras: number[]) => {
    const soma = larguras.reduce((s, n) => s + n, 0), w = larguras.map((l) => Math.round((l / soma) * UTIL)), estilo = colunas.length > 5 ? 'TabelaPequena' : 'Tabela';
    const linha = (c: string[], cab: boolean) => `<w:tr><w:trPr><w:cantSplit/>${cab ? '<w:tblHeader/>' : ''}</w:trPr>${c.map((t, i) => `<w:tc><w:tcPr><w:tcW w:w="${w[i]}" w:type="dxa"/>${cab ? '<w:shd w:val="clear" w:color="auto" w:fill="E3EAEC"/>' : ''}</w:tcPr><w:p><w:pPr><w:pStyle w:val="${estilo}"/></w:pPr><w:r>${cab ? '<w:rPr><w:b/></w:rPr>' : ''}${linhas(t)}</w:r></w:p></w:tc>`).join('')}</w:tr>`;
    const borda = (n: string) => `<w:${n} w:val="single" w:sz="4" w:space="0" w:color="C3CFD4"/>`;
    return `<w:tbl><w:tblPr><w:tblW w:w="${UTIL}" w:type="dxa"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(borda).join('')}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${w.map((n) => `<w:gridCol w:w="${n}"/>`).join('')}</w:tblGrid>${linha(colunas, true)}${corpo.map((l) => linha(l, false)).join('')}</w:tbl>${par('')}`;
  };
  const corpo = [par(d.titulo, 'Subtitle'), par(d.projeto, 'Title'), ...d.dados.map(([k, v]) => par(`${k}: ${v}`, 'Dados')), ...d.secoes.flatMap((s) => [par(s.titulo, 'Heading1'), ...s.blocos.map((b) => {
    switch (b.t) {
      case 'p': return par(b.texto);
      case 'sub': return par(b.texto, 'Heading2');
      case 'aviso': return par(b.texto, 'Aviso');
      case 'lista': { const n = b.ordenada ? 2 + listas++ : 1; return b.itens.map((i) => par(i, 'ListParagraph', `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${n}"/></w:numPr>`)).join(''); }
      case 'tabela': return tabela(b.colunas, b.linhas, b.larguras);
      case 'codigo': return par(b.arquivo, 'Heading2') + b.texto.split('\n').map((l) => par(l.replace(/\t/g, '  '), 'Codigo')).join('');
      case 'imagem': return imagem(b.id, b.legenda);
    }
  })])].join('');
  const estilo = (id: string, nome: string, ppr: string, rpr: string, base = true) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${nome}"/>${base ? '<w:basedOn w:val="Normal"/>' : ''}<w:qFormat/><w:pPr>${ppr}</w:pPr><w:rPr>${rpr}</w:rPr></w:style>`;
  const fonte = (f: string) => `<w:rFonts w:ascii="${f}" w:hAnsi="${f}" w:cs="${f}"/>`, tam = (n: number) => `<w:sz w:val="${n * 2}"/><w:szCs w:val="${n * 2}"/>`;
  const estilos = `${XML}<w:styles xmlns:w="${NS}"><w:docDefaults><w:rPrDefault><w:rPr>${fonte('Arial')}<w:color w:val="17262E"/>${tam(11)}<w:lang w:val="pt-BR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${
    estilo('Title', 'Title', '<w:spacing w:after="120"/>', `<w:b/><w:color w:val="14294B"/>${tam(22)}`)}${estilo('Subtitle', 'Subtitle', '<w:spacing w:after="0"/>', `<w:color w:val="4B5D67"/>${tam(12)}`)}${estilo('Dados', 'Dados', '<w:spacing w:after="0"/>', '<w:color w:val="4B5D67"/>')}${
    estilo('Heading1', 'heading 1', '<w:keepNext/><w:spacing w:before="360" w:after="100"/><w:outlineLvl w:val="0"/>', `<w:b/><w:color w:val="14294B"/>${tam(15)}`)}${estilo('Heading2', 'heading 2', '<w:keepNext/><w:spacing w:before="160" w:after="60"/><w:outlineLvl w:val="1"/>', `<w:b/>${tam(11)}`)}${
    estilo('ListParagraph', 'List Paragraph', '<w:spacing w:after="40"/>', '')}${estilo('Legenda', 'Legenda', '<w:spacing w:after="200"/><w:jc w:val="center"/>', `<w:color w:val="4B5D67"/>${tam(9)}`)}${estilo('Tabela', 'Tabela', '<w:spacing w:before="40" w:after="40" w:line="240" w:lineRule="auto"/>', tam(9))}${estilo('TabelaPequena', 'Tabela pequena', '<w:spacing w:before="40" w:after="40" w:line="240" w:lineRule="auto"/>', tam(8))}${
    estilo('Aviso', 'Aviso', '<w:pBdr><w:left w:val="single" w:sz="24" w:space="8" w:color="F2B705"/></w:pBdr>', tam(10))}${estilo('Codigo', 'Codigo', '<w:spacing w:after="0" w:line="240" w:lineRule="auto"/>', `${fonte('Courier New')}${tam(8)}`)}</w:styles>`;
  const nivel = (fmt: string, texto: string) => `<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${texto}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="454" w:hanging="340"/></w:pPr></w:lvl>`;
  const numeracao = `${XML}<w:numbering xmlns:w="${NS}"><w:abstractNum w:abstractNumId="0">${nivel('bullet', '•')}</w:abstractNum><w:abstractNum w:abstractNumId="1">${nivel('decimal', '%1.')}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>${Array.from({ length: listas }, (_, i) => `<w:num w:numId="${2 + i}"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>`).join('')}</w:numbering>`;
  const campo = (c: string) => `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${c} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>`;
  const rodape = `${XML}<w:ftr xmlns:w="${NS}"><w:p><w:pPr><w:pStyle w:val="Dados"/><w:tabs><w:tab w:val="right" w:pos="${UTIL}"/></w:tabs></w:pPr><w:r><w:t xml:space="preserve">${x(d.titulo)}</w:t></w:r><w:r><w:tab/></w:r>${campo('PAGE')}<w:r><w:t xml:space="preserve"> de </w:t></w:r>${campo('NUMPAGES')}</w:p></w:ftr>`;
  const documento = `${XML}<w:document xmlns:w="${NS}" xmlns:r="${R}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>${corpo}<w:sectPr><w:footerReference w:type="default" r:id="rIdF"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  return pacote({
    '_rels/.rels': relacoes([['rId1', 'officeDocument', 'word/document.xml'], NUCLEO]), 'docProps/core.xml': propriedades(`${d.titulo}: ${d.projeto}`),
    'word/document.xml': documento, 'word/styles.xml': estilos, 'word/numbering.xml': numeracao, 'word/footer1.xml': rodape, 'word/_rels/document.xml.rels': relacoes(rels), ...midia,
  }, { 'word/document.xml': 'wordprocessingml.document.main', 'word/styles.xml': 'wordprocessingml.styles', 'word/numbering.xml': 'wordprocessingml.numbering', 'word/footer1.xml': 'wordprocessingml.footer' });
}
