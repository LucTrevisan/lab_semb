import { aplicarProposta, codigoAtual, conteudoVazio, type ConteudoProjeto } from '@openlab/core';
import { describe, expect, it } from 'vitest';
import { cat } from '../../core/test/montar.ts';
import { MotorComportamental, type RespostaWeb } from '../src/index.ts';

const abrir = (c: ConteudoProjeto) => new MotorComportamental(c, cat, codigoAtual(c, cat).arquivos);
function pedir(m: MotorComportamental, caminho: string, ms = 60): RespostaWeb {
  m.pedirWeb({ id: 1, metodo: 'GET', caminho, corpo: '' }); m.executar(m.agora() + ms * 1000, () => false);
  if (m.erro) throw new Error(m.erro.mensagem);
  return m.respostasWeb()[0]!;
}
const motores = (m: MotorComportamental) => m.bancada.retrato().pecas.filter((p) => p.estado?.tipo === 'motor').map((p) => (p.estado as { velocidade: number }).velocidade);

describe('página servida pela placa', () => {
  const carrinho = cat.modelos.find((m) => m.id === 'carrinho-wifi')!.conteudo;
  it('abre a página, dirige pelos comandos e para quando o celular fica em silêncio', () => {
    const m = abrir(carrinho);
    m.executar(1e5, () => false);
    expect(m.estadoWeb()).toEqual({ ip: '192.168.4.1', rede: 'Carrinho', senha: 'troque-esta-senha' });
    const r = pedir(m, '/');
    expect(r).toMatchObject({ status: 200, tipo: 'text/html; charset=utf-8' });
    expect((r as { corpo: string }).corpo).toContain('Avançar');
    motores(m); expect(pedir(m, '/comando?peca=u1&acao=frente&valor=255')).toMatchObject({ status: 200 });
    motores(m); m.executar(m.agora() + 1e5, () => false);
    let [e, d] = motores(m); expect(e).toBeGreaterThan(0.5); expect(d).toBeCloseTo(e!, 2);
    pedir(m, '/comando?peca=u1&acao=esquerda&valor=200'); motores(m); m.executar(m.agora() + 1e5, () => false);
    [e, d] = motores(m); expect(e).toBe(0); expect(d).toBeGreaterThan(0.3);
    m.executar(m.agora() + 1e6, () => false); motores(m); m.executar(m.agora() + 1e5, () => false);
    expect(motores(m)).toEqual([0, 0]);
    expect(pedir(m, '/nada')).toMatchObject({ status: 404 });
  });
  it('mostra leituras em JSON e aceita cores e ângulos', () => {
    let n = 0;
    const c = aplicarProposta(conteudoVazio('T'), [{ tipo: 'placa', placaId: 'esp32-devkit', motivo: '' }, ...['U1:dht22', 'LED1:led-rgb', 'M1:servo-sg90', 'K1:rele-5v-1ch', 'LED2:ws2812b'].map((s) => ({ tipo: 'adicionar' as const, ref: s.split(':')[0]!, componenteId: s.split(':')[1]!, parametros: {}, motivo: '' }))], cat, () => `n${++n}`).conteudo;
    const m = abrir({ ...c, logica: { ...c.logica, pagina: { rede: 'Sala 1' } } });
    m.executar(3e6, () => false);
    const j = JSON.parse((pedir(m, '/leituras') as { corpo: string }).corpo) as Record<string, string>;
    expect(j['Temperatura (U1)']).toMatch(/^\d+\.\d °C$/);
    for (const q of ['peca=led1&acao=cor&valor=azul', 'peca=m1&acao=angulo&valor=45', 'peca=k1&acao=ligar&valor=', 'peca=led2&acao=cor&valor=verde']) expect(pedir(m, `/comando?${q}`)).toMatchObject({ status: 200 });
    m.bancada.retrato(); m.executar(m.agora() + 2e5, () => false);
    const por = Object.fromEntries(m.bancada.retrato().pecas.map((p) => [p.ref, p.estado]));
    expect(por.K1).toMatchObject({ ligado: true }); expect(por.LED1).toMatchObject({ r: 0, g: 0 }); expect((por.LED1 as { b: number }).b).toBeGreaterThan(0);
    expect((por.M1 as { angulo: number }).angulo).toBeCloseTo(45, 0); const fita = (por.LED2 as { leds: number[][] }).leds[0]!; expect([fita[0], fita[2]]).toEqual([0, 0]); expect(fita[1]).toBeGreaterThan(0);
  });
  const programa = (rede: string, laco: string) => new MotorComportamental({ ...conteudoVazio('T'), placaId: 'esp32-devkit' }, cat, [{ nome: 'principal.ino', texto: `#include <WiFi.h>\n#include <WebServer.h>\nWebServer s(80);\nvoid ola(){ s.send(200, "text/plain", "Olá " + s.arg("nome") + s.method()); }\nvoid muda(){}\nvoid setup(){ WiFi.softAP("R", ${rede}); s.on("/", HTTP_GET, ola); s.on("/muda", muda); s.begin(); }\nvoid loop(){ ${laco} }` }]);
  it('código escrito à mão: acentos nos dois sentidos e função que não responde', () => {
    const m = programa('"12345678"', 's.handleClient();'); m.executar(1e5, () => false);
    expect(pedir(m, '/?nome=Jos%C3%A9')).toMatchObject({ corpo: 'Olá José1' });
    expect(pedir(m, '/muda')).toMatchObject({ falha: expect.stringContaining('não respondeu') });
  });
  it('explica senha curta, servidor fechado e laço que não atende', () => {
    const curta = programa('"123"', 's.handleClient();'); curta.executar(1e5, () => false);
    expect(pedir(curta, '/')).toMatchObject({ falha: expect.stringContaining('não abriu') });
    expect(curta.bancada.retrato().avisos.join()).toContain('8 caracteres');
    const surdo = programa('"12345678"', 'delay(10);'); surdo.executar(1e5, () => false);
    expect(pedir(surdo, '/', 9000)).toMatchObject({ falha: expect.stringContaining('handleClient') });
  });
  it('texto bruto conta as linhas para apontar o erro no lugar certo', () => {
    const m = new MotorComportamental({ ...conteudoVazio('T'), placaId: 'esp32-devkit' }, cat, [{ nome: 'principal.ino', texto: 'const char P[] = R"X(a "b" \\n\n)c)X";\nvoid setup(){ Serial.begin(9600); Serial.println(P); int v[1]; int i = 3;\nv[i] = 1; }\nvoid loop(){}' }]);
    m.executar(2e5, () => false);
    expect(m.lerSerial()).toBe('a "b" \\n\n)c\r\n'); expect(m.erro?.linha).toBe(4);
  });
});
