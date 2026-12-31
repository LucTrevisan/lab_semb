import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { carregarCatalogo } from '../../../apps/server/src/catalogo.ts';
import {
  adicionarItem, ajustarMaterial, calcularRedes, conectar, ConteudoProjeto, conteudoVazio, detalharLigacoes, diagramaBlocos, impedimento, lerPreco,
  linkPesquisa, listarMateriais, materiaisParaCsv, pendenciasDeCatalogo, removerItem, resumirMateriais, trocarPlaca, type Ponta,
} from '../src/index.ts';

const cat = carregarCatalogo(resolve(import.meta.dirname, '../../../catalogo'));
const modelo = cat.modelos.find((m) => m.id === 'monitor-ambiente-esp32c3')!.conteudo;
const comp = (id: string) => cat.componentes.find((c) => c.id === id)!;
const p = (s: string): Ponta => { const [item, ...pino] = s.split('.'); return { item: item!, pino: pino.join('.') }; };

/** Monta um projeto: peças "id:componente" e ligações "a.pino b.pino". */
function montar(placaId: string | null, pecas: string, ligacoes: string): ConteudoProjeto {
  let c: ConteudoProjeto = { ...conteudoVazio('T'), placaId };
  for (const s of pecas.split(' ').filter(Boolean)) { const [id, tipo] = s.split(':'); c = adicionarItem(c, comp(tipo!), id!); }
  ligacoes.split('|').filter(Boolean).forEach((s, i) => {
    const [a, b] = s.trim().split(' ');
    expect(impedimento(c, cat, p(a!), p(b!)), s).toBeNull();
    c = conectar(c, `l${i}`, p(a!), p(b!));
  });
  return ConteudoProjeto.parse(c);
}
const sinais = (c: ConteudoProjeto) => detalharLigacoes(c, calcularRedes(c, cat)).map((d) => d.sinal);

describe('ligações', () => {
  it('recusa o mesmo pino, par repetido em qualquer ordem e pino sem conexão', () => {
    const c = montar('esp32-c3-super-mini', 'u:dht22', 'placa.GPIO10 u.DATA');
    expect(impedimento(c, cat, p('u.DATA'), p('u.DATA'))).toMatch(/diferentes/);
    expect(impedimento(c, cat, p('u.DATA'), p('placa.GPIO10'))).toMatch(/já estão/);
    expect(impedimento(c, cat, p('u.DATA'), p('placa.GPIO10'), 'l0')).toBeNull();
    expect(impedimento(c, cat, p('u.NC'), p('placa.GND'))).toMatch(/não tem conexão/);
  });

  it('remove as ligações junto com a peça e ao trocar de placa', () => {
    const c = removerItem(modelo, 'modelo-u1');
    expect(c.ligacoes).toHaveLength(modelo.ligacoes.length - 4);
    expect(ConteudoProjeto.safeParse(c).success).toBe(true);
    const outra = trocarPlaca(modelo, 'arduino-uno');
    expect(outra.ligacoes.map((l) => l.id)).toEqual(['lig-4', 'lig-11', 'lig-13', 'lig-15']);
    expect(ConteudoProjeto.safeParse(outra).success).toBe(true);
  });

  it('a validação recusa ponta inexistente e ligação repetida', () => {
    const l = modelo.ligacoes[0]!;
    expect(ConteudoProjeto.safeParse({ ...modelo, ligacoes: [{ ...l, para: { item: 'x', pino: '1' } }] }).success).toBe(false);
    expect(ConteudoProjeto.safeParse({ ...modelo, ligacoes: [l, { ...l, id: 'z', de: l.para, para: l.de }] }).success).toBe(false);
    expect(ConteudoProjeto.safeParse({ ...modelo, placaId: null }).success).toBe(false);
  });

  it('aponta pino que não existe no catálogo', () => {
    const c = { ...modelo, ligacoes: [{ ...modelo.ligacoes[0]!, de: p('placa.GPIO99') }] };
    expect(pendenciasDeCatalogo(c, cat.placas, cat.componentes)).toHaveLength(1);
  });
});

describe('redes', () => {
  it('classifica o projeto de validação', () => {
    const redes = calcularRedes(modelo, cat);
    expect(redes.map((r) => r.nome).sort()).toEqual(['3V3', 'GND', 'Placa.GPIO0', 'Placa.GPIO1', 'Placa.GPIO10', 'Placa.GPIO3', 'Placa.GPIO6', 'Placa.GPIO7', 'R1.2', 'R2.2', 'R3.2']);
    expect(redes.every((r) => r.problema === null)).toBe(true);
    expect(sinais(modelo)).toEqual(['alimentacao', 'gnd', 'digital', 'digital', 'alimentacao', 'alimentacao', 'gnd', 'comunicacao', 'comunicacao', ...Array(6).fill('digital'), 'gnd']);
  });

  it('une os GNDs da placa e os pinos equivalentes do Uno', () => {
    expect(calcularRedes(montar('raspberry-pi-pico', 'a:dht22 b:dht22', 'placa.GND1 a.GND|placa.AGND b.GND'), cat)).toHaveLength(1);
    expect(calcularRedes(montar('arduino-uno', 'a:oled-ssd1306 b:oled-ssd1306', 'placa.SDA a.SDA|placa.GPIO18 b.SDA'), cat)).toHaveLength(1);
  });

  it('aponta alimentação unida ao GND e tensões diferentes unidas', () => {
    expect(calcularRedes(montar('arduino-uno', 'a:dht22', 'placa.5V a.VCC|a.VCC placa.GND1'), cat)[0]!.problema).toMatch(/curto/);
    expect(calcularRedes(montar('arduino-uno', 'a:dht22', 'placa.5V a.VCC|a.VCC placa.3V3'), cat)[0]!.problema).toMatch(/3V3/);
  });

  it('não confunde o negativo de carga comutada com GND', () => {
    const c = montar('arduino-uno', 'q:transistor-2n2222 bz:buzzer', 'q.C bz.-|q.E placa.GND1');
    expect(sinais(c)).toEqual(['potencia', 'gnd']);
  });

  it('respeita sinal e cor escolhidos', () => {
    const c = montar('arduino-uno', 'l:ldr', 'placa.GPIO14 l.1');
    const [d] = detalharLigacoes({ ...c, ligacoes: [{ ...c.ligacoes[0]!, sinal: 'analogico' }] }, calcularRedes(c, cat));
    expect(d).toMatchObject({ sinal: 'analogico', cor: 'roxo' });
  });
});

describe('blocos', () => {
  it('atravessa resistores e resume o barramento', () => {
    const { blocos, elos } = diagramaBlocos(modelo, cat);
    expect(blocos.map((b) => [b.item.ref, b.grupo, b.distancia])).toEqual([['U1', 'entrada', 1], ['DS1', 'saida', 1], ['LED1', 'saida', 1]]);
    expect(elos).toEqual([
      { a: 'placa', b: 'modelo-u1', rotulo: 'Digital' }, { a: 'placa', b: 'modelo-ds1', rotulo: 'I2C' }, { a: 'placa', b: 'modelo-led1', rotulo: 'Digital' },
    ]);
  });

  it('põe o motor depois da ponte H e mostra a fonte', () => {
    const c = montar('arduino-uno', 'h:l298n m:motor-dc-tt f:fonte-5v', 'placa.GPIO5 h.IN1|h.OUT1 m.1|h.OUT2 m.2|f.V+ h.12V|f.GND h.GND|placa.GND1 h.GND');
    const { blocos, elos } = diagramaBlocos(c, cat);
    expect(blocos.find((b) => b.item.id === 'm')?.distancia).toBe(2);
    expect(elos).toContainEqual({ a: 'f', b: 'h', rotulo: 'Alimentação' });
  });

  it('marca bloco sem ligação', () => expect(diagramaBlocos(montar('arduino-uno', 'a:dht22', ''), cat).blocos[0]!.distancia).toBe(0));
});

describe('materiais', () => {
  it('agrupa peças iguais e separa valores diferentes', () => {
    const l = listarMateriais(modelo, cat);
    expect(l[0]).toMatchObject({ refs: ['Placa'], descricao: 'ESP32-C3 Super Mini' });
    expect(l.filter((x) => x.descricao.startsWith('Resistor')).map((x) => [x.refs.join(), x.especificacao, x.quantidade])).toEqual([['R1,R2,R3', '220 Ω', 3], ['R4', '10 kΩ', 1]]);
  });

  it('soma só o que falta comprar e tem preço', () => {
    const [placa, sensor, display] = listarMateriais(modelo, cat);
    let c = ajustarMaterial(modelo, placa!, { precoCentavos: 2550, quantidade: 2 });
    c = ajustarMaterial(c, sensor!, { precoCentavos: 3000, disponivel: true });
    c = ajustarMaterial(ajustarMaterial(c, display!, { precoCentavos: 100 }), display!, { precoCentavos: null });
    c = ConteudoProjeto.parse(c);
    const linhas = listarMateriais(c, cat);
    expect(resumirMateriais(linhas)).toEqual({ totalCentavos: 5100, aComprar: linhas.length - 1, semPreco: linhas.length - 2 });
  });

  it('gera CSV que a planilha abre sem quebrar colunas nem executar fórmulas', () => {
    const c = { ...modelo, itens: [], ligacoes: [], materiais: { ajustes: {}, extras: [{ id: 'e', descricao: '=SOMA(A1)', especificacao: 'caixa; 10 "cm"', quantidade: 2, precoCentavos: 1250, disponivel: false }] } };
    const linhas = materiaisParaCsv(listarMateriais(c, cat)).split('\r\n');
    expect(linhas[0]!.startsWith('\uFEFFReferências;')).toBe(true);
    expect(linhas[2]).toMatch(/^;'=SOMA\(A1\);"caixa; 10 ""cm""";0;2;12,50;25,00;Não;;https/);
  });

  it('lê preços digitados', () => {
    expect(['', '12,50', '1.234,56', '12.5', 'R$ 3', '1.500', 'abc', '-1'].map(lerPreco)).toEqual([null, 1250, 123456, 1250, 300, 150000, undefined, undefined]);
    expect(linkPesquisa({ descricao: 'Resistor 1/4 W', especificacao: '220 Ω' })).toContain('Resistor%201%2F4%20W');
  });
});
