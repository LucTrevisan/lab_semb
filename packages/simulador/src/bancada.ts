import { arquiteturaDe, calcularRedes, chavePonta, nomePinoPlaca, ohms, PLACA, type BaseCatalogo, type ConteudoProjeto, type Placa } from '@openlab/core';
import { Circuito } from './circuito.ts';
import { modeloDe, type Contexto, type PecaSim, type Volts } from './pecas.ts';
import type { Controle, Dispositivo, EscravoI2c, Relogio, Retrato, RetratoPino, TipoDispositivo, Tracos } from './tipos.ts';

export interface EstadoPino { saida: boolean; alto: boolean; puxa: 'nada' | 'cima' | 'baixo'; /** Fração do tempo em nível alto. null: nível fixo. */ pwm: number | null; hz: number }
interface PinoSim extends EstadoPino { gpio: number; no: number; nome: string; usadoPor: string; nivel: boolean }
interface PecaMontada { itemId: string; ref: string; sim: PecaSim }
interface Observador { no: number; gnd: number; limiar: (v: Volts) => number; f: (n: boolean) => void; nivel: boolean | null }

const PULL: Record<ReturnType<typeof arquiteturaDe>, number> = { avr: 35_000, esp32: 45_000, rp2040: 60_000 };
const MAX_AVISOS = 12, MAX_PONTOS = 400, MAX_SOLUCOES = 4000;

/** O circuito do projeto em funcionamento: junta as redes, os modelos das peças e os pinos do microcontrolador. É a mesma para os dois motores de execução. */
export class Bancada {
  readonly placa: Placa;
  readonly relogio: Relogio;
  readonly pinos = new Map<number, PinoSim>();
  /** Peças do projeto que ainda não têm modelo de simulação. */
  readonly semModelo: string[] = [];
  /** Ajustes da própria placa, como o alcance do Wi-Fi. */
  controlesPlaca: Controle[] = [];
  /** Chamado quando muda o nível de um pino que o microcontrolador lê. */
  aoMudarEntrada: (gpio: number, nivel: boolean) => void = () => {};
  private circuito = new Circuito();
  private pecas: PecaMontada[] = [];
  private observadores: Observador[] = [];
  private v: Volts;
  private sujo = true; private resolvendo = false;
  private ultimoUs = 0; private ultimoRetrato = 0;
  private avisos: string[] = [];
  private solucoes = new Map<string, Volts>();
  private versao = 0;
  private temPwm = false;
  /** Nós ligados a cada GPIO direto ou por resistores em série, como em um divisor que reduz 5 V para 3,3 V. */
  private alcance = new Map<number, Set<number>>();
  private tracos: Tracos = { passoUs: 10_000, inicioUs: 0, sinais: [] };
  private faixa = { fim: 10_000, acumulado: new Map<number, { min: number; max: number; soma: number }>() };

  constructor(c: ConteudoProjeto, cat: BaseCatalogo, relogio: Relogio) {
    const placa = cat.placas.find((p) => p.id === c.placaId);
    if (!placa) throw new Error('Escolha a placa do projeto antes de simular.');
    this.placa = placa; this.relogio = relogio;
    const nos = new Map<string, number>(), circ = this.circuito;
    const ehTerra = (pino: string) => placa.pinos.find((p) => p.id === pino)?.tipo === 'gnd';
    const usos = new Map<number, string[]>();
    for (const r of calcularRedes(c, cat)) {
      const n = r.pontas.some((p) => p.item === PLACA && ehTerra(p.pino)) ? 0 : circ.novoNo();
      for (const p of r.pontas) {
        nos.set(chavePonta(p), n);
        if (p.item !== PLACA) usos.set(n, [...(usos.get(n) ?? []), `${c.itens.find((i) => i.id === p.item)?.ref ?? '?'} ${p.pino}`]);
      }
    }
    const no = (item: string, pino: string) => { const k = chavePonta({ item, pino }); let n = nos.get(k); if (n === undefined) nos.set(k, n = circ.novoNo()); return n; };

    const gnd = placa.pinos.filter((p) => p.tipo === 'gnd');
    for (const p of gnd) if (!nos.has(chavePonta({ item: PLACA, pino: p.id }))) nos.set(chavePonta({ item: PLACA, pino: p.id }), 0);
    const feitos = new Set<number>();
    for (const p of placa.pinos) if (p.tipo === 'alimentacao' && nos.has(chavePonta({ item: PLACA, pino: p.id }))) {
      const m = /^(\d+(?:,\d+)?) V/.exec(p.tensao ?? ''), n = no(PLACA, p.id);
      if (!m || feitos.has(n)) continue;
      feitos.add(n);
      circ.ramo(n, 0, 20, Number(m[1]!.replace(',', '.')));
    }
    const vl = placa.tensaoLogica, puxa = PULL[arquiteturaDe(placa)];
    for (const p of placa.pinos) {
      if (p.tipo !== 'gpio' || p.gpio === undefined || p.equivale) continue;
      const irmao = placa.pinos.find((x) => x.equivale === p.id && nos.has(chavePonta({ item: PLACA, pino: x.id })));
      const meu = chavePonta({ item: PLACA, pino: p.id });
      if (irmao && !nos.has(meu)) nos.set(meu, no(PLACA, irmao.id));
      // Pinos sem fio ficam fora da conta do circuito.
      const n = nos.get(meu) ?? -1;
      const pino: PinoSim = { gpio: p.gpio, no: n, nome: nomePinoPlaca(placa, p), usadoPor: (usos.get(n) ?? []).join(', '), saida: false, alto: false, puxa: 'nada', pwm: null, hz: 0, nivel: false };
      this.pinos.set(p.gpio, pino);
      if (n >= 0) circ.ramo(n, 0, 0, 0, (_v, r) => {
        r.g = pino.saida ? 1 / 25 : pino.puxa === 'nada' ? 0 : 1 / puxa;
        r.e = (pino.saida ? pino.alto : pino.puxa === 'cima') ? vl : 0;
      });
    }
    for (const item of c.itens) {
      const comp = cat.componentes.find((x) => x.id === item.componenteId);
      const modelo = comp && modeloDe(comp);
      if (!comp || !modelo) { this.semModelo.push(item.ref); continue; }
      const x: Contexto = {
        item, comp, circuito: circ, relogio,
        no: (p) => no(item.id, p), ligado: (p) => c.ligacoes.some((l) => [l.de, l.para].some((q) => q.item === item.id && q.pino === p)),
        param: (id) => item.parametros[id] ?? comp.parametros.find((p) => p.id === id)?.padrao ?? '',
        mudou: () => this.mudar(), tensoes: () => this.v,
        observar: (n, g, limiar, f) => { this.observadores.push({ no: n, gnd: g, limiar, f, nivel: null }); },
        avisar: (t) => this.avisar(t),
      };
      this.pecas.push({ itemId: item.id, ref: item.ref, sim: modelo(x) });
    }
    const ponte: [number, number][] = [], fixos = new Set([0, ...feitos]);
    for (const item of c.itens) {
      const comp = cat.componentes.find((x) => x.id === item.componenteId);
      if (comp?.forma === 'resistor' && (ohms(item.parametros.valor ?? '') ?? 0) <= 10_000) ponte.push([no(item.id, '1'), no(item.id, '2')]);
      for (const p of comp?.pinos ?? []) if (p.tipo === 'gnd' || p.tipo === 'alimentacao') fixos.add(no(item.id, p.id));
    }
    for (const p of this.pinos.values()) if (p.no >= 0) {
      const vistos = new Set([p.no]);
      for (const n of vistos) if (!fixos.has(n)) for (const [a, b] of ponte) { const o = a === n ? b : b === n ? a : -1; if (o >= 0 && !fixos.has(o)) vistos.add(o); }
      this.alcance.set(p.gpio, vistos);
    }
    this.v = new Float64Array(circ.nos);
    this.definirJanela(2_000_000);
    this.atualizar();
  }

  avisar(texto: string) { if (this.avisos.length < MAX_AVISOS && !this.avisos.includes(texto)) this.avisos.push(texto); }

  /** Uma saída de peça ou um controle mudou: as soluções guardadas não servem mais. */
  private mudar() { this.integrar(); this.versao++; this.solucoes.clear(); this.sujo = true; this.atualizar(); }

  definirPino(gpio: number, e: Partial<EstadoPino>) {
    const p = this.pinos.get(gpio);
    if (!p) return;
    if ((Object.keys(e) as (keyof EstadoPino)[]).every((k) => p[k] === e[k])) return;
    this.integrar();
    Object.assign(p, e);
    this.temPwm = false;
    for (const q of this.pinos.values()) if (q.saida && q.pwm !== null) this.temPwm = true;
    this.sujo = true;
    this.atualizar();
  }

  private solucao(): Volts {
    let k = '';
    for (const p of this.pinos.values()) k += p.saida ? (p.alto ? '1' : '0') : p.puxa === 'nada' ? '-' : p.puxa === 'cima' ? '+' : '_';
    const pronta = this.solucoes.get(k);
    if (pronta) return pronta;
    const { v, estavel } = this.circuito.resolver();
    if (!estavel) this.avisar('Uma parte do circuito não encontra um estado estável. Confira transistores e relés que dependem da própria saída.');
    if (this.solucoes.size >= MAX_SOLUCOES) this.solucoes.clear();
    this.solucoes.set(k, v);
    return v;
  }

  private atualizar() {
    if (this.resolvendo) return;
    this.resolvendo = true;
    for (let volta = 0; this.sujo && volta < 200; volta++) {
      this.sujo = false;
      if (this.temPwm) this.fase(0);
      this.v = this.solucao();
      const limiar = this.placa.tensaoLogica;
      for (const p of this.pinos.values()) {
        const u = this.volts(p), n = u > limiar * (p.nivel ? 0.4 : 0.55);
        if (n !== p.nivel) { p.nivel = n; this.aoMudarEntrada(p.gpio, n); }
      }
      for (const o of this.observadores) {
        const n = this.v[o.no]! - this.v[o.gnd]! > o.limiar(this.v);
        if (o.nivel === null) o.nivel = n;
        else if (n !== o.nivel) { o.nivel = n; o.f(n); }
      }
    }
    this.resolvendo = false;
  }

  /** Põe cada pino com PWM no nível que ele tem na fração "f" do período. */
  private fase(f: number) { for (const p of this.pinos.values()) if (p.saida && p.pwm !== null) p.alto = f < p.pwm; }

  /** Contabiliza o tempo desde a última mudança com a solução que valeu nele. */
  private integrar() {
    const agora = this.relogio.agora(), us = agora - this.ultimoUs;
    if (us <= 0) return;
    if (!this.temPwm) this.somar(this.v, us, 0);
    else {
      // Os pinos com PWM dividem o período em trechos; em cada um, o circuito tem uma solução.
      const cortes = [...new Set([0, 1, ...[...this.pinos.values()].flatMap((p) => (p.saida && p.pwm !== null ? [p.pwm] : []))])].sort((a, b) => a - b);
      const hz = Math.max(...[...this.pinos.values()].map((p) => (p.saida && p.pwm !== null && p.pwm > 0 && p.pwm < 1 ? p.hz : 0)));
      this.integrarTrechos(cortes, us, hz);
    }
    this.ultimoUs = agora;
  }
  private integrarTrechos(cortes: number[], us: number, hz: number) {
    const inicio = this.ultimoUs;
    let resto = us;
    // Divide o tempo pelas faixas do gráfico para que cada uma receba todos os níveis do PWM.
    while (resto > 0) {
      const parte = Math.min(resto, Math.max(1, this.faixa.fim - this.ultimoUs));
      for (let i = 0; i + 1 < cortes.length; i++) {
        this.fase(cortes[i]!);
        this.somar(this.solucao(), parte * (cortes[i + 1]! - cortes[i]!), hz, false);
      }
      this.ultimoUs += parte; resto -= parte;
      if (this.ultimoUs >= this.faixa.fim) this.fecharFaixa();
    }
    this.ultimoUs = inicio;
    this.fase(0);
  }
  private somar(v: Volts, us: number, hz: number, avanca = true) {
    for (const p of this.pecas) p.sim.medir?.(v, us, hz);
    if (!avanca) { this.acumular(v, us); return; }
    let t = this.ultimoUs, resto = us;
    while (resto > 0) {
      const parte = Math.min(resto, Math.max(0.0001, this.faixa.fim - t));
      this.acumular(v, parte);
      t += parte; resto -= parte;
      if (t >= this.faixa.fim - 1e-6) this.fecharFaixa();
    }
  }
  private acumular(v: Volts, us: number) {
    for (const [gpio, a] of this.faixa.acumulado) { const u = v[this.pinos.get(gpio)!.no]!; if (u < a.min) a.min = u; if (u > a.max) a.max = u; a.soma += u * us; }
  }
  private fecharFaixa() {
    const { passoUs, sinais } = this.tracos;
    for (const s of sinais) {
      const a = this.faixa.acumulado.get(s.gpio)!;
      s.min.push(a.min); s.max.push(a.max); s.med.push(a.soma / passoUs);
      if (s.min.length > MAX_PONTOS) { s.min.shift(); s.max.shift(); s.med.shift(); if (s === sinais[0]) this.tracos.inicioUs += passoUs; }
      a.min = Infinity; a.max = -Infinity; a.soma = 0;
    }
    this.faixa.fim += passoUs;
  }
  /** Tempo mostrado no gráfico de sinais. Recomeça o registro. */
  definirJanela(us: number) {
    const inicio = this.relogio.agora(), usados = [...this.pinos.values()].filter((p) => p.usadoPor);
    this.integrar();
    this.tracos = { passoUs: us / MAX_PONTOS, inicioUs: inicio, sinais: usados.map((p) => ({ gpio: p.gpio, min: [], max: [], med: [] })) };
    this.faixa = { fim: inicio + us / MAX_PONTOS, acumulado: new Map(usados.map((p) => [p.gpio, { min: Infinity, max: -Infinity, soma: 0 }])) };
  }

  tensao(gpio: number): number {
    const p = this.pinos.get(gpio);
    return p ? this.volts(p) : 0;
  }
  private volts(p: PinoSim): number {
    return p.no >= 0 ? this.v[p.no]! : (p.saida ? p.alto : p.puxa === 'cima') ? this.placa.tensaoLogica : 0;
  }
  nivel(gpio: number): boolean { return this.pinos.get(gpio)?.nivel ?? false; }
  private chega(gpio: number, no: number): boolean { return this.alcance.get(gpio)?.has(no) ?? false; }

  private acessos = new Map<string, number>();
  private contar(itemId: string) { this.acessos.set(itemId, (this.acessos.get(itemId) ?? 0) + 1); }
  /** Escravo I2C que responde nesse par de pinos e endereço. */
  i2c(sda: number, scl: number, endereco: number): EscravoI2c | null {
    for (const { itemId, sim } of this.pecas)
      if (sim.i2c && this.chega(sda, sim.i2c.sda) && this.chega(scl, sim.i2c.scl) && sim.dispositivo!.vivo() && sim.i2c.escravo.endereco() === endereco) { this.contar(itemId); return sim.i2c.escravo; }
    return null;
  }
  /** Bytes trocados com as peças SPI selecionadas. Sem nenhuma, a entrada lê 0xFF. */
  spi(sck: number, mosi: number, miso: number, b: number): number {
    let r = 0xff;
    for (const { itemId, sim: { spi } } of this.pecas)
      if (spi && this.chega(sck, spi.sck) && this.chega(mosi, spi.mosi) && this.v[spi.ss]! < 1) { this.contar(itemId); const x = spi.transferir(b); if (this.chega(miso, spi.miso)) r = x; }
    return r;
  }
  /** Peças de um tipo ligadas aos GPIOs informados, para as bibliotecas da simulação comportamental. */
  dispositivos(tipo: TipoDispositivo, gpios: Record<string, number>): Dispositivo[] {
    return this.pecas.flatMap(({ itemId, sim: { dispositivo: d } }) => { if (d?.tipo !== tipo || !d.vivo() || !Object.entries(gpios).every(([k, g]) => this.chega(g, d.pinos[k] ?? -1))) return []; this.contar(itemId); return [d]; });
  }

  controles(): { itemId: string; ref: string; controles: Controle[] }[] {
    return [{ itemId: PLACA, ref: 'Placa', sim: { controles: this.controlesPlaca } }, ...this.pecas].flatMap(({ itemId, ref, sim }) => (sim.controles?.length ? [{ itemId, ref, controles: sim.controles.map((c) => ({ ...c })) }] : []));
  }
  definirControle(itemId: string, id: string, valor: number | string) {
    if (itemId === PLACA) { const k = this.controlesPlaca.find((x) => x.id === id); if (k) k.valor = valor; return; }
    const p = this.pecas.find((x) => x.itemId === itemId), c = p?.sim.controles?.find((x) => x.id === id);
    if (!p || !c) return;
    this.integrar();
    c.valor = c.tipo === 'numero' ? Math.max(c.min!, Math.min(c.max!, Number(valor) || 0)) : valor;
    p.sim.aoDefinir?.(id);
    this.mudar();
  }

  /** Estado visível desde o último retrato. As grandezas são médias desse intervalo. */
  retrato(): Retrato {
    this.integrar();
    const us = this.relogio.agora(), passou = us - this.ultimoRetrato;
    this.ultimoRetrato = us;
    const pecas = this.pecas.map(({ itemId, ref, sim }) => ({ itemId, ref, alimentacao: sim.alimentacao?.(this.v) ?? null, estado: sim.estado?.(passou) ?? null, acessos: this.acessos.get(itemId) ?? 0 }));
    for (const p of pecas) if (p.alimentacao === 'alta') this.avisar(`${p.ref} recebe tensão acima do limite. Em uma montagem real, a peça queimaria.`);
    const pinos = [...this.pinos.values()].filter((p) => p.usadoPor).map((p): RetratoPino => {
      const volts = this.temPwm && p.saida && p.pwm !== null ? p.pwm * this.placa.tensaoLogica : this.volts(p);
      return { gpio: p.gpio, nome: p.nome, usadoPor: p.usadoPor, modo: p.saida ? 'saida' : p.puxa === 'cima' ? 'pull-up' : p.puxa === 'baixo' ? 'pull-down' : 'entrada', pwm: p.saida ? p.pwm : null, nivel: p.nivel, volts };
    });
    for (const p of pinos) {
      if (p.volts > this.placa.tensaoLogica + 0.6 && !this.placa.toleraEntrada5V) this.avisar(`${p.nome} recebe ${p.volts.toFixed(1).replace('.', ',')} V, e o limite dele é ${String(this.placa.tensaoLogica).replace('.', ',')} V.`);
    }
    return { us, pecas, pinos, tracos: this.tracos, avisos: [...this.avisos] };
  }
}
