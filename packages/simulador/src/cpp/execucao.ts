import { arquiteturaDe, type Arquitetura } from '@openlab/core';
import type { Bancada } from '../bancada.ts';
import type { SaidaSerial } from '../motor.ts';
import type { Controle } from '../tipos.ts';
import { ErroPrograma } from './lexico.ts';
import { RedeWeb } from './web.ts';

export type Gerador = Generator<undefined, unknown, undefined>;
/** Referência a uma variável, para parâmetros com & e ponteiros simples. */
export interface Caixa { g(): unknown; s(v: unknown): void }

/** Textos em bytes: char[] vira cadeia até o zero final. */
export function txt(v: unknown): string {
  if (typeof v === 'string') return v;
  if (v == null) return '';
  let r = '';
  for (const b of v as Iterable<number>) { if (b === 0) break; r += String.fromCharCode(b & 255); }
  return r;
}
export function copiarTexto(alvo: { [i: number]: number; length: number }, s: string, n = Infinity) {
  const cabe = Math.min(s.length, n, alvo.length);
  for (let i = 0; i < cabe; i++) alvo[i] = s.charCodeAt(i);
  if (cabe < alvo.length && cabe < n) alvo[cabe] = 0;
}
export function deFloat(x: number, casas = 2): string {
  if (Number.isNaN(x)) return 'nan';
  if (!Number.isFinite(x)) return x < 0 ? '-inf' : 'inf';
  return Math.abs(x) > 4294967040 ? 'ovf' : x.toFixed(Math.max(0, Math.min(20, casas)));
}
/** Marcas do tipo do valor impresso: c caractere, i inteiro, f real, s texto. "F" é um real dentro de String(), que as placas completam com espaço à esquerda. */
export function texto(v: unknown, tipo: string, extra?: number): string {
  if (tipo === 's') return txt(v);
  if (tipo === 'F') return deFloat(v as number, extra ?? 2).padStart((extra ?? 2) + 2);
  if (tipo === 'c' && extra === undefined) return v === 0 ? '' : String.fromCharCode((v as number) & 255);
  if (tipo === 'f') return deFloat(v as number, extra ?? 2);
  const n = Number(v);
  if (extra === undefined || extra === 10) return String(n);
  // Fora da base 10, o Arduino imprime negativos como número sem sinal de 32 bits.
  return (n < 0 ? n >>> 0 : n).toString(Math.max(2, extra)).toUpperCase();
}
export function formatar(f: string, args: unknown[]): string {
  let k = 0;
  return f.replace(/%([-+ 0#]*)(\d+|\*)?(?:\.(\d+|\*))?(hh|h|ll|l|z)?([diuxXocsfFeEgGp%])/g, (_t, op: string, larg: string | undefined, prec: string | undefined, _l, c: string) => {
    if (c === '%') return '%';
    const w = larg === '*' ? Number(args[k++]) : Number(larg ?? 0), p = prec === '*' ? Number(args[k++]) : prec === undefined ? undefined : Number(prec);
    const v = args[k++];
    let r: string;
    if (c === 's') r = p === undefined ? txt(v) : txt(v).slice(0, p);
    else if (c === 'c') r = String.fromCharCode(Number(v) & 255);
    else if ('fF'.includes(c)) r = Number(v).toFixed(p ?? 6);
    else if ('eE'.includes(c)) r = Number(v).toExponential(p ?? 6);
    else if ('gG'.includes(c)) r = String(Number(Number(v).toPrecision(p || 6)));
    else { const n = Math.trunc(Number(v)); r = c === 'x' || c === 'p' ? (n >>> 0).toString(16) : c === 'X' ? (n >>> 0).toString(16).toUpperCase() : c === 'o' ? (n >>> 0).toString(8) : c === 'u' ? String(n < 0 ? n >>> 0 : n) : String(n); if (p !== undefined) r = r.padStart(p, '0'); }
    if ('dif'.includes(c) && op.includes('+') && !r.startsWith('-')) r = `+${r}`;
    return op.includes('-') ? r.padEnd(w) : op.includes('0') && c !== 's' ? (r.startsWith('-') ? `-${r.slice(1).padStart(w - 1, '0')}` : r.padStart(w, '0')) : r.padStart(w);
  });
}

interface Evento { t: number; f: () => void }
/** Agenda ordenada por tempo. Eventos do mesmo instante saem na ordem em que entraram. */
class Agenda {
  private fila: Evento[] = [];
  get proximo(): number { return this.fila.length ? this.fila[this.fila.length - 1]!.t : Infinity; }
  por(t: number, f: () => void) {
    let a = 0, b = this.fila.length;
    while (a < b) { const m = (a + b) >> 1; if (this.fila[m]!.t > t) a = m + 1; else b = m; }
    this.fila.splice(a, 0, { t, f });
  }
  tirar(): Evento { return this.fila.pop()!; }
}

/** Pinos usados quando o programa não escolhe outros. */
const PADRAO: Record<string, { sda: number; scl: number; sck: number; mosi: number; miso: number; led: number }> = {
  avr: { sda: 18, scl: 19, sck: 13, mosi: 11, miso: 12, led: 13 },
  'esp32-devkit': { sda: 21, scl: 22, sck: 18, mosi: 23, miso: 19, led: 2 },
  'esp32-c3-super-mini': { sda: 8, scl: 9, sck: 4, mosi: 6, miso: 5, led: 8 },
  'esp32-s3-devkitc-1': { sda: 8, scl: 9, sck: 12, mosi: 11, miso: 13, led: 48 },
  rp2040: { sda: 4, scl: 5, sck: 18, mosi: 19, miso: 16, led: 25 },
};

/** Estado da placa durante a simulação comportamental: tempo, pinos, serial e rede. */
export class Execucao {
  us = 0; limite = 0;
  readonly arq: Arquitetura;
  readonly padrao: (typeof PADRAO)[string];
  readonly i2c: { sda: number; scl: number };
  readonly spi: { sck: number; mosi: number; miso: number };
  bancada!: Bancada;
  readonly saida: SaidaSerial;
  entrada: number[] = [];
  serialAberta = false;
  readonly agenda = new Agenda();
  readonly rede: Controle = { id: 'wifi', nome: 'Rede Wi-Fi ao alcance', tipo: 'chave', valor: 1, nota: 'Rede simulada. Nada sai do computador.' };
  publicacoes: { topico: string; mensagem: string; us: number }[] = [];
  readonly web = new RedeWeb();
  bitsAdc: number; bitsPwm = 8;
  /** Lugar do programa em execução: posição do arquivo × 1.000.000 + linha. */
  l = 0; arquivos: string[] = [];
  interrupcoes = new Map<number, { f: () => Gerador; modo: number }>();
  private pendentes: (() => Gerador)[] = []; private emInterrupcao = false;
  private modos = new Map<number, { saida: boolean; alto: boolean; puxa: 'nada' | 'cima' | 'baixo' }>();
  /** Custo aproximado de cada passo do programa, em microssegundos. */
  readonly custo: number;
  private passos = 0;
  semente = 12345;

  constructor(placa: Bancada['placa'], saida: SaidaSerial) {
    this.arq = arquiteturaDe(placa);
    this.padrao = PADRAO[placa.id] ?? PADRAO[this.arq] ?? PADRAO['esp32-devkit']!;
    this.i2c = { sda: this.padrao.sda, scl: this.padrao.scl };
    this.spi = { sck: this.padrao.sck, mosi: this.padrao.mosi, miso: this.padrao.miso };
    this.bitsAdc = this.arq === 'esp32' ? 12 : 10;
    this.custo = this.arq === 'avr' ? 0.5 : 0.05;
    this.saida = saida;
  }
  ligar(b: Bancada) {
    this.bancada = b;
    b.aoMudarEntrada = (gpio, n) => { const i = this.interrupcoes.get(gpio); if (i && (i.modo === 1 || (i.modo === 3) === n)) this.pendentes.push(i.f); };
  }

  erro(m: string): never { throw new ErroPrograma(m, this.arquivos[Math.floor(this.l / 1e6)] ?? '', this.l % 1e6); }

  /** Avança o tempo, disparando no instante certo os eventos das peças. */
  avancar(us: number) {
    const fim = this.us + us;
    while (this.agenda.proximo <= fim) { const e = this.agenda.tirar(); if (e.t > this.us) this.us = e.t; e.f(); }
    this.us = fim;
    if (this.pendentes.length && !this.emInterrupcao) {
      this.emInterrupcao = true;
      while (this.pendentes.length) { const g = this.pendentes.shift()!(); for (let n = 0; !g.next().done;) if (++n > 1000) this.erro('A função de interrupção demora demais. Ela deve ser curta e sem esperas'); }
      this.emInterrupcao = false;
    }
  }
  /** Conta o custo de um trecho. Verdadeiro quando é hora de devolver o controle à página. */
  passo(n: number): boolean {
    this.avancar(Math.max(1, n * this.custo));
    if (this.us >= this.limite) return true;
    if (++this.passos < 2000) return false;
    this.passos = 0;
    return true;
  }
  *esperar(us: number): Gerador {
    const fim = this.us + Math.max(0, us);
    while (this.us < fim) { this.avancar(Math.min(fim, Math.max(this.us, this.limite)) - this.us); if (this.us < fim) yield; }
    return undefined;
  }

  /** Tempo entre ligar a placa e o início do setup(). No Uno, o relógio do programa começa junto com ele. */
  ligando(): Gerador { return this.esperar(this.arq === 'avr' ? 0 : 50_000); }

  pino(p: number): number {
    if (!this.bancada.pinos.has(p) && !(p === 64 && this.arq === 'rp2040')) this.erro(`O pino ${p} não existe na placa ${this.bancada.placa.nome}`);
    return p;
  }
  private modo(p: number) { let m = this.modos.get(p); if (!m) this.modos.set(p, m = { saida: false, alto: false, puxa: 'nada' }); return m; }
  pinMode(p: number, modo: number) {
    this.pino(p);
    const m = this.modo(p);
    m.saida = modo === 1; m.puxa = modo === 2 ? 'cima' : modo === 3 ? 'baixo' : 'nada';
    if (m.puxa === 'cima' && this.arq === 'avr') m.alto = true; else if (!m.saida && this.arq === 'avr') m.alto = false;
    this.bancada.definirPino(p, { saida: m.saida, puxa: m.puxa, alto: m.alto, pwm: null, hz: 0 });
  }
  escreverPino(p: number, alto: boolean) {
    this.pino(p);
    const m = this.modo(p);
    m.alto = alto;
    // No AVR, escrever em um pino de entrada liga ou desliga o pull-up interno.
    if (!m.saida && this.arq === 'avr') m.puxa = alto ? 'cima' : 'nada';
    this.bancada.definirPino(p, { alto, puxa: m.puxa, pwm: null, hz: 0 });
    if (!m.saida && this.arq !== 'avr') this.bancada.avisar(`O programa escreve em ${this.nomePino(p)} sem pinMode(..., OUTPUT), e o pino não muda.`);
    this.avancar(this.custo * 8);
  }
  /** Usado por bibliotecas que comandam o pino direto, como a do servo. */
  forcarPino(p: number, alto: boolean) { this.modo(p).saida = true; this.bancada.definirPino(p, { saida: true, alto, pwm: null, hz: 0 }); }
  lerPino(p: number): boolean { this.pino(p); this.avancar(this.custo * 8); return this.bancada.nivel(p); }
  pwm(p: number, fracao: number, hz: number) {
    this.pino(p);
    const f = Math.max(0, Math.min(1, fracao));
    this.modo(p).saida = true;
    this.bancada.definirPino(p, f === 0 || f === 1 ? { saida: true, alto: f === 1, pwm: null, hz: 0 } : { saida: true, pwm: f, hz });
  }
  nomePino(p: number) { return this.bancada.pinos.get(p)?.nome ?? String(p); }

  lerAdc(p: number): number {
    // Em analogRead(0), o Uno entende A0.
    if (this.arq === 'avr' && p < 14) p += 14;
    this.pino(p);
    const tem = this.bancada.placa.pinos.some((q) => q.gpio === p && q.funcoes.some((f) => f.tipo === 'adc'));
    if (!tem) { this.bancada.avisar(`${this.nomePino(p)} não tem conversor analógico: analogRead() devolve 0.`); return 0; }
    this.avancar(this.arq === 'avr' ? 104 : 20);
    return Math.max(0, Math.min(1, this.bancada.tensao(p) / this.bancada.placa.tensaoLogica));
  }

  // Usados pelo programa gerado.
  indice<T>(v: ArrayLike<T> | null, i: number): number {
    if (v == null) this.erro('O programa usa um ponteiro vazio');
    if (i < 0 || i >= v!.length) this.erro(`Posição ${i} fora do vetor, que vai de 0 a ${v!.length - 1}`);
    return i;
  }
  dividir(a: number, b: number): number { if (b === 0) this.erro('Divisão por zero'); return Math.trunc(a / b); }
  resto(a: number, b: number): number { if (b === 0) this.erro('Divisão por zero'); return a % b; }
  le(p: Caixa | ArrayLike<unknown> | null): unknown { if (p == null) this.erro('O programa usa um ponteiro vazio'); return typeof p === 'string' ? p.charCodeAt(0) || 0 : 'g' in (p as object) ? (p as Caixa).g() : (p as ArrayLike<unknown>)[0]; }
  esc(p: Caixa | unknown[] | null, v: unknown): unknown { if (p == null) this.erro('O programa usa um ponteiro vazio'); if ('g' in (p as object)) (p as Caixa).s(v); else (p as unknown[])[0] = v; return v; }
  copia<T>(v: T): T {
    if (v === null || typeof v !== 'object') return v;
    if (ArrayBuffer.isView(v)) return (v as unknown as Uint8Array).slice() as T;
    if (Array.isArray(v)) return v.map((x) => this.copia(x)) as T;
    if (Object.getPrototypeOf(v) !== Object.prototype) return v;
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, this.copia(x)])) as T;
  }
  /** Conta a profundidade das chamadas, para parar uma função que chama a si mesma sem fim. */
  private fundo = 0;
  entrar(custo: number) { if (++this.fundo > 200) this.erro('Muitas chamadas de função, uma dentro da outra. Na placa, a memória acabaria'); this.avancar(custo * this.custo); }
  sair() { this.fundo--; }
  casa(v: number[], i: number): Caixa { return { g: () => v[i], s: (x) => { v[i] = x as number; } }; }
  fixa(v: unknown): Caixa { return { g: () => v, s: (x) => { v = x; } }; }
  letra(v: string | ArrayLike<number> | null, i: number): number { if (typeof v !== 'string') return (v as ArrayLike<number>)[this.indice(v, i)]!; if (i < 0 || i > v.length) this.erro(`Posição ${i} fora do texto, que vai de 0 a ${v.length}`); const c = v.charCodeAt(i) || 0; return c > 127 ? c - 256 : c; }
  deTexto(v: Int8Array, s: string) { copiarTexto(v, s); return v; }
  grava(alvo: object, v: object): object { return Object.assign(alvo, this.copia(v)); }
  texto = texto; txt = txt; formatar = formatar;
  aleatorio(n: number): number { this.semente = (Math.imul(this.semente, 1103515245) + 12345) >>> 0; return n > 0 ? Math.floor((this.semente / 2 ** 32) * n) : 0; }
}
