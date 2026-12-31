import type { PinoComponente } from '../catalogo.ts';
import { PLACA } from '../ligacoes.ts';
import { nomeSketch, type ArquivoZip } from '../pacote.ts';
import type { ConteudoProjeto } from '../projeto.ts';
import { ehEscudo, envolver, type Ilha, type Pegada } from './pegadas.ts';
import { BORDA, FURO_M3, type Pcb, type PecaPcb } from './posicao.ts';
import { VIA_D, VIA_FURO, type Rotas } from './rotas.ts';

type Segmento = [number, number, number, number];

/** Traços da serigrafia, interrompidos onde passariam sobre uma ilha. */
export function serigrafia(p: Pegada, controladora = false): Segmento[] {
  const { x, y, w, h } = p.corpo, recuo = 1.2;
  // O Uno fica por baixo da placa: o contorno dele não ajuda a montar.
  const lados: Segmento[] = p.areas.length > 1 ? [] : controladora ? [[x, y + recuo, x, y + h - recuo], [x + w, y + recuo, x + w, y + h - recuo]] : [[x, y, x + w, y], [x + w, y, x + w, y + h], [x + w, y + h, x, y + h], [x, y + h, x, y]];
  return [...lados, ...p.marcas].flatMap(([x1, y1, x2, y2]) => {
    const total = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / total, uy = (y2 - y1) / total;
    let livres: [number, number][] = [[0, total]];
    for (const i of p.ilhas) {
      const m = (i.diametro / 2) * (i.quadrada ? 1.42 : 1) + 0.3, t = (i.x - x1) * ux + (i.y - y1) * uy, d = Math.abs((i.x - x1) * uy - (i.y - y1) * ux);
      if (d >= m) continue;
      const k = Math.sqrt(m * m - d * d);
      livres = livres.flatMap(([a, b]): [number, number][] => (t + k <= a || t - k >= b ? [[a, b]] : [[a, t - k], [t + k, b]])).filter(([a, b]) => b - a > 0.3);
    }
    return livres.map(([a, b]): Segmento => [x1 + ux * a, y1 + uy * a, x1 + ux * b, y1 + uy * b]);
  });
}
/** Onde escrever a referência da peça: logo acima dela. */
export function lugarDaRef(p: Pegada, controladora = false): [number, number] {
  const a = envolver(p.areas);
  return p.areas.length > 1 ? [0, p.areas[0]!.y + 9] : controladora ? [0, 0] : [p.corpo.x + p.corpo.w / 2, a.y - 0.15];
}

const ORIGEM = 50.8;
const n = (v: number) => String(Math.round(v * 1e4) / 1e4 || 0);
const s = (t: string) => `"${t.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\s+/g, ' ')}"`;
/** Identificador estável: o mesmo projeto gera sempre o mesmo arquivo. */
function uuid(semente: string): string {
  let r = '';
  for (let k = 0; k < 4; k++) { let h = 0x811c9dc5 ^ (k * 0x9e3779b1); for (const ch of `${k}${semente}`) { h = Math.imul(h ^ ch.codePointAt(0)!, 0x01000193); h ^= h >>> 15; } r += (h >>> 0).toString(16).padStart(8, '0'); }
  return `${r.slice(0, 8)}-${r.slice(8, 12)}-4${r.slice(13, 16)}-8${r.slice(17, 20)}-${r.slice(20, 32)}`;
}
const fonte = (t: number, mais = '') => `(effects (font (size ${t} ${t}) (thickness ${n(t * 0.15)}))${mais})`;
const letra = (t: number, mais = '') => `(effects (font (size ${t} ${t}))${mais})`;

interface PinoSim { numero: string; nome: string; tipo: string; x: number; y: number; giro: 0 | 90 | 180 | 270 }
interface Simbolo { nome: string; descricao: string; prefixo: string; desenho: string; pinos: PinoSim[]; meiaLargura: number; meiaAltura: number; nomesVisiveis: boolean }

const tipoErc = (t: PinoComponente['tipo'] | 'gpio' | 'controle') => (t === 'alimentacao' || t === 'gnd' ? 'power_in' : t === 'gpio' ? 'bidirectional' : 'passive');
const numeroDaIlha = (p: Pegada, i: Ilha) => String([...new Set(p.ilhas.map((k) => k.pino))].indexOf(i.pino) + 1);
const linhaSim = (pts: [number, number][], cheio = false) => `(polyline (pts ${pts.map(([x, y]) => `(xy ${n(x)} ${n(y)})`).join(' ')}) (stroke (width 0.254) (type default)) (fill (type ${cheio ? 'outline' : 'none'})))`;

function simboloDa(p: PecaPcb, pcb: Pcb): Simbolo {
  const ids = [...new Set(p.pegada.ilhas.map((i) => i.pino))], forma = p.conexao === 'placa' ? p.componente?.forma : undefined;
  const base = { nome: p.pegada.nome, descricao: p.pegada.descricao, prefixo: p.ref.replace(/\d+$/, '') };
  if (forma && ids.length === 2 && ['resistor', 'led', 'diodo', 'capacitor-ceramico', 'capacitor-eletrolitico', 'ldr'].includes(forma)) {
    const pinos = ids.map((nome, i): PinoSim => ({ numero: String(i + 1), nome, tipo: 'passive', x: i ? 5.08 : -5.08, y: 0, giro: i ? 180 : 0 }));
    const fios = (a: number) => linhaSim([[-2.54, 0], [-a, 0]]) + linhaSim([[a, 0], [2.54, 0]]);
    const seta = (x: number, y: number, dx: number, dy: number) => linhaSim([[x, y], [x + dx, y + dy]]) + linhaSim([[x + dx - 0.6, y + dy], [x + dx, y + dy], [x + dx, y + dy - Math.sign(dy) * 0.6]]);
    const retangulo = `(rectangle (start -2.54 1.016) (end 2.54 -1.016) (stroke (width 0.254) (type default)) (fill (type none)))`;
    const diodo = linhaSim([[-1.27, 1.27], [-1.27, -1.27], [1.27, 0], [-1.27, 1.27]], true) + linhaSim([[1.27, 1.27], [1.27, -1.27]]) + fios(1.27);
    const desenho = forma === 'resistor' ? retangulo : forma === 'ldr' ? retangulo + linhaSim([[-1.5, 3.2], [0, 1.5]]) + linhaSim([[0, 3.2], [1.5, 1.5]]) : forma === 'diodo' ? diodo : forma === 'led' ? diodo + seta(0, 1.7, 1.4, 1.4) + seta(1.2, 1.5, 1.4, 1.4)
      : linhaSim([[-0.635, 1.9], [-0.635, -1.9]]) + linhaSim([[0.635, 1.9], [0.635, -1.9]]) + fios(0.635) + (forma === 'capacitor-eletrolitico' ? linhaSim([[-2, 1.6], [-1.1, 1.6]]) + linhaSim([[-1.55, 2.05], [-1.55, 1.15]]) : '');
    return { ...base, desenho, pinos, meiaLargura: 5.08, meiaAltura: 2.54, nomesVisiveis: false };
  }
  // As demais peças são caixas, com os pinos nos dois lados.
  const lados = p.id === PLACA ? (['esq', 'dir'] as const).map((l) => pcb.placa.pinos.filter((q) => q.lado === l).map((q) => q.id)) : ids.length <= 4 ? [ids, []] : [ids.slice(0, Math.ceil(ids.length / 2)), ids.slice(Math.ceil(ids.length / 2))];
  const nome = (id: string) => (p.id === PLACA ? pcb.placa.pinos.find((q) => q.id === id)!.rotulo : id), tipo = (id: string) => tipoErc(p.id === PLACA ? (pcb.placa.pinos.find((q) => q.id === id)!.tipo as 'gpio') : p.componente!.pinos.find((q) => q.id === id)!.tipo);
  const maior = lados.map((l) => Math.max(0, ...l.map((id) => nome(id).length))), linhas = Math.max(...lados.map((l) => l.length));
  const mx = Math.max(5.08, Math.ceil(((maior[0]! + maior[1]!) * 1.2 + 3) / 2 / 2.54) * 2.54), alto = Math.ceil((linhas - 1) / 2) * 2.54, my = Math.max(alto, (linhas - 1) * 2.54 - alto) + 2.54;
  const pinos = lados.flatMap((l, d) => l.map((id, i): PinoSim => ({ numero: String(ids.indexOf(id) + 1), nome: nome(id), tipo: tipo(id), x: d ? mx + 2.54 : -mx - 2.54, y: alto - i * 2.54, giro: d ? 180 : 0 })));
  return { ...base, pinos, meiaLargura: mx + 2.54, meiaAltura: my, nomesVisiveis: true, desenho: `(rectangle (start ${n(-mx)} ${n(my)}) (end ${n(mx)} ${n(-my)}) (stroke (width 0.254) (type default)) (fill (type background)))` };
}
const FLAG = 'PWR_FLAG';
function textoSimbolo(k: Simbolo, prefixo = ''): string {
  return `(symbol ${s(prefixo + k.nome)} ${k.nomesVisiveis ? '' : '(pin_numbers hide) '}(pin_names (offset 0.762)${k.nomesVisiveis ? '' : ' hide'}) (exclude_from_sim no) (in_bom yes) (on_board yes)
    (property "Reference" ${s(k.prefixo)} (at 0 ${n(k.meiaAltura + 1.27)} 0) ${letra(1.27)})
    (property "Value" ${s(k.nome)} (at 0 ${n(-k.meiaAltura - 1.27)} 0) ${letra(1.27)})
    (property "Footprint" ${s(`openlab:${k.nome}`)} (at 0 0 0) ${letra(1.27, ' (hide yes)')})
    (property "Datasheet" "" (at 0 0 0) ${letra(1.27, ' (hide yes)')})
    (property "Description" ${s(k.descricao)} (at 0 0 0) ${letra(1.27, ' (hide yes)')})
    (symbol ${s(`${k.nome}_0_1`)} ${k.desenho})
    (symbol ${s(`${k.nome}_1_1`)}
      ${k.pinos.map((q) => `(pin ${q.tipo} line (at ${n(q.x)} ${n(q.y)} ${q.giro}) (length 2.54) (name ${s(q.nome)} ${letra(1.27)}) (number ${s(q.numero)} ${letra(1.27)}))`).join('\n      ')}))`;
}
const textoFlag = (prefixo = '') => `(symbol "${prefixo}${FLAG}" (power) (pin_numbers hide) (pin_names (offset 0) hide) (exclude_from_sim no) (in_bom yes) (on_board yes)
    (property "Reference" "#FLG" (at 0 1.905 0) ${letra(1.27, ' (hide yes)')}) (property "Value" "${FLAG}" (at 0 3.81 0) ${letra(1.27)})
    (property "Footprint" "" (at 0 0 0) ${letra(1.27, ' (hide yes)')}) (property "Datasheet" "" (at 0 0 0) ${letra(1.27, ' (hide yes)')}) (property "Description" "Rede alimentada por uma fonte do projeto" (at 0 0 0) ${letra(1.27, ' (hide yes)')})
    (symbol "${FLAG}_0_0" (pin power_out line (at 0 0 90) (length 0) (name "" ${letra(1.27)}) (number "1" ${letra(1.27)})))
    (symbol "${FLAG}_0_1" ${linhaSim([[0, 0], [0, 1.27], [-1.016, 1.905], [0, 2.54], [1.016, 1.905], [0, 1.27]])}))`;

/** Redes com energia garantida: têm uma fonte, ou recebem dela por relé, transistor ou sensor de corrente. */
function redesAlimentadas(pcb: Pcb): number[] {
  return pcb.redes.flatMap((r, i) => {
    const pinos = r.ilhas.map((q) => ({ p: pcb.pecas[q.peca]!, pino: pcb.pecas[q.peca]!.pegada.ilhas[q.ilha]!.pino }));
    const usa = pinos.some(({ p, pino }) => ['alimentacao', 'gnd'].includes(p.id === PLACA ? pcb.placa.pinos.find((q) => q.id === pino)!.tipo : p.componente!.pinos.find((q) => q.id === pino)!.tipo));
    const tem = pinos.some(({ p, pino }) => {
      if (p.id === PLACA) { const q = pcb.placa.pinos.find((k) => k.id === pino)!; return q.tipo === 'gnd' || (q.tipo === 'alimentacao' && /^\d+(,\d+)? V/.test(q.tensao ?? '')); }
      const q = p.componente!.pinos.find((k) => k.id === pino)!, daFonte = p.componente!.pinos.some((k) => k.fornece);
      return q.fornece !== undefined || (q.tipo === 'gnd' && daFonte) || q.tipo === 'potencia' || (q.tipo === 'passivo' && ['to92', 'to220', 'diodo'].includes(p.componente!.forma));
    });
    return usa && tem ? [i] : [];
  });
}

function esquematico(c: ConteudoProjeto, pcb: Pcb, nome: string, simbolos: Map<string, Simbolo>): string {
  const raiz = uuid(`${nome}/esquema`), G = 2.54, corpo: string[] = [];
  const rede = new Map(pcb.redes.flatMap((r) => r.ilhas.map((q) => [`${q.peca}:${q.ilha}`, r.nome] as const)));
  const rotulo = Math.ceil((Math.max(4, ...pcb.redes.map((r) => r.nome.length)) * 1.1 + 4) / G) * G;
  const folhas = [['A4', 297, 210], ['A3', 420, 297], ['A2', 594, 420], ['A1', 841, 594]] as const;
  // As peças ficam em colunas; a controladora, na primeira.
  const caixas = pcb.pecas.map((p) => { const k = simbolos.get(p.pegada.nome)!; return { k, w: Math.ceil((2 * (k.meiaLargura + rotulo) + G) / G) * G, h: Math.ceil((2 * k.meiaAltura + 4 * G) / G) * G }; });
  const flags = redesAlimentadas(pcb);
  let folha: (typeof folhas)[number] = folhas[3], lugares: [number, number][] = [];
  for (const f of folhas) {
    let x = 5 * G, y = 6 * G, larg = 0, cabe = true;
    lugares = caixas.map((k) => { if (y + k.h > f[2] - 45 && y > 6 * G) { x += larg; y = 6 * G; larg = 0; } if (x + k.w > f[1] - 10 || y + k.h > f[2] - 30) cabe = false; const r: [number, number] = [Math.round((x + k.w / 2) / G) * G, Math.round((y + k.h / 2) / G) * G]; y += k.h; larg = Math.max(larg, k.w); return r; });
    folha = f;
    if (cabe && (flags.length + 1) * (rotulo + 4 * G) < f[1]) break;
  }
  const etiqueta = (texto: string, x: number, y: number, dir: boolean, semente: string) => `(global_label ${s(texto)} (shape passive) (at ${n(x)} ${n(y)} ${dir ? 0 : 180}) (fields_autoplaced yes) ${letra(1.27, ` (justify ${dir ? 'left' : 'right'})`)} (uuid "${uuid(semente)}"))`;
  const usar = (lib: string, id: string, ref: string, valor: string, pegada: string, descricao: string, x: number, y: number, my: number, numeros: string[], flag = false) => `(symbol (lib_id ${s(`openlab:${lib}`)}) (at ${n(x)} ${n(y)} 0) (unit 1) (exclude_from_sim no) (in_bom yes) (on_board yes) (dnp no) (uuid "${uuid(`sim/${id}`)}")
    (property "Reference" ${s(ref)} (at ${n(x)} ${n(y - my - 1.27)} 0) ${letra(1.27, flag ? ' (hide yes)' : '')}) (property "Value" ${s(valor)} (at ${n(x)} ${n(flag ? y - 3.81 : y + my + 1.27)} 0) ${letra(1.27)})
    (property "Footprint" ${s(pegada)} (at ${n(x)} ${n(y)} 0) ${letra(1.27, ' (hide yes)')}) (property "Datasheet" "" (at ${n(x)} ${n(y)} 0) ${letra(1.27, ' (hide yes)')}) (property "Description" ${s(descricao)} (at ${n(x)} ${n(y)} 0) ${letra(1.27, ' (hide yes)')})
    ${numeros.map((q) => `(pin ${s(q)} (uuid "${uuid(`pino/${id}/${q}`)}"))`).join(' ')}
    (instances (project ${s(nome)} (path "/${raiz}" (reference ${s(ref)}) (unit 1)))))`;
  pcb.pecas.forEach((p, i) => {
    const { k } = caixas[i]!, [x, y] = lugares[i]!;
    corpo.push(usar(k.nome, p.id, p.ref, p.valor, `openlab:${k.nome}`, k.descricao, x, y, k.meiaAltura, k.pinos.map((q) => q.numero)));
    for (const q of k.pinos) {
      const ilha = p.pegada.ilhas.findIndex((a) => numeroDaIlha(p.pegada, a) === q.numero), r = rede.get(`${i}:${ilha}`), px = x + q.x, py = y - q.y;
      corpo.push(r ? etiqueta(r, px, py, q.giro === 180, `rot/${p.id}/${q.numero}`) : `(no_connect (at ${n(px)} ${n(py)}) (uuid "${uuid(`nc/${p.id}/${q.numero}`)}"))`);
    }
  });
  flags.forEach((r, i) => { const x = 10 * G + i * (rotulo + 4 * G), y = Math.floor((folha[2] - 20) / G) * G; corpo.push(usar(FLAG, `flag/${i}`, `#FLG${String(i + 1).padStart(2, '0')}`, FLAG, '', 'Rede alimentada por uma fonte do projeto', x, y, 0, ['1'], true), etiqueta(pcb.redes[r]!.nome, x, y, true, `flag/rot/${i}`)); });
  return `(kicad_sch (version 20231120) (generator "openlab") (generator_version "8.0") (uuid "${raiz}") (paper "${folha[0]}")
  (title_block (title ${s(c.nome)}) (comment 1 "Gerado pelo lab_IoT"))
  (lib_symbols ${[...[...simbolos.values()].map((k) => textoSimbolo(k, 'openlab:')), textoFlag('openlab:')].join('\n  ')})
  ${corpo.join('\n  ')}
  (sheet_instances (path "/" (page "1"))))\n`;
}

function textoPegada(p: PecaPcb, controladora: boolean, naPlaca: { ref: string; valor: string; rede: (i: number) => string; caminho: string; folha: string } | null): string {
  const f = p.pegada, id = naPlaca ? p.id : `lib/${f.nome}`, g = naPlaca ? p.giro : 0, u = (t: string) => `(uuid "${uuid(`${id}/${t}`)}")`, [rx, ry] = lugarDaRef(f, controladora), at = (x: number, y: number) => `(at ${n(x)} ${n(y)}${g ? ` ${g}` : ''})`;
  // Texto sempre legível: nunca de cabeça para baixo.
  const legivel = (x: number, y: number, giro: number) => { const t = (g + giro) % 360; return `(at ${n(x)} ${n(y)} ${t === 180 ? 0 : t === 270 ? 90 : t})`; };
  const traco = (t: Segmento, camada: string, largura: number, k: string) => `(fp_line (start ${n(t[0])} ${n(t[1])}) (end ${n(t[2])} ${n(t[3])}) (stroke (width ${largura}) (type solid)) (layer "${camada}") ${u(k)})`;
  const caixa = (r: { x: number; y: number; w: number; h: number }, camada: string, largura: number, k: string) => `(fp_rect (start ${n(r.x)} ${n(r.y)}) (end ${n(r.x + r.w)} ${n(r.y + r.h)}) (stroke (width ${largura}) (type solid)) (fill none) (layer "${camada}") ${u(k)})`;
  return `(footprint ${s(naPlaca ? `openlab:${f.nome}` : f.nome)} ${naPlaca ? '' : '(version 20240108) (generator "openlab") (generator_version "8.0") '}(layer "F.Cu") ${naPlaca ? `${u('fp')} ${at(p.x + ORIGEM, p.y + ORIGEM)}` : ''}
    (descr ${s(f.descricao)})
    (property "Reference" ${s(naPlaca?.ref ?? 'REF**')} ${legivel(rx, ry, 0)} (layer "F.SilkS") ${u('ref')} ${fonte(1)})
    (property "Value" ${s(naPlaca?.valor ?? f.nome)} ${legivel(rx, ry + 1.6, 0)} (layer "F.Fab") ${u('val')} ${fonte(0.8)})
    (property "Footprint" ${s(naPlaca ? `openlab:${f.nome}` : '')} (at 0 0 ${g}) (unlocked yes) (layer "F.Fab") (hide yes) ${u('pf')} ${fonte(1.27)})
    (property "Datasheet" "" (at 0 0 ${g}) (unlocked yes) (layer "F.Fab") (hide yes) ${u('ds')} ${fonte(1.27)})
    (property "Description" ${s(f.descricao)} (at 0 0 ${g}) (unlocked yes) (layer "F.Fab") (hide yes) ${u('de')} ${fonte(1.27)})
    ${naPlaca ? `(path "/${naPlaca.caminho}") (sheetname "Raiz") (sheetfile ${s(naPlaca.folha)})` : ''}
    (attr through_hole)
    ${serigrafia(f, controladora).map((t, i) => traco(t, 'F.SilkS', 0.12, `s${i}`)).join('\n    ')}
    ${caixa(f.corpo, 'F.Fab', 0.1, 'fab')}
    ${f.areas.map((a, i) => caixa(a, 'F.CrtYd', 0.05, `a${i}`)).join('\n    ')}
    ${f.legendas.map((l, i) => `(fp_text user ${s(l.texto)} ${legivel(l.x, l.y, 90)} (layer "F.SilkS") ${u(`l${i}`)} ${fonte(0.8)})`).join('\n    ')}
    ${f.ilhas.map((k, i) => `(pad ${s(numeroDaIlha(f, k))} thru_hole ${k.quadrada ? 'rect' : 'circle'} ${at(k.x, k.y)} (size ${n(k.diametro)} ${n(k.diametro)}) (drill ${n(k.furo)}) (layers "*.Cu" "*.Mask") (remove_unused_layers no)${naPlaca?.rede(i) ?? ''} ${u(`p${i}`)})`).join('\n    ')})`;
}

function placaDeCircuito(c: ConteudoProjeto, pcb: Pcb, rotas: Rotas, nome: string, simbolos: Map<string, Simbolo>): string {
  const o = ORIGEM, dona = new Map(pcb.redes.flatMap((r, i) => r.ilhas.map((q) => [`${q.peca}:${q.ilha}`, i] as const)));
  // O KiCad dá um nome a cada pino sem ligação e confere se ele é o mesmo na placa.
  const semRede = (p: PecaPcb, q: PinoSim) => `unconnected-(${p.ref}-${q.nome.replace(/\//g, '{slash}')}-Pad${q.numero})`;
  const livres = [...new Set(pcb.pecas.flatMap((p, i) => p.pegada.ilhas.flatMap((k, j) => (dona.has(`${i}:${j}`) ? [] : [semRede(p, simbolos.get(p.pegada.nome)!.pinos.find((z) => z.numero === numeroDaIlha(p.pegada, k))!)]))))];
  return `(kicad_pcb (version 20240108) (generator "openlab") (generator_version "8.0") (general (thickness 1.6) (legacy_teardrops no)) (paper "A3")
  (title_block (title ${s(c.nome)}) (comment 1 "Gerado pelo lab_IoT"))
  (layers (0 "F.Cu" signal) (31 "B.Cu" signal) (34 "B.Paste" user) (35 "F.Paste" user) (36 "B.SilkS" user "B.Silkscreen") (37 "F.SilkS" user "F.Silkscreen") (38 "B.Mask" user) (39 "F.Mask" user) (40 "Dwgs.User" user "User.Drawings") (41 "Cmts.User" user "User.Comments") (44 "Edge.Cuts" user) (45 "Margin" user) (46 "B.CrtYd" user "B.Courtyard") (47 "F.CrtYd" user "F.Courtyard") (48 "B.Fab" user) (49 "F.Fab" user))
  (setup (pad_to_mask_clearance 0.05) (allow_soldermask_bridges_in_footprints no) (aux_axis_origin ${n(o)} ${n(o + pcb.altura)}) (grid_origin ${n(o)} ${n(o)}))
  (net 0 "")
  ${[...pcb.redes.map((r) => r.nome), ...livres].map((r, i) => `(net ${i + 1} ${s(r)})`).join('\n  ')}
  ${pcb.pecas.map((p, i) => textoPegada(p, p.id === PLACA, { ref: p.ref, valor: p.valor, caminho: uuid(`sim/${p.id}`), folha: `${nome}.kicad_sch`, rede: (k) => { const r = dona.get(`${i}:${k}`); if (r === undefined) { const q = simbolos.get(p.pegada.nome)!.pinos.find((z) => z.numero === numeroDaIlha(p.pegada, p.pegada.ilhas[k]!))!; return ` (net ${livres.indexOf(semRede(p, q)) + 1 + pcb.redes.length} ${s(semRede(p, q))})`; } return ` (net ${r + 1} ${s(pcb.redes[r]!.nome)})`; } })).join('\n  ')}
  ${pcb.furos.map((f, i) => textoFuro({ x: f.x + o, y: f.y + o, i })).join('\n  ')}
  (gr_rect (start ${n(o)} ${n(o)}) (end ${n(o + pcb.largura)} ${n(o + pcb.altura)}) (stroke (width 0.1) (type default)) (fill none) (layer "Edge.Cuts") (uuid "${uuid('contorno')}"))
  ${rotas.trilhas.flatMap((t, k) => t.pontos.slice(1).map((b, i) => `(segment (start ${n(t.pontos[i]![0] + o)} ${n(t.pontos[i]![1] + o)}) (end ${n(b[0] + o)} ${n(b[1] + o)}) (width ${n(t.largura)}) (layer "${t.camada}.Cu") (net ${t.rede + 1}) (uuid "${uuid(`t${k}/${i}`)}"))`)).join('\n  ')}
  ${rotas.vias.map((v, i) => `(via (at ${n(v.x + o)} ${n(v.y + o)}) (size ${VIA_D}) (drill ${VIA_FURO}) (layers "F.Cu" "B.Cu") (net ${v.rede + 1}) (uuid "${uuid(`v${i}`)}"))`).join('\n  ')})\n`;
}
const NOME_FURO = 'Furo_M3';
function textoFuro(l: { x: number; y: number; i: number } | null): string {
  const u = (t: string) => `(uuid "${uuid(`furo${l?.i ?? 'lib'}/${t}`)}")`;
  return `(footprint "${l ? 'openlab:' : ''}${NOME_FURO}" ${l ? '' : '(version 20240108) (generator "openlab") (generator_version "8.0") '}(layer "F.Cu") ${l ? `${u('fp')} (at ${n(l.x)} ${n(l.y)})` : ''} (descr "Furo de fixação M3, sem metal")
    (property "Reference" "${l ? `H${l.i + 1}` : 'REF**'}" (at 0 -2.6 0) (layer "F.Fab") ${u('ref')} ${fonte(0.8)}) (property "Value" "${NOME_FURO}" (at 0 2.6 0) (layer "F.Fab") ${u('val')} ${fonte(0.8)})
    (attr board_only exclude_from_pos_files exclude_from_bom)
    (fp_circle (center 0 0) (end 3 0) (stroke (width 0.05) (type solid)) (fill none) (layer "F.CrtYd") ${u('c')})
    (pad "" np_thru_hole circle (at 0 0) (size ${FURO_M3} ${FURO_M3}) (drill ${FURO_M3}) (layers "*.Cu" "*.Mask") ${u('p')}))`;
}

function configuracao(pcb: Pcb, nome: string): string {
  const classe = (nomeClasse: string, largura: number, prioridade: number) => ({ name: nomeClasse, clearance: pcb.folga, track_width: largura, via_diameter: VIA_D, via_drill: VIA_FURO, microvia_diameter: 0.3, microvia_drill: 0.1, diff_pair_gap: 0.25, diff_pair_via_gap: 0.25, diff_pair_width: 0.2, bus_width: 12, wire_width: 6, line_style: 0, pcb_color: 'rgba(0, 0, 0, 0.000)', schematic_color: 'rgba(0, 0, 0, 0.000)', priority: prioridade });
  return `${JSON.stringify({
    board: { design_settings: { defaults: {}, rules: { min_clearance: pcb.folga, min_copper_edge_clearance: BORDA, min_hole_clearance: 0.25, min_hole_to_hole: 0.25, min_through_hole_diameter: 0.3, min_track_width: Math.min(pcb.trilha, pcb.trilhaLarga), min_via_annular_width: 0.13, min_via_diameter: 0.5 }, track_widths: [0, pcb.trilha, pcb.trilhaLarga], via_dimensions: [{ diameter: 0, drill: 0 }] } },
    libraries: { pinned_footprint_libs: [], pinned_symbol_libs: [] },
    meta: { filename: `${nome}.kicad_pro`, version: 1 },
    net_settings: { classes: [classe('Default', pcb.trilha, 2147483647), classe('Alimentacao', pcb.trilhaLarga, 0)], meta: { version: 3 }, netclass_patterns: pcb.redes.filter((r) => r.larga).map((r) => ({ netclass: 'Alimentacao', pattern: r.nome })) },
    schematic: { legacy_lib_dir: '', legacy_lib_list: [] }, sheets: [], text_variables: {},
  }, null, 2)}\n`;
}

/** Projeto completo do KiCad 8 ou mais novo: esquema, placa e as bibliotecas usadas por eles. */
export function projetoKicad(c: ConteudoProjeto, pcb: Pcb, rotas: Rotas): { nome: string; arquivos: ArquivoZip[] } {
  const nome = nomeSketch(c.nome), simbolos = new Map<string, Simbolo>(), pegadas = new Map<string, PecaPcb>(), txt = new TextEncoder();
  for (const p of pcb.pecas) if (!simbolos.has(p.pegada.nome)) { simbolos.set(p.pegada.nome, simboloDa(p, pcb)); pegadas.set(p.pegada.nome, p); }
  const tabela = (tipo: string, arquivo: string) => `(${tipo} (version 7) (lib (name "openlab") (type "KiCad") (uri "\${KIPRJMOD}/${arquivo}") (options "") (descr "Peças deste projeto")))\n`;
  const textos: [string, string][] = [
    [`${nome}.kicad_pro`, configuracao(pcb, nome)],
    [`${nome}.kicad_sch`, esquematico(c, pcb, nome, simbolos)],
    [`${nome}.kicad_pcb`, placaDeCircuito(c, pcb, rotas, nome, simbolos)],
    ['openlab.kicad_sym', `(kicad_symbol_lib (version 20231120) (generator "openlab") (generator_version "8.0")\n  ${[...[...simbolos.values()].map((k) => textoSimbolo(k)), textoFlag()].join('\n  ')})\n`],
    ...[...pegadas.values()].map((p): [string, string] => [`openlab.pretty/${p.pegada.nome}.kicad_mod`, `${textoPegada(p, p.id === PLACA, null)}\n`]),
    ...(pcb.furos.length ? [[`openlab.pretty/${NOME_FURO}.kicad_mod`, `${textoFuro(null)}\n`] as [string, string]] : []),
    ['sym-lib-table', tabela('sym_lib_table', 'openlab.kicad_sym')], ['fp-lib-table', tabela('fp_lib_table', 'openlab.pretty')],
    ['LEIA-ME.txt', leiaMe(c, pcb, nome)],
  ];
  return { nome, arquivos: textos.map(([a, t]) => ({ nome: a, dados: txt.encode(t) })) };
}
function leiaMe(c: ConteudoProjeto, pcb: Pcb, nome: string): string {
  return [
    c.nome, '', `Abra ${nome}.kicad_pro no KiCad 8 ou mais novo. O esquema e a placa foram derivados das ligações do projeto no lab_IoT.`, '',
    `Placa de ${pcb.largura} x ${pcb.altura} mm, ${pcb.camadas === 1 ? 'cobre só na face de baixo' : 'cobre nas duas faces'}.`,
    `Trilhas de sinal com ${pcb.trilha} mm e de alimentação com ${pcb.trilhaLarga} mm.`.replace(/\./g, (m, i: number, t: string) => (/\d/.test(t[i + 1] ?? '') ? ',' : m)), '',
    ehEscudo(pcb.placa) ? `A placa encaixa sobre o ${pcb.placa.nome}, por barras de pinos.` : `${pcb.placa.nome}: encaixada em duas barras de soquete fêmea.`,
    'Antes de fabricar: meça a distância entre as fileiras de pinos da sua placa controladora e a ordem dos pinos dos módulos. Eles mudam conforme o fabricante.', '',
    'Peças na placa:', ...pcb.pecas.map((p) => `  ${p.ref}: ${p.valor}${p.conexao === 'fios' ? ` (por fios: ${p.pegada.ilhas.map((i) => i.pino).join(', ')})` : ''}`),
    ...(pcb.ausentes.length ? ['', 'Fora da placa:', ...pcb.ausentes.map((a) => `  ${a.ref}: ${a.motivo}`)] : []), '',
  ].join('\r\n');
}
