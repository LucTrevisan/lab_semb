/** Trecho do circuito entre dois nós, com corrente i = g · (Va − Vb − e). "lei" atualiza g e e conforme as tensões da última solução. */
export interface Ramo { a: number; b: number; g: number; e: number; lei?: (v: Float64Array, r: Ramo) => void }

/** Condutância mínima até o GND: evita sistema sem solução em nós soltos. */
const G_MINIMO = 1e-10;
const MAX_VOLTAS = 60;

/** Circuito resistivo em corrente contínua, com diodos, chaves e fontes que mudam de estado até a solução ficar estável. O nó 0 é o GND da placa. */
export class Circuito {
  nos = 1;
  readonly ramos: Ramo[] = [];
  private v: Float64Array = new Float64Array(1);

  novoNo(): number { return this.nos++; }
  ramo(a: number, b: number, g: number, e = 0, lei?: Ramo['lei']): Ramo {
    const r: Ramo = lei ? { a, b, g, e, lei } : { a, b, g, e };
    this.ramos.push(r);
    return r;
  }
  resistor(a: number, b: number, ohms: number): Ramo { return this.ramo(a, b, 1 / Math.max(ohms, 1e-3)); }
  diodo(a: number, k: number, vf: number, rd: number): Ramo {
    return this.ramo(a, k, 0, vf, (v, r) => { r.g = v[a]! - v[k]! > vf ? 1 / rd : 0; });
  }
  static corrente(r: Ramo, v: Float64Array): number { return r.g * (v[r.a]! - v[r.b]! - r.e); }

  /** Devolve as tensões. "estavel" é falso quando o circuito oscila entre estados e a solução é a última tentada. */
  resolver(): { v: Float64Array; estavel: boolean } {
    if (this.v.length !== this.nos) this.v = new Float64Array(this.nos);
    let v = this.v;
    for (let volta = 0; volta < MAX_VOLTAS; volta++) {
      let mudou = volta === 0;
      for (const r of this.ramos) if (r.lei) {
        const { g, e } = r;
        r.lei(v, r);
        if (Math.abs(r.g - g) > 1e-9 * (r.g + g) || Math.abs(r.e - e) > 1e-6) {
          mudou = true;
          // Depois de algumas voltas, muda um estado por vez para sair de uma oscilação.
          if (volta > 15) break;
        }
      }
      if (!mudou) return { v, estavel: true };
      v = this.linear();
    }
    this.v = v;
    return { v, estavel: false };
  }

  private linear(): Float64Array {
    const n = this.nos - 1, w = n + 1, m = new Float64Array(n * w);
    for (let i = 0; i < n; i++) m[i * w + i] = G_MINIMO;
    for (const { a, b, g, e } of this.ramos) {
      if (g === 0 || a === b) continue;
      const i = a - 1, j = b - 1;
      if (i >= 0) { m[i * w + i]! += g; m[i * w + n]! += g * e; if (j >= 0) m[i * w + j]! -= g; }
      if (j >= 0) { m[j * w + j]! += g; m[j * w + n]! -= g * e; if (i >= 0) m[j * w + i]! -= g; }
    }
    for (let i = 0; i < n; i++) {
      let p = i;
      for (let l = i + 1; l < n; l++) if (Math.abs(m[l * w + i]!) > Math.abs(m[p * w + i]!)) p = l;
      if (p !== i) for (let c = i; c < w; c++) { const t = m[i * w + c]!; m[i * w + c] = m[p * w + c]!; m[p * w + c] = t; }
      const d = m[i * w + i]!;
      for (let l = i + 1; l < n; l++) {
        const f = m[l * w + i]! / d;
        if (f) for (let c = i; c < w; c++) m[l * w + c]! -= f * m[i * w + c]!;
      }
    }
    const v = new Float64Array(this.nos);
    for (let i = n - 1; i >= 0; i--) {
      let s = m[i * w + n]!;
      for (let c = i + 1; c < n; c++) s -= m[i * w + c]! * v[c + 1]!;
      v[i + 1] = s / m[i * w + i]!;
    }
    this.v = v;
    return v;
  }
}
