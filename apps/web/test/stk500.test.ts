import { describe, expect, it } from 'vitest';
import { gravarStk500, type Linha } from '../src/dados/stk500.ts';

/** Carregador de inicialização do Uno, como descrito no protocolo STK500v1. */
class Placa implements Linha {
  flash = new Uint8Array(32768).fill(0xff); saida: number[] = []; endereco = 0; gravando = false; terminou = false; escutando = false;
  id = [0x1e, 0x95, 0x0f]; muda = false; estragar = -1;
  async reiniciar() { this.escutando = !this.muda; }
  limpar() { this.saida = []; }
  async ler(n: number) { return this.saida.length < n ? null : Uint8Array.from(this.saida.splice(0, n)); }
  async escrever(b: Uint8Array) {
    if (!this.escutando) return;
    expect(b.at(-1)).toBe(0x20);
    const [c, x = 0, y = 0] = b, ok = (...dados: number[]) => this.saida.push(0x14, ...dados, 0x10);
    if (c === 0x30) ok();
    else if (c === 0x75) ok(...this.id);
    else if (c === 0x50) { this.gravando = true; ok(); }
    else if (c === 0x55) { this.endereco = (x + y * 256) * 2; ok(); }
    else if (c === 0x64) { expect(this.gravando).toBe(true); expect(b[3]).toBe(0x46); this.flash.set(b.slice(4, -1), this.endereco); if (this.estragar >= 0) this.flash[this.estragar] = 0; ok(); }
    else if (c === 0x74) ok(...this.flash.slice(this.endereco, this.endereco + x * 256 + y));
    else if (c === 0x51) { this.terminou = true; ok(); }
    else throw new Error(`comando ${c}`);
  }
}
const programa = (n: number) => { const f = new Uint8Array(32768).fill(0xff); for (let i = 0; i < n; i++) f[i] = (i * 7) & 0x7f; return f; };
const mudo = { texto() {}, progresso() {} };

describe('gravação STK500 pelo navegador', () => {
  it('grava, confere e informa o progresso até o fim', async () => {
    const p = new Placa(), f = programa(1000), passos: number[] = [];
    await gravarStk500(p, f, { texto() {}, progresso: (n) => passos.push(n) });
    expect(p.flash).toEqual(f); expect(p.terminou).toBe(true);
    expect(passos.at(-1)).toBe(1); expect(passos).toEqual([...passos].sort((a, b) => a - b));
  });
  it('avisa quando a placa não responde, para tentar outra velocidade', async () => {
    const p = new Placa(); p.muda = true;
    await expect(gravarStk500(p, programa(10), mudo)).rejects.toMatchObject({ semResposta: true });
  });
  it('não grava em outro microcontrolador', async () => {
    const p = new Placa(); p.id = [0x1e, 0x98, 0x01];
    await expect(gravarStk500(p, programa(10), mudo)).rejects.toThrow('1e9801');
    expect(p.flash.every((b) => b === 0xff)).toBe(true);
  });
  it('acusa erro na conferência e recusa programa que invade o carregador', async () => {
    const p = new Placa(); p.estragar = 130;
    await expect(gravarStk500(p, programa(300), mudo)).rejects.toThrow('endereço 128');
    await expect(gravarStk500(new Placa(), programa(32300), mudo)).rejects.toThrow('não cabe');
  });
});
