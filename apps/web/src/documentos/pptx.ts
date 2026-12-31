import type { BlocoDocumento, Documento } from '@openlab/core';
import { NUCLEO, pacote, propriedades, R, relacoes, x, XML } from './ooxml.ts';
import { caber, type Imagens } from './tipos.ts';

const NS = `xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${R}" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"`;
const PT = 12700, W = 960, H = 540, M = 48;
const ext = (l: number, t: number, w: number, h: number) => `<a:off x="${Math.round(l * PT)}" y="${Math.round(t * PT)}"/><a:ext cx="${Math.round(w * PT)}" cy="${Math.round(h * PT)}"/>`;
const GRUPO = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
const solido = (c: string) => `<a:solidFill><a:srgbClr val="${c}"/></a:solidFill>`;
type Linha = { t: string; marca?: string; negrito?: boolean };
interface Quadro { titulo: string; linhas?: Linha[]; tabela?: Extract<BlocoDocumento, { t: 'tabela' }>; imagem?: { id: keyof Imagens; legenda: string } }

/** Linhas que um texto ocupa na largura do slide, em 20 pt. */
const altura = (t: string) => Math.ceil(t.length / 82);
function dividir(d: Documento, imagens: Imagens): Quadro[] {
  const q: Quadro[] = [];
  for (const s of d.secoes) {
    let linhas: Linha[] = [];
    const fechar = () => { if (linhas.length) q.push({ titulo: s.titulo, linhas }); linhas = []; };
    const incluir = (novas: Linha[]) => { for (const l of novas) { if (linhas.reduce((n, a) => n + altura(a.t) + 0.35, 0) + altura(l.t) > 10) fechar(); linhas.push(l); } };
    for (const b of s.blocos) {
      if (b.t === 'p' || b.t === 'aviso') incluir((b.texto.match(/[^]{1,700}(?:\s|$)/g) ?? [b.texto]).map((t) => ({ t: t.trim() })));
      else if (b.t === 'sub') { fechar(); incluir([{ t: b.texto, negrito: true }]); }
      else if (b.t === 'lista') incluir(b.itens.map((t, i) => ({ t, marca: b.ordenada ? `${i + 1}.` : '•' })));
      else if (b.t === 'imagem') { if (imagens[b.id]) { fechar(); q.push({ titulo: b.legenda, imagem: b }); } }
      // O código fica no PDF e no DOCX: em um slide, não daria para ler.
      else if (b.t === 'tabela') { fechar(); for (let i = 0; i < Math.max(1, b.linhas.length); i += 8) q.push({ titulo: s.titulo, tabela: { ...b, linhas: b.linhas.slice(i, i + 8) } }); }
    }
    fechar();
  }
  return q;
}

export function gerarPptx(d: Documento, imagens: Imagens): Uint8Array<ArrayBuffer> {
  const partes: Record<string, string | Uint8Array> = {}, tipos: Record<string, string> = {}, quadros = dividir(d, imagens), n = quadros.length + 1;
  const texto = (id: number, nome: string, pos: string, corpo: string, ph = '', ancora = 't') => `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${nome}"/><p:cNvSpPr${ph ? '><a:spLocks noGrp="1"/></p:cNvSpPr>' : ' txBox="1"/>'}<p:nvPr>${ph}</p:nvPr></p:nvSpPr><p:spPr><a:xfrm>${pos}</a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" anchor="${ancora}"><a:normAutofit/></a:bodyPr><a:lstStyle/>${corpo}</p:txBody></p:sp>`;
  const par = (t: string, tam: number, cor: string, o: { b?: boolean; ppr?: string } = {}) => `<a:p>${o.ppr ?? ''}<a:r><a:rPr lang="pt-BR" sz="${tam * 100}"${o.b ? ' b="1"' : ''}>${solido(cor)}</a:rPr><a:t>${x(t)}</a:t></a:r></a:p>`;
  const slide = (corpo: string, fundo: string) => `${XML}<p:sld ${NS}><p:cSld><p:bg><p:bgPr>${solido(fundo)}<a:effectLst/></p:bgPr></p:bg><p:spTree>${GRUPO}${corpo}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
  const titulo = (t: string, tam: number, cor: string, pos: string, ancora: string) => texto(2, 'Título', pos, par(t, tam, cor, { b: true }), '<p:ph type="title"/>', ancora);

  const slides = [slide(titulo(d.projeto, 40, 'FFFFFF', ext(M * 1.5, 150, W - M * 3, 170), 'b') + texto(3, 'Dados', ext(M * 1.5, 340, W - M * 3, 120), [d.titulo, ...d.dados.map(([k, v]) => `${k}: ${v}`)].map((t, i) => par(t, i ? 16 : 22, i ? 'C3CFD4' : 'F2B705')).join('')), '14294B')];
  quadros.forEach((q, k) => {
    const i = k + 2, rels: [string, string, string][] = [['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml']];
    let corpo = titulo(q.titulo, 28, '14294B', ext(M, 30, W - M * 2, 56), 'ctr') + texto(3, 'Número', ext(W - M - 60, H - 34, 60, 18), par(String(i), 12, '4B5D67', { ppr: '<a:pPr algn="r"/>' }));
    if (q.linhas) corpo += texto(4, 'Texto', ext(M, 104, W - M * 2, H - 104 - 48), q.linhas.map((l) => par(l.t, 20, '17262E', { b: l.negrito, ppr: `<a:pPr${l.marca ? ' marL="342900" indent="-342900"' : ''}><a:spcAft><a:spcPts val="800"/></a:spcAft>${l.marca ? (l.marca === '•' ? '<a:buChar char="•"/>' : `<a:buAutoNum type="arabicPeriod" startAt="${parseInt(l.marca, 10)}"/>`) : '<a:buNone/>'}</a:pPr>` })).join(''));
    if (q.tabela) {
      const t = q.tabela, soma = t.larguras.reduce((s, v) => s + v, 0), larguras = t.larguras.map((l) => Math.round((l / soma) * (W - M * 2) * PT)), tam = t.colunas.length > 5 ? 10 : 14;
      const borda = (c: string) => ['lnL', 'lnR', 'lnT'].map((b) => `<a:${b} w="0"><a:noFill/></a:${b}>`).join('') + `<a:lnB w="9525">${solido(c)}</a:lnB>`;
      const linha = (c: string[], cab: boolean) => `<a:tr h="${Math.round(tam * 2 * PT)}">${c.map((v) => `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/>${par(v, tam, '17262E', { b: cab })}</a:txBody><a:tcPr marL="63500" marR="63500" marT="44450" marB="44450">${borda(cab ? '4B5D67' : 'C3CFD4')}${cab ? solido('E3EAEC') : '<a:noFill/>'}</a:tcPr></a:tc>`).join('')}</a:tr>`;
      corpo += `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="5" name="Tabela"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr><p:xfrm>${ext(M, 104, W - M * 2, (t.linhas.length + 1) * tam * 2)}</p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1"/><a:tblGrid>${larguras.map((l) => `<a:gridCol w="${l}"/>`).join('')}</a:tblGrid>${linha(t.colunas, true)}${t.linhas.map((l) => linha(l, false)).join('')}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
    }
    if (q.imagem) {
      const im = imagens[q.imagem.id]!, m = caber(im, W - M * 2, H - 104 - 44), nome = `imagem-${q.imagem.id}.${im.tipo}`;
      partes[`ppt/media/${nome}`] = im.dados; rels.push(['rId2', 'image', `../media/${nome}`]);
      corpo += `<p:pic><p:nvPicPr><p:cNvPr id="6" name="Imagem" descr="${x(q.imagem.legenda)}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm>${ext((W - m.w) / 2, 98, m.w, m.h)}</a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
    }
    slides.push(slide(corpo, 'FBFCFC'));
    partes[`ppt/slides/_rels/slide${i}.xml.rels`] = relacoes(rels);
  });
  partes['ppt/slides/_rels/slide1.xml.rels'] = relacoes([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml']]);
  slides.forEach((s, i) => { partes[`ppt/slides/slide${i + 1}.xml`] = s; tipos[`ppt/slides/slide${i + 1}.xml`] = 'presentationml.slide'; });

  const cores = Object.entries({ dk1: '17262E', lt1: 'FFFFFF', dk2: '14294B', lt2: 'E3EAEC', accent1: '14294B', accent2: 'F2B705', accent3: '4B5D67', accent4: '2E8B57', accent5: 'C62F26', accent6: '23597D', hlink: '14294B', folHlink: '4B5D67' }).map(([k, v]) => `<a:${k}><a:srgbClr val="${v}"/></a:${k}>`).join('');
  const f = '<a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/>', liso = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>', tres = (s: string) => s.repeat(3);
  const lugar = `<p:sp><p:nvSpPr><p:cNvPr id="2" name="Título"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm>${ext(M, 30, W - M * 2, 56)}</a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="pt-BR"/><a:t>Título</a:t></a:r></a:p></p:txBody></p:sp>`;
  Object.assign(partes, {
    '_rels/.rels': relacoes([['rId1', 'officeDocument', 'ppt/presentation.xml'], NUCLEO]), 'docProps/core.xml': propriedades(`${d.titulo}: ${d.projeto}`),
    'ppt/presentation.xml': `${XML}<p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rIdM"/></p:sldMasterIdLst><p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rIdS${i + 1}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${W * PT}" cy="${H * PT}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`,
    'ppt/_rels/presentation.xml.rels': relacoes([['rIdM', 'slideMaster', 'slideMasters/slideMaster1.xml'], ['rIdT', 'theme', 'theme/theme1.xml'], ...Array.from({ length: n }, (_, i): [string, string, string] => [`rIdS${i + 1}`, 'slide', `slides/slide${i + 1}.xml`])]),
    'ppt/slideMasters/slideMaster1.xml': `${XML}<p:sldMaster ${NS}><p:cSld><p:bg><p:bgPr>${solido('FBFCFC')}<a:effectLst/></p:bgPr></p:bg><p:spTree>${GRUPO}${lugar}</p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle><a:lvl1pPr algn="l"><a:defRPr sz="2800" b="1">${solido('14294B')}</a:defRPr></a:lvl1pPr></p:titleStyle><p:bodyStyle><a:lvl1pPr><a:defRPr sz="2000"/></a:lvl1pPr></p:bodyStyle><p:otherStyle><a:lvl1pPr><a:defRPr sz="1800"/></a:lvl1pPr></p:otherStyle></p:txStyles></p:sldMaster>`,
    'ppt/slideMasters/_rels/slideMaster1.xml.rels': relacoes([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'], ['rId2', 'theme', '../theme/theme1.xml']]),
    'ppt/slideLayouts/slideLayout1.xml': `${XML}<p:sldLayout ${NS} type="titleOnly" preserve="1"><p:cSld name="Só título"><p:spTree>${GRUPO}${lugar}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`,
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels': relacoes([['rId1', 'slideMaster', '../slideMasters/slideMaster1.xml']]),
    'ppt/theme/theme1.xml': `${XML}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Lab IoT"><a:themeElements><a:clrScheme name="Lab IoT">${cores}</a:clrScheme><a:fontScheme name="Lab IoT"><a:majorFont>${f}</a:majorFont><a:minorFont>${f}</a:minorFont></a:fontScheme><a:fmtScheme name="Lab IoT"><a:fillStyleLst>${tres(liso)}</a:fillStyleLst><a:lnStyleLst>${tres(`<a:ln w="9525">${liso}</a:ln>`)}</a:lnStyleLst><a:effectStyleLst>${tres('<a:effectStyle><a:effectLst/></a:effectStyle>')}</a:effectStyleLst><a:bgFillStyleLst>${tres(liso)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`,
  });
  return pacote(partes, { ...tipos, 'ppt/presentation.xml': 'presentationml.presentation.main', 'ppt/slideMasters/slideMaster1.xml': 'presentationml.slideMaster', 'ppt/slideLayouts/slideLayout1.xml': 'presentationml.slideLayout', 'ppt/theme/theme1.xml': 'theme' });
}
