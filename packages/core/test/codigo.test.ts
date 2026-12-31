import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { carregarCatalogo } from '../../../apps/server/src/catalogo.ts';
import { assinar,
  adicionarItem, analisarCodigo, aplicarProposta, bibliotecasDoCodigo, calcularRedes, codigoAtual, compararTextos, conectar, ConteudoProjeto, conteudoVazio, editarArquivos,
  explicarTrecho, gerarCodigo, interpretarTexto, ligarAutomaticamente, removerItem, zipDoSketch, type Componente, type Operacao, type Ponta,
} from '../src/index.ts';

const cat = carregarCatalogo(resolve(import.meta.dirname, '../../../catalogo'));
const modelo = cat.modelos.find((m) => m.id === 'monitor-ambiente-esp32c3')!.conteudo;
const comp = (id: string) => cat.componentes.find((c) => c.id === id)!;
const p = (s: string): Ponta => { const [item, ...pino] = s.split('.'); return { item: item!, pino: pino.join('.') }; };
const ids = () => { let n = 0; return () => `n${++n}`; };
function montar(placaId: string, pecas: string, ligacoes: string): ConteudoProjeto {
  let c: ConteudoProjeto = { ...conteudoVazio('T'), placaId };
  for (const s of pecas.split(' ')) { const [id, tipo] = s.split(':'); c = adicionarItem(c, comp(tipo!), id!); }
  ligacoes.split('|').forEach((s, i) => { const [a, b] = s.trim().split(' '); c = conectar(c, `l${i}`, p(a!), p(b!)); });
  return ConteudoProjeto.parse(c);
}
const programa = (c: ConteudoProjeto) => gerarCodigo(c, cat).arquivos[0]!.texto;
const problemas = (c: ConteudoProjeto) => gerarCodigo(c, cat).problemas.map((x) => x.texto).join('\n');

describe('geração de código', () => {
  it('projeto de validação: pinos, sensor, display, LED e serial vêm do projeto', () => {
    const { arquivos, problemas: ps, bibliotecas } = gerarCodigo(modelo, cat);
    const t = arquivos[0]!.texto;
    expect(ps).toEqual([]);
    for (const x of ['const int PINO_U1 = 10;', 'Wire.begin(PINO_SDA, PINO_SCL);', 'DHT u1_sensor(PINO_U1, DHT22);', '0x3C', 'led1_cor(true, false, false);', 'Serial.println(', '!u1_ok']) expect(t).toContain(x);
    expect(bibliotecas).toEqual(['Adafruit GFX Library', 'Adafruit SSD1306', 'DHT sensor library']);
    expect(t).not.toContain('MQTT');
  });

  it('MQTT é opcional, e a senha do Wi-Fi não fica no projeto', () => {
    const c = { ...modelo, logica: { ...modelo.logica, mqtt: { servidor: '10.0.0.5', porta: 1883, topico: 'sala' } } };
    const g = gerarCodigo(c, cat);
    expect(g.arquivos.map((a) => a.nome)).toEqual(['principal.ino', 'segredos.h']);
    expect(g.arquivos[0]!.texto).toContain('mqtt.publish("sala/u1/temperatura"');
    expect(gerarCodigo({ ...c, placaId: 'arduino-uno' }, cat).problemas[0]!.texto).toMatch(/não tem Wi-Fi/);
  });

  it('página de controle: a placa cria a rede, serve os botões e para os motores sem comando', () => {
    const c = cat.modelos.find((m) => m.id === 'carrinho-wifi')!.conteudo, g = gerarCodigo(c, cat), t = g.arquivos[0]!.texto;
    expect(g.problemas).toEqual([]);
    expect(g.arquivos.map((a) => a.nome)).toEqual(['principal.ino', 'segredos.h', 'pagina.h']);
    for (const x of ['WiFi.softAP(REDE_DA_PLACA, SENHA_DA_PLACA);', 'servidor.on("/comando", receberComando);', 'valor = constrain(valor, 0, 255);', 'u1_mover(-valor, -valor);', 'pararSemComando();']) expect(t).toContain(x);
    for (const x of ['data-acao="frente"', 'data-acao="parar"', 'type="range"']) expect(g.arquivos[2]!.texto).toContain(x);
    expect(analisarCodigo(codigoAtual(c, cat))).toEqual([]);
    expect(gerarCodigo({ ...c, placaId: 'arduino-uno' }, cat).problemas.map((p) => p.texto).join()).toMatch(/não tem Wi-Fi. A página/);
  });
  it('a página não comanda peça que já tem regra, e o nome do projeto não vira marcação', () => {
    const c = { ...modelo, nome: '<b>A"&</b>', logica: { ...modelo.logica, pagina: { rede: 'Sala' } } }, g = gerarCodigo(c, cat);
    expect(g.arquivos[0]!.texto).not.toContain('receberComando');
    expect(g.arquivos[0]!.texto).toContain('servidor.on("/leituras", enviarLeituras);');
    expect(g.arquivos.find((a) => a.nome === 'pagina.h')!.texto).not.toContain('<b>A');
  });

  it('mudar uma ligação muda o pino no código', () => {
    const c = { ...modelo, ligacoes: modelo.ligacoes.map((l) => (l.de.pino === 'GPIO10' ? { ...l, de: { item: 'placa', pino: 'GPIO4' } } : l)) };
    expect(programa(c)).toContain('const int PINO_U1 = 4;');
  });

  it('segue resistor e transistor e inverte a lógica quando a carga vai do positivo ao pino', () => {
    expect(programa(montar('arduino-uno', 'l:led r:resistor', 'placa.5V r.1|r.2 l.A|l.K placa.GPIO7'))).toMatch(/PINO_LED1 = 7;[\s\S]*digitalWrite\(PINO_LED1, HIGH\)/);
    expect(programa(montar('arduino-uno', 'l:led r:resistor', 'placa.GPIO7 r.1|r.2 l.A|l.K placa.GND1'))).toMatch(/digitalWrite\(PINO_LED1, LOW\)/);
    const q = montar('arduino-uno', 'm:motor-dc-tt q:mosfet-irlz44n r:resistor', 'placa.GPIO5 r.1|r.2 q.G|q.S placa.GND1|q.D m.2|m.1 placa.5V');
    expect(programa(q)).toContain('const int PINO_M1 = 5;');
  });

  it('compensa o divisor de tensão de um sensor de 5 V', () => {
    const r = aplicarProposta(conteudoVazio('T'), [{ tipo: 'placa', placaId: 'esp32-devkit', motivo: '' }, { tipo: 'adicionar', ref: 'U1', componenteId: 'acs712', parametros: {}, motivo: '' }], cat, ids());
    expect(programa(r.conteudo)).toContain('* 3.3 / 4095 * 1.5;');
  });

  it('recusa usos que o pino não permite', () => {
    expect(problemas(montar('esp32-devkit', 'l:led', 'placa.GPIO34 l.A|l.K placa.GND1'))).toMatch(/somente entrada/);
    expect(problemas(montar('arduino-uno', 'v:potenciometro', 'placa.GPIO7 v.2'))).toMatch(/conversor analógico/);
    expect(problemas(montar('arduino-uno', 'd:lcd-1602-i2c', 'placa.GPIO7 d.SDA|placa.GPIO8 d.SCL'))).toMatch(/A4/);
    expect(problemas(montar('arduino-uno', 'm:motor-dc-tt', 'placa.GPIO7 m.1|m.2 placa.GND1'))).toMatch(/não fornece corrente/);
    expect(problemas(montar('arduino-uno', 'a:led b:led', 'placa.GPIO7 a.A|a.K placa.GND1|placa.GPIO7 b.A|b.K placa.GND1'))).toMatch(/em uso por LED1 e por LED2/);
    const adc2 = montar('esp32-devkit', 'v:potenciometro', 'placa.GPIO25 v.2');
    expect(problemas(adc2)).toBe('');
    expect(problemas({ ...adc2, logica: { ...adc2.logica, mqtt: { servidor: 'x', porta: 1883, topico: 'a' } } })).toMatch(/ADC2/);
  });

  it('texto do usuário não escapa para dentro do código', () => {
    const t = programa({ ...modelo, nome: 'Fim */ int x; \\', autor: 'a\n*/ b' });
    expect(t.indexOf('*/')).toBe(t.indexOf('*/\n\n#include'));
  });

  it('sem didática, não há comentários explicativos', () => {
    expect(programa({ ...modelo, codigo: { ...modelo.codigo, didatico: false } })).not.toMatch(/millis\(\) permite|\/\/~/);
  });
});

describe('projetos prontos', () => {
  it.each(cat.modelos.map((m) => [m.id, m] as const))('%s: sem erro de ligação, de código ou de chaves', (_, m) => {
    expect(calcularRedes(m.conteudo, cat).filter((r) => r.problema)).toEqual([]);
    expect(gerarCodigo(m.conteudo, cat).problemas.filter((x) => x.nivel === 'erro' || /ignorada|fora do código|nenhuma regra/.test(x.texto))).toEqual([]);
    expect(analisarCodigo(codigoAtual(m.conteudo, cat))).toEqual([]);
  });
  it('são os 13 pedidos, o de validação e o carrinho por Wi-Fi', () => expect(cat.modelos).toHaveLength(15));
});

describe('ligação automática', () => {
  const comCodigo = cat.componentes.filter((c): c is Componente & { codigo: NonNullable<Componente['codigo']> } => !!c.codigo);
  it.each(cat.placas.map((x) => x.id))('%s: cada componente com código fica ligado sem conflito', (placaId) => {
    for (const k of comCodigo) {
      const r = aplicarProposta(conteudoVazio('T'), [{ tipo: 'placa', placaId, motivo: '' }, { tipo: 'adicionar', ref: 'X', componenteId: k.id, parametros: {}, motivo: '' }], cat, ids());
      const g = gerarCodigo(r.conteudo, cat);
      expect(calcularRedes(r.conteudo, cat).filter((x) => x.problema), k.id).toEqual([]);
      expect(g.problemas.filter((x) => !/nenhuma regra/.test(x.texto)), `${k.id} em ${placaId}`).toEqual([]);
      const alertas = r.conteudo.ligacoes.flatMap((l) => [l.de, l.para]).filter((x) => x.item === 'placa')
        .filter((x) => cat.placas.find((b) => b.id === placaId)!.pinos.find((y) => y.id === x.pino)!.avisos.some((a) => a.nivel === 'alerta'));
      expect(alertas, `${k.id} em ${placaId} usa pino com restrição`).toEqual([]);
    }
  });

  it('nunca leva 5 V a um GPIO de 3,3 V', () => {
    const r = aplicarProposta(conteudoVazio('T'), [{ tipo: 'placa', placaId: 'esp32-devkit', motivo: '' }, { tipo: 'adicionar', ref: 'U1', componenteId: 'hc-sr04', parametros: {}, motivo: '' }], cat, ids());
    const direto = calcularRedes(r.conteudo, cat).find((x) => x.pontas.some((y) => y.pino === 'ECHO'))!;
    expect(direto.pontas.some((y) => y.item === 'placa')).toBe(false);
    expect(r.conteudo.itens.map((i) => i.parametros.valor).filter(Boolean)).toEqual(['10 kΩ', '20 kΩ']);
  });

  it('não altera ligações existentes e avisa quando faltam pinos', () => {
    expect(ligarAutomaticamente(modelo, cat, ids()).conteudo).toEqual(modelo);
    let c: ConteudoProjeto = { ...conteudoVazio('T'), placaId: 'esp32-c3-super-mini' };
    const novo = ids();
    for (let i = 0; i < 3; i++) c = adicionarItem(c, comp('l298n'), novo());
    const r = ligarAutomaticamente(c, cat, novo);
    expect(r.avisos.join()).toMatch(/Faltam pinos livres/);
    expect(gerarCodigo(r.conteudo, cat).problemas.filter((x) => x.nivel === 'erro')).toEqual([]);
  });
});

describe('proposta em texto', () => {
  const pecas = (t: string, c = conteudoVazio('T')) => interpretarTexto(t, c, cat).operacoes.map((o) => (o.tipo === 'placa' ? o.placaId : o.tipo === 'adicionar' ? o.componenteId : o.tipo));
  it('entende o exemplo do escopo, sem IA', () => {
    expect(pecas('Desenvolva um sistema de irrigação automática utilizando ESP32-C3, sensor de umidade do solo, display OLED e módulo relé.').sort())
      .toEqual(['esp32-c3-super-mini', 'oled-ssd1306', 'rele-5v-1ch', 'umidade-solo-capacitivo']);
  });
  it('distingue placas parecidas, conta quantidades e não repete o que já existe', () => {
    expect(pecas('Raspberry Pi Pico W com dois botões e um LED')).toEqual(['raspberry-pi-pico-w', 'botao', 'botao', 'led']);
    expect(pecas('LED RGB no Arduino Nano')).toEqual(['arduino-nano', 'led-rgb']);
    expect(pecas('use um DHT22 e um display OLED', modelo)).toEqual([]);
    expect(pecas('bom dia')).toEqual([]);
  });

  const op = (o: object) => o as Operacao;
  it('recusa com motivo o que não existe ou não cabe', () => {
    const r = aplicarProposta(modelo, [
      op({ tipo: 'adicionar', ref: 'Z1', componenteId: 'nave', parametros: {}, motivo: '' }), op({ tipo: 'remover', ref: 'Q9', motivo: '' }), op({ tipo: 'ligar', de: 'Placa.GPIO99', para: 'U1.DATA', motivo: '' }),
      op({ tipo: 'regra', condicoes: [{ ref: 'U1', leitura: 'pressao', op: 'maior', valor: 1 }], acao: { ref: 'LED1', comando: 'desligar', argumento: '' }, motivo: '' }),
      op({ tipo: 'regra', condicoes: [{ ref: 'U1', leitura: 'umidade', op: 'maior', valor: 1 }], acao: { ref: 'LED1', comando: 'cor', argumento: 'bege' }, motivo: '' }),
    ], cat, ids());
    expect(r.recusadas).toHaveLength(5);
    expect(r.conteudo).toEqual(modelo);
  });

  it('trocar a placa refaz as ligações e mantém as regras', () => {
    const r = aplicarProposta(modelo, [op({ tipo: 'placa', placaId: 'arduino-uno', motivo: '' })], cat, ids());
    expect(r.conteudo.logica.regras).toEqual(modelo.logica.regras);
    expect(gerarCodigo(r.conteudo, cat).problemas).toEqual([]);
    expect(programa(r.conteudo)).toContain('PINO_SDA = A4');
  });

  it('remover a peça remove as regras dela', () => expect(removerItem(modelo, modelo.itens.find((i) => i.ref === 'U1')!.id).logica.regras).toEqual([]));
});

describe('edição e análise', () => {
  const editado = editarArquivos(modelo, cat, (l) => l.map((a) => ({ ...a, texto: a.texto.replace('PINO_U1 = 10', 'PINO_U1 = 5') })));
  it.each(['Open Lab', 'lab_IoT'])('código editado quando a plataforma se chamava %s continua em dia', (nome) => {
    const c = cat.modelos[0]!.conteudo, antigos = gerarCodigo(c, cat).arquivos.map((x) => ({ ...x, texto: x.texto.replaceAll('Lab IoT', nome) }));
    expect(antigos[0]!.texto).toContain(nome);
    expect(codigoAtual({ ...c, codigo: { ...c.codigo, manual: { arquivos: antigos, assinatura: assinar(antigos.map((x) => ({ ...x, texto: x.texto.replaceAll(nome, 'Open Lab') }))) } } }, cat).desatualizado).toBe(false);
  });
  it('aponta pino diferente do ligado e detecta código desatualizado', () => {
    expect(analisarCodigo(codigoAtual(editado, cat))).toMatchObject([{ nivel: 'erro', texto: expect.stringMatching(/PINO_U1 vale 5.*pino 10/) }]);
    expect(codigoAtual(editado, cat).desatualizado).toBe(false);
    expect(codigoAtual({ ...editado, logica: { ...editado.logica, intervaloMs: 9000 } }, cat).desatualizado).toBe(true);
  });
  it('acha chaves abertas e funções faltando, ignorando textos e comentários', () => {
    const com = (texto: string) => analisarCodigo(codigoAtual(editarArquivos(modelo, cat, (l) => l.map((a) => ({ ...a, texto }))), cat)).map((a) => [a.linha, a.texto]);
    expect(com('void setup() {\n  x("}"); // }\n}\nvoid loop() {\n  if (a) {\n}')).toEqual([[4, '"{" aberto e não fechado.']]);
    expect(com('void setup() {}\n')).toEqual([[1, 'Falta a função loop().']]);
  });
  it('lista bibliotecas, explica e compara', () => {
    expect(bibliotecasDoCodigo([{ nome: 'principal.ino', texto: '#include <DHT.h>\n#include <Wire.h>\n#include <Outra.h>' }])).toEqual([{ nome: 'DHT sensor library', conhecida: true }, { nome: 'Outra.h', conhecida: false }]);
    expect(explicarTrecho('pinMode(3, OUTPUT); // delay(1)').map((t) => t.termo)).toEqual(['pinMode(pino, modo)']);
    expect(compararTextos('a\nb\nc', 'a\nx\nc').map((l) => l.tipo + l.texto)).toEqual(['iguala', 'menosb', 'maisx', 'igualc']);
  });
  it('gera um ZIP com a pasta do sketch', () => {
    const z = zipDoSketch('Irrigação da horta', [{ nome: 'principal.ino', texto: 'á' }]);
    const t = new TextDecoder('latin1').decode(z);
    expect(t.startsWith('PK\x03\x04')).toBe(true);
    expect(t).toContain('irrigacao-da-horta/irrigacao-da-horta.ino');
  });
});
