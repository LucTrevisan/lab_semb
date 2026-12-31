import type { BaseCatalogo, ConteudoProjeto } from '@openlab/core';
import {
  adcConfig, ADCMuxInputType, ADCReference, AVRADC, avrInstruction, AVRClock, AVREEPROM, AVRIOPort, AVRSPI, AVRTimer, AVRTWI, AVRUSART, AVRWatchdog, clockConfig, CPU,
  EEPROMMemoryBackend, eepromConfig, PinState, portBConfig, portCConfig, portDConfig, spiConfig, timer0Config, timer1Config, timer2Config, twiConfig, usart0Config, watchdogConfig, type ADCMuxInput,
} from 'avr8js';
import { Bancada } from './bancada.ts';
import { lerHex } from './hex.ts';
import { SaidaSerial, type Motor } from './motor.ts';
import type { EscravoI2c } from './tipos.ts';

const HZ = 16e6, POR_US = HZ / 1e6;
const SDA = 18, SCL = 19, SCK = 13, MOSI = 11, MISO = 12;

/** Executa, instrução por instrução, o firmware compilado para o ATmega328P do Uno e do Nano. */
export class MotorAvr implements Motor {
  readonly modo = 'firmware' as const;
  readonly bancada: Bancada;
  erro: Motor['erro'] = null;
  private cpu: CPU;
  private portas: { porta: AVRIOPort; base: number }[];
  private usart: AVRUSART;
  private saida = new SaidaSerial();
  private entrada: number[] = [];

  constructor(c: ConteudoProjeto, cat: BaseCatalogo, hex: string) {
    const cpu = this.cpu = new CPU(new Uint16Array(lerHex(hex).buffer));
    this.portas = [{ porta: new AVRIOPort(cpu, portDConfig), base: 0 }, { porta: new AVRIOPort(cpu, portBConfig), base: 8 }, { porta: new AVRIOPort(cpu, portCConfig), base: 14 }];
    for (const t of [timer0Config, timer1Config, timer2Config]) new AVRTimer(cpu, t);
    const relogio = new AVRClock(cpu, HZ, clockConfig);
    new AVRWatchdog(cpu, watchdogConfig, relogio);
    new AVREEPROM(cpu, new EEPROMMemoryBackend(1024), eepromConfig);
    this.usart = new AVRUSART(cpu, usart0Config, HZ);
    this.usart.onByteTransmit = (b) => this.saida.por(b);
    this.usart.onRxComplete = () => this.receber();

    const b = this.bancada = new Bancada(c, cat, { agora: () => cpu.cycles / POR_US, agendar: (us, f) => { cpu.addClockEvent(f, Math.max(1, Math.round(us * POR_US))); } });
    b.aoMudarEntrada = (gpio, n) => this.porEntrada(gpio, n);
    for (const { porta, base } of this.portas) {
      porta.addListener(() => this.lerPorta(porta, base));
      for (let i = 0; i < 8; i++) if (b.pinos.has(base + i)) porta.setPin(i, b.nivel(base + i));
    }

    const adc = new AVRADC(cpu, adcConfig);
    adc.onADCRead = (e: ADCMuxInput) => {
      const ref = adc.referenceVoltageType === ADCReference.Internal1V1 ? 1.1 : 5;
      const u = e.type === ADCMuxInputType.SingleEnded ? b.tensao(14 + e.channel) : e.type === ADCMuxInputType.Constant ? e.voltage : 0;
      cpu.addClockEvent(() => adc.completeADCRead(Math.max(0, Math.min(1023, Math.floor((u / ref) * 1024)))), adc.sampleCycles);
    };

    const spi = new AVRSPI(cpu, spiConfig, HZ);
    spi.onByte = (x) => { const r = b.spi(SCK, MOSI, MISO, x); cpu.addClockEvent(() => spi.completeTransfer(r), spi.transferCycles); };

    const twi = new AVRTWI(cpu, twiConfig, HZ);
    let alvo: EscravoI2c | null = null;
    // Cada byte leva nove pulsos do SCL.
    const depois = (bits: number, f: () => void) => { cpu.addClockEvent(f, Math.round((bits * HZ) / twi.sclFrequency)); };
    twi.eventHandler = {
      start: () => depois(1, () => twi.completeStart()),
      stop: () => { alvo?.parar(); alvo = null; twi.completeStop(); },
      connectToSlave: (e, escrita) => depois(9, () => { alvo = b.i2c(SDA, SCL, e); alvo?.iniciar(!escrita); twi.completeConnect(alvo !== null); }),
      writeByte: (x) => depois(9, () => twi.completeWrite(alvo?.escrever(x) ?? false)),
      readByte: () => depois(9, () => twi.completeRead(alvo?.ler() ?? 0xff)),
    };
  }

  private porEntrada(gpio: number, n: boolean) {
    for (const { porta, base } of this.portas) if (gpio >= base && gpio < base + (base === 8 ? 6 : 8)) { porta.setPin(gpio - base, n); return; }
  }
  private lerPorta(porta: AVRIOPort, base: number) {
    for (let i = 0; i < 8; i++) {
      const s = porta.pinState(i);
      this.bancada.definirPino(base + i, { saida: s === PinState.High || s === PinState.Low, alto: s === PinState.High, puxa: s === PinState.InputPullUp ? 'cima' : 'nada' });
    }
  }
  private receber() { if (this.entrada.length && this.usart.writeByte(this.entrada[0]!)) this.entrada.shift(); }

  agora() { return this.cpu.cycles / POR_US; }
  enviarSerial(texto: string) { this.entrada.push(...new TextEncoder().encode(texto)); this.receber(); }
  lerSerial() { return this.saida.tomar(); }

  executar(ateUs: number, parar: () => boolean) {
    const { cpu } = this, fim = ateUs * POR_US;
    while (cpu.cycles < fim) {
      for (let i = 0; i < 20_000 && cpu.cycles < fim; i++) { avrInstruction(cpu); cpu.tick(); }
      if (parar()) return;
    }
  }
}
