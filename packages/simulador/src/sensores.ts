import type { EscravoI2c } from './tipos.ts';

const s16 = (n: number) => (n << 16) >> 16;

/** Escravo com registradores: o primeiro byte escrito escolhe o endereço. */
abstract class Registradores implements EscravoI2c {
  protected reg = 0; private primeiro = false;
  private end: () => number;
  constructor(end: () => number) { this.end = end; }
  endereco() { return this.end(); }
  iniciar(leitura: boolean) { this.primeiro = !leitura; if (leitura) this.aoLer(); }
  parar() { this.primeiro = false; }
  escrever(b: number): boolean { if (this.primeiro) { this.reg = b; this.primeiro = false; } else this.gravar(b); return true; }
  protected aoLer(): void { /* opcional */ }
  protected abstract gravar(b: number): void;
  abstract ler(): number;
}

/** Coeficientes de calibração do exemplo da folha de dados do BMP280. */
const T = [27504, 26435, -1000] as const;
const P = [36477, -10685, 3024, 2855, 140, -7, 15500, -14600, 6000] as const;
function compensar(adcT: number, adcP: number): { t: number; p: number } {
  const v1 = (adcT / 16384 - T[0] / 1024) * T[1], v2 = (adcT / 131072 - T[0] / 8192) ** 2 * T[2], fino = v1 + v2;
  let a = fino / 2 - 64000, b = (a * a * P[5]) / 32768;
  b += a * P[4] * 2; b = b / 4 + P[3] * 65536;
  a = ((P[2] * a * a) / 524288 + P[1] * a) / 524288;
  a = (1 + a / 32768) * P[0];
  let p = ((1048576 - adcP - b / 4096) * 6250) / a;
  p += ((P[8] * p * p) / 2147483648 + (p * P[7]) / 32768 + P[6]) / 16;
  return { t: fino / 5120, p };
}
function buscar(f: (x: number) => number, alvo: number, crescente: boolean): number {
  let a = 0, b = 0xfffff;
  while (b - a > 1) { const m = (a + b) >> 1; if (f(m) < alvo === crescente) a = m; else b = m; }
  return a;
}

/** BMP280: registradores de identificação, calibração e medidas brutas que a biblioteca converte. */
export class Bmp280 extends Registradores {
  private ctrl = 0; private config = 0;
  private valores: () => { t: number; hPa: number };
  constructor(end: () => number, valores: () => { t: number; hPa: number }) { super(end); this.valores = valores; }
  agora() { return this.valores(); }
  private medidas: number[] = [];
  protected override aoLer() {
    const { t, hPa } = this.valores();
    const adcT = buscar((x) => compensar(x, 0).t, t, true), adcP = buscar((x) => compensar(adcT, x).p, hPa * 100, false);
    this.medidas = [adcP, adcT].flatMap((n) => [n >> 12, (n >> 4) & 255, (n & 15) << 4]);
  }
  protected gravar(b: number) { if (this.reg === 0xf4) this.ctrl = b; else if (this.reg === 0xf5) this.config = b; else if (this.reg === 0xe0 && b === 0xb6) this.ctrl = this.config = 0; }
  ler(): number {
    const r = this.reg++;
    if (r >= 0x88 && r < 0xa0) { const n = [...T, ...P][(r - 0x88) >> 1]!; return ((r & 1 ? n >> 8 : n) & 255); }
    if (r === 0xd0) return 0x58;
    if (r === 0xf4) return this.ctrl;
    if (r === 0xf5) return this.config;
    if (r >= 0xf7 && r <= 0xfc) return this.medidas[r - 0xf7]!;
    return 0;
  }
}

/** INA219: tensão do barramento e do shunt, corrente e potência conforme a calibração escrita pela biblioteca. */
export class Ina219 extends Registradores {
  private regs = [0x399f, 0, 0, 0, 0, 0]; private byte = 0; private meio = 0;
  private medir: () => { barramentoV: number; correnteA: number };
  constructor(end: () => number, medir: () => { barramentoV: number; correnteA: number }) { super(end); this.medir = medir; }
  override iniciar(leitura: boolean) { this.byte = 0; super.iniciar(leitura); }
  protected override aoLer() {
    const { barramentoV, correnteA } = this.medir();
    const shunt = Math.max(-32000, Math.min(32000, Math.round((correnteA * 0.1) / 10e-6)));
    const bus = Math.max(0, Math.min(8000, Math.round(barramentoV / 0.004)));
    const i = s16(Math.trunc((shunt * this.regs[5]!) / 4096));
    this.regs[1] = shunt & 0xffff; this.regs[2] = (bus << 3) | 2; this.regs[4] = i & 0xffff;
    this.regs[3] = Math.trunc((Math.abs(i) * bus) / 5000) & 0xffff;
  }
  protected gravar(b: number) {
    if (this.byte++ === 0) { this.meio = b; return; }
    this.byte = 0;
    if (this.reg === 0 || this.reg === 5) this.regs[this.reg] = (this.meio << 8) | b;
    if (this.reg === 0 && this.meio & 0x80) this.regs = [0x399f, 0, 0, 0, 0, 0];
  }
  ler(): number { const n = this.regs[this.reg] ?? 0; return (this.byte++ & 1 ? n : n >> 8) & 255; }
}

/** Leitor MFRC522 no nível dos registradores, com um cartão ISO 14443A de UID de 4 bytes. */
export class Mfrc522 {
  private regs = new Uint8Array(64); private fifo: number[] = [];
  private endereco = -1; private leitura = false;
  private parado = false; private escolhido = false;
  private uid: () => number[] | null;
  constructor(uid: () => number[] | null) { this.uid = uid; this.reiniciar(); }
  reiniciar() { this.regs.fill(0); this.regs[0x37] = 0x92; this.regs[0x01] = 0x20; this.fifo = []; this.endereco = -1; }
  /** Chamado quando o cartão sai do campo. */
  saiu() { this.parado = this.escolhido = false; }
  selecionar() { this.endereco = -1; }
  transferir(b: number): number {
    if (this.endereco < 0) { this.leitura = (b & 0x80) !== 0; this.endereco = (b >> 1) & 0x3f; return 0; }
    if (!this.leitura) { this.gravar(this.endereco, b); return 0; }
    const r = this.obter(this.endereco);
    this.endereco = (b >> 1) & 0x3f;
    return r;
  }
  private obter(r: number): number {
    if (r === 0x09) return this.fifo.shift() ?? 0;
    if (r === 0x0a) return this.fifo.length;
    return this.regs[r]!;
  }
  private gravar(r: number, b: number) {
    if (r === 0x09) { this.fifo.push(b); return; }
    if (r === 0x0a) { if (b & 0x80) this.fifo = []; return; }
    // Nos registradores de interrupção, o bit 7 diz se os bits marcados serão ligados ou apagados.
    if (r === 0x04 || r === 0x05) { this.regs[r] = b & 0x80 ? this.regs[r]! | (b & 0x7f) : this.regs[r]! & ~b; return; }
    this.regs[r] = b;
    if (r === 0x01) {
      const c = b & 15;
      if (c === 15) { this.reiniciar(); return; }
      if (c === 3) { const k = crcA(this.fifo); this.regs[0x22] = k & 255; this.regs[0x21] = k >> 8; this.regs[0x05]! |= 4; this.fifo = []; }
    }
    if (r === 0x0d && b & 0x80 && (this.regs[0x01]! & 15) === 12) this.conversar(b & 7);
  }
  private conversar(bits: number) {
    const q = this.fifo, uid = this.uid();
    this.fifo = []; this.regs[0x06] = 0; this.regs[0x0c] = 0;
    let resposta: number[] | null = null;
    if (uid && this.regs[0x14]! & 3) {
      const bcc = uid.reduce((x, y) => x ^ y, 0);
      if (q.length === 1 && bits === 7 && (q[0] === 0x52 || (q[0] === 0x26 && !this.parado))) { this.parado = this.escolhido = false; resposta = [0x04, 0x00]; }
      else if (q[0] === 0x93 && q[1] === 0x20) resposta = [...uid, bcc];
      else if (q[0] === 0x93 && q[1] === 0x70 && [...uid, bcc].every((x, i) => x === q[i + 2])) { this.escolhido = true; const s = [0x08], k = crcA(s); resposta = [...s, k & 255, k >> 8]; }
      else if (q[0] === 0x50 && this.escolhido) { this.parado = true; this.escolhido = false; }
    }
    // Com resposta: RxIRq e IdleIRq. Sem resposta: o temporizador do leitor vence.
    this.regs[0x04]! |= resposta ? 0x30 : 0x01;
    if (resposta) this.fifo = resposta;
  }
}
function crcA(dados: number[]): number {
  let c = 0x6363;
  for (const x of dados) { let b = x ^ (c & 255); b ^= (b << 4) & 255; c = (c >> 8) ^ (b << 8) ^ (b << 3) ^ (b >> 4); }
  return c & 0xffff;
}
