import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { codigoAtual } from '@openlab/core';
import { describe, expect, it } from 'vitest';
import { cat, montar } from '../../core/test/montar.ts';
import { lerHex, MotorAvr, MotorComportamental, type EstadoPeca, type Motor } from '../src/index.ts';

const hex = readFileSync(join(import.meta.dirname, 'fixtures/sensor-presenca.hex'), 'utf8');
const presenca = cat.modelos.find((m) => m.id === 'sensor-presenca')!.conteudo;
const programa = (c: ReturnType<typeof montar>, texto: string) => new MotorComportamental(c, cat, [{ nome: 'principal.ino', texto }]);
const rodar = (m: Motor, ate: number) => { m.executar(ate * 1e6, () => false); if (m.erro) throw new Error(m.erro.mensagem); return m; };
const estado = <T extends EstadoPeca['tipo']>(m: Motor, ref: string, tipo: T) => { const e = m.bancada.retrato().pecas.find((p) => p.ref === ref)?.estado; if (e?.tipo !== tipo) throw new Error(`${ref}: ${e?.tipo}`); return e as Extract<EstadoPeca, { tipo: T }>; };
const id = (c: { itens: { id: string; ref: string }[] }, ref: string) => c.itens.find((i) => i.ref === ref)!.id;

describe('bancada', () => {
  const led = (r: string) => montar('arduino-uno', `d:led|r:resistor:valor=${r}`, 'placa.GPIO4 r.1|r.2 d.A|d.K placa.GND1');
  it('o resistor define a corrente do LED, e o pino invertido não acende', () => {
    const c = led('220 Ω'), liga = 'void setup(){pinMode(4,OUTPUT);digitalWrite(4,HIGH);} void loop(){}';
    const forte = estado(rodar(programa(c, liga), 0.2), 'LED1', 'luz').mA, fraco = estado(rodar(programa(led('10 kΩ'), liga), 0.2), 'LED1', 'luz').mA;
    expect(forte).toBeGreaterThan(8); expect(forte).toBeLessThan(16); expect(fraco).toBeLessThan(0.5);
    const inv = montar('arduino-uno', 'd:led|r:resistor:valor=220 Ω', 'placa.GPIO4 r.1|r.2 d.K|d.A placa.GND1');
    expect(estado(rodar(programa(inv, liga), 0.2), 'LED1', 'luz').mA).toBeLessThan(0.01);
  });
  it('mudar uma linha do código muda o que acontece no circuito', () => {
    const c = led('220 Ω'), aceso = (t: string) => estado(rodar(programa(c, t), 0.2), 'LED1', 'luz').brilho > 0.1;
    expect(aceso('void setup(){pinMode(4,OUTPUT);} void loop(){digitalWrite(4,HIGH);}')).toBe(true);
    expect(aceso('void setup(){pinMode(4,OUTPUT);} void loop(){digitalWrite(4,LOW);}')).toBe(false);
    expect(aceso('void setup(){pinMode(5,OUTPUT);} void loop(){digitalWrite(5,HIGH);}')).toBe(false);
  });
  it('o botão com pull-up lê baixo ao ser pressionado', () => {
    const c = montar('arduino-uno', 'b:botao', 'placa.GPIO2 b.1|b.2 placa.GND1');
    const m = programa(c, 'void setup(){Serial.begin(9600);pinMode(2,INPUT_PULLUP);} void loop(){Serial.println(digitalRead(2));delay(100);}');
    rodar(m, 0.25); m.bancada.definirControle('b', 'pressionado', 1); rodar(m, 0.55);
    const l = m.lerSerial().trim().split('\r\n');
    expect(l[0]).toBe('1'); expect(l.at(-1)).toBe('0');
  });
});

describe('firmware no ATmega328P emulado', () => {
  it('confere a soma do arquivo HEX', () => {
    expect(lerHex(hex)[0]).not.toBe(0xff);
    expect(() => lerHex(hex.replace(/^:10/, ':11'))).toThrow('linha 1');
    expect(() => lerHex(':00000001FE')).toThrow('soma');
    expect(() => lerHex(hex.split(/\r?\n/).slice(0, 5).join('\n'))).toThrow('incompleto');
  });
  it('executa o programa compilado e reage ao sensor, como a simulação comportamental', () => {
    const u1 = id(presenca, 'U1');
    for (const m of [new MotorAvr(presenca, cat, hex), new MotorComportamental(presenca, cat, codigoAtual(presenca, cat).arquivos)]) {
      rodar(m, 1);
      expect(m.lerSerial(), m.modo).toContain('Movimento (U1): nao');
      expect(estado(m, 'K1', 'rele').ligado, m.modo).toBe(false);
      m.bancada.definirControle(u1, m.bancada.controles().find((g) => g.itemId === u1)!.controles[0]!.id, 1);
      rodar(m, 3);
      expect(m.lerSerial(), m.modo).toContain('Movimento (U1): sim');
      expect(estado(m, 'K1', 'rele').ligado, m.modo).toBe(true);
    }
  }, 40_000);
});

describe('projetos prontos', () => {
  it.each(cat.modelos.map((m) => [m.id, m.conteudo] as const))('%s roda sem erro', (_, c) => {
    const m = rodar(new MotorComportamental(c, cat, codigoAtual(c, cat).arquivos), 3);
    expect(m.lerSerial().length).toBeGreaterThan(0);
    // O projeto de MQTT vem sem servidor de propósito, e a simulação avisa.
    expect(m.bancada.retrato().avisos.filter((a) => !a.includes('MQTT'))).toEqual([]);
  });
});
