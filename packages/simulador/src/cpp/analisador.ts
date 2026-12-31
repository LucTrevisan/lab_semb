import { falhar, type Lugar, type Simbolo } from './lexico.ts';

export type Tipo =
  | { k: 'int'; bits: 8 | 16 | 32 | 64; s: boolean; car?: boolean }
  | { k: 'bool' } | { k: 'float'; d: boolean } | { k: 'void' } | { k: 'String' } | { k: 'auto' }
  | { k: 'ptr'; de: Tipo } | { k: 'vetor'; de: Tipo; n: number }
  | { k: 'struct'; nome: string; campos: { nome: string; t: Tipo; init: Expr | null }[] }
  | { k: 'classe'; nome: string } | { k: 'funcao' };

type N<K extends string, P> = { e: K; l: Lugar } & P;
export type Expr =
  | N<'num', { v: number; t: Tipo }> | N<'str', { v: string }> | N<'chr', { v: number }> | N<'bool', { v: boolean }> | N<'nulo', object>
  | N<'id', { n: string }> | N<'escopo', { de: string; n: string }>
  | N<'bin', { op: string; a: Expr; b: Expr }> | N<'un', { op: string; a: Expr }> | N<'pos', { op: string; a: Expr }>
  | N<'atr', { op: string; a: Expr; b: Expr }> | N<'tern', { c: Expr; a: Expr; b: Expr }>
  | N<'cham', { f: Expr; args: Expr[] }> | N<'idx', { a: Expr; i: Expr }> | N<'mem', { a: Expr; n: string }>
  | N<'conv', { t: Tipo; a: Expr }> | N<'novo', { t: Tipo; args: Expr[] }> | N<'lista', { itens: Expr[] }> | N<'tam', { t: Tipo | null; a: Expr | null }>;
export interface Variavel { nome: string; t: Tipo; init: Expr | null; args: Expr[] | null; estatica: boolean; ref: boolean; l: Lugar }
export type Comando =
  | N<'decl', { vars: Variavel[] }> | N<'expr', { a: Expr }> | N<'bloco', { itens: Comando[] }>
  | N<'se', { c: Expr; a: Comando; b: Comando | null }> | N<'enquanto', { c: Expr; a: Comando }> | N<'faca', { c: Expr; a: Comando }>
  | N<'para', { ini: Comando | null; c: Expr | null; inc: Expr | null; a: Comando }> | N<'paracada', { v: Variavel; de: Expr; a: Comando }>
  | N<'escolha', { c: Expr; casos: { v: Expr | null; itens: Comando[]; l: Lugar }[] }>
  | N<'volta', { a: Expr | null }> | N<'sai', object> | N<'segue', object>;
export interface Param { nome: string; t: Tipo; ref: boolean; padrao: Expr | null }
export interface Funcao { nome: string; ret: Tipo; params: Param[]; corpo: Comando | null; l: Lugar }
export interface Programa { funcoes: Funcao[]; globais: Variavel[]; constantes: Map<string, { v: Expr | null; soma: number; base: string | null }> }

const int = (bits: 8 | 16 | 32 | 64, s: boolean): Tipo => ({ k: 'int', bits, s });
const FIXOS: Record<string, Tipo> = {
  void: { k: 'void' }, bool: { k: 'bool' }, boolean: { k: 'bool' }, float: { k: 'float', d: false }, String: { k: 'String' }, auto: { k: 'auto' },
  byte: int(8, false), uint8_t: int(8, false), int8_t: int(8, true), uint16_t: int(16, false), int16_t: int(16, true), word: int(16, false),
  uint32_t: int(32, false), int32_t: int(32, true), uint64_t: int(64, false), int64_t: int(64, true), time_t: int(32, true), wchar_t: int(16, false),
  uint_fast8_t: int(8, false), uint_least8_t: int(8, false),
};
const SOLTAS = new Set(['const', 'static', 'volatile', 'constexpr', 'inline', 'extern', 'PROGMEM', 'IRAM_ATTR', 'ICACHE_RAM_ATTR', 'ARDUINO_ISR_ATTR', 'RTC_DATA_ATTR', 'register', 'mutable']);
const PALAVRAS_TIPO = new Set(['unsigned', 'signed', 'long', 'short', 'int', 'char', 'double', 'size_t']);
const PRECEDENCIA: Record<string, number> = { '||': 1, '&&': 2, '|': 3, '^': 4, '&': 5, '==': 6, '!=': 6, '<': 7, '>': 7, '<=': 7, '>=': 7, '<<': 8, '>>': 8, '+': 9, '-': 9, '*': 10, '/': 10, '%': 10 };
const ATRIBUICOES = new Set(['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=']);
const SEM_SUPORTE: Record<string, string> = {
  class: 'classes criadas no programa', template: 'templates', new: 'alocação com new', delete: 'delete', goto: 'goto', try: 'try/catch', throw: 'throw', namespace: 'namespaces', using: 'using', union: 'unions', operator: 'operadores próprios', asm: 'assembly',
};

export class Analisador {
  private s: Simbolo[]; private i = 0;
  private tipos = new Map<string, Tipo>();
  private classes: Set<string>;
  private bitsInt: 16 | 32; private avr: boolean;
  private p: Programa = { funcoes: [], globais: [], constantes: new Map() };

  constructor(simbolos: Simbolo[], classes: Set<string>, avr: boolean) { this.s = simbolos; this.classes = classes; this.avr = avr; this.bitsInt = avr ? 16 : 32; }

  private get x(): Simbolo { return this.s[this.i]!; }
  private ve(v: string, k = 0) { const y = this.s[this.i + k]; return y !== undefined && y.v === v && (y.t === 'op' || y.t === 'id'); }
  private toma(v: string) { if (this.ve(v)) { this.i++; return true; } return false; }
  private exige(v: string) {
    if (this.toma(v)) return;
    const antes = this.s[this.i - 1] ?? this.x;
    if (v === ';') falhar('Falta ponto e vírgula', antes);
    falhar(this.x.t === 'fim' ? `O programa terminou antes do esperado: falta "${v}"` : `Esperava "${v}" e encontrei "${this.x.v}"`, this.x);
  }
  private nome(): string { if (this.x.t !== 'id') falhar(`Esperava um nome e encontrei "${this.x.v}"`, this.x); return this.s[this.i++]!.v; }

  private ehTipo(k = 0): boolean {
    let j = this.i + k;
    while (SOLTAS.has(this.s[j]?.v ?? '') || this.s[j]?.v === 'struct' || this.s[j]?.v === 'enum') j++;
    const y = this.s[j];
    if (!y || y.t !== 'id') return j > this.i + k;
    if (this.s[j + 1]?.v === '::') return y.v === 'std';
    return PALAVRAS_TIPO.has(y.v) || y.v in FIXOS || this.tipos.has(y.v) || this.classes.has(y.v);
  }
  /** Lê os especificadores e o tipo básico, sem ponteiros nem colchetes. */
  private tipoBase(): { t: Tipo; estatica: boolean } {
    let estatica = false, t: Tipo | null = null;
    const soltas = () => { while (SOLTAS.has(this.x.v)) { if (this.x.v === 'static') estatica = true; this.i++; } };
    soltas();
    if (this.ve('struct') || this.ve('enum')) this.i++;
    const pal: string[] = [];
    while (PALAVRAS_TIPO.has(this.x.v) || (pal.length > 0 && SOLTAS.has(this.x.v))) { if (!SOLTAS.has(this.x.v)) pal.push(this.x.v); this.i++; }
    if (pal.length) {
      const tem = (v: string) => pal.includes(v), s = !tem('unsigned');
      if (tem('double')) t = { k: 'float', d: !this.avr };
      else if (tem('char')) t = { k: 'int', bits: 8, s, car: true };
      else if (tem('size_t')) t = int(this.bitsInt, false);
      else if (tem('short')) t = int(16, s);
      else if (tem('long')) t = int(pal.filter((v) => v === 'long').length > 1 ? 64 : 32, s);
      else t = int(this.bitsInt, s);
    } else {
      if (this.ve('std')) falhar('A simulação ainda não entende a biblioteca std', this.x);
      const n = this.nome();
      t = FIXOS[n] ?? this.tipos.get(n) ?? (this.classes.has(n) ? { k: 'classe', nome: n } : falhar(`O tipo "${n}" não existe neste programa`, this.s[this.i - 1]!));
    }
    soltas();
    return { t: t!, estatica };
  }
  private ponteiros(t: Tipo): Tipo { while (this.ve('*')) { this.i++; while (this.toma('const')); t = { k: 'ptr', de: t }; } return t; }
  private colchetes(t: Tipo): Tipo {
    if (!this.toma('[')) return t;
    let n = -1;
    if (!this.ve(']')) { const e = this.expressao(), v = this.constante(e); if (v === null || v < 0) falhar('O tamanho do vetor precisa ser um número fixo', e.l); n = v!; }
    this.exige(']');
    return { k: 'vetor', de: this.colchetes(t), n };
  }
  private tipoCompleto(): Tipo { return this.ponteiros(this.tipoBase().t); }

  /** Valor de uma expressão constante, ou null. */
  constante(e: Expr): number | null {
    switch (e.e) {
      case 'num': case 'chr': return e.v;
      case 'bool': return e.v ? 1 : 0;
      case 'id': {
        const c = this.p.constantes.get(e.n);
        if (c) { const v = c.v ? this.constante(c.v) : 0; return v === null ? null : v + c.soma; }
        const g = this.p.globais.find((x) => x.nome === e.n);
        return g?.init ? this.constante(g.init) : null;
      }
      case 'conv': return this.constante(e.a);
      case 'un': { const a = this.constante(e.a); return a === null ? null : e.op === '-' ? -a : e.op === '~' ? ~a : e.op === '!' ? Number(!a) : e.op === '+' ? a : null; }
      case 'bin': {
        const a = this.constante(e.a), b = this.constante(e.b);
        if (a === null || b === null) return null;
        switch (e.op) { case '+': return a + b; case '-': return a - b; case '*': return a * b; case '/': return b ? Math.trunc(a / b) : null; case '%': return b ? a % b : null; case '<<': return a << b; case '>>': return a >> b; case '|': return a | b; case '&': return a & b; default: return null; }
      }
      default: return null;
    }
  }

  programa(): Programa {
    while (this.x.t !== 'fim') this.externa();
    return this.p;
  }
  private recusar() { const m = SEM_SUPORTE[this.x.v]; if (this.x.t === 'id' && m) falhar(`A simulação comportamental ainda não entende ${m}`, this.x); }

  private externa() {
    if (this.toma(';')) return;
    this.recusar();
    if (this.ve('extern') && this.s[this.i + 1]?.t === 'str') { this.i += 2; if (this.toma('{')) { while (!this.toma('}')) this.externa(); } return; }
    if (this.ve('typedef')) { this.i++; this.definirTipo(true); return; }
    if ((this.ve('struct') && (this.ve('{', 2) || this.ve('{', 1))) || (this.ve('enum') && !this.ehVariavelEnum())) { this.definirTipo(false); return; }
    if (!this.ehTipo()) falhar(`"${this.x.v}" não é um tipo nem um comando que possa ficar fora de uma função`, this.x);
    const { t: base } = this.tipoBase();
    if (this.toma(';')) return;
    for (;;) {
      const t = this.ponteiros(base), ref = this.toma('&'), l = this.x, nome = this.nome();
      if (this.ve('(') && (this.ve(')', 1) || (this.ehTipo(1) && !this.ehConversao(1)))) { this.funcao(t, nome, l); return; }
      this.p.globais.push(this.restoVariavel(t, nome, l, false, ref));
      if (!this.toma(',')) break;
    }
    this.exige(';');
  }
  private ehVariavelEnum() { return this.s[this.i + 1]?.t === 'id' && !this.ve('{', 2) && !this.ve(':', 2) && !this.ve('class', 1); }
  /** "tipo(" dentro de uma lista de argumentos é uma conversão, não um parâmetro. */
  private ehConversao(k: number) { return this.s[this.i + k + 1]?.v === '('; }

  private definirTipo(typedef: boolean) {
    if (this.toma('enum')) {
      const escopo = this.toma('class') || this.toma('struct'), nome = this.x.t === 'id' ? this.nome() : '';
      let t: Tipo = int(this.bitsInt, true);
      if (this.toma(':')) t = this.tipoCompleto();
      this.exige('{');
      let v: Expr | null = null, soma = 0;
      while (!this.ve('}')) {
        const n = this.nome();
        if (this.toma('=')) { v = this.atribuicao(); soma = 0; }
        this.p.constantes.set(escopo ? `${nome}::${n}` : n, { v, soma, base: escopo ? nome : null });
        if (!escopo && nome) this.p.constantes.set(`${nome}::${n}`, { v, soma, base: null });
        soma++;
        if (!this.toma(',')) break;
      }
      this.exige('}');
      if (nome) this.tipos.set(nome, t);
      if (typedef) this.tipos.set(this.nome(), t);
      else if (this.x.t === 'id') this.p.globais.push(this.restoVariavel(t, this.x.v, this.s[this.i++]!, false, false));
      this.exige(';');
      return;
    }
    if (this.ve('struct') && (this.ve('{', 1) || this.ve('{', 2))) {
      this.i++;
      const l = this.x, nome = this.x.t === 'id' ? this.nome() : `anônimo${this.i}`, t: Extract<Tipo, { k: 'struct' }> = { k: 'struct', nome, campos: [] };
      this.tipos.set(nome, t);
      this.exige('{');
      while (!this.toma('}')) {
        this.recusar();
        if (!this.ehTipo()) falhar('A simulação comportamental ainda não entende construtores e métodos em structs', this.x);
        const b = this.tipoBase().t;
        do {
          const p = this.ponteiros(b), n = this.nome();
          if (this.ve('(')) falhar('A simulação comportamental ainda não entende métodos em structs', this.x);
          const v = this.colchetes(p);
          t.campos.push({ nome: n, t: v, init: this.toma('=') ? this.inicial() : this.ve('{') ? this.inicial() : null });
        } while (this.toma(','));
        this.exige(';');
      }
      if (!t.campos.length) falhar('A struct não tem campos', l);
      if (typedef) this.tipos.set(this.nome(), t);
      else while (!this.ve(';')) { const lv = this.x; this.p.globais.push(this.restoVariavel(t, this.nome(), lv, false, false)); if (!this.toma(',')) break; }
      this.exige(';');
      return;
    }
    const t = this.tipoCompleto();
    if (this.ve('(')) falhar('A simulação comportamental ainda não entende ponteiros para função em typedef', this.x);
    const n = this.nome();
    this.tipos.set(n, this.colchetes(t));
    this.exige(';');
  }

  private funcao(ret: Tipo, nome: string, l: Lugar) {
    this.exige('(');
    const params: Param[] = [];
    if (this.ve('void') && this.ve(')', 1)) this.i++;
    while (!this.ve(')')) {
      const t = this.ponteiros(this.tipoBase().t), ref = this.toma('&');
      const n = this.x.t === 'id' ? this.nome() : `_${params.length}`;
      let v = this.colchetes(t);
      if (v.k === 'vetor') v = { k: 'ptr', de: v.de };
      params.push({ nome: n, t: v, ref, padrao: this.toma('=') ? this.atribuicao() : null });
      if (!this.toma(',')) break;
    }
    this.exige(')');
    const corpo = this.toma(';') ? null : this.bloco();
    const antes = this.p.funcoes.find((f) => f.nome === nome && f.params.length === params.length);
    if (antes) {
      if (antes.corpo && corpo) falhar(`A função ${nome} aparece duas vezes`, l);
      if (corpo) { antes.corpo = corpo; antes.l = l; params.forEach((p, i) => { p.padrao ??= antes.params[i]!.padrao; }); antes.params = params; }
      return;
    }
    if (this.p.funcoes.some((f) => f.nome === nome)) falhar(`A simulação comportamental ainda não entende duas funções com o mesmo nome (${nome})`, l);
    this.p.funcoes.push({ nome, ret, params, corpo, l });
  }

  private inicial(): Expr { return this.ve('{') ? this.lista() : this.atribuicao(); }
  private lista(): Expr {
    const l = this.x, itens: Expr[] = [];
    this.exige('{');
    while (!this.ve('}')) {
      if (this.ve('.') && this.s[this.i + 1]?.t === 'id') falhar('A simulação comportamental ainda não entende campos nomeados na lista de valores', this.x);
      itens.push(this.inicial());
      if (!this.toma(',')) break;
    }
    this.exige('}');
    return { e: 'lista', itens, l };
  }
  private restoVariavel(t: Tipo, nome: string, l: Lugar, estatica: boolean, ref: boolean): Variavel {
    t = this.colchetes(t);
    let init: Expr | null = null, args: Expr[] | null = null;
    if (this.toma('=')) init = this.inicial();
    else if (this.ve('{')) { init = this.lista(); if (t.k !== 'vetor' && t.k !== 'struct') { args = (init as Extract<Expr, { e: 'lista' }>).itens; init = null; } }
    else if (this.toma('(')) { args = this.argumentos(); }
    if (args && t.k !== 'classe') { init = args[0] ?? null; if (t.k === 'String' && args.length > 1) init = { e: 'novo', t, args, l }; args = null; }
    while (this.toma('PROGMEM'));
    return { nome, t, init, args, estatica, ref, l };
  }
  private argumentos(): Expr[] {
    const r: Expr[] = [];
    while (!this.ve(')')) { r.push(this.inicial()); if (!this.toma(',')) break; }
    this.exige(')');
    return r;
  }

  private bloco(): Comando {
    const l = this.x, itens: Comando[] = [];
    this.exige('{');
    while (!this.ve('}')) { if (this.x.t === 'fim') falhar('Falta fechar uma chave: "}"', l); itens.push(this.comando()); }
    this.i++;
    return { e: 'bloco', itens, l };
  }
  private declaracao(): Comando {
    const l = this.x, { t: base, estatica } = this.tipoBase(), vars: Variavel[] = [];
    do { const t = this.ponteiros(base), ref = this.toma('&'), lv = this.x, nome = this.nome(); this.recusarFuncaoInterna(nome, lv); vars.push(this.restoVariavel(t, nome, lv, estatica, ref)); } while (this.toma(','));
    return { e: 'decl', vars, l };
  }
  private recusarFuncaoInterna(nome: string, l: Lugar) {
    if (!this.ve('(')) return;
    let k = 1, nivel = 1;
    for (; nivel > 0 && this.s[this.i + k]; k++) if (this.ve('(', k)) nivel++; else if (this.ve(')', k)) nivel--;
    if (this.ve('{', k)) falhar(`A função ${nome} começa dentro de outra. Falta fechar uma chave "}" antes dela`, l);
  }
  private ehDeclaracao() { return this.ehTipo() && !(this.s[this.i + 1]?.v === '(' && !SOLTAS.has(this.x.v)); }

  private comando(): Comando {
    const l = this.x;
    this.recusar();
    if (this.ve('{')) return this.bloco();
    if (this.toma(';')) return { e: 'bloco', itens: [], l };
    if (this.toma('if')) { this.exige('('); const c = this.expressao(); this.exige(')'); const a = this.comando(); return { e: 'se', c, a, b: this.toma('else') ? this.comando() : null, l }; }
    if (this.toma('while')) { this.exige('('); const c = this.expressao(); this.exige(')'); return { e: 'enquanto', c, a: this.comando(), l }; }
    if (this.toma('do')) { const a = this.comando(); this.exige('while'); this.exige('('); const c = this.expressao(); this.exige(')'); this.exige(';'); return { e: 'faca', c, a, l }; }
    if (this.toma('for')) {
      this.exige('(');
      let ini: Comando | null = null;
      if (this.ehDeclaracao()) {
        ini = this.declaracao();
        if (this.toma(':')) { const de = this.expressao(); this.exige(')'); return { e: 'paracada', v: ini.e === 'decl' ? ini.vars[0]! : falhar('Laço inválido', l), de, a: this.comando(), l }; }
      } else if (!this.ve(';')) ini = { e: 'expr', a: this.expressao(), l };
      this.exige(';');
      const c = this.ve(';') ? null : this.expressao(); this.exige(';');
      const inc = this.ve(')') ? null : this.expressao(); this.exige(')');
      return { e: 'para', ini, c, inc, a: this.comando(), l };
    }
    if (this.toma('switch')) {
      this.exige('('); const c = this.expressao(); this.exige(')'); this.exige('{');
      const casos: Extract<Comando, { e: 'escolha' }>['casos'] = [];
      while (!this.toma('}')) {
        const lc = this.x;
        if (this.toma('case')) { const v = this.ternario(); this.exige(':'); casos.push({ v, itens: [], l: lc }); }
        else if (this.toma('default')) { this.exige(':'); casos.push({ v: null, itens: [], l: lc }); }
        else if (!casos.length) falhar('Dentro do switch, comece com case ou default', this.x);
        else casos.at(-1)!.itens.push(this.comando());
      }
      return { e: 'escolha', c, casos, l };
    }
    if (this.toma('return')) { const a = this.ve(';') ? null : this.inicial(); this.exige(';'); return { e: 'volta', a, l }; }
    if (this.toma('break')) { this.exige(';'); return { e: 'sai', l }; }
    if (this.toma('continue')) { this.exige(';'); return { e: 'segue', l }; }
    if (this.ehDeclaracao()) { const d = this.declaracao(); this.exige(';'); return d; }
    const a = this.expressao();
    this.exige(';');
    return { e: 'expr', a, l };
  }

  private expressao(): Expr { let a = this.atribuicao(); while (this.ve(',')) { const l = this.x; this.i++; a = { e: 'bin', op: ',', a, b: this.atribuicao(), l }; } return a; }
  private atribuicao(): Expr {
    const a = this.ternario();
    if (this.x.t === 'op' && ATRIBUICOES.has(this.x.v)) { const l = this.x; this.i++; return { e: 'atr', op: l.v, a, b: this.inicial(), l }; }
    return a;
  }
  private ternario(): Expr {
    const c = this.binaria(1);
    if (!this.ve('?')) return c;
    const l = this.x; this.i++;
    const a = this.atribuicao(); this.exige(':');
    return { e: 'tern', c, a, b: this.atribuicao(), l };
  }
  private binaria(min: number): Expr {
    let a = this.unaria();
    for (;;) {
      const p = this.x.t === 'op' ? PRECEDENCIA[this.x.v] : undefined;
      if (p === undefined || p < min) return a;
      const l = this.x; this.i++;
      a = { e: 'bin', op: l.v, a, b: this.binaria(p + 1), l };
    }
  }
  private unaria(): Expr {
    const l = this.x;
    this.recusar();
    if (l.t === 'op' && ['-', '+', '!', '~', '&', '*', '++', '--'].includes(l.v)) { this.i++; return { e: 'un', op: l.v, a: this.unaria(), l }; }
    if (this.ve('(') && this.ehTipo(1)) { this.i++; const t = this.tipoCompleto(); this.exige(')'); return { e: 'conv', t, a: this.unaria(), l }; }
    if (this.toma('sizeof')) {
      this.exige('(');
      const r: Expr = this.ehTipo() ? { e: 'tam', t: this.colchetes(this.tipoCompleto()), a: null, l } : { e: 'tam', t: null, a: this.expressao(), l };
      this.exige(')');
      return r;
    }
    return this.posfixa(this.primaria());
  }
  private posfixa(a: Expr): Expr {
    for (;;) {
      const l = this.x;
      if (this.toma('(')) a = { e: 'cham', f: a, args: this.argumentos(), l: a.l };
      else if (this.toma('[')) { const i = this.expressao(); this.exige(']'); a = { e: 'idx', a, i, l }; }
      else if (this.toma('.') || this.toma('->')) a = { e: 'mem', a, n: this.nome(), l };
      else if (this.ve('++') || this.ve('--')) { this.i++; a = { e: 'pos', op: l.v, a, l }; }
      else return a;
    }
  }
  private primaria(): Expr {
    const l = this.x;
    if (l.t === 'num') {
      this.i++;
      const hex = /^0[xXbB]/.test(l.v), m = /^(.*?)([uUlL]*|[fF])$/.exec(l.v)!, suf = hex ? /[uUlL]*$/.exec(l.v)![0] : m[2]!, corpo = hex ? l.v.slice(0, l.v.length - suf.length) : m[1]!;
      if (!hex && (/[.eE]/.test(corpo) || /f/i.test(suf))) return { e: 'num', v: this.avr ? Math.fround(Number(corpo)) : Number(corpo), t: { k: 'float', d: !this.avr && !/f/i.test(suf) }, l };
      const v = !hex && /^0\d+$/.test(corpo) ? parseInt(corpo, 8) : Number(corpo), semSinal = /u/i.test(suf);
      if (!Number.isFinite(v)) falhar(`Número inválido: ${l.v}`, l);
      const cabe = (bits: number, s: boolean) => v < 2 ** (s ? bits - 1 : bits);
      let t = int(64, true);
      for (const bits of /l/i.test(suf) ? [32, 64] as const : [this.bitsInt, 32, 64] as const) {
        if (!semSinal && cabe(bits, true)) { t = int(bits, true); break; }
        if ((semSinal || hex) && cabe(bits, false)) { t = int(bits, false); break; }
      }
      return { e: 'num', v, t, l };
    }
    if (l.t === 'str') { let v = ''; while (this.x.t === 'str') v += this.s[this.i++]!.v; return { e: 'str', v, l }; }
    if (l.t === 'chr') { this.i++; if (l.v.length !== 1) falhar('Entre apóstrofos cabe um só caractere. Para textos, use aspas', l); return { e: 'chr', v: (l.v.charCodeAt(0) << 24) >> 24, l }; }
    if (this.toma('(')) { const a = this.expressao(); this.exige(')'); return a; }
    if (this.ve('[')) falhar('A simulação comportamental ainda não entende funções lambda', l);
    if (l.t !== 'id') falhar(l.t === 'fim' ? 'O programa terminou antes do esperado' : `Não esperava "${l.v}" aqui`, l);
    if (this.toma('true')) return { e: 'bool', v: true, l };
    if (this.toma('false')) return { e: 'bool', v: false, l };
    if (this.toma('nullptr') || this.toma('NULL')) return { e: 'nulo', l };
    if (/^(static|reinterpret|const)_cast$/.test(l.v)) { this.i++; this.exige('<'); const t = this.tipoCompleto(); this.exige('>'); this.exige('('); const a = this.expressao(); this.exige(')'); return { e: 'conv', t, a, l }; }
    if (this.ehTipo()) {
      const t = this.tipoBase().t;
      if (this.toma('(')) {
        const args = this.argumentos();
        if (t.k === 'classe' || t.k === 'String') return { e: 'novo', t, args, l };
        if (args.length !== 1) falhar('A conversão precisa de um valor', l);
        return { e: 'conv', t, a: args[0]!, l };
      }
      if (this.ve('{')) return t.k === 'struct' ? { e: 'conv', t, a: this.lista(), l } : falhar('A simulação comportamental não entende essa criação de valor', l);
      falhar(`Não esperava o tipo "${l.v}" aqui`, l);
    }
    this.i++;
    if (this.toma('::')) return { e: 'escopo', de: l.v, n: this.nome(), l };
    return { e: 'id', n: l.v, l };
  }
}
