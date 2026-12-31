/** Trajeto dos fios em 3D: escolhe a curva mais curta que não encosta nas peças. Unidade: um passo de 2,54 mm. */
export type P3 = readonly [number, number, number];
export interface Ponta { p: P3; /** Direção em que o fio sai. */ dir: P3 }

const LADO = 0.3, PASSO = 0.2, RAIO = 0.36;
const N = 2048, chave = (x: number, y: number, z: number) => (Math.round(x / LADO) + N / 2) * N * N + (Math.round(y / LADO) + N / 2) * N + (Math.round(z / LADO) + N / 2);
const dist = (a: P3, b: P3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const VIZINHOS = [[0, 0, 0], ...[RAIO, -RAIO].flatMap((r) => [[r, 0, 0], [0, r, 0], [0, 0, r]])] as [number, number, number][];

/** Espaço ocupado pela superfície das peças, em cubos pequenos. */
export class Ocupacao {
  private solido = new Set<number>();
  private fios = new Set<number>();
  private pisos: { x1: number; x2: number; z1: number; z2: number; y: number }[] = [];

  malha(posicoes: ArrayLike<number>, indices: ArrayLike<number>) {
    const v = (i: number): P3 => [posicoes[indices[i]! * 3]!, posicoes[indices[i]! * 3 + 1]!, posicoes[indices[i]! * 3 + 2]!];
    for (let t = 0; t + 2 < indices.length; t += 3) {
      const [a, b, c] = [v(t), v(t + 1), v(t + 2)], n = Math.max(1, Math.ceil(Math.max(dist(a, b), dist(a, c), dist(b, c)) / PASSO));
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) { const u = i / n, w = j / n, k = 1 - u - w; this.marcar(this.solido, a[0] * k + b[0] * u + c[0] * w, a[1] * k + b[1] * u + c[1] * w, a[2] * k + b[2] * u + c[2] * w); }
    }
  }
  /** Marca o cubo e os vizinhos, para já contar a espessura do fio. */
  private vistos = new Set<number>();
  private marcar(onde: Set<number>, x: number, y: number, z: number) {
    const k = chave(x, y, z); if (onde === this.solido) { if (this.vistos.has(k)) return; this.vistos.add(k); }
    for (const [a, b, c] of VIZINHOS) onde.add(chave(x + a, y + b, z + c));
  }
  /** Bloco cheio até a altura y, como a protoboard. */
  piso(x1: number, x2: number, z1: number, z2: number, y: number) { this.pisos.push({ x1, x2, z1, z2, y }); }
  ocupado([x, y, z]: P3) { return this.pisos.some((p) => x > p.x1 && x < p.x2 && z > p.z1 && z < p.z2 && y < p.y + 0.2) || this.solido.has(chave(x, y, z)); }
  temFio([x, y, z]: P3) { return this.fios.has(chave(x, y, z)); }
  guardarFio(pontos: P3[]) { for (const [x, y, z] of pontos) this.marcar(this.fios, x, y, z); }
}

const INCLINADAS = [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5], [0.35, 0.35], [-0.35, 0.35], [0.35, -0.35], [-0.35, -0.35]].map(([x, z]): P3 => [x!, 0.866, z!]);
const LADOS = [0, 1.5, -1.5, 3.5, -3.5, 6, -6, 9, -9, 13, -13], ALTURAS = [0, 2.5, 5, 8, 12, 17], AVANCOS = [0, 3, -3];
/** Jeitos de fazer a curva, do mais simples ao mais torto. Desvio custa mais que comprimento: sem obstáculo, vale a curva natural. */
const JEITOS = ALTURAS.flatMap((h1) => ALTURAS.flatMap((h2) => LADOS.flatMap((l1) => LADOS.flatMap((l2) => AVANCOS.map((av) => ({
  h1, h2, l1, l2, av, custo: (h1 + h2) * 0.4 + Math.abs(h1 - h2) * 0.1 + (Math.abs(l1) + Math.abs(l2)) * 0.4 + Math.abs(l1 - l2) * 0.12 + Math.abs(av) * 0.4,
})))))).sort((a, b) => a.custo - b.custo);

/** Curva entre as pontas. "vies" abre fios paralelos, e "chao" é a altura mínima da bancada. */
export function tracarFio(a: Ponta, z: Ponta, espaco: Ocupacao, chao: number, vies: number): P3[] {
  const d = dist(a.p, z.p), plano = Math.hypot(z.p[0] - a.p[0], z.p[2] - a.p[2]) || 1, ao = [(z.p[0] - a.p[0]) / plano, (z.p[2] - a.p[2]) / plano] as const;
  const sobe = Math.max(a.p[1], z.p[1]) + 1.5 + d * 0.17, abre = Math.min(1.8, d * 0.09) * vies;
  // Num furo colado a uma peça, o jumper sai inclinado para o lado livre.
  [a, z] = [a, z].map((q) => {
    if (q.dir[1] < 0.99) return q;
    const batidas = (dir: P3) => [0.7, 1, 1.4, 1.8, 2.3, 2.8].filter((k) => espaco.ocupado([q.p[0] + dir[0] * k, q.p[1] + dir[1] * k, q.p[2] + dir[2] * k])).length;
    return { p: q.p, dir: INCLINADAS.reduce((m, x) => (batidas(x) < batidas(m) ? x : m), q.dir) };
  }) as [Ponta, Ponta];
  const saida = (q: Ponta): P3 => [q.p[0] + q.dir[0] * 0.45, q.p[1] + q.dir[1] * 0.45, q.p[2] + q.dir[2] * 0.45];
  // De cada ponta o fio pode subir, abrir para um lado e avançar ou recuar.
  const puxa = (q: Ponta, sentido: number, h: number, l: number, av: number): P3 => {
    const lado = q.dir[1] > 0.5 ? l + abre : l, x = ao[1] * -lado + ao[0] * av * sentido, w = ao[0] * lado + ao[1] * av * sentido;
    if (q.dir[1] > 0.5) return [q.p[0] + q.dir[0] * 5 + x, sobe + h, q.p[2] + q.dir[2] * 5 + w];
    const f = 2.5 + d * 0.22;
    return [q.p[0] + q.dir[0] * f + x, q.p[1] + q.dir[1] * f + 0.6 + d * 0.06 + h, q.p[2] + q.dir[2] * f + w];
  };
  const [p0, p3] = [saida(a), saida(z)];
  const ponto = (c1: P3, c2: P3, t: number): P3 => { const u = 1 - t, [k0, k1, k2, k3] = [u ** 3, 3 * u * u * t, 3 * u * t * t, t ** 3], e = (i: 0 | 1 | 2) => p0[i] * k0 + c1[i] * k1 + c2[i] * k2 + p3[i] * k3; return [e(0), Math.max(e(1), chao + 0.25), e(2)]; };

  const reta = dist(p0, p3) * 0.25;
  let melhor: { c1: P3; c2: P3 } | null = null, menor = Infinity;
  for (const j of JEITOS) {
    // Nenhuma curva é menor que a reta: daqui em diante não há como melhorar.
    if (j.custo + reta >= menor) break;
    const c1 = puxa(a, 1, j.h1, j.l1, j.av), c2 = puxa(z, -1, j.h2, j.l2, j.av);
    // Estimativa grossa do comprimento, sempre menor que o real: descarta a maioria sem olhar as peças.
    let custo = j.custo, antes = p0;
    for (let i = 1; i <= 6; i++) { const q = ponto(c1, c2, i / 6); custo += dist(antes, q) * 0.25; antes = q; }
    if (custo >= menor) continue;
    custo = j.custo; antes = p0;
    // Passo menor que a parede das peças, para nenhuma escapar entre duas amostras.
    const n = Math.min(160, Math.max(24, Math.ceil((dist(p0, c1) + dist(c1, c2) + dist(c2, p3)) / 0.4)));
    for (let i = 1; i < n && custo < menor; i++) {
      const q = ponto(c1, c2, i / n), passo = dist(antes, q); antes = q;
      custo += passo * 0.25;
      // Junto às pontas o contato é o próprio encaixe.
      if (Math.min(dist(q, a.p), dist(q, z.p)) < 0.8) continue;
      if (espaco.ocupado(q)) custo += 60; else if (espaco.temFio(q)) custo += 1.5;
    }
    if (custo < menor) { menor = custo; melhor = { c1, c2 }; }
  }
  const { c1, c2 } = melhor!, curva = Array.from({ length: 41 }, (_, i) => ponto(c1, c2, i / 40));
  espaco.guardarFio(Array.from({ length: 121 }, (_, i) => ponto(c1, c2, i / 120)).filter((q) => Math.min(dist(q, a.p), dist(q, z.p)) > 1.2));
  return [a.p, ...curva, z.p];
}
