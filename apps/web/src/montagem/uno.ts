import type { Placa } from '@openlab/core';
import type { Molde, Tinta } from './estudio.ts';
import { chip, cristal, eletrolitico, ledSmd, mat, misturar, MM, pino, smd, usb } from './pecinhas.ts';

// Arduino Uno R3. Medidas em mm a partir do canto do conector de alimentação, com o USB à esquerda. O logotipo da marca não é reproduzido.

const COMP = 68.58, LARG = 53.34, COR = '#086871';
const CONTORNO: [number, number][] = [[0, 0], [64.516, 0], [66.04, 1.524], [66.04, 12.954], [68.58, 15.494], [68.58, 48.26], [66.04, 50.8], [66.04, 51.816], [64.516, 53.34], [0, 53.34]];
const X = (mm: number) => (mm - COMP / 2) * MM, Z = (mm: number) => (mm - LARG / 2) * MM;
const DIGITAIS = ['SCL', 'SDA', 'AREF', 'GND3', 'GPIO13', 'GPIO12', 'GPIO11', 'GPIO10', 'GPIO9', 'GPIO8', 'GPIO7', 'GPIO6', 'GPIO5', 'GPIO4', 'GPIO3', 'GPIO2', 'GPIO1', 'GPIO0'];
const INFERIORES = ['NC', 'IOREF', 'RESET', '3V3', '5V', 'GND1', 'GND2', 'VIN', 'GPIO14', 'GPIO15', 'GPIO16', 'GPIO17', 'GPIO18', 'GPIO19'];
const PWM = new Set(['GPIO3', 'GPIO5', 'GPIO6', 'GPIO9', 'GPIO10', 'GPIO11']);
const LUGAR = new Map<string, { x: number; z: number }>([
  ...DIGITAIS.map((id, i) => [id, { x: X(i < 10 ? 18.796 + i * 2.54 : 45.72 + (i - 10) * 2.54), z: Z(50.8) }] as const),
  ...INFERIORES.map((id, i) => [id, { x: X(i < 8 ? 27.94 + i * 2.54 : 50.8 + (i - 8) * 2.54), z: Z(2.54) }] as const),
]);
export const posicaoUno = (id: string) => LUGAR.get(id);

function serigrafia(t: Tinta, placa: Placa) {
  const claro = '#eef4f3', verde = '#0a5f68';
  /** Feixe de trilhas paralelas com dobras de 45 graus. */
  const feixe = (n: number, passo: number, pts: [number, number][], alfa = 0.17) => { for (let i = 0; i < n; i++) t.trilha(pts.map(([x, z], j) => [X(x + (j < pts.length / 2 ? i * passo : i * passo)), Z(z + (j && j < pts.length - 1 ? i * passo * 0.6 : 0))]), 0.1, `rgba(150,235,225,${alfa})`); };
  t.trilha([[X(2), Z(20)], [X(14), Z(20)], [X(14), Z(8)]], 1.6, 'rgba(0,30,40,0.10)');
  feixe(8, 2.54, [[45.72, 50.8], [45.72, 45], [41, 40], [41, 24.5]]); feixe(6, 2.54, [[28.96, 50.8], [28.96, 46.5], [34, 41], [34, 24]]);
  feixe(6, 2.54, [[50.8, 2.54], [50.8, 6], [47, 9.8], [47, 12.6]]); feixe(5, 0.9, [[23, 36], [27, 33], [52, 33], [56, 30], [64, 30]]); feixe(4, 0.8, [[10, 41], [13, 38], [17, 37], [18, 36]]); feixe(4, 1.1, [[19, 31], [19, 29], [26, 24], [31, 24]]); feixe(3, 1.2, [[30.5, 2.54], [30.5, 6], [26, 11], [22, 15]]);
  // Vias espalhadas junto às trilhas, sempre nos mesmos lugares.
  let s = 11; const acaso = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 70; i++) { const [x, z] = [X(11 + acaso() * 52), Z(7 + acaso() * 38)]; t.circulo(x, z, 0.13, '#5aa9a8', 0, 0.35); t.circulo(x, z, 0.065, '#06363c', 0, 0.8); }
  for (const [x, z] of [[13.97, 2.54], [15.24, 50.8], [66.04, 7.62], [66.04, 35.56]] as const) { t.circulo(X(x), Z(z), 0.86, '#0c6570', 0, 0.35); t.circulo(X(x), Z(z), 0.63, '#26343a', 0, 0.95); }

  for (const [id, p] of LUGAR) {
    const cima = p.z > 0, q = placa.pinos.find((k) => k.id === id); t.ilha(p.x, p.z, 0.34);
    if (id === 'NC') continue;
    const nome = `${PWM.has(id) ? '~' : ''}${q?.rotulo.replace('3V3', '3.3V').replace('RESET', 'RESET') ?? id}`;
    t.texto(p.x, p.z + (cima ? -0.72 : 0.72), nome, 0.5, { graus: 90, alinha: cima ? 'right' : 'left', cor: claro });
  }
  const tarja = (x: number, z: number, w: number, texto: string) => { t.ret(X(x), Z(z), w * MM, 0.62, claro, 0, 0.6); t.texto(X(x), Z(z), texto, 0.46, { cor: verde, peso: 700 }); };
  t.trilha([[X(27.5), Z(44.6)], [X(65), Z(44.6)]], 0.07, claro); tarja(41, 44.6, 19.5, 'DIGITAL (PWM ~)'); tarja(39, 9.1, 9.4, 'ENERGIA'); tarja(57.2, 9.1, 17, 'ENTRADA ANALÓGICA');
  t.trilha([[X(29.5), Z(9.1)], [X(34), Z(9.1)]], 0.07, claro);
  // Nome do modelo.
  t.ret(X(39.4), Z(30.4), 11.6 * MM, 1.75, claro, 0, 0.6); t.texto(X(39.4), Z(30.4), 'UNO', 1.12, { cor: verde, peso: 800 }); t.contorno(X(42.6), Z(30.4), 18 * MM, 1.75, claro, 0.09); t.texto(X(48.4), Z(30.4), 'R3', 1.12, { peso: 700 });
  t.texto(X(43), Z(36.2), 'PLACA DE DESENVOLVIMENTO', 0.44); t.texto(X(43), Z(34.4), 'ATmega328P, 5 V, 16 MHz', 0.44);
  for (const [n, x, z] of [['L', 25.6, 43.2], ['TX', 25.2, 37.6], ['RX', 25.2, 35.3], ['ON', 62, 37.7], ['ICSP', 65, 33], ['RESET', 1.2, 49.7]] as const) t.texto(X(x), Z(z), n, 0.46, { graus: n === 'RESET' ? 90 : 0 });
  t.contorno(X(18.3), Z(45.6), 8.2 * MM, 5.6 * MM, claro, 0.06); t.contorno(X(65), Z(28), 5.6 * MM, 8.2 * MM, claro, 0.06); t.contorno(X(46.9), Z(17.2), 37 * MM, 10.6 * MM, claro, 0.07);
}

/** Barra fêmea contínua: corpo preto, cavidades e contatos de metal dentro. */
function barra(b: Molde, ids: string[], y: number) {
  const ps = ids.map((id) => LUGAR.get(id)!), z = ps[0]!.z, x0 = ps[0]!.x - 0.5, w = ps.length, h = 3.3, preto = b.acervo.material('plastico', '#17191b');
  b.bloco(preto, x0 + w / 2, y, z, w, h - 0.75, 0.98);
  // Moldura das cavidades, uma por pino.
  for (const p of ps) { b.corpo(preto, p.x, z, 1, 0.98, 0, [[y + h - 0.75, 0], [y + h - 0.03, 0], [y + h, 0.03], [y + h, 0.29], [y + h - 0.1, 0.35], [y + h - 0.74, 0.35]]); for (const s of [-1, 1]) b.bloco(b.acervo.material('metal', '#c9a24a'), p.x, y + h - 0.7, z + s * 0.11, 0.2, 0.42, 0.04); }
}

export function construirUno(b: Molde, placa: Placa, y: number): number {
  const face = b.acervo.pintado('placa arduino-uno', COMP * MM, LARG * MM, 75, (t) => { t.fundo(COR, 0.3); serigrafia(t, placa); });
  const em = (x: number, z: number): [number, number, number] => [X(x), y, Z(z)], preto = mat.preto(b), lata = mat.lata(b), solda = mat.solda(b);
  b.recorte(b.acervo.material('borda', misturar(COR, '#b7a46a', 0.4)), face, CONTORNO.map(([x, z]) => [X(x), Z(z)]), COMP * MM, LARG * MM, y - 0.63, y);
  // Pés de silicone e pontas soldadas, embaixo.
  for (const [x, z] of [[5, 5], [5, 48], [60, 12], [60, 46]] as const) b.cilindro(b.acervo.material('silicone', '#2b3034'), X(x), 0, Z(z), 2.2, y - 0.63);
  for (const p of LUGAR.values()) b.bloco(solda, p.x, y - 0.95, p.z, 0.3, 0.34, 0.3, { chanfro: 0.04 });

  for (const g of [DIGITAIS.slice(0, 10), DIGITAIS.slice(10), INFERIORES.slice(0, 8), INFERIORES.slice(8)]) barra(b, g, y);

  usb(b, 'b', em(0, 39.8));
  // Conector de alimentação: boca quadrada, corpo arredondado e aba de solda.
  {
    const z = Z(9), h = 11 * MM, boca = 3.4 * MM, x0 = X(-1.8), fim = 10.8 * MM;
    b.bloco(preto, x0 + boca / 2, y, z, boca, h, 9 * MM, { chanfro: 0.08 });
    b.bloco(preto, x0 + boca + fim / 2, y, z, fim, h * 0.55, 8.4 * MM, { chanfro: 0.05 });
    b.em(x0 + boca, y + h * 0.52, z, 0, () => b.torno(preto, 0, 0, [[0, h * 0.44], [fim - 0.1, h * 0.44], [fim, h * 0.42]], false), 0, -90);
    b.em(x0 - 0.005, y + h * 0.52, z, 0, () => { b.cilindro(b.acervo.material('fosco', '#050607'), 0, 0, 0, 6.3 * MM, 0.004); b.cilindro(lata, 0, 0.004, 0, 2.1 * MM, 0.03, 0.01); }, 0, 90);
    b.bloco(lata, x0 + boca + fim + 0.1, y, z, 0.12, h * 0.42, 1.3); b.bloco(solda, x0 + boca + fim + 0.35, y, z, 0.9, 0.12, 1.5, { chanfro: 0.05 });
  }
  // Botão de reinício.
  {
    const [x, , z] = em(6.2, 49.2); b.bloco(mat.escovado(b), x, y, z, 2.35, 0.7, 2.35, { r: 0.12, chanfro: 0.05 }); for (const sx of [-1, 1]) for (const sz of [-1, 1]) { b.bloco(solda, x + sx * 1.3, y, z + sz * 0.85, 0.42, 0.1, 0.36); b.cilindro(preto, x + sx * 0.88, y + 0.7, z + sz * 0.88, 0.24, 0.04); }
    b.cilindro(b.acervo.material('plastico', '#d8d3c4'), x, y + 0.7, z, 1.35, 0.35, 0.06);
  }
  // ATmega328P em soquete.
  {
    const [x, , z] = em(46.9, 17.2), comp = 34.8 * MM, topo = y + 2.55;
    b.bloco(b.acervo.material('fosco', '#1c1f21'), x, y, z, 35.6 * MM, 1.2, 9.9 * MM, { chanfro: 0.05 });
    b.bloco(mat.chip(b), x, y + 1.32, z, comp, 1.23, 6.6 * MM, { chanfro: 0.13 });
    for (let i = 0; i < 14; i++) for (const s of [-1, 1]) { b.bloco(lata, x + i - 6.5, y + 1.05, z + s * 1.5, 0.5, 0.92, 0.1); b.bloco(lata, x + i - 6.5, y + 1.88, z + s * 1.4, 0.5, 0.1, 0.3); b.bloco(b.acervo.material('fosco', '#0b0c0d'), x + i - 6.5, y + 1.202, z + s * 1.62, 0.62, 0.004, 0.34); }
    b.face(b.acervo.pintado('atmega328', comp - 0.3, 2.3, 75, (t) => {
      const w = comp - 0.3; t.fundo('#262a2d', 0.7); t.texto(0, 0.42, 'ATMEGA328P-PU', 0.62, { cor: '#aab1b5' }); t.texto(0, -0.42, 'AVR 8 BITS 16 MHz', 0.42, { cor: '#8d959a' });
      for (const s of [-1, 1]) { t.circulo(s * w * 0.37, 0, 0.52, '#1a1d1f', 0, 0.45); t.anel(s * w * 0.37, 0, 0.52, '#3a4044', 0.05); } t.circulo(w / 2, 0, 0.46, '#121415', 0, 0.8); t.circulo(w / 2 - 0.5, 0.85, 0.13, '#3f464a');
    }), x, topo + 0.004, z, comp - 0.3, 2.3);
  }
  // Conversor USB, com terminais nos quatro lados, e cristal.
  chip(b, em(20, 35.5), 1.97, 1.97, { linhas: 4, pernas: 8, texto: '16U2\nUSB', h: 0.42 }); cristal(b, em(19, 27), 4.3, 1.75, 0, 1.3);
  for (const x of [18.4, 25.4]) { const [px, , pz] = em(x, 9.6); b.corpo(b.acervo.material('fosco', '#1a1d1f'), px, pz, 2.6, 2.6, 0.5, [[y, 0], [y + 0.32, 0], [y + 0.36, 0.06]], { passos: 2 }); eletrolitico(b, [px, y + 0.34, pz], 2.45, 1.9, '#c7cdd0', '#c7cdd0'); b.face(b.acervo.pintado('capacitor uno', 2.05, 2.05, 90, (t) => { t.ret(0, 0, 2.05, 2.05, '#c4cacd', 1, 0.4); t.ret(-0.78, 0, 0.55, 2.05, '#202427', 0, 0.6); t.texto(0.22, 0.32, '47', 0.5, { cor: '#363c40' }); t.texto(0.22, -0.32, '25 V', 0.4, { cor: '#363c40' }); }), px, y + 2.27, pz, 2.05, 2.05, 1.02); }
  // Reguladores, diodo e fusível.
  chip(b, em(9.6, 18.6), 2.55, 1.4, { pernas: 3, h: 0.68, texto: '5V', giro: 90 }); b.bloco(solda, X(6.2), y, Z(18.6), 0.55, 0.14, 1.25, { chanfro: 0.04 });
  chip(b, em(19, 21), 1.95, 1.5, { pernas: 4, h: 0.55, texto: 'LMV358' }); chip(b, em(22, 16), 1.15, 0.65, { pernas: 3, h: 0.42, texto: '3V3' });
  { const [x, , z] = em(21.6, 3.6); b.bloco(mat.chip(b), x, y + 0.05, z, 1.75, 0.85, 1.05, { chanfro: 0.08 }); b.bloco(b.acervo.material('fosco', '#c9d0d3'), x - 0.55, y + 0.902, z, 0.18, 0.004, 1); for (const s of [-1, 1]) b.bloco(solda, x + s * 0.98, y, z, 0.35, 0.4, 0.7, { chanfro: 0.05 }); }
  { const [x, , z] = em(4, 27.4); b.bloco(b.acervo.material('fosco', '#b98b3a'), x, y + 0.03, z, 1.25, 0.3, 1.5, { chanfro: 0.03 }); for (const s of [-1, 1]) b.bloco(solda, x, y, z + s * 0.72, 1.25, 0.36, 0.3, { chanfro: 0.04 }); }
  // Barras ICSP.
  for (const [x, z, col, lin] of [[18.3, 45.6, 3, 2], [65, 28, 2, 3]] as const) for (let i = 0; i < col; i++) for (let j = 0; j < lin; j++) { const [px, , pz] = em(x + (i - (col - 1) / 2) * 2.54, z + (j - (lin - 1) / 2) * 2.54); b.bloco(preto, px, y, pz, 0.98, 0.98, 0.98, { r: 0.2, chanfro: 0.03 }); pino(b, px, y + 0.5, pz, 2.7); }
  for (const [x, z, c] of [[28.2, 43.2, '#f0b429'], [28.2, 37.6, '#f0b429'], [28.2, 35.3, '#f0b429'], [58.8, 37.7, '#3fae63']] as const) ledSmd(b, em(x, z), c);
  // Redes de resistores e capacitores de desacoplamento.
  const rede = (x: number, z: number, giro: number) => b.em(...em(x, z), giro, () => { b.bloco(preto, 0, 0.02, 0, 1.25, 0.2, 0.5, { chanfro: 0.02 }); for (const s of [-1, 1]) for (let i = 0; i < 4; i++) b.bloco(solda, (i - 1.5) * 0.32, 0, s * 0.3, 0.2, 0.2, 0.16); });
  rede(28.2, 40.4, 0); rede(12.8, 37.4, 90); rede(28, 24.8, 90); rede(58.8, 34.6, 90);
  for (const [x, z, t, g] of [[13, 32.6, 'c', 0], [16, 30.8, 'c', 0], [22.6, 30.8, 'c', 0], [25.2, 30.8, 'r', 0], [14, 34.8, 'r', 90], [41.7, 25.4, 'c', 90], [43.8, 25.4, 'c', 90], [60.4, 29.6, 'c', 90], [60.4, 26.6, 'c', 90], [39, 8.2, 'c', 0], [44.4, 10.2, 'r', 0], [13.4, 21.6, 'c', 90], [13.4, 26.2, 'r', 90], [14.4, 17, 'c', 90], [26, 20.8, 'r', 90], [27.4, 17, 'c', 90], [30, 28, 'r', 0], [8, 24.4, 'r', 0], [8, 26.4, 'c', 0], [27, 47.6, 'c', 90], [47.4, 25.6, 'r', 0]] as const) smd(b, em(x, z), t, g, 0.9);
  return y + 4.4;
}
