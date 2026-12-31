import type { Molde } from './estudio.ts';

// Peças pequenas, comuns a placas e módulos. Medidas em passos de 2,54 mm. "y" é a face onde a peça se apoia.

export const MM = 1 / 2.54;
export const PRETO = '#1b1e20', LATA = '#c3c9cc', OURO = '#e0b24f', BRANCO = '#eef1f1', PRATA = '#d5dadd';

export const mat = {
  lata: (b: Molde) => b.acervo.material('metal', LATA), escovado: (b: Molde) => b.acervo.material('escovado', '#b4babd'), solda: (b: Molde) => b.acervo.material('solda', PRATA),
  ouro: (b: Molde) => b.acervo.material('ouro', OURO), preto: (b: Molde) => b.acervo.material('plastico', PRETO), chip: (b: Molde) => b.acervo.material('fosco', '#22262a'),
  branco: (b: Molde) => b.acervo.material('plastico', BRANCO),
};
type Pt = [x: number, y: number, z: number];

/** Gota de solda em volta de um pino. */
export function solda(b: Molde, [x, y, z]: Pt, r = 0.3) {
  b.torno(mat.solda(b), x, z, [[y, r], [y + 0.05, r * 0.86], [y + 0.14, r * 0.56], [y + 0.26, r * 0.4], [y + 0.36, r * 0.36], [y + 0.4, r * 0.2]]);
}

/** Circuito integrado com terminais nos lados. "linhas" são os lados com pernas: 2 ou 4. */
export function chip(b: Molde, [x, y, z]: Pt, w: number, d: number, { h = 0.5, pernas = 8, linhas = 2, texto = '', giro = 0 }: { h?: number; pernas?: number; linhas?: 0 | 2 | 4; texto?: string; giro?: number } = {}) {
  b.em(x, y, z, giro, () => {
    b.bloco(mat.chip(b), 0, 0.05, 0, w, h - 0.05, d, { chanfro: 0.05 });
    if (texto) marca(b, 0, h + 0.004, 0, w * 0.94, d * 0.94, texto);
    if (!linhas) return;
    const lado = (comp: number, prof: number) => {
      const n = pernas, passo = (comp * 0.88) / n, larg = Math.min(0.17, passo * 0.5);
      for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
        const u = (i - (n - 1) / 2) * passo;
        b.bloco(mat.lata(b), u, h * 0.42, s * (prof / 2 + 0.05), larg, 0.06, 0.12); b.bloco(mat.lata(b), u, 0, s * (prof / 2 + 0.13), larg, h * 0.42 + 0.06, 0.06); b.bloco(mat.lata(b), u, 0, s * (prof / 2 + 0.22), larg, 0.05, 0.2);
      }
    };
    lado(w, d);
    if (linhas === 4) b.em(0, 0, 0, 90, () => lado(d, w));
  });
}

/** Marcação a laser na face de um chip. */
export function marca(b: Molde, x: number, y: number, z: number, w: number, d: number, texto: string, { fundo = '#25292d', cor = '#a9b0b4', ponto = true } = {}) {
  const linhas = texto.split('\n');
  const m = b.acervo.pintado(`marca ${texto} ${w.toFixed(2)} ${d.toFixed(2)} ${fundo}`, w, d, 90, (t) => {
    t.fundo(fundo, 0.72);
    const alto = Math.min(d / (linhas.length + 1), (w / Math.max(...linhas.map((l) => l.length))) * 1.35, 0.6);
    linhas.forEach((l, i) => t.texto(0, ((linhas.length - 1) / 2 - i) * alto * 1.35, l, alto * 0.72, { cor }));
    if (ponto) t.circulo(-w / 2 + Math.min(w, d) * 0.13, -d / 2 + Math.min(w, d) * 0.13, Math.min(w, d) * 0.05, '#3c4246', 0, 0.5);
  });
  b.face(m, x, y, z, w, d);
}

/** Resistor ou capacitor de superfície. */
export function smd(b: Molde, [x, y, z]: Pt, tipo: 'r' | 'c' | 't' = 'r', giro = 0, k = 1) {
  b.em(x, y, z, giro, () => {
    const [w, d, h] = tipo === 't' ? [1.3 * k, 0.7 * k, 0.6 * k] : [0.62 * k, 0.32 * k, (tipo === 'r' ? 0.16 : 0.3) * k];
    b.bloco(b.acervo.material(tipo === 'r' ? 'plastico' : 'fosco', tipo === 'r' ? '#17191b' : tipo === 't' ? '#d79a35' : '#b08a63'), 0, 0.02, 0, w * 0.64, h, d, { chanfro: 0.02 });
    for (const s of [-1, 1]) b.bloco(mat.solda(b), s * w * 0.41, 0, 0, w * 0.2, h + 0.03, d + 0.02, { chanfro: 0.03 });
  });
}

export function ledSmd(b: Molde, [x, y, z]: Pt, cor: string, giro = 0) {
  b.em(x, y, z, giro, () => { b.bloco(b.acervo.material('brilhante', cor), 0, 0.04, 0, 0.34, 0.2, 0.28, { chanfro: 0.04 }); for (const s of [-1, 1]) b.bloco(mat.solda(b), s * 0.24, 0, 0, 0.16, 0.1, 0.3); });
}

/** Botão de superfície, como BOOT e RST. */
export function botaoSmd(b: Molde, [x, y, z]: Pt, w: number, d: number, cor = PRETO) {
  b.bloco(mat.escovado(b), x, y, z, w, 0.42, d, { chanfro: 0.05 });
  for (const s of [-1, 1]) b.bloco(mat.solda(b), x + s * (w / 2 + 0.08), y, z, 0.2, 0.1, d * 0.6);
  b.bloco(b.acervo.material('plastico', cor), x, y + 0.42, z, w * 0.46, 0.24, d * 0.46, { r: Math.min(w, d) * 0.12, chanfro: 0.05 });
}

export function cristal(b: Molde, [x, y, z]: Pt, w = 4.4 * MM * 2.4, d = 1.7, giro = 0, h = 1.35) {
  b.em(x, y, z, giro, () => { b.corpo(mat.lata(b), 0, 0, w, d, d / 2, [[0, 0], [0.14, 0], [0.14, 0.13], [h - 0.12, 0.13], [h, 0.25]]); marca(b, 0, h + 0.004, 0, w * 0.62, d * 0.42, '16.000', { fundo: '#b9bfc2', cor: '#5d666b', ponto: false }); });
}

/** Conector USB com a boca voltada para -x. x é a borda da placa. */
export function usb(b: Molde, tipo: 'c' | 'micro' | 'mini' | 'b', [x, y, z]: Pt) {
  const [w, h, prof] = { c: [3.55, 1.26, 2.9], micro: [3.0, 1.05, 2.15], mini: [3.05, 1.55, 3.6], b: [4.75, 4.3, 6.4] }[tipo] as [number, number, number];
  const fora = tipo === 'b' ? 2.5 : 0.45, r = tipo === 'c' ? h / 2 - 0.02 : tipo === 'b' ? 0.18 : 0.26;
  // O corpo é erguido ao longo do eixo e depois deitado.
  b.em(x + prof - fora, y + h / 2 + 0.02, z, 0, () => {
    const lata = mat.lata(b), esp = tipo === 'b' ? 0.16 : 0.1;
    b.corpo(lata, 0, 0, h, w, r, [[0, 0.04], [0.04, 0], [prof, 0], [prof, esp], [prof - (tipo === 'b' ? 2.6 : 1.5), esp]], { topo: false, fundo: true, passos: 7 });
    b.corpo(mat.preto(b), 0, 0, h - 2 * esp, w - 2 * esp, Math.max(0, r - esp), [[prof - (tipo === 'b' ? 2.6 : 1.5) - 0.02, 0]], { passos: 7 });
    if (tipo === 'b') b.corpo(mat.branco(b), 0, 0, h * 0.42, w * 0.48, 0.1, [[prof - 2.6, 0], [prof - 0.5, 0]]);
    else b.corpo(tipo === 'c' ? mat.preto(b) : b.acervo.material('plastico', '#2b2f32'), tipo === 'c' ? 0 : -h * 0.14, 0, h * 0.2, w * (tipo === 'c' ? 0.68 : 0.6), 0.06, [[prof - 1.5, 0], [prof - 0.22, 0]]);
  }, 0, 90);
  // Garras soldadas na placa.
  if (tipo !== 'b') for (const s of [-1, 1]) for (const t of [0.3, 0.75]) b.bloco(mat.solda(b), x - fora + prof * t + 0.2, y, z + s * (w / 2 + 0.1), 0.55, 0.16, 0.3, { chanfro: 0.05 });
}

/** Módulo de rádio com blindagem e antena impressa, voltada para +x. */
export function moduloRadio(b: Molde, [x, y, z]: Pt, comp: number, larg: number, nome: string, pinos = 14) {
  const verde = b.acervo.material('borda', '#17191b'), antena = 6 * MM, lata = comp - antena - 0.45;
  b.bloco(verde, x, y, z, comp, 0.3, larg);
  b.face(b.acervo.pintado(`radio ${nome}`, comp, larg, 60, (t) => {
    t.fundo('#1a1d20', 0.4);
    // Antena em meandro, na ponta livre.
    const x0 = comp / 2 - antena + 0.3, passo = 0.62, pts: [number, number][] = [[x0 - 0.5, -larg / 2 + 0.8]];
    for (let i = 0, v = -larg / 2 + 0.8; v < larg / 2 - 0.7; i++, v += passo) pts.push([i % 2 ? x0 : x0 + 1.55, v], [i % 2 ? x0 : x0 + 1.55, v + passo]);
    t.trilha(pts, 0.2, '#8f7440');
    for (let i = 0; i < pinos; i++) for (const s of [-1, 1]) t.ret(-comp / 2 + 0.6 + (i * (comp - antena - 0.9)) / (pinos - 1), s * (larg / 2 - 0.16), 0.32, 0.32, '#dcb35d', 1, 0.3);
  }), x, y + 0.302, z, comp, larg);
  const cx = x - comp / 2 + 0.25 + lata / 2, [w, d] = [lata, larg - 0.95];
  b.corpo(mat.escovado(b), cx, z, w, d, 0.22, [[y + 0.3, 0], [y + 1.12, 0], [y + 1.2, 0.08]]);
  b.face(b.acervo.pintado(`lata ${nome}`, w - 0.3, d - 0.3, 70, (t) => {
    t.ret(0, 0, w, d, '#b4babd', 1, 0.44);
    const alto = Math.min(0.78, (d / nome.length) * 1.45);
    t.texto(-w * 0.2, 0, nome, alto, { cor: '#4a5156', graus: 90 });
    t.texto(-w * 0.02, 0, '2,4 GHz', alto * 0.62, { cor: '#5d656a', graus: 90 });
    // Quadro de identificação: um padrão qualquer, que não codifica nada.
    for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) if ((i * 7 + j * 5 + i * j * 3) % 4 < 2) t.ret(w * 0.2 + i * 0.13, (j - 4) * 0.13, 0.13, 0.13, '#565e63', 1, 0.6);
  }), cx, y + 1.203, z, w - 0.3, d - 0.3, 0.1);
}

/** Bloco plástico e pinos quadrados de uma barra, com os pinos para baixo. */
export function barraMacho(b: Molde, pinos: { x: number; z: number }[], y: number, fundo: number, topo: number) {
  for (const { x, z } of pinos) {
    b.bloco(mat.preto(b), x, y, z, 0.98, 0.96, 0.96, { r: 0.2, chanfro: 0.03, fundo: true });
    pino(b, x, fundo, z, topo - fundo);
  }
}
/** Pino quadrado com a ponta afinada embaixo. */
export function pino(b: Molde, x: number, y: number, z: number, h: number, m = mat.ouro(b)) { b.corpo(m, x, z, 0.25, 0.25, 0, [[y, 0.07], [y + 0.2, 0], [y + h - 0.12, 0], [y + h, 0.06]]); }
/** Pinos em ângulo reto, da placa em pé ou deitada para fora. z é a borda da placa e a barra avança para -z. */
export function barraDeitada(b: Molde, xs: number[], y: number, z: number, avanco: number) {
  for (const x of xs) {
    b.bloco(mat.preto(b), x, y, z - 0.35, 0.98, 0.96, 0.9, { chanfro: 0.04, fundo: true });
    b.em(x, y + 0.48, z + 0.2, 0, () => b.corpo(mat.ouro(b), 0, 0, 0.25, 0.25, 0, [[0, 0], [avanco, 0], [avanco + 0.2, 0.07]]), -90);
    b.bloco(mat.ouro(b), x, y - 0.35, z + 0.5, 0.25, 0.95, 0.25);
  }
}

export function borneParafuso(b: Molde, xs: number[], y: number, z: number, cor: string, boca: 1 | -1, passo = 1.9) {
  const m = b.acervo.material('plastico', cor), meio = (xs[0]! + xs.at(-1)!) / 2, w = Math.abs(xs.at(-1)! - xs[0]!) + passo;
  b.corpo(m, meio, z, w, 2.7, 0, [[y, 0], [y + 2.6, 0], [y + 3.4, 0.42]], { fundo: true });
  for (const x of xs) {
    b.cilindro(b.acervo.material('fosco', '#111416'), x, y + 3.402, z, passo * 0.66, 0.004);
    b.cilindro(mat.lata(b), x, y + 3.405, z, passo * 0.58, 0.08, 0.04);
    b.em(x, y + 3.49, z, 35, () => b.bloco(b.acervo.material('fosco', '#3a4044'), 0, 0, 0, passo * 0.5, 0.004, 0.14));
    b.bloco(b.acervo.material('fosco', '#0e1112'), x, y + 0.35, z + boca * 1.352, passo * 0.62, 1.25, 0.01, {});
    b.bloco(mat.lata(b), x, y + 0.4, z + boca * 1.36, passo * 0.5, 0.35, 0.02);
  }
}

export function eletrolitico(b: Molde, [x, y, z]: Pt, diam: number, h: number, cor: string, faixa: string, ladoFaixa = 0) {
  b.torno(b.acervo.material('brilhante', cor), x, z, [[y, diam / 2 - 0.08], [y + 0.12, diam / 2], [y + 0.3, diam / 2 - 0.07], [y + 0.5, diam / 2], [y + h - 0.12, diam / 2], [y + h, diam / 2 - 0.12]]);
  b.cilindro(mat.escovado(b), x, y + h - 0.02, z, diam - 0.36, 0.03);
  for (const g of [0, 90]) b.em(x, y + h + 0.012, z, g + 20, () => b.bloco(b.acervo.material('fosco', '#7d8589'), 0, 0, 0, diam * 0.6, 0.004, 0.05));
  // Faixa do polo negativo, acompanhando a curva.
  b.em(x, y + 0.5, z, ladoFaixa, () => { for (let i = -3; i <= 3; i++) b.em(0, 0, 0, i * 7, () => b.bloco(b.acervo.material('brilhante', faixa), diam / 2 - 0.02, 0, 0, 0.05, h - 0.75, diam * 0.065)); });
}

export function trimpot(b: Molde, [x, y, z]: Pt, cor = '#2467b8', lado = 2.4) {
  b.bloco(b.acervo.material('plastico', cor), x, y, z, lado, 1.7, lado, { chanfro: 0.06 });
  b.cilindro(b.acervo.material('plastico', '#f1f3f2'), x, y + 1.7, z, lado * 0.66, 0.14, 0.04);
  for (const g of [40, 130]) b.em(x, y + 1.845, z, g, () => b.bloco(b.acervo.material('fosco', '#8b9398'), 0, 0, 0, lado * 0.5, 0.004, 0.18));
}

/** Placa de circuito com face pintada. */
export function pcb(b: Molde, chave: string, w: number, d: number, cor: string, y: number, desenhar: Parameters<Molde['acervo']['pintado']>[4], r = 0.25, esp = 0.6) {
  const borda = b.acervo.material('borda', misturar(cor, '#b7a46a', 0.35));
  b.corpo(borda, 0, 0, w, d, r, [[y - esp, 0], [y, 0]], { topo: false });
  b.em(0, y - esp, 0, 0, () => b.face(b.acervo.material('plastico', cor), 0, 0, 0, w, d, r), 180);
  b.face(b.acervo.pintado(chave, w, d, 60, (t) => { t.fundo(cor); desenhar(t); }), 0, y, 0, w, d, r);
}

export function misturar(a: string, c: string, t: number): string {
  const v = (h: string) => [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16)), [p, q] = [v(a), v(c)];
  return `#${p.map((x, i) => Math.round(x + (q[i]! - x) * t).toString(16).padStart(2, '0')).join('')}`;
}
