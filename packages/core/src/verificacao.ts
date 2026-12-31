import type { Componente, Placa } from './catalogo.ts';
import { assinar, gerarCodigo } from './codigo.ts';
import { calcularRedes, chavePonta, nomePonta, PLACA, Uniao, type BaseCatalogo, type Ponta, type Rede } from './ligacoes.ts';
import { pendenciasDeCatalogo, type ConteudoProjeto, type ItemProjeto } from './projeto.ts';
import { ohms } from './resistor.ts';

export const REGRAS = {
  alimentacao: 'Alimentação correta',
  'tensao-gpio': 'Tensão compatível com os GPIOs',
  curto: 'Curto-circuito',
  conflitos: 'Conexões conflitantes',
  'gnd-comum': 'GND comum',
  led: 'LED com resistor limitador',
  corrente: 'Corrente dentro dos limites',
  pinos: 'Pinos compatíveis com a função',
  interfaces: 'Conflitos de interfaces',
  inicializacao: 'Pinos de inicialização',
  'entradas-saidas': 'Uso de entradas e saídas',
  motores: 'Alimentação de motores e módulos',
} as const;
export type RegraVerificacao = keyof typeof REGRAS;
export type Nivel = 'erro' | 'alerta' | 'info';

export interface Achado {
  /** Muda quando o texto muda: serve para saber quais alertas o revisor já leu. */
  chave: string;
  regra: RegraVerificacao; nivel: Nivel;
  descricao: string;
  /** Peças e placa envolvidas. */
  itens: string[]; componentes: string[];
  consequencia: string; motivo: string; correcao: string;
  /** Ligações para destacar no desenho. */
  ligacoes: string[];
}
export interface Verificacao {
  achados: Achado[];
  erros: number; alertas: number; infos: number;
  /** O que ficou de fora da análise. */
  naoVerificado: string[];
  assinatura: string;
  situacao: 'sem-circuito' | 'com-erros' | 'aguardando-revisao' | 'revisado';
}

export const AVISO_VERIFICACAO = 'Esta verificação não garante que o circuito é seguro. Ela confere apenas as regras listadas, com dados resumidos do catálogo. Antes de energizar, confira os datasheets e peça a revisão de uma pessoa responsável.';

/** Muda junto com o circuito, mas não com nome, posições ou código. */
export function assinarCircuito(c: ConteudoProjeto): string {
  const pares = c.ligacoes.map((l) => [chavePonta(l.de), chavePonta(l.para)].sort().join('|')).sort();
  return assinar([c.placaId, c.itens.map((i) => [i.id, i.componenteId, Object.entries(i.parametros).sort()]).sort(), pares, c.logica.mqtt !== null || c.logica.pagina !== null]);
}

const num = (v: number, casas = 1) => v.toLocaleString('pt-BR', { maximumFractionDigits: casas });
const volts = (v: number) => `${num(v)} V`;
const ma = (v: number) => `${num(v, v < 10 ? 1 : 0)} mA`;

interface Fonte { ponta: Ponta; nome: string; v: number; externa: boolean; gnd: string | null; limiteMa: number | null }
interface Elemento { a: string; b: string; estados: number[] }
interface Peca { item: ItemProjeto; k: Componente }
const ABERTO = Infinity, FECHADO = 0.01;

/** Resolve uma rede de resistores com nós de tensão conhecida. A condutância mínima evita sistema sem solução em nós soltos. */
function resolver(nos: string[], fixos: Map<string, number>, rs: { a: string; b: string; r: number }[], injecao: Map<string, number> = new Map()): Map<string, number> {
  const livres = nos.filter((n) => !fixos.has(n)), pos = new Map(livres.map((n, i) => [n, i]));
  const m = livres.map((n) => { const linha = new Array<number>(livres.length + 1).fill(0); linha[pos.get(n)!] = 1e-10; linha[livres.length] = injecao.get(n) ?? 0; return linha; });
  for (const { a, b, r } of rs) {
    if (r === ABERTO || a === b) continue;
    const g = 1 / r;
    for (const [x, y] of [[a, b], [b, a]] as const) {
      const i = pos.get(x);
      if (i === undefined) continue;
      m[i]![i]! += g;
      const j = pos.get(y);
      if (j === undefined) m[i]![livres.length]! += g * fixos.get(y)!; else m[i]![j]! -= g;
    }
  }
  for (let i = 0; i < livres.length; i++) {
    let p = i;
    for (let j = i + 1; j < livres.length; j++) if (Math.abs(m[j]![i]!) > Math.abs(m[p]![i]!)) p = j;
    [m[i], m[p]] = [m[p]!, m[i]!];
    for (let j = 0; j < livres.length; j++) if (j !== i) {
      const f = m[j]![i]! / m[i]![i]!;
      if (f) for (let k = i; k <= livres.length; k++) m[j]![k]! -= f * m[i]![k]!;
    }
  }
  return new Map([...fixos, ...livres.map((n, i) => [n, m[i]![livres.length]! / m[i]![i]!] as const)]);
}

export function verificar(c: ConteudoProjeto, cat: BaseCatalogo): Verificacao {
  const assinatura = assinarCircuito(c);
  const placa = cat.placas.find((p) => p.id === c.placaId);
  const naoVerificado = pendenciasDeCatalogo(c, cat.placas, cat.componentes).map((p) => (p.itemRef ? `${p.itemRef}: ${p.texto}` : p.texto));
  if (!placa || !c.ligacoes.length) return { achados: [], erros: 0, alertas: 0, infos: 0, naoVerificado, assinatura, situacao: 'sem-circuito' };
  const achados = new Verificador(c, cat, placa).executar();
  const n = (x: Nivel) => achados.filter((a) => a.nivel === x).length;
  const r = c.revisao;
  const revisado = r !== null && r.assinatura === assinatura && achados.every((a) => a.nivel !== 'alerta' || r.alertas.includes(a.chave));
  return {
    achados, erros: n('erro'), alertas: n('alerta'), infos: n('info'), naoVerificado, assinatura,
    situacao: n('erro') || naoVerificado.length ? 'com-erros' : revisado ? 'revisado' : 'aguardando-revisao',
  };
}

/** Registra a revisão humana. Não é possível com erros pendentes. */
export function registrarRevisao(c: ConteudoProjeto, cat: BaseCatalogo, responsavel: string, observacao: string, data: string): ConteudoProjeto {
  const v = verificar(c, cat);
  if (v.situacao === 'com-erros' || v.situacao === 'sem-circuito') throw new Error('Corrija os erros antes de registrar a revisão.');
  return { ...c, revisao: { responsavel: responsavel.trim(), observacao, data, assinatura: v.assinatura, alertas: v.achados.filter((a) => a.nivel === 'alerta').map((a) => a.chave) } };
}

class Verificador {
  private c: ConteudoProjeto;
  private cat: BaseCatalogo;
  private placa: Placa;
  private redes: Rede[];
  private pecas: Peca[];
  private achados: Achado[] = [];
  /** Nó elétrico de cada pino ligado. Pinos unidos por dentro de uma peça, como em um shunt, são o mesmo nó. */
  private nos = new Uniao();
  private redesDoNo = new Map<string, Rede[]>();
  private ligadas = new Set<string>();
  private fontes: Fonte[] = [];
  /** Tensão fixa de cada nó: 0 no GND e a da fonte nos positivos. */
  private fixos = new Map<string, number>();
  private terras = new Set<string>();
  private elementos: Elemento[] = [];
  private correnteGpio = new Map<string, { ref: string; id: string; ma: number }[]>();

  constructor(c: ConteudoProjeto, cat: BaseCatalogo, placa: Placa) {
    this.c = c; this.cat = cat; this.placa = placa;
    this.redes = calcularRedes(c, cat);
    this.pecas = c.itens.flatMap((item) => { const k = cat.componentes.find((x) => x.id === item.componenteId); return k ? [{ item, k }] : []; });
    for (const r of this.redes) for (const p of r.pontas) { this.ligadas.add(chavePonta(p)); this.nos.unir(chavePonta(r.pontas[0]!), chavePonta(p)); }
    for (const { item, k } of this.pecas) for (const x of k.conduz) if (x.modo === 'sempre' && this.ligado(item.id, x.a) && this.ligado(item.id, x.b)) this.nos.unir(this.id(item.id, x.a), this.id(item.id, x.b));
    // Os pinos da placa ligados entre si por dentro já estão unidos nas redes; aqui entram também os que não têm fio.
    for (const r of this.redes) { const n = this.nos.raiz(chavePonta(r.pontas[0]!)); const l = this.redesDoNo.get(n); if (l) l.push(r); else this.redesDoNo.set(n, [r]); }
    this.mapearFontes();
    this.mapearElementos();
  }

  private id(item: string, pino: string) { return chavePonta({ item, pino }); }
  private ligado(item: string, pino: string) { return this.ligadas.has(this.id(item, pino)); }
  /** Nó do pino, ou null se não houver fio nele. */
  private no(item: string, pino: string): string | null { return this.ligado(item, pino) ? this.nos.raiz(this.id(item, pino)) : null; }
  private valor(p: Peca, id: string) { return p.item.parametros[id] ?? p.k.parametros.find((x) => x.id === id)?.padrao ?? ''; }
  private porOpcao(p: Peca, v: number | { parametro: string; valores: Record<string, number> }) { return typeof v === 'number' ? v : v.valores[this.valor(p, v.parametro)] ?? Math.max(...Object.values(v.valores)); }
  private nome(item: string, pino: string) { return nomePonta(this.c, this.cat, { item, pino }); }
  private pontasDo(no: string): Ponta[] { return (this.redesDoNo.get(no) ?? []).flatMap((r) => r.pontas); }
  private fios(...nos: (string | null)[]) { return [...new Set(nos.flatMap((n) => (n ? this.redesDoNo.get(n) ?? [] : [])).flatMap((r) => r.ligacoes))]; }
  private terraPlaca(): string | null { const g = this.placa.pinos.find((p) => p.tipo === 'gnd' && this.ligado(PLACA, p.id)); return g ? this.no(PLACA, g.id) : null; }
  /** GPIOs ligados direto ao nó. */
  private gpios(no: string) {
    const achados = this.pontasDo(no).filter((p) => p.item === PLACA).map((p) => { const q = this.placa.pinos.find((x) => x.id === p.pino); return q?.equivale ? this.placa.pinos.find((x) => x.id === q.equivale) : q; });
    return [...new Set(achados)].filter((q) => q?.tipo === 'gpio').map((q) => q!);
  }

  private achar(regra: RegraVerificacao, nivel: Nivel, itens: string[], descricao: string, consequencia: string, motivo: string, correcao: string, ligacoes: string[] = []) {
    const unicos = [...new Set(itens)];
    const componentes = unicos.map((i) => { if (i === PLACA) return this.placa.nome; const p = this.pecas.find((x) => x.item.id === i); return p ? `${p.item.ref} (${p.k.nome})` : i; });
    const chave = assinar([regra, nivel, descricao]);
    if (!this.achados.some((a) => a.chave === chave)) this.achados.push({ chave, regra, nivel, descricao, itens: unicos, componentes, consequencia, motivo, correcao, ligacoes });
  }

  private mapearFontes() {
    for (const q of this.placa.pinos) if (q.tipo === 'alimentacao' && this.ligado(PLACA, q.id)) {
      const m = /^(\d+(?:,\d+)?) V/.exec(q.tensao ?? '');
      // Pinos com faixa, como VIN, são entradas: só têm tensão se houver uma fonte neles.
      if (m) this.fontes.push({ ponta: { item: PLACA, pino: q.id }, nome: `${q.rotulo} da placa`, v: Number(m[1]!.replace(',', '.')), externa: false, gnd: this.terraPlaca(), limiteMa: q.limiteMa ?? null });
    }
    for (const p of this.pecas) for (const q of p.k.pinos) if (q.fornece !== undefined && this.ligado(p.item.id, q.id)) {
      const gnd = p.k.pinos.find((x) => x.tipo === 'gnd');
      const amperes = /^(\d+(?:,\d+)?) A$/.exec(this.valor(p, 'corrente'));
      const limiteMa = amperes ? Number(amperes[1]!.replace(',', '.')) * 1000 : p.k.conduz.length ? null : p.k.corrente?.maximaMa ?? null;
      this.fontes.push({ ponta: { item: p.item.id, pino: q.id }, nome: this.nome(p.item.id, q.id), v: this.porOpcao(p, q.fornece), externa: true, gnd: gnd ? this.no(p.item.id, gnd.id) : null, limiteMa });
    }
    for (const q of this.placa.pinos) if (q.tipo === 'gnd' && this.ligado(PLACA, q.id)) this.terras.add(this.no(PLACA, q.id)!);
    for (const f of this.fontes) if (f.gnd) this.terras.add(f.gnd);
    for (const f of this.fontes) { const n = this.no(f.ponta.item, f.ponta.pino)!; this.fixos.set(n, Math.max(this.fixos.get(n) ?? 0, f.v)); }
    for (const t of this.terras) this.fixos.set(t, 0);
  }

  private mapearElementos() {
    const por = (p: Peca, a: string, b: string, estados: number[]) => { const [x, y] = [this.no(p.item.id, a), this.no(p.item.id, b)]; if (x && y && x !== y) this.elementos.push({ a: x, b: y, estados }); };
    for (const p of this.pecas) {
      if (p.k.forma === 'resistor') por(p, '1', '2', [ohms(this.valor(p, 'valor')) ?? 1]);
      else if (p.k.forma === 'ldr') por(p, '1', '2', [200, 1e6]);
      else if (p.k.forma === 'potenciometro') { const r = ohms(this.valor(p, 'valor')) ?? 1e4; por(p, '1', '2', [1, r]); por(p, '2', '3', [r, 1]); }
      for (const x of p.k.conduz) if (x.modo === 'comutado') por(p, x.a, x.b, [ABERTO, FECHADO]);
    }
  }

  /** Parte da rede resistiva ligada a um nó. Nós de tensão fixa encerram o caminho. */
  private vizinhanca(inicio: string[], fixos: Map<string, number>, extras: Elemento[] = []) {
    const nos = new Set(inicio), els = new Set<Elemento>(), fila = [...inicio];
    while (fila.length) {
      const n = fila.pop()!;
      if (fixos.has(n) && !inicio.includes(n)) continue;
      for (const e of [...this.elementos, ...extras]) if (e.a === n || e.b === n) { els.add(e); const o = e.a === n ? e.b : e.a; if (!nos.has(o)) { nos.add(o); fila.push(o); } }
    }
    return { nos: [...nos], els: [...els] };
  }

  /** Maior tensão possível em um nó, variando botões, LDRs, potenciômetros e chaves. */
  private maiorTensao(no: string, impostas: Map<string, number>, pullups: { no: string; v: number }[]): number {
    const fixos = new Map(this.fixos);
    for (const [n, v] of impostas) if (!fixos.has(n)) fixos.set(n, v);
    if (fixos.has(no)) return fixos.get(no)!;
    const extras = pullups.map((p, i) => { fixos.set(`+${i}`, p.v); return { a: p.no, b: `+${i}`, estados: [10_000] }; });
    const { nos, els } = this.vizinhanca([no], fixos, extras);
    const variaveis = els.filter((e) => e.estados.length > 1).slice(0, 8);
    let maior = 0;
    for (let s = 0; s < 2 ** variaveis.length; s++) {
      const rs = els.map((e) => { const i = variaveis.indexOf(e); return { a: e.a, b: e.b, r: e.estados[i >= 0 ? (s >> i) & 1 : 0]! }; });
      maior = Math.max(maior, resolver(nos, new Map([...fixos].filter(([n]) => nos.includes(n))), rs).get(no)!);
    }
    return maior;
  }

  /** De onde vem a tensão de um nó, atravessando contatos, transistores, drivers e diodos em série. */
  private origem(no: string | null, vistos = new Set<string>()): { fontes: Fonte[]; v: number; queda: number; ponte: boolean } | null {
    if (!no || vistos.has(no) || this.terras.has(no)) return null;
    vistos.add(no);
    const diretas = this.fontes.filter((f) => this.no(f.ponta.item, f.ponta.pino) === no);
    if (diretas.length) return { fontes: diretas, v: Math.max(...diretas.map((f) => f.v)), queda: 0, ponte: false };
    for (const p of this.pecas) {
      const passagens = p.k.conduz.filter((x) => x.modo !== 'sempre').flatMap((x) => [{ de: x.a, para: x.b, x }, ...(x.modo === 'comutado' ? [{ de: x.b, para: x.a, x }] : [])]);
      if (p.k.forma === 'diodo') passagens.push({ de: 'A', para: 'K', x: { a: 'A', b: 'K', modo: 'comutado', quedaV: 0.7 } });
      for (const { de, para, x } of passagens) if (this.no(p.item.id, para) === no) {
        const o = this.origem(this.no(p.item.id, de), vistos);
        if (o) return { ...o, v: o.v - x.quedaV, queda: o.queda + x.quedaV, ponte: o.ponte || x.modo === 'ponte' };
      }
    }
    return null;
  }
  /** Nó de GND alcançado por um pino, direto ou por uma chave fechada. */
  private retorno(no: string | null, vistos = new Set<string>()): string | null {
    if (!no || vistos.has(no)) return null;
    if (this.terras.has(no)) return no;
    vistos.add(no);
    if (this.fixos.has(no)) return null;
    for (const p of this.pecas) for (const x of p.k.conduz) if (x.modo === 'comutado') for (const [a, b] of [[x.a, x.b], [x.b, x.a]] as const)
      if (this.no(p.item.id, a) === no) { const r = this.retorno(this.no(p.item.id, b), vistos); if (r) return r; }
    return null;
  }

  executar(): Achado[] {
    this.curtos();
    this.modulosECargas();
    this.tensoes();
    this.leds();
    this.transistores();
    this.limitesGpio();
    this.conflitos();
    this.interfaces();
    this.inicializacao();
    this.entradas();
    for (const p of gerarCodigo(this.c, this.cat, this.redes).problemas) if (p.circuito) {
      const { regra, itens, correcao } = p.circuito;
      if (itens.some((i) => !this.pecas.find((x) => x.item.id === i)?.k.pinos.some((q) => this.ligado(i, q.id)))) continue;
      const [consequencia, motivo] = {
        pinos: ['A função não vai operar, mesmo com o código correto.', 'Cada GPIO tem funções definidas pelo microcontrolador.'],
        'entradas-saidas': ['A peça pode não responder ou dar leituras instáveis.', 'Entradas precisam de um nível definido e saídas precisam de um pino capaz de acioná-las.'],
        interfaces: ['Parte das peças não vai se comunicar ou vai perder o controle de velocidade.', 'Barramentos e temporizadores são recursos compartilhados do microcontrolador.'],
        conflitos: ['Uma peça interfere na outra e as duas falham.', 'Um GPIO só pode ter uma função por vez.'],
        motores: ['O pino da placa pode queimar.', 'Um GPIO fornece poucos miliampères. Motores e bombas pedem centenas e geram picos de tensão ao desligar.'],
      }[regra] as [string, string];
      this.achar(regra, p.nivel, [...itens, PLACA], p.texto, consequencia, motivo, correcao, this.c.ligacoes.filter((l) => itens.includes(l.de.item) || itens.includes(l.para.item)).map((l) => l.id));
    }
    const ordem: Record<Nivel, number> = { erro: 0, alerta: 1, info: 2 }, regras = Object.keys(REGRAS);
    return this.achados.sort((a, b) => ordem[a.nivel] - ordem[b.nivel] || regras.indexOf(a.regra) - regras.indexOf(b.regra));
  }

  private curtos() {
    const positivos = (no: string) => this.fontes.filter((f) => this.no(f.ponta.item, f.ponta.pino) === no);
    const texto = ['A fonte ou a porta USB entra em curto: aquecimento, queima da placa ou, com bateria, incêndio.', 'Sem resistência no caminho, a corrente só é limitada pela própria fonte.'] as const;
    for (const no of this.redesDoNo.keys()) {
      const fs = positivos(no);
      if (fs.length && this.terras.has(no)) this.achar('curto', 'erro', fs.map((f) => f.ponta.item), `${fs.map((f) => f.nome).join(' e ')} está ligado ao GND.`, ...texto, 'Remova a ligação que une a alimentação ao GND.', this.fios(no));
      if (fs.length > 1) {
        const vs = fs.map((f) => f.v), [min, max] = [Math.min(...vs), Math.max(...vs)];
        const nomes = fs.map((f) => `${f.nome} (${volts(f.v)})`).join(' e ');
        if (max - min > 0.3) this.achar('alimentacao', 'erro', fs.map((f) => f.ponta.item), `Alimentações de tensões diferentes estão unidas: ${nomes}.`, 'A fonte de menor tensão recebe corrente reversa e pode queimar, junto com o que ela alimenta.', 'Duas fontes só podem dividir o mesmo ponto se tiverem a mesma tensão e proteção entre elas.', 'Separe os positivos. Una somente os GNDs.', this.fios(no));
        else if (fs.some((f) => f.externa)) this.achar('alimentacao', 'alerta', fs.map((f) => f.ponta.item), `Duas alimentações estão em paralelo: ${nomes}.`, 'Com o USB conectado ao mesmo tempo, uma fonte pode forçar corrente na outra.', 'Fontes nunca têm exatamente a mesma tensão, e nem toda placa tem diodo de proteção.', 'Alimente a placa por um caminho só: retire o cabo USB antes de ligar a fonte.', this.fios(no));
      }
    }
    for (const p of this.pecas) {
      for (const x of p.k.conduz) if (x.modo === 'comutado') {
        const [a, b] = [this.no(p.item.id, x.a), this.no(p.item.id, x.b)];
        if (!a || !b || a === b) continue;
        const fa = positivos(a), fb = positivos(b);
        if ((fa.length && this.terras.has(b)) || (fb.length && this.terras.has(a)))
          this.achar('curto', 'erro', [p.item.id, ...[...fa, ...fb].map((f) => f.ponta.item)], `Quando ${p.item.ref} fecha, ${[...fa, ...fb][0]!.nome} entra em curto com o GND.`, ...texto, 'Coloque a carga, ou um resistor, no caminho entre a alimentação e o GND.', this.fios(a, b));
      }
      if (p.k.forma === 'diodo') {
        const [a, k] = [this.no(p.item.id, 'A'), this.no(p.item.id, 'K')];
        if (a && k && positivos(a).length && this.terras.has(k)) this.achar('curto', 'erro', [p.item.id], `${p.item.ref} está invertido e conduz direto da alimentação para o GND.`, ...texto, 'Inverta o diodo: a faixa (K) fica do lado positivo.', this.fios(a, k));
      }
      if (p.k.forma === 'capacitor-eletrolitico') {
        const [m, n] = [this.no(p.item.id, '+'), this.no(p.item.id, '-')];
        if (m && n && this.terras.has(m) && positivos(n).length) this.achar('alimentacao', 'erro', [p.item.id], `${p.item.ref} está com a polaridade invertida.`, 'O capacitor aquece, pode vazar ou estourar.', 'Capacitores eletrolíticos só suportam tensão em um sentido.', 'Ligue o terminal + à alimentação e o − ao GND.', this.fios(m, n));
        const v = m ? this.fixos.get(m) ?? 0 : 0;
        if (p.k.tensao && v > p.k.tensao.max) this.achar('alimentacao', 'erro', [p.item.id], `${p.item.ref} recebe ${volts(v)} e suporta ${volts(p.k.tensao.max)}.`, 'O capacitor pode estourar.', 'A tensão passa da máxima do componente.', 'Use um capacitor de tensão maior.', this.fios(m));
      }
    }
  }

  private modulosECargas() {
    const demanda = new Map<Fonte, { ref: string; id: string; ma: number }[]>();
    const consumir = (f: Fonte, p: Peca, valor: number) => { const l = demanda.get(f); if (l) l.push({ ref: p.item.ref, id: p.item.id, ma: valor }); else demanda.set(f, [{ ref: p.item.ref, id: p.item.id, ma: valor }]); };
    const B = this.terraPlaca();
    const semRetorno = (p: Peca, f: Fonte, nos: (string | null)[]) => this.achar('gnd-comum', 'erro', [p.item.id, f.ponta.item], `${p.item.ref} recebe energia de ${f.nome}, mas não tem o mesmo GND dessa alimentação.`, 'A corrente não tem caminho de volta: a peça não funciona ou a corrente passa pelos pinos de sinal.', 'Toda tensão é medida entre dois pontos. Sem GND comum, as peças não têm a mesma referência.', f.externa ? `Ligue o GND de ${f.nome.split('.')[0]} ao GND da placa.` : `Ligue o GND de ${p.item.ref} ao GND da placa.`, this.fios(...nos));

    for (const p of this.pecas) {
      const { item, k } = p;
      if (!k.pinos.length) continue;
      const ligados = k.pinos.filter((q) => this.ligado(item.id, q.id));
      if (!ligados.length) { this.achar('alimentacao', 'info', [item.id], `${item.ref} ainda não tem ligações.`, 'A peça não participa do circuito.', 'Está na lista do projeto, mas nenhum pino foi ligado.', 'Ligue a peça ou retire-a do projeto.'); continue; }
      const vezes = k.corrente?.multiplicar ? Number.parseFloat(this.valor(p, k.corrente.multiplicar)) || 1 : 1;
      const consumo = (k.corrente?.maximaMa ?? k.corrente?.tipicaMa ?? 0) * vezes;
      const entradas = k.pinos.filter((q) => q.tipo === 'alimentacao' && q.fornece === undefined);
      const gnds = k.pinos.filter((q) => q.tipo === 'gnd');
      const falaComPlaca = k.pinos.some((q) => ['digital', 'analogico', 'i2c', 'spi', 'uart'].includes(q.tipo) && this.alcancaGpio(this.no(item.id, q.id)));

      if (k.pinos.some((q) => q.fornece !== undefined) && !entradas.length) {
        const g = gnds[0];
        if (g && !this.ligado(item.id, g.id)) this.achar('gnd-comum', 'erro', [item.id], `O negativo de ${item.ref} não está ligado.`, 'Nada alimentado por esta fonte vai funcionar corretamente.', 'A corrente precisa voltar à fonte para o circuito fechar.', `Ligue ${this.nome(item.id, g.id)} ao GND do circuito.`, this.fios(...ligados.map((q) => this.no(item.id, q.id))));
        continue;
      }

      if (entradas.length) {
        let origemPrincipal: Fonte | null = null;
        for (const q of entradas) {
          const no = this.no(item.id, q.id), nome = this.nome(item.id, q.id);
          if (!no) { this.achar('alimentacao', 'erro', [item.id], `${nome} não está ligado: ${item.ref} está sem alimentação.`, 'O módulo não funciona e pode ser alimentado de forma parasita pelos pinos de sinal.', 'O circuito interno precisa de tensão no pino de alimentação.', `Ligue ${nome} a uma alimentação${k.tensao ? ` entre ${volts(k.tensao.min)} e ${volts(k.tensao.max)}` : ''}.`, this.fios(...ligados.map((x) => this.no(item.id, x.id)))); continue; }
          if (this.terras.has(no)) { this.achar('alimentacao', 'erro', [item.id], `${nome} está ligado ao GND.`, 'O módulo fica sem alimentação. Se o GND dele estiver no positivo, queima.', 'O pino de alimentação precisa de tensão positiva em relação ao GND.', `Ligue ${nome} à alimentação positiva.`, this.fios(no)); continue; }
          const o = this.origem(no);
          if (!o) { this.achar('alimentacao', 'erro', [item.id], `Nenhuma alimentação chega a ${nome}.`, 'O módulo não funciona.', this.pontasDo(no).some((x) => x.item === PLACA && this.placa.pinos.find((y) => y.id === x.pino)?.tipo === 'alimentacao') ? 'Este pino da placa é uma entrada: ele só tem tensão garantida se houver uma fonte ligada nele.' : 'O pino está ligado, mas não a uma fonte.', 'Ligue o pino a uma saída de alimentação da placa ou a uma fonte.', this.fios(no)); continue; }
          origemPrincipal = o.fontes[0]!;
          this.faixa(p, o.v, `${nome} recebe ${volts(o.v)} de ${origemPrincipal.nome}`, no);
        }
        for (const q of gnds) {
          const no = this.no(item.id, q.id), nome = this.nome(item.id, q.id);
          if (!no) this.achar('alimentacao', 'erro', [item.id], `${nome} não está ligado.`, 'O módulo não funciona ou se alimenta pelos pinos de sinal, o que pode danificá-lo.', 'Sem GND, a corrente não tem caminho de volta.', `Ligue ${nome} ao GND.`, this.fios(...ligados.map((x) => this.no(item.id, x.id))));
          else if (this.fixos.has(no) && !this.terras.has(no)) this.achar('alimentacao', 'erro', [item.id], `${nome} está ligado a uma alimentação de ${volts(this.fixos.get(no)!)}.`, 'Polaridade invertida: o módulo queima ao ser energizado.', 'O GND do módulo precisa estar no potencial de 0 V.', `Ligue ${nome} ao GND.`, this.fios(no));
          else {
            const r = this.retorno(no);
            if (origemPrincipal && r !== origemPrincipal.gnd) semRetorno(p, origemPrincipal, [no]);
            else if (falaComPlaca && r !== B) this.achar('gnd-comum', 'erro', [item.id, PLACA], `${item.ref} troca sinais com a placa, mas os GNDs não estão unidos.`, 'Os sinais são lidos errado e um pino pode receber tensão fora do limite.', 'O nível de um sinal é medido em relação ao GND. Com GNDs separados, a referência é outra.', `Ligue ${nome} ao GND da placa.`, this.fios(no));
          }
        }
        if (origemPrincipal && consumo && !k.conduz.some((x) => x.modo === 'ponte')) this.consumoOuMotor(p, origemPrincipal, consumo, consumir);
        continue;
      }

      // Cargas de dois terminais: motor, bomba, buzzer.
      if (!(k.cargaMecanica || k.codigo?.acionamento || k.codigo?.indireto)) continue;
      const [q1, q2] = k.pinos as [Componente['pinos'][number], Componente['pinos'][number]];
      const [n1, n2] = [this.no(item.id, q1.id), this.no(item.id, q2.id)];
      if (!n1 || !n2) { this.achar('alimentacao', 'erro', [item.id], `Falta ligar um dos terminais de ${item.ref}.`, 'A peça não funciona.', 'O circuito está aberto.', `Ligue ${this.nome(item.id, n1 ? q2.id : q1.id)}.`, this.fios(n1, n2)); continue; }
      const direto = [n1, n2].flatMap((n) => (this.fixos.has(n) ? [] : this.gpios(n)));
      if (direto.length) { if (!k.codigo?.indireto) for (const g of direto) this.somarGpio(g.id, p, consumo); continue; }
      const [o1, o2] = [this.origem(n1), this.origem(n2)];
      const o = o1 ?? o2;
      if (!o) { this.achar('alimentacao', 'erro', [item.id], `Nenhuma alimentação chega a ${item.ref}.`, 'A peça não funciona.', 'Nenhum terminal está ligado a uma fonte, nem por meio de relé, transistor ou driver.', 'Ligue o positivo da carga a uma fonte adequada.', this.fios(n1, n2)); continue; }
      const f = o.fontes[0]!;
      this.faixa(p, o.v, `${item.ref} pode receber ${volts(o.v)} de ${f.nome}${o.queda ? `, já descontada a queda de ${volts(o.queda)} no caminho` : ''}`, n1);
      if (!o.ponte) {
        const r = this.retorno(o1 ? n2 : n1);
        if (!r) this.achar('alimentacao', 'erro', [item.id], `${item.ref} não tem caminho até o GND.`, 'A peça não funciona.', 'A corrente sai da fonte, mas não encontra o retorno.', 'Ligue o outro terminal ao GND, direto ou por um transistor.', this.fios(n1, n2));
        else if (r !== f.gnd) semRetorno(p, f, [n1, n2]);
        this.diodoDeProtecao(p, o1 ? n1 : n2, o1 ? n2 : n1);
      } else this.canalDoDriver(p, n1, n2, consumo);
      if (consumo) this.consumoOuMotor(p, f, consumo, consumir);
    }

    for (const [f, lista] of demanda) {
      const total = lista.reduce((s, x) => s + x.ma, 0), itens = lista.map((x) => x.id), nomes = lista.map((x) => `${x.ref} ${ma(x.ma)}`).join(', ');
      const no = this.no(f.ponta.item, f.ponta.pino);
      if (!f.limiteMa) { if (f.externa && total >= 200) this.achar('corrente', 'info', [f.ponta.item, ...itens], `${f.nome} precisa fornecer até ${ma(total)} (${nomes}).`, 'Se a fonte não suportar, a tensão cai e o circuito reinicia.', 'O catálogo não tem o limite de corrente desta fonte.', 'Confira a corrente máxima no datasheet da fonte ou da bateria.', this.fios(no)); continue; }
      if (total > f.limiteMa) this.achar('corrente', 'erro', [f.ponta.item, ...itens], `As peças em ${f.nome} podem consumir ${ma(total)}, e o limite é ${ma(f.limiteMa)} (${nomes}).`, 'O regulador aquece, a tensão cai e a placa reinicia. Pode haver queima.', 'A soma das correntes máximas passa do que a alimentação fornece.', 'Use uma fonte de maior corrente para as peças de maior consumo, com GND comum.', this.fios(no));
      else if (total > f.limiteMa * 0.8) this.achar('corrente', 'alerta', [f.ponta.item, ...itens], `As peças em ${f.nome} podem consumir ${ma(total)}, perto do limite de ${ma(f.limiteMa)} (${nomes}).`, 'Um pico de consumo pode reiniciar a placa.', 'A folga é menor que 20%.', 'Meça o consumo real ou mova uma das peças para uma fonte externa.', this.fios(no));
    }
    // Fonte ligada à entrada da placa, como VIN.
    for (const q of this.placa.pinos) {
      const m = /^(\d+(?:,\d+)?) a (\d+(?:,\d+)?) V/.exec(q.tensao ?? ''), no = this.no(PLACA, q.id);
      if (q.tipo !== 'alimentacao' || !m || !no) continue;
      const [min, max] = [m[1]!, m[2]!].map((x) => Number(x.replace(',', '.'))) as [number, number];
      const o = this.origem(no);
      if (o && (o.v < min || o.v > max)) this.achar('alimentacao', 'erro', [PLACA, o.fontes[0]!.ponta.item], `${q.rotulo} da placa recebe ${volts(o.v)}, mas aceita de ${volts(min)} a ${volts(max)}.`, o.v > max ? 'O regulador da placa superaquece e pode queimar.' : 'A placa liga de forma instável ou não liga.', 'O regulador interno só funciona dentro desta faixa.', o.v < min ? 'Use uma fonte dentro da faixa ou o pino de 5 V, sem o USB ao mesmo tempo.' : 'Use uma fonte de tensão menor.', this.fios(no));
      if (o && o.fontes[0]!.gnd !== B) this.achar('gnd-comum', 'erro', [PLACA, o.fontes[0]!.ponta.item], `${o.fontes[0]!.nome} alimenta a placa, mas o GND não está ligado a ela.`, 'A placa não liga.', 'A corrente não tem caminho de volta.', 'Una o GND da fonte ao GND da placa.', this.fios(no));
    }
  }

  private faixa(p: Peca, v: number, texto: string, no: string) {
    const t = p.k.tensao;
    if (!t || (v >= t.min - 0.05 && v <= t.max + 0.05)) return;
    const alto = v > t.max, pouco = alto && v <= t.max * 1.1 && p.k.cargaMecanica;
    const faixa = t.min === t.max ? `trabalha em ${volts(t.max)}` : `aceita de ${volts(t.min)} a ${volts(t.max)}`;
    this.achar('alimentacao', pouco ? 'alerta' : 'erro', [p.item.id], `${texto}, mas ${p.item.ref} ${faixa}.`, alto ? (pouco ? 'O motor aquece mais e dura menos.' : 'A peça pode queimar.') : 'A peça não funciona ou funciona de forma instável.', 'A tensão está fora da faixa informada no catálogo.', pouco ? 'Limite a velocidade por PWM ou use uma fonte de tensão menor.' : 'Escolha outra alimentação para esta peça ou use um regulador.', this.fios(no));
  }

  private consumoOuMotor(p: Peca, f: Fonte, consumo: number, consumir: (f: Fonte, p: Peca, ma: number) => void) {
    if (p.k.cargaMecanica && !f.externa) {
      const passa = f.limiteMa !== null && consumo > f.limiteMa;
      this.achar('motores', passa ? 'erro' : 'alerta', [p.item.id, PLACA], `${p.item.ref} é alimentado por ${f.nome} e pode consumir ${ma(consumo)}${f.limiteMa ? `. O limite do pino é ${ma(f.limiteMa)}` : ''}.`, 'A placa reinicia quando o motor parte ou trava. Pode haver dano ao regulador.', 'Motores puxam picos de corrente na partida e geram ruído na alimentação.', 'Use uma fonte externa para o motor e una o GND dela ao da placa.', this.fios(this.no(f.ponta.item, f.ponta.pino)));
      if (!passa) consumir(f, p, consumo);
    } else consumir(f, p, consumo);
  }

  private diodoDeProtecao(p: Peca, mais: string, menos: string) {
    if (!p.k.cargaMecanica) return;
    const chave = this.pecas.find((x) => x.k.categoria === 'semicondutor' && x.k.conduz.some((y) => [y.a, y.b].some((z) => { const n = this.no(x.item.id, z); return n === menos || n === mais; })) && !this.terras.has(menos));
    if (!chave || this.pecas.some((d) => d.k.forma === 'diodo' && this.no(d.item.id, 'K') === mais && this.no(d.item.id, 'A') === menos)) return;
    this.achar('motores', 'alerta', [p.item.id, chave.item.id], `${p.item.ref} é acionado por ${chave.item.ref} sem diodo de proteção.`, `${chave.item.ref} pode queimar ao desligar a carga.`, 'O enrolamento gera um pico de tensão quando a corrente é interrompida.', `Ligue um diodo 1N4007 em paralelo com ${p.item.ref}, com a faixa (K) no positivo.`, this.fios(mais, menos));
  }

  private canalDoDriver(p: Peca, n1: string, n2: string, consumo: number) {
    for (const d of this.pecas) if (d.k.conduz.some((x) => x.modo === 'ponte' && [n1, n2].includes(this.no(d.item.id, x.b) ?? '')) && d.k.corrente?.maximaMa) {
      // Motores em paralelo na mesma saída somam corrente.
      const total = this.pecas.filter((m) => m.k.cargaMecanica && m.k.pinos.some((q) => this.no(m.item.id, q.id) === n1)).reduce((s, m) => s + (m.k.corrente?.maximaMa ?? 0), 0) || consumo;
      if (total > d.k.corrente.maximaMa) this.achar('motores', 'erro', [p.item.id, d.item.id], `A saída de ${d.item.ref} que aciona ${p.item.ref} pode precisar de ${ma(total)}, e o limite é ${ma(d.k.corrente.maximaMa)}.`, `${d.item.ref} superaquece e pode queimar.`, 'A soma das correntes passa do limite do canal.', 'Divida os motores entre os canais ou use um driver maior.', this.fios(n1, n2));
    }
  }

  private somarGpio(gpio: string, p: Peca, valor: number) {
    const l = this.correnteGpio.get(gpio), x = { ref: p.item.ref, id: p.item.id, ma: valor };
    if (l) l.push(x); else this.correnteGpio.set(gpio, [x]);
  }

  private alcancaGpio(no: string | null): boolean {
    if (!no) return false;
    const { nos } = this.vizinhanca([no], this.fixos);
    return nos.some((n) => !this.fixos.has(n) && this.gpios(n).length > 0);
  }

  /** Tensão que chega aos GPIOs e às entradas dos módulos. */
  private tensoes() {
    const impostas = new Map<string, number>(), pullups: { no: string; v: number }[] = [], origem = new Map<string, string[]>();
    for (const p of this.pecas) for (const q of p.k.pinos) {
      const no = this.no(p.item.id, q.id);
      if (!no || q.nivel === undefined) continue;
      const vcc = p.k.pinos.find((x) => x.tipo === 'alimentacao' && x.fornece === undefined);
      const v = q.nivel === 'vcc' ? (vcc ? this.origem(this.no(p.item.id, vcc.id))?.v ?? 0 : 0) : q.nivel;
      if (!v) continue;
      origem.set(no, [...(origem.get(no) ?? []), p.item.id]);
      if (q.aberta) pullups.push({ no, v }); else impostas.set(no, Math.max(impostas.get(no) ?? 0, v));
    }
    const logica = this.placa.tensaoLogica, limite = this.placa.toleraEntrada5V ? 5.5 : logica + 0.3;
    for (const no of this.redesDoNo.keys()) for (const g of this.gpios(no)) {
      const fs = this.fontes.filter((f) => this.no(f.ponta.item, f.ponta.pino) === no);
      if ((fs.length || this.terras.has(no)) && !this.pontasDo(no).every((x) => x.item === PLACA && x.pino === g.id))
        this.achar('curto', 'erro', [PLACA], `O pino ${g.rotulo} está ligado direto ${fs.length ? `a ${fs[0]!.nome}` : 'ao GND'}.`, 'Se o pino for configurado como saída no nível oposto, entra em curto e queima.', 'Um GPIO é uma chave ligada à alimentação ou ao GND, sem limitação de corrente.', 'Use um resistor de 10 kΩ no caminho, ou retire a ligação.', this.fios(no));
      const v = this.maiorTensao(no, impostas, pullups);
      if (v > limite) {
        const { nos } = this.vizinhanca([no], new Map([...this.fixos, ...impostas]));
        const culpados = nos.flatMap((n) => origem.get(n) ?? []);
        const passivos = nos.flatMap((n) => this.pontasDo(n)).filter((x) => x.item !== PLACA && !this.terras.has(this.no(x.item, x.pino)!)).map((x) => x.item);
        const itens = culpados.length ? culpados : passivos.filter((i) => this.pontasDo(no).some((x) => x.item === i));
        const refs = [...new Set(itens)].map((i) => this.pecas.find((p) => p.item.id === i)?.item.ref).filter(Boolean).join(', ');
        this.achar('tensao-gpio', 'erro', [...itens, PLACA], `O pino ${g.rotulo} pode receber ${volts(v)}${refs ? ` vindos de ${refs}` : ''}, e suporta até ${volts(limite)}.`, 'O GPIO, ou o microcontrolador inteiro, pode queimar.', `A placa ${this.placa.nome} trabalha em ${volts(logica)}${this.placa.toleraEntrada5V ? '' : ' e não tolera 5 V nos pinos'}.`, 'Alimente a peça em 3,3 V, se ela aceitar, ou use um divisor de 10 kΩ e 20 kΩ. Em I2C, use um conversor de nível bidirecional.', this.fios(no));
      }
    }
    // Entradas dos módulos, com os GPIOs em nível alto.
    const altos = new Map(impostas);
    for (const no of this.redesDoNo.keys()) if (this.gpios(no).length && !this.fixos.has(no)) altos.set(no, Math.max(altos.get(no) ?? 0, logica));
    for (const p of this.pecas) for (const q of p.k.pinos) {
      const no = this.no(p.item.id, q.id);
      if (!no) continue;
      const v = q.maximoV || q.altoMinimo ? this.maiorTensao(no, altos, pullups) : 0, nome = this.nome(p.item.id, q.id);
      if (q.maximoV && v > q.maximoV + 0.05) this.achar('tensao-gpio', q.aberta ? 'alerta' : 'erro', [p.item.id, PLACA], `${nome} pode receber ${volts(v)}, e suporta até ${volts(q.maximoV)}.`, `${p.item.ref} pode queimar ou falhar com o tempo.`, `A placa envia sinais de ${volts(logica)}, acima do que a entrada aceita.`, q.aberta ? 'Use um conversor de nível bidirecional ou uma placa de 3,3 V.' : 'Use um divisor de 10 kΩ e 20 kΩ, um conversor de nível ou uma placa de 3,3 V.', this.fios(no));
      const vcc = p.k.pinos.find((x) => x.tipo === 'alimentacao' && x.fornece === undefined);
      const alim = vcc ? this.origem(this.no(p.item.id, vcc.id))?.v ?? 0 : 0;
      if (q.altoMinimo && v && alim && v < alim * q.altoMinimo - 0.01) this.achar('tensao-gpio', 'alerta', [p.item.id, PLACA], `${nome} recebe sinais de ${volts(v)}, mas pode exigir ${volts(alim * q.altoMinimo)} para reconhecer nível alto.`, 'A peça pode ignorar o comando, falhar às vezes ou não desligar.', `Com alimentação de ${volts(alim)}, o limiar de nível alto fica acima da tensão lógica da placa.`, 'Teste o seu módulo antes. Se falhar, use um conversor de nível ou um transistor.', this.fios(no));
    }
  }

  private leds() {
    const diodos = this.pecas.flatMap((p) => p.k.diodos.filter((d) => !d.quando || this.valor(p, d.quando.parametro) === d.quando.valor).flatMap((d) => { const [a, k] = [this.no(p.item.id, d.a), this.no(p.item.id, d.k)]; return a && k && a !== k ? [{ p, d, a, k, vf: this.porOpcao(p, d.vf) }] : []; }));
    for (const x of diodos) {
      const outros = diodos.filter((y) => y !== x).map((y): Elemento => ({ a: y.a, b: y.k, estados: [FECHADO] }));
      // Primeiro só este LED; se o circuito ficar aberto, considera LEDs em série.
      for (const extras of [[], outros]) {
        const chaves = (els: Elemento[]) => els.map((e) => ({ a: e.a, b: e.b, r: Math.min(...e.estados) }));
        const [va, vk] = [this.vizinhanca([x.a], this.fixos, extras), this.vizinhanca([x.k], this.fixos, extras)];
        const gpios = (v: { nos: string[] }) => v.nos.filter((n) => !this.fixos.has(n) && this.gpios(n).length);
        const fixos = new Map(this.fixos), ga = gpios(va), gk = gpios(vk);
        for (const n of gk) fixos.set(n, 0);
        for (const n of ga) fixos.set(n, this.placa.tensaoLogica);
        const nos = [...new Set([...va.nos, ...vk.nos])], els = chaves([...new Set([...va.els, ...vk.els])]);
        const usados = new Map([...fixos].filter(([n]) => nos.includes(n)));
        const s0 = resolver(nos, usados, els), s1 = resolver(nos, usados, els, new Map([[x.a, 0.001], [x.k, -0.001]]));
        const voc = s0.get(x.a)! - s0.get(x.k)!, rth = (s1.get(x.a)! - s1.get(x.k)! - voc) / 0.001;
        const nome = x.p.k.diodos.length > 1 ? `${x.p.item.ref}, cor ${x.d.a === 'COM' ? x.d.k : x.d.a},` : x.p.item.ref;
        if (rth > 1e6) continue;
        const fios = this.fios(x.a, x.k);
        // Só o GND do lado do anodo e tensão do lado do catodo: ligado ao contrário.
        const aTerra = !ga.length && va.nos.every((n) => !this.fixos.get(n)), kPositivo = gk.length > 0 || vk.nos.some((n) => (this.fixos.get(n) ?? 0) > 0);
        if (aTerra && kPositivo && voc < x.vf) { this.achar('alimentacao', 'alerta', [x.p.item.id], `${nome} está ligado ao contrário e não vai acender.`, 'O LED fica apagado. Acima de 5 V reversos, pode queimar.', 'A corrente só passa do anodo (A) para o catodo (K).', 'Inverta os terminais do LED.', fios); break; }
        if (voc <= x.vf) break;
        if (rth < 20) { this.achar('led', 'erro', [x.p.item.id], `${nome} está sem resistor limitador.`, 'O LED queima e o pino da placa pode ser danificado.', 'A tensão do LED quase não muda com a corrente. Sem resistor, nada limita a corrente.', `Coloque um resistor em série, de ${num(Math.max(220, Math.ceil((voc - x.vf) / 0.01 / 10) * 10), 0)} Ω ou mais.`, fios); break; }
        const corrente = ((voc - x.vf) / rth) * 1000, max = x.p.k.corrente?.maximaMa ?? 20;
        if (corrente > max) this.achar('corrente', 'erro', [x.p.item.id], `${nome} pode receber ${ma(corrente)}, e o limite é ${ma(max)}.`, 'O LED esquenta, perde brilho e queima.', `Sobram ${volts(voc - x.vf)} sobre ${num(rth, 0)} Ω. Pela lei de Ohm, a corrente passa do limite.`, `Use um resistor de ${num(Math.ceil((voc - x.vf) / 0.01 / 10) * 10, 0)} Ω ou mais.`, fios);
        for (const n of new Set([...ga, ...gk])) for (const g of this.gpios(n)) this.somarGpio(g.id, x.p, corrente);
        break;
      }
    }
  }

  private transistores() {
    const B = this.terraPlaca();
    for (const p of this.pecas) {
      if (p.k.categoria !== 'semicondutor' || p.k.pinos.length !== 3) continue;
      const bipolar = p.k.pinos.some((q) => q.id === 'B');
      const [comando, saida, comum] = bipolar ? ['B', 'C', 'E'] : ['G', 'D', 'S'];
      const [nb, ns, ne] = [this.no(p.item.id, comando!), this.no(p.item.id, saida!), this.no(p.item.id, comum!)];
      if (!nb && !ns && !ne) continue;
      for (const [q, n] of [[comando, nb], [saida, ns], [comum, ne]] as const) if (!n) this.achar('alimentacao', 'erro', [p.item.id], `${this.nome(p.item.id, q!)} não está ligado.`, 'O transistor não aciona a carga, ou fica em estado indefinido.', 'Os três terminais são necessários para o transistor funcionar como chave.', 'Complete a ligação.', this.fios(nb, ns, ne));
      if (!nb || !this.alcancaGpio(nb)) continue;
      const terra = this.retorno(ne);
      if (ne && this.terras.has(ne) && terra !== B) this.achar('gnd-comum', 'erro', [p.item.id, PLACA], `${this.nome(p.item.id, comum!)} está em um GND separado do GND da placa.`, 'O transistor não liga, ou liga de forma imprevisível.', `A tensão de comando é medida entre ${comando} e ${comum}. Sem GND comum, ela não existe.`, 'Una o GND da fonte da carga ao GND da placa.', this.fios(ne));
      const { nos, els } = this.vizinhanca([nb], this.fixos);
      const ligados = nos.filter((n) => !this.fixos.has(n) && this.gpios(n).length);
      if (bipolar) {
        const fixos = new Map([...this.fixos, ...ligados.map((n) => [n, this.placa.tensaoLogica] as const)].filter(([n]) => nos.includes(n)));
        const rs = els.map((e) => ({ a: e.a, b: e.b, r: Math.min(...e.estados) }));
        const voc = resolver(nos, fixos, rs).get(nb)!, rth = fixos.has(nb) ? 0 : (resolver(nos, fixos, rs, new Map([[nb, 0.001]])).get(nb)! - voc) / 0.001;
        if (rth < 100) this.achar('corrente', 'erro', [p.item.id, PLACA], `A base de ${p.item.ref} está ligada ao pino da placa sem resistor.`, 'O pino da placa e o transistor podem queimar.', 'A junção entre base e emissor conduz como um diodo de 0,7 V. Sem resistor, nada limita a corrente.', 'Coloque um resistor de 1 kΩ entre o pino da placa e a base.', this.fios(nb));
        else for (const n of ligados) for (const g of this.gpios(n)) this.somarGpio(g.id, p, (Math.max(0, voc - 0.7) / rth) * 1000);
      } else if (!els.some((e) => e.estados.length === 1 && [e.a, e.b].some((n) => this.terras.has(n))))
        this.achar('inicializacao', 'alerta', [p.item.id], `O comando (G) de ${p.item.ref} não tem resistor para o GND.`, 'A carga pode ligar sozinha enquanto a placa inicia.', 'Durante a inicialização, os GPIOs ficam soltos e a porta do MOSFET guarda carga.', 'Ligue um resistor de 10 kΩ entre G e GND.', this.fios(nb));
      const cargas = this.pecas.filter((x) => x !== p && ns && (x.k.cargaMecanica || x.k.codigo?.acionamento) && x.k.pinos.some((q) => this.no(x.item.id, q.id) === ns));
      const total = cargas.reduce((s, x) => s + (x.k.corrente?.maximaMa ?? 0), 0), max = p.k.corrente?.maximaMa;
      if (max && total > max / 3) this.achar('corrente', total > max ? 'erro' : 'alerta', [p.item.id, ...cargas.map((x) => x.item.id)], `${p.item.ref} pode conduzir ${ma(total)}, e o limite absoluto é ${ma(max)}.`, 'O transistor aquece e pode queimar.', 'Perto do limite absoluto, a dissipação de calor é alta mesmo com o transistor saturado.', 'Use um MOSFET, como o IRLZ44N.', this.fios(ns));
    }
  }

  private limitesGpio() {
    const { maximaMa, recomendadaMa, totalMa } = this.placa.correnteGpio;
    let soma = 0;
    for (const [id, lista] of this.correnteGpio) {
      const total = lista.reduce((s, x) => s + x.ma, 0), g = this.placa.pinos.find((p) => p.id === id)!, refs = [...new Set(lista.map((x) => x.ref))].join(', ');
      soma += total;
      if (total > recomendadaMa + 0.5) this.achar('corrente', total > maximaMa ? 'erro' : 'alerta', [...lista.map((x) => x.id), PLACA], `O pino ${g.rotulo} pode precisar de ${ma(total)} para ${refs}. O recomendado é até ${ma(recomendadaMa)}${maximaMa > recomendadaMa ? ` e o máximo, ${ma(maximaMa)}` : ''}.`, 'O pino aquece, a tensão cai e o GPIO pode queimar.', 'Cada GPIO tem uma corrente máxima definida pelo fabricante.', 'Aumente o resistor em série ou acione a carga por um transistor.', this.fios(this.no(PLACA, id)));
    }
    if (totalMa && soma > totalMa) this.achar('corrente', 'erro', [PLACA, ...[...this.correnteGpio.values()].flat().map((x) => x.id)], `Os GPIOs podem fornecer ${ma(soma)} ao todo, e o limite da soma é ${ma(totalMa)}.`, 'O microcontrolador aquece e pode queimar, mesmo com cada pino dentro do próprio limite.', 'Além do limite por pino, há um limite para a soma de todos eles.', 'Acione parte das cargas por transistores.');
  }

  private conflitos() {
    for (const no of this.redesDoNo.keys()) {
      const saidas = this.pecas.flatMap((p) => p.k.pinos.filter((q) => q.nivel !== undefined && !q.aberta && q.tipo !== 'spi' && this.no(p.item.id, q.id) === no).map((q) => ({ p, q })));
      if (saidas.length > 1) this.achar('conflitos', 'erro', saidas.map((x) => x.p.item.id), `Duas saídas estão ligadas entre si: ${saidas.map((x) => this.nome(x.p.item.id, x.q.id)).join(' e ')}.`, 'Quando uma está em nível alto e a outra em baixo, há curto entre elas. A leitura também fica errada.', 'Uma saída digital força o nível da linha. Só uma pode comandar cada fio.', 'Ligue cada saída a um pino diferente da placa.', this.fios(no));
      const gs = this.fixos.has(no) ? [] : this.gpios(no);
      if (gs.length > 1) this.achar('conflitos', 'erro', [PLACA], `Os pinos ${gs.map((g) => g.rotulo).join(' e ')} da placa estão ligados entre si.`, 'Se os dois forem saídas com níveis diferentes, os pinos entram em curto.', 'Cada GPIO configurado como saída força o próprio nível.', 'Deixe só um pino da placa em cada sinal.', this.fios(no));
    }
  }

  private interfaces() {
    const porEndereco = new Map<string, Peca[]>();
    for (const p of this.pecas) {
      const e = p.k.enderecoI2c, sda = this.no(p.item.id, p.k.pinos.find((q) => q.id === 'SDA' && q.tipo === 'i2c')?.id ?? '');
      if (!e || !sda) continue;
      let endereco: string;
      if (typeof e === 'string') endereco = e;
      else if ('parametro' in e) endereco = this.valor(p, e.parametro);
      else { const n = this.no(p.item.id, e.pino); endereco = n && !this.terras.has(n) && this.origem(n) ? e.alto : e.baixo; }
      const k = `${sda}|${endereco}`, l = porEndereco.get(k);
      if (l) l.push(p); else porEndereco.set(k, [p]);
    }
    for (const [k, lista] of porEndereco) if (lista.length > 1) this.achar('interfaces', 'erro', lista.map((p) => p.item.id), `${lista.map((p) => p.item.ref).join(' e ')} usam o mesmo endereço I2C, ${k.split('|')[1]}.`, 'As peças respondem ao mesmo tempo e a comunicação falha.', 'No I2C, cada dispositivo do barramento precisa de um endereço próprio.', 'Mude o endereço de uma das peças, se ela permitir, ou use outro barramento.', this.fios(k.split('|')[0]!));

    // Cada dispositivo SPI precisa de uma linha de seleção própria.
    const selecao = new Map<string, Peca[]>();
    for (const p of this.pecas) { const cs = p.k.pinos.some((q) => q.id === 'SCK') ? this.no(p.item.id, p.k.pinos.find((q) => /^(CSN?|SS|SDA)$/.test(q.id) && q.tipo === 'spi')?.id ?? '') : null; if (cs && !this.fixos.has(cs)) selecao.set(cs, [...(selecao.get(cs) ?? []), p]); }
    for (const [no, lista] of selecao) if (lista.length > 1) this.achar('interfaces', 'erro', lista.map((p) => p.item.id), `${lista.map((p) => p.item.ref).join(' e ')} dividem o mesmo pino de seleção SPI.`, 'As peças respondem juntas e os dados se misturam.', 'No SPI, o pino de seleção indica qual dispositivo deve responder.', 'Use um GPIO de seleção para cada peça.', this.fios(no));

    // Transmissor com transmissor.
    for (const no of this.redesDoNo.keys()) {
      const ps = this.pecas.flatMap((p) => p.k.pinos.filter((q) => q.tipo === 'uart' && /^TX/.test(q.id) && this.no(p.item.id, q.id) === no).map(() => p));
      const tx = this.gpios(no).find((g) => g.funcoes.some((f) => f.tipo === 'uart' && /TX/.test(f.nome)) && !g.funcoes.some((f) => /RX/.test(f.nome)));
      if (ps.length && tx && !this.placa.remapeavel.includes('uart')) this.achar('interfaces', 'alerta', [ps[0]!.item.id, PLACA], `O TX de ${ps[0]!.item.ref} está no pino ${tx.rotulo}, que também é um TX da placa.`, 'Se a serial da placa for usada, os dois transmissores se chocam e nada é recebido.', 'Na comunicação serial, o TX de um lado vai ao RX do outro.', 'Cruze os fios: TX com RX e RX com TX.', this.fios(no));
    }
  }

  private inicializacao() {
    for (const no of this.redesDoNo.keys()) for (const g of this.gpios(no)) {
      const itens = [...new Set(this.pontasDo(no).filter((p) => p.item !== PLACA).map((p) => p.item))];
      if (!itens.length) continue;
      const refs = itens.map((i) => this.pecas.find((p) => p.item.id === i)?.item.ref).filter(Boolean).join(', ');
      for (const a of g.avisos) {
        if (a.nivel === 'info' && !/inicializa/i.test(a.texto)) continue;
        this.achar('inicializacao', a.nivel, [...itens, PLACA], `${refs} usa o pino ${g.rotulo} da placa. ${a.texto}`, a.nivel === 'alerta' ? 'A placa pode não iniciar, não gravar ou perder uma função.' : 'A peça pode receber pulsos enquanto a placa inicia.', 'Este pino tem um papel especial na placa, além de GPIO.', 'Se houver outro pino livre, prefira-o. Se não, confirme no datasheet que a peça não muda o nível do pino ao ligar.', this.fios(no));
      }
    }
  }

  private entradas() {
    if (!this.placa.fqbn.startsWith('arduino:')) return;
    for (const p of this.pecas) if (p.k.forma === 'botao') for (const [a, b] of [['1', '2'], ['2', '1']] as const) {
      const [na, nb] = [this.no(p.item.id, a), this.no(p.item.id, b)];
      if (!na || !nb || this.fixos.has(na) || !this.gpios(na).length || !this.fixos.get(nb)) continue;
      if (!this.elementos.some((e) => e.estados.length === 1 && (e.a === na || e.b === na)))
        this.achar('entradas-saidas', 'alerta', [p.item.id, PLACA], `${p.item.ref} leva o pino ${this.gpios(na)[0]!.rotulo} à alimentação, mas nada define o nível com o botão solto.`, 'A leitura muda sozinha, como se o botão fosse apertado.', 'Uma entrada solta capta ruído. Esta placa só tem pull-up interno, e não pull-down.', 'Ligue o botão entre o pino e o GND ou acrescente um resistor de 10 kΩ entre o pino e o GND.', this.fios(na, nb));
    }
  }
}
