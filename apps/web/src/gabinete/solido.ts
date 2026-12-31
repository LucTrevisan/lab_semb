import { escalaDoTexto, stlBinario, type Letras, type Solido } from '@openlab/core';
import type { Manifold, ManifoldToplevel } from 'manifold-3d';

export interface Malha { vertices: Float32Array; triangulos: Uint32Array; volumeMm3: number; tamanho: [number, number, number] }

/** Calcula o sólido com o Manifold, que garante uma superfície fechada, pronta para o fatiador. */
export function avaliar(m: ManifoldToplevel, s: Solido, letras: Letras): Manifold {
  const { Manifold: M, CrossSection: C } = m;
  switch (s.t) {
    case 'caixa': return (s.raio ? C.square([s.w - 2 * s.raio, s.d - 2 * s.raio]).offset(s.raio, 'Round', 2, 48).translate([s.raio, s.raio]).extrude(s.h) : M.cube([s.w, s.d, s.h])).translate([s.x, s.y, s.z]);
    case 'cilindro': { const c = M.cylinder(s.h, s.r, s.r, 48); return (s.eixo === 'x' ? c.rotate([0, 90, 0]) : s.eixo === 'y' ? c.rotate([-90, 0, 0]) : c).translate([s.x, s.y, s.z]); }
    case 'texto': {
      const l = letras(s.texto), e = escalaDoTexto(s, l);
      if (!l.contornos.length) return M.union([]);
      return new C(l.contornos).scale([e, e]).translate([s.x - (l.largura * e) / 2, s.y - (l.altura * e) / 2]).extrude(s.h).translate([0, 0, s.z]);
    }
    case 'uniao': return M.union(s.de.map((x) => avaliar(m, x, letras)));
    case 'diferenca': return M.difference([avaliar(m, s.de, letras), ...s.menos.map((x) => avaliar(m, x, letras))]);
  }
}
export function malhaDe(s: Manifold): Malha {
  const g = s.getMesh(), b = s.boundingBox(), n = g.numProp;
  const vertices = n === 3 ? Float32Array.from(g.vertProperties) : Float32Array.from({ length: g.numVert * 3 }, (_, i) => g.vertProperties[Math.floor(i / 3) * n + (i % 3)]!);
  return { vertices, triangulos: Uint32Array.from(g.triVerts), volumeMm3: s.volume(), tamanho: [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]] };
}
/** Peça apoiada na mesa. A tampa é virada, com a face de fora para baixo: assim não precisa de suportes. */
export function naMesa(s: Manifold, virar: boolean): Manifold {
  const v = virar ? s.rotate([180, 0, 0]) : s, b = v.boundingBox();
  return v.translate([-b.min[0], -b.min[1], -b.min[2]]);
}
export const paraStl = (m: Malha) => stlBinario(m.vertices, m.triangulos);
