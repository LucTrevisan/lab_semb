import type { Arquitetura } from '@openlab/core';
import type { Comando, Expr, Funcao, Programa, Tipo, Variavel } from './analisador.ts';
import { CLASSES, CONSTANTES, CONSTANTES_REAIS, FUNCOES, METODOS_STRING, MUTAVEIS_STRING } from './biblioteca.ts';
import { falhar, type Lugar } from './lexico.ts';

interface Assinatura { nome: string; espera: boolean; ret: string; params: string[]; minimo: number; repete: boolean }
export function lerAssinatura(s: string): Assinatura {
  const m = /^(\*?)(\w+):(.)\((.*)\)$/.exec(s)!, [obr, opc = ''] = m[4]!.split('?') as [string, string?];
  return { nome: m[2]!, espera: m[1] === '*', ret: m[3]!, params: [...obr, ...opc.replace('.', '')], minimo: obr.length, repete: opc.endsWith('.') };
}
const tabela = (l: string[]) => new Map(l.map((s) => { const a = lerAssinatura(s); return [a.nome, a] as const; }));
const T_FUNCOES = tabela(FUNCOES), T_STRING = tabela(METODOS_STRING), T_MUTAVEIS = tabela(MUTAVEIS_STRING);
const T_CLASSES = new Map(Object.entries(CLASSES).map(([k, c]) => [k, tabela(c.metodos)]));

/** Valor gerado: código, tipo e, se puder receber atribuição, como gravar. "antes" prepara variáveis auxiliares e vem junto por vírgula. */
interface Valor { js: string; t: Tipo; gravar?: (v: string) => string; antes?: string; /** Nome simples, que pode ser repetido sem efeito colateral. */ simples?: boolean }
interface Nome { t: Tipo; js: string; caixa: boolean }

const BOOL: Tipo = { k: 'bool' }, STRING: Tipo = { k: 'String' }, VOID: Tipo = { k: 'void' }, CHAR: Tipo = { k: 'int', bits: 8, s: true, car: true }, TEXTO: Tipo = { k: 'ptr', de: CHAR };
const U8: Tipo = { k: 'int', bits: 8, s: false };
const UID: Tipo = { k: 'struct', nome: 'Uid', campos: [{ nome: 'size', t: U8, init: null }, { nome: 'uidByte', t: { k: 'vetor', de: U8, n: 10 }, init: null }, { nome: 'sak', t: U8, init: null }] };

export function nomeTipo(t: Tipo): string {
  switch (t.k) {
    case 'int': return t.car ? 'char' : `${t.s ? '' : 'unsigned '}int de ${t.bits} bits`;
    case 'ptr': return ehTexto(t) ? 'texto (char*)' : `ponteiro para ${nomeTipo(t.de)}`;
    case 'vetor': return `vetor de ${nomeTipo(t.de)}`;
    case 'struct': case 'classe': return t.nome;
    case 'funcao': return 'função'; case 'float': return t.d ? 'double' : 'float';
    default: return t.k;
  }
}
/** char* e char[]. */
const ehTexto = (t: Tipo) => (t.k === 'ptr' || t.k === 'vetor') && t.de.k === 'int' && t.de.bits === 8;
const numerico = (t: Tipo) => t.k === 'int' || t.k === 'bool' || t.k === 'float';

export class Tradutor {
  private p: Programa; private bitsInt: 16 | 32;
  private escopos: Map<string, Nome>[] = [new Map()];
  private funcoes = new Map<string, Funcao>();
  private ret: Tipo = VOID; private aux = 0; private auxDaFuncao: string[] = []; private estaticas: string[] = [];
  private nos = 0; private unico = 0;
  readonly arquivos: string[] = [];

  constructor(p: Programa, arq: Arquitetura, objetos: Record<string, string>, constantes: Record<string, number>) {
    this.p = p; this.bitsInt = arq === 'avr' ? 16 : 32;
    const g = this.escopos[0]!;
    for (const [k, v] of Object.entries({ ...CONSTANTES, ...constantes })) g.set(k, { t: Number.isInteger(v) ? this.tipoDoNumero(v) : { k: 'float', d: arq !== 'avr' }, js: `(${v})`, caixa: false });
    for (const [k, v] of Object.entries(CONSTANTES_REAIS)) g.set(k, { t: { k: 'float', d: arq !== 'avr' }, js: Number.isNaN(v) ? 'NaN' : String(v), caixa: false });
    for (const [k, classe] of Object.entries(objetos)) g.set(k, { t: { k: 'classe', nome: classe }, js: `O.${k}`, caixa: false });
    for (const [k, c] of p.constantes) if (!k.includes('::')) g.set(k, { t: this.int(), js: this.jsConstante(c, k), caixa: false });
  }
  private jsConstante(c: { v: Expr | null; soma: number }, nome: string): string {
    const v = c.v ? this.constante(c.v) : 0;
    return `(${(v ?? falhar(`O valor de ${nome} precisa ser um número fixo`, c.v!.l)) + c.soma})`;
  }
  private constante(e: Expr): number | null {
    if (e.e === 'num' || e.e === 'chr') return e.v;
    if (e.e === 'id') { const c = this.p.constantes.get(e.n); return c ? (c.v ? this.constante(c.v) ?? 0 : 0) + c.soma : null; }
    if (e.e === 'un' && e.op === '-') { const a = this.constante(e.a); return a === null ? null : -a; }
    if (e.e === 'bin') { const a = this.constante(e.a), b = this.constante(e.b); if (a === null || b === null) return null; return e.op === '+' ? a + b : e.op === '-' ? a - b : e.op === '*' ? a * b : e.op === '<<' ? a << b : e.op === '|' ? a | b : null; }
    return null;
  }
  private int(s = true): Tipo { return { k: 'int', bits: this.bitsInt, s }; }
  private tipoDoNumero(v: number): Tipo { return Math.abs(v) < 2 ** (this.bitsInt - 1) ? this.int() : { k: 'int', bits: 32, s: v < 2 ** 31 }; }

  traduzir(): { js: string } {
    const g = this.escopos[0]!;
    for (const f of this.p.funcoes) {
      if (!f.corpo) falhar(`A função ${f.nome} foi anunciada, mas não foi escrita`, f.l);
      this.funcoes.set(f.nome, f);
    }
    for (const n of ['setup', 'loop']) if (!this.funcoes.has(n)) falhar(`Falta a função void ${n}()`, this.p.funcoes[0]?.l ?? { arquivo: 'principal.ino', linha: 1 });
    // Os vetores sem tamanho e o tipo "auto" só ficam definidos ao criar a variável, por isso as globais vêm antes das funções.
    const criacao: string[] = [], nomes: string[] = [];
    for (const v of this.p.globais) { const js = `g_${v.nome}`; if (g.get(v.nome)?.js.startsWith('g_')) falhar(`A variável ${v.nome} aparece duas vezes`, v.l); nomes.push(js); criacao.push(`${this.marca(v.l)}${js}=${this.criar(v)};`); g.set(v.nome, { t: v.t, js, caixa: false }); }
    const auxGlobais = this.auxDaFuncao; this.auxDaFuncao = [];
    const corpos = this.p.funcoes.map((f) => this.funcao(f)), custo = this.nos;
    return {
      js: `return function*(){${nomes.length ? `let ${nomes.join(',')};` : ''}${[...auxGlobais, ...this.estaticas].map((x) => `let ${x};`).join('')}\n${corpos.join('\n')}\n${criacao.join('\n')}\nyield* R.ligando();yield* f_setup();for(;;){yield* f_loop();if(R.passo(${Math.max(this.bitsInt === 16 ? 40 : 100, Math.round(custo / Math.max(1, corpos.length)))}))yield;}}`,
    };
  }
  private marca(l: Lugar): string {
    let a = this.arquivos.indexOf(l.arquivo);
    if (a < 0) a = this.arquivos.push(l.arquivo) - 1;
    return `R.l=${a * 1e6 + l.linha};`;
  }
  private temp(): string { const n = `t${this.aux++}`; this.auxDaFuncao.push(n); return n; }
  private procurar(n: string): Nome | undefined { for (let i = this.escopos.length - 1; i >= 0; i--) { const x = this.escopos[i]!.get(n); if (x) return x; } return undefined; }
  private declarar(nome: string, x: Nome, l: Lugar) { const e = this.escopos.at(-1)!; if (e.has(nome)) falhar(`A variável ${nome} aparece duas vezes`, l); e.set(nome, x); }

  private funcao(f: Funcao): string {
    const antes = this.nos;
    this.ret = f.ret; this.auxDaFuncao = [];
    this.escopos.push(new Map());
    const ps = f.params.map((p, i) => { const js = `p${i}_${p.nome}`; this.declarar(p.nome, { t: p.t, js, caixa: p.ref && numericoOuTexto(p.t) }, f.l); return js; });
    const corpo = f.corpo!.e === 'bloco' ? f.corpo!.itens.map((c) => this.comando(c)).join('\n') : '';
    this.escopos.pop();
    const aux = this.auxDaFuncao.length ? `let ${this.auxDaFuncao.join(',')};` : '';
    return `function* f_${f.nome}(${ps.join(',')}){R.entrar(${this.nos - antes + 2});try{${aux}\n${corpo}\n${f.ret.k === 'void' ? '' : `return ${this.zero(f.ret, f.l)};`}}finally{R.sair();}}`;
  }

  // ---------- Comandos ----------
  private bloco(c: Comando): string { this.escopos.push(new Map()); const r = c.e === 'bloco' ? c.itens.map((x) => this.comando(x)).join('\n') : this.comando(c); this.escopos.pop(); return `{${r}}`; }
  private comando(c: Comando): string {
    const m = c.e === 'bloco' ? '' : this.marca(c.l);
    switch (c.e) {
      case 'bloco': return this.bloco(c);
      case 'expr': { const v = this.expr(c.a, true); return `${m}${this.junto(v)};`; }
      case 'decl': return c.vars.map((v) => this.declaracao(v)).join('');
      case 'se': return `${m}if(${this.cond(c.c)})${this.bloco(c.a)}${c.b ? `else ${this.bloco(c.b)}` : ''}`;
      case 'enquanto': { const [cond, corpo, n] = this.contando(() => [this.cond(c.c), this.bloco(c.a)]); return `${m}while(${cond}){if(R.passo(${n}))yield;${corpo}}`; }
      case 'faca': { const [cond, corpo, n] = this.contando(() => [this.cond(c.c), this.bloco(c.a)]); return `${m}do{if(R.passo(${n}))yield;${corpo}}while(${cond});`; }
      case 'para': {
        this.escopos.push(new Map());
        const ini = c.ini ? this.comando(c.ini) : '';
        const [cond, corpo, n, inc] = this.contando(() => [c.c ? this.cond(c.c) : '', this.bloco(c.a)], () => (c.inc ? this.junto(this.expr(c.inc, true)) : ''));
        this.escopos.pop();
        return `{${ini}${m}for(;${cond};${inc}){if(R.passo(${n}))yield;${corpo}}}`;
      }
      case 'paracada': {
        const de = this.expr(c.de);
        if (de.t.k !== 'vetor') falhar('Este for percorre só vetores de tamanho fixo', c.de.l);
        const et = (de.t as Extract<Tipo, { k: 'vetor' }>).de, i = `i${this.unico++}`, a = `a${this.unico++}`, t = c.v.t.k === 'auto' ? et : c.v.t, nome = `v${this.unico++}_${c.v.nome}`;
        this.escopos.push(new Map([[c.v.nome, { t, js: c.v.ref ? `${a}[${i}]` : nome, caixa: false }]]));
        const [, corpo, n] = this.contando(() => ['', this.bloco(c.a)]);
        this.escopos.pop();
        return `${m}{const ${a}=${this.junto(de)};for(let ${i}=0;${i}<${a}.length;${i}++){if(R.passo(${n}))yield;${c.v.ref ? '' : `let ${nome}=${this.conv({ js: `${a}[${i}]`, t: et }, t, c.l)};`}${corpo}}}`;
      }
      case 'escolha': {
        const v = this.expr(c.c);
        if (v.t.k !== 'int' && v.t.k !== 'bool') falhar('O switch aceita só números inteiros e caracteres. Para textos, use if', c.c.l);
        this.escopos.push(new Map());
        const casos = c.casos.map((k) => `${k.v ? `case ${this.conv(this.expr(k.v), this.promover(v.t), k.l)}` : 'default'}:${k.itens.map((x) => this.comando(x)).join('\n')}`).join('\n');
        this.escopos.pop();
        return `${m}switch(${this.conv(v, this.promover(v.t), c.l)}){${casos}}`;
      }
      case 'volta':
        if (!c.a) { if (this.ret.k !== 'void') falhar('Esta função precisa devolver um valor', c.l); return `${m}return;`; }
        if (this.ret.k === 'void') falhar('Uma função void não devolve valor', c.l);
        return `${m}return ${this.valorInicial(this.ret, c.a)};`;
      case 'sai': return 'break;';
      case 'segue': return 'continue;';
    }
  }
  private contando(f: () => [string, string], g: () => string = () => ''): [string, string, number, string] { const a = this.nos, [x, y] = f(), z = g(); return [x, y, this.nos - a + 2, z]; }
  private declaracao(v: Variavel): string {
    const js = `v${this.unico++}_${v.nome}`;
    if (v.estatica) {
      const pronto = `${js}_ok`;
      const cria = this.criar(v);
      this.estaticas.push(js, pronto);
      this.declarar(v.nome, { t: v.t, js, caixa: false }, v.l);
      return `${this.marca(v.l)}if(!${pronto}){${pronto}=true;${js}=${cria};}`;
    }
    if (v.ref) {
      const de = this.expr(v.init ?? falhar(`A referência ${v.nome} precisa de um valor`, v.l));
      if (v.t.k === 'auto') v.t = de.t;
      const caixa = numericoOuTexto(v.t);
      this.declarar(v.nome, { t: v.t, js, caixa }, v.l);
      return `${this.marca(v.l)}let ${js}=${caixa ? this.caixa(de, v.l) : this.junto(de)};`;
    }
    const cria = this.criar(v);
    this.declarar(v.nome, { t: v.t, js, caixa: false }, v.l);
    return `${this.marca(v.l)}let ${js}=${cria};`;
  }
  private criar(v: Variavel): string {
    if (v.t.k === 'void') falhar('Uma variável não pode ser void', v.l);
    if (v.t.k === 'auto') { if (!v.init) falhar('Com auto, a variável precisa de um valor inicial', v.l); const x = this.expr(v.init!); v.t = x.t.k === 'vetor' ? { k: 'ptr', de: x.t.de } : x.t; return this.conv(x, v.t, v.l); }
    if (v.t.k === 'classe') return v.init ? this.conv(this.expr(v.init), v.t, v.l) : this.instancia(v.t.nome, v.args ?? [], v.l);
    return v.init ? this.valorInicial(v.t, v.init) : this.zero(v.t, v.l);
  }
  private instancia(nome: string, args: Expr[], l: Lugar): string {
    const a = this.argumentos(lerAssinatura(`${nome}:v(${CLASSES[nome]!.args})`), args, l, `${nome}()`);
    return `new L.${nome}.cria(${['R', ...a].join(',')})`;
  }
  private zero(t: Tipo, l: Lugar): string {
    switch (t.k) {
      case 'int': case 'float': return '0'; case 'bool': return 'false'; case 'String': return '""'; case 'ptr': case 'funcao': return 'null';
      case 'struct': return `({${t.campos.map((c) => `${c.nome}:${c.init ? this.valorInicial(c.t, c.init) : this.zero(c.t, l)}`).join(',')}})`;
      case 'classe': return this.instancia(t.nome, [], l);
      case 'vetor': {
        if (t.n < 0) falhar('Informe o tamanho do vetor ou os valores iniciais', l);
        const tipado = matriz(t.de);
        return tipado ? `new ${tipado}(${t.n})` : `Array.from({length:${t.n}},()=>${this.zero(t.de, l)})`;
      }
      default: return falhar(`Tipo sem valor inicial: ${nomeTipo(t)}`, l);
    }
  }
  private valorInicial(t: Tipo, e: Expr): string {
    if (t.k === 'vetor') {
      if (e.e === 'str') { if (t.n < 0) t.n = e.v.length + 1; if (e.v.length + 1 > t.n) falhar(`O texto tem ${e.v.length} caracteres e precisa de um vetor de pelo menos ${e.v.length + 1}`, e.l); return `R.deTexto(new ${matriz(t.de)}(${t.n}),${JSON.stringify(e.v)})`; }
      if (e.e !== 'lista') return falhar('Um vetor recebe os valores iniciais entre chaves', e.l);
      if (t.n < 0) t.n = e.itens.length;
      if (e.itens.length > t.n) falhar(`Há ${e.itens.length} valores para um vetor de ${t.n}`, e.l);
      const vals = e.itens.map((x) => this.valorInicial(t.de, x)), tipado = matriz(t.de);
      if (tipado) return `${tipado}.from([${vals.join(',')}${vals.length < t.n ? `,...new Array(${t.n - vals.length}).fill(0)` : ''}])`;
      return `[${[...vals, ...Array.from({ length: t.n - vals.length }, () => this.zero(t.de, e.l))].join(',')}]`;
    }
    if (e.e === 'lista') {
      if (t.k === 'struct') { if (e.itens.length > t.campos.length) falhar(`${t.nome} tem ${t.campos.length} campos`, e.l); return `({${t.campos.map((c, i) => `${c.nome}:${e.itens[i] ? this.valorInicial(c.t, e.itens[i]!) : c.init ? this.valorInicial(c.t, c.init) : this.zero(c.t, e.l)}`).join(',')}})`; }
      if (t.k === 'classe') return this.instancia(t.nome, e.itens, e.l);
      if (e.itens.length > 1) falhar('Lista de valores em uma variável simples', e.l);
      return e.itens[0] ? this.valorInicial(t, e.itens[0]) : this.zero(t, e.l);
    }
    return this.conv(this.expr(e), t, e.l);
  }

  // ---------- Conversões ----------
  private junto(v: Valor): string { return v.antes ? `(${v.antes},${v.js})` : v.js; }
  private cond(e: Expr): string { return this.conv(this.expr(e), BOOL, e.l); }
  private promover(t: Tipo): Tipo { return t.k === 'bool' ? this.int() : t.k === 'int' && (t.bits < this.bitsInt) ? this.int() : t.k === 'int' ? { k: 'int', bits: t.bits, s: t.s } : t; }
  private comum(a: Tipo, b: Tipo): Tipo {
    if (a.k === 'float' || b.k === 'float') return { k: 'float', d: (a.k === 'float' && a.d) || (b.k === 'float' && b.d) };
    const x = this.promover(a) as Extract<Tipo, { k: 'int' }>, y = this.promover(b) as Extract<Tipo, { k: 'int' }>;
    return x.bits === y.bits ? { k: 'int', bits: x.bits, s: x.s && y.s } : x.bits > y.bits ? x : y;
  }
  /** Ajusta o resultado ao tamanho do tipo, com o mesmo estouro do microcontrolador. */
  private ajustar(js: string, t: Tipo): string {
    if (t.k === 'float') return t.d ? js : `Math.fround(${js})`;
    if (t.k !== 'int') return js;
    if (t.bits === 64) return `Math.trunc(${js})`;
    if (t.bits === 32) return t.s ? `(${js}|0)` : `(${js}>>>0)`;
    const d = 32 - t.bits;
    return t.s ? `(${js}<<${d}>>${d})` : `(${js}&${2 ** t.bits - 1})`;
  }
  private conv(v: Valor, t: Tipo, l: Lugar): string {
    const js = this.junto(v), d = v.t;
    if (t.k === 'auto') return js;
    if (d.k === 'void') falhar('Esta chamada não devolve nenhum valor', l);
    const nao = (): never => falhar(`Não é possível usar ${nomeTipo(d)} onde se espera ${nomeTipo(t)}`, l);
    switch (t.k) {
      case 'bool': return d.k === 'bool' ? js : d.k === 'int' || d.k === 'float' ? `(${js}!==0)` : d.k === 'ptr' || d.k === 'funcao' ? `(${js}!==null)` : d.k === 'classe' ? `(${js},true)` : d.k === 'vetor' ? 'true' : nao();
      case 'int':
        if (d.k === 'bool') return `(${js}?1:0)`;
        if (d.k === 'float') return t.bits === 64 ? `(Math.trunc(${js})||0)` : this.ajustar(js, t);
        if (d.k !== 'int') return d.k === 'String' || ehTexto(d) ? falhar('Um texto não vira número sozinho. Use toInt() ou atoi()', l) : nao();
        return (t.s === d.s && t.bits >= d.bits) || (t.s && !d.s && t.bits > d.bits) ? js : this.ajustar(js, t);
      case 'float':
        if (d.k === 'bool') return `(${js}?1:0)`;
        if (d.k === 'int') return t.d || d.bits < 32 ? js : `Math.fround(${js})`;
        return d.k === 'float' ? (t.d || !d.d ? js : `Math.fround(${js})`) : nao();
      case 'String': return d.k === 'String' ? js : ehTexto(d) ? `R.txt(${js})` : numerico(d) ? this.texto(v) : nao();
      case 'ptr':
        if (d.k === 'String') return ehTexto(t) ? falhar('Aqui é preciso um texto do tipo char*. Use .c_str() no fim da String', l) : nao();
        if (js === 'null') return js;
        if (d.k !== 'ptr' && d.k !== 'vetor') return nao();
        return mesmoTipo(d.de, t.de) || t.de.k === 'void' || (d.de.k === 'int' && t.de.k === 'int' && d.de.bits === t.de.bits) ? js : nao();
      case 'struct': return d.k === 'struct' && d.nome === t.nome ? `R.copia(${js})` : nao();
      case 'classe': return d.k === 'classe' && d.nome === t.nome ? js : nao();
      case 'funcao': return d.k === 'funcao' ? js : nao();
      default: return nao();
    }
  }
  private texto(v: Valor, extra?: string, emString = false): string {
    const d = v.t, js = this.junto(v);
    if (d.k === 'String' && !extra) return js;
    const m = d.k === 'String' || ehTexto(d) ? 's' : d.k === 'int' ? (d.car ? 'c' : 'i') : d.k === 'float' ? (emString ? 'F' : 'f') : d.k === 'bool' ? 'i' : falhar(`Não é possível transformar ${nomeTipo(d)} em texto`, { arquivo: '', linha: 0 });
    return `R.texto(${js},"${m}"${extra ? `,${extra}` : ''})`;
  }
  /** Referência a um lugar da memória, para & e parâmetros por referência. */
  private caixa(v: Valor, l: Lugar): string {
    if (!v.gravar) falhar('Só é possível usar o endereço de uma variável', l);
    if (v.js.endsWith('.g()') && !v.antes) return v.js.slice(0, -4);
    if (!v.antes) return `{g:()=>${v.js},s:(x)=>{${v.gravar!('x')};}}`;
    // Guarda o vetor e a posição de agora, e não os da hora do uso.
    const [a, i] = v.js.slice(0, -1).split('[') as [string, string];
    return /^t\d+\[t\d+\]$/.test(v.js) ? `(${v.antes},R.casa(${a},${i}))` : falhar('A simulação comportamental não entende esse endereço', l);
  }

  // ---------- Expressões ----------
  private expr(e: Expr, solta = false): Valor {
    this.nos++;
    switch (e.e) {
      case 'num': return { js: e.v < 0 ? `(${e.v})` : String(e.v), t: e.t };
      case 'chr': return { js: `(${e.v})`, t: CHAR };
      case 'bool': return { js: String(e.v), t: BOOL };
      case 'nulo': return { js: 'null', t: { k: 'ptr', de: VOID } };
      case 'str': return { js: JSON.stringify(e.v), t: TEXTO };
      case 'id': return this.nome(e);
      case 'escopo': { const c = this.p.constantes.get(`${e.de}::${e.n}`); if (c) return { js: this.jsConstante(c, e.n), t: this.int() }; return e.de in CLASSES ? { js: '0', t: this.int() } : falhar(`${e.de}::${e.n} não existe neste programa`, e.l); }
      case 'conv': return { js: e.a.e === 'lista' ? this.valorInicial(e.t, e.a) : this.conv(this.expr(e.a), e.t, e.l), t: e.t };
      case 'novo': return e.t.k === 'String' ? this.novaString(e.args, e.l) : { js: this.instancia((e.t as { nome: string }).nome, e.args, e.l), t: e.t };
      case 'lista': return falhar('Lista de valores fora de uma variável', e.l);
      case 'tam': return { js: String(this.tamanho(e.t ?? this.expr(e.a!).t, e.l)), t: this.int(false) };
      case 'tern': {
        const c = this.cond(e.c), a = this.expr(e.a), b = this.expr(e.b);
        const t = numerico(a.t) && numerico(b.t) ? (mesmoTipo(a.t, b.t) ? a.t : this.comum(a.t, b.t)) : a.t.k === 'String' || b.t.k === 'String' ? STRING : a.t.k === 'vetor' ? { k: 'ptr' as const, de: a.t.de } : a.t;
        if (a.t.k === 'void' && b.t.k === 'void') return { js: `(${c}?${this.junto(a)}:${this.junto(b)})`, t: VOID };
        return { js: `(${c}?${this.conv(a, t, e.a.l)}:${this.conv(b, t, e.b.l)})`, t };
      }
      case 'bin': return this.binaria(e.op, () => this.expr(e.a), () => this.expr(e.b), e.l);
      case 'un': return this.unaria(e, solta);
      case 'pos': return this.incremento(e.a, e.op === '++' ? '+' : '-', !solta, e.l);
      case 'atr': return this.atribuir(e);
      case 'idx': return this.indexar(e);
      case 'mem': return this.membro(e);
      case 'cham': return this.chamada(e);
    }
  }
  private nome(e: Extract<Expr, { e: 'id' }>): Valor {
    const x = this.procurar(e.n);
    if (x) {
      if (x.caixa) return { js: `${x.js}.g()`, t: x.t, gravar: (v) => `R.esc(${x.js},${v})` };
      return { js: x.js, t: x.t, simples: true, ...(/^[(\dN]/.test(x.js) || x.js.startsWith('O.') ? {} : { gravar: (v: string) => (x.t.k === 'struct' ? `R.grava(${x.js},${v})` : `(${x.js}=${v})`) }) };
    }
    if (this.funcoes.has(e.n)) return { js: `f_${e.n}`, t: { k: 'funcao' } };
    return falhar(`"${e.n}" não foi declarado neste programa`, e.l);
  }
  private novaString(args: Expr[], l: Lugar): Valor {
    if (!args.length) return { js: '""', t: STRING };
    const v = this.expr(args[0]!);
    if (!numerico(v.t) && v.t.k !== 'String' && !ehTexto(v.t)) falhar(`String() não aceita ${nomeTipo(v.t)}`, l);
    return { js: this.texto(v, args[1] ? this.conv(this.expr(args[1]), this.int(), l) : undefined, true), t: STRING };
  }
  private tamanho(t: Tipo, l: Lugar): number {
    switch (t.k) {
      case 'int': return t.bits / 8; case 'bool': return 1; case 'float': return t.d ? 8 : 4; case 'ptr': return this.bitsInt / 8;
      case 'vetor': return t.n * this.tamanho(t.de, l); case 'struct': return t.campos.reduce((a, c) => a + this.tamanho(c.t, l), 0);
      default: return falhar(`A simulação não sabe o tamanho de ${nomeTipo(t)}`, l);
    }
  }
  private binaria(op: string, fa: () => Valor, fb: () => Valor, l: Lugar): Valor {
    if (op === '&&' || op === '||') return { js: `(${this.conv(fa(), BOOL, l)}${op}${this.conv(fb(), BOOL, l)})`, t: BOOL };
    const a = fa(), b = fb(), ja = this.junto(a), jb = this.junto(b);
    if (op === ',') return { js: `(${ja},${jb})`, t: b.t };
    const compara = ['==', '!=', '<', '>', '<=', '>='].includes(op), js = op === '==' ? '===' : op === '!=' ? '!==' : op;
    if (a.t.k === 'void' || b.t.k === 'void') falhar('Uma das partes não devolve nenhum valor', l);
    if (a.t.k === 'String' || b.t.k === 'String') {
      if (op === '+') return { js: `(${this.texto(a)}+${this.texto(b)})`, t: STRING };
      if (compara && (a.t.k === 'String' || ehTexto(a.t)) && (b.t.k === 'String' || ehTexto(b.t))) return { js: `(${this.conv(a, STRING, l)}${js}${this.conv(b, STRING, l)})`, t: BOOL };
      falhar(`A operação ${op} não serve para ${nomeTipo(a.t)} e ${nomeTipo(b.t)}`, l);
    }
    if (!numerico(a.t) || !numerico(b.t)) {
      if (compara && (ja === 'null' || jb === 'null')) return { js: `(${ja}${js}${jb})`, t: BOOL };
      if (ehTexto(a.t) || ehTexto(b.t)) falhar(op === '+' ? 'Entre aspas, + não junta textos. Comece com String("...")' : compara ? 'Para comparar textos char*, use strcmp() ou transforme em String' : `A operação ${op} não serve para textos`, l);
      falhar(`A simulação comportamental não entende ${op} entre ${nomeTipo(a.t)} e ${nomeTipo(b.t)}`, l);
    }
    if (op === '<<' || op === '>>') {
      if (a.t.k === 'float' || b.t.k === 'float') falhar(`A operação ${op} só serve para números inteiros`, l);
      const t = this.promover(a.t) as Extract<Tipo, { k: 'int' }>, x = this.conv(a, t, l), y = this.conv(b, this.int(), l);
      if (t.bits === 64) return { js: op === '<<' ? `(${x}*2**${y})` : `Math.floor(${x}/2**${y})`, t };
      return { js: op === '<<' ? this.ajustar(`(${x}<<${y})`, t) : `(${x}${t.s ? '>>' : '>>>'}${y})`, t };
    }
    const t = this.comum(a.t, b.t), x = this.conv(a, t, l), y = this.conv(b, t, l);
    if (compara) return { js: `(${x}${js}${y})`, t: BOOL };
    if (t.k === 'float') { if ('%&|^'.includes(op)) falhar(`A operação ${op} só serve para números inteiros`, l); return { js: this.ajustar(`(${x}${op}${y})`, t), t }; }
    const i = t as Extract<Tipo, { k: 'int' }>;
    if (op === '/') return { js: this.ajustar(`R.dividir(${x},${y})`, t), t };
    if (op === '%') return { js: `R.resto(${x},${y})`, t };
    if ('&|^'.includes(op) && i.bits === 64) falhar(`A simulação comportamental não faz ${op} com números de 64 bits`, l);
    return { js: this.ajustar(op === '*' && i.bits === 32 ? `Math.imul(${x},${y})` : `(${x}${op}${y})`, t), t };
  }
  private unaria(e: Extract<Expr, { e: 'un' }>, solta: boolean): Valor {
    if (e.op === '++' || e.op === '--') return this.incremento(e.a, e.op === '++' ? '+' : '-', false, e.l, solta);
    const v = this.expr(e.a);
    if (e.op === '!') return { js: `(!${this.conv(v, BOOL, e.l)})`, t: BOOL };
    if (e.op === '&') {
      if (v.t.k === 'classe' || v.t.k === 'struct') return { js: this.junto(v), t: { k: 'ptr', de: v.t } };
      if (v.t.k === 'funcao') return v;
      return { js: this.caixa(v, e.l), t: { k: 'ptr', de: v.t } };
    }
    if (e.op === '*') {
      if (v.t.k !== 'ptr' && v.t.k !== 'vetor') return falhar('O * serve só para ponteiros', e.l);
      const js = this.junto(v), t = v.t.de;
      return t.k === 'struct' || t.k === 'classe' ? { js, t, gravar: (x) => `R.grava(${js},${x})` } : { js: `R.le(${js})`, t, gravar: (x) => `R.esc(${js},${x})` };
    }
    if (!numerico(v.t) || (e.op === '~' && v.t.k === 'float')) falhar(`A operação ${e.op} não serve para ${nomeTipo(v.t)}`, e.l);
    const t = this.promover(v.t);
    return { js: e.op === '+' ? this.conv(v, t, e.l) : this.ajustar(`(${e.op}${this.conv(v, t, e.l)})`, t), t };
  }
  private incremento(alvo: Expr, op: '+' | '-', antigo: boolean, l: Lugar, _solta = false): Valor {
    const v = this.expr(alvo);
    if (!v.gravar || !numerico(v.t)) falhar(`${op}${op} precisa de uma variável numérica`, l);
    const novo = (x: string) => this.conv({ js: `(${this.conv({ js: x, t: v.t }, this.promover(v.t), l)}${op}1)`, t: this.promover({ k: 'int', bits: 32, s: true }) }, v.t.k === 'bool' ? BOOL : v.t, l);
    const ajuste = (x: string) => (v.t.k === 'bool' ? 'true' : v.t.k === 'float' ? this.ajustar(`(${x}${op}1)`, v.t) : v.t.k === 'int' ? this.ajustar(`(${x}${op}1)`, v.t) : novo(x));
    const antes = v.antes ? `${v.antes},` : '';
    if (!antigo) return { js: `(${antes}${v.gravar!(ajuste(v.js))})`, t: v.t };
    const t = this.temp();
    return { js: `(${antes}${t}=${v.js},${v.gravar!(ajuste(t))},${t})`, t: v.t };
  }
  private atribuir(e: Extract<Expr, { e: 'atr' }>): Valor {
    const alvo = this.expr(e.a);
    if (!alvo.gravar) falhar('O lado esquerdo do = não pode ser alterado', e.l);
    const antes = alvo.antes ? `${alvo.antes},` : '', atual: Valor = { js: alvo.js, t: alvo.t };
    if (alvo.t.k === 'vetor') falhar('Um vetor não recebe outro com =. Copie item por item ou use strcpy()', e.l);
    const v = e.op === '=' ? (e.b.e === 'lista' ? this.valorInicial(alvo.t, e.b) : this.conv(this.expr(e.b), alvo.t, e.l)) : this.conv(this.binaria(e.op.slice(0, -1), () => atual, () => this.expr(e.b), e.l), alvo.t, e.l);
    return { js: `(${antes}${alvo.gravar!(v)})`, t: alvo.t };
  }
  private indexar(e: Extract<Expr, { e: 'idx' }>): Valor {
    const v = this.expr(e.a), i = this.conv(this.expr(e.i), { k: 'int', bits: 32, s: true }, e.l);
    if (v.t.k === 'String') return { js: `S.charAt(${this.junto(v)},${i})`, t: CHAR, ...(v.gravar && !v.antes ? { gravar: (x: string) => v.gravar!(`S.setCharAt(${v.js},${i},${x})`) } : {}) };
    if (v.t.k !== 'vetor' && v.t.k !== 'ptr') return falhar(`${nomeTipo(v.t)} não tem posições para acessar com [ ]`, e.l);
    const a = this.temp(), p = this.temp(), t = v.t.de;
    // Textos literais são cadeias de JavaScript; os demais vetores guardam números.
    if (e.a.e === 'str' || (ehTexto(v.t) && v.t.k === 'ptr')) return { antes: `${a}=${this.junto(v)},${p}=${i}`, js: `R.letra(${a},${p})`, t, gravar: (x) => `(${a}[R.indice(${a},${p})]=${x})` };
    return { antes: `${a}=${this.junto(v)},${p}=R.indice(${a},${i})`, js: `${a}[${p}]`, t, gravar: (x) => (t.k === 'struct' ? `R.grava(${a}[${p}],${x})` : `(${a}[${p}]=${x})`) };
  }
  private membro(e: Extract<Expr, { e: 'mem' }>): Valor {
    const v = this.expr(e.a), t = v.t.k === 'ptr' ? v.t.de : v.t;
    const base = this.junto(v);
    if (t.k === 'classe') { if (CLASSES[t.nome]!.campos?.[e.n]) return { js: `${base}.${e.n}`, t: UID }; return falhar(`A simulação comportamental ainda não tem ${t.nome}.${e.n}`, e.l); }
    if (t.k !== 'struct') return falhar(`${nomeTipo(v.t)} não tem o campo ${e.n}`, e.l);
    const c = t.campos.find((x) => x.nome === e.n) ?? falhar(`${t.nome} não tem o campo ${e.n}`, e.l);
    if (v.simples) return { js: `${v.js}.${e.n}`, t: c.t, gravar: (x) => (c.t.k === 'struct' ? `R.grava(${v.js}.${e.n},${x})` : `(${v.js}.${e.n}=${x})`), simples: true };
    const a = this.temp();
    return { antes: `${a}=${base}`, js: `${a}.${e.n}`, t: c.t, gravar: (x) => (c.t.k === 'struct' ? `R.grava(${a}.${e.n},${x})` : `(${a}.${e.n}=${x})`) };
  }

  private argumentos(s: Assinatura, args: Expr[], l: Lugar, quem: string): string[] {
    const r: string[] = [];
    let i = 0;
    const letras = [...s.params];
    for (let k = 0; i < args.length; k++) {
      const p = letras[k] ?? (s.repete ? letras.at(-1)! : falhar(`${quem} recebe no máximo ${letras.length} ${letras.length === 1 ? 'valor' : 'valores'}`, l)), e = args[i++]!;
      if (p === 't') {
        const v = this.expr(e), extra = s.ret === 'u' && i < args.length ? this.conv(this.expr(args[i++]!), this.int(), l) : undefined;
        if (!numerico(v.t) && v.t.k !== 'String' && !ehTexto(v.t)) falhar(`${quem} não aceita ${nomeTipo(v.t)}`, l);
        r.push(this.texto(v, extra));
      } else {
        const v = this.expr(e);
        if (p === 'i') r.push(v.t.k === 'classe' || v.t.k === 'ptr' ? falhar(`${quem} esperava um número`, l) : this.conv(v, { k: 'int', bits: 64, s: true }, l));
        else if (p === 'f') r.push(this.conv(v, { k: 'float', d: true }, l));
        else if (p === 's') r.push(v.t.k === 'String' || ehTexto(v.t) ? this.conv(v, STRING, l) : falhar(`${quem} esperava um texto`, l));
        else { if (v.t.k === 'void') falhar(`${quem} recebeu uma chamada que não devolve valor`, l); r.push(v.t.k === 'bool' ? `(${this.junto(v)}?1:0)` : this.junto(v)); }
      }
    }
    if (i < s.minimo) falhar(`Faltam valores em ${quem}: são ${s.minimo} e foram informados ${args.length}`, l);
    return r;
  }
  private retorno(r: string): Tipo {
    const fixos: Record<string, Tipo> = { v: VOID, i: this.int(), l: { k: 'int', bits: 32, s: true }, u: { k: 'int', bits: 32, s: false }, '8': U8, c: CHAR, f: { k: 'float', d: false }, b: BOOL, s: STRING, p: TEXTO };
    return fixos[r]!;
  }
  private pronta(js: string, t: Tipo): Valor { return { js: t.k === 'float' ? `Math.fround(${js})` : js, t }; }
  private chamada(e: Extract<Expr, { e: 'cham' }>): Valor {
    const l = e.l;
    if (e.f.e === 'mem') return this.metodo(e.f, e.args, l);
    if (e.f.e !== 'id') return falhar(e.f.e === 'escopo' ? `A simulação comportamental ainda não tem ${e.f.de}::${e.f.n}()` : 'A simulação comportamental não entende essa chamada', l);
    const n = e.f.n, f = this.funcoes.get(n);
    if (f) {
      if (e.args.length > f.params.length || f.params.slice(e.args.length).some((p) => !p.padrao)) falhar(`A função ${n} espera ${f.params.length} ${f.params.length === 1 ? 'valor' : 'valores'} e recebeu ${e.args.length}`, l);
      const a = f.params.map((p, i) => {
        const x = e.args[i] ?? p.padrao!;
        if (p.ref) { const v = this.expr(x); if (!numericoOuTexto(p.t)) return this.junto(v); return v.gravar && mesmoTipo(v.t, p.t) ? this.caixa(v, l) : `R.fixa(${this.conv(v, p.t, l)})`; }
        return x.e === 'lista' ? this.valorInicial(p.t, x) : this.conv(this.expr(x), p.t, x.l);
      });
      return { js: `(yield* f_${n}(${a.join(',')}))`, t: f.ret };
    }
    if (n === 'bitSet' || n === 'bitClear' || n === 'bitWrite') {
      if (e.args.length !== (n === 'bitWrite' ? 3 : 2)) falhar(`Confira os valores de ${n}()`, l);
      const v = this.expr(e.args[0]!), m = `(1<<${this.conv(this.expr(e.args[1]!), this.int(), l)})`;
      if (!v.gravar || v.t.k !== 'int') falhar(`${n}() altera uma variável inteira`, l);
      const liga = n === 'bitSet' ? 'true' : n === 'bitClear' ? 'false' : this.conv(this.expr(e.args[2]!), BOOL, l);
      return { js: `(${v.antes ? `${v.antes},` : ''}${v.gravar!(this.ajustar(`(${liga}?${v.js}|${m}:${v.js}&~${m})`, v.t))})`, t: v.t };
    }
    const s = T_FUNCOES.get(n);
    if (!s) return falhar(this.procurar(n) ? `"${n}" é uma variável, não uma função` : `A função ${n}() não existe no programa nem na simulação comportamental`, l);
    if (s.ret === '=') {
      const vs = e.args.map((x) => this.expr(x));
      if (vs.length !== s.params.length) falhar(`${n}() espera ${s.params.length} ${s.params.length === 1 ? 'valor' : 'valores'}`, l);
      if (vs.some((v) => !numerico(v.t))) falhar(`${n}() só aceita números`, l);
      const t = vs.map((v) => v.t).reduce((x, y) => this.comum(x, y), vs[0]!.t.k === 'float' ? vs[0]!.t : this.promover(vs[0]!.t));
      return { js: this.ajustar(`B.${n}(R,${vs.map((v) => this.conv(v, t, l)).join(',')})`, t), t };
    }
    const a = this.argumentos(s, e.args, l, `${n}()`), t = this.retorno(s.ret), js = `B.${n}(${['R', ...a].join(',')})`;
    return this.pronta(s.espera ? `(yield* ${js})` : js, t);
  }
  private metodo(f: Extract<Expr, { e: 'mem' }>, args: Expr[], l: Lugar): Valor {
    const v = this.expr(f.a), t = v.t.k === 'ptr' ? v.t.de : v.t;
    if (t.k === 'String') {
      const muda = T_MUTAVEIS.get(f.n);
      if (muda) {
        if (!v.gravar) falhar(`${f.n}() altera uma variável String`, l);
        const a = this.argumentos(muda, args, l, `${f.n}()`);
        return { js: `(${v.antes ? `${v.antes},` : ''}${v.gravar!(`S.${f.n}(${[v.js, ...a].join(',')})`)})`, t: STRING };
      }
      const s = T_STRING.get(f.n) ?? falhar(`String não tem ${f.n}()`, l);
      return this.pronta(`S.${f.n}(${[this.junto(v), ...this.argumentos(s, args, l, `${f.n}()`)].join(',')})`, this.retorno(s.ret));
    }
    if (t.k !== 'classe') return falhar(`${nomeTipo(v.t)} não tem ${f.n}()`, l);
    const s = T_CLASSES.get(t.nome)!.get(f.n) ?? falhar(`A simulação comportamental ainda não tem ${t.nome}.${f.n}()`, l);
    const js = `${this.junto(v)}.${f.n}(${this.argumentos(s, args, l, `${f.n}()`).join(',')})`;
    return this.pronta(s.espera ? `(yield* ${js})` : js, this.retorno(s.ret));
  }
}
const numericoOuTexto = (t: Tipo) => numerico(t) || t.k === 'String' || t.k === 'ptr';
function mesmoTipo(a: Tipo, b: Tipo): boolean {
  if (a.k !== b.k) return false;
  if (a.k === 'int' && b.k === 'int') return a.bits === b.bits && a.s === b.s;
  if ((a.k === 'ptr' && b.k === 'ptr') || (a.k === 'vetor' && b.k === 'vetor')) return mesmoTipo(a.de, b.de);
  if ((a.k === 'struct' && b.k === 'struct') || (a.k === 'classe' && b.k === 'classe')) return a.nome === b.nome;
  return true;
}
/** Vetor tipado do JavaScript com o mesmo tamanho de número, ou null. */
function matriz(t: Tipo): string | null {
  if (t.k === 'float') return t.d ? 'Float64Array' : 'Float32Array';
  if (t.k !== 'int') return null;
  return t.bits === 64 ? 'Float64Array' : `${t.s ? 'Int' : 'Uint'}${t.bits}Array`;
}
