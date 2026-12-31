import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { COLUNAS, furoExiste, LINHAS, xy } from '@openlab/core';
import { Molde } from './estudio.ts';
import type { Palco } from './palco.ts';

export const ALTURA_PB = 3.35;
const LARGURA = 64.8, FUNDO = 21.6, COR = '#e3e5df';

/** Protoboard de 830 pontos com furos de verdade: funil, paredes e fundo escuro. O tampo fica em y = 0. */
export function protoboard3d(palco: Palco, k: number, total: number): Mesh[] {
  const x0 = xy({ l: 'a', c: k * COLUNAS + 1 }).x, [ex, dx] = [x0 - 1.4, x0 - 1.4 + LARGURA], [tz, bz] = [-1.3, -1.3 + FUNDO];
  const p: number[] = [], n: number[] = [], uv: number[] = [], cores: number[] = [], ind: number[] = [];
  /** Quadrilátero com os cantos em volta (x, altura, linha), normal e tom de cada canto. */
  const quad = (v: [number, number, number][], normal: [number, number, number], tons: number[]) => {
    const i = p.length / 3;
    v.forEach(([x, y, l], j) => { p.push(x, y, -l); n.push(normal[0], normal[1], -normal[2]); uv.push((x - ex) / LARGURA, 1 - (l - tz) / FUNDO); const t = tons[j]!; cores.push(t, t, t, 1); });
    const a = [v[1]![0] - v[0]![0], v[1]![1] - v[0]![1], -(v[1]![2] - v[0]![2])], b = [v[2]![0] - v[0]![0], v[2]![1] - v[0]![1], -(v[2]![2] - v[0]![2])];
    const dot = (a[1]! * b[2]! - a[2]! * b[1]!) * normal[0] + (a[2]! * b[0]! - a[0]! * b[2]!) * normal[1] - (a[0]! * b[1]! - a[1]! * b[0]!) * normal[2];
    ind.push(...(dot > 0 ? [i, i + 2, i + 1, i, i + 3, i + 2] : [i, i + 1, i + 2, i, i + 2, i + 3]));
  };
  const plano = (xa: number, xb: number, la: number, lb: number, y = 0, tom = 1) => { if (xb - xa > 1e-6 && lb - la > 1e-6) quad([[xa, y, la], [xb, y, la], [xb, y, lb], [xa, y, lb]], [0, 1, 0], [tom, tom, tom, tom]); };
  const furos = new Map<number, number[]>();
  for (const l of LINHAS) { const y = xy({ l, c: 1 }).y; furos.set(y, Array.from({ length: COLUNAS }, (_, c) => k * COLUNAS + c + 1).filter((c) => furoExiste({ l, c }, total)).map((c) => xy({ l, c }).x)); }
  const A = 0.27, B = 0.19, FUNIL = -0.12, POCO = -1.3;
  let anterior = tz;
  for (let y = 0; y <= 19; y++) {
    const xs = furos.get(y); if (!xs?.length) continue;
    // Faixa lisa até esta linha. Entre "e" e "f" fica a canaleta central.
    const ate = y - 0.5;
    if (y === 11) { plano(ex, dx, anterior, 8.85); plano(ex, dx, 10.15, ate); plano(ex, dx, 8.85, 10.15, -0.95, 0.72); quad([[ex, 0, 8.85], [dx, 0, 8.85], [dx, -0.95, 8.85], [ex, -0.95, 8.85]], [0, 0, 1], [0.8, 0.8, 0.6, 0.6]); quad([[ex, 0, 10.15], [dx, 0, 10.15], [dx, -0.95, 10.15], [ex, -0.95, 10.15]], [0, 0, -1], [0.8, 0.8, 0.6, 0.6]); }
    else plano(ex, dx, anterior, ate);
    let x = ex;
    for (const c of xs) {
      plano(x, c - A, ate, y + 0.5); plano(c - A, c + A, ate, y - A); plano(c - A, c + A, y + A, y + 0.5); x = c + A;
      for (const [sx, sl] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const canto = (r: number, h: number, s: number): [number, number, number] => (sx ? [c + sx * r, h, y + s * r] : [c + s * r, h, y + sl * r]);
        quad([canto(A, 0, -1), canto(A, 0, 1), canto(B, FUNIL, 1), canto(B, FUNIL, -1)], [-sx * 0.8, 0.6, -sl * 0.8], [0.86, 0.86, 0.62, 0.62]);
        quad([canto(B, FUNIL, -1), canto(B, FUNIL, 1), canto(B, POCO, 1), canto(B, POCO, -1)], [-sx, 0, -sl], [0.3, 0.3, 0.02, 0.02]);
      }
      plano(c - B, c + B, y - B, y + B, POCO, 0.02);
    }
    plano(x, dx, ate, y + 0.5);
    anterior = y + 0.5;
  }
  plano(ex, dx, anterior, bz);
  const tampo = new Mesh(`Tampo da protoboard ${k + 1}`, palco.scene), v = new VertexData();
  v.positions = p; v.normals = n; v.uvs = uv; v.colors = cores; v.indices = ind; v.applyToMesh(tampo);
  const m = palco.acervo.pintado(`protoboard ${k}`, LARGURA, FUNDO, 60, (t) => {
    t.fundo(COR, 0.46);
    const X = (x: number) => x - (ex + dx) / 2, Z = (l: number) => (tz + bz) / 2 - l;
    for (const [y, cor] of [[-0.72, '#c9372d'], [1.72, '#2f5fc0'], [17.28, '#c9372d'], [19.72, '#2f5fc0']] as const) t.ret(X(x0 + 31), Z(y), 60.4, 0.12, cor, 0, 0.46);
    for (const y of [2.55, 16.45]) t.ret(0, Z(y), LARGURA, 0.05, '#c6cbc6', 0, 0.6);
    for (const [y, s, cor] of [[0, '+', '#c9372d'], [1, '−', '#2f5fc0'], [18, '+', '#c9372d'], [19, '−', '#2f5fc0']] as const) for (const x of [-0.6, 62.6]) t.texto(X(x0 + x), Z(y), s, 0.72, { cor });
    for (let c = 1; c <= COLUNAS; c++) if (c === 1 || c % 5 === 0) for (const y of [3.2, 15.8]) t.texto(X(x0 + c - 1), Z(y), String(c), 0.42, { cor: '#6d777b' });
    for (const l of 'abcdefghij') for (const x of [-0.85, 62.85]) t.texto(X(x0 + x), Z(xy({ l, c: 1 }).y), l, 0.46, { cor: '#6d777b' });
  });
  tampo.material = m;
  const b = new Molde(palco.acervo), corpo = palco.acervo.material('plastico', '#d9dcd5');
  b.corpo(corpo, x0 - 1.4 + LARGURA / 2, -(tz + bz) / 2, LARGURA, FUNDO, 0, [[-ALTURA_PB, 0], [0, 0]], { topo: false });
  // Encaixes laterais para unir duas protoboards.
  for (const s of [-1, 1]) for (const x of [-20, 20]) b.bloco(corpo, x0 - 1.4 + LARGURA / 2 + x, -ALTURA_PB + 0.3, -(tz + bz) / 2 - s * (FUNDO / 2 + 0.12), 1.6, 1.7, 0.3, { chanfro: 0.08 });
  const lados = b.concluir(`Protoboard ${k + 1}`).getChildMeshes(true) as Mesh[];
  // Material próprio, para ficar translúcida em "ver por dentro" sem afetar outras peças.
  for (const q of lados) q.material = (q.material as PBRMaterial).clone(`protoboard ${k} lados`);
  for (const q of [tampo, ...lados]) q.receiveShadows = true;
  return [tampo, ...lados];
}
