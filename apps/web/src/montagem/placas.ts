import type { Placa } from '@openlab/core';
import type { Molde, Tinta } from './estudio.ts';
import { barraMacho, botaoSmd, chip, cristal, ledSmd, mat, MM, moduloRadio, pcb, pino, smd, solda, usb } from './pecinhas.ts';
import { construirUno } from './uno.ts';

// Placas controladoras, com a ponta USB em -x. L é o comprimento e W a largura.

export interface PinoLocal { id: string; x: number; z: number }
interface Contexto { b: Molde; L: number; W: number; /** Altura da face de cima. */ y: number; /** Posição em mm a partir da ponta USB e do centro. */ em: (mm: number, lado?: number) => [number, number, number] }

/** Componentes sobre a placa e serigrafia de cada modelo. Placas novas no catálogo usam o desenho genérico. */
const MODELOS: Record<string, { cor?: string; silk?: (t: Tinta, x: (mm: number) => number) => void; pecas: (c: Contexto) => void }> = {
  'esp32-devkit': {
    cor: '#17191c',
    silk: (t, x) => { t.texto(x(13.5), -4.6 * MM, 'EN', 0.42, { graus: 90 }); t.texto(x(13.5), 4.6 * MM, 'BOOT', 0.42, { graus: 90 }); },
    pecas: ({ b, em, y }) => {
      usb(b, 'micro', em(0)); moduloRadio(b, em(38.2), 25.5 * MM, 18 * MM, 'ESP32-WROOM-32');
      botaoSmd(b, em(4.2, -7.6), 1.5, 1.5); botaoSmd(b, em(4.2, 7.6), 1.5, 1.5);
      chip(b, em(11.2, 0.4), 1.95, 1.95, { linhas: 0, texto: 'USB\nUART', h: 0.36 });
      chip(b, em(18.6, 5.6), 2.5, 1.3, { pernas: 3, texto: '3V3', h: 0.62 }); b.bloco(mat.solda(b), em(18.6)[0], y, em(0, 5.6)[2] + 1, 1.2, 0.12, 0.5);
      ledSmd(b, em(9.5, -8), '#d8342c', 90); ledSmd(b, em(9.5, 8), '#2f6fd0', 90); smd(b, em(18.5, -6), 't');
      for (const [i, v] of [[15.6, -3], [15.6, -1.4], [15.6, 0.2], [15.6, 1.8], [8, -4.5], [8, 4.5], [22, -7.4], [22, 7.4]] as const) smd(b, em(i, v), i === 8 || i === 22 ? 'c' : 'r', 90);
    },
  },
  'esp32-c3-super-mini': {
    cor: '#17191c',
    silk: (t, x) => { t.texto(x(17), 0, 'C3', 0.62, { graus: 90 }); t.texto(x(9.5), -4.7 * MM, 'BOOT', 0.3); t.texto(x(9.5), 4.9 * MM, 'RST', 0.3); },
    pecas: ({ b, em }) => {
      usb(b, 'c', em(0)); chip(b, em(12.3, 0), 1.97, 1.97, { linhas: 0, texto: 'ESP32\nC3', giro: 45, h: 0.34 });
      botaoSmd(b, em(7.6, -5.4), 1.05, 0.85, '#d9dcdb'); botaoSmd(b, em(7.6, 5.4), 1.05, 0.85, '#d9dcdb');
      // Antena de cerâmica na ponta.
      const [x, y, z] = em(20.4, 0); b.bloco(b.acervo.material('brilhante', '#c8412f'), x, y, z, 0.7, 0.42, 2.5, { chanfro: 0.04 }); for (const s of [-1, 1]) b.bloco(mat.solda(b), x, y, z + s * 1.32, 0.72, 0.44, 0.24, { chanfro: 0.04 });
      b.bloco(mat.lata(b), em(16.2, -3.6)[0], y, em(0, -3.6)[2], 0.95, 0.28, 0.75, { chanfro: 0.04 });
      ledSmd(b, em(10.8, -4.6), '#d8342c'); ledSmd(b, em(10.8, 4.6), '#2f6fd0');
      for (const [i, v, g] of [[17, 3.4, 0], [15.4, 4.4, 0], [18.3, -1.2, 90], [18.3, 1.2, 90], [14, -4.6, 0]] as const) smd(b, em(i, v), g ? 'c' : 'r', g, 0.8);
    },
  },
  'esp32-s3-devkitc-1': {
    cor: '#17191c',
    silk: (t, x) => { t.texto(x(9), -9.4 * MM, 'UART', 0.4); t.texto(x(9), 9.4 * MM, 'USB', 0.4); t.texto(x(14), -3 * MM, 'RST', 0.4); t.texto(x(14), 3.2 * MM, 'BOOT', 0.4); },
    pecas: ({ b, em }) => {
      usb(b, 'c', em(0, -5.4)); usb(b, 'c', em(0, 5.4)); moduloRadio(b, em(49.5), 25.5 * MM, 18 * MM, 'ESP32-S3-WROOM-1', 15);
      botaoSmd(b, em(18.5, -5), 1.6, 1.3); botaoSmd(b, em(18.5, 5), 1.6, 1.3);
      chip(b, em(13, -6), 1.6, 1.6, { linhas: 0, texto: 'UART', h: 0.34 }); chip(b, em(26, -5.4), 2.5, 1.3, { pernas: 3, texto: '3V3', h: 0.6 });
      const [x, y, z] = em(26.5, 3); b.bloco(mat.branco(b), x, y, z, 1.95, 0.55, 1.95, { chanfro: 0.06 }); b.cilindro(b.acervo.material('lente', '#f6eecb', 0.9), x, y + 0.55, z, 1.55, 0.03);
      for (const [i, v] of [[13, 1.5], [13, 3], [13, 4.5], [22.6, 0], [22.6, -1.8], [31.5, 7], [31.5, -7]] as const) smd(b, em(i, v), i === 13 ? 'r' : 'c', 90);
      ledSmd(b, em(22.6, 7), '#d8342c', 90);
    },
  },
  'arduino-nano': {
    cor: '#0f5c72',
    silk: (t, x) => { t.texto(x(29.3), 5 * MM, 'L', 0.36); t.texto(x(35.5), 5 * MM, 'PWR', 0.36); for (const i of [0, 1, 2]) for (const v of [-1, 1]) t.ilha(x(43.2), (i - 1) + v * 0, 0.36); },
    pecas: ({ b, em, y }) => {
      usb(b, 'mini', em(0)); chip(b, em(20.5), 2.76, 2.76, { linhas: 4, pernas: 8, texto: 'ATMEGA\n328P', giro: 45, h: 0.42 });
      botaoSmd(b, em(30.6, 0), 1.3, 2); cristal(b, em(12.6, 3.6), 1.6, 0.8, 0, 0.45);
      (['#e6b800', '#e6b800', '#2f9e55', '#d8342c'] as const).forEach((c, i) => ledSmd(b, em(35.4, (i - 1.5) * 1.9), c, 90));
      for (const i of [-1, 0, 1]) for (const k of [40.4, 43]) { const [x, , z] = em(k, i * 2.54); b.bloco(mat.preto(b), x, y, z, 0.98, 0.95, 0.98, { r: 0.15, chanfro: 0.03 }); pino(b, x, y + 0.5, z, 2.6); }
      for (const [i, v] of [[12, -4], [13.6, -4], [28, 4.4], [28, -4.4], [33, 4.6], [33, -4.6]] as const) smd(b, em(i, v), i < 14 ? 'c' : 'r', 90);
    },
  },
  'raspberry-pi-pico': { cor: '#1f7a48', silk: (t, x) => silkPico(t, x), pecas: (c) => pico(c, false) },
  'raspberry-pi-pico-w': { cor: '#1f7a48', silk: (t, x) => silkPico(t, x), pecas: (c) => pico(c, true) },
};
function silkPico(t: Tinta, x: (mm: number) => number) {
  t.texto(x(13), 5.2 * MM, 'BOOTSEL', 0.34); t.texto(x(5.4), 7.4 * MM, 'LED', 0.34); t.texto(x(36.5), 0, 'RP2040', 0.6, { graus: 90 });
  for (const m of [2, 49]) for (const v of [-5.7, 5.7]) t.furo(x(m), v * MM, 0.42);
}
function pico({ b, em, y }: Contexto, semFio: boolean) {
  usb(b, 'micro', em(0)); chip(b, em(25), 2.76, 2.76, { linhas: 0, texto: 'RP2040\nB2', h: 0.36 }); botaoSmd(b, em(12.6, 1.6), 1.75, 1.35, '#f1f3f2');
  chip(b, em(18.4, 0.2), 1.25, 0.9, { linhas: 0, h: 0.26 }); smd(b, em(10, -5), 't', 90, 0.8); cristal(b, em(31, -3.6), 1.25, 1, 0, 0.34);
  ledSmd(b, em(5.4, 5.4), '#2f9e55', 90);
  if (semFio) { b.corpo(mat.escovado(b), em(41)[0], 0, 3.9, 3.7, 0.15, [[y, 0], [y + 0.62, 0], [y + 0.68, 0.06]]); }
  for (const [i, v] of [[19.6, 4.4], [21.4, 4.4], [28.8, 4.4], [30.6, 4.4], [19.6, -4.4], [21.4, -4.4], [28.6, -5], [15.8, -4.2], [33.6, 3.8]] as const) smd(b, em(i, v), 'c', 90, 0.8);
}
const GENERICA = ({ b, em, L }: Contexto) => { usb(b, 'c', em(0)); chip(b, em((L / MM) * 0.5), 2.8, 2.8, { linhas: 4, h: 0.42 }); botaoSmd(b, em((L / MM) * 0.25, 5), 1.2, 1.1); };

/** A face de cima fica em y. Encaixada: barras embaixo e solda em cima. Solta: pinos para cima. */
export function construirPlaca(b: Molde, placa: Placa, pinos: PinoLocal[], y: number, encaixada: boolean): number {
  if (placa.id === 'arduino-uno') return construirUno(b, placa, y);
  const L = placa.dimensoesMm.comprimento * MM, W = placa.dimensoesMm.largura * MM, modelo = MODELOS[placa.id];
  const x = (mm: number) => -L / 2 + mm * MM, em: Contexto['em'] = (mm, lado = 0) => [x(mm), y, lado * MM];
  pcb(b, `placa ${placa.id}`, L, W, modelo?.cor ?? placa.cor, y, (t) => {
    // Trilhas discretas sob o verniz, dos pinos para o centro.
    pinos.forEach((p, i) => { const s = Math.sign(p.z), meio = p.x * 0.55; if (i % 3 !== 1) t.trilha([[p.x, p.z], [p.x, p.z - s * 0.9], [meio + (p.x - meio) * 0.4, p.z - s * W * 0.2], [meio, s * W * 0.14]], 0.1); });
    modelo?.silk?.(t, x);
    for (const p of pinos) {
      t.ilha(p.x, p.z, 0.36);
      const s = Math.sign(p.z), rotulo = placa.pinos.find((q) => q.id === p.id)?.rotulo ?? '';
      t.texto(p.x, p.z - s * 0.56, rotulo.replace('ADC_VREF', 'VREF').replace('3V3_EN', 'EN'), 0.36, { graus: 90, alinha: s > 0 ? 'right' : 'left' });
    }
  }, 0.35);
  (modelo?.pecas ?? GENERICA)({ b, L, W, y, em });
  if (encaixada) { barraMacho(b, pinos, y - 0.6 - 0.96, -2.4, y + 0.3); for (const p of pinos) solda(b, [p.x, y, p.z]); }
  else for (const p of pinos) { pino(b, p.x, y, p.z, 1.6); solda(b, [p.x, y, p.z]); }
  return y + 1.6;
}
