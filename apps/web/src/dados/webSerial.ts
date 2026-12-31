import type { Placa } from '@openlab/core';
import type { Binario } from './firmware.ts';
import { gravarStk500, type Linha } from './stk500.ts';

/** Parte da Web Serial API usada aqui. O TypeScript ainda não traz esses tipos. */
export interface PortaWeb {
  readable: ReadableStream<Uint8Array> | null; writable: WritableStream<Uint8Array> | null;
  open(o: { baudRate: number; bufferSize?: number }): Promise<void>; close(): Promise<void>;
  setSignals(s: { dataTerminalReady?: boolean; requestToSend?: boolean }): Promise<void>;
  getInfo(): { usbVendorId?: number; usbProductId?: number };
}
interface ApiSerial { requestPort(): Promise<PortaWeb> }
const api = () => (navigator as unknown as { serial?: ApiSerial }).serial;

export function motivoSemWebSerial(): string | null {
  if (api()) return null;
  return window.isSecureContext ? 'Este navegador não acessa portas USB. Use o Chrome ou o Edge em um computador.' : 'O navegador só libera a USB em endereço https ou no próprio computador do servidor (localhost).';
}
/** Abre a lista de portas do navegador. null quando a pessoa fecha a lista sem escolher. */
export async function escolherPorta(): Promise<PortaWeb | null> {
  try { return await api()!.requestPort(); } catch (e) { if ((e as Error).name === 'NotFoundError') return null; throw e; }
}
const ABERTURA = 'A porta não abriu. Feche o monitor serial do Arduino IDE ou outro programa que esteja usando a placa e tente de novo.';
const dormir = (ms: number) => new Promise<void>((r) => { setTimeout(r, ms); });

async function abrirLinha(porta: PortaWeb, baud: number): Promise<Linha & { fechar(): Promise<void> }> {
  await porta.open({ baudRate: baud }).catch(() => { throw new Error(ABERTURA); });
  const leitor = porta.readable!.getReader(), escritor = porta.writable!.getWriter();
  let recebidos: number[] = [], acabou = false, acordar = () => {};
  const laco = (async () => { try { for (;;) { const { value, done } = await leitor.read(); if (done) break; for (const b of value) recebidos.push(b); acordar(); } } catch { /* porta retirada */ } acabou = true; acordar(); })();
  return {
    escrever: (b) => escritor.write(b),
    async ler(n, ms) {
      const fim = Date.now() + ms;
      while (recebidos.length < n) {
        if (acabou) throw new Error('A placa foi desconectada durante a gravação.');
        const falta = fim - Date.now();
        if (falta <= 0) return null;
        await Promise.race([new Promise<void>((r) => { acordar = r; }), dormir(falta)]);
      }
      const r = Uint8Array.from(recebidos.slice(0, n)); recebidos = recebidos.slice(n); return r;
    },
    limpar() { recebidos = []; },
    async reiniciar() { await porta.setSignals({ dataTerminalReady: false, requestToSend: false }); await dormir(250); await porta.setSignals({ dataTerminalReady: true, requestToSend: true }); await dormir(100); },
    async fechar() { await leitor.cancel().catch(() => {}); await laco; leitor.releaseLock(); escritor.releaseLock(); await porta.close().catch(() => {}); },
  };
}
const deBase64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export interface Andamento { texto: (t: string) => void; progresso: (fracao: number) => void }

/** Grava pelo navegador, sem o arduino-cli: STK500v1 no Uno e no Nano, protocolo da Espressif nos ESP32. */
export async function gravarPeloNavegador(porta: PortaWeb, placa: Placa, b: Binario, a: Andamento): Promise<void> {
  if (b.formato === 'hex') {
    const { lerHex } = await import('@openlab/simulador/hex');
    const flash = lerHex(b.dados);
    // O Nano existe com dois carregadores: o atual, a 115200, e o antigo, a 57600.
    const taxas = placa.fqbn.includes(':nano') ? [115200, 57600] : [115200];
    for (const [i, baud] of taxas.entries()) {
      a.texto(`Procurando a placa a ${baud} bauds…\n`);
      const linha = await abrirLinha(porta, baud);
      try { await gravarStk500(linha, flash, a); return; }
      catch (e) { if (i === taxas.length - 1 || !(e as { semResposta?: boolean }).semResposta) throw e; }
      finally { await linha.fechar(); }
    }
    return;
  }
  if (b.formato !== 'esp') throw new Error('Esta placa é gravada copiando o arquivo UF2 para a unidade USB dela.');
  const { ESPLoader, Transport } = await import('esptool-js');
  const transporte = new Transport(porta as never, false);
  try {
    const l = new ESPLoader({ transport: transporte, baudrate: 460800, terminal: { clean() {}, writeLine: (t) => a.texto(`${t}\n`), write: (t) => a.texto(t) } });
    const chip = await l.main();
    const esperado = /esp32c3|esp32s3|esp32/.exec(placa.fqbn.split(':')[2] ?? '')?.[0], achado = l.chip.CHIP_NAME.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (esperado && achado !== esperado) throw new Error(`A placa ligada é ${chip}, e o projeto usa ${placa.nome}. Nada foi gravado.`);
    const total = b.partes.reduce((s, p) => s + p.dados.length, 0), antes = b.partes.map((_, i) => b.partes.slice(0, i).reduce((s, p) => s + p.dados.length, 0));
    await l.writeFlash({
      fileArray: b.partes.map((p) => ({ data: deBase64(p.dados), address: p.endereco })), flashMode: b.modoFlash as never, flashFreq: b.frequencia as never, flashSize: b.tamanho as never,
      eraseAll: false, compress: true, reportProgress: (i, feito, tam) => a.progresso((antes[i]! + b.partes[i]!.dados.length * (feito / tam)) / total),
    });
    await l.after('hard-reset' as never);
  } catch (e) {
    const m = (e as Error).message ?? String(e);
    if (/open/i.test(m) && /port/i.test(m)) throw new Error(ABERTURA);
    if (/connect|sync|timeout/i.test(m)) throw new Error('A placa não entrou no modo de gravação. Segure BOOT, aperte e solte RESET, solte BOOT e tente de novo.');
    throw e;
  } finally { await transporte.disconnect().catch(() => {}); }
}

export class MonitorPorta {
  #leitor: ReadableStreamDefaultReader<Uint8Array> | null = null; #porta: PortaWeb; #laco: Promise<void> = Promise.resolve();
  constructor(porta: PortaWeb) { this.#porta = porta; }
  async abrir(baud: number, aoReceber: (t: string) => void, aoCair: () => void) {
    await this.#porta.open({ baudRate: baud }).catch(() => { throw new Error(ABERTURA); });
    // As placas com USB próprio só enviam mensagens quando o computador sinaliza que está ouvindo.
    await this.#porta.setSignals({ dataTerminalReady: true, requestToSend: true }).catch(() => {});
    const leitor = this.#leitor = this.#porta.readable!.getReader(), texto = new TextDecoder();
    this.#laco = (async () => { try { for (;;) { const { value, done } = await leitor.read(); if (done) return; aoReceber(texto.decode(value, { stream: true })); } } catch { aoCair(); } })();
  }
  async enviar(t: string) { const e = this.#porta.writable!.getWriter(); try { await e.write(new TextEncoder().encode(t)); } finally { e.releaseLock(); } }
  async fechar() { await this.#leitor?.cancel().catch(() => {}); await this.#laco; this.#leitor?.releaseLock(); this.#leitor = null; await this.#porta.close().catch(() => {}); }
}
