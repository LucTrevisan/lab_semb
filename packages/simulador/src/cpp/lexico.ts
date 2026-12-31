export class ErroPrograma extends Error {
  arquivo: string; linha: number;
  constructor(mensagem: string, arquivo: string, linha: number) { super(mensagem); this.arquivo = arquivo; this.linha = linha; }
}
export interface Lugar { arquivo: string; linha: number }
export interface Simbolo extends Lugar { t: 'id' | 'num' | 'str' | 'chr' | 'op' | 'fim'; v: string; /** Primeiro da linha: só nesse caso "#" abre uma diretiva. */ inicio: boolean; colado: boolean }
export const falhar = (m: string, l: Lugar): never => { throw new ErroPrograma(m, l.arquivo, l.linha); };

const OPERADORES = ['<<=', '>>=', '...', '->', '++', '--', '<<', '>>', '<=', '>=', '==', '!=', '&&', '||', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '::', '##'];
const ESCAPES: Record<string, string> = { n: '\n', r: '\r', t: '\t', '0': '\0', '\\': '\\', "'": "'", '"': '"', a: '\x07', b: '\b', f: '\f', v: '\v', '?': '?' };
/** Os textos do programa são sequências de bytes em UTF-8, como na placa: "°" ocupa dois. */
export const paraBytes = (s: string) => { let r = ''; for (const b of new TextEncoder().encode(s)) r += String.fromCharCode(b); return r; };

export function separar(texto: string, arquivo: string): Simbolo[] {
  const r: Simbolo[] = [], n = texto.length;
  let i = 0, linha = 1, inicio = true;
  const por = (t: Simbolo['t'], v: string, colado = false) => { r.push({ t, v, arquivo, linha, inicio, colado }); inicio = false; };
  while (i < n) {
    const c = texto[i]!;
    if (c === '\n') { linha++; i++; inicio = true; continue; }
    if (c === '\\' && /^\\\r?\n/.test(texto.slice(i, i + 3))) { i += texto[i + 1] === '\r' ? 3 : 2; linha++; continue; }
    if (/\s/.test(c)) { i++; continue; }
    if (c === '/' && texto[i + 1] === '/') { while (i < n && texto[i] !== '\n') i++; continue; }
    if (c === '/' && texto[i + 1] === '*') {
      const f = texto.indexOf('*/', i + 2);
      if (f < 0) falhar('Comentário aberto com /* e não fechado', { arquivo, linha });
      for (; i < f + 2; i++) if (texto[i] === '\n') linha++;
      continue;
    }
    // Texto bruto, como R"HTML(...)HTML": vale tudo o que está dentro, sem escapes.
    const bruto = c === 'R' && texto[i + 1] === '"' ? /^R"([^()\\\s]{0,16})\(/.exec(texto.slice(i, i + 24)) : null;
    if (bruto) {
      const ini = i + bruto[0].length, f = texto.indexOf(`)${bruto[1]}"`, ini);
      if (f < 0) falhar('Texto aberto com R"( e não fechado', { arquivo, linha });
      const v = texto.slice(ini, f).replaceAll('\r\n', '\n');
      por('str', paraBytes(v)); linha += v.split('\n').length - 1; i = f + bruto[1]!.length + 2; continue;
    }
    if (/[A-Za-z_]/.test(c)) { let f = i; while (f < n && /\w/.test(texto[f]!)) f++; const v = texto.slice(i, f); i = f; por('id', v, texto[i] === '('); continue; }
    if (/\d/.test(c) || (c === '.' && /\d/.test(texto[i + 1] ?? ''))) {
      const m = /^(0[xX][\da-fA-F']+[uUlL]*|0[bB][01']+[uUlL]*|(?:\d[\d']*)?\.?\d*(?:[eE][+-]?\d+)?[uUlLfF]*)/.exec(texto.slice(i, i + 80))![0];
      i += m.length; por('num', m.replaceAll("'", '')); continue;
    }
    if (c === '"' || c === "'") {
      let v = ''; i++;
      for (;;) {
        const x = texto[i];
        if (x === undefined || x === '\n') falhar(c === '"' ? 'Texto aberto com aspas e não fechado' : 'Caractere aberto com apóstrofo e não fechado', { arquivo, linha });
        if (x === c) { i++; break; }
        if (x === '\\') {
          const e = texto[i + 1]!;
          const h = e === 'x' ? /^[\da-fA-F]{1,2}/.exec(texto.slice(i + 2)) : /[0-7]/.test(e) ? /^[0-7]{1,3}/.exec(texto.slice(i + 1)) : null;
          if (h) { v += String.fromCharCode(parseInt(h[0], e === 'x' ? 16 : 8) & 255); i += h[0].length + (e === 'x' ? 2 : 1); } else { v += ESCAPES[e] ?? e; i += 2; }
        } else { const ponto = String.fromCodePoint(texto.codePointAt(i)!); v += paraBytes(ponto); i += ponto.length; }
      }
      por(c === '"' ? 'str' : 'chr', v); continue;
    }
    const op = OPERADORES.find((o) => texto.startsWith(o, i)) ?? c;
    if (!/^[-+*/%=<>!&|^~?:;,.(){}[\]#]/.test(op)) falhar(`Caractere inesperado: ${c}`, { arquivo, linha });
    i += op.length; por('op', op);
  }
  return r;
}

interface Macro { params: string[] | null; corpo: Simbolo[] }
export interface Preparado { simbolos: Simbolo[]; bibliotecas: Map<string, Lugar> }

/** Resolve #include, #define e condicionais. "arquivos" são os do projeto; os demais includes são bibliotecas. */
export function preparar(principal: string, arquivos: { nome: string; texto: string }[], definicoes: Record<string, string>): Preparado {
  const macros = new Map<string, Macro>(), bibliotecas = new Map<string, Lugar>(), saida: Simbolo[] = [], incluidos = new Set<string>();
  for (const [k, v] of Object.entries(definicoes)) macros.set(k, { params: null, corpo: separar(v, '') });

  function expandir(linha: Simbolo[], proibidas: Set<string> = new Set()): Simbolo[] {
    const r: Simbolo[] = [];
    for (let i = 0; i < linha.length; i++) {
      const s = linha[i]!, m = s.t === 'id' && !proibidas.has(s.v) ? macros.get(s.v) : undefined;
      if (!m) { r.push(s); continue; }
      let corpo = m.corpo;
      if (m.params) {
        if (linha[i + 1]?.v !== '(') { r.push(s); continue; }
        const args: Simbolo[][] = [[]];
        let nivel = 0, j = i + 1;
        for (; j < linha.length; j++) {
          const x = linha[j]!;
          if (x.t === 'op' && '([{'.includes(x.v)) { if (nivel++ > 0) args.at(-1)!.push(x); } else if (x.t === 'op' && ')]}'.includes(x.v)) { if (--nivel === 0) break; args.at(-1)!.push(x); }
          else if (x.v === ',' && x.t === 'op' && nivel === 1) args.push([]); else args.at(-1)!.push(x);
        }
        if (nivel !== 0) falhar(`Falta fechar os parênteses de ${s.v}`, s);
        i = j;
        corpo = corpo.flatMap((x) => { const k = x.t === 'id' ? m.params!.indexOf(x.v) : -1; return k >= 0 ? expandir(args[k] ?? [], proibidas) : [x]; });
      }
      // Os símbolos vindos da macro contam como se estivessem na linha em que ela foi usada.
      r.push(...expandir(corpo.map((x) => ({ ...x, arquivo: s.arquivo, linha: s.linha, inicio: false })), new Set([...proibidas, s.v])));
    }
    return r;
  }
  function condicao(l: Simbolo[], onde: Lugar): boolean {
    const semDefined: Simbolo[] = [];
    for (let i = 0; i < l.length; i++) {
      if (l[i]!.v !== 'defined') { semDefined.push(l[i]!); continue; }
      const par = l[i + 1]?.v === '(', nome = l[i + (par ? 2 : 1)]?.v ?? '';
      semDefined.push({ ...l[i]!, t: 'num', v: macros.has(nome) ? '1' : '0' });
      i += par ? 3 : 1;
    }
    const js = expandir(semDefined).map((x) => (x.t === 'id' ? '0' : x.t === 'num' ? String(Number(x.v.replace(/[uUlL]+$/, ''))) : x.v)).join(' ');
    if (!/^[\d\s.()!<>=&|+\-*/%]*$/.test(js)) falhar('A simulação não entende essa condição do #if', onde);
    try { return !!new Function(`return (${js || 0});`)(); } catch { return falhar('A simulação não entende essa condição do #if', onde); }
  }
  function processar(nome: string, texto: string) {
    const s = separar(texto, nome), pilha: { ativo: boolean; ja: boolean; fora: boolean }[] = [];
    const ativo = () => pilha.every((p) => p.ativo);
    let acumulado: Simbolo[] = [];
    const descarregar = () => { saida.push(...expandir(acumulado)); acumulado = []; };
    for (let i = 0; i < s.length;) {
      const x = s[i]!;
      if (!(x.v === '#' && x.t === 'op' && x.inicio)) { if (ativo()) acumulado.push(x); i++; continue; }
      descarregar();
      let f = i + 1; while (f < s.length && !s[f]!.inicio) f++;
      const l = s.slice(i + 1, f), d = l[0]?.v ?? '', resto = l.slice(1);
      i = f;
      if (d === 'ifdef' || d === 'ifndef') { const c = macros.has(resto[0]?.v ?? '') === (d === 'ifdef'); pilha.push({ ativo: c, ja: c, fora: !ativo() }); }
      else if (d === 'if') { const c = ativo() && condicao(resto, x); pilha.push({ ativo: c, ja: c, fora: false }); }
      else if (d === 'elif' || d === 'else') {
        const p = pilha.at(-1) ?? falhar(`#${d} sem #if`, x);
        p.ativo = false;
        if (!p.ja && ativo.call(null) === false && pilha.slice(0, -1).every((q) => q.ativo)) p.ativo = d === 'else' || condicao(resto, x);
        p.ja ||= p.ativo;
      } else if (d === 'endif') { if (!pilha.pop()) falhar('#endif sem #if', x); }
      else if (!ativo()) continue;
      else if (d === 'include') {
        const local = resto[0]?.t === 'str', alvo = local ? resto[0]!.v : resto.slice(1, -1).map((k) => k.v).join('');
        const a = arquivos.find((k) => k.nome === alvo);
        if (a) { if (!incluidos.has(alvo)) { incluidos.add(alvo); processar(alvo, a.texto); } } else if (!bibliotecas.has(alvo)) bibliotecas.set(alvo, x);
      } else if (d === 'define') {
        const nomeMacro = resto[0];
        if (nomeMacro?.t !== 'id') falhar('Falta o nome depois de #define', x);
        if (nomeMacro!.colado) { const fim = resto.findIndex((k) => k.v === ')'); macros.set(nomeMacro!.v, { params: resto.slice(2, fim).filter((k) => k.t === 'id').map((k) => k.v), corpo: resto.slice(fim + 1) }); }
        else macros.set(nomeMacro!.v, { params: null, corpo: resto.slice(1) });
      } else if (d === 'undef') macros.delete(resto[0]?.v ?? '');
      else if (d === 'error') falhar(`#error: ${resto.map((k) => k.v).join(' ')}`, x);
      else if (d !== 'pragma' && d !== 'line' && d !== '' && d !== 'warning') falhar(`A simulação não entende #${d}`, x);
    }
    descarregar();
    if (pilha.length) falhar('Há um #if sem #endif', { arquivo: nome, linha: texto.split('\n').length });
  }
  const p = arquivos.find((a) => a.nome === principal)!;
  processar(p.nome, p.texto);
  // O Arduino junta os demais .ino ao principal. Os .cpp também entram no mesmo programa.
  for (const a of arquivos) if (a !== p && /\.(ino|cpp|c)$/.test(a.nome)) processar(a.nome, a.texto);
  const ultima = saida.at(-1) ?? { arquivo: p.nome, linha: 1 };
  saida.push({ t: 'fim', v: '', arquivo: ultima.arquivo, linha: ultima.linha, inicio: true, colado: false });
  return { simbolos: saida, bibliotecas };
}
