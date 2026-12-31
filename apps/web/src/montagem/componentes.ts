import { faixasResistor, type Componente, type PecaMontada } from '@openlab/core';
import { COR_FAIXA, COR_LED } from '../partes/FiguraComponente.tsx';
import type { Molde, Tinta } from './estudio.ts';
import { barraMacho, borneParafuso, chip, cristal, eletrolitico, ledSmd, marca, mat, misturar, MM, pcb, pino, PRETO, smd, solda, trimpot } from './pecinhas.ts';

/** Por onde o fio entra: posição, direção de saída e tipo de contato. */
export interface Ancora { p: [number, number, number]; dir: [number, number, number]; tipo: 'pino' | 'borne' | 'cabo' }
export interface Construida { topo: number; ancoras: Map<string, Ancora> }

/** Placa deitada com a face em y = 0. x para a direita, z para cima e os pinos de sinal na borda -z. */
interface Local { b: Molde; w: number; d: number; c: Componente; v: Record<string, string>; sinais: { pino: string; x: number }[]; potencia: { pino: string; x: number }[] }
type Silk = (t: Tinta, l: Local) => void;
interface Modulo { cor: string; silk?: Silk; pecas: (l: Local) => void; /** Cor e lado dos bornes. */ borne?: string }

const furos4 = (t: Tinta, l: Local, r = 0.55, baixo = true) => { for (const sx of [-1, 1]) for (const sz of baixo ? [-1, 1] : [1]) t.furo(sx * (l.w / 2 - r - 0.45), sz * (l.d / 2 - r - 0.45), r); };
const passivos = (b: Molde, pontos: [number, number, ('r' | 'c' | 't')?, number?][]) => pontos.forEach(([x, z, t, g]) => smd(b, [x, 0, z], t ?? 'r', g ?? 90));

const MODULOS: Record<string, Modulo> = {
  acs712: { cor: '#1c4f96', borne: '#2f8f55', silk: (t, l) => t.texto(0, -l.d * 0.27, 'ACS712', 0.62),
    pecas: ({ b, d }) => { chip(b, [0, 0, d * 0.02], 2, 1.55, { pernas: 4, texto: 'ACS712', giro: 90, h: 0.6 }); passivos(b, [[-1.8, -1.6, 'c'], [1.8, -1.6, 'c'], [-1.8, 0.6], [1.9, 0.6]]); ledSmd(b, [-1.7, 0, -d * 0.32], '#d8342c'); } },
  bmp280: { cor: '#4b2f86', silk: (t, l) => { t.texto(0.6, l.d * 0.39, 'BMP280', 0.46); t.furo(-l.w / 2 + 0.95, l.d / 2 - 0.95, 0.5); },
    pecas: ({ b }) => { b.bloco(mat.escovado(b), 1.6, 0, 0.75, 1, 0.38, 0.85, { chanfro: 0.05 }); b.cilindro(b.acervo.material('fosco', '#15181a'), 1.35, 0.381, 0.95, 0.12, 0.004); passivos(b, [[-0.4, 0.75], [0.3, 0.75], [-1.1, 0.75, 'c']]); } },
  'hc-05': { cor: '#1c4f96', silk: (t, l) => t.texto(0, -l.d * 0.275, 'HC-05', 0.5),
    pecas: ({ b, w, d }) => {
      const W = w * 0.86, D = d * 0.74, z = d / 2 - D / 2 - 0.1;
      b.bloco(b.acervo.material('borda', '#256b43'), 0, 0.02, z, W, 0.3, D);
      b.face(b.acervo.pintado('hc05', W, D, 60, (t) => { t.fundo('#1f7a48'); const pts: [number, number][] = []; for (let i = 0; i < 7; i++) { const x = -W / 2 + 0.6 + i * ((W - 1.2) / 6); pts.push([x, D / 2 - (i % 2 ? 0.35 : 1.7)], [x + (W - 1.2) / 6, D / 2 - (i % 2 ? 0.35 : 1.7)]); } t.trilha(pts, 0.2, '#d8b061'); for (let i = 0; i < 13; i++) for (const s of [-1, 1]) t.ret(s * (W / 2 - 0.14), -D / 2 + 0.4 + i * ((D - 3) / 12), 0.28, 0.34, '#dcb35d', 1, 0.3); }), 0, 0.322, z, W, D);
      chip(b, [0, 0.32, z + 0.4], 1.95, 1.95, { linhas: 0, texto: 'BT 2.0', h: 0.32 }); chip(b, [0, 0.32, z - 2.7], 2.4, 1.7, { pernas: 8, texto: 'FLASH', h: 0.36 }); cristal(b, [1.7, 0.32, z + 2.6], 1, 0.8, 0, 0.32); ledSmd(b, [-w * 0.3, 0, -d * 0.4], '#d8342c'); } },
  ina219: { cor: '#3b2a7a', borne: '#2467b8', silk: (t, l) => { t.texto(0, -l.d * 0.2, 'INA219', 0.62); t.furo(-l.w / 2 + 0.9, -l.d / 2 + 2, 0.45); t.furo(l.w / 2 - 0.9, -l.d / 2 + 2, 0.45); },
    pecas: ({ b, d }) => { chip(b, [-1.4, 0, -d * 0.02], 1.2, 0.7, { pernas: 4, h: 0.4 }); b.bloco(mat.preto(b), 1.7, 0, 0, 2.4, 0.26, 1.2, { chanfro: 0.04 }); for (const s of [-1, 1]) b.bloco(mat.solda(b), 1.7 + s * 1.15, 0, 0, 0.35, 0.3, 1.25, { chanfro: 0.04 }); marca(b, 1.7, 0.262, 0, 1.6, 0.9, 'R100', { ponto: false }); passivos(b, [[-3, 0, 'c'], [-3.6, 0]]); } },
  rc522: { cor: '#1c4f96', silk: (t, l) => {
    // Antena: espiras de cobre em volta do quadro de cima.
    const z = l.d * 0.17, [w, d] = [l.w - 2.2, l.d * 0.56]; for (let i = 0; i < 4; i++) t.contorno(0, z, w - i * 0.62, d - i * 0.62, '#5f8fd0', 0.26);
    t.texto(0, z, 'RFID-RC522', 1.05); t.texto(0, z - 1.6, '13,56 MHz', 0.6); furos4(t, l, 0.55); },
  pecas: ({ b, d }) => { chip(b, [-1.2, 0, -d * 0.28], 1.97, 1.97, { linhas: 0, texto: 'MFRC\n522', h: 0.34 }); cristal(b, [2.6, 0, -d * 0.28], 3.6, 1.5, 0, 0.9); passivos(b, [[-3.4, -d * 0.24, 'c'], [-4.2, -d * 0.24, 'c'], [-3.4, -d * 0.31], [-4.2, -d * 0.31], [0.4, -d * 0.24, 'c'], [5.4, -d * 0.26, 'c'], [6.2, -d * 0.26]]); ledSmd(b, [-5.8, 0, -d * 0.28], '#d8342c'); } },
  l298n: { cor: '#a3241f', borne: '#2467b8', silk: (t, l) => { furos4(t, l, 0.6); t.texto(-l.w * 0.3, -l.d * 0.06, 'L298N', 0.7, { graus: 90 }); },
    pecas: ({ b, w, d }) => {
      const al = b.acervo.material('escovado', '#33393d'), z = d * 0.02;
      b.bloco(al, 0, 0, z + 0.7, 9, 9.6, 0.9, { chanfro: 0.08 }); for (let i = 0; i < 8; i++) b.bloco(al, (i - 3.5) * 1.22, 0, z + 2.4, 0.42, 9.6, 2.8, { chanfro: 0.06 });
      b.bloco(mat.chip(b), 0, 1.5, z - 0.3, 7.7, 5, 1.1, { chanfro: 0.12 }); b.em(0, 4, z - 0.856, 0, () => marca(b, 0, 0, 0, 6.6, 3.6, 'L298N\nPONTE H DUPLA'), -90);
      for (let i = 0; i < 15; i++) b.bloco(mat.lata(b), (i - 7) * 0.5, 0, z - 0.3 - (i % 2 ? 0.9 : 0.2), 0.2, 1.7, 0.2);
      eletrolitico(b, [-w * 0.36, 0, -d * 0.22], 2.7, 4.2, '#20262b', '#c9d3d8'); eletrolitico(b, [w * 0.36, 0, -d * 0.22], 2.7, 4.2, '#20262b', '#c9d3d8', 180);
      for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { b.bloco(mat.chip(b), s * w * 0.4, 0, d * (0.06 + i * 0.07), 1.3, 0.6, 0.7, { chanfro: 0.05 }); b.bloco(b.acervo.material('fosco', '#c9d0d3'), s * w * 0.4 + 0.42, 0.602, d * (0.06 + i * 0.07), 0.16, 0.003, 0.68); }
      chip(b, [w * 0.2, 0, -d * 0.24], 2.5, 1.4, { pernas: 3, texto: '78M05', h: 0.7 }); ledSmd(b, [0, 0, -d * 0.3], '#d8342c'); } },
  mq2: { cor: '#1c4f96', silk: (t, l) => { furos4(t, l, 0.5, false); t.texto(0, -l.d * 0.3, 'MQ-2', 0.7); },
    pecas: ({ b, w, d }) => {
      const z = d * 0.13, D = Math.min(w, d) * 0.94; b.cilindro(mat.preto(b), 0, 0, z, D, 1.1, 0.1); b.cilindro(mat.escovado(b), 0, 1.1, z, D * 0.94, 0.7, 0.06);
      // Tela de aço em volta do elemento aquecido.
      b.torno(b.acervo.material('escovado', '#6f777b'), 0, z, [[1.8, D * 0.4], [5, D * 0.4], [5.5, D * 0.37], [5.7, D * 0.3]]);
      const fio = b.acervo.material('metal', '#d2d7d9'); for (let i = 0; i < 28; i++) { const a = (i / 28) * 2 * Math.PI, r = D * 0.404; b.tubo(fio, [[Math.cos(a) * r, 1.85, z + Math.sin(a) * r], [Math.cos(a + 0.5) * r, 5, z + Math.sin(a + 0.5) * r]], 0.035, 4); b.tubo(fio, [[Math.cos(a) * r, 1.85, z + Math.sin(a) * r], [Math.cos(a - 0.5) * r, 5, z + Math.sin(a - 0.5) * r]], 0.035, 4); }
      b.torno(mat.lata(b), 0, z, [[4.8, D * 0.41], [5.1, D * 0.41], [5.55, D * 0.385], [5.55, D * 0.33]], false);
      trimpot(b, [w * 0.26, 0, -d * 0.24], '#2467b8', 1.9); chip(b, [-w * 0.2, 0, -d * 0.2], 1.9, 1.5, { pernas: 4, h: 0.5 }); ledSmd(b, [-w * 0.36, 0, -d * 0.33], '#2f9e55'); } },
  nrf24l01: { cor: '#17191c', silk: (t, l) => { const n = 6, p = (l.w - 1) / n, pts: [number, number][] = []; for (let i = 0; i < n; i++) { const x = -l.w / 2 + 0.5 + i * p; pts.push([x, l.d / 2 - (i % 2 ? 0.4 : 2.2)], [x + p, l.d / 2 - (i % 2 ? 0.4 : 2.2)]); } t.trilha(pts, 0.24, '#d8b061'); t.texto(1, -l.d * 0.15, 'NRF24L01', 0.42); },
    pecas: ({ b, d }) => { chip(b, [0.5, 0, d * 0.1], 1.57, 1.57, { linhas: 0, texto: 'NRF\n24L01', h: 0.32 }); cristal(b, [-1.4, 0, -d * 0.08], 3.4, 1.4, 90, 1.2); passivos(b, [[1.9, d * 0.1, 'c'], [1.9, d * 0.02, 'c'], [0.3, -d * 0.08], [1.2, -d * 0.08, 'c'], [0.6, d * 0.22, 'c'], [1.4, d * 0.22, 'c']]); } },
  'regulador-ams1117': { cor: '#1c4f96', silk: (t, l) => t.texto(-l.w * 0.3, 0, '3V3', 0.6, { graus: 90 }),
    pecas: ({ b, w }) => { chip(b, [0, 0, 0.3], 2.56, 1.4, { pernas: 3, texto: 'AMS1117', h: 0.65 }); b.bloco(mat.solda(b), 0, 0, 1.35, 1.2, 0.1, 0.55); smd(b, [-w * 0.2, 0, 0.3], 't', 90); smd(b, [w * 0.22, 0, 0.3], 't', 90); ledSmd(b, [w * 0.38, 0, 0.3], '#d8342c'); } },
  tcrt5000: { cor: '#1c4f96', silk: (t, l) => { t.furo(0, l.d * 0.12, 0.6); t.texto(0, -l.d * 0.02, 'TCRT5000', 0.46); },
    pecas: ({ b, w, d }) => {
      b.bloco(mat.preto(b), 0, 0, d * 0.4, 4, 2.4, 2.3, { chanfro: 0.08 });
      for (const [s, c] of [[-1, '#2d3f8f'], [1, '#17191b']] as const) { b.cilindro(b.acervo.material('lente', c, 0.92), s * 1.05, 2.4, d * 0.4, 1.35, 0.3); b.cupula(b.acervo.material('lente', c, 0.92), s * 1.05, 2.7, d * 0.4, 1.35, 0.5); }
      trimpot(b, [w * 0.2, 0, -d * 0.14], '#2467b8', 1.8); chip(b, [-w * 0.22, 0, -d * 0.14], 1.9, 1.5, { pernas: 4, giro: 90, h: 0.5 }); ledSmd(b, [-w * 0.3, 0, -d * 0.3], '#d8342c'); ledSmd(b, [w * 0.3, 0, -d * 0.3], '#2f9e55'); passivos(b, [[-0.4, -d * 0.28], [0.4, -d * 0.28]]); } },
};
const GENERICO = (c: Componente): Modulo => ({ cor: misturar(c.cor, '#0b1a2b', 0.25), silk: (t, l) => t.texto(0, l.d * 0.32, c.nome.slice(0, 14), Math.min(0.6, l.w / 9)), pecas: ({ b, w, d }) => { chip(b, [0, 0, 0], Math.min(3, w * 0.4), Math.min(3, d * 0.3), { linhas: 4, pernas: 6 }); passivos(b, [[-w * 0.32, 0, 'c'], [w * 0.32, 0]]); } });

/** Placa do módulo, com as ilhas dos pinos e as peças. */
function modulo(l: Local, m: Modulo, face = 0) {
  pcb(l.b, `modulo ${l.c.id}`, l.w, l.d, m.cor, face, (t) => {
    m.silk?.(t, l);
    for (const [i, q] of l.sinais.entries()) { t.ilha(q.x, -l.d / 2 + 0.55, 0.36); const n = l.c.pinos.find((p) => p.id === q.pino)?.nome ?? q.pino, passo = Math.abs((l.sinais[i ? i - 1 : 1]?.x ?? q.x + 1) - q.x); t.texto(q.x, -l.d / 2 + 1.12, n, Math.min(0.42, passo * 0.42), { graus: 90, alinha: 'left' }); }
  }, 0.2);
  l.b.em(0, face, 0, 0, () => m.pecas(l));
}

export function construirComponente(b: Molde, p: PecaMontada, mesa: number): Construida {
  const c = p.componente!, v = { ...Object.fromEntries(c.parametros.map((q) => [q.id, q.padrao])), ...p.item?.parametros };
  const cx = p.corpo.x + p.corpo.w / 2, cz = -(p.corpo.y + p.corpo.h / 2), [mw, md, mh] = c.fisico!.corpoMm.map((q) => q * MM) as [number, number, number];
  return p.tipo === 'fora' ? solta(b, p, c, v, cx, cz, mw, md, mh, mesa) : encaixada(b, p, c, v, cx, cz, mw, md, mh);
}

/** Peças sobre a bancada, ligadas por fios. */
function solta(b: Molde, p: PecaMontada, c: Componente, v: Record<string, string>, cx: number, cz: number, w: number, d: number, h: number, mesa: number): Construida {
  const s = p.pinosPara === 'cima' ? -1 : 1, ancoras = new Map<string, Ancora>();
  const pernas = p.pernas.map((q) => ({ pino: q.pino, x: (q.x - cx) * s, z: (-q.y - cz) * s }));
  const sinais = pernas.filter((q) => q.z < 0), potencia = pernas.filter((q) => q.z >= 0), l: Local = { b, w, d, c, v, sinais, potencia };
  const anc = (pinoId: string, x: number, y: number, z: number, dir: Ancora['dir'], tipo: Ancora['tipo']) => ancoras.set(pinoId, { p: [cx + x * s, mesa + y, cz + z * s], dir: [dir[0] * s, dir[1], dir[2] * s], tipo });
  /** Módulo deitado sobre espaçadores, com barra de pinos e bornes. */
  const deitado = (m: Modulo, face: number, pinos = true) => {
    b.em(0, face, 0, 0, () => modulo(l, m));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.cilindro(b.acervo.material('plastico', '#e9edec'), sx * (w / 2 - 0.6), 0, sz * (d / 2 - 0.6), 0.9, face - 0.6);
    if (pinos) for (const q of sinais) {
      const passo = Math.min(0.98, Math.abs((sinais[1]?.x ?? sinais[0]!.x + 1) - sinais[0]!.x)), z = -d / 2 + 0.55;
      b.bloco(mat.preto(b), q.x, face, z, passo, 0.9, 0.96, { r: 0.12, chanfro: 0.03 }); pino(b, q.x, face + 0.4, z, 2.7);
      anc(q.pino, q.x, face + 1.1, z, [0, 1, 0], 'pino');
    }
    if (potencia.length) {
      const passo = Math.min(1.9, Math.abs((potencia[1]?.x ?? potencia[0]!.x + 1.9) - potencia[0]!.x) + (potencia.length > 4 ? 0 : 0.5));
      borneParafuso(b, potencia.map((q) => q.x * (passo > 1.45 ? passo / 1.4 : 1)), face, d / 2 - 1.4, m.borne ?? '#2f8f55', 1, passo);
      potencia.forEach((q) => anc(q.pino, q.x * (passo > 1.45 ? passo / 1.4 : 1), face + 0.8, d / 2, [0, 0, 1], 'borne'));
    }
  };
  const cabos = (y: number, z = -d / 2) => { for (const q of [...sinais, ...potencia]) anc(q.pino, q.x, y, z * (q.z < 0 ? 1 : -1), [0, 0, q.z < 0 ? -1 : 1], 'cabo'); };
  let topo = h;
  b.em(cx, mesa, cz, s < 0 ? 180 : 0, () => {
    const branco = mat.branco(b), preto = mat.preto(b);
    switch (c.forma) {
      case 'motor': {
        const amarelo = b.acervo.material('plastico', c.id === 'motor-dc-tt' ? '#efb41c' : c.cor), R = Math.min(d, h) / 2;
        if (c.id === 'motor-dc-tt') {
          b.bloco(amarelo, -w * 0.2, 0, 0, w * 0.58, h, d * 0.94, { r: 1.1, chanfro: 0.16, fundo: true });
          b.bloco(amarelo, w * 0.13, h * 0.12, 0, w * 0.1, h * 0.76, d * 0.72, { chanfro: 0.1 });
          b.em(w * 0.16, h / 2, 0, 0, () => { b.torno(mat.escovado(b), 0, 0, [[0, R * 0.86], [w * 0.28, R * 0.86], [w * 0.3, R * 0.78]]); b.cilindro(branco, 0, w * 0.3, 0, R * 0.9, 0.5, 0.06); b.cilindro(mat.lata(b), 0, w * 0.3 + 0.5, 0, 0.5, 0.5); }, 0, -90);
          b.bloco(b.acervo.material('brilhante', '#f3f5f4', 0.55), w * 0.24, h * 0.03, 0, 1.6, h * 0.94, d * 0.86, { r: 0.4 });
          b.em(-w * 0.34, h / 2, -d / 2 - 1.8, 0, () => b.movel('giro', (b) => { b.cilindro(branco, 0, 0, 0, 2.1, d + 3.6, 0.1, true); b.bloco(b.acervo.material('fosco', '#4e565a'), 0, d + 3.6, 0, 0.5, 0.01, 1.7); }), 90);
          for (const [x, z] of [[-w * 0.45, -d * 0.36], [-w * 0.45, d * 0.36], [w * 0.05, -d * 0.36], [w * 0.05, d * 0.36]] as const) { b.cilindro(mat.lata(b), x, h, z, 0.9, 0.14, 0.05); b.bloco(b.acervo.material('fosco', '#4e565a'), x, h + 0.142, z, 0.6, 0.003, 0.12); }
          for (const q of [-1, 1]) b.bloco(b.acervo.material('metal', '#c98d4b'), w * 0.42, h / 2 + q * 0.9, -R * 0.55, 0.5, 0.1, 0.9);
        } else {
          b.em(-w / 2, h / 2, 0, 0, () => { b.torno(branco, 0, 0, [[0, 0], [0.01, R * 0.8], [0.12, R * 0.92], [w * 0.62, R * 0.92], [w * 0.66, R], [w * 0.92, R], [w * 0.95, R * 0.9]], false); b.torno(branco, 0, 0, [[w * 0.95, 0.7], [w * 1.12, 0.7], [w * 1.12, 0.45]], false); }, 0, -90);
          b.em(w * 0.3, h / 2, R * 0.8, 0, () => b.torno(branco, 0, 0, [[0, 0.75], [2.6, 0.75], [2.6, 0.5], [2, 0.45]], false), 90);
          for (let i = 0; i < 5; i++) b.em(0, h / 2, 0, 0, () => b.bloco(b.acervo.material('fosco', '#4a5358'), 0, R * 0.99, 0, 0.9, 0.05, 0.16), i * 14 - 28);
        }
        cabos(h / 2); break;
      }
      case 'servo': {
        const azul = b.acervo.material('brilhante', '#2159b8', 0.93), y = h * 0.74;
        b.bloco(azul, 0, 0, 0, w * 0.97, y, d * 0.98, { r: 0.14, chanfro: 0.05, fundo: true }); b.bloco(azul, 0, y * 0.72, 0, w * 1.42, 0.95, d * 0.98, { r: 0.2, chanfro: 0.04, fundo: true });
        for (const q of [-1, 1]) { b.cilindro(b.acervo.material('fosco', '#0f2850'), q * w * 0.62, y * 0.72 + 0.952, 0, 0.8, 0.004); }
        b.cilindro(azul, -w * 0.24, y, 0, d * 0.96, h * 0.13, 0.05); b.cilindro(azul, w * 0.02, y, 0, d * 0.5, h * 0.13, 0.05); b.cilindro(b.acervo.material('metal', '#d6b25a'), -w * 0.24, y + h * 0.13, 0, 1.85, 0.6);
        b.em(-w * 0.24, y + h * 0.13 + 0.45, 0, 0, () => b.movel('giro', (b) => { b.cilindro(branco, 0, 0, 0, 2.7, 0.62, 0.06); b.bloco(branco, 3, 0.12, 0, 7, 0.45, 1.45, { r: 0.72, chanfro: 0.06, fundo: true }); for (let i = 0; i < 5; i++) b.cilindro(b.acervo.material('fosco', '#7b8488'), 2.4 + i * 0.85, 0.572, 0, 0.34, 0.004); b.cilindro(mat.lata(b), 0, 0.62, 0, 1.1, 0.16, 0.05); }));
        b.em(0, y * 0.36, -d * 0.4905, 0, () => b.face(b.acervo.pintado('servo', w * 0.8, y * 0.5, 50, (t) => { t.fundo('#17191b', 0.35); t.texto(0, 0.7, 'SG90', 1.25); t.texto(0, -0.9, 'MICRO SERVO 9 g', 0.5); }), 0, 0, 0, w * 0.8, y * 0.5), -90);
        cabos(0.8); topo = h * 1.02; break;
      }
      case 'bateria': {
        const n = (v.celulas ?? '').startsWith('2') ? 2 : 1, prof = d / n, R = Math.min(prof * 0.44, h * 0.46);
        b.bloco(preto, 0, 0, 0, w, 0.5, d, { r: 0.2, fundo: true });
        for (const q of [-1, 1]) { b.bloco(preto, q * (w / 2 - 0.25), 0, 0, 0.5, h * 0.78, d, { chanfro: 0.06 }); b.bloco(preto, 0, 0, q * (d / 2 - 0.12), w, h * 0.42, 0.24, { chanfro: 0.05 }); }
        for (let k = 0; k < n; k++) {
          const z = (k - (n - 1) / 2) * prof, inv = k % 2 ? -1 : 1, comp = 65 * MM;
          b.em(-inv * comp / 2, R + 0.55, z, 0, () => {
            b.torno(b.acervo.material('brilhante', c.cor), 0, 0, [[0, R * 0.8], [0.08, R * 0.97], [0.2, R], [comp - 0.55, R], [comp - 0.42, R * 0.95], [comp - 0.32, R], [comp - 0.12, R], [comp, R * 0.88]]);
            b.cilindro(branco, 0, comp, 0, R * 1.5, 0.03); b.cilindro(mat.lata(b), 0, comp + 0.03, 0, R * 0.75, 0.42, 0.08);
          }, 0, inv * -90);
          b.em(0, 2 * R + 0.555, z, inv > 0 ? 0 : 180, () => b.face(b.acervo.pintado('celula', 15, 1.5, 40, (t) => { t.fundo(c.cor, 0.18); t.texto(-1, 0, '18650  3,7 V', 0.86); t.texto(6.4, 0, '+', 1.3); }), 0, 0.004, 0, 15, 1.1));
          for (const q of [-1, 1]) b.torno(mat.lata(b), q * (w / 2 - 0.75), z, [[0.6, 0.1], [h * 0.6, 0.1]], false);
        }
        cabos(1); topo = 2 * R + 0.8; break;
      }
      case 'fonte': {
        const corpo = b.acervo.material('fosco', '#202529');
        b.bloco(corpo, 0, 0, 0, w, h * 0.8, d, { r: 1, chanfro: 0.35, fundo: true });
        b.face(b.acervo.pintado(`fonte ${v.corrente ?? ''}`, w * 0.72, d * 0.66, 50, (t) => { t.fundo('#d9dedd', 0.6); t.texto(0, 1.9, 'FONTE CC', 0.95, { cor: '#22282b' }); t.texto(0, 0, `5 V  ${v.corrente ?? ''}`, 1.5, { cor: '#22282b' }); t.texto(0, -2, 'entrada 100 a 240 V~', 0.62, { cor: '#4a5458' }); }), 0, h * 0.8 + 0.004, 0, w * 0.72, d * 0.66, 0.2);
        for (const q of [-1, 1]) b.em(q * 3.7, h * 0.4, d / 2, 0, () => { b.cilindro(corpo, 0, 0, 0, 2.2, 0.5); b.cilindro(mat.lata(b), 0, 0.5, 0, 1.85, 7, 0.25); }, 90);
        b.em(0, h * 0.3, -d / 2 + 0.1, 0, () => b.torno(preto, 0, 0, [[0, 1.2], [0.6, 1.1], [1.1, 0.8]]), -90);
        cabos(h * 0.3, -d / 2 - 1); topo = h * 0.85; break;
      }
      case 'rele':
        deitado({ cor: '#1c4f96', borne: '#2467b8', silk: (t) => { t.furo(-w / 2 + 0.9, -d / 2 + 0.9, 0.5); t.furo(w / 2 - 0.9, -d / 2 + 0.9, 0.5); t.texto(0, d / 2 - 3.6, 'NA   COM   NF', 0.5); },
          pecas: () => {
            b.bloco(b.acervo.material('plastico', '#1f63c0'), 0, 0, d * 0.09, 6.1, 6, 7.5, { r: 0.12, chanfro: 0.12 });
            b.face(b.acervo.pintado('rele', 5.6, 7, 60, (t) => { t.fundo('#1f63c0', 0.42); t.contorno(0, 0, 5.3, 6.7, '#dfe8f2', 0.06); t.texto(0, 2.1, 'RELÉ 5 V CC', 0.66); t.texto(0, 0.4, '10 A  250 V~', 0.6); t.texto(0, -0.8, '10 A  30 V CC', 0.6); t.texto(0, -2.3, 'SPDT', 0.6); }), 0, 6.004, d * 0.09, 5.6, 7);
            chip(b, [-2.2, 0, -d * 0.22], 1.8, 1.8, { pernas: 2, h: 0.95, texto: 'OPTO' }); ledSmd(b, [3, 0, -d * 0.24], '#d8342c'); ledSmd(b, [4, 0, -d * 0.24], '#2f9e55'); passivos(b, [[0.6, -d * 0.22], [1.4, -d * 0.22], [2.2, -d * 0.22]]); chip(b, [0.8, 0, -d * 0.3], 1.1, 0.5, { pernas: 3, h: 0.4 }); b.marca('luz', 3, 0.3, -d * 0.24);
          } }, 1.6); topo = 7.8; break;
      case 'lcd':
        deitado({ cor: '#1f6a3f', silk: (t) => { furos4(t, l, 0.55); for (let i = 0; i < 16; i++) t.ilha(-w / 2 + 3 + i, d / 2 - 0.65, 0.32); },
          pecas: () => {
            b.corpo(mat.preto(b), 0, -d * 0.02, w * 0.9, d * 0.68, 0.1, [[0, 0], [2.5, 0], [2.7, 0.2], [2.7, 1.5], [2.5, 1.65]], { topo: false });
            b.face(b.acervo.pintado(`lcd ${p.id}`, w * 0.9 - 3.3, d * 0.68 - 3.3, 60, (t) => { t.fundo('#93ad22', 0.12); const [W, D] = [w * 0.9 - 3.3, d * 0.68 - 3.3], a = (W - 1.2) / 16; for (let i = 0; i < 16; i++) for (const q of [-1, 1]) t.ret((i - 7.5) * a, q * D * 0.21, a * 0.82, D * 0.35, '#879f1c', 0, 0.12); }), 0, 2.5, -d * 0.02, w * 0.9 - 3.3, d * 0.68 - 3.3);
            b.face(b.acervo.material('vidro', '#ffffff', 0.1), 0, 2.62, -d * 0.02, w * 0.9 - 3, d * 0.68 - 3);
          } }, 3.2); b.bloco(b.acervo.material('borda', '#17191c'), 0, 1.6, -d * 0.1, 16, 0.5, 7.2); topo = 6; break;
      case 'pir':
        deitado({ cor: '#1f7a48', silk: (t) => { t.furo(-w / 2 + 1.1, 0, 0.55); t.furo(w / 2 - 1.1, 0, 0.55); },
          pecas: () => {
            const lente = b.acervo.material('plastico', '#f3f4f0'), D = Math.min(w * 0.72, d * 0.96); b.bloco(lente, 0, 0, 0, D, 0.55, D, { r: 0.4, chanfro: 0.05 }); b.cilindro(lente, 0, 0.55, 0, D * 0.94, 0.9); b.cupula(lente, 0, 1.45, 0, D * 0.94, D * 0.44);
            // Facetas da lente de Fresnel.
            const risco = b.acervo.material('fosco', '#d3d8d5'), R = D * 0.47, no = (a: number, f: number): [number, number, number] => [Math.cos(a) * Math.cos(f) * R * 1.003, 1.45 + Math.sin(f) * D * 0.4415, Math.sin(a) * Math.cos(f) * R * 1.003];
            for (const f of [0.32, 0.72, 1.12]) b.tubo(risco, Array.from({ length: 41 }, (_, i) => no((i / 40) * 2 * Math.PI, f)), 0.035, 4);
            for (let i = 0; i < 12; i++) b.tubo(risco, Array.from({ length: 9 }, (_, k) => no((i / 12) * 2 * Math.PI + (k > 4 ? 0 : 0), 0.02 + (k / 8) * 1.1)), 0.03, 4);
          } }, 2.6, true); for (const q of [-1, 1]) trimpotVirado(b, q * 2.6, 2, d / 2 - 1.2); topo = 2.6 + 1.45 + d * 0.43; break;
      case 'sonda': {
        const y = 0.75, corpo = b.acervo.material('borda', '#22282b');
        // Haste com a ponta em bico, voltada para longe dos pinos.
        b.bloco(corpo, 0, y - 0.6, -d * 0.04, w, 0.6, d * 0.92, { r: 0.35, fundo: true });
        b.face(b.acervo.pintado('sonda', w, d * 0.92, 40, (t) => { const D = d * 0.92; t.fundo('#15181a', 0.32); t.ret(0, D * 0.13, w * 0.8, D * 0.66, '#202528', 0, 0.3); for (const q of [-1, 1]) t.ret(q * w * 0.2, D * 0.13, w * 0.3, D * 0.62, '#2b3236', 0, 0.3); t.ret(0, -D * 0.215, w * 0.96, 0.14, '#f2f5f4'); t.texto(0, D * 0.13, 'SENSOR CAPACITIVO DE UMIDADE', 0.8, { graus: 90 }); }), 0, y + 0.002, -d * 0.04, w, d * 0.92, 0.35);
        const zc = -d * 0.33; chip(b, [0, y, zc], 2, 1.55, { pernas: 4, texto: '555', h: 0.55 }); passivos2(b, y, [[-2.7, zc], [2.7, zc, 'c'], [2.7, zc + 1.4], [-2.7, zc + 1.4, 'c'], [0, zc + 2.2]]);
        const larg = 3.6; b.corpo(branco, 0, -d / 2 + 1.5, larg, 2.3, 0.05, [[y, 0], [y + 2.2, 0], [y + 2.2, 0.22], [y + 0.7, 0.3]]);
        for (const q of sinais) { pino(b, q.x * 0.72, y, -d / 2 + 1.5, 1.8, mat.lata(b)); anc(q.pino, q.x * 0.72, y + 1.5, -d / 2 + 1.5, [0, 1, 0], 'pino'); } topo = 3; break;
      }
      case 'fita-led': {
        const n = Math.min(16, Number.parseInt(v.quantidade ?? '8', 10) || 8);
        pcb(b, 'fita', w, d, '#e9edec', 0.62, (t) => { for (let i = 0; i < n; i++) { t.ret((i - (n - 1) / 2) * (w / n) + w / n / 2, 0.9, 0.5, 0.5, '#d9b061', 1, 0.3); t.ret((i - (n - 1) / 2) * (w / n) + w / n / 2, -0.9, 0.5, 0.5, '#d9b061', 1, 0.3); } }, 0.1);
        for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * (w / n), a = Math.min(1.97, w / n - 0.6); b.corpo(branco, x, 0, a, a, 0.08, [[0.62, 0], [1.2, 0], [1.2, 0.16], [1.02, 0.26]], { topo: false }); b.cilindro(b.acervo.material('lente', '#efe3b0'), x, 1.02, 0, a * 0.72, 0.03); b.marca(`luz ${i}`, x, 1.3, 0); b.bloco(mat.chip(b), x + 0.1, 1.05, 0, 0.22, 0.02, 0.35); for (const q of [-1, 1]) for (const r of [-1, 1]) b.bloco(mat.solda(b), x + q * a * 0.52, 0.62, r * a * 0.28, 0.2, 0.14, 0.34, { chanfro: 0.04 }); smd(b, [x + w / n / 2, 0.62, 0], 'c', 90, 0.8); }
        for (const q of sinais) solda(b, [q.x, 0.62, -d / 2 + 0.45], 0.36); cabos(0.75, -d / 2 + 0.45); topo = 1.6; break;
      }
      default: { const m = MODULOS[c.id] ?? GENERICO(c); deitado(m, 1.5); topo = Math.max(h, c.id === 'l298n' ? 11.2 : c.id === 'mq2' ? 7.4 : 3); }
    }
  });
  return { topo: mesa + topo, ancoras };
}
const passivos2 = (b: Molde, y: number, pts: Parameters<typeof passivos>[1]) => b.em(0, y, 0, 0, () => passivos(b, pts));
function trimpotVirado(b: Molde, x: number, y: number, z: number) { b.em(x, y, z, 0, () => { b.cilindro(b.acervo.material('plastico', '#e0701f'), 0, -1.4, 0, 1.9, 1.4, 0.05, true); }); }

/** Peças com os terminais nos furos da protoboard. O topo dela fica em y = 0. */
function encaixada(b: Molde, p: PecaMontada, c: Componente, v: Record<string, string>, cx: number, cz: number, w: number, d: number, h: number): Construida {
  const furos = p.pernas.filter((q) => q.furo), bornes = p.pernas.filter((q) => !q.furo), ancoras = new Map<string, Ancora>(), estanho = mat.solda(b), fundo = -1.9;
  const reta = (x: number, z: number, y: number, m = estanho) => b.tubo(m, [[x, fundo, z], [x, y, z]], 0.1, 8);

  if (c.fisico!.encaixe === 'flexivel') {
    const [q, r] = furos as [PecaMontada['pernas'][number], PecaMontada['pernas'][number]], deitado = q.x !== r.x, vao = Math.max(Math.abs(q.x - r.x), Math.abs(q.y - r.y));
    const [mx, mz] = [(q.x + r.x) / 2, -(q.y + r.y) / 2], comp = w, R = 0.47, y = 0.62, meio = vao / 2;
    // O corpo é torneado ao longo do eixo, do primeiro para o segundo terminal.
    const sentido = deitado ? (r.x > q.x ? 0 : 180) : r.y > q.y ? 90 : -90;
    b.em(mx, 0, mz, sentido, () => {
      const curva: [number, number, number][] = [[-meio, fundo, 0], [-meio, y - 0.35, 0], [-meio + 0.1, y - 0.1, 0], [-meio + 0.35, y, 0], [0, y, 0], [meio - 0.35, y, 0], [meio - 0.1, y - 0.1, 0], [meio, y - 0.35, 0], [meio, fundo, 0]];
      b.tubo(estanho, curva, 0.1, 8);
      b.em(-comp / 2, y, 0, 0, () => {
        const m = b.acervo.material(c.forma === 'resistor' ? 'plastico' : 'brilhante', c.forma === 'resistor' ? '#d8bd8c' : '#1b1e20');
        if (c.forma === 'resistor') {
          b.torno(m, 0, 0, [[0, 0.12], [0.04, R * 0.72], [0.16, R], [comp * 0.2, R], [comp * 0.29, R * 0.82], [comp * 0.71, R * 0.82], [comp * 0.8, R], [comp - 0.16, R], [comp - 0.04, R * 0.72], [comp, 0.12]]);
          faixasResistor(v.valor ?? '')?.forEach((f, k) => { const t = [0.13, 0.37, 0.54, 0.86][k]! * comp, raio = (k === 0 || k === 3 ? R : R * 0.82) + 0.008; b.torno(b.acervo.material(f === 'ouro' || f === 'prata' ? 'escovado' : 'plastico', COR_FAIXA[f]), 0, 0, [[t - 0.11, raio], [t + 0.11, raio]], false); });
        } else {
          b.torno(m, 0, 0, [[0, R * 0.9], [0.05, R], [comp - 0.05, R], [comp, R * 0.9]]);
          const k = q.pino === 'K' ? 0.18 : 0.82; b.torno(b.acervo.material('plastico', '#cfd5d6'), 0, 0, [[comp * k - 0.16, R + 0.008], [comp * k + 0.16, R + 0.008]], false);
        }
      }, 0, -90);
    });
    return { topo: 1.2, ancoras };
  }

  /** Módulo em pé, com a face para a frente e a barra de pinos na base. */
  const emPe = (m: Modulo, alt: number) => {
    const frente = cz + 0.5, l: Local = { b, w, d: alt, c, v, sinais: furos.map((q) => ({ pino: q.pino, x: q.x - cx })), potencia: bornes.map((q) => ({ pino: q.pino, x: q.x - cx })) };
    b.em(cx, 0.06 + alt / 2, frente, 0, () => {
      modulo(l, m);
      for (const q of l.sinais) solda(b, [q.x, 0, -alt / 2 + 0.55], 0.34);
      if (bornes.length) borneParafuso(b, l.potencia.map((q) => q.x), 0, alt / 2 - 1.4, m.borne ?? '#2f8f55', 1, Math.min(1.95, w / bornes.length));
    }, -90);
    barraMacho(b, furos.map((q) => ({ x: q.x, z: cz })), 0, -2.3, 0.9);
    for (const q of bornes) ancoras.set(q.pino, { p: [q.x, 0.06 + alt, frente - 1], dir: [0, 1, 0], tipo: 'borne' });
    return 0.06 + alt;
  };
  let topo = 1 + h;
  const zf = cz - 0.02, cadaFuro = (y: number) => { for (const q of furos) reta(q.x, -q.y, y); };
  switch (c.forma) {
    case 'led': case 'led-rgb': {
      const rgb = c.forma === 'led-rgb', cor = rgb ? '#f2f5f3' : COR_LED[v.cor ?? ''] ?? c.cor, y = 1.5, R = w / 2, lente = b.acervo.material('lente', cor, rgb ? 0.62 : 0.72);
      // Os terminais se abrem até os furos.
      for (const [i, q] of furos.entries()) { const alvo = (i - (furos.length - 1) / 2) * (rgb ? 0.42 : 0.7), zq = -q.y; b.tubo(estanho, [[q.x, fundo, zq], [q.x, 0.35, zq], [cx + alvo, 1.1, cz], [cx + alvo, y + 0.9, cz]], 0.09, 8); }
      b.bloco(mat.lata(b), cx - 0.2, y + 0.8, cz, 0.5, 0.45, 0.22, { chanfro: 0.08 }); b.bloco(mat.lata(b), cx + 0.3, y + 0.8, cz, 0.16, 0.5, 0.2, { chanfro: 0.04 }); b.cilindro(b.acervo.material('lente', rgb ? '#fff4c8' : cor), cx - 0.2, y + 1.25, cz, 0.24, 0.05);
      const D = Array.from({ length: 8 }, (_, i): [number, number] => { const a = (i / 7) * (Math.PI / 2); return [y + h - R + Math.sin(a) * R, Math.cos(a) * R]; });
      b.torno(lente, cx, cz, [[y, R * 1.12], [y + 0.4, R * 1.12], [y + 0.42, R], ...D]); b.marca('luz', cx, y + h - R, cz); topo = y + h; break;
    }
    case 'buzzer': {
      const R = w / 2; cadaFuro(0.4); b.torno(b.acervo.material('plastico', '#16191b'), cx, cz, [[0.15, R], [0.15 + h - 0.12, R], [0.15 + h, R - 0.12], [0.15 + h, 0.62], [0.15 + h - 0.5, 0.52]], false);
      b.face(b.acervo.pintado('buzzer', R * 1.7, R * 1.7, 60, (t) => { t.fundo('#16191b', 0.4); t.circulo(0, 0, 0.5, '#050606', 0, 1); t.texto(-R * 0.52, 0, '+', 0.95); t.anel(0, 0, 0.62, '#2d3235', 0.08); }), cx, 0.153 + h, cz, R * 1.7, R * 1.7, R * 0.85); b.marca('som', cx, 0.3 + h, cz); topo = 0.2 + h; break;
    }
    case 'capacitor-eletrolitico': { cadaFuro(0.4); const menos = p.pernas.find((q) => q.pino === '-')!; eletrolitico(b, [cx, 0.1, cz], w, h, '#1f3f77', '#cdd9e6', menos.x > cx ? 0 : 180); topo = 0.1 + h; break; }
    case 'capacitor-ceramico': {
      const y = 1.1, m = b.acervo.material('brilhante', '#d9962f'), R = h / 2; for (const q of furos) b.tubo(estanho, [[q.x, fundo, -q.y], [q.x, y - 0.2, -q.y], [cx + (q.x - cx) * 0.6, y + 0.5, cz]], 0.09, 8);
      b.em(cx, y + R, cz + d * 0.32, 0, () => b.torno(m, 0, 0, [[0, R * 0.7], [0.1, R * 0.92], [d * 0.32, R], [d * 0.54, R * 0.92], [d * 0.64, R * 0.7]]), -90);
      b.em(cx, y + R, cz - d * 0.325, 0, () => b.face(b.acervo.pintado('ceramico', R * 1.2, R * 0.8, 90, (t) => { t.fundo('#d9962f', 0.2); t.texto(0, 0, '104', 0.55, { cor: '#4d3209' }); }), 0, 0, 0, R * 1.2, R * 0.8), -90); topo = y + h; break;
    }
    case 'ldr': {
      const y = 1.5, W = w; for (const q of furos) b.tubo(estanho, [[q.x, fundo, -q.y], [q.x, 0.5, -q.y], [cx + (q.x - cx) * 0.7, y, cz]], 0.09, 8);
      b.cilindro(b.acervo.material('brilhante', '#ead7b8'), cx, y, cz, W, 0.72, 0.06);
      b.face(b.acervo.pintado('ldr', W * 0.94, W * 0.94, 160, (t) => { t.fundo('#ead7b8', 0.12); t.circulo(0, 0, W * 0.43, '#cfa95f', 1, 0.35); const pts: [number, number][] = []; for (let i = 0; i < 7; i++) { const z = (i - 3) * 0.2, x = Math.sqrt(Math.max(0, (W * 0.36) ** 2 - z * z)); pts.push([i % 2 ? x : -x, z], [i % 2 ? -x : x, z]); } t.trilha(pts, 0.1, '#a5421f'); for (const s of [-1, 1]) t.circulo(s * W * 0.36, 0, 0.13, '#dfe3e4', 1, 0.25); }), cx, y + 0.722, cz, W * 0.94, W * 0.94, W * 0.47); topo = y + 0.9; break;
    }
    case 'botao': {
      const lado = w; for (const q of furos) b.tubo(mat.lata(b), [[q.x, fundo, -q.y], [q.x, 0.35, -q.y], [q.x, 0.55, -q.y + Math.sign(cz + q.y) * 0.3]], 0.13, 6);
      b.bloco(mat.preto(b), cx, 0.1, cz, lado, 1.05, lado, { r: 0.12, chanfro: 0.04 }); b.bloco(mat.escovado(b), cx, 1.15, cz, lado * 0.98, 0.16, lado * 0.98, { r: 0.1, chanfro: 0.04 });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.cilindro(mat.preto(b), cx + sx * lado * 0.36, 1.31, cz + sz * lado * 0.36, 0.34, 0.06, 0.03);
      b.cilindro(b.acervo.material('plastico', PRETO), cx, 1.31, cz, lado * 0.58, 0.62, 0.08); topo = 2; break;
    }
    case 'potenciometro': {
      cadaFuro(0.6); const R = w / 2, y = 0.5; for (const q of furos) b.bloco(mat.lata(b), q.x, 0.3, -q.y, 0.5, 0.9, 0.12);
      // Corpo em pé, com o eixo para a frente.
      b.em(cx, y + R, cz + 1, 0, () => {
        b.torno(mat.escovado(b), 0, 0, [[0, R * 0.9], [0.12, R * 0.96], [1.7, R * 0.96], [1.8, R * 0.9]]); b.cilindro(b.acervo.material('fosco', '#6b4a2a'), 0, 1.8, 0, R * 1.86, 0.35);
        b.torno(mat.lata(b), 0, 0, [[2.15, 1.5], [2.25, 1.5], [2.25, 1.38], [4, 1.38], [4.1, 1.25]], false); b.corpo(mat.escovado(b), 0, 0, 4, 4, 1.2, [[2.2, 0], [2.7, 0], [2.75, 0.08]], { passos: 2 });
        const knob = b.acervo.material('plastico', '#20262a'); b.torno(knob, 0, 0, [[4.2, 2.45], [4.6, 2.45], [6.6, 2.1], [6.75, 1.95]]); for (let i = 0; i < 24; i++) b.em(0, 0, 0, i * 15, () => b.bloco(knob, 2.2, 4.62, 0, 0.36, 1.85, 0.24)); b.cilindro(mat.lata(b), 0, 6.75, 0, 3.1, 0.03); b.bloco(mat.branco(b), 0, 6.782, 1.15, 0.22, 0.01, 1.3);
      }, -90);
      topo = y + 2 * R; break;
    }
    case 'to92': {
      const y = 1.4, m = b.acervo.material('fosco', '#24282b'); for (const [i, q] of furos.entries()) b.tubo(estanho, [[q.x, fundo, -q.y], [q.x, 0.5, -q.y], [cx + (i - 1) * 0.5, y, cz + 0.1]], 0.09, 8);
      b.cilindro(m, cx, y, cz + 0.36, w, h, 0.05); b.bloco(m, cx, y, zf - d * 0.24, w * 0.86, h, d * 0.42, { chanfro: 0.04 });
      b.em(cx, y + h / 2, zf - d * 0.452, 0, () => marca(b, 0, 0, 0, w * 0.76, h * 0.8, c.id === 'ds18b20' ? 'DS18\nB20' : c.id === 'transistor-2n2222' ? '2N\n2222' : c.nome.slice(0, 6), { ponto: false }), -90); topo = y + h; break;
    }
    case 'to220': {
      const y = 1.3, corpo = h * 0.6; for (const q of furos) { reta(q.x, -q.y, y); b.bloco(mat.lata(b), q.x, 0.9, -q.y, 0.5, 0.6, 0.2); }
      b.bloco(mat.chip(b), cx, y, cz, w, corpo, d * 0.86, { chanfro: 0.08 });
      const zt = cz + d * 0.36; b.bloco(mat.lata(b), cx, y + 0.1, zt, w, h - 0.1, 0.5, { chanfro: 0.05 });
      b.em(cx, y + h * 0.82, zt - 0.252, 0, () => b.cilindro(b.acervo.material('fosco', '#15181a'), 0, 0, 0, 1.45, 0.004), -90);
      b.em(cx, y + corpo * 0.55, cz - d * 0.432, 0, () => marca(b, 0, 0, 0, w * 0.86, corpo * 0.7, c.id === 'mosfet-irlz44n' ? 'IRLZ44N\nCANAL N' : c.nome.slice(0, 8), { ponto: false }), -90); topo = y + h; break;
    }
    case 'dht': {
      const y = 0.55, m = b.acervo.material('plastico', c.id === 'dht11' ? '#3f97cf' : '#eceeea'), escuro = b.acervo.material('fosco', c.id === 'dht11' ? '#123a54' : '#3a4043'), alt = h * 0.82; for (const q of furos) b.corpo(mat.lata(b), q.x, -q.y, 0.24, 0.12, 0, [[-2.2, 0], [y + 0.2, 0]]);
      b.bloco(m, cx, y, cz + 0.1, w, alt, d * 0.92, { r: 0.18, chanfro: 0.1, fundo: true });
      // Aba de fixação, com furo.
      b.bloco(m, cx, y + alt - 0.05, cz + d * 0.32, w, h - alt, d * 0.24, { chanfro: 0.08 }); b.em(cx, y + alt + (h - alt) * 0.48, cz + d * 0.198, 0, () => b.cilindro(escuro, 0, 0, 0, Math.min(1.3, (h - alt) * 0.7), 0.006), -90);
      // Grade: aberturas rebaixadas entre as travessas.
      const col = 4, lin = c.id === 'dht11' ? 5 : 7, frente = cz + 0.1 - d * 0.46, gw = w * 0.8, gh = alt * 0.74, y0 = y + alt * 0.16;
      b.bloco(escuro, cx, y0, frente - 0.002, gw, gh, 0.02);
      for (let i = 0; i <= col; i++) b.bloco(m, cx + (i / col - 0.5) * gw, y0, frente - 0.06, 0.2, gh, 0.16, { chanfro: 0.03 });
      for (let i = 0; i <= lin; i++) b.bloco(m, cx, y0 + (i / lin) * gh - 0.08, frente - 0.06, gw, 0.19, 0.16, { chanfro: 0.03, fundo: true });
      topo = y + h; break;
    }
    case 'ultrassom':
      topo = emPe({ cor: '#1c55a0', silk: (t, l) => { furos4(t, l, 0.35); t.texto(0, l.d * 0.36, c.nome.includes('SR04') || c.id === 'hc-sr04' ? 'HC-SR04' : '', 0.6); t.texto(-l.w * 0.44, -l.d * 0.24, 'T', 0.7); t.texto(l.w * 0.44, -l.d * 0.24, 'R', 0.7); },
        pecas: ({ d: alt }) => {
          for (const s of [-1, 1]) {
            const x = s * w * 0.29, z = alt * 0.02; b.torno(mat.escovado(b), x, z, [[0, 3.15], [4.5, 3.15], [4.62, 3.08], [4.62, 2.72], [4.3, 2.68]], false);
            // Tela sobre a cápsula: malha pintada, com furos escuros.
            b.face(b.acervo.pintado('tela', 5.4, 5.4, 90, (t) => { t.ret(0, 0, 5.4, 5.4, '#8f979b', 1, 0.42); for (let i = -14; i <= 14; i++) for (let j = -14; j <= 14; j++) t.circulo((i + (j % 2 ? 0.5 : 0)) * 0.27, j * 0.235, 0.095, '#0d0f10', 0, 0.9); }), x, 4.33, z, 5.36, 5.36, 2.68);
          }
          cristal(b, [0, 0, alt * 0.08], 1.5, 3.4, 0, 1.1);
        } }, h); break;
    case 'oled':
      topo = emPe({ cor: '#1b3f86', silk: (t, l) => furos4(t, l, 0.42, true), pecas: ({ d: alt }) => {
        const D = alt * 0.7, W = w * 0.985, z = alt * 0.02; b.bloco(b.acervo.material('vidro', '#0a0d0f'), 0, 0, z, W, 0.5, D, { chanfro: 0.03 }); b.face(b.acervo.pintado(`oled ${p.id}`, W, D, 50, (t) => { t.fundo('#0a0d0f', 0.05); t.ret(0, D * 0.09, W * 0.86, D * 0.66, '#101a24', 0, 0.05); t.ret(0, -D * 0.42, W * 0.36, D * 0.1, '#8d6a35', 0, 0.3); }), 0, 0.502, z, W, D);
        b.bloco(b.acervo.material('plastico', '#8a5a26'), 0, 0.02, -alt * 0.36, w * 0.36, 0.06, alt * 0.06);
      } }, h); break;
    default: topo = emPe(MODULOS[c.id] ?? GENERICO(c), h);
  }
  return { topo, ancoras };
}
