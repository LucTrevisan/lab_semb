import type { Componente, Placa } from '../catalogo.ts';
import { PLACA, type BaseCatalogo } from '../ligacoes.ts';
import { conexaoPadrao, crescer, ehEscudo, seTocam, SOQUETE_MM, type Ret } from '../pcb/pegadas.ts';
import { girar, montarPcb, noLugar, type Pcb } from '../pcb/posicao.ts';
import type { ConteudoProjeto, ItemProjeto } from '../projeto.ts';
import { montarProtoboard, PASSO_MM, type Montagem } from '../protoboard.ts';
import type { Face, Local } from './opcoes.ts';
import type { Solido } from './solidos.ts';

type Lado = 'esquerda' | 'direita' | 'tras' | 'frente';
/** Peça mostrada dentro do gabinete, em milímetros, com z para cima. */
export interface Corpo { id: string; ref: string; nome: string; forma: string; cor: string; x: number; y: number; z: number; w: number; d: number; h: number; naTampa: boolean }
/** Abertura vista de cima (tampa) ou de fora (paredes). */
export interface Recorte { face: Face; forma: 'retangulo' | 'circulo'; x: number; y: number; largura: number; altura: number; motivo: string }
export interface PecaTampa { id: string; ref: string; x: number; y: number; w: number; h: number }
export interface Gabinete {
  base: Solido; tampa: Solido;
  externo: { x: number; y: number; z: number };
  interno: { x: number; y: number; z: number };
  corpos: Corpo[]; recortes: Recorte[]; pecasTampa: PecaTampa[];
  avisos: { nivel: 'erro' | 'alerta'; texto: string }[];
  parafusos: number; /** Letras da tampa: centro, largura disponível e altura das maiúsculas. */ texto: { linhas: string[]; x: number; y: number; w: number; h: number } | null;
}
export type ResultadoGabinete = { ok: true; gabinete: Gabinete } | { ok: false; motivo: string };

/** Lado do poste de cada canto, onde entra o parafuso da tampa. */
export const POSTE = 7;
const FURO_POSTE = 2.6, PLACA_MM = 1.6, UNO_ABAIXO = 11, MOLDURA = 3;
export const MESAS = [{ nome: 'Bambu Lab A1 mini', x: 180, y: 180, z: 180 }, { nome: 'Bambu Lab A1, P1 e X1', x: 256, y: 256, z: 250 }, { nome: 'Mesa de 220 mm', x: 220, y: 220, z: 240 }];

export function localPadrao(k: Componente): Local {
  if (['oled', 'lcd', 'pir', 'ultrassom'].includes(k.forma) || k.id === 'mq2') return 'tampa';
  return ['motor', 'servo', 'sonda', 'fita-led', 'fonte'].includes(k.forma) || k.id === 'tcrt5000' ? 'fora' : 'dentro';
}
/** Itens ligados à placa por fios, que podem ficar em lugares diferentes. */
export function itensPorFios(c: ConteudoProjeto, cat: BaseCatalogo): { item: ItemProjeto; componente: Componente; local: Local }[] {
  const ligados = new Set(c.ligacoes.flatMap((l) => [l.de.item, l.para.item]));
  return c.itens.flatMap((item) => {
    const k = cat.componentes.find((x) => x.id === item.componenteId);
    if (!k?.pinos.length || !k.fisico || !ligados.has(item.id)) return [];
    const porFios = c.gabinete.conteudo === 'pcb' ? k.fisico.encaixe === 'fora' || (c.pcb.conexoes[item.id] ?? conexaoPadrao(k)) === 'fios' : k.fisico.encaixe === 'fora' || c.gabinete.locais[item.id] !== undefined;
    return porFios ? [{ item, componente: k, local: c.gabinete.locais[item.id] ?? localPadrao(k) }] : [];
  });
}
/** Medidas da peça deitada na tampa: face voltada para fora e profundidade. */
function naTampa(k: Componente): { w: number; h: number; fundo: number } {
  const [a, b, c] = k.fisico!.corpoMm;
  return ['oled', 'dht', 'ultrassom', 'modulo'].includes(k.forma) && k.fisico!.encaixe === 'fileira' ? { w: a, h: c, fundo: b + 8 } : { w: a, h: b, fundo: c };
}
interface Janela { forma: 'retangulo' | 'circulo'; dx: number; dy: number; largura: number; altura: number }
const circulo = (d: number, dx = 0, dy = 0): Janela => ({ forma: 'circulo', dx, dy, largura: d, altura: d });
const retangulo = (largura: number, altura: number, dx = 0, dy = 0): Janela => ({ forma: 'retangulo', dx, dy, largura, altura });
const grelha = (n: number, comprimento: number): Janela[] => Array.from({ length: n }, (_, i) => retangulo(comprimento, 1.8, 0, (i - (n - 1) / 2) * 3.6));
/** Aberturas que cada peça pede na tampa, em relação ao centro dela. */
function janelas(k: Componente): Janela[] {
  switch (k.forma) {
    case 'oled': return [retangulo(24, 13, 0, -1)];
    case 'lcd': return [retangulo(72, 25)];
    case 'pir': return [circulo(23.6)];
    case 'ultrassom': return [circulo(16.6, -13), circulo(16.6, 13)];
    case 'led': case 'led-rgb': return [circulo(5.4)];
    case 'ldr': return [circulo(6)];
    case 'botao': return [circulo(4.2)];
    case 'potenciometro': return [circulo(7.4)];
    case 'buzzer': return [circulo(2.4), ...[0, 1, 2, 3].map((i) => circulo(2.4, 3.6 * Math.cos((i * Math.PI) / 2), 3.6 * Math.sin((i * Math.PI) / 2)))];
    case 'dht': return grelha(4, 10);
    default: return k.id === 'mq2' ? [circulo(20.5)] : k.id === 'bmp280' ? grelha(3, 8) : [];
  }
}
const COM_ABERTURA = new Set(['led', 'led-rgb', 'ldr', 'botao', 'potenciometro', 'buzzer', 'dht']);

interface Bloco {
  w: number; h: number; /** Face de cima da placa ou da protoboard. */ topo: number; alturaPecas: number;
  corpos: Omit<Corpo, 'naTampa'>[];
  usb: { lado: Lado; centro: number; z: number; largura: number; altura: number; recuo: number }[];
  saidas: { ref: string; lado: Lado; centro: number; largura: number }[];
  /** Peças em cima da placa que precisam de abertura na tampa. */
  acima: { ref: string; k: Componente; x: number; y: number; giro: number; altura: number }[];
  suportes: { x: number; y: number }[]; /** Apoio do bloco. */ apoio: number;
}
const CORES = { placa: '#2b6a45', conector: '#23282c', borne: '#2f9e55' };

function blocoDaPcb(pcb: Pcb, fora: Set<string>): Bloco {
  const escudo = ehEscudo(pcb.placa), apoio = escudo ? 5 + PLACA_MM + UNO_ABAIXO : 5, topo = apoio + PLACA_MM, a = pcb.pecas[0]!;
  const b: Bloco = { w: pcb.largura, h: pcb.altura, topo, apoio, alturaPecas: 0, usb: [], saidas: [], acima: [], suportes: pcb.furos.map(({ x, y }) => ({ x, y })), corpos: [{ id: 'pcb', ref: '', nome: 'Placa de circuito', forma: 'placa', cor: CORES.placa, x: 0, y: 0, z: apoio, w: pcb.largura, d: pcb.altura, h: PLACA_MM }] };
  for (const p of pcb.pecas) {
    const r = noLugar(p.pegada.corpo, p), controladora = p.id === PLACA;
    if (!(controladora && escudo)) b.alturaPecas = Math.max(b.alturaPecas, p.pegada.altura);
    if (controladora) {
      if (!escudo) b.corpos.push(...[...new Set(p.pegada.ilhas.map((i) => i.x))].map((x, i): Bloco['corpos'][number] => { const ys = p.pegada.ilhas.filter((k) => k.x === x).map((k) => k.y), s = noLugar({ x: x - 1.27, y: Math.min(...ys) - 1.27, w: 2.54, h: Math.max(...ys) - Math.min(...ys) + 2.54 }, p); return { id: `soquete${i}`, ref: '', nome: 'Soquete', forma: 'conector', cor: CORES.conector, x: s.x, y: s.y, z: topo, w: s.w, d: s.h, h: SOQUETE_MM }; }));
      b.corpos.push({ id: PLACA, ref: p.ref, nome: pcb.placa.nome, forma: 'controladora', cor: pcb.placa.cor, x: r.x, y: r.y, z: escudo ? 5 : topo + SOQUETE_MM, w: r.w, d: r.h, h: PLACA_MM });
    } else b.corpos.push({ id: p.id, ref: p.ref, nome: p.componente!.nome, forma: p.conexao === 'fios' ? 'conector' : p.componente!.forma, cor: p.conexao === 'fios' ? (p.pegada.ilhas.some((i) => i.diametro > 2) ? CORES.borne : CORES.conector) : p.componente!.cor, x: r.x, y: r.y, z: topo, w: r.w, d: r.h, h: p.pegada.altura });
    if (!p.item) continue;
    if (p.conexao === 'fios') { if (fora.has(p.id)) { const lado: Lado = p.giro === 0 ? 'frente' : p.giro === 180 ? 'tras' : p.giro === 90 ? 'direita' : 'esquerda', deitado = p.giro % 180 === 0; b.saidas.push({ ref: p.ref, lado, centro: deitado ? r.x + r.w / 2 : r.y + r.h / 2, largura: deitado ? r.w : r.h }); } }
    else if (COM_ABERTURA.has(p.componente!.forma) || p.componente!.id === 'bmp280') b.acima.push({ ref: p.ref, k: p.componente!, x: r.x + r.w / 2, y: r.y + r.h / 2, giro: p.giro, altura: p.pegada.altura });
  }
  // Conector USB: o lado para onde ele aponta depende do giro da controladora.
  const s = pcb.placa.ladoUsb === 'topo' ? -1 : 1, [vx, vy] = girar(0, s, a.giro), lado: Lado = vx < 0 ? 'esquerda' : vx > 0 ? 'direita' : vy < 0 ? 'tras' : 'frente', deitado = lado === 'tras' || lado === 'frente';
  const corpo = noLugar(a.pegada.corpo, a), recuo = lado === 'esquerda' ? corpo.x : lado === 'direita' ? pcb.largura - corpo.x - corpo.w : lado === 'tras' ? corpo.y : pcb.altura - corpo.y - corpo.h;
  const usb = (x: number, z: number, largura: number, altura: number) => { const [dx, dy] = girar(x, 0, a.giro); b.usb.push({ lado, centro: deitado ? a.x + dx : a.y + dy, z, largura, altura, recuo }); };
  if (escudo) { usb(11.43, 5 + PLACA_MM + 5.5, 13.5, 12); usb(-19.05, 5 + PLACA_MM + 5.5, 11, 12); } else usb(0, topo + SOQUETE_MM + PLACA_MM + 1.6, 13, 8.5);
  return b;
}

function blocoDaProtoboard(m: Montagem, soltos: Set<string>): Bloco {
  const PB = { w: 165.1, d: 54.6, h: 8.5 }, vao = 67 * PASSO_MM, topo = PB.h + 0.4, dx = 1.4 * PASSO_MM, dy = (PB.d - 19 * PASSO_MM) / 2;
  const b: Bloco = { w: PB.w + (m.protoboards - 1) * vao, h: PB.d, topo, apoio: 0.4, alturaPecas: 22, usb: [], saidas: [], acima: [], suportes: [], corpos: Array.from({ length: m.protoboards }, (_, i) => ({ id: `protoboard${i}`, ref: '', nome: 'Protoboard', forma: 'protoboard', cor: '#eef1ef', x: i * vao, y: 0, z: 0.4, w: PB.w, d: PB.d, h: PB.h })) };
  for (const p of m.pecas) {
    if (p.tipo === 'fora' || soltos.has(p.id)) continue;
    const x = p.corpo.x * PASSO_MM + dx, y = p.corpo.y * PASSO_MM + dy, w = p.corpo.w * PASSO_MM, d = p.corpo.h * PASSO_MM;
    if (p.id === PLACA) {
      b.corpos.push({ id: PLACA, ref: 'Placa', nome: m.placa!.nome, forma: 'controladora', cor: m.placa!.cor, x, y, z: topo + 2.5, w, d, h: PLACA_MM });
      b.usb.push({ lado: m.usbNaDireita ? 'direita' : 'esquerda', centro: y + d / 2, z: topo + 2.5 + PLACA_MM + 1.6, largura: 13, altura: 8.5, recuo: m.usbNaDireita ? b.w - x - w : x });
    } else {
      const h = p.componente!.fisico!.corpoMm[2] + 2;
      b.alturaPecas = Math.max(b.alturaPecas, h);
      b.corpos.push({ id: p.id, ref: p.ref, nome: p.componente!.nome, forma: p.componente!.forma, cor: p.componente!.cor, x, y, z: topo, w, d, h });
      if (COM_ABERTURA.has(p.componente!.forma)) b.acima.push({ ref: p.ref, k: p.componente!, x: x + w / 2, y: y + d / 2, giro: 0, altura: h });
    }
  }
  return b;
}

/** Projeta a caixa em volta da placa de circuito ou da protoboard, com base, tampa e aberturas. */
export function montarGabinete(c: ConteudoProjeto, cat: BaseCatalogo): ResultadoGabinete {
  const op = c.gabinete, placa: Placa | undefined = cat.placas.find((p) => p.id === c.placaId), porFios = itensPorFios(c, cat), avisos: Gabinete['avisos'] = [];
  const idsFora = new Set(porFios.filter((p) => p.local === 'fora').map((p) => p.item.id));
  let bloco: Bloco, unoSolto = false;
  if (op.conteudo === 'pcb') {
    const r = montarPcb(c, cat);
    if (!r.ok) return r;
    bloco = blocoDaPcb(r.pcb, idsFora);
    if (!r.pcb.furos.length) avisos.push({ nivel: 'alerta', texto: 'A placa de circuito está sem furos de fixação: ela fica apenas apoiada nos cantos.' });
  } else {
    const r = montarProtoboard(c, cat);
    if (!r.ok) return r;
    if (!placa) return { ok: false, motivo: 'Escolha a placa controladora em Componentes.' };
    bloco = blocoDaProtoboard(r.montagem, new Set(porFios.map((p) => p.item.id)));
    unoSolto = r.montagem.pecas.some((p) => p.id === PLACA && p.tipo === 'fora');
  }
  const p = op.paredeMm, m = op.margemMm, usbLado = bloco.usb[0]?.lado ?? 'esquerda', usbDeitado = usbLado === 'esquerda' || usbLado === 'direita';
  // Os postes dos parafusos ficam nas margens sem USB: assim o conector alcança a parede.
  const mx = usbDeitado ? m : m + POSTE, my = usbDeitado ? m + POSTE : m;

  // Módulos soltos: em colunas, do lado oposto ao USB.
  const soltos = porFios.filter((q) => q.local === 'dentro').map((q) => { const [a, b, h] = q.componente.fisico!.corpoMm, alto = Math.max(a, b); return { id: q.item.id, ref: q.item.ref, nome: q.componente.nome, forma: q.componente.forma as string, cor: q.componente.cor, ...(alto <= bloco.h ? { w: Math.min(a, b), d: alto } : { w: alto, d: Math.min(a, b) }), h, uno: false }; });
  if (unoSolto) soltos.unshift({ id: PLACA, ref: 'Placa', nome: placa!.nome, forma: 'controladora', cor: placa!.cor, w: placa!.dimensoesMm.comprimento, d: placa!.dimensoesMm.largura, h: 15, uno: true });
  const ABA = 1.6 + 0.4, lugares: { x: number; y: number }[] = [];
  let colX = 0, y = 0, larg = 0, altoSoltos = 0;
  const alturaColuna = Math.max(bloco.h, ...soltos.map((s) => s.d + 2 * ABA));
  for (const s of soltos) {
    if (y > 0 && y + s.d + 2 * ABA > alturaColuna) { colX += larg + 2; y = 0; larg = 0; }
    lugares.push({ x: colX + ABA, y: y + ABA }); y += s.d + 2 * ABA; larg = Math.max(larg, s.w + 2 * ABA); altoSoltos = Math.max(altoSoltos, y);
  }
  // Sem placa do lado, a controladora solta fica na parede da esquerda, com o USB para fora.
  const antes = unoSolto || usbLado === 'direita', wSoltos = soltos.length ? colX + larg + 3 : 0;
  const origem = { x: mx + (antes ? wSoltos : 0), y: my }, origemSoltos = { x: antes ? mx : mx + bloco.w + 3, y: my };
  let IX = 2 * mx + bloco.w + wSoltos;
  const IY = 2 * my + Math.max(bloco.h, altoSoltos);

  const corpos: Corpo[] = bloco.corpos.map((k) => ({ ...k, x: k.x + origem.x, y: k.y + origem.y, naTampa: false }));
  soltos.forEach((s, i) => { const l = lugares[i]!; corpos.push({ ...s, x: origemSoltos.x + l.x, y: origemSoltos.y + l.y, z: 0.4, naTampa: false }); });

  // Tampa: primeiro as aberturas sobre peças da placa, depois as peças presas a ela.
  const recortes: Recorte[] = [], ocupado: Ret[] = [];
  const naJanela = (k: Componente, x: number, y: number, motivo: string, deitado = false) => janelas(k).map((j): Recorte => ({ face: 'tampa', forma: j.forma, x: x + (deitado ? j.dy : j.dx), y: y + (deitado ? j.dx : j.dy), largura: deitado ? j.altura : j.largura, altura: deitado ? j.largura : j.altura, motivo }));
  for (const a of bloco.acima) { const r = naJanela(a.k, a.x + origem.x, a.y + origem.y, a.ref, a.giro % 180 !== 0); recortes.push(...r); ocupado.push(...r.map((j) => crescer(retDe(j), 2.5))); }
  const deTampa = porFios.filter((q) => q.local === 'tampa').map((q) => ({ ...q, m: naTampa(q.componente) })), pecasTampa: PecaTampa[] = [];
  const borda = 4.5, cantos = () => [[0, 0], [IX - POSTE, 0], [0, IY - POSTE], [IX - POSTE, IY - POSTE]].map(([x, y]): Ret => ({ x: x! - 1, y: y! - 1, w: POSTE + 2, h: POSTE + 2 }));
  const cabe = (r: Ret) => r.x >= borda && r.y >= borda && r.x + r.w <= IX - borda && r.y + r.h <= IY - borda && ![...cantos(), ...ocupado].some((o) => seTocam(r, o));
  const usarTampa = (q: (typeof deTampa)[number], x: number, y: number) => { ocupado.push({ x: x - q.m.w / 2 - 2, y: y - q.m.h / 2 - 2, w: q.m.w + 4, h: q.m.h + 4 }); pecasTampa.push({ id: q.item.id, ref: q.item.ref, x, y, w: q.m.w, h: q.m.h }); recortes.push(...naJanela(q.componente, x, y, q.item.ref)); };
  for (const q of deTampa) { const s = op.naTampa[q.item.id]; if (s) { const r = { x: s.x - q.m.w / 2, y: s.y - q.m.h / 2, w: q.m.w, h: q.m.h }; if (!cabe(r)) avisos.push({ nivel: 'erro', texto: `${q.item.ref} não cabe nesta posição da tampa.` }); usarTampa(q, s.x, s.y); } }
  for (const q of deTampa.filter((q) => !op.naTampa[q.item.id]).sort((a, b) => b.m.w * b.m.h - a.m.w * a.m.h)) {
    let melhor = null as { x: number; y: number; d: number } | null;
    for (let tentativa = 0; tentativa < 40 && !melhor; tentativa++) {
      for (let x = borda + q.m.w / 2; x <= IX - borda - q.m.w / 2; x += 2) for (let y = borda + q.m.h / 2; y <= IY - borda - q.m.h / 2; y += 2) {
        const d = Math.hypot(x - IX / 2, (y - IY * 0.4) * 1.2);
        if ((!melhor || d < melhor.d) && cabe({ x: x - q.m.w / 2, y: y - q.m.h / 2, w: q.m.w, h: q.m.h })) melhor = { x, y, d };
      }
      if (!melhor) IX += 5;
    }
    if (melhor) usarTampa(q, melhor.x, melhor.y);
    else avisos.push({ nivel: 'erro', texto: `${q.item.ref} não coube na tampa. Aumente a margem interna ou mude o lugar da peça.` });
  }

  const alturaMinima = Math.ceil(Math.max(bloco.topo + bloco.alturaPecas, ...soltos.map((s) => s.h + 1)) + Math.max(0, ...deTampa.map((q) => q.m.fundo)) + 2);
  if (op.alturaMm !== null && op.alturaMm < alturaMinima) avisos.push({ nivel: 'alerta', texto: `A altura interna pedida, ${virgula(op.alturaMm)} mm, não comporta as peças. Foi usada a mínima, ${alturaMinima} mm.` });
  const IZ = Math.max(alturaMinima, op.alturaMm ?? 0), X = IX + 2 * p, Y = IY + 2 * p, Z = IZ + 2 * p, zTampa = p + IZ;
  for (const q of deTampa) { const l = pecasTampa.find((k) => k.id === q.item.id); if (l) corpos.push({ id: q.item.id, ref: q.item.ref, nome: q.componente.nome, forma: q.componente.forma, cor: q.componente.cor, x: l.x - l.w / 2, y: l.y - l.h / 2, z: IZ - q.m.fundo, w: l.w, d: l.h, h: q.m.fundo, naTampa: true }); }
  for (const a of bloco.acima) if (['botao', 'potenciometro'].includes(a.k.forma)) { const d = Math.round(IZ - bloco.topo - a.altura); if (d > 3) avisos.push({ nivel: 'alerta', texto: `${a.ref} fica ${d} mm abaixo da tampa. Para usar com a caixa fechada, ligue-o por fios e prenda na tampa.` }); }

  // Paredes. As medidas ficam no sistema da face vista de fora, a partir do canto inferior esquerdo.
  const naParede = (lado: Lado, centro: number, z: number, largura: number, altura: number, motivo: string) => {
    const comp = lado === 'tras' || lado === 'frente' ? X : Y, plano = centro + p;
    // Vistas de fora, a parede de trás e a da direita ficam espelhadas em relação à planta.
    const u = lado === 'frente' ? plano : lado === 'tras' ? X - plano : lado === 'esquerda' ? plano : Y - plano;
    const livre = p + (lado === 'esquerda' || lado === 'direita' ? 0.5 : POSTE + 0.5), ini = Math.max(livre, u - largura / 2), fim = Math.min(comp - livre, u + largura / 2);
    if (fim - ini < 4) { avisos.push({ nivel: 'erro', texto: `A abertura para ${motivo} ficou atrás de um poste da caixa. Mude a posição do conector.` }); return; }
    recortes.push({ face: lado, forma: 'retangulo', x: (ini + fim) / 2, y: z + p, largura: fim - ini, altura, motivo });
  };
  const noPlano = (lado: Lado, centro: number, o: { x: number; y: number }) => centro + (lado === 'tras' || lado === 'frente' ? o.x : o.y);
  for (const u of bloco.usb) {
    naParede(u.lado, noPlano(u.lado, u.centro, origem), u.z, u.largura, u.altura, 'USB');
    if (u.recuo + (antes && u.lado === 'esquerda' ? wSoltos : 0) > 6) avisos.push({ nivel: 'alerta', texto: 'O conector USB está longe da parede. Leve a controladora até a borda da placa para o cabo alcançar.' });
  }
  if (unoSolto) { const s = soltos.findIndex((k) => k.uno), l = lugares[s]!, y0 = origemSoltos.y + l.y; naParede('esquerda', y0 + 15, 8, 13.5, 12, 'USB'); naParede('esquerda', y0 + 45.5, 8, 11, 12, 'energia'); }
  for (const s of bloco.saidas) naParede(s.lado, noPlano(s.lado, s.centro, origem), bloco.topo + 5, s.largura, 8, `fios de ${s.ref}`);
  if (op.conteudo === 'protoboard' && idsFora.size) naParede('frente', IX / 2, bloco.topo + 6, 16, 8, 'fios');
  for (const a of op.aberturas) {
    const [w, h] = a.face === 'tampa' ? [X, Y] : a.face === 'frente' || a.face === 'tras' ? [X, Z - p] : [Y, Z - p], alt = a.forma === 'circulo' ? a.largura : a.altura;
    if (a.x - a.largura / 2 < p || a.x + a.largura / 2 > w - p || a.y - alt / 2 < p || a.y + alt / 2 > h - (a.face === 'tampa' ? p : 0)) avisos.push({ nivel: 'erro', texto: `Uma abertura sua passa da borda da face ${a.face === 'tras' ? 'de trás' : a.face}.` });
    recortes.push({ face: a.face, forma: a.forma, x: a.face === 'tampa' ? a.x - p : a.x, y: a.face === 'tampa' ? Y - a.y - p : a.y, largura: a.largura, altura: alt, motivo: 'sua abertura' });
    if (a.face === 'tampa') ocupado.push(retDe(recortes.at(-1)!));
  }
  if (op.ventilacao) {
    const lado: Lado = usbLado === 'esquerda' ? 'direita' : usbLado === 'direita' ? 'esquerda' : usbLado === 'tras' ? 'frente' : 'tras', comp = (usbDeitado ? IY : IX) - 2 * (POSTE + 4), n = Math.max(0, Math.min(14, Math.floor(comp / 5))), h = Math.min(24, IZ * 0.4);
    for (let i = 0; i < n; i++) { const r: Recorte = { face: lado, forma: 'retangulo', x: (usbDeitado ? Y : X) / 2 + (i - (n - 1) / 2) * 5, y: p + IZ * 0.62, largura: 2, altura: h, motivo: 'ventilação' }; if (!recortes.some((o) => o.face === lado && seTocam(retDe(o), { x: r.x - 2, y: r.y - h / 2 - 1, w: 4, h: h + 2 }))) recortes.push(r); }
  }

  // Identificação: a maior que couber no espaço livre da tampa.
  const escrito = op.identificar ? aparar((op.texto ?? c.nome).trim()) : '', opcoesTexto = [1, 2, 3].map((n) => emLinhas(escrito, n));
  let texto: Gabinete['texto'] = null;
  for (let t = 9; escrito && t >= 3.5 && !texto; t -= 0.5) for (const linhas of opcoesTexto) {
    const w = Math.max(...linhas.map((l) => l.length)) * t * 0.88, h = t * (1.5 * linhas.length);
    if (texto || w > IX - 2 * borda) continue;
    for (let y = IY - borda - h; y >= borda && !texto; y -= 1.5) for (const x of [IX / 2 - w / 2, borda, IX - borda - w]) if (cabe({ x, y, w, h })) { texto = { linhas, x: x + w / 2, y: y + h / 2, w, h: t }; break; }
  }
  if (escrito && !texto) avisos.push({ nivel: 'alerta', texto: 'O texto de identificação não coube na tampa. Use um texto menor ou mova as peças.' });

  // Daqui em diante, as medidas são da caixa em 3D: y cresce para o fundo.
  const Yde = (plano: number) => Y - p - plano, raio = Math.min(op.cantoMm, X / 2 - 1, Y / 2 - 1), raioInterno = Math.max(0, raio - p);
  const caixa = (x: number, y: number, z: number, w: number, d: number, h: number, r = 0): Solido => (r > 0.05 ? { t: 'caixa', x, y, z, w, d, h, raio: r } : { t: 'caixa', x, y, z, w, d, h });
  const planta = (r: Ret, z: number, h: number): Solido => caixa(r.x + p, Yde(r.y + r.h), z, r.w, r.h, h);
  const tubo = (x: number, y: number, z: number, r: number, h: number): Solido => ({ t: 'cilindro', x: x + p, y: Yde(y), z, r, h, eixo: 'z' });
  const moldura = (r: Ret, z: number, h: number, folga = 0.4, esp = 1.6): Solido => ({ t: 'diferenca', de: planta({ x: r.x - folga - esp, y: r.y - folga - esp, w: r.w + 2 * (folga + esp), h: r.h + 2 * (folga + esp) }, z, h), menos: [planta({ x: r.x - folga, y: r.y - folga, w: r.w + 2 * folga, h: r.h + 2 * folga }, z - 1, h + 2)] });
  const furar = (r: Recorte): Solido => {
    const f = 1, esp = p + 2 * f, c0 = r.forma === 'circulo';
    if (r.face === 'tampa') return c0 ? { t: 'cilindro', x: r.x + p, y: Yde(r.y), z: zTampa - f, r: r.largura / 2, h: esp, eixo: 'z' } : planta({ x: r.x - r.largura / 2, y: r.y - r.altura / 2, w: r.largura, h: r.altura }, zTampa - f, esp);
    if (r.face === 'frente' || r.face === 'tras') { const x = r.face === 'frente' ? r.x : X - r.x, y0 = r.face === 'frente' ? -f : Y - p - f; return c0 ? { t: 'cilindro', x, y: y0, z: r.y, r: r.largura / 2, h: esp, eixo: 'y' } : caixa(x - r.largura / 2, y0, r.y - r.altura / 2, r.largura, esp, r.altura); }
    const y = r.face === 'esquerda' ? Y - r.x : r.x, x0 = r.face === 'esquerda' ? -f : X - p - f;
    return c0 ? { t: 'cilindro', x: x0, y, z: r.y, r: r.largura / 2, h: esp, eixo: 'x' } : caixa(x0, y - r.largura / 2, r.y - r.altura / 2, esp, r.largura, r.altura);
  };
  const postes = [[POSTE / 2, POSTE / 2], [IX - POSTE / 2, POSTE / 2], [POSTE / 2, IY - POSTE / 2], [IX - POSTE / 2, IY - POSTE / 2]] as const;
  const casca: Solido = { t: 'diferenca', de: caixa(0, 0, 0, X, Y, zTampa, raio), menos: [caixa(p, p, p, IX, IY, IZ + 1, raioInterno)] };
  const SOBE = 0.2, dentro: Solido[] = postes.map(([x, y]) => planta({ x: x - POSTE / 2 - (x < IX / 2 ? SOBE : 0), y: y - POSTE / 2 - (y < IY / 2 ? SOBE : 0), w: POSTE + SOBE, h: POSTE + SOBE }, p - SOBE, IZ + SOBE));
  const furosBase: Solido[] = postes.map(([x, y]) => tubo(x, y, zTampa - Math.min(14, IZ - 2), FURO_POSTE / 2, 20));
  if (op.conteudo === 'pcb') {
    const apoios = bloco.suportes.length ? bloco.suportes : [[4, 4], [bloco.w - 4, 4], [4, bloco.h - 4], [bloco.w - 4, bloco.h - 4]].map(([x, y]) => ({ x: x!, y: y! }));
    for (const s of apoios) { dentro.push(tubo(s.x + origem.x, s.y + origem.y, p - SOBE, 3, bloco.apoio + SOBE)); if (bloco.suportes.length) furosBase.push(tubo(s.x + origem.x, s.y + origem.y, p + 0.6, FURO_POSTE / 2, bloco.apoio)); }
  } else dentro.push(moldura({ x: origem.x, y: origem.y, w: bloco.w, h: bloco.h }, p - SOBE, 4 + SOBE, 0.4, 1.2));
  soltos.forEach((s, i) => dentro.push(moldura({ x: origemSoltos.x + lugares[i]!.x, y: origemSoltos.y + lugares[i]!.y, w: s.w, h: s.d }, p - SOBE, 4 + SOBE)));
  const externas: Solido[] = [];
  if (op.abas) for (const x of X > 60 ? [X * 0.22, X * 0.78] : [X / 2]) for (const y0 of [-12, Y - 1]) { externas.push(caixa(x - 8, y0, 0, 16, 13, Math.max(3, p), 2)); furosBase.push({ t: 'cilindro', x, y: y0 < 0 ? -6 : Y + 6, z: -1, r: 2.2, h: 10, eixo: 'z' }); }
  // Fora da casca, molduras e postes são aparados pelas paredes.
  const base: Solido = { t: 'diferenca', de: { t: 'uniao', de: [casca, ...dentro, ...externas] }, menos: [...furosBase, ...recortes.filter((r) => r.face !== 'tampa').map(furar)] };

  const f = op.folgaMm, labio: Solido = { t: 'diferenca', de: caixa(p + f, p + f, zTampa - 2.5, IX - 2 * f, IY - 2 * f, 2.5 + SOBE, Math.max(0, raioInterno - f)), menos: [caixa(p + f + 1.6, p + f + 1.6, zTampa - 4, IX - 2 * f - 3.2, IY - 2 * f - 3.2, 8), ...postes.map(([x, y]) => planta({ x: x - POSTE / 2 - 1, y: y - POSTE / 2 - 1, w: POSTE + 2, h: POSTE + 2 }, zTampa - 4, 4))] };
  const grandes = pecasTampa.filter((k) => k.w > 12), gravura = Math.min(0.6, p * 0.35);
  const tampa: Solido = {
    t: 'diferenca', de: { t: 'uniao', de: [caixa(0, 0, zTampa, X, Y, p, raio), labio, ...grandes.map((k) => moldura({ x: k.x - k.w / 2, y: k.y - k.h / 2, w: k.w, h: k.h }, zTampa - MOLDURA, MOLDURA + SOBE, 0.3, 1.2))] },
    menos: [...postes.map(([x, y]) => tubo(x, y, zTampa - 1, 1.7, p + 2)), ...recortes.filter((r) => r.face === 'tampa').map(furar), ...(texto ? texto.linhas.map((l, i): Solido => ({ t: 'texto', texto: l, x: texto!.x + p, y: Yde(texto!.y) + ((texto!.linhas.length - 1) / 2 - i) * texto!.h * 1.5, z: Z - gravura, tamanho: texto!.h, larguraMax: texto!.w, h: gravura + 1 })) : [])],
  };
  if (!MESAS.some((k) => cabeNaMesa(X, Y + (op.abas ? 24 : 0), Z, k))) avisos.push({ nivel: 'alerta', texto: `Com ${Math.round(X)} × ${Math.round(Y)} mm, a caixa não cabe nas mesas de impressão mais comuns.` });
  if (recortes.some((r) => r.face !== 'tampa' && r.largura > 30)) avisos.push({ nivel: 'alerta', texto: 'Uma abertura lateral tem mais de 30 mm de largura. Ative suportes nela ao fatiar.' });
  return { ok: true, gabinete: { base, tampa, externo: { x: X, y: Y, z: Z }, interno: { x: IX, y: IY, z: IZ }, recortes, pecasTampa, avisos, texto, parafusos: 4 + (op.conteudo === 'pcb' ? bloco.suportes.length : 0), corpos: corpos.map((k) => ({ ...k, x: k.x + p, y: Yde(k.y + k.d), z: k.z + p })) } };
}
/** Corta no fim de uma palavra. */
const aparar = (t: string) => (t.length <= 40 ? t : t.slice(0, 41).replace(/\s+\S*$/, '').slice(0, 40).replace(/\s+(de|da|do|com|e|via|por)$/i, ''));
/** Divide em até n linhas, com a mais longa tão curta quanto possível. */
function emLinhas(t: string, n: number): string[] {
  const palavras = t.split(/\s+/);
  if (n === 1 || palavras.length === 1) return [palavras.join(' ')];
  let melhor = [palavras.join(' ')];
  const maior = (l: string[]) => Math.max(...l.map((x) => x.length));
  for (let k = 1; k < palavras.length; k++) { const l = [palavras.slice(0, k).join(' '), ...emLinhas(palavras.slice(k).join(' '), n - 1)]; if (maior(l) < maior(melhor)) melhor = l; }
  return melhor;
}
const retDe = (r: Recorte): Ret => ({ x: r.x - r.largura / 2, y: r.y - r.altura / 2, w: r.largura, h: r.altura });
const virgula = (v: number) => String(v).replace('.', ',');
export const cabeNaMesa = (x: number, y: number, z: number, m: { x: number; y: number; z: number }) => z <= m.z && ((x <= m.x && y <= m.y) || (y <= m.x && x <= m.y));
