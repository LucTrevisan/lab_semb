import { ohms, type Componente, type ItemProjeto } from '@openlab/core';
import { Circuito, type Ramo } from './circuito.ts';
import { Bmp280, Ina219, Mfrc522 } from './sensores.ts';
import { Lcd1602, Ssd1306 } from './telas.ts';
import type { Controle, Dispositivo, EscravoI2c, EstadoPeca, Relogio } from './tipos.ts';

export type Volts = Float64Array;
export interface PecaSim {
  controles?: Controle[];
  /** Reage a um controle já atualizado. */
  aoDefinir?: (id: string) => void;
  /** Acumula a solução "v", que valeu por "us" microssegundos. "hz" é a frequência do PWM em curso, ou 0. */
  medir?: (v: Volts, us: number, hz: number) => void;
  estado?: (us: number) => EstadoPeca | null;
  alimentacao?: (v: Volts) => 'ok' | 'sem' | 'baixa' | 'alta';
  i2c?: { sda: number; scl: number; escravo: EscravoI2c };
  spi?: { ss: number; sck: number; mosi: number; miso: number; transferir: (b: number) => number };
  dispositivo?: Dispositivo;
}
/** O que a bancada oferece ao modelo de uma peça. */
export interface Contexto {
  item: ItemProjeto; comp: Componente; circuito: Circuito; relogio: Relogio;
  no(pino: string): number;
  ligado(pino: string): boolean;
  param(id: string): string;
  /** Avisa que uma saída ou um controle mudou e o circuito precisa ser resolvido de novo. */
  mudou(): void;
  tensoes(): Volts;
  /** Acompanha o nível lógico de um pino, comparado com metade da alimentação da peça. */
  observar(no: number, gnd: number, limiar: (v: Volts) => number, f: (nivel: boolean) => void): void;
  avisar(texto: string): void;
}

const num = (c: Controle) => Number(c.valor);
const numero = (id: string, nome: string, valor: number, min: number, max: number, passo: number, unidade: string, extra: Partial<Controle> = {}): Controle => ({ id, nome, tipo: 'numero', valor, min, max, passo, unidade, ...extra });
const chave = (id: string, nome: string, valor = 0, nota?: string): Controle => ({ id, nome, tipo: 'chave', valor, ...(nota ? { nota } : {}) });

function vfDe(x: Contexto, vf: number | { parametro: string; valores: Record<string, number> }): number {
  return typeof vf === 'number' ? vf : vf.valores[x.param(vf.parametro)] ?? 2;
}

/** Alimentação de um módulo: diz se ele funciona com a tensão presente. */
function modulo(x: Contexto) {
  const pv = x.comp.pinos.find((p) => p.tipo === 'alimentacao')!, pg = x.comp.pinos.find((p) => p.tipo === 'gnd')!;
  const vcc = x.no(pv.id), gnd = x.no(pg.id), { min, max } = x.comp.tensao!;
  // Consumo pequeno, só para que um módulo sem fio de alimentação fique em 0 V.
  x.circuito.resistor(vcc, gnd, 20_000);
  const u = (v: Volts) => v[vcc]! - v[gnd]!;
  // A tolerância evita recusar 5 V que chegam como 4,9 V por causa da resistência da fonte.
  const vivo = (v: Volts) => u(v) >= min * 0.93;
  const alimentacao = (v: Volts) => { const t = u(v); return t < 0.5 ? 'sem' as const : t < min * 0.93 ? 'baixa' as const : t > max * 1.1 ? 'alta' as const : 'ok' as const; };
  const limiar = (v: Volts) => Math.max(1, u(v) * 0.45);
  /** Saída que o módulo aciona. null deixa o pino solto. */
  const saida = (pino: string, volts: (v: Volts) => number | null, r = 100) => x.circuito.ramo(x.no(pino), gnd, 0, 0, (v, m) => {
    const t = vivo(v) ? volts(v) : null;
    m.g = t === null ? 0 : 1 / r; m.e = t ?? 0;
  });
  const aberta = (pino: string, baixo: () => boolean) => x.circuito.ramo(x.no(pino), gnd, 0, 0, (v, m) => { m.g = vivo(v) && baixo() ? 1 / 40 : 0; });
  const pullup = (pino: string) => x.circuito.resistor(x.no(pino), vcc, 10_000);
  return { vcc, gnd, u, vivo: () => vivo(x.tensoes()), vivoEm: vivo, alimentacao, limiar, saida, aberta, pullup };
}
function enderecoDe(x: Contexto, m: ReturnType<typeof modulo>): () => number {
  const e = x.comp.enderecoI2c!;
  if (typeof e === 'string') return () => Number(e);
  if ('parametro' in e) return () => Number(x.param(e.parametro));
  const no = x.no(e.pino);
  // Pino de endereço solto conta como nível baixo, como na maioria dos módulos.
  return () => { const v = x.tensoes(); return Number(v[no]! - v[m.gnd]! > m.limiar(v) ? e.alto : e.baixo); };
}

/** Média no tempo, zerada a cada leitura. */
class Media {
  private soma = 0; private us = 0; private ultima = 0;
  somar(valor: number, us: number) { this.soma += valor * us; this.us += us; this.ultima = valor; }
  tomar(): number { const m = this.us > 0 ? this.soma / this.us : this.ultima; this.soma = this.us = 0; return m; }
}
const brilho = (mA: number) => (mA < 0.05 ? 0 : Math.min(1, Math.sqrt(mA / 12)));
const COR_LUZ: Record<string, string> = { Vermelho: '#ff3b2f', Verde: '#35d06a', Amarelo: '#ffc91f', Azul: '#3d8bff', Branco: '#ffffff' };
const LIMITE_LED_MA = 30;

function motor(x: Contexto, a: string, b: string): PecaSim {
  const r = x.circuito.resistor(x.no(a), x.no(b), 30), media = new Media();
  return {
    medir: (v, us) => media.somar(v[r.a]! - v[r.b]!, us),
    estado: () => {
      const volts = media.tomar(), max = x.comp.tensao!.max;
      if (volts > max * 1.25) x.avisar(`${x.item.ref} recebe ${volts.toFixed(1).replace('.', ',')} V, acima do limite de ${max} V.`);
      // Abaixo de cerca de 1 V, o atrito impede o motor de girar.
      return { tipo: 'motor', volts, velocidade: Math.abs(volts) < 1 ? 0 : Math.max(-1, Math.min(1, volts / max)) };
    },
  };
}

type Modelo = (x: Contexto) => PecaSim;
const falhaDe = (rotulo: string) => chave('falha', rotulo);

const POR_FORMA: Partial<Record<Componente['forma'], Modelo>> = {
  resistor: (x) => { x.circuito.resistor(x.no('1'), x.no('2'), ohms(x.param('valor')) ?? 1e3); return {}; },
  diodo: (x) => { x.circuito.diodo(x.no('A'), x.no('K'), 0.7, 0.5); return {}; },
  led: (x) => {
    const d = x.comp.diodos[0]!, r = x.circuito.diodo(x.no(d.a), x.no(d.k), vfDe(x, d.vf), 12), media = new Media();
    let queimou = false;
    return {
      medir: (v, us) => media.somar(Circuito.corrente(r, v) * 1000, us),
      estado: () => {
        const mA = media.tomar();
        if (mA > LIMITE_LED_MA && !queimou) { queimou = true; x.avisar(`${x.item.ref} recebe ${Math.round(mA)} mA. Um LED comum aguenta cerca de 20 mA: falta o resistor ou ele é baixo demais.`); }
        return { tipo: 'luz', cor: COR_LUZ[x.param('cor')] ?? '#ff3b2f', brilho: brilho(mA), mA };
      },
    };
  },
  'led-rgb': (x) => {
    const canais = x.comp.diodos.filter((d) => !d.quando || x.param(d.quando.parametro) === d.quando.valor)
      .map((d) => ({ cor: d.a === 'COM' ? d.k : d.a, r: x.circuito.diodo(x.no(d.a), x.no(d.k), vfDe(x, d.vf), 12), media: new Media() }));
    return {
      medir: (v, us) => { for (const c of canais) c.media.somar(Circuito.corrente(c.r, v) * 1000, us); },
      estado: () => {
        const de = (cor: string) => {
          const mA = canais.find((c) => c.cor === cor)!.media.tomar();
          if (mA > LIMITE_LED_MA) x.avisar(`${x.item.ref}, cor ${cor}, recebe ${Math.round(mA)} mA. Confira o resistor em série.`);
          return brilho(mA);
        };
        return { tipo: 'rgb', r: de('R'), g: de('G'), b: de('B') };
      },
    };
  },
  botao: (x) => {
    const c: Controle = { id: 'pressionado', nome: 'Pressionar', tipo: 'aperto', valor: 0 };
    x.circuito.ramo(x.no('1'), x.no('2'), 0, 0, (_v, r) => { r.g = num(c) ? 100 : 0; });
    return { controles: [c] };
  },
  potenciometro: (x) => {
    const c = numero('posicao', 'Posição', 50, 0, 100, 1, '%'), total = ohms(x.param('valor')) ?? 1e4;
    const metade = (a: string, b: string, parte: () => number) => x.circuito.ramo(x.no(a), x.no(b), 0, 0, (_v, r) => { r.g = 1 / Math.max(2, total * parte()); });
    metade('1', '2', () => num(c) / 100); metade('2', '3', () => 1 - num(c) / 100);
    return { controles: [c] };
  },
  ldr: (x) => {
    const c = numero('luz', 'Luz', 300, 1, 10_000, 1, 'lux', { log: true, nota: 'Cerca de 10 lux à noite com luz fraca, 300 em uma sala e 10.000 ao ar livre.' });
    // Curva típica de um LDR de 10 a 20 kΩ em 10 lux.
    x.circuito.ramo(x.no('1'), x.no('2'), 0, 0, (_v, r) => { r.g = 1 / (15_000 * (10 / Math.max(1, num(c))) ** 0.7); });
    return { controles: [c] };
  },
  'capacitor-eletrolitico': () => ({}), 'capacitor-ceramico': () => ({}), protoboard: () => ({}), jumper: () => ({}),
};

function fonte(x: Contexto): PecaSim {
  const pino = x.comp.pinos.find((p) => p.fornece !== undefined)!, gnd = x.comp.pinos.find((p) => p.tipo === 'gnd')!;
  const volts = vfDe(x, pino.fornece!), c = chave('ligada', 'Ligada', 1);
  x.circuito.ramo(x.no(pino.id), x.no(gnd.id), 0, volts, (_v, r) => { r.g = num(c) ? 20 : 0; });
  return { controles: [c] };
}
function dht(x: Contexto): PecaSim {
  const m = modulo(x), onze = x.comp.id === 'dht11', no = x.no('DATA');
  const t = onze ? numero('temperatura', 'Temperatura', 25, 0, 50, 0.5, '°C') : numero('temperatura', 'Temperatura', 25, -40, 80, 0.1, '°C');
  const u = numero('umidade', 'Umidade', 55, onze ? 20 : 0, onze ? 90 : 100, onze ? 1 : 0.1, '%'), falha = falhaDe('Simular falha do sensor');
  let baixo = false, desceu = -1, ocupado = false;
  m.aberta('DATA', () => baixo);
  const por = (n: boolean) => { baixo = n; x.mudou(); };
  const bytes = () => {
    const q = (n: number) => (onze ? [Math.trunc(n), Math.round((n % 1) * 10)] : (() => { const w = Math.round(Math.abs(n) * 10) | (n < 0 ? 0x8000 : 0); return [w >> 8, w & 255]; })());
    const d = [...q(num(u)), ...q(num(t))];
    return [...d, d.reduce((a, b) => a + b, 0) & 255];
  };
  x.observar(no, m.gnd, m.limiar, (alto) => {
    if (ocupado) return;
    if (!alto) { desceu = x.relogio.agora(); return; }
    // O sensor responde quando a placa segura a linha em nível baixo e solta.
    if (desceu < 0 || x.relogio.agora() - desceu < (onze ? 15_000 : 800) || num(falha) || !m.vivo()) return;
    ocupado = true; desceu = -1;
    let quando = 30;
    const passo = (us: number, n: boolean) => { x.relogio.agendar(quando, () => por(n)); quando += us; };
    passo(80, true); passo(80, false);
    for (const b of bytes()) for (let i = 7; i >= 0; i--) { passo(50, true); passo((b >> i) & 1 ? 70 : 27, false); }
    passo(50, true); passo(0, false);
    x.relogio.agendar(quando + 5, () => { ocupado = false; desceu = -1; });
  });
  return {
    controles: [t, u, falha], alimentacao: m.alimentacao,
    dispositivo: { tipo: 'dht', pinos: { dados: no }, vivo: m.vivo, api: { modelo: onze ? 11 : 22, ler: () => (num(falha) ? null : { t: num(t), u: num(u) }) } },
  };
}
function crc8(d: number[]): number { let c = 0; for (let b of d) for (let i = 0; i < 8; i++) { const m = (c ^ b) & 1; c >>= 1; if (m) c ^= 0x8c; b >>= 1; } return c; }
function ds18b20(x: Contexto): PecaSim {
  const m = modulo(x), no = x.no('DQ'), t = numero('temperatura', 'Temperatura', 25, -55, 125, 0.1, '°C'), falha = falhaDe('Simular sensor desconectado');
  // Cada sensor tem um número próprio, derivado do identificador da peça.
  let semente = 7; for (const ch of x.item.id + x.item.ref) semente = (semente * 31 + ch.charCodeAt(0)) >>> 0;
  const seis = [0x28, semente & 255, (semente >> 8) & 255, (semente >> 16) & 255, (semente >>> 24) & 255, 0x16, 0x03];
  const rom = [...seis, crc8(seis)];
  let segura = false, desceu = 0, fase: 'nada' | 'rom' | 'busca' | 'confere' | 'funcao' | 'recebe' | 'envia' = 'nada';
  let bits: number[] = [], envio: number[] = [], posicao = 0, config = 0x7f, medida = 0x0550, pronto = 0;
  m.aberta('DQ', () => segura);
  const segurar = (us: number) => { segura = true; x.mudou(); x.relogio.agendar(us, () => { segura = false; x.mudou(); }); };
  const bitsDe = (d: number[]) => d.flatMap((b) => Array.from({ length: 8 }, (_, i) => (b >> i) & 1));
  const enviar = (d: number[]) => { envio = bitsDe(d); fase = 'envia'; };
  const comando = (b: number) => {
    if (fase === 'rom') {
      bits = [];
      if (b === 0xcc) fase = 'funcao'; else if (b === 0xf0) { fase = 'busca'; posicao = 0; } else if (b === 0x55) { fase = 'confere'; posicao = 0; }
      else if (b === 0x33) enviar(rom); else fase = 'nada';
      return;
    }
    bits = [];
    if (b === 0x44) { const n = 9 + ((config >> 5) & 3); medida = Math.round(num(t) * 16) & ~((1 << (12 - n)) - 1) & 0xffff; pronto = x.relogio.agora() + 750_000 / 2 ** (12 - n); envio = []; fase = 'envia'; }
    else if (b === 0xbe) { const s = [medida & 255, medida >> 8, 0x4b, 0x46, config, 0xff, 0x0c, 0x10]; enviar([...s, crc8(s)]); }
    else if (b === 0x4e) fase = 'recebe';
    else if (b === 0xb4) enviar([0xff]);
    else fase = 'nada';
  };
  const recebido = (b: number) => {
    if (fase === 'busca') {
      if (posicao % 3 === 2) { if (b !== bitsDe(rom)[(posicao - 2) / 3]) { fase = 'nada'; return; } }
      if (++posicao === 192) { fase = 'funcao'; bits = []; }
      return;
    }
    if (fase === 'confere') { if (b !== bitsDe(rom)[posicao++]) fase = 'nada'; else if (posicao === 64) { fase = 'funcao'; bits = []; } return; }
    bits.push(b);
    if (fase === 'recebe') { if (bits.length === 24) { config = bits.slice(16).reduce((a, k, i) => a | (k << i), 0); fase = 'nada'; } return; }
    if (bits.length === 8) comando(bits.reduce((a, k, i) => a | (k << i), 0));
  };
  x.observar(no, m.gnd, () => 1.5, (alto) => {
    if (segura || num(falha) || !m.vivo()) return;
    const agora = x.relogio.agora();
    if (alto) {
      if (agora - desceu >= 400) { desceu = Infinity; fase = 'rom'; bits = []; x.relogio.agendar(30, () => segurar(110)); }
      return;
    }
    desceu = agora;
    const saida = fase === 'envia' ? (envio.length ? envio.shift()! : agora >= pronto ? 1 : 0)
      : fase === 'busca' && posicao % 3 < 2 ? bitsDe(rom)[Math.floor(posicao / 3)]! ^ (posicao % 3) : -1;
    if (saida >= 0) { if (fase === 'busca') posicao++; if (saida === 0) segurar(30); return; }
    if (fase === 'nada') return;
    // Janela de escrita: em nível baixo depois de 30 µs é 0.
    const inicio = agora;
    x.relogio.agendar(30, () => { if (desceu === inicio) { const v = x.tensoes(); recebido(v[no]! - v[m.gnd]! > 1.5 ? 1 : 0); } });
  });
  return {
    controles: [t, falha], alimentacao: m.alimentacao,
    dispositivo: { tipo: 'ds18b20', pinos: { dados: no }, vivo: () => m.vivo() && !num(falha), api: { rom, ler: () => num(t) } },
  };
}
function ultrassom(x: Contexto): PecaSim {
  const m = modulo(x), d = numero('distancia', 'Distância', 50, 2, 400, 1, 'cm'), falha = falhaDe('Sem eco (nada à frente)');
  let eco = false, subiu = -1, ocupado = false;
  m.saida('ECHO', (v) => (eco ? m.u(v) : 0));
  const por = (n: boolean) => { eco = n; x.mudou(); };
  x.observar(x.no('TRIG'), m.gnd, m.limiar, (alto) => {
    if (alto) { subiu = x.relogio.agora(); return; }
    if (subiu < 0 || x.relogio.agora() - subiu < 8 || ocupado || !m.vivo()) return;
    ocupado = true;
    // Ida e volta a 343 m/s. Sem eco, o módulo desiste depois de cerca de 38 ms.
    const largura = num(falha) ? 38_000 : (num(d) * 2) / 0.0343;
    x.relogio.agendar(450, () => por(true));
    x.relogio.agendar(450 + largura, () => { por(false); ocupado = false; });
  });
  return { controles: [d, falha], alimentacao: m.alimentacao };
}
function digital(controle: Controle, saidas: (m: ReturnType<typeof modulo>, c: Controle) => void): Modelo {
  return (x) => { const m = modulo(x), c = { ...controle }; saidas(m, c); return { controles: [c], alimentacao: m.alimentacao }; };
}
function i2c(x: Contexto, m: ReturnType<typeof modulo>, escravo: EscravoI2c, tipo: Dispositivo['tipo'], falha: () => boolean = () => false): Pick<PecaSim, 'i2c' | 'dispositivo' | 'alimentacao'> {
  m.pullup('SDA'); m.pullup('SCL');
  const vivo = () => m.vivo() && !falha();
  return { i2c: { sda: x.no('SDA'), scl: x.no('SCL'), escravo }, dispositivo: { tipo, pinos: { sda: x.no('SDA'), scl: x.no('SCL') }, vivo, api: escravo }, alimentacao: m.alimentacao };
}
function servo(x: Contexto): PecaSim {
  const m = modulo(x);
  let subiu = -1, alvo: number | null = null, angulo = 90, visto = 0;
  const mover = () => { const agora = x.relogio.agora(); if (alvo !== null && m.vivo()) { const max = ((agora - visto) / 1e6) * 500; angulo += Math.max(-max, Math.min(max, alvo - angulo)); } visto = agora; };
  x.observar(x.no('PWM'), m.gnd, () => 1.5, (alto) => {
    const agora = x.relogio.agora();
    if (alto) { subiu = agora; return; }
    const us = agora - subiu;
    if (subiu >= 0 && us >= 350 && us <= 2800) { mover(); alvo = Math.max(0, Math.min(180, ((us - 544) / (2400 - 544)) * 180)); }
    subiu = -1;
  });
  return { alimentacao: m.alimentacao, estado: () => { mover(); return { tipo: 'servo', angulo: alvo === null ? null : Math.round(angulo) }; } };
}
function buzzer(x: Contexto): PecaSim {
  const r = x.circuito.resistor(x.no('+'), x.no('-'), 170), media = new Media(), ativo = x.param('tipo') === 'Ativo';
  let alto = false, subidas = 0, usTotal = 0, pwm = 0, viuAlto = false, viuBaixo = false;
  return {
    medir: (v, us, hz) => {
      const u = v[r.a]! - v[r.b]!, n = u > 1.5;
      media.somar(u, us);
      if (n && !alto) subidas++;
      alto = n; usTotal += us; if (hz) pwm = hz; if (n) viuAlto = true; else viuBaixo = true;
    },
    estado: (us) => {
      const u = media.tomar(), porBordas = us > 0 ? (subidas * 1e6) / Math.max(us, usTotal) : 0, varia = viuAlto && viuBaixo;
      const hz = varia ? (pwm || Math.round(porBordas)) : 0;
      subidas = usTotal = pwm = 0; viuAlto = viuBaixo = false;
      return ativo ? { tipo: 'som', tocando: u > 1.2, hz: 0 } : { tipo: 'som', tocando: hz >= 30, hz };
    },
  };
}
function rele(x: Contexto): PecaSim {
  const m = modulo(x), baixo = x.param('acionamento') === 'Nível baixo', entrada = x.no('IN');
  // Entrada solta fica desligada: o módulo tem um resistor que a leva ao nível de repouso.
  x.circuito.resistor(entrada, baixo ? m.vcc : m.gnd, 10_000);
  const ligado = (v: Volts) => m.vivoEm(v) && (v[entrada]! - v[m.gnd]! > m.limiar(v)) !== baixo;
  x.circuito.ramo(x.no('COM'), x.no('NO'), 0, 0, (v, r) => { r.g = ligado(v) ? 50 : 0; });
  x.circuito.ramo(x.no('COM'), x.no('NC'), 0, 0, (v, r) => { r.g = ligado(v) ? 0 : 50; });
  const media = new Media();
  return { alimentacao: m.alimentacao, medir: (v, us) => media.somar(ligado(v) ? 1 : 0, us), estado: () => ({ tipo: 'rele', ligado: media.tomar() > 0.5 }) };
}
function l298n(x: Contexto): PecaSim {
  const vs = x.no('12V'), gnd = x.no('GND'), v5 = x.no('5V'), c = x.circuito;
  c.resistor(vs, gnd, 5000);
  const vivo = (v: Volts) => v[vs]! - v[gnd]! > 4.5;
  // O regulador do módulo só entrega 5 V com pelo menos 7 V na entrada.
  c.ramo(v5, gnd, 0, 5, (v, r) => { r.g = v[vs]! - v[gnd]! >= 7 ? 5 : 0; });
  const alto = (pino: string) => { const n = x.no(pino); c.resistor(n, gnd, 100_000); return (v: Volts) => v[n]! - v[gnd]! > 1.5; };
  const canais = ([['Motor de OUT1 e OUT2', 'ENA', ['IN1', 'OUT1'], ['IN2', 'OUT2']], ['Motor de OUT3 e OUT4', 'ENB', ['IN3', 'OUT3'], ['IN4', 'OUT4']]] as const).map(([nome, en, p, q]) => {
    // Sem fio em ENA ou ENB, vale o jumper que vem no módulo: sempre habilitado.
    const habilitado = x.ligado(en) ? alto(en) : () => true;
    const nos = [p, q].map(([entrada, saida]) => {
      const liga = alto(entrada), no = x.no(saida);
      c.ramo(no, gnd, 0, 0, (v, r) => { r.g = vivo(v) && habilitado(v) ? 0.5 : 0; r.e = liga(v) ? v[vs]! - v[gnd]! - 2 : 0; });
      c.resistor(no, gnd, 100_000);
      return no;
    });
    return { nome, a: nos[0]!, b: nos[1]!, media: new Media() };
  });
  return {
    alimentacao: (v) => (v[vs]! - v[gnd]! < 0.5 ? 'sem' : vivo(v) ? 'ok' : 'baixa'),
    medir: (v, us) => { for (const k of canais) k.media.somar(v[k.a]! - v[k.b]!, us); },
    estado: () => ({ tipo: 'motores', motores: canais.map((k) => ({ nome: k.nome, volts: k.media.tomar() })) }),
  };
}
function fita(x: Contexto): PecaSim {
  const m = modulo(x), n = Number(x.param('quantidade')), no = x.no('DIN');
  let leds: [number, number, number][] = Array.from({ length: n }, () => [0, 0, 0]);
  let subiu = -1, bits: number[] = [], ultimo = 0;
  const fechar = () => {
    const k = Math.floor(bits.length / 24);
    // Cada LED consome 24 bits, na ordem verde, vermelho e azul. Os que não recebem dados mantêm a cor.
    for (let i = 0; i < Math.min(k, n); i++) { const b = (j: number) => parseInt(bits.slice(i * 24 + j * 8, i * 24 + j * 8 + 8).join(''), 2); leds[i] = [b(1), b(0), b(2)]; }
    bits = [];
  };
  x.observar(no, m.gnd, m.limiar, (alto) => {
    const agora = x.relogio.agora();
    if (alto) { if (agora - ultimo > 50 && bits.length) fechar(); subiu = agora; return; }
    if (subiu >= 0) bits.push(agora - subiu > 0.55 ? 1 : 0);
    ultimo = agora;
  });
  return {
    alimentacao: m.alimentacao,
    estado: () => { if (bits.length && x.relogio.agora() - ultimo > 50) fechar(); if (!m.vivo()) leds = leds.map(() => [0, 0, 0]); return { tipo: 'fita', leds: leds.map((l) => [...l]) }; },
    dispositivo: { tipo: 'fita', pinos: { dados: no }, vivo: m.vivo, api: { quantidade: n, definir: (cores: [number, number, number][]) => { cores.slice(0, n).forEach((k, i) => { leds[i] = [...k]; }); } } },
  };
}
export interface ApiUart { escrever(b: number, baud: number): void; ler(): number | null; disponivel(): number; espiar(): number | null }
function hc05(x: Contexto): PecaSim {
  const m = modulo(x), BIT = 1e6 / 9600, rx = x.no('RXD'), tx = x.no('TXD');
  const envio: Controle = { id: 'enviar', nome: 'Enviar pelo celular', tipo: 'texto', valor: '' };
  let recebido = '', alto = true, transmitindo = false, lendo = false;
  const fila: number[] = [];
  // A biblioteca da simulação comportamental lê os bytes direto; no firmware, eles saem bit a bit em TXD.
  let direto = false;
  m.saida('TXD', () => (alto ? 3.3 : 0));
  const guardar = (b: number) => { recebido = (recebido + String.fromCharCode(b)).slice(-400); };
  const transmitir = () => {
    if (transmitindo || direto || !fila.length || !m.vivo()) return;
    transmitindo = true;
    const b = fila.shift()!;
    [0, ...Array.from({ length: 8 }, (_, i) => (b >> i) & 1), 1].forEach((bit, i) => x.relogio.agendar(i * BIT + 1, () => { alto = bit === 1; x.mudou(); }));
    x.relogio.agendar(10.5 * BIT, () => { transmitindo = false; transmitir(); });
  };
  x.observar(rx, m.gnd, () => 1.5, (n) => {
    if (n || lendo || !m.vivo()) return;
    lendo = true;
    let b = 0;
    for (let i = 0; i < 8; i++) x.relogio.agendar(BIT * (1.5 + i), () => { const v = x.tensoes(); if (v[rx]! - v[m.gnd]! > 1.5) b |= 1 << i; });
    x.relogio.agendar(BIT * 9.4, () => { lendo = false; if (!direto) guardar(b); });
  });
  const api: ApiUart = {
    escrever: (b, baud) => { direto = true; guardar(baud === 9600 ? b : 63); },
    ler: () => { direto = true; return fila.shift() ?? null; }, disponivel: () => { direto = true; return fila.length; }, espiar: () => fila[0] ?? null,
  };
  return {
    controles: [envio], alimentacao: m.alimentacao,
    aoDefinir: () => { fila.push(...new TextEncoder().encode(String(envio.valor))); envio.valor = ''; if (m.vivo()) transmitir(); else fila.length = 0; },
    estado: () => ({ tipo: 'texto', rotulo: 'Recebido no celular', texto: recebido }),
    dispositivo: { tipo: 'uart', pinos: { rx, tx }, vivo: m.vivo, api },
  };
}
function rc522(x: Contexto): PecaSim {
  const m = modulo(x), cartao = chave('cartao', 'Cartão no leitor'), uidTexto: Controle = { id: 'uid', nome: 'Número do cartão', tipo: 'texto', valor: 'DE AD BE EF', nota: 'Quatro bytes em hexadecimal.' };
  const uid = () => { const b = (String(uidTexto.valor).match(/[0-9a-f]{2}/gi) ?? []).slice(0, 4).map((s) => parseInt(s, 16)); while (b.length < 4) b.push(0); return b; };
  const chip = new Mfrc522(() => (num(cartao) ? uid() : null)), rst = x.no('RST');
  let parado = false;
  x.observar(x.no('SDA'), m.gnd, m.limiar, (n) => { if (!n) chip.selecionar(); });
  x.observar(rst, m.gnd, m.limiar, (n) => { if (n) chip.reiniciar(); });
  // Em operação, RST precisa ficar em nível alto. Os módulos têm um resistor até a alimentação.
  x.circuito.resistor(rst, m.vcc, 10_000);
  return {
    controles: [cartao, uidTexto], alimentacao: m.alimentacao,
    aoDefinir: (id) => { if (id === 'cartao' && !num(cartao)) { chip.saiu(); parado = false; } },
    spi: { ss: x.no('SDA'), sck: x.no('SCK'), mosi: x.no('MOSI'), miso: x.no('MISO'), transferir: (b) => (m.vivo() ? chip.transferir(b) : 0) },
    dispositivo: { tipo: 'rfid', pinos: { ss: x.no('SDA'), sck: x.no('SCK'), mosi: x.no('MOSI'), miso: x.no('MISO') }, vivo: m.vivo, api: { novo: () => num(cartao) === 1 && !parado, uid, parar: () => { parado = true; } } },
  };
}
/** Corrente que passa pelo sensor, somada à de uma carga fora do projeto. */
function passagem(x: Contexto, a: string, b: string, r: number): Ramo { return x.circuito.resistor(x.no(a), x.no(b), r); }

const POR_ID: Record<string, Modelo> = {
  dht11: dht, dht22: dht, ds18b20, 'hc-sr04': ultrassom, 'hc-05': hc05, rc522, l298n, ws2812b: fita,
  'servo-sg90': servo, buzzer, 'rele-5v-1ch': rele, 'fonte-5v': fonte, 'bateria-18650': fonte,
  'motor-dc-tt': (x) => motor(x, '1', '2'), 'bomba-agua-5v': (x) => motor(x, '+', '-'),
  'hc-sr501': digital(chave('movimento', 'Movimento à frente'), (m, c) => m.saida('OUT', () => (num(c) ? 3.3 : 0))),
  mq2: (x) => {
    const m = modulo(x), g = numero('gas', 'Gás no ar', 15, 0, 100, 1, '%', { nota: 'Nível relativo, não é ppm.' }), l = numero('limiar', 'Ajuste do alarme no módulo', 50, 5, 95, 1, '%');
    m.saida('AO', (v) => (m.u(v) * num(g)) / 100, 1000); m.saida('DO', (v) => (num(g) > num(l) ? 0 : m.u(v)));
    return { controles: [g, l], alimentacao: m.alimentacao };
  },
  tcrt5000: digital(numero('reflexo', 'Reflexo da superfície', 80, 0, 100, 1, '%', { nota: 'Abaixo de 40 % o módulo entende que há uma linha preta.' }),
    (m, c) => { m.saida('AO', (v) => (m.u(v) * num(c)) / 100, 1000); m.saida('DO', (v) => (num(c) < 40 ? m.u(v) : 0)); }),
  'umidade-solo-capacitivo': digital(numero('umidade', 'Umidade do solo', 45, 0, 100, 1, '%'), (m, c) => m.saida('AOUT', () => 2.6 - (1.4 * num(c)) / 100, 1000)),
  'transistor-2n2222': (x) => {
    const base = x.circuito.diodo(x.no('B'), x.no('E'), 0.65, 5);
    // Usado como chave: satura quando há corrente de base.
    x.circuito.ramo(x.no('C'), x.no('E'), 0, 0.1, (v, r) => { r.g = Circuito.corrente(base, v) > 5e-5 && v[r.a]! > v[r.b]! ? 1 : 0; });
    return {};
  },
  'mosfet-irlz44n': (x) => {
    const g = x.no('G'), s = x.no('S');
    x.circuito.ramo(x.no('D'), s, 0, 0, (v, r) => { r.g = v[g]! - v[s]! > 2 ? 40 : 0; });
    // Diodo interno do MOSFET, da fonte para o dreno.
    x.circuito.diodo(s, x.no('D'), 0.8, 0.1);
    return {};
  },
  'regulador-ams1117': (x) => {
    const e = x.no('VIN'), g = x.no('GND');
    x.circuito.resistor(e, g, 5000);
    x.circuito.ramo(x.no('OUT'), g, 0, 3.3, (v, r) => { const u = v[e]! - v[g]!; r.g = u > 1.5 ? 10 : 0; r.e = Math.min(3.3, u - 1.1); });
    return {};
  },
  acs712: (x) => {
    const m = modulo(x), r = passagem(x, 'IP+', 'IP-', 0.01), c = numero('corrente', 'Corrente de uma carga fora do projeto', 0, -5, 5, 0.1, 'A');
    const sens = { '5 A': 0.185, '20 A': 0.1, '30 A': 0.066 }[x.param('faixa')] ?? 0.185;
    m.saida('OUT', (v) => Math.max(0, Math.min(m.u(v), m.u(v) / 2 + sens * (Circuito.corrente(r, v) + num(c)))), 500);
    return { controles: [c], alimentacao: m.alimentacao };
  },
  ina219: (x) => {
    const m = modulo(x), r = passagem(x, 'VIN+', 'VIN-', 0.1), livre = !x.ligado('VIN+') && !x.ligado('VIN-');
    const i = numero('corrente', 'Corrente de uma carga fora do projeto', 0, 0, 3000, 10, 'mA'), t = numero('tensao', 'Tensão da carga', 12, 0, 26, 0.1, 'V'), falha = falhaDe('Simular sensor desconectado');
    const medir = () => { const v = x.tensoes(); return { barramentoV: livre ? num(t) : v[r.b]! - v[m.gnd]!, correnteA: Circuito.corrente(r, v) + num(i) / 1000 }; };
    return { controles: [...(livre ? [t] : []), i, falha], ...i2c(x, m, new Ina219(enderecoDe(x, m), medir), 'ina219', () => num(falha) === 1) };
  },
  bmp280: (x) => {
    const m = modulo(x), t = numero('temperatura', 'Temperatura', 25, -40, 85, 0.1, '°C'), p = numero('pressao', 'Pressão', 1013, 300, 1100, 1, 'hPa'), falha = falhaDe('Simular sensor desconectado');
    return { controles: [t, p, falha], ...i2c(x, m, new Bmp280(enderecoDe(x, m), () => ({ t: num(t), hPa: num(p) })), 'bmp280', () => num(falha) === 1) };
  },
  'oled-ssd1306': (x) => { const m = modulo(x), tela = new Ssd1306(enderecoDe(x, m)()); return { ...i2c(x, m, tela, 'oled'), estado: () => { if (!m.vivo()) tela.desligar(); return { tipo: 'oled', ...tela.imagem() }; } }; },
  'lcd-1602-i2c': (x) => { const m = modulo(x), tela = new Lcd1602(enderecoDe(x, m)()); return { ...i2c(x, m, tela, 'lcd'), estado: () => { if (!m.vivo()) tela.desligar(); return { tipo: 'lcd', ...tela.imagem() }; } }; },
};

export const modeloDe = (c: Componente): Modelo | undefined => POR_ID[c.id] ?? POR_FORMA[c.forma];
