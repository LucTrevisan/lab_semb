/** Árvore de sólidos, em milímetros, com z para cima. É a mesma para o STL e para o OpenSCAD. */
export type Solido =
  | { t: 'caixa'; x: number; y: number; z: number; w: number; d: number; h: number; /** Raio dos cantos verticais. */ raio?: number }
  | { t: 'cilindro'; x: number; y: number; z: number; r: number; h: number; eixo: 'x' | 'y' | 'z' }
  /** Letras centradas em x e y, reduzidas para caber na largura. */
  | { t: 'texto'; texto: string; x: number; y: number; z: number; tamanho: number; larguraMax: number; h: number }
  | { t: 'uniao'; de: Solido[] }
  | { t: 'diferenca'; de: Solido; menos: Solido[] };
export type Contorno = [number, number][];
/** Contornos do texto com 1 mm de altura de maiúscula, a partir da origem. */
export type Letras = (texto: string) => { contornos: Contorno[]; largura: number; altura: number };

const n = (v: number) => String(Math.round(v * 1e3) / 1e3 || 0);
export function escalaDoTexto(s: Solido & { t: 'texto' }, l: ReturnType<Letras>) { return Math.min(s.tamanho / l.altura, l.largura ? s.larguraMax / l.largura : 1); }
export function paraScad(s: Solido, letras: Letras, recuo = ''): string {
  const dentro = `${recuo}  `, filhos = (l: Solido[]) => l.map((x) => paraScad(x, letras, dentro)).join('\n');
  switch (s.t) {
    case 'caixa': {
      if (!s.raio) return `${recuo}translate([${n(s.x)}, ${n(s.y)}, ${n(s.z)}]) cube([${n(s.w)}, ${n(s.d)}, ${n(s.h)}]);`;
      return `${recuo}translate([${n(s.x + s.raio)}, ${n(s.y + s.raio)}, ${n(s.z)}]) linear_extrude(${n(s.h)}) offset(r = ${n(s.raio)}) square([${n(s.w - 2 * s.raio)}, ${n(s.d - 2 * s.raio)}]);`;
    }
    case 'cilindro': return `${recuo}translate([${n(s.x)}, ${n(s.y)}, ${n(s.z)}]) ${s.eixo === 'x' ? 'rotate([0, 90, 0]) ' : s.eixo === 'y' ? 'rotate([-90, 0, 0]) ' : ''}cylinder(r = ${n(s.r)}, h = ${n(s.h)});`;
    case 'texto': {
      const l = letras(s.texto), e = escalaDoTexto(s, l);
      if (!l.contornos.length) return `${recuo}union() {}`;
      const pontos = l.contornos.flat(), caminhos: number[][] = [];
      let i = 0;
      for (const c of l.contornos) caminhos.push(c.map(() => i++));
      return `${recuo}// ${s.texto.replace(/[\r\n]/g, ' ')}\n${recuo}translate([${n(s.x - (l.largura * e) / 2)}, ${n(s.y - (l.altura * e) / 2)}, ${n(s.z)}]) scale([${e.toFixed(5)}, ${e.toFixed(5)}, 1]) linear_extrude(${n(s.h)}) polygon(points = [${pontos.map(([x, y]) => `[${n(x)}, ${n(y)}]`).join(', ')}], paths = ${JSON.stringify(caminhos)});`;
    }
    case 'uniao': return `${recuo}union() {\n${filhos(s.de)}\n${recuo}}`;
    case 'diferenca': return `${recuo}difference() {\n${filhos([s.de, ...s.menos])}\n${recuo}}`;
  }
}

/** STL binário, em milímetros. */
export function stlBinario(vertices: ArrayLike<number>, triangulos: ArrayLike<number>, porVertice = 3): Uint8Array<ArrayBuffer> {
  const total = triangulos.length / 3, b = new DataView(new ArrayBuffer(84 + total * 50)), v = (i: number, k: number) => vertices[triangulos[i]! * porVertice + k]!;
  [...'Lab IoT, medidas em mm'].forEach((c, i) => b.setUint8(i, c.charCodeAt(0)));
  b.setUint32(80, total, true);
  for (let t = 0; t < total; t++) {
    const o = 84 + t * 50, i = t * 3, a = [0, 1, 2].map((k) => v(i + 1, k) - v(i, k)), c = [0, 1, 2].map((k) => v(i + 2, k) - v(i, k));
    const nor = [a[1]! * c[2]! - a[2]! * c[1]!, a[2]! * c[0]! - a[0]! * c[2]!, a[0]! * c[1]! - a[1]! * c[0]!], m = Math.hypot(...nor) || 1;
    for (let k = 0; k < 3; k++) { b.setFloat32(o + k * 4, nor[k]! / m, true); for (let p = 0; p < 3; p++) b.setFloat32(o + 12 + p * 12 + k * 4, v(i + p, k), true); }
  }
  return new Uint8Array(b.buffer);
}
