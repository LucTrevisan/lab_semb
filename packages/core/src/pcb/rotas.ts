import { seTocam } from './pegadas.ts';
import { areasDe, BORDA, centroDaIlha, type Pcb } from './posicao.ts';

export type Camada = 'F' | 'B';
export interface Trilha { rede: number; camada: Camada; largura: number; pontos: [number, number][] }
export interface Via { rede: number; x: number; y: number }
export interface Rotas { trilhas: Trilha[]; vias: Via[]; /** Trechos que não couberam: continuam sem trilha e aparecem como pendentes. */ pendentes: { rede: number; de: { peca: number; ilha: number }; para: { peca: number; ilha: number } }[] }
export const VIA_D = 1.2, VIA_FURO = 0.6;
const PASSO = 0.3175, FURO_A_FURO = 0.5, CUSTO_VIA = 14;
/** Entre dois pontos da grade, a trilha passa um pouco mais perto do que nos pontos conferidos. */
const SOBRA = 0.055;

/** Distância de um ponto a um segmento. */
export function distancia(px: number, py: number, a: readonly [number, number], b: readonly [number, number]): number {
  const dx = b[0] - a[0], dy = b[1] - a[1], q = dx * dx + dy * dy, t = q ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / q)) : 0;
  return Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy);
}
class Fila {
  private c = new Float64Array(1024); private v = new Int32Array(1024); n = 0;
  por(custo: number, valor: number) {
    if (this.n === this.c.length) { const c = new Float64Array(this.n * 2), v = new Int32Array(this.n * 2); c.set(this.c); v.set(this.v); this.c = c; this.v = v; }
    let i = this.n++;
    while (i > 0) { const p = (i - 1) >> 1; if (this.c[p]! <= custo) break; this.c[i] = this.c[p]!; this.v[i] = this.v[p]!; i = p; }
    this.c[i] = custo; this.v[i] = valor;
  }
  tirar(): number {
    const r = this.v[0]!, custo = this.c[--this.n]!, valor = this.v[this.n]!;
    let i = 0;
    for (;;) { let f = 2 * i + 1; if (f >= this.n) break; if (f + 1 < this.n && this.c[f + 1]! < this.c[f]!) f++; if (this.c[f]! >= custo) break; this.c[i] = this.c[f]!; this.v[i] = this.v[f]!; i = f; }
    this.c[i] = custo; this.v[i] = valor;
    return r;
  }
}
interface Feita { trilhas: Trilha[]; vias: Via[]; pendentes: Rotas['pendentes'] }
type Classe = 0 | 1 | 2;

/**
 * Traça as trilhas em uma grade de 0,3175 mm, com busca de menor caminho. Quando uma rede fecha a passagem de outra,
 * a primeira é retirada e traçada de novo. As trilhas saem só das redes do projeto: nenhuma ligação é criada aqui.
 */
export function rotear(pcb: Pcb): Rotas {
  const L = Math.floor(pcb.largura / PASSO) + 1, A = Math.floor(pcb.altura / PASSO) + 1, N = L * A;
  const meia = [pcb.trilha / 2, pcb.trilhaLarga / 2, VIA_D / 2] as const, camadas = pcb.camadas === 1 ? [1] : [0, 1];
  // Fixos: 0 livre, -1 proibido, n proibido para todas as redes, menos a n - 1.
  const fixo = [0, 1, 2].map(() => new Int16Array(N)), usos = [0, 1, 2].map(() => [new Uint16Array(N), new Uint16Array(N)]), historico = [new Float32Array(N), new Float32Array(N)];
  const janela = (x1: number, y1: number, x2: number, y2: number, m: number, f: (i: number, x: number, y: number) => void) => {
    const [a, b] = [Math.max(0, Math.ceil((Math.min(x1, x2) - m) / PASSO)), Math.min(L - 1, Math.floor((Math.max(x1, x2) + m) / PASSO))], [c, d] = [Math.max(0, Math.ceil((Math.min(y1, y2) - m) / PASSO)), Math.min(A - 1, Math.floor((Math.max(y1, y2) + m) / PASSO))];
    for (let y = c; y <= d; y++) for (let x = a; x <= b; x++) f(y * L + x, x * PASSO, y * PASSO);
  };
  for (const k of [0, 1, 2] as Classe[]) {
    const m = BORDA + meia[k], f = fixo[k]!;
    for (let y = 0; y < A; y++) for (let x = 0; x < L; x++) if (x * PASSO < m || y * PASSO < m || pcb.largura - x * PASSO < m || pcb.altura - y * PASSO < m) f[y * L + x] = -1;
    for (const h of pcb.furos) janela(h.x, h.y, h.x, h.y, h.d / 2 + BORDA + meia[k], (i, x, y) => { if (Math.hypot(x - h.x, y - h.y) < h.d / 2 + BORDA + meia[k]) f[i] = -1; });
  }
  const daIlha = new Map(pcb.redes.flatMap((r, n) => r.ilhas.map((q) => [`${q.peca}:${q.ilha}`, n + 1] as const)));
  pcb.pecas.forEach((p, pi) => p.pegada.ilhas.forEach((ilha, n) => {
    const [cx, cy] = centroDaIlha(p, n), dono = daIlha.get(`${pi}:${n}`) ?? -1, raio = ilha.diametro / 2;
    // A ilha quadrada alcança mais nos cantos.
    const dist = (x: number, y: number) => (ilha.quadrada ? Math.hypot(Math.max(0, Math.abs(x - cx) - raio), Math.max(0, Math.abs(y - cy) - raio)) : Math.max(0, Math.hypot(x - cx, y - cy) - raio));
    for (const k of [0, 1, 2] as Classe[]) {
      const f = fixo[k]!, m = pcb.folga + SOBRA + meia[k];
      janela(cx, cy, cx, cy, raio + m, (i, x, y) => { if (dist(x, y) < m - 1e-6) f[i] = f[i] === 0 || f[i] === dono ? dono : -1; });
      if (k === 2) { const h = (ilha.furo + VIA_FURO) / 2 + FURO_A_FURO; janela(cx, cy, cx, cy, h, (i, x, y) => { if (Math.hypot(x - cx, y - cy) < h) f[i] = -1; }); }
    }
  }));

  const feitas = new Map<number, Feita>();
  const marcar = (f: Feita, soma: 1 | -1) => {
    for (const t of f.trilhas) for (let s = 1; s < t.pontos.length; s++) {
      const a = t.pontos[s - 1]!, b = t.pontos[s]!, c = t.camada === 'F' ? 0 : 1;
      for (const k of [0, 1, 2] as Classe[]) { const m = t.largura / 2 + pcb.folga + SOBRA + meia[k], u = usos[k]![c]!; janela(a[0], a[1], b[0], b[1], m, (i, x, y) => { if (distancia(x, y, a, b) < m - 1e-6) u[i]! += soma; }); }
    }
    for (const v of f.vias) for (const k of [0, 1, 2] as Classe[]) { const m = VIA_D / 2 + pcb.folga + SOBRA + meia[k]; for (const c of [0, 1]) { const u = usos[k]![c]!; janela(v.x, v.y, v.x, v.y, m, (i, x, y) => { if (Math.hypot(x - v.x, y - v.y) < m - 1e-6) u[i]! += soma; }); } }
  };
  const custo = new Float64Array(2 * N), veio = new Int32Array(2 * N), geracao = new Uint32Array(2 * N);
  let vez = 0;

  /** Caminho da árvore já traçada até a ilha. "forcar" permite cruzar outras redes, que depois são refeitas. */
  function buscar(rede: number, k: Classe, partida: Set<number>, alvo: [number, number], raioAlvo: number, viasMinhas: Via[], forcar: boolean): number[] | null {
    vez++;
    const f = fixo[k]!, fv = fixo[2]!, u = usos[k]!, uv = usos[2]!, fila = new Fila(), dono = rede + 1;
    const h = (i: number) => { const n = i % N, dx = Math.abs((n % L) * PASSO - alvo[0]), dy = Math.abs(Math.floor(n / L) * PASSO - alvo[1]); return (Math.max(dx, dy) + 0.414 * Math.min(dx, dy)) / PASSO; };
    for (const i of partida) { custo[i] = 0; veio[i] = -1; geracao[i] = vez; fila.por(h(i), i); }
    const feito = new Uint8Array(2 * N);
    while (fila.n) {
      const i = fila.tirar();
      if (feito[i]) continue;
      feito[i] = 1;
      const c = i >= N ? 1 : 0, n = i - c * N, x = n % L, y = (n - x) / L;
      if (Math.hypot(x * PASSO - alvo[0], y * PASSO - alvo[1]) <= raioAlvo) { const r: number[] = []; for (let q = i; q >= 0; q = veio[q]!) r.push(q); return r.reverse(); }
      const tentar = (j: number, passo: number) => {
        if (geracao[j] === vez && custo[j]! <= custo[i]! + passo) return;
        custo[j] = custo[i]! + passo; veio[j] = i; geracao[j] = vez; fila.por(custo[j]! + h(j), j);
      };
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= L || ny >= A) continue;
        const m = ny * L + nx, dono2 = f[m]!;
        if (dono2 !== 0 && dono2 !== dono) continue;
        const ocupado = u[c]![m]!;
        if (ocupado && !forcar) continue;
        // Com duas faces, cada uma prefere um sentido: sobra passagem para as outras redes.
        const sentido = camadas.length === 1 || (dx && dy) ? 1 : (c === 0) === (dy === 0) ? 1 : 1.25, p = veio[i]!, reto = p >= 0 && p % N === n - dy * L - dx ? 0 : 0.35;
        tentar(m + c * N, (dx && dy ? 1.4142 : 1) * sentido + reto + (ocupado ? 9 + historico[c]![m]! : 0));
      }
      if (camadas.length === 2) {
        const dono2 = fv[n]!, ocupado = uv[0]![n]! + uv[1]![n]!;
        if ((dono2 === 0 || dono2 === dono) && (!ocupado || forcar) && viasMinhas.every((v) => Math.hypot(v.x - x * PASSO, v.y - y * PASSO) >= VIA_FURO + FURO_A_FURO)) tentar(n + (1 - c) * N, CUSTO_VIA + (ocupado ? 20 : 0));
      }
    }
    return null;
  }

  function tracar(rede: number, forcar: boolean): Feita {
    const r = pcb.redes[rede]!, k: Classe = r.larga ? 1 : 0, largura = r.larga ? pcb.trilhaLarga : pcb.trilha, res: Feita = { trilhas: [], vias: [], pendentes: [] };
    const centro = r.ilhas.map((q) => centroDaIlha(pcb.pecas[q.peca]!, q.ilha)), raio = r.ilhas.map((q) => Math.max(PASSO, pcb.pecas[q.peca]!.pegada.ilhas[q.ilha]!.diametro / 2 - 0.3));
    const nosDa = (n: number) => { const s: number[] = []; const [x, y] = centro[n]!; janela(x, y, x, y, raio[n]!, (i, px, py) => { if (Math.hypot(px - x, py - y) <= raio[n]! && (fixo[k]![i] === rede + 1 || fixo[k]![i] === 0)) for (const c of camadas) s.push(i + c * N); }); return s; };
    const arvore = new Map<number, [number, number]>(), ligadas = [0], faltam = new Set(centro.map((_, i) => i).slice(1));
    for (const i of nosDa(0)) arvore.set(i, centro[0]!);
    while (faltam.size) {
      let alvo = -1, perto = Infinity;
      for (const i of faltam) for (const j of ligadas) { const d = Math.hypot(centro[i]![0] - centro[j]![0], centro[i]![1] - centro[j]![1]); if (d < perto) { perto = d; alvo = i; } }
      faltam.delete(alvo);
      const caminho = buscar(rede, k, new Set(arvore.keys()), centro[alvo]!, raio[alvo]!, res.vias, forcar);
      if (!caminho) {
        const de = ligadas.reduce((a, b) => (Math.hypot(centro[a]![0] - centro[alvo]![0], centro[a]![1] - centro[alvo]![1]) <= Math.hypot(centro[b]![0] - centro[alvo]![0], centro[b]![1] - centro[alvo]![1]) ? a : b));
        res.pendentes.push({ rede, de: r.ilhas[de]!, para: r.ilhas[alvo]! });
        continue;
      }
      ligadas.push(alvo);
      const xy = (i: number): [number, number] => [((i % N) % L) * PASSO, Math.floor((i % N) / L) * PASSO];
      let camada = caminho[0]! >= N ? 1 : 0, pontos: [number, number][] = [arvore.get(caminho[0]!) ?? xy(caminho[0]!), xy(caminho[0]!)];
      const fechar = () => { const p = simplificar(pontos); if (p.length > 1) res.trilhas.push({ rede, camada: camada ? 'B' : 'F', largura, pontos: p }); };
      for (const i of caminho.slice(1)) { const c = i >= N ? 1 : 0; if (c !== camada) { fechar(); const [x, y] = xy(i); res.vias.push({ rede, x, y }); camada = c; pontos = [[x, y]]; } else pontos.push(xy(i)); }
      pontos.push(centro[alvo]!);
      fechar();
      for (const i of caminho) if (!arvore.has(i)) arvore.set(i, xy(i));
      for (const v of res.vias) { const i = Math.round(v.y / PASSO) * L + Math.round(v.x / PASSO); for (const c of camadas) if (!arvore.has(i + c * N)) arvore.set(i + c * N, [v.x, v.y]); }
      for (const i of nosDa(alvo)) arvore.set(i, centro[alvo]!);
    }
    return res;
  }

  const tamanho = (n: number) => { const c = pcb.redes[n]!.ilhas.map((q) => centroDaIlha(pcb.pecas[q.peca]!, q.ilha)); return Math.max(...c.map((p) => p[0])) - Math.min(...c.map((p) => p[0])) + Math.max(...c.map((p) => p[1])) - Math.min(...c.map((p) => p[1])) + (c.length > 2 ? 40 : 0); };
  const fila = pcb.redes.map((_, i) => i).filter((i) => pcb.redes[i]!.ilhas.length > 1).sort((a, b) => tamanho(a) - tamanho(b) || a - b);
  const guardar = (n: number, f: Feita) => { feitas.set(n, f); marcar(f, 1); };
  // Com peças no mesmo lugar a placa já é inválida: não vale a pena insistir no traçado.
  const areas = pcb.pecas.map(areasDe), sobrepostas = areas.some((a, i) => areas.slice(i + 1).some((b) => a.some((p) => b.some((q) => seTocam(p, q)))));
  let limite = sobrepostas ? 0 : pcb.camadas === 1 ? fila.length * 10 + 20 : fila.length * 14 + 40;
  while (fila.length) {
    const n = fila.shift()!;
    let f = tracar(n, false);
    if (f.pendentes.length && limite-- > 0) {
      const g = tracar(n, true);
      if (g.pendentes.length < f.pendentes.length) {
        f = g;
        // Retira as redes atingidas e encarece os pontos disputados.
        for (const [m, outra] of [...feitas]) if (cruzam(f, outra, pcb.folga)) { marcar(outra, -1); feitas.delete(m); fila.push(m); }
        for (const t of f.trilhas) for (const [x, y] of t.pontos) janela(x, y, x, y, 0.7, (i) => { historico[t.camada === 'F' ? 0 : 1]![i]! += 3; });
      }
    }
    guardar(n, f);
  }
  // Segunda passada: com tudo no lugar, muitas redes encontram um caminho mais curto ou o que faltava.
  const peso = (f: Feita) => f.pendentes.length * 1e4 + f.vias.length * CUSTO_VIA * PASSO + f.trilhas.reduce((s, t) => s + t.pontos.slice(1).reduce((q, p, i) => q + Math.hypot(p[0] - t.pontos[i]![0], p[1] - t.pontos[i]![1]), 0), 0);
  for (const n of [...feitas.keys()].sort((a, b) => a - b)) { const antes = feitas.get(n)!; marcar(antes, -1); const nova = tracar(n, false); guardar(n, peso(nova) < peso(antes) - 0.01 ? nova : antes); }
  const todas = [...feitas.entries()].sort((a, b) => a[0] - b[0]).map(([, f]) => f);
  return { trilhas: todas.flatMap((f) => f.trilhas), vias: todas.flatMap((f) => f.vias), pendentes: todas.flatMap((f) => f.pendentes) };
}

function simplificar(p: [number, number][]): [number, number][] {
  const r: [number, number][] = [];
  for (const q of p) {
    const a = r.at(-1), b = r.at(-2);
    if (a && Math.hypot(a[0] - q[0], a[1] - q[1]) < 1e-6) continue;
    if (a && b && Math.abs((a[0] - b[0]) * (q[1] - b[1]) - (a[1] - b[1]) * (q[0] - b[0])) < 1e-6 && (a[0] - b[0]) * (q[0] - a[0]) + (a[1] - b[1]) * (q[1] - a[1]) >= 0) r.pop();
    r.push([Math.round(q[0] * 1e4) / 1e4, Math.round(q[1] * 1e4) / 1e4]);
  }
  return r;
}
type Seg = readonly [number, number];
export function entreSegmentos(a: Seg, b: Seg, c: Seg, d: Seg): number {
  const lado = (p: Seg, q: Seg, r: Seg) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  if (lado(a, b, c) * lado(a, b, d) < 0 && lado(c, d, a) * lado(c, d, b) < 0) return 0;
  return Math.min(distancia(a[0], a[1], c, d), distancia(b[0], b[1], c, d), distancia(c[0], c[1], a, b), distancia(d[0], d[1], a, b));
}
function cruzam(f: Feita, g: Feita, folga: number): boolean {
  const segs = (x: Feita) => [...x.trilhas.flatMap((t) => t.pontos.slice(1).map((p, i) => ({ c: t.camada as Camada | null, a: t.pontos[i]!, b: p, r: t.largura / 2 }))), ...x.vias.map((v) => ({ c: null, a: [v.x, v.y] as [number, number], b: [v.x, v.y] as [number, number], r: VIA_D / 2 }))];
  const outras = segs(g);
  return segs(f).some((p) => outras.some((q) => (p.c === null || q.c === null || p.c === q.c) && entreSegmentos(p.a, p.b, q.a, q.b) < p.r + q.r + folga - 1e-4));
}
