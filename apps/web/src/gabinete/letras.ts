/// <reference path="./opentype.d.ts" />
import type { Contorno, Letras } from '@openlab/core';
import type { Font } from 'opentype.js';

/** Contornos das letras em segmentos de reta, com y para cima e base em zero. */
export function criarLetras(parse: (dados: ArrayBuffer) => Font, fonte: ArrayBuffer): Letras {
  const f: Font = parse(fonte);
  return (texto) => {
    const contornos: Contorno[] = [];
    let atual: Contorno = [], x0 = 0, y0 = 0;
    const T = 100, por = (x: number, y: number) => { atual.push([x, -y]); x0 = x; y0 = y; };
    // Nem todo contorno termina com "Z": ele também se fecha no começo do seguinte e no fim.
    const fechar = () => { if (atual.length > 2) { const [p, q] = [atual[0]!, atual.at(-1)!]; if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-6) atual.pop(); contornos.push(atual); } atual = []; };
    // Caracteres que a fonte não tem sairiam como quadrados.
    const limpo = [...texto.normalize('NFC')].filter((ch) => ch === ' ' || f.charToGlyphIndex(ch) > 0).join('');
    for (const c of f.getPath(limpo, 0, 0, T).commands) {
      if (c.type === 'M') { fechar(); por(c.x, c.y); }
      else if (c.type === 'L') por(c.x, c.y);
      else if (c.type === 'Q') { const [a, b] = [x0, y0]; for (let i = 1; i <= 5; i++) { const t = i / 5, u = 1 - t; por(u * u * a + 2 * u * t * c.x1 + t * t * c.x, u * u * b + 2 * u * t * c.y1 + t * t * c.y); } }
      else if (c.type === 'C') { const [a, b] = [x0, y0]; for (let i = 1; i <= 6; i++) { const t = i / 6, u = 1 - t; por(u ** 3 * a + 3 * u * u * t * c.x1 + 3 * u * t * t * c.x2 + t ** 3 * c.x, u ** 3 * b + 3 * u * u * t * c.y1 + 3 * u * t * t * c.y2 + t ** 3 * c.y); } }
      else fechar();
    }
    fechar();
    // Contornos externos no sentido anti-horário e furos no horário, como o Manifold espera.
    const area = (c: Contorno) => c.reduce((s, [x, y], i) => { const [a, b] = c[(i + 1) % c.length]!; return s + x * b - a * y; }, 0);
    if (contornos.reduce((s, c) => s + area(c), 0) < 0) for (const c of contornos) c.reverse();
    const xs = contornos.flat().map((p) => p[0]), min = Math.min(...xs), altura = T * 0.7;
    return contornos.length ? { contornos: contornos.map((c) => c.map(([x, y]) => [x - min, y])), largura: Math.max(...xs) - min, altura } : { contornos: [], largura: 0, altura };
  };
}
