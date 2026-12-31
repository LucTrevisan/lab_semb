import type { Componente, PinoPlaca, Placa } from './catalogo.ts';
import { arquiteturaDe, funcaoExigida, incompatibilidade } from './codigo.ts';
import { chavePonta, conectar, impedimento, PLACA, type BaseCatalogo, type Ponta } from './ligacoes.ts';
import { adicionarItem, type ConteudoProjeto, type ItemProjeto } from './projeto.ts';
import { Tracado } from './tracado.ts';

type Codigo = NonNullable<Componente['codigo']>;
type PinoCodigo = Codigo['pinos'][number];

export interface ResultadoLigacao { conteudo: ConteudoProjeto; ligadas: string[]; avisos: string[] }

/** Liga as peças que ainda não têm nenhuma ligação: alimentação, sinais e componentes de apoio. Não altera ligações existentes. */
export function ligarAutomaticamente(inicial: ConteudoProjeto, cat: BaseCatalogo, novoId: () => string): ResultadoLigacao {
  const placa = cat.placas.find((p) => p.id === inicial.placaId);
  if (!placa) return { conteudo: inicial, ligadas: [], avisos: ['Escolha a placa antes de ligar.'] };
  const m = new Montador(inicial, cat, placa, novoId);
  return m.executar();
}

class Montador {
  private c: ConteudoProjeto;
  private cat: BaseCatalogo;
  private placa: Placa;
  private novoId: () => string;
  private avisos: string[] = [];
  private ocupados = new Set<string>();

  constructor(c: ConteudoProjeto, cat: BaseCatalogo, placa: Placa, novoId: () => string) {
    this.c = c; this.cat = cat; this.placa = placa; this.novoId = novoId;
    for (const l of c.ligacoes) for (const p of [l.de, l.para]) if (p.item === PLACA) this.ocupar(p.pino);
  }
  private ocupar(id: string) {
    this.ocupados.add(id);
    const eq = this.placa.pinos.find((p) => p.id === id)?.equivale;
    if (eq) this.ocupados.add(eq);
  }
  private comp(item: ItemProjeto) { return this.cat.componentes.find((x) => x.id === item.componenteId); }
  private livre(item: ItemProjeto) { return !this.c.ligacoes.some((l) => l.de.item === item.id || l.para.item === item.id); }
  private ligar(de: Ponta, para: Ponta) {
    if (impedimento(this.c, this.cat, de, para) === null) this.c = conectar(this.c, this.novoId(), de, para);
    if (de.item === PLACA) this.ocupar(de.pino);
    if (para.item === PLACA) this.ocupar(para.pino);
  }
  private apoio(componenteId: string, parametros: Record<string, string> = {}): string {
    const comp = this.cat.componentes.find((x) => x.id === componenteId);
    if (!comp) throw new Error(`O catálogo não tem "${componenteId}", necessário para a ligação automática.`);
    const id = this.novoId();
    this.c = adicionarItem(this.c, comp, id);
    this.c = { ...this.c, itens: this.c.itens.map((i) => (i.id === id ? { ...i, parametros: { ...i.parametros, ...parametros } } : i)) };
    return id;
  }

  executar(): ResultadoLigacao {
    const semNada = this.c.ligacoes.length === 0;
    const alvos = this.c.itens.filter((i) => this.livre(i) && (this.comp(i)?.pinos.length ?? 0) > 0 && !['passivo', 'semicondutor'].includes(this.comp(i)!.categoria));
    // Primeiro quem tem menos opções de pino; cargas por último, porque dependem de pontes e relés.
    const peso = (i: ItemProjeto) => {
      const k = this.comp(i)!;
      if (k.categoria === 'alimentacao') return 0;
      if (k.codigo?.indireto) return 9;
      const usos = k.codigo?.pinos.map((p) => p.uso) ?? [];
      return usos.some((u) => ['sda', 'sck', 'rx'].includes(u)) ? 1 : usos.includes('analogico') ? 2 : usos.includes('pwm') ? 3 : 4;
    };
    const ligadas: string[] = [];
    for (const i of [...alvos].sort((a, b) => peso(a) - peso(b))) if (this.peca(i)) ligadas.push(i.ref);
    if (semNada && ligadas.length) this.c = { ...this.c, posicoes: {} };
    return { conteudo: this.c, ligadas, avisos: [...new Set(this.avisos)] };
  }

  private gnd(): Ponta { return { item: PLACA, pino: this.placa.pinos.find((p) => p.tipo === 'gnd')!.id }; }
  private trilha(volts: 3.3 | 5): Ponta | null {
    const p = this.placa.pinos.find((x) => x.tipo === 'alimentacao' && (volts === 3.3 ? /^3,3 V/ : /^5 V/).test(x.tensao ?? ''));
    return p ? { item: PLACA, pino: p.id } : null;
  }
  /** Alimentação da placa adequada à faixa do módulo, de preferência na tensão da lógica. */
  private vcc(k: Componente): { ponta: Ponta; volts: number } | null {
    const serve = (v: number) => !k.tensao || (v >= k.tensao.min - 0.01 && v <= k.tensao.max + 0.01);
    const ordem: (3.3 | 5)[] = this.placa.tensaoLogica === 5 ? [5, 3.3] : [3.3, 5];
    for (const volts of ordem) { const ponta = this.trilha(volts); if (ponta && serve(volts)) return { ponta, volts }; }
    return null;
  }
  private fonte(k: Componente): Ponta | null {
    for (const i of this.c.itens) {
      const f = this.comp(i);
      const volts = f?.id === 'fonte-5v' ? 5 : f?.id === 'bateria-18650' ? (i.parametros.celulas?.startsWith('2') ? 7.4 : 3.7) : 0;
      if (volts && (!k.tensao || (volts >= k.tensao.min && volts <= k.tensao.max))) return { item: i.id, pino: f!.pinos.find((p) => p.tipo === 'alimentacao')!.id };
    }
    return null;
  }

  private escolher(uso: PinoCodigo['uso']): PinoPlaca | null {
    const barramento = ['sda', 'scl', 'sck', 'mosi', 'miso'].includes(uso);
    if (barramento) {
      const t = new Tracado(this.c, this.cat);
      for (const i of this.c.itens) for (const d of this.comp(i)?.codigo?.pinos.filter((p) => p.uso === uso) ?? []) {
        const caminho = t.ateGpio({ item: i.id, pino: d.de[0]! });
        if (caminho) return caminho.gpio;
      }
    }
    const arq = arquiteturaDe(this.placa);
    const funcao = funcaoExigida(uso, arq);
    const padrao = { sda: /SDA$/, scl: /SCL$/, sck: /^SCK$/, mosi: /^MOSI$/, miso: /^MISO$/ }[uso as string];
    const custo = (p: PinoPlaca) => {
      let n = p.avisos.reduce((s, a) => s + (a.nivel === 'alerta' ? 100 : 5), 0);
      const tem = (t: string) => p.funcoes.some((f) => f.tipo === t);
      if (padrao?.test(p.funcoes.map((f) => f.nome).join(' ')) || padrao && p.funcoes.some((f) => padrao.test(f.nome))) n -= 60;
      else if (tem('i2c') && arq !== 'rp2040') n += 30;
      if (uso !== 'analogico' && tem('adc')) n += 12;
      if (!barramento && tem('spi') && arq !== 'rp2040') n += 8;
      if (p.funcoes.some((f) => f.tipo === 'uart' && f.nome.startsWith(uso.toUpperCase()))) n -= 15;
      if (uso !== 'pwm' && arq === 'avr' && tem('pwm')) n += 6;
      if (tem('uart') && arq !== 'rp2040' && uso !== 'rx' && uso !== 'tx') n += 3;
      // Pico: GP4/GP5 são o I2C padrão da placa.
      if (arq === 'rp2040' && !funcao && (p.gpio === 4 || p.gpio === 5)) n += 30;
      if (arq === 'rp2040' && funcao?.tipo === 'i2c' && (p.gpio === 4 || p.gpio === 5)) n -= 20;
      if (p.direcao === 'entrada') n -= 2;
      if (uso === 'pwm' && arq === 'avr' && (p.gpio === 9 || p.gpio === 10) && this.c.itens.some((i) => this.comp(i)?.bibliotecas.includes('Servo'))) n += 200;
      return n;
    };
    const wifi = this.c.logica.mqtt !== null || this.c.logica.pagina !== null;
    const candidatos = this.placa.pinos.filter((p) => p.tipo === 'gpio' && !this.ocupados.has(p.id) && !incompatibilidade(p, uso, this.placa, wifi)
      // Pinos somente de entrada do ESP32 não têm pull-up interno.
      && !(uso === 'botao' && p.direcao === 'entrada'));
    return candidatos.sort((a, b) => custo(a) - custo(b))[0] ?? null;
  }

  private peca(item: ItemProjeto): boolean {
    const k = this.comp(item)!, cod = k.codigo;
    const p = (pino: string): Ponta => ({ item: item.id, pino });
    if (k.categoria === 'alimentacao') {
      for (const x of k.pinos.filter((q) => q.tipo === 'gnd')) this.ligar(p(x.id), this.gnd());
      if (k.id !== 'regulador-ams1117') this.avisos.push(`${item.ref} alimenta só as cargas. A placa continua alimentada pelo USB.`);
      else this.avisos.push(`Ligue a entrada e a saída de ${item.ref} conforme a sua fonte.`);
      return true;
    }
    if (!cod) { this.avisos.push(`${item.ref} (${k.nome}) não tem ligação automática. Ligue-o no editor.`); return false; }
    if (cod.indireto) return this.carga(item, k, cod);

    const vcc = this.vcc(k);
    const temVcc = k.pinos.some((x) => x.tipo === 'alimentacao');
    if (temVcc && !vcc && !this.fonte(k)) { this.avisos.push(`${this.placa.nome} não tem alimentação adequada para ${item.ref} (${k.nome}).`); return false; }

    // Reserva todos os pinos antes de ligar, para não deixar a peça pela metade.
    const reservas: { def: PinoCodigo; gpio: PinoPlaca }[] = [];
    for (const def of cod.pinos.filter((d) => d.automatico)) {
      const gpio = this.escolher(def.uso);
      if (!gpio) {
        for (const r of reservas) this.ocupados.delete(r.gpio.id);
        this.avisos.push(`Faltam pinos livres em ${this.placa.nome} para ${item.ref} (${k.nome}).`);
        return false;
      }
      this.ocupados.add(gpio.id);
      reservas.push({ def, gpio });
    }

    const fixos = cod.montagem.filter((f) => !f.quando || (item.parametros[f.quando.parametro] ?? k.parametros.find((x) => x.id === f.quando!.parametro)?.padrao) === f.quando.valor);
    let tensaoModulo = vcc?.volts ?? this.placa.tensaoLogica;
    for (const x of k.pinos) {
      if (fixos.some((f) => f.de === x.id) || cod.pinos.some((d) => d.de.includes(x.id))) continue;
      if (x.tipo === 'gnd') this.ligar(p(x.id), this.gnd());
      else if (x.tipo === 'alimentacao' && vcc) this.ligar(vcc.ponta, p(x.id));
    }
    for (const f of fixos) {
      if (f.para === 'solto') continue;
      let destino: Ponta | null = f.para === 'gnd' ? this.gnd() : f.para === 'logica' ? this.trilha(this.placa.tensaoLogica === 5 ? 5 : 3.3) : f.para === 'vcc' ? vcc?.ponta ?? null : this.fonte(k);
      if (f.para === 'fonte' && !destino) {
        destino = vcc?.ponta ?? this.trilha(5);
        tensaoModulo = 5;
        this.avisos.push(`${item.ref} (${k.nome}) consome corrente alta. Inclua uma fonte externa: o pino da placa serve só para um teste rápido, sem carga.`);
      } else if (f.para === 'fonte') tensaoModulo = 5;
      if (!destino) continue;
      if (f.por) { const r = this.apoio('resistor', { valor: f.por }); this.ligar(p(f.de), { item: r, pino: '1' }); this.ligar({ item: r, pino: '2' }, destino); }
      else this.ligar(p(f.de), destino);
    }

    if (tensaoModulo > 4 && !this.placa.toleraEntrada5V && cod.pinos.some((d) => d.uso === 'sda'))
      this.avisos.push(`${item.ref} (${k.nome}) trabalha em 5 V e a placa, em 3,3 V. Use um conversor de nível em SDA e SCL.`);
    for (const { def, gpio } of reservas) {
      const g: Ponta = { item: PLACA, pino: gpio.id }, alvo = p(def.de[0]!);
      const pino = k.pinos.find((x) => x.id === def.de[0])!;
      const reduzEntrada = pino.nivel === 'vcc' && !['sda', 'scl'].includes(def.uso) && tensaoModulo > 4 && !this.placa.toleraEntrada5V;
      const reduzSaida = (pino.maximoV ?? 9) < 4 && !['sda', 'scl'].includes(def.uso) && this.placa.tensaoLogica === 5;
      if (cod.acionamento) this.chave(g, p(def.de[1]!), p(def.de[0]!), cod.acionamento, vcc?.ponta ?? this.trilha(5)!);
      else if (def.serie) { const r = this.apoio('resistor', { valor: def.serie }); this.ligar(g, { item: r, pino: '1' }); this.ligar({ item: r, pino: '2' }, alvo); }
      else if (reduzEntrada || reduzSaida) {
        // Divisor de 10 kΩ e 20 kΩ: 5 V viram 3,3 V.
        const [origem, meio] = reduzEntrada ? [alvo, g] : [g, alvo];
        const a = this.apoio('resistor', { valor: '10 kΩ' }), b = this.apoio('resistor', { valor: '20 kΩ' });
        this.ligar(origem, { item: a, pino: '1' }); this.ligar({ item: a, pino: '2' }, meio);
        this.ligar(meio, { item: b, pino: '1' }); this.ligar({ item: b, pino: '2' }, this.gnd());
      } else this.ligar(g, alvo);
      if (def.pullup && vcc) { const r = this.apoio('resistor', { valor: def.pullup }); this.ligar(alvo, { item: r, pino: '1' }); this.ligar({ item: r, pino: '2' }, vcc.ponta); }
    }
    if (temVcc && this.placa.tensaoLogica === 5 && k.tensao && k.tensao.max < 4 && k.pinos.some((x) => (x.maximoV ?? 9) < 4 && x.aberta))
      this.avisos.push(`${item.ref} (${k.nome}) trabalha em 3,3 V e a placa, em 5 V. Use um conversor de nível nos sinais.`);
    if (k.forma === 'rele' && this.placa.tensaoLogica < 5) this.avisos.push(`${item.ref}: alguns módulos de relé de 5 V não desligam com sinal de 3,3 V. Teste o seu antes de ligar a carga.`);
    return true;
  }

  /** Chave no lado do GND: GPIO, resistor e transistor. */
  private chave(gpio: Ponta, negativo: Ponta, positivo: Ponta, tipo: 'transistor' | 'mosfet', alimentacao: Ponta) {
    const mos = tipo === 'mosfet';
    const q = this.apoio(mos ? 'mosfet-irlz44n' : 'transistor-2n2222'), r = this.apoio('resistor', { valor: mos ? '220 Ω' : '1 kΩ' });
    const base: Ponta = { item: q, pino: mos ? 'G' : 'B' };
    this.ligar(gpio, { item: r, pino: '1' }); this.ligar({ item: r, pino: '2' }, base);
    if (mos) { const d = this.apoio('resistor', { valor: '10 kΩ' }); this.ligar(base, { item: d, pino: '1' }); this.ligar({ item: d, pino: '2' }, this.gnd()); }
    this.ligar({ item: q, pino: mos ? 'S' : 'E' }, this.gnd());
    this.ligar(negativo, { item: q, pino: mos ? 'D' : 'C' });
    this.ligar(alimentacao, positivo);
    if (mos) { const d = this.apoio('diodo-1n4007'); this.ligar({ item: d, pino: 'K' }, positivo); this.ligar({ item: d, pino: 'A' }, negativo); }
  }

  /** Motores e bombas: ponte H com canal livre, relé com contato livre ou, na falta deles, MOSFET. */
  private carga(item: ItemProjeto, k: Componente, cod: Codigo): boolean {
    const [mais, menos] = cod.pinos[0]!.de as [string, string];
    const usado = (p: Ponta) => this.c.ligacoes.some((l) => [l.de, l.para].some((x) => chavePonta(x) === chavePonta(p)));
    if (k.id === 'motor-dc-tt') for (const h of this.c.itens.filter((i) => i.componenteId === 'l298n'))
      for (const [a, b] of [['OUT1', 'OUT2'], ['OUT3', 'OUT4']] as const)
        if (!usado({ item: h.id, pino: a }) && !usado({ item: h.id, pino: b })) {
          this.ligar({ item: h.id, pino: a }, { item: item.id, pino: mais }); this.ligar({ item: h.id, pino: b }, { item: item.id, pino: menos });
          return true;
        }
    let positivo = this.fonte(k);
    if (!positivo) { positivo = this.trilha(5); this.avisos.push(`${item.ref} (${k.nome}) consome corrente alta. Inclua uma fonte externa: o pino da placa serve só para um teste rápido, sem carga.`); }
    if (!positivo) return false;
    for (const rele of this.c.itens.filter((i) => i.componenteId === 'rele-5v-1ch'))
      if (!usado({ item: rele.id, pino: 'COM' }) && !usado({ item: rele.id, pino: 'NO' })) {
        this.ligar(positivo, { item: rele.id, pino: 'COM' }); this.ligar({ item: rele.id, pino: 'NO' }, { item: item.id, pino: mais }); this.ligar({ item: item.id, pino: menos }, this.gnd());
        return true;
      }
    const gpio = this.escolher('saida');
    if (!gpio) { this.avisos.push(`Faltam pinos livres para ${item.ref}.`); return false; }
    this.chave({ item: PLACA, pino: gpio.id }, { item: item.id, pino: menos }, { item: item.id, pino: mais }, 'mosfet', positivo);
    return true;
  }
}
