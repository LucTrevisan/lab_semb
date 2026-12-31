import { arquiteturaDe, ARQUIVO_PRINCIPAL, PLACA, type Arquivo, type BaseCatalogo, type ConteudoProjeto } from '@openlab/core';
import { Bancada } from './bancada.ts';
import { Analisador } from './cpp/analisador.ts';
import { BIBLIOTECAS, CLASSES, IMPL_FUNCOES, IMPL_STRING } from './cpp/biblioteca.ts';
import { Execucao, type Gerador } from './cpp/execucao.ts';
import { Tradutor } from './cpp/gerador.ts';
import { ErroPrograma, falhar, preparar } from './cpp/lexico.ts';
import { SaidaSerial, type Motor } from './motor.ts';
import type { EstadoWeb, PedidoWeb, RespostaWeb } from './tipos.ts';

const ARQ_MACRO = { avr: 'ARDUINO_ARCH_AVR', esp32: 'ARDUINO_ARCH_ESP32', rp2040: 'ARDUINO_ARCH_RP2040' } as const;

/** Interpreta o texto do programa, com modelos no lugar das bibliotecas. Lança ErroPrograma se encontrar algo que não entende. */
export class MotorComportamental implements Motor {
  readonly modo = 'comportamental' as const;
  readonly bancada: Bancada;
  readonly exec: Execucao;
  erro: Motor['erro'] = null;
  private saida = new SaidaSerial();
  private programa: Gerador;

  constructor(c: ConteudoProjeto, cat: BaseCatalogo, arquivos: Arquivo[]) {
    const placa = cat.placas.find((p) => p.id === c.placaId);
    if (!placa) throw new Error('Escolha a placa do projeto antes de simular.');
    const arq = arquiteturaDe(placa), r = this.exec = new Execucao(placa, this.saida);
    const { simbolos, bibliotecas } = preparar(ARQUIVO_PRINCIPAL, arquivos, {
      ARDUINO: '10819', [ARQ_MACRO[arq]]: '1', ...(arq === 'avr' ? { __AVR__: '1', __AVR_ATmega328P__: '1', F_CPU: '16000000UL' } : arq === 'esp32' ? { ESP32: '1' } : { PICO_RP2040: '1' }),
    });
    const classes = new Set<string>(['HardwareSerial']), objetos: Record<string, string> = { Serial: 'SerialUsb', ...(arq === 'avr' ? {} : { Serial1: 'HardwareSerial', Serial2: 'HardwareSerial' }) };
    const constantes: Record<string, number> = { LED_BUILTIN: placa.id === 'raspberry-pi-pico-w' ? 64 : r.padrao.led };
    for (const p of placa.pinos) if (p.gpio !== undefined && !p.equivale) for (const a of [p.rotulo, ...(arq === 'esp32' ? [] : p.funcoes.filter((f) => f.tipo === 'adc').map((f) => f.nome.replace(/^ADC/, 'A')))]) if (/^A\d+$/.test(a)) constantes[a] = p.gpio;
    Object.assign(constantes, { SDA: r.padrao.sda, SCL: r.padrao.scl, SCK: r.padrao.sck, MOSI: r.padrao.mosi, MISO: r.padrao.miso });
    for (const [nome, l] of bibliotecas) {
      const b = BIBLIOTECAS[nome] ?? falhar(`A simulação comportamental ainda não tem a biblioteca ${nome}`, l);
      if (b.fora?.includes(arq)) falhar(`A biblioteca ${nome} não serve para a placa ${placa.nome}${nome === 'Servo.h' ? '. Use ESP32Servo.h' : ''}`, l);
      b.classes?.forEach((k) => classes.add(k));
      Object.assign(objetos, b.objetos); Object.assign(constantes, b.constantes);
    }
    const t = new Tradutor(new Analisador(simbolos, classes, arq === 'avr').programa(), arq, objetos, constantes);
    const { js } = t.traduzir();
    r.arquivos = t.arquivos;

    this.bancada = new Bancada(c, cat, { agora: () => r.us, agendar: (us, f) => r.agenda.por(r.us + us, f) });
    if (bibliotecas.has('WiFi.h')) this.bancada.controlesPlaca = [r.rede];
    r.ligar(this.bancada);
    const prontos = Object.fromEntries(Object.entries(objetos).map(([k, classe]) => [k, new CLASSES[classe]!.cria(r, ...(k === 'Serial1' ? [1] : k === 'Serial2' ? [2] : []) as never[])]));
    Object.assign(r, { wifi: prontos.WiFi });
    this.programa = (new Function('R', 'L', 'B', 'S', 'O', js)(r, CLASSES, IMPL_FUNCOES, IMPL_STRING, prontos) as () => Gerador)();
  }
  agora() { return this.exec.us; }
  enviarSerial(texto: string) { if (this.exec.serialAberta) this.exec.entrada.push(...new TextEncoder().encode(texto)); }
  lerSerial() { return this.saida.tomar(); }
  /** Entrega um pedido do celular ao servidor do programa. A resposta sai em respostasWeb(). */
  pedirWeb(p: PedidoWeb) { if (this.estadoWeb()) this.exec.web.pedir(p, this.exec.us); else this.exec.web.responder({ id: p.id, falha: 'A placa ainda não abriu o servidor.' }); }
  respostasWeb(): RespostaWeb[] { return this.exec.web.tomar(this.exec.us); }
  estadoWeb(): EstadoWeb | null {
    const { web } = this.exec, w = (this.exec as Execucao & { wifi?: { status(): number; localIP(): string } }).wifi;
    if (!web.aberto) return null;
    return web.ponto ? { ...web.ponto } : w?.status() === 3 ? { ip: w.localIP(), rede: null, senha: '' } : null;
  }
  executar(ateUs: number, parar: () => boolean) {
    const r = this.exec;
    r.limite = ateUs;
    try {
      while (!this.erro && r.us < ateUs) { this.programa.next(); if (parar()) return; }
    } catch (e) {
      const p = e instanceof ErroPrograma ? e : null;
      this.erro = { mensagem: p?.message ?? `A simulação parou por um erro interno: ${e instanceof Error ? e.message : e}`, ...(p?.arquivo ? { arquivo: p.arquivo, linha: p.linha } : {}) };
    }
  }
}
export { ErroPrograma, PLACA };
