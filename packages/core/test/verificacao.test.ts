import { describe, expect, it } from 'vitest';
import { REGRAS, registrarRevisao, verificar, alterarParametro, type Nivel, type RegraVerificacao } from '../src/index.ts';
import { cat, montar } from './montar.ts';

const UNO = 'arduino-uno', ESP = 'esp32-devkit', C3 = 'esp32-c3-super-mini', PICO = 'raspberry-pi-pico';
type Circuito = [placa: string, pecas: string, ligacoes: string];
interface Caso { regra: RegraVerificacao; nome: string; nivel: Nivel; texto: RegExp; certo: Circuito; errado: Circuito }

const DHT = 'placa.3V3 u.VCC|placa.GND1 u.GND|placa.GPIO23 u.DATA';
const LED = 'placa.GPIO13 r.1|r.2 l.A|l.K placa.GND1';
const PONTE = 'b.- placa.GND1|h.GND placa.GND1|h.12V b.+|placa.GPIO9 h.ENA|placa.GPIO4 h.IN1|placa.GPIO2 h.IN2|placa.GPIO6 h.IN3|placa.GPIO5 h.IN4|placa.GPIO3 h.ENB|h.OUT1 m.1|h.OUT2 m.2';
const BOMBA = 'placa.GPIO23 r.1|r.2 q.G|q.G d.1|d.2 placa.GND1|q.S placa.GND1|q.D m.-|m.+ f.V+';
const PECAS_BOMBA = 'f:fonte-5v|m:bomba-agua-5v|q:mosfet-irlz44n|r:resistor|d:resistor:valor=10 kΩ|x:diodo-1n4007';

const CASOS: Caso[] = [
  { regra: 'alimentacao', nome: 'tensão fora da faixa', nivel: 'erro', texto: /U1\.3\.3V recebe 5 V/,
    certo: [ESP, 'u:rc522', 'placa.3V3 u.3.3V|placa.GND1 u.GND'], errado: [ESP, 'u:rc522', 'placa.VIN u.3.3V|placa.GND1 u.GND'] },
  { regra: 'alimentacao', nome: 'módulo sem alimentação', nivel: 'erro', texto: /VCC não está ligado/,
    certo: [ESP, 'u:dht22', DHT], errado: [ESP, 'u:dht22', 'placa.GND1 u.GND|placa.GPIO23 u.DATA'] },
  { regra: 'alimentacao', nome: 'polaridade invertida', nivel: 'erro', texto: /GND está ligado a uma alimentação/,
    certo: [ESP, 'u:dht22', DHT], errado: [ESP, 'u:dht22', 'placa.GND1 u.VCC|placa.3V3 u.GND'] },
  { regra: 'alimentacao', nome: 'tensões diferentes unidas', nivel: 'erro', texto: /tensões diferentes/,
    certo: [ESP, 'u:dht22', DHT], errado: [ESP, 'u:dht22', DHT + '|placa.VIN u.VCC'] },
  { regra: 'alimentacao', nome: 'fonte fora da faixa do VIN', nivel: 'erro', texto: /VIN da placa recebe 5 V/,
    certo: [UNO, 'b:bateria-18650:celulas=2 (7,4 V)', 'b.+ placa.VIN|b.- placa.GND1'], errado: [UNO, 'f:fonte-5v', 'f.V+ placa.VIN|f.GND placa.GND1'] },
  { regra: 'alimentacao', nome: 'LED invertido', nivel: 'alerta', texto: /ao contrário/,
    certo: [UNO, 'l:led|r:resistor', LED], errado: [UNO, 'l:led|r:resistor', 'placa.GPIO13 r.1|r.2 l.K|l.A placa.GND1'] },
  { regra: 'alimentacao', nome: 'eletrolítico invertido', nivel: 'erro', texto: /polaridade invertida/,
    certo: [UNO, 'k:capacitor-eletrolitico', 'placa.5V k.+|k.- placa.GND1'], errado: [UNO, 'k:capacitor-eletrolitico', 'placa.5V k.-|k.+ placa.GND1'] },

  { regra: 'tensao-gpio', nome: 'ECHO de 5 V no ESP32', nivel: 'erro', texto: /pode receber 5 V/,
    certo: [ESP, 'u:hc-sr04|a:resistor:valor=10 kΩ|b:resistor:valor=20 kΩ', 'placa.VIN u.VCC|placa.GND1 u.GND|placa.GPIO19 u.TRIG|u.ECHO a.1|a.2 placa.GPIO18|placa.GPIO18 b.1|b.2 placa.GND1'],
    errado: [ESP, 'u:hc-sr04', 'placa.VIN u.VCC|placa.GND1 u.GND|placa.GPIO19 u.TRIG|u.ECHO placa.GPIO18'] },
  { regra: 'tensao-gpio', nome: 'divisor montado ao contrário', nivel: 'erro', texto: /pode receber/,
    certo: [ESP, 'u:hc-sr04|a:resistor:valor=10 kΩ|b:resistor:valor=20 kΩ', 'placa.VIN u.VCC|placa.GND1 u.GND|placa.GPIO19 u.TRIG|u.ECHO a.1|a.2 placa.GPIO18|placa.GPIO18 b.1|b.2 placa.GND1'],
    errado: [ESP, 'u:hc-sr04|a:resistor:valor=1 kΩ|b:resistor:valor=20 kΩ', 'placa.VIN u.VCC|placa.GND1 u.GND|placa.GPIO19 u.TRIG|u.ECHO a.1|a.2 placa.GPIO18|placa.GPIO18 b.1|b.2 placa.GND1'] },
  { regra: 'tensao-gpio', nome: 'potenciômetro em 5 V', nivel: 'erro', texto: /pode receber 5 V/,
    certo: [ESP, 'p:potenciometro', 'placa.3V3 p.1|p.2 placa.GPIO34|p.3 placa.GND1'], errado: [ESP, 'p:potenciometro', 'placa.VIN p.1|p.2 placa.GPIO34|p.3 placa.GND1'] },
  { regra: 'tensao-gpio', nome: 'LDR em 5 V', nivel: 'erro', texto: /pode receber/,
    certo: [ESP, 's:ldr|r:resistor:valor=10 kΩ', 'placa.3V3 s.1|s.2 placa.GPIO34|placa.GPIO34 r.1|r.2 placa.GND1'], errado: [ESP, 's:ldr|r:resistor:valor=10 kΩ', 'placa.VIN s.1|s.2 placa.GPIO34|placa.GPIO34 r.1|r.2 placa.GND1'] },
  { regra: 'tensao-gpio', nome: 'pull-up em 5 V', nivel: 'erro', texto: /pode receber 5 V/,
    certo: [ESP, 'u:ds18b20|r:resistor:valor=4,7 kΩ', 'placa.3V3 u.VDD|u.GND placa.GND1|u.DQ placa.GPIO23|u.DQ r.1|r.2 placa.3V3'], errado: [ESP, 'u:ds18b20|r:resistor:valor=4,7 kΩ', 'placa.VIN u.VDD|u.GND placa.GND1|u.DQ placa.GPIO23|u.DQ r.1|r.2 placa.VIN'] },
  { regra: 'tensao-gpio', nome: 'entrada de 3,3 V com placa de 5 V', nivel: 'erro', texto: /RXD pode receber 5 V/,
    certo: [UNO, 'u:hc-05|a:resistor:valor=10 kΩ|b:resistor:valor=20 kΩ', 'placa.5V u.VCC|placa.GND1 u.GND|placa.GPIO8 u.TXD|placa.GPIO7 a.1|a.2 u.RXD|u.RXD b.1|b.2 placa.GND1'],
    errado: [UNO, 'u:hc-05', 'placa.5V u.VCC|placa.GND1 u.GND|placa.GPIO8 u.TXD|placa.GPIO7 u.RXD'] },
  { regra: 'tensao-gpio', nome: 'nível alto insuficiente', nivel: 'alerta', texto: /3,5 V para reconhecer/,
    certo: [UNO, 'k:rele-5v-1ch', 'placa.5V k.VCC|placa.GND1 k.GND|placa.GPIO7 k.IN'], errado: [ESP, 'k:rele-5v-1ch', 'placa.VIN k.VCC|placa.GND1 k.GND|placa.GPIO23 k.IN'] },

  { regra: 'curto', nome: 'alimentação no GND', nivel: 'erro', texto: /está ligado ao GND/,
    certo: [ESP, 'u:dht22', DHT], errado: [ESP, 'u:dht22', DHT + '|u.VCC u.GND'] },
  { regra: 'curto', nome: 'curto ao apertar o botão', nivel: 'erro', texto: /Quando .* fecha/,
    certo: [ESP, 's:botao', 'placa.GPIO23 s.1|s.2 placa.GND1'], errado: [ESP, 's:botao', 'placa.3V3 s.1|s.2 placa.GND1'] },
  { regra: 'curto', nome: 'diodo invertido', nivel: 'erro', texto: /invertido e conduz/,
    certo: [ESP, 'd:diodo-1n4007', 'placa.VIN d.K|d.A placa.GND1'], errado: [ESP, 'd:diodo-1n4007', 'placa.VIN d.A|d.K placa.GND1'] },
  { regra: 'curto', nome: 'GPIO direto na alimentação', nivel: 'erro', texto: /ligado direto a/,
    certo: [ESP, 'u:dht22|r:resistor:valor=10 kΩ', DHT + '|u.DATA r.1|r.2 placa.3V3'], errado: [ESP, 'u:dht22', DHT + '|u.DATA placa.3V3'] },
  { regra: 'curto', nome: 'shunt entre + e GND', nivel: 'erro', texto: /está ligado ao GND/,
    certo: [ESP, 'f:fonte-5v|u:acs712|m:bomba-agua-5v', 'f.V+ u.IP+|u.IP- m.+|m.- f.GND|f.GND placa.GND1'], errado: [ESP, 'f:fonte-5v|u:acs712', 'f.V+ u.IP+|u.IP- f.GND|f.GND placa.GND1'] },

  { regra: 'conflitos', nome: 'duas saídas unidas', nivel: 'erro', texto: /Duas saídas/,
    certo: [ESP, 'a:hc-sr501|b:hc-sr501', 'placa.VIN a.VCC|placa.VIN b.VCC|a.GND placa.GND1|b.GND placa.GND1|a.OUT placa.GPIO23|b.OUT placa.GPIO19'],
    errado: [ESP, 'a:hc-sr501|b:hc-sr501', 'placa.VIN a.VCC|placa.VIN b.VCC|a.GND placa.GND1|b.GND placa.GND1|a.OUT placa.GPIO23|b.OUT placa.GPIO23'] },
  { regra: 'conflitos', nome: 'dois GPIOs unidos', nivel: 'erro', texto: /ligados entre si/,
    certo: [ESP, 'u:dht22', DHT], errado: [ESP, 'u:dht22', DHT + '|u.DATA placa.GPIO19'] },
  { regra: 'conflitos', nome: 'um pino para duas peças', nivel: 'erro', texto: /em uso por/,
    certo: [ESP, 'a:dht22|s:botao', 'placa.3V3 a.VCC|placa.GND1 a.GND|placa.GPIO23 a.DATA|placa.GPIO19 s.1|s.2 placa.GND1'],
    errado: [ESP, 'a:dht22|s:botao', 'placa.3V3 a.VCC|placa.GND1 a.GND|placa.GPIO23 a.DATA|placa.GPIO23 s.1|s.2 placa.GND1'] },

  { regra: 'gnd-comum', nome: 'fonte externa sem GND comum', nivel: 'erro', texto: /GNDs não estão unidos/,
    certo: [UNO, 'f:fonte-5v|m:servo-sg90', 'f.V+ m.V+|m.GND placa.GND1|f.GND placa.GND1|placa.GPIO9 m.PWM'], errado: [UNO, 'f:fonte-5v|m:servo-sg90', 'f.V+ m.V+|m.GND f.GND|placa.GPIO9 m.PWM'] },
  { regra: 'gnd-comum', nome: 'negativo da fonte solto', nivel: 'erro', texto: /negativo de .* não está ligado/,
    certo: [UNO, 'f:fonte-5v|m:servo-sg90', 'f.V+ m.V+|m.GND placa.GND1|f.GND placa.GND1|placa.GPIO9 m.PWM'], errado: [UNO, 'f:fonte-5v|m:servo-sg90', 'f.V+ m.V+|m.GND placa.GND1|placa.GPIO9 m.PWM'] },

  { regra: 'led', nome: 'LED direto no pino', nivel: 'erro', texto: /sem resistor limitador/,
    certo: [UNO, 'l:led|r:resistor', LED], errado: [UNO, 'l:led', 'placa.GPIO13 l.A|l.K placa.GND1'] },
  { regra: 'led', nome: 'LED RGB com uma cor sem resistor', nivel: 'erro', texto: /cor G.*sem resistor/,
    certo: [UNO, 'l:led-rgb|a:resistor|b:resistor', 'placa.GPIO9 a.1|a.2 l.R|placa.GPIO10 b.1|b.2 l.G|l.COM placa.GND1'], errado: [UNO, 'l:led-rgb|a:resistor', 'placa.GPIO9 a.1|a.2 l.R|placa.GPIO10 l.G|l.COM placa.GND1'] },
  { regra: 'led', nome: 'resistor do lado do catodo vale', nivel: 'erro', texto: /sem resistor/,
    certo: [UNO, 'l:led|r:resistor', 'placa.GPIO13 l.A|l.K r.1|r.2 placa.GND1'], errado: [UNO, 'l:led|m:led', 'placa.GPIO13 l.A|l.K m.A|m.K placa.GND1'] },

  { regra: 'corrente', nome: 'resistor do LED baixo demais', nivel: 'erro', texto: /LED1 pode receber 30 mA/,
    certo: [UNO, 'l:led|r:resistor:valor=220 Ω', LED], errado: [UNO, 'l:led|r:resistor:valor=100 Ω', LED] },
  { regra: 'corrente', nome: 'fita de LEDs no 5 V da placa', nivel: 'erro', texto: /podem consumir 480 mA/,
    certo: [UNO, 'f:fonte-5v|s:ws2812b:quantidade=8', 'f.V+ s.5V|f.GND placa.GND1|s.GND placa.GND1|placa.GPIO7 s.DIN'], errado: [UNO, 's:ws2812b:quantidade=8', 'placa.5V s.5V|s.GND placa.GND1|placa.GPIO7 s.DIN'] },
  { regra: 'corrente', nome: 'fonte externa pequena', nivel: 'erro', texto: /3\.600 mA.*1\.000 mA/,
    certo: [UNO, 'f:fonte-5v:corrente=5 A|s:ws2812b:quantidade=60', 'f.V+ s.5V|f.GND placa.GND1|s.GND placa.GND1|placa.GPIO7 s.DIN'], errado: [UNO, 'f:fonte-5v:corrente=1 A|s:ws2812b:quantidade=60', 'f.V+ s.5V|f.GND placa.GND1|s.GND placa.GND1|placa.GPIO7 s.DIN'] },
  { regra: 'corrente', nome: 'buzzer direto no pino do Pico', nivel: 'erro', texto: /GP16 pode precisar de 30 mA/,
    certo: [PICO, 'z:buzzer|q:transistor-2n2222|r:resistor:valor=1 kΩ', 'placa.GPIO16 r.1|r.2 q.B|q.E placa.GND1|q.C z.-|z.+ placa.3V3'], errado: [PICO, 'z:buzzer', 'placa.GPIO16 z.+|z.- placa.GND1'] },
  { regra: 'corrente', nome: 'transistor sem resistor de base', nivel: 'erro', texto: /base de Q1/,
    certo: [UNO, 'z:buzzer|q:transistor-2n2222|r:resistor:valor=1 kΩ', 'placa.GPIO7 r.1|r.2 q.B|q.E placa.GND1|q.C z.-|z.+ placa.5V'], errado: [UNO, 'z:buzzer|q:transistor-2n2222', 'placa.GPIO7 q.B|q.E placa.GND1|q.C z.-|z.+ placa.5V'] },
  { regra: 'corrente', nome: 'soma dos pinos do Pico', nivel: 'erro', texto: /ao todo/,
    certo: [PICO, 'a:led|b:resistor', 'placa.GPIO0 b.1|b.2 a.A|a.K placa.GND1'],
    errado: [PICO, Array.from({ length: 6 }, (_, i) => `l${i}:led|r${i}:resistor:valor=100 Ω`).join('|'), Array.from({ length: 6 }, (_, i) => `placa.GPIO${i} r${i}.1|r${i}.2 l${i}.A|l${i}.K placa.GND1`).join('|')] },

  { regra: 'pinos', nome: 'sensor analógico em pino digital', nivel: 'erro', texto: /ADC/,
    certo: [ESP, 'u:umidade-solo-capacitivo', 'placa.3V3 u.VCC|u.GND placa.GND1|u.AOUT placa.GPIO34'], errado: [ESP, 'u:umidade-solo-capacitivo', 'placa.3V3 u.VCC|u.GND placa.GND1|u.AOUT placa.GPIO23'] },
  { regra: 'interfaces', nome: 'I2C em pinos diferentes', nivel: 'erro', texto: /SDA diferentes/,
    certo: [ESP, 'a:oled-ssd1306|b:ina219', 'placa.3V3 a.VCC|placa.3V3 b.VCC|a.GND placa.GND1|b.GND placa.GND1|placa.GPIO21 a.SDA|placa.GPIO22 a.SCL|placa.GPIO21 b.SDA|placa.GPIO22 b.SCL'],
    errado: [ESP, 'a:oled-ssd1306|b:ina219', 'placa.3V3 a.VCC|placa.3V3 b.VCC|a.GND placa.GND1|b.GND placa.GND1|placa.GPIO21 a.SDA|placa.GPIO22 a.SCL|placa.GPIO19 b.SDA|placa.GPIO22 b.SCL'] },
  { regra: 'interfaces', nome: 'endereço I2C repetido', nivel: 'erro', texto: /mesmo endereço I2C, 0x3C/,
    certo: [ESP, 'a:oled-ssd1306|b:oled-ssd1306:endereco=0x3D', 'placa.3V3 a.VCC|placa.3V3 b.VCC|a.GND placa.GND1|b.GND placa.GND1|placa.GPIO21 a.SDA|placa.GPIO22 a.SCL|placa.GPIO21 b.SDA|placa.GPIO22 b.SCL'],
    errado: [ESP, 'a:oled-ssd1306|b:oled-ssd1306', 'placa.3V3 a.VCC|placa.3V3 b.VCC|a.GND placa.GND1|b.GND placa.GND1|placa.GPIO21 a.SDA|placa.GPIO22 a.SCL|placa.GPIO21 b.SDA|placa.GPIO22 b.SCL'] },
  { regra: 'inicializacao', nome: 'pino de boot', nivel: 'alerta', texto: /pino 9 da placa.*inicialização/,
    certo: [C3, 'u:dht22', 'placa.3V3 u.VCC|u.GND placa.GND|u.DATA placa.GPIO10'], errado: [C3, 'u:dht22', 'placa.3V3 u.VCC|u.GND placa.GND|u.DATA placa.GPIO9'] },
  { regra: 'inicializacao', nome: 'MOSFET sem resistor no gate', nivel: 'alerta', texto: /não tem resistor para o GND/,
    certo: [ESP, PECAS_BOMBA, BOMBA + '|x.K m.+|x.A m.-|f.GND placa.GND1'], errado: [ESP, PECAS_BOMBA.replace('d:resistor:valor=10 kΩ|', ''), BOMBA.replace('q.G d.1|d.2 placa.GND1|', '') + '|x.K m.+|x.A m.-|f.GND placa.GND1'] },
  { regra: 'entradas-saidas', nome: 'saída em pino só de entrada', nivel: 'erro', texto: /somente entrada/,
    certo: [ESP, 'l:led|r:resistor', 'placa.GPIO23 r.1|r.2 l.A|l.K placa.GND1'], errado: [ESP, 'l:led|r:resistor', 'placa.GPIO34 r.1|r.2 l.A|l.K placa.GND1'] },
  { regra: 'entradas-saidas', nome: 'botão sem pull-down', nivel: 'alerta', texto: /botão solto/,
    certo: [UNO, 's:botao|r:resistor:valor=10 kΩ', 'placa.5V s.1|s.2 placa.GPIO7|placa.GPIO7 r.1|r.2 placa.GND1'], errado: [UNO, 's:botao', 'placa.5V s.1|s.2 placa.GPIO7'] },

  { regra: 'motores', nome: 'motor direto no GPIO', nivel: 'erro', texto: /ligado direto ao pino/,
    certo: [UNO, 'b:bateria-18650:celulas=2 (7,4 V)|h:l298n|m:motor-dc-tt', PONTE], errado: [UNO, 'm:motor-dc-tt', 'placa.GPIO7 m.1|m.2 placa.GND1'] },
  { regra: 'motores', nome: 'servo no 5 V da placa', nivel: 'erro', texto: /pode consumir 700 mA/,
    certo: [UNO, 'f:fonte-5v|m:servo-sg90', 'f.V+ m.V+|m.GND placa.GND1|f.GND placa.GND1|placa.GPIO9 m.PWM'], errado: [UNO, 'm:servo-sg90', 'placa.5V m.V+|m.GND placa.GND1|placa.GPIO9 m.PWM'] },
  { regra: 'motores', nome: 'bomba sem diodo', nivel: 'alerta', texto: /sem diodo de proteção/,
    certo: [ESP, PECAS_BOMBA, BOMBA + '|x.K m.+|x.A m.-|f.GND placa.GND1'], errado: [ESP, PECAS_BOMBA.replace('|x:diodo-1n4007', ''), BOMBA + '|f.GND placa.GND1'] },
];

describe('regras da verificação', () => {
  for (const { regra, nome, nivel, texto, certo, errado } of CASOS) it(`${REGRAS[regra]}: ${nome}`, () => {
    const ok = verificar(montar(...certo), cat).achados.filter((a) => a.regra === regra && a.nivel !== 'info');
    // Alertas legítimos de outra natureza podem existir no circuito correto; o procurado, não.
    expect(ok.filter((a) => a.nivel === 'erro' || texto.test(a.descricao)).map((a) => a.descricao)).toEqual([]);
    const ruins = verificar(montar(...errado), cat).achados;
    const a = ruins.find((x) => x.regra === regra && x.nivel === nivel && texto.test(x.descricao));
    expect(a, ruins.map((x) => `${x.regra} ${x.nivel}: ${x.descricao}`).join('\n')).toBeDefined();
    for (const campo of [a!.consequencia, a!.motivo, a!.correcao]) expect(campo.length).toBeGreaterThan(10);
    expect(a!.componentes.length).toBeGreaterThan(0);
  });

  it('cobre as 12 regras', () => {
    expect([...new Set(CASOS.map((c) => c.regra))].sort()).toEqual(Object.keys(REGRAS).sort());
  });

  it('os modelos prontos não têm erros', () => {
    for (const m of cat.modelos) expect(verificar(m.conteudo, cat).achados.filter((a) => a.nivel === 'erro'), m.id).toEqual([]);
  });

  it('aceita um circuito de motor totalmente isolado pelo relé', () => {
    const v = verificar(montar(UNO, 'k:rele-5v-1ch|f:fonte-5v|m:bomba-agua-5v', 'placa.5V k.VCC|placa.GND1 k.GND|placa.GPIO7 k.IN|f.V+ k.COM|k.NO m.+|m.- f.GND'), cat);
    expect(v.achados.filter((a) => a.nivel === 'erro')).toEqual([]);
  });
});

describe('situação do projeto', () => {
  const alerta = montar(ESP, 'k:rele-5v-1ch', 'placa.VIN k.VCC|placa.GND1 k.GND|placa.GPIO23 k.IN');
  it('sem erros ainda exige revisão humana, que perde a validade se o circuito mudar', () => {
    expect(verificar(alerta, cat).situacao).toBe('aguardando-revisao');
    const revisado = registrarRevisao(alerta, cat, 'Revisor', '', '2026-01-01');
    expect(verificar(revisado, cat).situacao).toBe('revisado');
    expect(verificar({ ...revisado, nome: 'Outro nome', posicoes: { k: { x: 1, y: 1, lado: 'dir' } } }, cat).situacao).toBe('revisado');
    expect(verificar(alterarParametro(revisado, 'k', 'acionamento', 'Nível alto'), cat).situacao).toBe('aguardando-revisao');
    expect(verificar({ ...revisado, ligacoes: revisado.ligacoes.slice(1) }, cat).situacao).toBe('com-erros');
  });
  it('um alerta que o revisor não leu invalida a revisão', () => {
    const r = registrarRevisao(alerta, cat, 'Revisor', '', '2026-01-01');
    expect(verificar({ ...r, revisao: { ...r.revisao!, alertas: [] } }, cat).situacao).toBe('aguardando-revisao');
  });
  it('com erro não há revisão', () => {
    const c = montar(UNO, 'l:led', 'placa.GPIO13 l.A|l.K placa.GND1');
    expect(verificar(c, cat).situacao).toBe('com-erros');
    expect(() => registrarRevisao(c, cat, 'Revisor', '', '')).toThrow(/erros/);
  });
  it('peça fora do catálogo impede a validação', () => {
    const c = { ...alerta, itens: [...alerta.itens, { id: 'z', componenteId: 'nao-existe', ref: 'Z1', parametros: {} }] };
    expect(verificar(c, cat)).toMatchObject({ situacao: 'com-erros' });
    expect(verificar(c, cat).naoVerificado).toHaveLength(1);
  });
  it('sem ligações não há o que verificar', () => {
    expect(verificar({ ...alerta, ligacoes: [] }, cat).situacao).toBe('sem-circuito');
  });
});
