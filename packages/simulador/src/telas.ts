import type { EscravoI2c } from './tipos.ts';

/** Controlador SSD1306 de 128 × 64: comandos, endereçamento e memória de imagem. */
export class Ssd1306 implements EscravoI2c {
  private ram = new Uint8Array(1024);
  private ligado = false; private invertido = false; private tudo = false;
  private modo = 2; private col = 0; private pag = 0;
  private col0 = 0; private col1 = 127; private pag0 = 0; private pag1 = 7;
  private linhaInicial = 0; private segRemap = false; private comRemap = false; private deslocamento = 0;
  private fila: number[] = []; private controle = -1;
  private end: number;
  constructor(endereco: number) { this.end = endereco; }
  endereco() { return this.end; }
  iniciar() { this.controle = -1; }
  parar() { this.controle = -1; }
  ler() { return this.ligado ? 0x03 : 0x43; }
  desligar() { this.ram.fill(0); this.ligado = this.invertido = this.tudo = this.segRemap = this.comRemap = false; this.modo = 2; this.col = this.pag = this.col0 = this.pag0 = this.linhaInicial = this.deslocamento = 0; this.col1 = 127; this.pag1 = 7; this.fila = []; }
  escrever(b: number): boolean {
    if (this.controle < 0) { this.controle = b; return true; }
    if (this.controle & 0x40) this.dado(b); else this.comando(b);
    // Com o bit Co, vem outro byte de controle depois de um só dado.
    if (this.controle & 0x80) this.controle = -1;
    return true;
  }
  private dado(b: number) {
    this.ram[this.pag * 128 + this.col] = b;
    if (this.modo === 2) { this.col = (this.col + 1) & 127; return; }
    if (this.modo === 0) { if (this.col === this.col1) { this.col = this.col0; this.pag = this.pag === this.pag1 ? this.pag0 : (this.pag + 1) & 7; } else this.col = (this.col + 1) & 127; }
    else if (this.pag === this.pag1) { this.pag = this.pag0; this.col = this.col === this.col1 ? this.col0 : (this.col + 1) & 127; } else this.pag = (this.pag + 1) & 7;
  }
  private comando(b: number) {
    const f = this.fila;
    f.push(b);
    const c = f[0]!;
    const args = c === 0x21 || c === 0x22 ? 2 : c === 0x26 || c === 0x27 ? 6 : c === 0x29 || c === 0x2a ? 5 : c === 0xa3 ? 2
      : [0x20, 0x81, 0x8d, 0xa8, 0xd3, 0xd5, 0xd9, 0xda, 0xdb].includes(c) ? 1 : 0;
    if (f.length <= args) return;
    this.fila = [];
    if (c === 0x20) this.modo = f[1]! & 3;
    else if (c === 0x21) { this.col0 = this.col = f[1]! & 127; this.col1 = f[2]! & 127; }
    else if (c === 0x22) { this.pag0 = this.pag = f[1]! & 7; this.pag1 = f[2]! & 7; }
    else if (c < 0x10) this.col = (this.col & 0xf0) | c;
    else if (c < 0x20) this.col = (this.col & 0x0f) | ((c & 7) << 4);
    else if (c >= 0x40 && c < 0x80) this.linhaInicial = c & 63;
    else if (c === 0xa0 || c === 0xa1) this.segRemap = c === 0xa1;
    else if (c === 0xa4 || c === 0xa5) this.tudo = c === 0xa5;
    else if (c === 0xa6 || c === 0xa7) this.invertido = c === 0xa7;
    else if (c === 0xae || c === 0xaf) this.ligado = c === 0xaf;
    else if (c >= 0xb0 && c < 0xb8) this.pag = c & 7;
    else if (c === 0xc0 || c === 0xc8) this.comRemap = c === 0xc8;
    else if (c === 0xd3) this.deslocamento = f[1]! & 63;
  }
  /** Imagem como aparece no módulo: 1 bit por ponto, 8 pontos verticais por byte, 128 colunas por faixa. */
  imagem(): { ligado: boolean; pixels: Uint8Array } {
    const p = new Uint8Array(1024);
    if (this.ligado) for (let y = 0; y < 64; y++) for (let x = 0; x < 128; x++) {
      const l = ((this.comRemap ? y : 63 - y) + this.linhaInicial + this.deslocamento) & 63, c = this.segRemap ? x : 127 - x;
      const aceso = this.tudo || (((this.ram[(l >> 3) * 128 + c]! >> (l & 7)) & 1) === 1) !== this.invertido;
      if (aceso) p[(y >> 3) * 128 + x]! |= 1 << (y & 7);
    }
    return { ligado: this.ligado, pixels: p };
  }
}

/** HD44780 de 16 × 2 atrás de um expansor PCF8574, como nos módulos I2C. */
export class Lcd1602 implements EscravoI2c {
  private ddram = new Uint8Array(128).fill(32);
  private pos = 0; private cgram = false; private passo = 1; private rola = false; private desloca = 0;
  private quatroBits = false; private alto = -1; private saidas = 0;
  private aceso = false; private linhas2 = false; luz = false;
  private end: number;
  constructor(endereco: number) { this.end = endereco; }
  endereco() { return this.end; }
  iniciar() { /* o expansor não guarda estado entre mensagens */ }
  parar() { /* idem */ }
  ler() { return this.saidas; }
  desligar() { this.ddram.fill(32); this.pos = this.desloca = 0; this.quatroBits = this.aceso = this.luz = false; this.alto = -1; this.saidas = 0; }
  escrever(b: number): boolean {
    this.luz = (b & 8) !== 0;
    // O controlador lê os dados na descida do sinal Enable.
    if (this.saidas & 4 && !(b & 4) && !(this.saidas & 2)) this.pulso(this.saidas >> 4, (this.saidas & 1) === 1);
    this.saidas = b;
    return true;
  }
  private pulso(meio: number, dado: boolean) {
    if (!this.quatroBits) { this.executar(meio << 4, dado); return; }
    if (this.alto < 0) { this.alto = meio; return; }
    const b = (this.alto << 4) | meio;
    this.alto = -1;
    this.executar(b, dado);
  }
  private avancar(n: number) {
    // Cada linha tem 40 posições; a segunda começa em 0x40.
    const p = this.pos + n;
    this.pos = this.linhas2 ? (p === 0x28 ? 0x40 : p === 0x68 ? 0 : p < 0 ? 0x67 : p === 0x3f ? 0x27 : p) : (p + 80) % 80;
  }
  executar(b: number, dado: boolean) {
    if (dado) { if (!this.cgram) { this.ddram[this.pos] = b; this.avancar(this.passo); if (this.rola) this.desloca += this.passo; } return; }
    if (b & 0x80) { this.pos = b & 0x7f; this.cgram = false; }
    else if (b & 0x40) this.cgram = true;
    else if (b & 0x20) { this.quatroBits = !(b & 0x10); this.linhas2 = (b & 8) !== 0; this.alto = -1; }
    else if (b & 0x10) { const n = b & 4 ? 1 : -1; if (b & 8) this.desloca -= n; else this.avancar(n); }
    else if (b & 8) this.aceso = (b & 4) !== 0;
    else if (b & 4) { this.passo = b & 2 ? 1 : -1; this.rola = (b & 1) !== 0; }
    else if (b & 2) { this.pos = this.desloca = 0; this.cgram = false; }
    else if (b & 1) { this.ddram.fill(32); this.pos = this.desloca = 0; this.passo = 1; this.cgram = false; }
  }
  /** Uso direto pela simulação comportamental, sem os pulsos de Enable. */
  preparar() { this.desligar(); this.quatroBits = this.linhas2 = this.aceso = true; }
  imagem(): { ligado: boolean; luz: boolean; linhas: string[] } {
    const linha = (base: number) => Array.from({ length: 16 }, (_, i) => {
      const b = this.ddram[base + (((i + this.desloca) % 40) + 40) % 40]!;
      return b === 0xdf ? '°' : b < 8 ? '▯' : b >= 32 && b < 126 ? String.fromCharCode(b) : b === 126 ? '→' : b === 127 ? '←' : '▯';
    }).join('');
    return { ligado: this.aceso, luz: this.luz, linhas: this.aceso ? [linha(0), linha(0x40)] : ['', ''] };
  }
}
