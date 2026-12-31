import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { RawCubeTexture } from '@babylonjs/core/Materials/Textures/rawCubeTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Constants } from '@babylonjs/core/Engines/constants';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { CubeMapToSphericalPolynomialTools } from '@babylonjs/core/Misc/HighDynamicRange/cubemapToSphericalPolynomial';
import { ToHalfFloat } from '@babylonjs/core/Misc/textureTools';
import type { Scene } from '@babylonjs/core/scene';

// Luz, materiais e formas do 3D. Tudo é calculado aqui: nenhuma imagem ou modelo vem de fora.

export const FONTE = '"Archivo Variable", sans-serif';
/** Metal e aspereza de cada acabamento. */
const ACABAMENTOS = {
  plastico: [0, 0.42], fosco: [0, 0.78], brilhante: [0, 0.16], silicone: [0, 0.5], borda: [0, 0.65], papel: [0, 0.9],
  metal: [1, 0.3], escovado: [1, 0.46], solda: [1, 0.24], ouro: [1, 0.28], lente: [0, 0.07], vidro: [0, 0.05],
} as const;
export type Acabamento = keyof typeof ACABAMENTOS;

/** Luz de estúdio: um teto claro, duas caixas de luz e um chão escuro. É o que os metais refletem. */
function radiancia(x: number, y: number, z: number): [number, number, number] {
  const suave = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  const base = y > 0 ? 0.62 + 0.25 * y : 0.62 - 0.3 * suave(0, 0.7, -y);
  let luz = 0;
  if (y > 0.1) {
    const u = x / y, v = z / y;
    // Caixa principal, acima e à esquerda, e uma faixa atrás.
    luz += 5.5 * suave(0.75, 0.6, Math.abs(u + 0.55)) * suave(0.55, 0.4, Math.abs(v - 0.1));
    luz += 2.6 * suave(0.28, 0.16, Math.abs(v - 1.5)) * suave(2.2, 1.8, Math.abs(u));
  }
  luz += 1.5 * suave(0.93, 0.97, x * 0.9 + y * 0.35 - z * 0.25);
  return [base * 0.97 + luz, base + luz, base * 1.05 + luz * 0.97];
}

export function iluminarEstudio(scene: Scene): BaseTexture {
  const n = 128;
  const direcao: ((a: number, b: number) => [number, number, number])[] = [
    (a, b) => [1, -b, -a], (a, b) => [-1, -b, a], (a, b) => [a, 1, b], (a, b) => [a, -1, -b], (a, b) => [a, -b, 1], (a, b) => [-a, -b, -1],
  ];
  const faces = direcao.map((d) => {
    const f = new Float32Array(n * n * 4);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const [x, y, z] = d((2 * (i + 0.5)) / n - 1, (2 * (j + 0.5)) / n - 1), k = Math.hypot(x, y, z);
      f.set([...radiancia(x / k, y / k, z / k), 1], (j * n + i) * 4);
    }
    return f;
  });
  const meia = faces.map((f) => Uint16Array.from(f, ToHalfFloat));
  const t = new RawCubeTexture(scene, meia, n, Constants.TEXTUREFORMAT_RGBA, Constants.TEXTURETYPE_HALF_FLOAT, true, false, Texture.TRILINEAR_SAMPLINGMODE);
  t.name = 'estudio'; t.gammaSpace = false;
  const [right, left, up, down, front, back] = faces as [Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array];
  t.sphericalPolynomial = CubeMapToSphericalPolynomialTools.ConvertCubeMapToSphericalPolynomial({ size: n, right, left, up, down, front, back, format: Constants.TEXTUREFORMAT_RGBA, type: Constants.TEXTURETYPE_FLOAT, gammaSpace: false });
  scene.environmentTexture = t;
  scene.environmentIntensity = 0.62;
  scene.imageProcessingConfiguration.toneMappingEnabled = true;
  scene.imageProcessingConfiguration.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_KHR_PBR_NEUTRAL;
  return t;
}

/** Desenha a face de uma placa ou etiqueta em medidas da peça, com x para a direita e z para cima. */
export class Tinta {
  readonly cor: CanvasRenderingContext2D;
  /** Verde: aspereza. Azul: metal. */
  readonly orm: CanvasRenderingContext2D;
  private e: number; private w: number; private d: number;
  constructor(cor: CanvasRenderingContext2D, orm: CanvasRenderingContext2D, e: number, w: number, d: number) { this.cor = cor; this.orm = orm; this.e = e; this.w = w; this.d = d; }
  private X(x: number) { return (x + this.w / 2) * this.e; }
  private Y(z: number) { return (this.d / 2 - z) * this.e; }
  private orme(metal: number, aspero: number) { return `rgb(255,${Math.round(aspero * 255)},${Math.round(metal * 255)})`; }
  fundo(cor: string, aspero = 0.34) { this.ret(0, 0, this.w, this.d, cor, 0, aspero); }
  ret(x: number, z: number, w: number, d: number, cor: string, metal = 0, aspero = 0.5) {
    for (const [c, f] of [[this.cor, cor], [this.orm, this.orme(metal, aspero)]] as const) { c.fillStyle = f; c.fillRect(this.X(x - w / 2), this.Y(z + d / 2), w * this.e, d * this.e); }
  }
  contorno(x: number, z: number, w: number, d: number, cor = '#f2f5f4', esp = 0.07) { this.cor.strokeStyle = cor; this.cor.lineWidth = esp * this.e; this.cor.strokeRect(this.X(x - w / 2), this.Y(z + d / 2), w * this.e, d * this.e); }
  circulo(x: number, z: number, r: number, cor: string, metal = 0, aspero = 0.5) {
    for (const [c, f] of [[this.cor, cor], [this.orm, this.orme(metal, aspero)]] as const) { c.fillStyle = f; c.beginPath(); c.arc(this.X(x), this.Y(z), r * this.e, 0, 7); c.fill(); }
  }
  anel(x: number, z: number, r: number, cor: string, esp = 0.07) { this.cor.strokeStyle = cor; this.cor.lineWidth = esp * this.e; this.cor.beginPath(); this.cor.arc(this.X(x), this.Y(z), r * this.e, 0, 7); this.cor.stroke(); }
  /** Ilha dourada com furo. */
  ilha(x: number, z: number, r = 0.34, furo = 0.17) { this.circulo(x, z, r, '#e2b65c', 1, 0.3); if (furo) this.circulo(x, z, furo, '#16191b', 0, 0.9); }
  /** Furo de fixação. */
  furo(x: number, z: number, r = 0.6, cor = '#5d6b72') { this.circulo(x, z, r + 0.22, '#e2b65c', 1, 0.3); this.circulo(x, z, r, cor, 0, 0.9); }
  /** Cobre sob o verniz: só um tom mais claro. */
  trilha(pontos: [number, number][], esp = 0.14, cor = 'rgba(255,255,255,0.1)') {
    const c = this.cor; c.strokeStyle = cor; c.lineWidth = esp * this.e; c.lineJoin = 'round'; c.lineCap = 'round'; c.beginPath();
    pontos.forEach(([x, z], i) => (i ? c.lineTo(this.X(x), this.Y(z)) : c.moveTo(this.X(x), this.Y(z)))); c.stroke();
  }
  texto(x: number, z: number, t: string, altura: number, { cor = '#f2f5f4', graus = 0, alinha = 'center', peso = 600 }: { cor?: string; graus?: number; alinha?: CanvasTextAlign; peso?: number } = {}) {
    const c = this.cor; c.save(); c.translate(this.X(x), this.Y(z)); c.rotate((-graus * Math.PI) / 180);
    c.fillStyle = cor; c.font = `${peso} ${altura * this.e * 1.35}px ${FONTE}`; c.textAlign = alinha; c.textBaseline = 'middle'; c.fillText(t, 0, altura * this.e * 0.06); c.restore();
  }
}

/** Guarda os materiais da cena, para que peças iguais usem o mesmo. */
export class Acervo {
  readonly scene: Scene;
  private feitos = new Map<string, PBRMaterial>();
  constructor(scene: Scene) { this.scene = scene; }

  material(acab: Acabamento, cor: string, alfa = 1): PBRMaterial {
    const nome = `${acab} ${cor}${alfa === 1 ? '' : ` ${alfa}`}`;
    let m = this.feitos.get(nome);
    if (!m) {
      const [metal, aspero] = ACABAMENTOS[acab];
      m = this.novo(nome, metal, aspero); m.albedoColor = Color3.FromHexString(cor).toLinearSpace(); m.alpha = alfa;
      if (alfa < 1) { m.backFaceCulling = true; m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND; }
    }
    return m;
  }
  private novo(nome: string, metal: number, aspero: number) {
    const m = new PBRMaterial(nome, this.scene); m.metallic = metal; m.roughness = aspero; this.feitos.set(nome, m); return m;
  }
  /** Material com desenho próprio. A chave identifica o desenho. */
  pintado(chave: string, w: number, d: number, pontosPorPasso: number, desenhar: (t: Tinta) => void): PBRMaterial {
    let m = this.feitos.get(chave);
    if (!m) {
      const e = Math.min(pontosPorPasso, 2048 / Math.max(w, d)), tam = { width: Math.max(8, Math.round(w * e)), height: Math.max(8, Math.round(d * e)) };
      const [cor, orm] = ['cor', 'orm'].map((s) => new DynamicTexture(`${chave} ${s}`, tam, this.scene, true)) as [DynamicTexture, DynamicTexture];
      desenhar(new Tinta(cor.getContext() as CanvasRenderingContext2D, orm.getContext() as CanvasRenderingContext2D, e, w, d));
      for (const t of [cor, orm]) { t.update(); t.anisotropicFilteringLevel = 8; t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE; }
      orm.gammaSpace = false;
      m = this.novo(chave, 1, 1); m.albedoTexture = cor; m.metallicTexture = orm;
      m.useRoughnessFromMetallicTextureAlpha = false; m.useRoughnessFromMetallicTextureGreen = true; m.useMetallnessFromMetallicTextureBlue = true;
    }
    return m;
  }
}

interface Lote { material: PBRMaterial; p: number[]; n: number[]; uv: number[]; i: number[] }
/** Altura e recuo de um contorno. Vários em sequência formam o corpo. */
export type Anel = [y: number, recuo: number];
type V3 = [number, number, number];

/** Contorno de um retângulo de cantos redondos, com a normal de cada ponto. */
export function contorno(w: number, d: number, r: number, passos: number): { x: number; z: number; nx: number; nz: number }[] {
  const raio = Math.max(0, Math.min(r, w / 2, d / 2)), n = r <= 0 ? 0 : passos;
  return [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]].flatMap(([sx, sz, q]) => Array.from({ length: n + 1 }, (_, i) => {
    const a = (q! + (n ? i / n : 0.5)) * (Math.PI / 2), [nx, nz] = [Math.cos(a), Math.sin(a)];
    return { x: sx! * (w / 2 - raio) + nx * raio, z: sz! * (d / 2 - raio) + nz * raio, nx, nz };
  }));
}

/** Monta uma peça com formas simples. As de mesmo material viram uma só malha. */
export class Molde {
  readonly acervo: Acervo;
  private lotes = new Map<string, Lote>();
  private base = Matrix.Identity();
  private marcas: [string, Matrix][] = []; private moveis: [TransformNode, Matrix][] = [];
  constructor(acervo: Acervo) { this.acervo = acervo; }

  /** Ponto com nome, como o lugar de uma luz. Vira um nó sem forma. */
  marca(nome: string, x: number, y: number, z: number) { this.marcas.push([nome, Matrix.Translation(x, y, z).multiply(this.base)]); }
  /** Parte que se move sozinha, desenhada em torno da própria origem. O nó com esse nome gira em y. */
  movel(nome: string, desenhar: (b: Molde) => void) { const m = new Molde(this.acervo); desenhar(m); this.moveis.push([m.concluir(nome), this.base]); }

  /** Desenha com outra origem e outro giro (em graus: primeiro em x, depois em y). */
  em(x: number, y: number, z: number, giroY: number, desenhar: () => void, giroX = 0, giroZ = 0) {
    const antes = this.base, g = Math.PI / 180;
    this.base = Matrix.RotationZ(giroZ * g).multiply(Matrix.RotationX(giroX * g)).multiply(Matrix.RotationY(giroY * g)).multiply(Matrix.Translation(x, y, z)).multiply(antes);
    desenhar(); this.base = antes;
  }
  private lote(m: PBRMaterial): Lote { let l = this.lotes.get(m.name); if (!l) { l = { material: m, p: [], n: [], uv: [], i: [] }; this.lotes.set(m.name, l); } return l; }
  private ponto(l: Lote, p: V3, n: V3, u = 0, v = 0): number {
    const a = Vector3.TransformCoordinatesFromFloatsToRef, b = Vector3.TransformNormalFromFloatsToRef, t = new Vector3();
    a(...p, this.base, t); l.p.push(t.x, t.y, t.z); b(...n, this.base, t); t.normalize(); l.n.push(t.x, t.y, t.z); l.uv.push(u, v);
    return l.p.length / 3 - 1;
  }
  /** Triângulo voltado para o lado da normal, no sentido que o Babylon espera. */
  private tri(l: Lote, a: number, b: number, c: number) {
    const P = (k: number) => new Vector3(l.p[k * 3]!, l.p[k * 3 + 1]!, l.p[k * 3 + 2]!), N = new Vector3(l.n[a * 3]! + l.n[b * 3]! + l.n[c * 3]!, l.n[a * 3 + 1]! + l.n[b * 3 + 1]! + l.n[c * 3 + 1]!, l.n[a * 3 + 2]! + l.n[b * 3 + 2]! + l.n[c * 3 + 2]!);
    const o = P(a), k = Vector3.Cross(P(b).subtract(o), P(c).subtract(o));
    if (k.lengthSquared() < 1e-14) return;
    if (Vector3.Dot(k, N) > 0) l.i.push(a, c, b); else l.i.push(a, b, c);
  }

  /** Corpo de contorno arredondado que segue os anéis, de baixo para cima. */
  corpo(m: PBRMaterial, x: number, z: number, w: number, d: number, r: number, aneis: Anel[], { liso = false, topo = true, fundo = false, passos = 0 }: { liso?: boolean; topo?: boolean; fundo?: boolean; passos?: number } = {}) {
    const l = this.lote(m), voltas = passos || (r > 1.2 ? 10 : r > 0.4 ? 6 : 3);
    const curvas = aneis.map(([, recuo]) => contorno(Math.max(0, w - 2 * recuo), Math.max(0, d - 2 * recuo), Math.max(r > 0 ? 1e-3 : 0, r - recuo), r > 0 ? voltas : 0));
    const inclina = (i: number): [number, number] => { const [a, b] = [aneis[i]!, aneis[i + 1]!], dy = b[0] - a[0], dr = b[1] - a[1], k = Math.hypot(dy, dr) || 1; return [dy / k, dr / k]; };
    for (let i = 0; i + 1 < aneis.length; i++) {
      const normal = (j: number): [number, number] => {
        if (!liso) return inclina(i);
        const [a, b] = [inclina(Math.max(0, j - 1)), inclina(Math.min(aneis.length - 2, j))], s = [a[0] + b[0], a[1] + b[1]], k = Math.hypot(...s) || 1;
        return [s[0]! / k, s[1]! / k];
      };
      const fila = (j: number) => { const [h, v] = normal(j); return curvas[j]!.map((c) => this.ponto(l, [x + c.x, aneis[j]![0], z + c.z], [c.nx * h, v, c.nz * h])); };
      const [a, b] = [fila(i), fila(i + 1)], n = a.length;
      for (let k = 0; k < n; k++) { const q = (k + 1) % n; this.tri(l, a[k]!, a[q]!, b[q]!); this.tri(l, a[k]!, b[q]!, b[k]!); }
    }
    const tampar = (j: number, ny: number) => {
      const c = curvas[j]!, y = aneis[j]![0], meio = this.ponto(l, [x, y, z], [0, ny, 0]), v = c.map((q) => this.ponto(l, [x + q.x, y, z + q.z], [0, ny, 0]));
      v.forEach((a, k) => this.tri(l, meio, a, v[(k + 1) % v.length]!));
    };
    if (topo) tampar(aneis.length - 1, 1);
    if (fundo) tampar(0, -1);
  }
  /** Bloco com as arestas de cima quebradas. y é a base. */
  bloco(m: PBRMaterial, x: number, y: number, z: number, w: number, h: number, d: number, { r = 0, chanfro = 0, fundo = false }: { r?: number; chanfro?: number; fundo?: boolean } = {}) {
    this.corpo(m, x, z, w, d, r, chanfro ? [[y, 0], [y + h - chanfro, 0], [y + h, chanfro]] : [[y, 0], [y + h, 0]], { fundo });
  }
  cilindro(m: PBRMaterial, x: number, y: number, z: number, diam: number, h: number, chanfro = 0, fundo = false) { this.bloco(m, x, y, z, diam, h, diam, { r: diam / 2, chanfro, fundo }); }
  /** Corpo torneado: cada anel traz a altura e o raio. */
  torno(m: PBRMaterial, x: number, z: number, perfil: [y: number, raio: number][], liso = true) {
    const R = Math.max(...perfil.map((p) => p[1]));
    this.corpo(m, x, z, 2 * R, 2 * R, R, perfil.map(([y, r]) => [y, R - r]), { liso, topo: perfil.at(-1)![1] > 0.01, passos: R > 1.2 ? 10 : 6 });
  }
  /** Meia esfera, achatada se a altura for menor que o raio. */
  cupula(m: PBRMaterial, x: number, y: number, z: number, diam: number, h: number) { this.torno(m, x, z, Array.from({ length: 9 }, (_, i): [number, number] => { const a = (i / 8) * (Math.PI / 2); return [y + Math.sin(a) * h, (Math.cos(a) * diam) / 2]; })); }
  /** Face plana com desenho próprio, voltada para cima. */
  face(m: PBRMaterial, x: number, y: number, z: number, w: number, d: number, r = 0) {
    const l = this.lote(m), c = contorno(w, d, r, r ? 6 : 0), meio = this.ponto(l, [x, y, z], [0, 1, 0], 0.5, 0.5), v = c.map((q) => this.ponto(l, [x + q.x, y, z + q.z], [0, 1, 0], q.x / w + 0.5, q.z / d + 0.5));
    v.forEach((a, k) => this.tri(l, meio, a, v[(k + 1) % v.length]!));
  }
  /** Placa de contorno livre, visível por inteiro a partir do centro. Os lados usam "lado" e a face de cima, "face". */
  recorte(lado: PBRMaterial, face: PBRMaterial, pontos: [number, number][], w: number, d: number, y0: number, y1: number) {
    const l = this.lote(lado), f = this.lote(face), n = pontos.length;
    pontos.forEach(([ax, az], i) => {
      const [bx, bz] = pontos[(i + 1) % n]!, k = Math.hypot(bx - ax, bz - az) || 1, sinal = (bz - az) * (ax + bx) - (bx - ax) * (az + bz) > 0 ? 1 : -1, normal: V3 = [(sinal * (bz - az)) / k, 0, (-sinal * (bx - ax)) / k];
      const q = ([[ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az]] as V3[]).map((p) => this.ponto(l, p, normal)) as [number, number, number, number];
      this.tri(l, q[0], q[1], q[2]); this.tri(l, q[0], q[2], q[3]);
    });
    for (const [lote, y, ny] of [[f, y1, 1], [l, y0, -1]] as const) {
      const p = ([x, z]: [number, number]) => this.ponto(lote, [x, y, z], [0, ny, 0], x / w + 0.5, z / d + 0.5), meio = p([0, 0]), v = pontos.map(p);
      v.forEach((a, k) => this.tri(lote, meio, a, v[(k + 1) % n]!));
    }
  }
  /** Fio ou terminal dobrado. */
  tubo(m: PBRMaterial, pontos: V3[], raio: number, lados = 8) {
    const l = this.lote(m), P = pontos.map((p) => new Vector3(...p));
    let lado = Math.abs(P[1]!.y - P[0]!.y) > 0.9 * Vector3.Distance(P[0]!, P[1]!) ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0), antes: number[] | null = null;
    P.forEach((p, i) => {
      const t = (P[i + 1] ?? p).subtract(P[i - 1] ?? p).normalize();
      lado = lado.subtract(t.scale(Vector3.Dot(lado, t))).normalize();
      const outro = Vector3.Cross(t, lado);
      const anel = Array.from({ length: lados }, (_, k) => { const a = (k / lados) * 2 * Math.PI, n = lado.scale(Math.cos(a)).add(outro.scale(Math.sin(a))); return this.ponto(l, [p.x + n.x * raio, p.y + n.y * raio, p.z + n.z * raio], [n.x, n.y, n.z]); });
      if (antes) for (let k = 0; k < lados; k++) { const q = (k + 1) % lados; this.tri(l, antes[k]!, antes[q]!, anel[q]!); this.tri(l, antes[k]!, anel[q]!, anel[k]!); }
      if (i === 0 || i === P.length - 1) { const n = t.scale(i ? 1 : -1), s: V3 = [n.x, n.y, n.z], meio = this.ponto(l, [p.x, p.y, p.z], s), v = anel.map((k) => { const q = new Vector3(l.p[k * 3]!, l.p[k * 3 + 1]!, l.p[k * 3 + 2]!); l.p.push(q.x, q.y, q.z); l.n.push(...this.girada(s)); l.uv.push(0, 0); return l.p.length / 3 - 1; }); v.forEach((a, k) => this.tri(l, meio, a, v[(k + 1) % lados]!)); }
      antes = anel;
    });
  }
  private girada(n: V3): V3 { const t = Vector3.TransformNormal(new Vector3(...n), this.base).normalize(); return [t.x, t.y, t.z]; }

  concluir(nome: string): TransformNode {
    const raiz = new TransformNode(nome, this.acervo.scene);
    for (const [chave, l] of this.lotes) {
      const malha = new Mesh(`${nome} ${chave}`, this.acervo.scene), v = new VertexData();
      v.positions = l.p; v.normals = l.n; v.uvs = l.uv; v.indices = l.i; v.applyToMesh(malha);
      malha.material = l.material; malha.parent = raiz;
    }
    const colocar = (no: TransformNode, m: Matrix) => { const q = new Quaternion(); m.decompose(no.scaling, q, no.position); no.rotationQuaternion = q; no.parent = raiz; };
    for (const [n, m] of this.marcas) colocar(new TransformNode(n, this.acervo.scene), m);
    for (const [no, m] of this.moveis) { const eixo = new TransformNode(`eixo ${no.name}`, this.acervo.scene); colocar(eixo, m); no.parent = eixo; }
    return raiz;
  }
}
