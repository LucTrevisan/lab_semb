import type { Bmp280, Ina219 } from '../sensores.ts';
import type { ApiUart } from '../pecas.ts';
import type { Lcd1602 } from '../telas.ts';
import type { EscravoI2c } from '../tipos.ts';
import { paraBytes } from './lexico.ts';
import { copiarTexto, deFloat, formatar, txt, type Execucao, type Gerador } from './execucao.ts';
import { FONTE_5X7 } from './fonte.ts';
import type { PedidoWeb } from '../tipos.ts';

/**
 * Assinaturas em texto curto: "nome:retorno(parâmetros)".
 * Retornos: v nada, i int, l long, u unsigned long, 8 byte, c char, f float, b bool, s String, p const char*, = tipo comum dos argumentos.
 * Parâmetros: i inteiro, f real, s texto, x valor direto, t valor imprimível com base ou casas opcionais, . repete o último. Depois de "?" são opcionais.
 * "*" no início indica que a chamada pode esperar.
 */
export type Assinaturas = string[];
type Args = unknown[];

const n = (v: unknown) => Number(v);

// ---------- Funções do Arduino e da linguagem ----------
export const FUNCOES: Assinaturas = [
  'pinMode:v(ii)', 'digitalWrite:v(ii)', 'digitalRead:i(i)', 'analogRead:i(i)', 'analogWrite:v(ii)', 'analogReadResolution:v(i)', 'analogWriteResolution:v(i)',
  'analogWriteFreq:v(i)', 'analogReference:v(i)', 'analogSetAttenuation:v(i)', 'analogSetPinAttenuation:v(ii)', 'analogReadMilliVolts:u(i)',
  'millis:u()', 'micros:u()', '*delay:v(i)', '*delayMicroseconds:v(i)', 'yield:v()', '*pulseIn:u(ii?i)', '*pulseInLong:u(ii?i)', 'tone:v(ii?i)', 'noTone:v(i)',
  '*shiftOut:v(iiii)', 'shiftIn:8(iii)', 'attachInterrupt:v(ixi)', 'detachInterrupt:v(i)', 'digitalPinToInterrupt:i(i)', 'interrupts:v()', 'noInterrupts:v()', 'sei:v()', 'cli:v()',
  'ledcAttach:b(iii)', 'ledcWrite:b(ii)', 'ledcSetup:u(iii)', 'ledcAttachPin:v(ii)', 'ledcWriteTone:u(ii)', 'ledcDetach:b(i)',
  'random:l(i?i)', 'randomSeed:v(i)', 'map:l(iiiii)', 'constrain:=(xxx)', 'min:=(xx)', 'max:=(xx)', 'abs:=(x)', 'sq:=(x)', 'round:l(f)', 'pow:f(ff)', 'sqrt:f(f)', 'fabs:f(f)', 'fmod:f(ff)',
  'sin:f(f)', 'cos:f(f)', 'tan:f(f)', 'asin:f(f)', 'acos:f(f)', 'atan:f(f)', 'atan2:f(ff)', 'exp:f(f)', 'log:f(f)', 'log10:f(f)', 'floor:f(f)', 'ceil:f(f)', 'trunc:f(f)', 'lround:l(f)', 'roundf:f(f)',
  'radians:f(f)', 'degrees:f(f)', 'isnan:b(f)', 'isinf:b(f)', 'bitRead:i(ii)', 'bit:u(i)', 'lowByte:8(i)', 'highByte:8(i)', 'word:i(i?i)',
  'isDigit:b(i)', 'isAlpha:b(i)', 'isAlphaNumeric:b(i)', 'isSpace:b(i)', 'isWhitespace:b(i)', 'isUpperCase:b(i)', 'isLowerCase:b(i)', 'isPunct:b(i)', 'isPrintable:b(i)', 'isHexadecimalDigit:b(i)',
  'isdigit:b(i)', 'isalpha:b(i)', 'isspace:b(i)', 'toupper:i(i)', 'tolower:i(i)', 'toUpperCase:i(i)', 'toLowerCase:i(i)',
  'strlen:i(s)', 'strcmp:i(ss)', 'strncmp:i(ssi)', 'strcasecmp:i(ss)', 'strcpy:v(xs)', 'strncpy:v(xsi)', 'strcat:v(xs)', 'atoi:i(s)', 'atol:l(s)', 'atof:f(s)', 'itoa:v(ixi)', 'ltoa:v(ixi)', 'utoa:v(ixi)',
  'dtostrf:v(fiix)', 'sprintf:i(xs?x.)', 'snprintf:i(xis?x.)', 'memset:v(xii)', 'memcpy:v(xxi)', 'F:p(s)', 'PSTR:p(s)', 'pgm_read_byte:8(x)',
];
export const IMPL_FUNCOES: Record<string, (r: Execucao, ...a: Args) => unknown> = {
  pinMode: (r, p, m) => r.pinMode(n(p), n(m)),
  digitalWrite: (r, p, v) => r.escreverPino(n(p), n(v) !== 0),
  digitalRead: (r, p) => Number(r.lerPino(n(p))),
  analogRead: (r, p) => Math.min(2 ** r.bitsAdc - 1, Math.floor(r.lerAdc(n(p)) * 2 ** r.bitsAdc)),
  analogReadMilliVolts: (r, p) => Math.round(r.lerAdc(n(p)) * r.bancada.placa.tensaoLogica * 1000),
  analogWrite: (r, p, v) => {
    const max = 2 ** r.bitsPwm - 1, pino = r.bancada.placa.pinos.find((q) => q.gpio === n(p));
    // No Uno e no Nano, os pinos sem PWM só ficam ligados ou desligados.
    if (r.arq === 'avr' && !pino?.funcoes.some((f) => f.tipo === 'pwm')) { r.bancada.avisar(`${r.nomePino(n(p))} não tem PWM: analogWrite() só liga ou desliga.`); r.pinMode(n(p), 1); r.escreverPino(n(p), n(v) > max / 2); return; }
    r.pwm(n(p), n(v) / max, r.arq === 'avr' ? (n(p) === 5 || n(p) === 6 ? 977 : 490) : 1000);
  },
  analogReadResolution: (r, b) => { r.bitsAdc = Math.max(1, Math.min(16, n(b))); }, analogWriteResolution: (r, b) => { r.bitsPwm = Math.max(1, Math.min(16, n(b))); },
  analogWriteFreq: () => {}, analogReference: () => {}, analogSetAttenuation: () => {}, analogSetPinAttenuation: () => {},
  millis: (r) => Math.floor(r.us / 1000) >>> 0, micros: (r) => Math.floor(r.us) >>> 0,
  delay: (r, ms) => r.esperar(n(ms) * 1000), delayMicroseconds: (r, us) => r.esperar(n(us)), yield: () => {},
  *pulseIn(r, p, v, limite = 1_000_000): Gerador {
    const alto = n(v) !== 0, fim = r.us + n(limite), pino = n(p);
    r.lerPino(pino);
    // Anda de microssegundo em microssegundo só quando há um evento das peças por perto.
    const ate = function* (nivel: boolean): Generator<undefined, boolean, undefined> {
      while (r.bancada.nivel(pino) !== nivel) { if (r.us >= fim) return false; yield* r.esperar(Math.max(1, Math.min(r.agenda.proximo, fim) - r.us)) as Generator<undefined, undefined, undefined>; }
      return true;
    };
    if (!(yield* ate(!alto)) || !(yield* ate(alto))) return 0;
    const inicio = r.us;
    return (yield* ate(!alto)) ? Math.round(r.us - inicio) : 0;
  },
  pulseInLong: (r, ...a) => IMPL_FUNCOES.pulseIn!(r, ...a),
  tone: (r, p, hz, ms) => { r.pwm(n(p), 0.5, n(hz)); if (ms) r.agenda.por(r.us + n(ms) * 1000, () => r.pwm(n(p), 0, 0)); }, noTone: (r, p) => r.pwm(n(p), 0, 0),
  *shiftOut(r, d, c, ordem, v): Gerador { for (let i = 0; i < 8; i++) { r.escreverPino(n(d), ((n(v) >> (n(ordem) ? 7 - i : i)) & 1) === 1); r.escreverPino(n(c), true); r.escreverPino(n(c), false); } return undefined; },
  shiftIn: (r, d, c, ordem) => { let v = 0; for (let i = 0; i < 8; i++) { r.escreverPino(n(c), true); if (r.lerPino(n(d))) v |= 1 << (n(ordem) ? 7 - i : i); r.escreverPino(n(c), false); } return v; },
  attachInterrupt: (r, p, f, m) => { r.interrupcoes.set(n(p), { f: f as () => Gerador, modo: n(m) }); },
  detachInterrupt: (r, p) => { r.interrupcoes.delete(n(p)); },
  digitalPinToInterrupt: (r, p) => { if (r.arq === 'avr' && n(p) !== 2 && n(p) !== 3) { r.bancada.avisar(`${r.nomePino(n(p))} não aceita attachInterrupt() no Uno e no Nano. Use D2 ou D3.`); return -1; } return n(p); },
  interrupts: () => {}, noInterrupts: () => {}, sei: () => {}, cli: () => {},
  ledcAttach: (r, p, hz, bits) => { canais(r).set(n(p), { pino: n(p), hz: n(hz), bits: n(bits) }); r.pwm(n(p), 0, 0); return true; },
  ledcSetup: (r, c, hz, bits) => { canais(r).set(n(c), { pino: -1, hz: n(hz), bits: n(bits) }); return n(hz); },
  ledcAttachPin: (r, p, c) => { const k = canais(r).get(n(c)); if (k) k.pino = n(p); },
  ledcWrite: (r, c, v) => { const k = canais(r).get(n(c)); if (!k || k.pino < 0) { r.bancada.avisar('ledcWrite() usado antes de ledcAttach(): nada acontece.'); return false; } r.pwm(k.pino, n(v) / 2 ** k.bits, k.hz); return true; },
  ledcWriteTone: (r, c, hz) => { const k = canais(r).get(n(c)); if (k && k.pino >= 0) r.pwm(k.pino, n(hz) ? 0.5 : 0, n(hz)); return n(hz); }, ledcDetach: (r, p) => canais(r).delete(n(p)),
  random: (r, a, b) => (b === undefined ? r.aleatorio(n(a)) : n(a) + r.aleatorio(n(b) - n(a))), randomSeed: (r, s) => { r.semente = n(s) >>> 0; },
  map: (r, x, a, b, c, d) => (n(b) === n(a) ? r.erro('map() com limites de entrada iguais divide por zero') : Math.trunc(((n(x) - n(a)) * (n(d) - n(c))) / (n(b) - n(a))) + n(c)),
  constrain: (_r, x, a, b) => (n(x) < n(a) ? a : n(x) > n(b) ? b : x), min: (_r, a, b) => (n(a) < n(b) ? a : b), max: (_r, a, b) => (n(a) > n(b) ? a : b), abs: (_r, x) => Math.abs(n(x)), sq: (_r, x) => n(x) * n(x),
  round: (_r, x) => Math.sign(n(x)) * Math.round(Math.abs(n(x))), lround: (_r, x) => Math.sign(n(x)) * Math.round(Math.abs(n(x))), roundf: (_r, x) => Math.sign(n(x)) * Math.round(Math.abs(n(x))),
  pow: (_r, a, b) => n(a) ** n(b), sqrt: (_r, x) => Math.sqrt(n(x)), fabs: (_r, x) => Math.abs(n(x)), fmod: (_r, a, b) => n(a) % n(b), sin: (_r, x) => Math.sin(n(x)), cos: (_r, x) => Math.cos(n(x)), tan: (_r, x) => Math.tan(n(x)),
  asin: (_r, x) => Math.asin(n(x)), acos: (_r, x) => Math.acos(n(x)), atan: (_r, x) => Math.atan(n(x)), atan2: (_r, a, b) => Math.atan2(n(a), n(b)), exp: (_r, x) => Math.exp(n(x)), log: (_r, x) => Math.log(n(x)), log10: (_r, x) => Math.log10(n(x)),
  floor: (_r, x) => Math.floor(n(x)), ceil: (_r, x) => Math.ceil(n(x)), trunc: (_r, x) => Math.trunc(n(x)), radians: (_r, x) => (n(x) * Math.PI) / 180, degrees: (_r, x) => (n(x) * 180) / Math.PI,
  isnan: (_r, x) => Number.isNaN(n(x)), isinf: (_r, x) => !Number.isFinite(n(x)) && !Number.isNaN(n(x)),
  bitRead: (_r, v, b) => (n(v) >>> n(b)) & 1, bit: (_r, b) => (1 << n(b)) >>> 0, lowByte: (_r, v) => n(v) & 255, highByte: (_r, v) => (n(v) >> 8) & 255, word: (_r, a, b) => (b === undefined ? n(a) & 0xffff : ((n(a) & 255) << 8) | (n(b) & 255)),
  ...Object.fromEntries(([
    [['isDigit', 'isdigit'], /\d/], [['isAlpha', 'isalpha'], /[a-z]/i], [['isAlphaNumeric'], /[a-z\d]/i], [['isSpace', 'isspace', 'isWhitespace'], /[ \t\n\v\f\r]/], [['isUpperCase'], /[A-Z]/], [['isLowerCase'], /[a-z]/],
    [['isPunct'], /[!-/:-@[-`{-~]/], [['isPrintable'], /[ -~]/], [['isHexadecimalDigit'], /[\da-f]/i],
  ] as [string[], RegExp][]).flatMap(([nomes, re]) => nomes.map((k) => [k, (_r: Execucao, c: unknown) => re.test(String.fromCharCode(n(c) & 255))]))),
  ...Object.fromEntries((['toupper', 'toUpperCase', 'tolower', 'toLowerCase'] as const).map((k) => [k, (_r: Execucao, c: unknown) => { const s = String.fromCharCode(n(c)); return (/upper/i.test(k) ? s.toUpperCase() : s.toLowerCase()).charCodeAt(0); }])),
  strlen: (_r, s) => txt(s).length, strcmp: (_r, a, b) => comparar(txt(a), txt(b)), strncmp: (_r, a, b, k) => comparar(txt(a).slice(0, n(k)), txt(b).slice(0, n(k))), strcasecmp: (_r, a, b) => comparar(txt(a).toLowerCase(), txt(b).toLowerCase()),
  strcpy: (r, d, s) => guardar(r, d, txt(s)), strncpy: (_r, d, s, k) => copiarTexto(d as number[], txt(s), n(k)), strcat: (r, d, s) => guardar(r, d, txt(d) + txt(s)),
  atoi: (_r, s) => inteiro(txt(s)), atol: (_r, s) => inteiro(txt(s)), atof: (_r, s) => parseFloat(txt(s)) || 0,
  ...Object.fromEntries(['itoa', 'ltoa', 'utoa'].map((k) => [k, (r: Execucao, v: unknown, d: unknown, base: unknown) => guardar(r, d, n(v).toString(n(base)))])),
  dtostrf: (r, v, larg, casas, d) => { const s = deFloat(n(v), n(casas)); guardar(r, d, n(larg) < 0 ? s.padEnd(-n(larg)) : s.padStart(n(larg))); },
  sprintf: (r, d, f, ...a) => { const s = formatar(txt(f), a); guardar(r, d, s); return s.length; },
  snprintf: (_r, d, k, f, ...a) => { const s = formatar(txt(f), a); copiarTexto(d as number[], s.slice(0, Math.max(0, n(k) - 1)), n(k)); return s.length; },
  memset: (_r, d, v, k) => { (d as Uint8Array).fill(n(v), 0, Math.min((d as Uint8Array).length, n(k))); }, memcpy: (r, d, o, k) => { const de = o as Uint8Array, para = d as Uint8Array; if (typeof o === 'string') guardar(r, d, o.slice(0, n(k))); else for (let i = 0; i < Math.min(de.length, para.length, Math.ceil(n(k) / (de.BYTES_PER_ELEMENT ?? 1))); i++) para[i] = de[i]!; },
  F: (_r, s) => s, PSTR: (_r, s) => s, pgm_read_byte: (r, p) => r.le(p as never),
};
const mapasCanais = new WeakMap<Execucao, Map<number, { pino: number; hz: number; bits: number }>>();
function canais(r: Execucao) { let m = mapasCanais.get(r); if (!m) mapasCanais.set(r, m = new Map()); return m; }
const comparar = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const inteiro = (s: string) => { const m = /^\s*[+-]?\d+/.exec(s); return m ? parseInt(m[0], 10) : 0; };
function guardar(r: Execucao, d: unknown, s: string) {
  const v = d as Int8Array;
  if (s.length + 1 > v.length) r.erro(`O texto tem ${s.length} caracteres e não cabe no vetor de ${v.length}, que precisa de um a mais para o zero final`);
  copiarTexto(v, s);
}

// ---------- Métodos de String. Os que alteram o texto devolvem o novo valor. ----------
export const METODOS_STRING: Assinaturas = [
  'length:i()', 'charAt:c(i)', 'indexOf:i(t?i)', 'lastIndexOf:i(t)', 'substring:s(i?i)', 'toInt:l()', 'toFloat:f()', 'toDouble:f()', 'equals:b(s)', 'equalsIgnoreCase:b(s)', 'startsWith:b(s)', 'endsWith:b(s)', 'isEmpty:b()', 'c_str:p()', 'compareTo:i(s)', 'toCharArray:v(xi)',
];
export const MUTAVEIS_STRING: Assinaturas = ['concat:s(t)', 'replace:s(tt)', 'trim:s()', 'toUpperCase:s()', 'toLowerCase:s()', 'remove:s(i?i)', 'setCharAt:s(ii)', 'reserve:s(i)', 'clear:s()'];
export const IMPL_STRING: Record<string, (s: string, ...a: never[]) => unknown> = {
  length: (s) => s.length, charAt: (s, i: number) => { const c = s.charCodeAt(i); return c > 127 ? c - 256 : c || 0; }, indexOf: (s, x: string, de?: number) => s.indexOf(x, de), lastIndexOf: (s, x: string) => s.lastIndexOf(x),
  substring: (s, a: number, b?: number) => s.substring(a, b), toInt: (s) => inteiro(s), toFloat: (s) => parseFloat(s) || 0, toDouble: (s) => parseFloat(s) || 0,
  equals: (s, x: string) => s === x, equalsIgnoreCase: (s, x: string) => s.toLowerCase() === x.toLowerCase(), startsWith: (s, x: string) => s.startsWith(x), endsWith: (s, x: string) => s.endsWith(x), isEmpty: (s) => s === '', c_str: (s) => s,
  compareTo: (s, x: string) => comparar(s, x), toCharArray: (s, d: number[], k: number) => copiarTexto(d, s.slice(0, Math.max(0, k - 1)), k),
  concat: (s, x: string) => s + x, replace: (s, a: string, b: string) => (a ? s.replaceAll(a, b) : s), trim: (s) => s.replace(/^[\s\0]+|[\s\0]+$/g, ''), toUpperCase: (s) => s.replace(/[a-z]+/g, (x) => x.toUpperCase()), toLowerCase: (s) => s.replace(/[A-Z]+/g, (x) => x.toLowerCase()),
  remove: (s, i: number, k = Infinity) => s.slice(0, i) + s.slice(i + k), setCharAt: (s, i: number, c: number) => (i < s.length ? s.slice(0, i) + String.fromCharCode(c & 255) + s.slice(i + 1) : s), reserve: (s) => s, clear: () => '',
};

// ---------- Classes das bibliotecas ----------
/** Fluxo de bytes com as leituras do Arduino. */
abstract class Fluxo {
  protected r: Execucao;
  private espera = 1000;
  constructor(r: Execucao) { this.r = r; }
  abstract available(): number; abstract read(): number; abstract peek(): number;
  protected abstract emitir(s: string): void;
  print(s: string) { this.emitir(s); return s.length; }
  println(s = '') { this.emitir(`${s}\r\n`); return s.length + 2; }
  write(v: unknown) { const s = typeof v === 'number' ? String.fromCharCode(v & 255) : txt(v); this.emitir(s); return s.length; }
  printf(f: string, ...a: unknown[]) { const s = formatar(f, a); this.emitir(s); return s.length; }
  setTimeout(ms: number) { this.espera = ms; }
  flush() { /* a saída é imediata */ }
  *readStringUntil(fim: number): Gerador {
    let s = '', prazo = this.r.us + this.espera * 1000;
    while (this.r.us < prazo) {
      if (!this.available()) { yield* this.r.esperar(200); continue; }
      const c = this.read(); prazo = this.r.us + this.espera * 1000;
      if (c === fim) break;
      s += String.fromCharCode(c);
    }
    return s;
  }
  readString() { return this.readStringUntil(-1); }
  *parseFloat(): Gerador { const s = yield* this.numero(/[\d.-]/); return parseFloat(s) || 0; }
  *parseInt(): Gerador { const s = yield* this.numero(/[\d-]/); return parseInt(s, 10) || 0; }
  private *numero(aceita: RegExp): Generator<undefined, string, undefined> {
    let s = '', prazo = this.r.us + this.espera * 1000;
    while (this.r.us < prazo) {
      if (!this.available()) { yield* this.r.esperar(200) as Generator<undefined, undefined, undefined>; continue; }
      const c = String.fromCharCode(this.peek());
      if (aceita.test(c) && !(c === '-' && s)) s += c; else if (s) break;
      this.read(); prazo = this.r.us + this.espera * 1000;
    }
    return s;
  }
}
const SIG_PRINT = ['print:u(t)', 'println:u(?t)', 'write:u(x?i)', 'printf:u(s?x.)'];
const SIG_FLUXO = [...SIG_PRINT, 'available:i()', 'read:i()', 'peek:i()', 'setTimeout:v(i)', 'flush:v()', '*readStringUntil:s(i)', '*readString:s()', '*parseInt:l()', '*parseFloat:f()'];

/** Serial do monitor: USB. */
class SerialUsb extends Fluxo {
  begin(baud: number) { this.r.serialAberta = true; if (baud <= 0) this.r.bancada.avisar('Serial.begin() precisa de uma velocidade maior que zero.'); }
  end() { this.r.serialAberta = false; }
  available() { return this.r.serialAberta ? this.r.entrada.length : 0; } read() { return this.r.serialAberta ? this.r.entrada.shift() ?? -1 : -1; } peek() { return this.r.entrada[0] ?? -1; }
  protected emitir(s: string) {
    if (!this.r.serialAberta) { this.r.bancada.avisar('O programa usa Serial.print() antes de Serial.begin(): nada é enviado.'); return; }
    for (let i = 0; i < s.length; i++) this.r.saida.por(s.charCodeAt(i));
    // No Uno, montar e enfileirar o texto custa bem mais que no ESP32.
    this.r.avancar(this.r.arq === 'avr' ? 150 + s.length * 12 : 5 + s.length);
  }
}
/** Serial ligada a uma peça, como o HC-05. */
class SerialPinos extends Fluxo {
  private rx: number; private tx: number; private baud = 0;
  constructor(r: Execucao, rx: number, tx: number) { super(r); this.rx = rx; this.tx = tx; }
  private api(): ApiUart | null { return this.baud ? (this.r.bancada.dispositivos('uart', { tx: this.rx, rx: this.tx })[0]?.api as ApiUart | undefined) ?? null : null; }
  begin(baud: number, _cfg?: number, rx?: number, tx?: number) { this.baud = baud; if (rx !== undefined && rx >= 0) this.rx = rx; if (tx !== undefined && tx >= 0) this.tx = tx; if (baud !== 9600 && this.api()) this.r.bancada.avisar(`O HC-05 fala a 9600 baud, e o programa abriu a serial a ${baud}.`); }
  setRX(p: number) { this.rx = p; return true; } setTX(p: number) { this.tx = p; return true; } setPins(rx: number, tx: number) { this.rx = rx; this.tx = tx; return true; }
  listen() { return true; } end() { this.baud = 0; }
  available() { return this.api()?.disponivel() ?? 0; } read() { return this.api()?.ler() ?? -1; } peek() { return this.api()?.espiar() ?? -1; }
  protected emitir(s: string) { const a = this.api(); if (a) for (let i = 0; i < s.length; i++) a.escrever(s.charCodeAt(i), this.baud); }
}
const SIG_SERIAL = [...SIG_FLUXO, 'begin:v(?iiii)', 'end:v()', 'listen:b()', 'setRX:b(i)', 'setTX:b(i)', 'setPins:b(ii)'];

class Fio {
  private r: Execucao; private alvo: EscravoI2c | null = null; private lidos: number[] = []; private fila: number[] = []; private endereco = 0;
  constructor(r: Execucao) { this.r = r; }
  begin(sda?: number, scl?: number) { if (sda !== undefined && scl !== undefined) { this.r.i2c.sda = sda; this.r.i2c.scl = scl; } return true; }
  setSDA(p: number) { this.r.i2c.sda = p; return true; } setSCL(p: number) { this.r.i2c.scl = p; return true; } setPins(a: number, b: number) { return this.begin(a, b); } setClock() { return true; } end() { return true; }
  beginTransmission(e: number) { this.endereco = e; this.fila = []; }
  write(v: unknown) { if (typeof v === 'number') { this.fila.push(v & 255); return 1; } const s = typeof v === 'string' ? [...v].map((c) => c.charCodeAt(0)) : [...(v as ArrayLike<number> & Iterable<number>)]; this.fila.push(...s); return s.length; }
  endTransmission() {
    this.r.avancar((this.fila.length + 1) * 25);
    this.alvo = this.r.bancada.i2c(this.r.i2c.sda, this.r.i2c.scl, this.endereco);
    if (!this.alvo) return 2;
    this.alvo.iniciar(false); for (const b of this.fila) this.alvo.escrever(b); this.alvo.parar();
    return 0;
  }
  requestFrom(e: number, k: number) {
    this.r.avancar((k + 1) * 25);
    const a = this.r.bancada.i2c(this.r.i2c.sda, this.r.i2c.scl, e);
    this.lidos = [];
    if (a) { a.iniciar(true); for (let i = 0; i < k; i++) this.lidos.push(a.ler()); a.parar(); }
    return this.lidos.length;
  }
  available() { return this.lidos.length; } read() { return this.lidos.shift() ?? -1; } peek() { return this.lidos[0] ?? -1; }
}
/** Peça I2C de um tipo, no endereço que a biblioteca usa. */
function noBarramento(r: Execucao, tipo: 'oled' | 'lcd' | 'bmp280' | 'ina219', endereco: number): EscravoI2c | null {
  const e = r.bancada.i2c(r.i2c.sda, r.i2c.scl, endereco);
  return e && r.bancada.dispositivos(tipo, r.i2c).some((d) => d.api === e) ? e : null;
}

interface ApiDht { modelo: 11 | 22; ler(): { t: number; u: number } | null }
class Dht {
  private r: Execucao; private pino: number; private modelo: number; private lido = -Infinity; private valor: { t: number; u: number } | null = null;
  constructor(r: Execucao, pino: number, modelo: number) { this.r = r; this.pino = pino; this.modelo = modelo; }
  begin() { this.r.pinMode(this.pino, 2); this.lido = -Infinity; }
  *read(): Gerador {
    // A biblioteca real repete a última leitura se chamada em menos de 2 s.
    if (this.r.us - this.lido < 2_000_000) return this.valor !== null;
    this.lido = this.r.us;
    yield* this.r.esperar(this.modelo === 11 ? 25_000 : 6_000);
    const d = this.r.bancada.dispositivos('dht', { dados: this.pino })[0]?.api as ApiDht | undefined, v = d?.ler() ?? null;
    if (!v || !d || d.modelo === this.modelo) { this.valor = v; return v !== null; }
    // Com o modelo errado no programa, os mesmos bytes viram outro número, como na montagem real.
    this.valor = d.modelo === 11 ? { t: Math.trunc(v.t) * 25.6 + Math.round((v.t % 1) * 10) / 10, u: v.u * 25.6 } : { t: (Math.round(v.t * 10) >> 8) & 127, u: Math.round(v.u * 10) >> 8 };
    return true;
  }
  *readTemperature(f?: boolean): Gerador { yield* this.read(); const v = this.valor; return v ? (f ? v.t * 1.8 + 32 : v.t) : NaN; }
  *readHumidity(): Gerador { yield* this.read(); return this.valor?.u ?? NaN; }
  convertCtoF(c: number) { return c * 1.8 + 32; } convertFtoC(f: number) { return (f - 32) / 1.8; }
  computeHeatIndex(t: number, u: number, f = true) {
    const x = f ? t : t * 1.8 + 32;
    let h = 0.5 * (x + 61 + (x - 68) * 1.2 + u * 0.094);
    if (h > 79) h = -42.379 + 2.04901523 * x + 10.14333127 * u - 0.22475541 * x * u - 0.00683783 * x * x - 0.05481717 * u * u + 0.00122874 * x * x * u + 0.00085282 * x * u * u - 0.00000199 * x * x * u * u;
    return f ? h : (h - 32) / 1.8;
  }
}
class UmFio { pino: number; constructor(_r: Execucao, pino: number) { this.pino = pino; } }
class Dallas {
  private r: Execucao; private fio: UmFio; private bits = 12; private espera = true; private lidos: (number | null)[] = [];
  constructor(r: Execucao, fio: UmFio) { this.r = r; this.fio = fio; }
  private sensores() { return this.r.bancada.dispositivos('ds18b20', { dados: this.fio.pino }).map((d) => d.api as { rom: number[]; ler(): number }).sort((a, b) => (a.rom.join() < b.rom.join() ? -1 : 1)); }
  begin() { this.r.pinMode(this.fio.pino, 2); } getDeviceCount() { return this.sensores().length; } setWaitForConversion(b: boolean) { this.espera = b; }
  setResolution(a: number, b?: number) { this.bits = Math.max(9, Math.min(12, b ?? a)); }
  *requestTemperatures(): Gerador { const q = 2 ** (this.bits - 8); this.lidos = this.sensores().map((s) => Math.floor(s.ler() * q) / q); yield* this.r.esperar(this.espera ? 750_000 / 2 ** (12 - this.bits) : 2000); return undefined; }
  getTempCByIndex(i: number) { this.r.avancar(12_000); return this.sensores()[i] ? this.lidos[i] ?? 85 : -127; } getTempFByIndex(i: number) { const c = this.getTempCByIndex(i); return c === -127 ? -196.6 : c * 1.8 + 32; }
}
class SensorBmp {
  private r: Execucao; private e: Bmp280 | null = null;
  constructor(r: Execucao) { this.r = r; }
  begin(end = 0x77) { this.e = noBarramento(this.r, 'bmp280', end) as Bmp280 | null; this.r.avancar(5000); return this.e !== null; }
  private v() { this.r.avancar(400); return this.e?.agora() ?? { t: NaN, hPa: NaN }; }
  readTemperature() { return Math.round(this.v().t * 100) / 100; } readPressure() { return this.v().hPa * 100; }
  readAltitude(mar = 1013.25) { return 44330 * (1 - (this.v().hPa / mar) ** 0.1903); } setSampling() { /* sem efeito nos valores simulados */ }
}
class SensorIna {
  private r: Execucao; private end: number; private e: Ina219 | null = null; private lsbMa = 0.1;
  constructor(r: Execucao, end = 0x40) { this.r = r; this.end = end; }
  begin() { this.e = noBarramento(this.r, 'ina219', this.end) as Ina219 | null; this.calibrar(4096, 0.1); return this.e !== null; }
  private calibrar(v: number, lsb: number) { this.lsbMa = lsb; const e = this.e; if (e) { e.iniciar(false); for (const b of [5, v >> 8, v & 255]) e.escrever(b); e.parar(); } }
  setCalibration_32V_2A() { this.calibrar(4096, 0.1); } setCalibration_32V_1A() { this.calibrar(10240, 0.04); } setCalibration_16V_400mA() { this.calibrar(8192, 0.05); }
  private reg(k: number) { const e = this.e; this.r.avancar(120); if (!e) return 0; e.iniciar(false); e.escrever(k); e.iniciar(true); const v = (e.ler() << 8) | e.ler(); e.parar(); return v; }
  private s16(k: number) { return (this.reg(k) << 16) >> 16; }
  getBusVoltage_V() { return (this.reg(2) >> 3) * 0.004; } getShuntVoltage_mV() { return this.s16(1) * 0.01; } getCurrent_mA() { return this.s16(4) * this.lsbMa; } getPower_mW() { return this.reg(3) * this.lsbMa * 20; }
  success() { return this.e !== null; } powerSave() { /* sem efeito */ }
}

class Oled {
  private r: Execucao; private w: number; private h: number; private e: EscravoI2c | null = null;
  private pontos = new Uint8Array(1024); private x = 0; private y = 0; private tam = 1; private cor = 1; private fundo = 1; private quebra = true; private cp437_ = false;
  constructor(r: Execucao, w = 128, h = 64) { this.r = r; this.w = w; this.h = h; }
  begin(_v?: number, end = 0x3c) { this.e = noBarramento(this.r, 'oled', end || 0x3c); this.enviar([0x20, 0, 0x40, 0xa1, 0xc8, 0xa4, 0xa6, 0xaf]); return this.e !== null; }
  private enviar(c: number[], dado = false) { const e = this.e; if (!e) return; e.iniciar(false); e.escrever(dado ? 0x40 : 0); for (const b of c) e.escrever(b); e.parar(); this.r.avancar(c.length * 25); }
  display() { this.enviar([0x21, 0, 127, 0x22, 0, 7]); this.enviar([...this.pontos], true); }
  clearDisplay() { this.pontos.fill(0); } invertDisplay(b: boolean) { this.enviar([b ? 0xa7 : 0xa6]); } dim(b: boolean) { this.enviar([0x81, b ? 0 : 0xcf]); }
  width() { return this.w; } height() { return this.h; } getCursorX() { return this.x; } getCursorY() { return this.y; }
  setTextSize(n: number) { this.tam = Math.max(1, n); } setTextColor(c: number, f?: number) { this.cor = c; this.fundo = f ?? c; } setCursor(x: number, y: number) { this.x = x; this.y = y; } setTextWrap(b: boolean) { this.quebra = b; } cp437(b = true) { this.cp437_ = b; }
  setRotation(n: number) { if (n) this.r.bancada.avisar('A simulação comportamental não gira a tela OLED: setRotation() é ignorado.'); }
  drawPixel(x: number, y: number, c: number) { if (x < 0 || y < 0 || x >= this.w || y >= this.h) return; const i = (y >> 3) * 128 + x, m = 1 << (y & 7); if (c === 1) this.pontos[i]! |= m; else if (c === 2) this.pontos[i]! ^= m; else this.pontos[i]! &= ~m; }
  fillRect(x: number, y: number, w: number, h: number, c: number) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.drawPixel(x + i, y + j, c); }
  fillScreen(c: number) { this.fillRect(0, 0, this.w, this.h, c); }
  drawFastHLine(x: number, y: number, w: number, c: number) { this.fillRect(x, y, w, 1, c); } drawFastVLine(x: number, y: number, h: number, c: number) { this.fillRect(x, y, 1, h, c); }
  drawRect(x: number, y: number, w: number, h: number, c: number) { this.fillRect(x, y, w, 1, c); this.fillRect(x, y + h - 1, w, 1, c); this.fillRect(x, y, 1, h, c); this.fillRect(x + w - 1, y, 1, h, c); }
  drawLine(x0: number, y0: number, x1: number, y1: number, c: number) { const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1; let e = dx + dy; for (let k = 0; k < 4096; k++) { this.drawPixel(x0, y0, c); if (x0 === x1 && y0 === y1) return; const d = 2 * e; if (d >= dy) { e += dy; x0 += sx; } if (d <= dx) { e += dx; y0 += sy; } } }
  drawTriangle(a: number, b: number, c: number, d: number, e: number, f: number, k: number) { this.drawLine(a, b, c, d, k); this.drawLine(c, d, e, f, k); this.drawLine(e, f, a, b, k); }
  private circulo(x0: number, y0: number, r: number, f: (x: number, y: number) => void) { let e = 1 - r, dx = 1, dy = -2 * r, x = 0, y = r; f(0, r); while (x < y) { if (e >= 0) { y--; dy += 2; e += dy; } x++; dx += 2; e += dx; f(x, y); } }
  drawCircle(x: number, y: number, r: number, c: number) { this.circulo(x, y, r, (a, b) => { for (const [i, j] of [[a, b], [b, a]] as const) for (const [s, t] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) this.drawPixel(x + s * i, y + t * j, c); }); }
  fillCircle(x: number, y: number, r: number, c: number) { for (let j = -r; j <= r; j++) { const m = Math.floor(Math.sqrt(r * r - j * j + r * 0.8)); this.fillRect(x - m, y + j, 2 * m + 1, 1, c); } }
  drawBitmap(x: number, y: number, m: ArrayLike<number>, w: number, h: number, c: number) { const l = (w + 7) >> 3; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if ((m[j * l + (i >> 3)] ?? 0) & (128 >> (i & 7))) this.drawPixel(x + i, y + j, c); }
  write(v: unknown) { if (typeof v === 'number') this.letra(v & 255); else this.print(txt(v)); return 1; }
  print(s: string) { for (let i = 0; i < s.length; i++) this.letra(s.charCodeAt(i)); return s.length; } println(s = '') { this.print(`${s}\r\n`); return s.length + 2; } printf(f: string, ...a: unknown[]) { return this.print(formatar(f, a)); }
  private letra(b: number) {
    const t = this.tam;
    if (b === 10) { this.x = 0; this.y += 8 * t; return; }
    if (b === 13) return;
    if (this.quebra && this.x + 6 * t > this.w) { this.x = 0; this.y += 8 * t; }
    // Sem cp437(), a fonte da biblioteca pula um símbolo a partir do 176.
    const k = !this.cp437_ && b >= 176 ? b + 1 : b;
    for (let i = 0; i < 6; i++) { const col = i < 5 ? FONTE_5X7[(k & 255) * 5 + i]! : 0; for (let j = 0; j < 8; j++) { const c = (col >> j) & 1; if (c) this.fillRect(this.x + i * t, this.y + j * t, t, t, this.cor); else if (this.fundo !== this.cor) this.fillRect(this.x + i * t, this.y + j * t, t, t, this.fundo); } }
    this.x += 6 * t;
  }
}
class Lcd {
  private r: Execucao; private end: number; private linhas: number; private luz = 0; private controle = 4;
  constructor(r: Execucao, end: number, _c = 16, linhas = 2) { this.r = r; this.end = end; this.linhas = linhas; }
  private get t(): Lcd1602 | null { return noBarramento(this.r, 'lcd', this.end) as Lcd1602 | null; }
  init() { this.t?.preparar(); this.luzes(); this.r.avancar(60_000); this.controle = 4; } begin() { this.init(); }
  private luzes() { this.t?.escrever(this.luz); } backlight() { this.luz = 8; this.luzes(); } noBacklight() { this.luz = 0; this.luzes(); } setBacklight(b: number) { this.luz = b ? 8 : 0; this.luzes(); }
  private cmd(b: number, dado = false) { this.t?.executar(b, dado); this.r.avancar(b < 4 && !dado ? 2000 : 500); }
  clear() { this.cmd(1); } home() { this.cmd(2); } setCursor(c: number, l: number) { this.cmd(0x80 | (c + (Math.min(l, this.linhas - 1) & 1 ? 0x40 : 0))); }
  display() { this.controle |= 4; this.cmd(8 | this.controle); } noDisplay() { this.controle &= ~4; this.cmd(8 | this.controle); }
  cursor() { this.controle |= 2; this.cmd(8 | this.controle); } noCursor() { this.controle &= ~2; this.cmd(8 | this.controle); } blink() { this.controle |= 1; this.cmd(8 | this.controle); } noBlink() { this.controle &= ~1; this.cmd(8 | this.controle); }
  scrollDisplayLeft() { this.cmd(0x18); } scrollDisplayRight() { this.cmd(0x1c); } createChar(i: number) { this.r.bancada.avisar(`O LCD simulado mostra os caracteres próprios (${i}) como um quadro.`); }
  write(v: unknown) { if (typeof v === 'number') this.cmd(v & 255, true); else this.print(txt(v)); return 1; }
  print(s: string) { for (let i = 0; i < s.length; i++) this.cmd(s.charCodeAt(i), true); return s.length; } println(s = '') { return this.print(`${s}\r\n`); } printf(f: string, ...a: unknown[]) { return this.print(formatar(f, a)); }
}
class Fita {
  private r: Execucao; private cores: number[]; private pino: number; private ordem: number; private brilho = 256;
  constructor(r: Execucao, k: number, pino: number, ordem = 0x52) { this.r = r; this.cores = new Array<number>(k).fill(0); this.pino = pino; this.ordem = ordem & 255; }
  begin() { this.r.pinMode(this.pino, 1); return true; } numPixels() { return this.cores.length; } canShow() { return true; } setPin(p: number) { this.pino = p; }
  Color(r: number, g: number, b: number) { return (((r & 255) << 16) | ((g & 255) << 8) | (b & 255)) >>> 0; }
  setPixelColor(i: number, a: number, g?: number, b?: number) { if (i >= 0 && i < this.cores.length) this.cores[i] = g === undefined ? a : this.Color(a, g, b ?? 0); }
  getPixelColor(i: number) { return this.cores[i] ?? 0; } fill(c = 0, de = 0, k = 0) { for (let i = de; i < (k ? Math.min(de + k, this.cores.length) : this.cores.length); i++) this.cores[i] = c; } clear() { this.cores.fill(0); }
  setBrightness(b: number) { this.brilho = (b & 255) + 1; } getBrightness() { return this.brilho - 1; } gamma32(c: number) { const g = (v: number) => Math.floor(((v & 255) / 255) ** 2.6 * 255 + 0.5); return this.Color(g(c >> 16), g(c >> 8), g(c)); }
  ColorHSV(h: number, s = 255, v = 255) { const x = ((h & 65535) / 65536) * 6, f = (k: number) => { const q = (k + x) % 6; return Math.round(v * (1 - (s / 255) * Math.max(0, Math.min(q, 4 - q, 1)))); }; return this.Color(f(5), f(3), f(1)); }
  show() {
    const e = (v: number) => ((v & 255) * this.brilho) >> 8, api = this.r.bancada.dispositivos('fita', { dados: this.pino })[0]?.api as { definir(c: [number, number, number][]): void } | undefined;
    // Uma fita GRB com o programa em RGB troca o vermelho pelo verde.
    api?.definir(this.cores.map((c) => { const [r, g, b] = [e(c >> 16), e(c >> 8), e(c)] as const; return this.ordem === 6 ? [g, r, b] : [r, g, b]; }));
    this.r.avancar(this.cores.length * 30 + 300);
  }
}
interface ApiRfid { novo(): boolean; uid(): number[]; parar(): void }
class Rfid {
  private r: Execucao; private ss: number; uid = { size: 0, uidByte: new Uint8Array(10), sak: 0 };
  constructor(r: Execucao, ss: number) { this.r = r; this.ss = ss; }
  private get api() { const { sck, mosi, miso } = this.r.spi; return this.r.bancada.dispositivos('rfid', { ss: this.ss, sck, mosi, miso })[0]?.api as ApiRfid | undefined; }
  PCD_Init() { this.r.pinMode(this.ss, 1); this.r.escreverPino(this.ss, true); this.r.avancar(50_000); }
  PICC_IsNewCardPresent() { this.r.avancar(2000); return this.api?.novo() ?? false; } PICC_ReadCardSerial() { const a = this.api; if (!a?.novo()) return false; const u = a.uid(); this.uid.size = u.length; this.uid.uidByte.set(u); this.uid.sak = 8; return true; }
  PICC_HaltA() { this.api?.parar(); return 0; } PCD_StopCrypto1() { /* sem criptografia na simulação */ }
}
class Servo {
  private r: Execucao; private pino = -1; private min = 544; private max = 2400; private us = 1500; private volta = 0;
  constructor(r: Execucao) { this.r = r; }
  attach(p: number, min = 544, max = 2400) {
    this.r.pino(p); this.pino = p; this.min = min; this.max = max;
    const esta = ++this.volta;
    // Um pulso a cada 20 ms, com a largura que indica o ângulo.
    const pulso = () => { if (esta !== this.volta) return; this.r.forcarPino(p, true); this.r.agenda.por(this.r.us + this.us, () => { if (esta === this.volta) this.r.forcarPino(p, false); }); this.r.agenda.por(this.r.us + 20_000, pulso); };
    this.r.agenda.por(this.r.us, pulso);
    return 1;
  }
  detach() { this.volta++; if (this.pino >= 0) this.r.forcarPino(this.pino, false); this.pino = -1; } attached() { return this.pino >= 0; }
  write(a: number) { this.us = a >= 544 ? Math.min(this.max, a) : this.min + (Math.max(0, Math.min(180, a)) / 180) * (this.max - this.min); } writeMicroseconds(us: number) { this.us = Math.max(this.min, Math.min(this.max, us)); }
  read() { return Math.round(((this.us - this.min) / (this.max - this.min)) * 180); } readMicroseconds() { return Math.round(this.us); } setPeriodHertz() { /* o servo simulado usa 50 Hz */ }
}
class Wifi {
  private r: Execucao; private desde = -1; private nome = '';
  constructor(r: Execucao) { this.r = r; }
  begin(rede = '') { this.nome = rede; this.desde = this.r.us; if (!rede) this.r.bancada.avisar('O nome da rede Wi-Fi está vazio em segredos.h. A simulação conecta mesmo assim; a placa real não conecta.'); return this.status(); }
  status() { return this.desde >= 0 && n(this.r.rede.valor) && this.r.us - this.desde > 1_500_000 ? 3 : 6; } isConnected() { return this.status() === 3; } waitForConnectResult() { return this.status(); }
  softAP(rede: string, senha?: unknown) {
    const s = txt(senha);
    if (s && s.length < 8) { this.r.bancada.avisar('A senha do softAP() precisa de 8 caracteres ou mais. A placa não cria a rede.'); return false; }
    this.r.web.ponto = { rede: deBytes(rede), senha: deBytes(s), ip: this.r.arq === 'rp2040' ? '192.168.42.1' : '192.168.4.1' }; this.r.avancar(1000); return true;
  }
  softAPIP() { return this.r.web.ponto?.ip ?? '0.0.0.0'; } softAPdisconnect() { this.r.web.ponto = null; return true; } softAPgetStationNum() { return this.r.web.ponto && this.r.web.usado ? 1 : 0; }
  mode() { return true; } disconnect() { this.desde = -1; return true; } reconnect() { this.desde = this.r.us; return true; } setSleep() { return true; } setAutoReconnect() { return true; } setHostname() { return true; }
  localIP() { return this.status() === 3 ? '192.168.0.50' : '0.0.0.0'; } macAddress() { return '02:00:00:00:00:01'; } SSID() { return this.nome; } RSSI() { return this.status() === 3 ? -55 : 0; }
}
const deBytes = (s: string) => new TextDecoder().decode(Uint8Array.from(s, (c) => c.charCodeAt(0) & 255));
/** Servidor de páginas. Atende um pedido por chamada de handleClient(), como o da placa. */
class ServidorWeb {
  private r: Execucao; private rotas: { caminho: string; metodo: number; f: () => Gerador }[] = []; private outra: (() => Gerador) | null = null;
  private atual: PedidoWeb | null = null; private pares: [string, string][] = []; private resposta: { status: number; tipo: string; corpo: string } | null = null; private cabecalhos: Record<string, string> = {};
  constructor(r: Execucao) { this.r = r; }
  on(caminho: string, a: unknown, b?: unknown) { const f = b ?? a; if (typeof f !== 'function') this.r.erro('servidor.on() espera o nome de uma função'); this.rotas.push({ caminho, metodo: b === undefined ? 0 : n(a), f: f as () => Gerador }); }
  onNotFound(f: unknown) { this.outra = f as () => Gerador; }
  begin() { this.r.web.aberto = true; } close() { this.r.web.aberto = false; } stop() { this.close(); } enableCORS() { /* a página e a placa têm a mesma origem */ }
  *handleClient(): Gerador {
    this.r.avancar(5);
    const p = this.r.web.proximo(); if (!p) return undefined;
    this.atual = p; this.resposta = null; this.cabecalhos = {};
    const [caminho = '/', consulta = ''] = p.caminho.split('?');
    this.pares = [...new URLSearchParams([consulta, p.metodo === 'POST' ? p.corpo : ''].filter(Boolean).join('&'))].map(([k, v]) => [paraBytes(k), paraBytes(v)]);
    yield* this.r.esperar(2000);
    const rota = this.rotas.find((x) => x.caminho === caminho && (!x.metodo || METODOS_HTTP[x.metodo] === p.metodo));
    if (rota) yield* rota.f(); else if (this.outra) yield* this.outra(); else this.send(404, 'text/plain', `Not found: ${caminho}`);
    const s = this.resposta as { status: number; tipo: string; corpo: string } | null;
    if (!s) this.r.bancada.avisar(`A função de ${caminho} terminou sem chamar send(). O celular fica sem resposta.`);
    this.r.web.responder(s ? { id: p.id, status: s.status, tipo: s.tipo, corpo: deBytes(s.corpo), cabecalhos: this.cabecalhos } : { id: p.id, falha: 'A placa recebeu o pedido, mas não respondeu.' });
    this.atual = null; return undefined;
  }
  send(status: number, tipo = 'text/html', corpo = '') { if (!this.atual) return; if (this.resposta) { this.r.bancada.avisar('O programa chamou send() duas vezes no mesmo pedido. Só a primeira resposta vale.'); return; } this.resposta = { status, tipo, corpo }; this.r.avancar(corpo.length * 1.5); }
  send_P(status: number, tipo?: string, corpo?: string) { this.send(status, tipo, corpo); } sendHeader(k: string, v: string) { this.cabecalhos[k.toLowerCase()] = v; }
  arg(k: string) { return this.pares.find((x) => x[0] === k)?.[1] ?? ''; } hasArg(k: string) { return this.pares.some((x) => x[0] === k); } args() { return this.pares.length; } argName(i: number) { return this.pares[i]?.[0] ?? ''; }
  uri() { return paraBytes(this.atual?.caminho.split('?')[0] ?? ''); } method() { return METODOS_HTTP.indexOf(this.atual?.metodo ?? 'GET'); }
}
const METODOS_HTTP = ['', 'GET', '', 'POST'];
class ClienteRede { constructor(_r: Execucao) { /* só serve de base para o PubSubClient */ } setInsecure() { /* sem efeito */ } stop() { /* sem efeito */ } }
class Mqtt {
  private r: Execucao; private servidor = ''; private ligado = false; private assinou = false;
  constructor(r: Execucao) { this.r = r; }
  private get rede() { return (this.r as Execucao & { wifi?: Wifi }).wifi?.status() === 3; }
  setServer(s: string) { this.servidor = s; } setCallback() { this.assinou = true; } setBufferSize() { return true; } setKeepAlive() { /* sem efeito */ }
  *connect(): Gerador { yield* this.r.esperar(50_000); this.ligado = this.rede; if (this.ligado && !this.servidor) this.r.bancada.avisar('O endereço do servidor MQTT está vazio. A simulação conecta mesmo assim; a placa real não conecta.'); return this.ligado; }
  connected() { if (!this.rede) this.ligado = false; return this.ligado; } disconnect() { this.ligado = false; } state() { return this.connected() ? 0 : -1; } loop() { return this.connected(); }
  subscribe() { if (this.assinou) this.r.bancada.avisar('A simulação não envia mensagens para os tópicos assinados com subscribe().'); return this.connected(); }
  publish(topico: string, mensagem: string) { if (!this.connected()) return false; const de = (s: string) => new TextDecoder().decode(Uint8Array.from(s, (c) => c.charCodeAt(0))); this.r.publicacoes.push({ topico: de(topico), mensagem: de(txt(mensagem)), us: this.r.us }); if (this.r.publicacoes.length > 100) this.r.publicacoes.shift(); return true; }
}
class Spi {
  private r: Execucao; constructor(r: Execucao) { this.r = r; }
  begin(sck?: number, miso?: number, mosi?: number) { if (sck !== undefined && sck >= 0) this.r.spi.sck = sck; if (miso !== undefined && miso >= 0) this.r.spi.miso = miso; if (mosi !== undefined && mosi >= 0) this.r.spi.mosi = mosi; }
  setSCK(p: number) { this.r.spi.sck = p; return true; } setRX(p: number) { this.r.spi.miso = p; return true; } setTX(p: number) { this.r.spi.mosi = p; return true; } setCS() { return true; }
  beginTransaction() { /* sem efeito */ } endTransaction() { /* sem efeito */ } end() { /* sem efeito */ } transfer(b: number) { this.r.avancar(2); return this.r.bancada.spi(this.r.spi.sck, this.r.spi.mosi, this.r.spi.miso, b & 255); }
}
class Eeprom {
  private m = new Uint8Array(1024).fill(255); constructor(_r: Execucao) { /* memória nova a cada simulação */ }
  begin() { return true; } commit() { return true; } length() { return this.m.length; } read(i: number) { return this.m[i] ?? 255; } write(i: number, v: number) { this.m[i] = v; } update(i: number, v: number) { this.m[i] = v; }
}
class Vazia { constructor(_r: Execucao) { /* só guarda opções sem efeito na simulação */ } }

export interface Classe { cria: new (r: Execucao, ...a: never[]) => object; args: string; metodos: Assinaturas; /** Campos públicos. */ campos?: Record<string, 'uid'> }
export const CLASSES: Record<string, Classe> = {
  SerialUsb: { cria: SerialUsb, args: '', metodos: SIG_SERIAL }, SoftwareSerial: { cria: SerialPinos, args: 'ii?i', metodos: SIG_SERIAL },
  HardwareSerial: { cria: class extends SerialPinos { constructor(r: Execucao, k: number) { super(r, k === 2 ? 16 : r.arq === 'rp2040' ? 1 : 9, k === 2 ? 17 : r.arq === 'rp2040' ? 0 : 10); } }, args: 'i', metodos: SIG_SERIAL },
  TwoWire: { cria: Fio, args: '?i', metodos: ['begin:b(?iii)', 'setSDA:b(i)', 'setSCL:b(i)', 'setPins:b(ii)', 'setClock:b(i)', 'end:b()', 'beginTransmission:v(i)', 'write:u(x?i)', 'endTransmission:8(?i)', 'requestFrom:8(ii?i)', 'available:i()', 'read:i()', 'peek:i()'] },
  DHT: { cria: Dht, args: 'ii?i', metodos: ['begin:v(?i)', '*read:b(?i)', '*readTemperature:f(?ii)', '*readHumidity:f(?i)', 'convertCtoF:f(f)', 'convertFtoC:f(f)', 'computeHeatIndex:f(ff?i)'] },
  OneWire: { cria: UmFio, args: 'i', metodos: [] },
  DallasTemperature: { cria: Dallas, args: 'x', metodos: ['begin:v()', 'getDeviceCount:8()', 'setResolution:v(i?i)', 'setWaitForConversion:v(i)', '*requestTemperatures:v()', 'getTempCByIndex:f(i)', 'getTempFByIndex:f(i)'] },
  Adafruit_BMP280: { cria: SensorBmp, args: '?x', metodos: ['begin:b(?ii)', 'readTemperature:f()', 'readPressure:f()', 'readAltitude:f(?f)', 'setSampling:v(?iiiii)'] },
  Adafruit_INA219: { cria: SensorIna, args: '?i', metodos: ['begin:b(?x)', 'getBusVoltage_V:f()', 'getShuntVoltage_mV:f()', 'getCurrent_mA:f()', 'getPower_mW:f()', 'setCalibration_32V_2A:v()', 'setCalibration_32V_1A:v()', 'setCalibration_16V_400mA:v()', 'success:b()', 'powerSave:v(i)'] },
  Adafruit_SSD1306: { cria: Oled, args: '?iixiii', metodos: [...SIG_PRINT, 'begin:b(?iiii)', 'display:v()', 'clearDisplay:v()', 'invertDisplay:v(i)', 'dim:v(i)', 'width:i()', 'height:i()', 'getCursorX:i()', 'getCursorY:i()', 'setTextSize:v(i)', 'setTextColor:v(i?i)', 'setCursor:v(ii)', 'setTextWrap:v(i)', 'cp437:v(?i)', 'setRotation:v(i)', 'drawPixel:v(iii)', 'fillRect:v(iiiii)', 'fillScreen:v(i)', 'drawFastHLine:v(iiii)', 'drawFastVLine:v(iiii)', 'drawRect:v(iiiii)', 'drawLine:v(iiiii)', 'drawTriangle:v(iiiiiii)', 'drawCircle:v(iiii)', 'fillCircle:v(iiii)', 'drawBitmap:v(iixiii)'] },
  LiquidCrystal_I2C: { cria: Lcd, args: 'i?ii', metodos: [...SIG_PRINT, 'init:v()', 'begin:v(?iii)', 'backlight:v()', 'noBacklight:v()', 'setBacklight:v(i)', 'clear:v()', 'home:v()', 'setCursor:v(ii)', 'display:v()', 'noDisplay:v()', 'cursor:v()', 'noCursor:v()', 'blink:v()', 'noBlink:v()', 'scrollDisplayLeft:v()', 'scrollDisplayRight:v()', 'createChar:v(ix)'] },
  Adafruit_NeoPixel: { cria: Fita, args: 'ii?i', metodos: ['begin:b()', 'show:v()', 'canShow:b()', 'numPixels:i()', 'setPin:v(i)', 'Color:u(iii?i)', 'setPixelColor:v(ii?iii)', 'getPixelColor:u(i)', 'fill:v(?iii)', 'clear:v()', 'setBrightness:v(i)', 'getBrightness:8()', 'gamma32:u(i)', 'ColorHSV:u(i?ii)'] },
  MFRC522: { cria: Rfid, args: 'i?i', campos: { uid: 'uid' }, metodos: ['PCD_Init:v(?ii)', 'PICC_IsNewCardPresent:b()', 'PICC_ReadCardSerial:b()', 'PICC_HaltA:i()', 'PCD_StopCrypto1:v()'] },
  Servo: { cria: Servo, args: '', metodos: ['attach:i(i?ii)', 'detach:v()', 'attached:b()', 'write:v(i)', 'writeMicroseconds:v(i)', 'read:i()', 'readMicroseconds:i()', 'setPeriodHertz:v(i)'] },
  WiFiClass: { cria: Wifi, args: '', metodos: ['begin:i(?ss)', 'status:i()', 'isConnected:b()', 'waitForConnectResult:i()', 'mode:b(i)', 'disconnect:b(?ii)', 'reconnect:b()', 'setSleep:b(i)', 'setAutoReconnect:b(i)', 'setHostname:b(s)', 'localIP:s()', 'macAddress:s()', 'SSID:s()', 'RSSI:l()', 'softAP:b(s?xiiii)', 'softAPIP:s()', 'softAPdisconnect:b(?i)', 'softAPgetStationNum:i()'] },
  WebServer: { cria: ServidorWeb, args: '?i', metodos: ['on:v(sx?x)', 'onNotFound:v(x)', 'begin:v(?i)', '*handleClient:v()', 'close:v()', 'stop:v()', 'enableCORS:v(?i)', 'send:v(i?ss)', 'send_P:v(i?ss)', 'sendHeader:v(ss?i)', 'arg:s(s)', 'hasArg:b(s)', 'args:i()', 'argName:s(i)', 'uri:s()', 'method:i()'] },
  WiFiClient: { cria: ClienteRede, args: '', metodos: ['stop:v()'] }, WiFiClientSecure: { cria: ClienteRede, args: '', metodos: ['setInsecure:v()', 'stop:v()'] },
  PubSubClient: { cria: Mqtt, args: '?x', metodos: ['setServer:v(si)', 'setCallback:v(x)', 'setBufferSize:b(i)', 'setKeepAlive:v(i)', '*connect:b(s?xxxxxx)', 'connected:b()', 'disconnect:v()', 'state:i()', 'loop:b()', 'subscribe:b(s?i)', 'publish:b(ss?i)'] },
  SPIClass: { cria: Spi, args: '?i', metodos: ['begin:v(?iiii)', 'end:v()', 'setSCK:b(i)', 'setRX:b(i)', 'setTX:b(i)', 'setCS:b(i)', 'beginTransaction:v(x)', 'endTransaction:v()', 'transfer:8(i)'] }, SPISettings: { cria: Vazia, args: '?iii', metodos: [] },
  EEPROMClass: { cria: Eeprom, args: '', metodos: ['begin:b(?i)', 'commit:b()', 'length:i()', 'read:8(i)', 'write:v(ii)', 'update:v(ii)'] },
};
/** Bibliotecas aceitas em #include: classes que liberam e objetos prontos. */
export const BIBLIOTECAS: Record<string, { classes?: string[]; objetos?: Record<string, string>; constantes?: Record<string, number>; fora?: ('esp32' | 'avr' | 'rp2040')[] }> = {
  'Arduino.h': {}, 'avr/pgmspace.h': {}, 'math.h': {}, 'cmath': {}, 'string.h': {}, 'stdio.h': {}, 'stdlib.h': {}, 'stdint.h': {}, 'Adafruit_GFX.h': {}, 'Adafruit_Sensor.h': {}, 'Adafruit_I2CDevice.h': {}, 'Adafruit_BusIO_Register.h': {},
  'Wire.h': { classes: ['TwoWire'], objetos: { Wire: 'TwoWire' } }, 'SPI.h': { classes: ['SPIClass', 'SPISettings'], objetos: { SPI: 'SPIClass' }, constantes: { SPI_MODE0: 0, SPI_MODE1: 1, SPI_MODE2: 2, SPI_MODE3: 3 } },
  'DHT.h': { classes: ['DHT'], constantes: { DHT11: 11, DHT12: 12, DHT21: 21, DHT22: 22, AM2301: 21, AM2302: 22 } }, 'OneWire.h': { classes: ['OneWire'] }, 'DallasTemperature.h': { classes: ['DallasTemperature'], constantes: { DEVICE_DISCONNECTED_C: -127, DEVICE_DISCONNECTED_F: -196.6 } },
  'Adafruit_BMP280.h': { classes: ['Adafruit_BMP280'] }, 'Adafruit_INA219.h': { classes: ['Adafruit_INA219'] },
  'Adafruit_SSD1306.h': { classes: ['Adafruit_SSD1306'], constantes: { SSD1306_SWITCHCAPVCC: 2, SSD1306_EXTERNALVCC: 1, SSD1306_WHITE: 1, SSD1306_BLACK: 0, SSD1306_INVERSE: 2, WHITE: 1, BLACK: 0, INVERSE: 2 } },
  'LiquidCrystal_I2C.h': { classes: ['LiquidCrystal_I2C'] }, 'Adafruit_NeoPixel.h': { classes: ['Adafruit_NeoPixel'], constantes: { NEO_GRB: 0x52, NEO_RGB: 6, NEO_GRBW: 0xd2, NEO_KHZ800: 0, NEO_KHZ400: 256 } },
  'MFRC522.h': { classes: ['MFRC522'] }, 'Servo.h': { classes: ['Servo'], fora: ['esp32'] }, 'ESP32Servo.h': { classes: ['Servo'], fora: ['avr', 'rp2040'] }, 'SoftwareSerial.h': { classes: ['SoftwareSerial'], fora: ['esp32'] }, 'HardwareSerial.h': {},
  'WiFi.h': { fora: ['avr'], classes: ['WiFiClient', 'WiFiClass'], objetos: { WiFi: 'WiFiClass' }, constantes: { WL_CONNECTED: 3, WL_DISCONNECTED: 6, WL_IDLE_STATUS: 0, WL_NO_SSID_AVAIL: 1, WL_CONNECT_FAILED: 4, WIFI_STA: 1, WIFI_AP: 2, WIFI_AP_STA: 3, WIFI_OFF: 0 } },
  'WebServer.h': { fora: ['avr'], classes: ['WebServer'], constantes: { HTTP_ANY: 0, HTTP_GET: 1, HTTP_POST: 3 } },
  'WiFiClientSecure.h': { fora: ['avr'], classes: ['WiFiClientSecure'] }, 'PubSubClient.h': { classes: ['PubSubClient'] }, 'EEPROM.h': { classes: ['EEPROMClass'], objetos: { EEPROM: 'EEPROMClass' } },
};
export const CONSTANTES: Record<string, number> = {
  HIGH: 1, LOW: 0, INPUT: 0, OUTPUT: 1, INPUT_PULLUP: 2, INPUT_PULLDOWN: 3, CHANGE: 1, FALLING: 2, RISING: 3, LSBFIRST: 0, MSBFIRST: 1, DEC: 10, HEX: 16, OCT: 8, BIN: 2, SERIAL_8N1: 0x800001c,
  DEFAULT: 1, INTERNAL: 3, EXTERNAL: 0, ADC_0db: 0, ADC_2_5db: 1, ADC_6db: 2, ADC_11db: 3, RAND_MAX: 0x7fffffff, INT_MAX: 0x7fffffff,
};
export const CONSTANTES_REAIS: Record<string, number> = { PI: Math.PI, TWO_PI: 2 * Math.PI, HALF_PI: Math.PI / 2, M_PI: Math.PI, DEG_TO_RAD: Math.PI / 180, RAD_TO_DEG: 180 / Math.PI, EULER: Math.E, NAN: NaN, INFINITY: Infinity };
