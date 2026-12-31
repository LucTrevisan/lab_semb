import { codigoAtual, conteudoVazio } from '@openlab/core';
import { describe, expect, it } from 'vitest';
import { cat } from '../../core/test/montar.ts';
import { MotorComportamental } from '../src/index.ts';

function motor(codigo: string, placaId = 'arduino-uno', outros: { nome: string; texto: string }[] = []) {
  return new MotorComportamental({ ...conteudoVazio('T'), placaId }, cat, [{ nome: 'principal.ino', texto: codigo }, ...outros]);
}
/** Executa o corpo do setup e devolve o que saiu na serial, linha por linha. */
function rodar(corpo: string, fora = '', placaId?: string, segundos = 0.5) {
  const m = motor(`${fora}\nvoid setup(){Serial.begin(115200);\n${corpo}\n}\nvoid loop(){}`, placaId);
  m.executar(segundos * 1e6, () => false);
  if (m.erro) throw new Error(m.erro.mensagem);
  return m.lerSerial().split('\r\n').slice(0, -1);
}
const p = (...e: string[]) => e.map((x) => `Serial.println(${x});`).join('');
const erro = (codigo: string, placaId?: string): { mensagem: string; linha: number } => {
  try { const m = motor(codigo, placaId); m.executar(5e5, () => false); return { mensagem: m.erro?.mensagem ?? 'sem erro', linha: m.erro?.linha ?? 0 }; }
  catch (e) { return { mensagem: (e as Error).message, linha: (e as { linha: number }).linha }; }
};

describe('números', () => {
  it('no Uno, int tem 16 bits e estoura; no ESP32, tem 32', () => {
    const c = 'int x = 32767; x++; Serial.println(x); int y = 300 * 300; Serial.println(y); unsigned int u = 0; u--; Serial.println(u);';
    expect(rodar(c)).toEqual(['-32768', '24464', '65535']);
    expect(rodar(c, '', 'esp32-devkit')).toEqual(['32768', '90000', '4294967295']);
  });
  it('byte, long e unsigned long', () => {
    expect(rodar('byte b = 250; b += 10; Serial.println(b); int8_t s = 127; s++; Serial.println(s); long l = 100000L * 30000; Serial.println(l); unsigned long m = 4294967295UL; m += 2; Serial.println(m); Serial.println((unsigned long)5 - 6);'))
      .toEqual(['4', '-128', '-1294967296', '1', '4294967295']);
  });
  it('divisão inteira, resto, deslocamento e bits', () => {
    expect(rodar(p('7 / 2', '-7 / 2', '-7 % 3', '7 / 2.0', '1 << 4', '-16 >> 2', '0xF0 & 0x3C', '5 ^ 1', '~0', '!3', '0b101', '010'))).toEqual(['3', '-3', '-1', '3.50', '16', '-4', '48', '4', '-1', '0', '5', '8']);
  });
  it('float tem 32 bits e o print arredonda como pedido', () => {
    expect(rodar(`float f = 0.1; ${p('f * 3', 'f == 0.1f', '1.0 / 3, 4', 'sqrt(2)', 'String(3.14159, 3)', 'String(4.0, 0)', '(int)3.99', 'round(2.5)', '100 * 1.1')}`)).toEqual(['0.30', '1', '0.3333', '1.41', '3.142', ' 4', '3', '3', '110.00']);
  });
  it('comparação entre com e sem sinal segue as regras do C++', () => {
    expect(rodar('int a = -1; unsigned int b = 1; Serial.println(a < b); Serial.println(a < 1L);')).toEqual(['0', '1']);
  });
  it('funções do Arduino', () => {
    expect(rodar(p('map(512, 0, 1023, 0, 255)', 'constrain(300, 0, 255)', 'min(3, 4.5)', 'max(2, 7)', 'abs(-5)', 'sq(4)', 'bitRead(5, 2)', 'highByte(0x1234)', '255, HEX', '5, BIN', '-1, HEX', "'A'", "'A' + 1", "char('A' + 1)"))).toEqual(['127', '255', '3.00', '7', '5', '16', '1', '18', 'FF', '101', 'FFFFFFFF', 'A', '66', 'B']);
  });
});

describe('textos', () => {
  it('String: juntar, procurar, cortar e alterar', () => {
    expect(rodar(`String s = "Temp: "; s += 25; s += 'C'; Serial.println(s); Serial.println(s.length()); Serial.println(s.substring(6, 8).toInt() + 1); Serial.println(s.indexOf("p:"));
      s.replace("Temp", "T"); s.toUpperCase(); Serial.println(s); String t = "  oi "; t.trim(); Serial.println(t + "|" + 1.5 + true); Serial.println(t == "oi"); s[0] = 'X'; Serial.println(s); Serial.println(s.charAt(1));`))
      .toEqual(['Temp: 25C', '9', '26', '3', 'T: 25C', 'oi|1.501', '1', 'X: 25C', ':']);
  });
  it('char[], sprintf e funções de C', () => {
    expect(rodar(`char b[24]; sprintf(b, "%03d-%5.1f|%-4s|%X", 7, 2.5, "ab", 255); Serial.println(b); Serial.println(strlen(b)); char c[] = "abc"; c[1] = 'X'; Serial.println(c); Serial.println(sizeof(c)); Serial.println(strcmp("a", "a") == 0); strcpy(c, "zz"); Serial.println(c); Serial.println(atoi("42x"));`))
      .toEqual(['007-  2.5|ab  |FF', '17', 'aXc', '4', '1', 'zz', '42']);
  });
  it('conta os bytes de letras acentuadas, como a placa', () => { expect(rodar('Serial.println(String("é").length()); Serial.println("25 °C");')).toEqual(['2', '25 °C']); });
});

describe('estruturas', () => {
  it('laços, switch, vetores e funções com referência', () => {
    expect(rodar('int v[] = {3, 1, 2}; ordenar(v, 3); for (int i = 0; i < 3; i++) Serial.print(v[i]); Serial.println(); int a = 1, b = 2; trocar(a, b); Serial.println(a * 10 + b); dobro(&a); Serial.println(a); for (int x : v) { if (x == 2) continue; Serial.print(x); } Serial.println(); switch (a) { case 4: Serial.print("quatro "); case 5: Serial.println("cinco"); break; default: Serial.println("outro"); }',
      'void ordenar(int *v, int n) { for (int i = 0; i < n; i++) for (int j = i + 1; j < n; j++) if (v[j] < v[i]) { int t = v[i]; v[i] = v[j]; v[j] = t; } } void trocar(int &a, int &b) { int t = a; a = b; b = t; } void dobro(int *p) { *p = *p * 2; }')).toEqual(['123', '21', '4', '13', 'quatro cinco']);
  });
  it('struct é copiada na atribuição e alterada por ponteiro', () => {
    expect(rodar('Led a = {13, false}; Led b = a; b.pino = 9; ligar(&a); Serial.println(a.pino * 10 + a.ligado); Serial.println(b.pino * 10 + b.ligado); Led v[2]; v[1].pino = 7; v[1].pino++; Serial.println(v[1].pino);', 'struct Led { int pino; bool ligado; }; void ligar(Led *l) { l->ligado = true; }')).toEqual(['131', '90', '8']);
  });
  it('enum, static, #define, ternário e função chamada antes de existir', () => {
    expect(rodar('Serial.println(LIGADO); Serial.println((int)Modo::RAPIDO); conta(); conta(); Serial.println(conta()); Serial.println(DOBRO(3 + 1)); Serial.println(x > 1 ? "sim" : "nao");', 'enum Estado { DESLIGADO, LIGADO }; enum class Modo { LENTO = 5, RAPIDO }; int x = 2;\n#define DOBRO(a) ((a) * 2)\nint conta() { static int n = 10; n++; return n; }')).toEqual(['1', '6', '13', '8', 'sim']);
  });
  it('curto-circuito, pré e pós-incremento', () => {
    expect(rodar('int i = 0; if (false && i++ > 0) {} int a = i++ + ++i; Serial.println(a); Serial.println(i); int v[3] = {0}; int k = 0; v[k++] += 5; v[k++] = 6; Serial.println(v[0] * 100 + v[1] * 10 + k);')).toEqual(['2', '2', '562']);
  });
  it('matriz de duas dimensões e condicionais do pré-processador', () => {
    expect(rodar('Serial.println(m[1][2]);\n#if defined(ESP32)\nSerial.println("esp");\n#elif defined(__AVR__)\nSerial.println("avr");\n#else\nSerial.println("outra");\n#endif', 'const int m[2][3] = {{1, 2, 3}, {4, 5, 6}};')).toEqual(['6', 'avr']);
  });
  it('junta os arquivos .h e .cpp do projeto', () => {
    const m = motor('#include "util.h"\nvoid setup(){Serial.begin(9600);Serial.println(soma(2,3));}\nvoid loop(){}', 'arduino-uno', [{ nome: 'util.h', texto: '#pragma once\nint soma(int a, int b);' }, { nome: 'util.cpp', texto: '#include "util.h"\nint soma(int a, int b) { return a + b; }' }]);
    m.executar(1e5, () => false);
    expect(m.lerSerial()).toBe('5\r\n');
  });
});

describe('tempo e pinos', () => {
  it('delay e millis andam no tempo simulado', () => { expect(rodar('delay(120); Serial.println(millis()); delayMicroseconds(500); unsigned long t = micros(); delay(2); Serial.println((micros() - t) / 1000);')).toEqual(['120', '2']); });
  it('um laço sem fim não trava a simulação', () => {
    const m = motor('void setup(){Serial.begin(9600);while(true){}}\nvoid loop(){}');
    m.executar(1e5, () => false);
    expect(m.agora()).toBeGreaterThanOrEqual(1e5); expect(m.erro).toBeNull();
  });
  it('lê da serial o que a pessoa envia', () => {
    const m = motor('void setup(){Serial.begin(9600);}\nvoid loop(){if(Serial.available()){int n=Serial.parseInt();String r=Serial.readStringUntil(\'\\n\');Serial.println(n*2);Serial.println(r);}}');
    m.executar(1e4, () => false); m.enviarSerial('21 ok\n'); m.executar(3e6, () => false);
    expect(m.lerSerial()).toBe('42\r\n ok\r\n');
  });
});

describe('erros com a linha e a causa', () => {
  const p1 = 'void setup() {\n', p2 = '\n}\nvoid loop() {}';
  it.each([
    [`${p1}int x = 1${p2}`, /ponto e vírgula/, 2], [`${p1}y = 3;${p2}`, /"y" não foi declarado/, 2], [`${p1}if (true) {${p2}`, /Falta fechar uma chave|terminou/, undefined],
    [`${p1}ligarLed();${p2}`, /ligarLed\(\) não existe/, 2], [`${p1}int v[3]; int i = 5; v[i] = 1;${p2}`, /Posição 5 fora do vetor/, 2], [`${p1}int z = 0; int r = 5 / z;${p2}`, /Divisão por zero/, 2],
    [`${p1}digitalWrite(13);${p2}`, /Faltam valores em digitalWrite/, 2], [`${p1}pinMode(99, OUTPUT);${p2}`, /pino 99 não existe/, 2], [`${p1}Serial.println("a" + 1);${p2}`, /não junta textos/, 2],
    ['class A {};\nvoid setup() {}\nvoid loop() {}', /classes criadas no programa/, 1], ['#include <Keypad.h>\nvoid setup() {}\nvoid loop() {}', /não tem a biblioteca Keypad\.h/, 1], ['void setup() {}', /Falta a função void loop/, 1],
    ['#include <WiFi.h>\nvoid setup() {}\nvoid loop() {}', /WiFi\.h não serve para a placa Arduino Uno/, 1], ['int f(int n) { return f(n + 1); }\nvoid setup() { f(0); }\nvoid loop() {}', /Muitas chamadas/, 1],
    [`${p1}char c[3]; strcpy(c, "abcd");${p2}`, /não cabe no vetor/, 2],
  ])('%#', (codigo, texto, linha) => { const e = erro(codigo); expect(e.mensagem).toMatch(texto); if (linha) expect(e.linha).toBe(linha); });
});

it('conta as conversas do programa com cada peça', () => {
  const c = cat.modelos.find((m) => m.id === 'monitor-ambiente-esp32c3')!.conteudo, m = new MotorComportamental(c, cat, codigoAtual(c, cat).arquivos);
  const de = (tipo: string) => m.bancada.retrato().pecas.find((x) => x.itemId === c.itens.find((i) => i.componenteId === tipo)!.id)!.acessos;
  expect(de('dht22')).toBe(0);
  m.executar(6e6, () => false);
  const [sensor, tela] = [de('dht22'), de('oled-ssd1306')];
  expect(sensor).toBeGreaterThan(0); expect(tela).toBeGreaterThan(0);
  m.executar(12e6, () => false); expect(de('dht22')).toBeGreaterThan(sensor);
  // Um LED não conversa: recebe só o nível do pino.
  expect(m.bancada.retrato().pecas.find((x) => x.itemId === c.itens.find((i) => i.componenteId.startsWith('led'))!.id)!.acessos).toBe(0);
});
