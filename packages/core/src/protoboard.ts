import type { Componente, PinoPlaca, Placa } from './catalogo.ts';
import { calcularRedes, chavePonta, detalharLigacoes, nomePinoPlaca, PLACA, Uniao, type BaseCatalogo, type CorFio, type Rede } from './ligacoes.ts';
import type { ConteudoProjeto, ItemProjeto } from './projeto.ts';

/** Medidas em passos de 2,54 mm. A protoboard tem 63 colunas, linhas a-e e f-j e duas trilhas em cada borda. */
export const COLUNAS = 63, PASSO_MM = 2.54, MAX_PROTOBOARDS = 4;
const LINHAS_CIMA = ['a', 'b', 'c', 'd', 'e'];
const Y: Record<string, number> = { 'T+': 0, 'T-': 1, a: 4, b: 5, c: 6, d: 7, e: 8, f: 11, g: 12, h: 13, i: 14, j: 15, 'B+': 18, 'B-': 19 };
export const LINHAS = Object.keys(Y);
const VAO_ENTRE = 4;

/** Furo: linha e coluna, contada de 1 e sem reiniciar na segunda protoboard. */
export interface Furo { l: string; c: number }
export const chaveFuro = (f: Furo) => `${f.l}:${f.c}`;
const daTrilha = (l: string) => l.length === 2;
export const indiceProtoboard = (c: number) => Math.floor((c - 1) / COLUNAS);
export const xy = (f: Furo) => ({ x: f.c - 1 + indiceProtoboard(f.c) * VAO_ENTRE, y: Y[f.l]! });
/** As trilhas têm 10 grupos de 5 furos. */
export function furoExiste(f: Furo, protoboards: number): boolean {
  if (f.c < 1 || f.c > protoboards * COLUNAS || !(f.l in Y)) return false;
  const n = (f.c - 1) % COLUNAS;
  return !daTrilha(f.l) || (n >= 2 && n <= 60 && (n - 2) % 6 !== 5);
}
/** Conjunto de furos ligados por dentro. */
export const tiraDe = (f: Furo) => (daTrilha(f.l) ? `${f.l}${indiceProtoboard(f.c)}` : `${f.c}${LINHAS_CIMA.includes(f.l) ? 's' : 'i'}`);
export function nomeFuro(f: Furo): string {
  const k = indiceProtoboard(f.c), sufixo = k ? ` da protoboard ${k + 1}` : '';
  const c = ((f.c - 1) % COLUNAS) + 1;
  return daTrilha(f.l) ? `trilha ${f.l[1] === '+' ? '+' : '−'} ${f.l[0] === 'T' ? 'superior' : 'inferior'}, coluna ${c}${sufixo}` : `${f.l}${c}${sufixo}`;
}

export interface Perna { pino: string; furo: Furo | null; x: number; y: number }
export interface PecaMontada {
  id: string; ref: string; tipo: 'encaixada' | 'fora';
  /** Corpo visto de cima. */
  corpo: { x: number; y: number; w: number; h: number };
  pernas: Perna[];
  componente: Componente | null;
  item: ItemProjeto | null;
  /** Peça de fora: lado dos pinos em relação ao corpo. */
  pinosPara: 'cima' | 'baixo' | 'lados' | null;
}
export interface Extremo { furo: Furo | null; ponta: { item: string; pino: string } | null; x: number; y: number }
export interface FioMontado { id: string; rede: number; cor: CorFio; de: Extremo; para: Extremo }
export interface Montagem {
  protoboards: number; pecas: PecaMontada[]; fios: FioMontado[]; redes: Rede[];
  /** Rede de cada tira em uso. */
  tiras: Map<string, number>;
  placa: Placa | null; usbNaDireita: boolean;
}
export type Encaixes = Record<string, Furo[]>;
export type ResultadoMontagem = { ok: true; montagem: Montagem } | { ok: false; motivo: string };

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
const REDONDAS = new Set(['buzzer', 'led', 'led-rgb', 'capacitor-eletrolitico']);

/** Pinos da placa que são o mesmo ponto por dentro dela. */
function grupoInterno(p: PinoPlaca): string {
  return p.tipo === 'gnd' ? 'gnd' : p.tipo === 'alimentacao' ? `v:${p.rotulo}` : `p:${p.equivale ?? p.id}`;
}

export function montarProtoboard(c: ConteudoProjeto, cat: BaseCatalogo): ResultadoMontagem {
  const itens = c.itens.flatMap((item) => { const componente = cat.componentes.find((x) => x.id === item.componenteId); return componente?.pinos.length && componente.fisico ? [{ item, componente }] : []; });
  const placa = cat.placas.find((p) => p.id === c.placaId) ?? null;
  if (!itens.length && !placa) return { ok: false, motivo: 'Escolha a placa e as peças para ver a montagem.' };
  let motivo = '';
  for (let n = 1; n <= MAX_PROTOBOARDS; n++) {
    try {
      const montagem = new Montador(c, cat, placa, itens, n).executar();
      const falhas = conferirMontagem(c, cat, montagem);
      if (!falhas.length) return { ok: true, montagem };
      motivo = `A montagem calculada não corresponde às ligações do projeto: ${falhas[0]}`;
    } catch (e) {
      if (!(e instanceof SemEspaco)) throw e;
      motivo = e.message;
    }
  }
  return { ok: false, motivo };
}

class SemEspaco extends Error {}
interface No { tiras: string[]; terminal: Extremo | null; livre: boolean }

class Montador {
  private c: ConteudoProjeto;
  private placa: Placa | null;
  private itens: { item: ItemProjeto; componente: Componente }[];
  private n: number;
  private redes: Rede[];
  private corRede: CorFio[];
  private redeDaPonta = new Map<string, number>();
  private dono = new Map<string, number>();
  private ocupados = new Set<string>();
  private bloqueados = new Set<string>();
  /** Furos livres, mas encostados no corpo de peças, e em quantas: o jumper entra apertado. */
  private apertados = new Map<string, number>();
  private corpos: { x: number; y: number; w: number; h: number }[] = [];
  private pecas: PecaMontada[] = [];
  private fios: FioMontado[] = [];
  private nos: No[][];
  private trilhas = new Map<number, string[]>();
  private proximaNc = -1;
  private porTira = new Map<string, Furo[]>();
  private usbNaDireita = false;
  private furosPorColuna: { f: Furo; k: string; x: number; y: number }[][] = [[]];

  constructor(c: ConteudoProjeto, cat: BaseCatalogo, placa: Placa | null, itens: { item: ItemProjeto; componente: Componente }[], n: number) {
    this.c = c; this.placa = placa; this.itens = itens; this.n = n;
    this.redes = calcularRedes(c, cat);
    const cores = new Map(detalharLigacoes(c, this.redes).map((d) => [d.rede, d.cor]));
    this.corRede = this.redes.map((r) => cores.get(r) ?? 'cinza');
    this.redes.forEach((r, i) => r.pontas.forEach((p) => this.redeDaPonta.set(chavePonta(p), i)));
    // Os pinos equivalentes da placa pertencem à mesma rede, mesmo sem fio neles.
    for (const p of placa?.pinos ?? []) {
      const r = placa!.pinos.filter((q) => grupoInterno(q) === grupoInterno(p)).map((q) => this.redeDaPonta.get(chavePonta({ item: PLACA, pino: q.id }))).find((x) => x !== undefined);
      if (r !== undefined) this.redeDaPonta.set(chavePonta({ item: PLACA, pino: p.id }), r);
    }
    this.nos = this.redes.map(() => []);
    for (let col = 1; col <= n * COLUNAS; col++) for (const l of LINHAS) {
      const f = { l, c: col };
      if (l === LINHAS[0]) this.furosPorColuna.push([]);
      if (furoExiste(f, n)) { this.furosPorColuna[col]!.push({ f, k: chaveFuro(f), ...xy(f) }); const t = tiraDe(f); const lista = this.porTira.get(t); if (lista) lista.push(f); else this.porTira.set(t, [f]); }
    }
  }

  private rede(item: string, pino: string): number {
    const k = chavePonta({ item, pino });
    let r = this.redeDaPonta.get(k);
    if (r === undefined) { r = this.proximaNc--; this.redeDaPonta.set(k, r); }
    return r;
  }
  private aberto(f: Furo) { const k = chaveFuro(f); return !this.ocupados.has(k) && !this.bloqueados.has(k); }
  private aperto(e: Extremo) { const n = e.furo ? this.apertados.get(chaveFuro(e.furo)) ?? 0 : 0; return n > 1 ? 9 : n * 3; }
  private vagas(tira: string) { return this.porTira.get(tira)!.filter((f) => this.aberto(f)); }

  executar(): Montagem {
    this.reservarTrilhas();
    if (this.placa) this.porPlaca(this.placa);
    const peso = { ponte: 1, fileira: 2, flexivel: 3, fora: 0 };
    const encaixadas = this.itens.filter((x) => x.componente.fisico!.encaixe !== 'fora')
      .sort((a, b) => Number(!!this.c.encaixes[b.item.id]) - Number(!!this.c.encaixes[a.item.id])
        || peso[a.componente.fisico!.encaixe] - peso[b.componente.fisico!.encaixe] || b.componente.pinos.length - a.componente.pinos.length);
    for (const x of encaixadas) this.encaixar(x.item, x.componente);
    this.porFora(this.itens.filter((x) => x.componente.fisico!.encaixe === 'fora'));
    this.redes.forEach((_, i) => this.ligarRede(i));
    const tiras = new Map([...this.dono].filter(([, r]) => r >= 0));
    return { protoboards: this.n, pecas: this.pecas, fios: this.fios, redes: this.redes, tiras, placa: this.placa, usbNaDireita: this.usbNaDireita };
  }

  /** GND nas trilhas negativas; a alimentação com mais pontos na positiva superior e a segunda na inferior. */
  private reservarTrilhas() {
    const pontos = this.redes.map((r) => new Set(r.pontas.map((p) => { const q = p.item === PLACA ? this.placa?.pinos.find((x) => x.id === p.pino) : undefined; return q ? grupoInterno(q) : chavePonta(p); })).size);
    const indices = this.redes.map((_, i) => i).filter((i) => pontos[i]! >= 3).sort((a, b) => pontos[b]! - pontos[a]!);
    const gnd = indices.find((i) => this.redes[i]!.sinal === 'gnd');
    const positivas = indices.filter((i) => this.redes[i]!.sinal === 'alimentacao').slice(0, 2);
    const usar = (rede: number | undefined, linhas: string[]) => {
      if (rede === undefined) return;
      const tiras = linhas.flatMap((l) => Array.from({ length: this.n }, (_, k) => `${l}${k}`));
      this.trilhas.set(rede, tiras);
      for (const t of tiras) this.dono.set(t, rede);
    };
    usar(gnd, ['T-', 'B-']);
    if (positivas.length > 1) { usar(positivas[0], ['T+']); usar(positivas[1], ['B+']); } else usar(positivas[0], ['T+', 'B+']);
  }

  private porPlaca(placa: Placa) {
    const lados = { esq: placa.pinos.filter((p) => p.lado === 'esq'), dir: placa.pinos.filter((p) => p.lado === 'dir') };
    const linhas = Math.max(lados.esq.length, lados.dir.length);
    const topo = placa.ladoUsb === 'topo';
    const L = placa.dimensoesMm.comprimento / PASSO_MM, W = placa.dimensoesMm.largura / PASSO_MM;
    const ordem = (lado: 'esq' | 'dir', i: number) => i + (topo ? linhas - lados[lado].length : 0);
    if (placa.entreFileiras === null) {
      // Ao lado da protoboard, em pé como no desenho da pinagem.
      const x = -W - 7, y = Math.min(0, (19 - L) / 2), passo = Math.min(1, (L - 1.5) / linhas), y0 = y + (L - (linhas - 1) * passo) / 2;
      const pernas = (['esq', 'dir'] as const).flatMap((lado) => lados[lado].map((p, i): Perna => ({ pino: p.id, furo: null, x: lado === 'esq' ? x + 0.6 : x + W - 0.6, y: y0 + ordem(lado, i) * passo })));
      this.pecas.push({ id: PLACA, ref: 'Placa', tipo: 'fora', corpo: { x, y, w: W, h: L }, pernas, componente: null, item: null, pinosPara: 'lados' });
      this.terminais(PLACA, pernas);
      return;
    }
    // Deitada, com o USB na ponta esquerda da protoboard.
    const cima = placa.entreFileiras >= 9 ? 'b' : 'c';
    const baixo = LINHAS.find((l) => !daTrilha(l) && Y[l] === Y[cima]! + placa.entreFileiras!)!;
    const pernas = (['esq', 'dir'] as const).flatMap((lado) => lados[lado].map((p, i): Perna => {
      const f: Furo = { l: (lado === 'dir') === topo ? cima : baixo, c: (topo ? ordem(lado, i) : linhas - 1 - ordem(lado, i)) + 2 };
      return { pino: p.id, furo: f, ...xy(f) };
    }));
    const corpo = { x: 1 + (linhas - 1) / 2 - L / 2, y: (Y[cima]! + Y[baixo]!) / 2 - W / 2, w: L, h: W };
    this.fixar(PLACA, pernas, corpo, false);
    this.pecas.push({ id: PLACA, ref: 'Placa', tipo: 'encaixada', corpo, pernas, componente: null, item: null, pinosPara: null });
    const grupos = new Map<string, string[]>();
    for (const p of pernas) {
      const q = placa.pinos.find((x) => x.id === p.pino)!;
      const tiras = grupos.get(grupoInterno(q));
      if (tiras) tiras.push(tiraDe(p.furo!)); else grupos.set(grupoInterno(q), [tiraDe(p.furo!)]);
    }
    for (const tiras of grupos.values()) { const r = this.dono.get(tiras[0]!)!; if (r >= 0) this.nos[r]!.push({ tiras, terminal: null, livre: true }); }
  }

  /** Pinos de peças fora da protoboard. Pinos da placa ligados entre si por dentro contam uma vez. */
  private terminais(item: string, pernas: Perna[]) {
    const vistos = new Set<string>();
    for (const p of pernas) {
      const r = this.redeDaPonta.get(chavePonta({ item, pino: p.pino }));
      if (r === undefined || r < 0) continue;
      const q = item === PLACA ? this.placa!.pinos.find((x) => x.id === p.pino)! : null;
      // Dá preferência ao pino que o usuário ligou.
      if (q && !this.redes[r]!.pontas.some((x) => x.item === PLACA && x.pino === q.id)) continue;
      const g = q ? grupoInterno(q) : p.pino;
      if (vistos.has(g)) continue;
      vistos.add(g);
      this.nos[r]!.push({ tiras: [], terminal: { furo: null, ponta: { item, pino: p.pino }, x: p.x, y: p.y }, livre: true });
    }
  }

  private fixar(item: string, pernas: Perna[], corpo: { x: number; y: number; w: number; h: number }, redondo: boolean) {
    for (const p of pernas) if (p.furo) { this.ocupados.add(chaveFuro(p.furo)); this.dono.set(tiraDe(p.furo), this.rede(item, p.pino)); }
    for (const f of this.cobertos(corpo, redondo)) if (!this.ocupados.has(chaveFuro(f))) this.bloqueados.add(chaveFuro(f));
    for (const f of this.cobertos({ x: corpo.x - 0.9, y: corpo.y - 0.9, w: corpo.w + 1.8, h: corpo.h + 1.8 }, redondo)) this.apertados.set(chaveFuro(f), (this.apertados.get(chaveFuro(f)) ?? 0) + 1);
    this.corpos.push(corpo);
  }

  private cobertos(k: { x: number; y: number; w: number; h: number }, redondo: boolean): Furo[] {
    const saida: Furo[] = [];
    const [cx, cy] = [k.x + k.w / 2, k.y + k.h / 2];
    for (let col = Math.max(1, Math.floor(k.x) - VAO_ENTRE * this.n); col <= Math.min(this.n * COLUNAS, Math.ceil(k.x + k.w) + 1); col++) for (const p of this.furosPorColuna[col]!) {
      const { f } = p;
      if (redondo ? ((p.x - cx) / (k.w / 2)) ** 2 + ((p.y - cy) / (k.h / 2)) ** 2 < 1 : p.x > k.x - 0.1 && p.x < k.x + k.w + 0.1 && p.y > k.y - 0.1 && p.y < k.y + k.h + 0.1) saida.push(f);
    }
    return saida;
  }

  /** Custo de colocar as pernas nesses furos, ou null se não couber. */
  private avaliar(folga: number, item: string, pernas: { pino: string; furo: Furo }[], corpo: { x: number; y: number; w: number; h: number } | null, redondo: boolean): number | null {
    let custo = 0;
    const novas = new Map<string, number>();
    const usos = new Map<string, number>();
    for (const { pino, furo } of pernas) {
      if (!furoExiste(furo, this.n) || !this.aberto(furo)) return null;
      const t = tiraDe(furo), r = this.rede(item, pino), d = this.dono.get(t) ?? novas.get(t);
      if (d !== undefined && d !== r) return null;
      if (d === undefined) { novas.set(t, r); custo += 6; }
      usos.set(t, (usos.get(t) ?? 0) + 1);
    }
    if (corpo) {
      if (this.corpos.some((k) => corpo.x - folga < k.x + k.w && k.x - folga < corpo.x + corpo.w && corpo.y < k.y + k.h && k.y < corpo.y + corpo.h)) custo += 9;
      if (this.corpos.some((k) => corpo.x < k.x + k.w && k.x < corpo.x + corpo.w && corpo.y < k.y + k.h && k.y < corpo.y + corpo.h)) return null;
      const minhas = new Set(pernas.map((p) => chaveFuro(p.furo)));
      for (const f of this.cobertos(corpo, redondo)) {
        const k = chaveFuro(f);
        if (minhas.has(k)) continue;
        if (this.ocupados.has(k)) return null;
        if (!this.bloqueados.has(k)) usos.set(tiraDe(f), (usos.get(tiraDe(f)) ?? 0) + 1);
      }
    }
    // Toda tira ligada a algo precisa de um furo livre para o fio.
    for (const [t, usados] of usos) if ((this.dono.get(t) ?? novas.get(t) ?? -1) >= 0 && this.vagas(t).length - usados < 1) return null;
    // Melhor ainda se esse furo não ficar colado ao corpo: ali o jumper não teria por onde sair.
    if (corpo) {
      const minhas = new Set(pernas.map((p) => chaveFuro(p.furo))), folgado = (f: Furo) => { const { x, y } = xy(f); return x < corpo.x - 0.6 || x > corpo.x + corpo.w + 0.6 || y < corpo.y - 0.6 || y > corpo.y + corpo.h + 0.6; };
      for (const t of usos.keys()) if (!novas.has(t) && (this.dono.get(t) ?? -1) >= 0 && !this.vagas(t).some((f) => folgado(f) && !minhas.has(chaveFuro(f)))) custo += 5;
    }
    return custo;
  }

  private encaixar(item: ItemProjeto, comp: Componente) {
    const { encaixe, passo, corpoMm } = comp.fisico!;
    const pinos = comp.pinos.filter((p) => encaixe !== 'fileira' || p.tipo !== 'potencia');
    const bornes = comp.pinos.filter((p) => !pinos.includes(p));
    const redondo = REDONDAS.has(comp.forma);
    const [w, h] = [corpoMm[0] / PASSO_MM, corpoMm[1] / PASSO_MM];
    type Opcao = { pernas: { pino: string; furo: Furo }[]; corpo: PecaMontada['corpo'] };
    const emVolta = (a: { x: number; y: number }, b: { x: number; y: number }, cw = w, ch = h) => ({ x: (a.x + b.x) / 2 - cw / 2, y: (a.y + b.y) / 2 - ch / 2, w: cw, h: ch });

    const fileira = (l: string, col: number, inverso: boolean): Opcao => {
      const pernas = pinos.map((p, i) => ({ pino: p.id, furo: { l, c: col + (inverso ? pinos.length - 1 - i : i) * passo } }));
      return { pernas, corpo: emVolta(xy({ l, c: col }), xy({ l, c: col + (pinos.length - 1) * passo })) };
    };
    const ponte = (col: number): Opcao => ({
      pernas: [0, 1].flatMap((i) => ['e', 'f'].map((l) => ({ pino: pinos[i]!.id, furo: { l, c: col + i * 2 } }))), corpo: emVolta(xy({ l: 'e', c: col }), xy({ l: 'f', c: col + 2 }), w, 2.4),
    });
    const flexivel = (a: Furo, b: Furo): Opcao => {
      const [p, q] = [xy(a), xy(b)], deitado = Math.abs(p.x - q.x) >= Math.abs(p.y - q.y);
      return { pernas: [{ pino: pinos[0]!.id, furo: a }, { pino: pinos[1]!.id, furo: b }], corpo: deitado ? emVolta(p, q, w, 0.9) : emVolta(p, q, 0.9, w) };
    };

    let melhor: { o: Opcao; custo: number } | null = null;
    const tentar = (o: Opcao, extra: number) => {
      const custo = this.avaliar(encaixe === 'flexivel' ? 0 : 1.2, item.id, o.pernas, o.corpo, redondo);
      if (custo !== null && (!melhor || custo + extra < melhor.custo)) melhor = { o, custo: custo + extra };
    };
    const total = this.n * COLUNAS;
    const fixo = this.c.encaixes[item.id];
    if (fixo?.[0]) {
      if (encaixe === 'flexivel') { if (fixo[1] && alcanca(fixo[0], fixo[1])) tentar(flexivel(fixo[0], fixo[1]), 0); }
      else if (encaixe === 'ponte') tentar(ponte(fixo[0].c), 0);
      else if (!daTrilha(fixo[0].l)) {
        const inverso = (fixo[1]?.c ?? Infinity) < fixo[0].c;
        tentar(fileira(fixo[0].l, inverso ? fixo[0].c - (pinos.length - 1) * passo : fixo[0].c, inverso), 0);
      }
    }
    if (!melhor && encaixe === 'fileira') {
      const doisLados = comp.pinos.length === 2 ? [false, true] : [false];
      for (let col = 1; col <= total; col++) for (const [i, l] of ['c', 'h', 'b', 'i', 'd', 'g', 'a', 'j'].entries()) for (const inv of doisLados) tentar(fileira(l, col, inv), col * 0.25 + i * 0.3);
    } else if (!melhor && encaixe === 'ponte') for (let col = 1; col <= total; col++) tentar(ponte(col), col * 0.25);
    else if (!melhor) {
      const [ra, rb] = [this.rede(item.id, pinos[0]!.id), this.rede(item.id, pinos[1]!.id)];
      const livres = [...this.porTira].filter(([t]) => !this.dono.has(t) && !/^[TB]/.test(t)).flatMap(([, fs]) => fs);
      const da = (r: number) => [...this.dono].filter(([, d]) => d === r).flatMap(([t]) => this.vagas(t));
      const [fa, fb] = [da(ra), da(rb)];
      const pares = (as: Furo[], bs: Furo[], extra: number) => {
        const porColuna = new Map<number, Furo[]>();
        for (const b of bs) { const lista = porColuna.get(b.c); if (lista) lista.push(b); else porColuna.set(b.c, [b]); }
        for (const a of as) for (let dc = -8; dc <= 8; dc++) for (const b of porColuna.get(a.c + dc) ?? []) {
          if (!alcanca(a, b)) continue;
          const d = dist(xy(a), xy(b)), torto = Math.min(Math.abs(xy(a).x - xy(b).x), Math.abs(xy(a).y - xy(b).y));
          // O corpo é desenhado na horizontal ou na vertical: só um pequeno desvio é aceito.
          if (torto > 0) continue;
          tentar(flexivel(a, b), extra + d * 0.3 + Math.min(a.c, b.c) * 0.1);
        }
      };
      pares(fa, fb, 0);
      if (!melhor) { pares(fa, livres, 0); pares(livres, fb, 0); }
      if (!melhor) for (let col = 1; col <= total; col++) for (const [i, l] of ['c', 'h', 'b', 'i', 'a', 'j', 'd', 'g'].entries()) tentar(flexivel({ l, c: col }, { l, c: col + 4 }), col * 0.25 + i * 0.3);
    }
    if (!melhor) throw new SemEspaco(`Não há espaço para ${item.ref} em ${this.n === 1 ? 'uma protoboard' : `${this.n} protoboards`}.`);
    const { o } = melhor as { o: Opcao };
    const pernas = o.pernas.map((p): Perna => ({ ...p, ...xy(p.furo) }));
    this.fixar(item.id, pernas, o.corpo, redondo);
    const nosBorne = bornes.map((p, i): Perna => ({ pino: p.id, furo: null, x: o.corpo.x + (o.corpo.w * (i + 1)) / (bornes.length + 1), y: o.corpo.y + (Y[pernas[0]!.furo!.l]! < 9 ? -0.5 : o.corpo.h + 0.5) }));
    this.pecas.push({ id: item.id, ref: item.ref, tipo: 'encaixada', corpo: o.corpo, pernas: [...pernas, ...nosBorne], componente: comp, item, pinosPara: null });
    this.terminais(item.id, nosBorne);
    const porPino = new Map<string, string[]>();
    for (const p of pernas) { const t = tiraDe(p.furo!); const l = porPino.get(p.pino); if (l) l.push(t); else porPino.set(p.pino, [t]); }
    for (const [pino, tiras] of porPino) { const r = this.rede(item.id, pino); if (r >= 0) this.nos[r]!.push({ tiras, terminal: null, livre: true }); }
  }

  /** Peças ligadas por fios, em fileiras acima e abaixo da protoboard. */
  private porFora(lista: { item: ItemProjeto; componente: Componente }[]) {
    const largura = this.n * (COLUNAS + VAO_ENTRE);
    const faixas = [{ lado: 'cima' as const, x: 0, base: -5, alto: 0 }, { lado: 'baixo' as const, x: 0, base: 24, alto: 0 }];
    for (const { item, componente } of lista) {
      const [w, h] = [componente.fisico!.corpoMm[0] / PASSO_MM, componente.fisico!.corpoMm[1] / PASSO_MM];
      const lw = Math.max(w, 3);
      let faixa = [...faixas].sort((a, b) => Math.abs(a.base) + a.x - Math.abs(b.base) - b.x).find((f) => f.x + lw <= largura || f.x === 0);
      if (!faixa) { faixa = faixas.reduce((a, b) => (a.x < b.x ? a : b)); const s = faixa.lado === 'cima' ? -1 : 1; faixa.base += s * (faixa.alto + 4); faixa.x = 0; faixa.alto = 0; }
      const y = faixa.lado === 'cima' ? faixa.base - h : faixa.base;
      const corpo = { x: faixa.x, y, w: lw, h };
      faixa.x += lw + 3; faixa.alto = Math.max(faixa.alto, h);
      // Os bornes de potência ficam na borda oposta à dos pinos de sinal, como na maioria dos módulos.
      const borda = [componente.pinos.filter((p) => p.tipo !== 'potencia'), componente.pinos.filter((p) => p.tipo === 'potencia')];
      if (!borda[0]!.length) borda.reverse();
      const perto = faixa.lado === 'cima' ? y + h : y, longe = faixa.lado === 'cima' ? y : y + h;
      const pernas = borda.flatMap((ps, b) => { const passo = Math.min(1.4, lw / ps.length); return ps.map((p, i): Perna => ({ pino: p.id, furo: null, x: corpo.x + lw / 2 + (i - (ps.length - 1) / 2) * passo, y: b ? longe : perto })); });
      this.pecas.push({ id: item.id, ref: item.ref, tipo: 'fora', corpo, pernas, componente, item, pinosPara: faixa.lado === 'cima' ? 'baixo' : 'cima' });
      this.terminais(item.id, pernas);
    }
  }

  private saidas(no: No): Extremo[] {
    if (no.terminal) return no.livre ? [no.terminal] : [];
    return no.tiras.flatMap((t) => this.vagas(t)).map((furo) => ({ furo, ponta: null, ...xy(furo) }));
  }

  private ligarRede(r: number) {
    const nos = [...this.nos[r]!];
    for (const t of this.trilhas.get(r) ?? []) if (this.porTira.get(t)!.some((f) => this.ocupados.has(chaveFuro(f)))) nos.push({ tiras: [t], terminal: null, livre: true });
    // Duas peças na mesma tira já estão ligadas.
    for (let i = 0; i < nos.length; i++) for (let j = nos.length - 1; j > i; j--) if (nos[i]!.tiras.some((t) => nos[j]!.tiras.includes(t))) { nos[i] = { ...nos[i]!, tiras: [...new Set([...nos[i]!.tiras, ...nos[j]!.tiras])] }; nos.splice(j, 1); j = nos.length; }
    if (nos.length < 2) return;
    const trilhas = this.trilhas.get(r);
    if (trilhas) for (const t of trilhas) if (!nos.some((x) => x.tiras.includes(t))) nos.push({ tiras: [t], terminal: null, livre: false });
    /** Trilhas ainda sem uso só entram se algum fio precisar delas. */
    const opcional = (x: No) => !x.livre && !x.terminal;
    const primeiro = (trilhas && nos.find((x) => x.tiras.some((t) => trilhas.includes(t)) && !opcional(x))) ?? nos.filter((x) => !opcional(x)).sort((a, b) => this.saidas(b).length - this.saidas(a).length)[0]!;
    const arvore = [primeiro];
    const faltam = new Set(nos.filter((x) => x !== primeiro && !opcional(x)));
    const reserva = new Set(nos.filter(opcional));
    const passar = (de: Extremo, para: Extremo) => {
      this.fios.push({ id: `fio-${this.fios.length + 1}`, rede: r, cor: this.corRede[r]!, de, para });
      for (const e of [de, para]) if (e.furo) { this.ocupados.add(chaveFuro(e.furo)); this.dono.set(tiraDe(e.furo), r); }
    };
    while (faltam.size) {
      const saidas = arvore.flatMap((x) => this.saidas(x).map((e) => ({ x, e })));
      if (saidas.length <= 1 && faltam.size > 1) {
        const origem = saidas[0]?.e ?? arvore[0]!.terminal ?? this.erro();
        if (!saidas.length) this.erro();
        const hub = this.novaTira(origem);
        arvore.push(hub);
        this.ligarNo(saidas[0]!.x, origem, hub, passar);
        continue;
      }
      let melhor: { d: number; de: Extremo; x: No; para: Extremo; y: No } | null = null;
      const ehTrilha = (e: Extremo) => !!trilhas && !!e.furo && trilhas.includes(tiraDe(e.furo));
      const alvos = [...faltam, ...reserva].flatMap((y) => this.saidasOuTrilha(y).map((p) => ({ y, p, t: ehTrilha(p), extra: reserva.has(y) ? 6 : 0 })));
      for (const { x, e } of saidas) {
        const daTrilha = ehTrilha(e);
        for (const { y, p, t, extra } of alvos) {
          // Uma trilha nova custa um fio a mais, mas encurta os próximos.
          let d = dist(e, p) + this.aperto(e) + this.aperto(p) + extra + (trilhas && !daTrilha && !t ? 40 : 0);
          if (melhor && d >= melhor.d) continue;
          if (this.sobreAPlaca(e, p)) d += 14;
          if (!melhor || d < melhor.d) melhor = { d, de: e, x, para: p, y };
        }
      }
      if (!melhor) this.erro();
      const m = melhor!;
      passar(m.de, m.para);
      if (m.x.terminal) m.x.livre = false;
      m.y.livre = !m.y.terminal;
      faltam.delete(m.y); reserva.delete(m.y); arvore.push(m.y);
    }
  }
  /** Fio que passaria por cima da placa encaixada. */
  private sobreAPlaca(a: Extremo, b: Extremo) {
    const k = this.pecas.find((p) => p.id === PLACA && p.tipo === 'encaixada')?.corpo;
    if (!k) return false;
    return [0.35, 0.5, 0.65].some((t) => { const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t; return x > k.x && x < k.x + k.w && y > k.y + 1 && y < k.y + k.h - 1; });
  }
  private saidasOuTrilha(no: No): Extremo[] { return no.terminal ? [no.terminal] : this.saidas(no); }
  private erro(): never { throw new SemEspaco(`Faltam furos livres em ${this.n === 1 ? 'uma protoboard' : `${this.n} protoboards`}.`); }
  private ligarNo(x: No, de: Extremo, hub: No, passar: (a: Extremo, b: Extremo) => void) {
    const para = this.saidas(hub).sort((a, b) => dist(a, de) - dist(b, de))[0]!;
    passar(de, para);
    if (x.terminal) x.livre = false;
  }
  /** Coluna vazia, perto do ponto, para derivar vários fios. */
  private novaTira(perto: Extremo): No {
    const t = [...this.porTira].filter(([k, fs]) => !/^[TB]/.test(k) && !this.dono.has(k) && fs.every((f) => this.aberto(f)))
      .map(([k, fs]) => ({ k, d: dist(xy(fs[2]!), perto) })).sort((a, b) => a.d - b.d)[0];
    if (!t) this.erro();
    return { tiras: [t!.k], terminal: null, livre: true };
  }
}

/** Distância que os terminais dobrados de um resistor ou diodo cobrem. */
export function alcanca(a: Furo, b: Furo): boolean {
  const [p, q] = [xy(a), xy(b)], d = dist(p, q);
  return d >= 3 && d <= 8 && (p.x === q.x || p.y === q.y);
}

/** Refaz o caminho elétrico furo a furo e compara com as ligações do projeto. Não usa nada do cálculo da montagem além do resultado. */
export function conferirMontagem(c: ConteudoProjeto, cat: BaseCatalogo, m: Montagem): string[] {
  const u = new Uniao(), falhas: string[] = [];
  const usados = new Map<string, string>();
  const ocupar = (f: Furo, quem: string) => {
    const k = chaveFuro(f);
    if (!furoExiste(f, m.protoboards)) falhas.push(`${quem} usa o furo inexistente ${k}`);
    if (usados.has(k)) falhas.push(`${quem} e ${usados.get(k)} usam o furo ${nomeFuro(f)}`);
    usados.set(k, quem);
  };
  const no = (e: Extremo) => (e.furo ? `t:${tiraDe(e.furo)}` : chavePonta(e.ponta!));
  for (const p of m.pecas) for (const q of p.pernas) if (q.furo) { ocupar(q.furo, p.ref); u.unir(chavePonta({ item: p.id, pino: q.pino }), `t:${tiraDe(q.furo)}`); }
  const porTerminal = new Map<string, number>();
  for (const f of m.fios) {
    for (const e of [f.de, f.para]) { if (e.furo) ocupar(e.furo, f.id); else { const k = chavePonta(e.ponta!); porTerminal.set(k, (porTerminal.get(k) ?? 0) + 1); } }
    u.unir(no(f.de), no(f.para));
  }
  for (const [k, n] of porTerminal) if (n > 1) falhas.push(`${n} fios no mesmo pino ${k.replace('\n', '.')}`);
  const placa = cat.placas.find((x) => x.id === c.placaId);
  const interno = new Map<string, string>();
  for (const p of placa?.pinos ?? []) { const g = grupoInterno(p), k = chavePonta({ item: PLACA, pino: p.id }); if (interno.has(g)) u.unir(k, interno.get(g)!); else interno.set(g, k); }

  const redes = calcularRedes(c, cat), raizes = new Map<string, number>();
  const montados = new Set(m.pecas.flatMap((p) => p.pernas.map((q) => chavePonta({ item: p.id, pino: q.pino }))));
  redes.forEach((r, i) => {
    const pontas = r.pontas.filter((p) => montados.has(chavePonta(p)));
    if (!pontas.length) return;
    const raiz = u.raiz(chavePonta(pontas[0]!));
    if (pontas.some((p) => u.raiz(chavePonta(p)) !== raiz)) falhas.push(`a rede ${r.nome} ficou interrompida`);
    if (raizes.has(raiz)) falhas.push(`as redes ${r.nome} e ${redes[raizes.get(raiz)!]!.nome} ficaram unidas`);
    raizes.set(raiz, i);
  });
  // Pinos sem ligação no projeto não podem encostar em nenhuma rede.
  const emRede = new Set(redes.flatMap((r) => r.pontas.map(chavePonta)));
  for (const k of montados) if (!emRede.has(k)) {
    const [item, pino] = k.split('\n') as [string, string];
    const i = raizes.get(u.raiz(k));
    const q = item === PLACA ? placa?.pinos.find((x) => x.id === pino) : undefined;
    const irmao = q && redes[i ?? -1]?.pontas.some((p) => p.item === PLACA && grupoInterno(placa!.pinos.find((x) => x.id === p.pino)!) === grupoInterno(q));
    if (i !== undefined && !irmao) falhas.push(`${item}.${pino} não tem ligação no projeto, mas tocou na rede ${redes[i]!.nome}`);
  }
  return falhas;
}

/** Região com peças e fios, para enquadrar a vista sem as colunas vazias. */
export function areaUtil(m: Montagem): { x: number; y: number; w: number; h: number } {
  const xs = [...m.pecas.flatMap((p) => [p.corpo.x, p.corpo.x + p.corpo.w, ...p.pernas.map((q) => q.x)]), ...m.fios.flatMap((f) => [f.de.x, f.para.x])];
  const ys = m.pecas.flatMap((p) => [p.corpo.y, p.corpo.y + p.corpo.h]);
  const [x1, y1, x2, y2] = [Math.min(...xs) - 1.5, Math.min(-1, ...ys), Math.max(...xs) + 1.5, Math.max(20, ...ys)];
  return { x: x1, y: y1, w: Math.max(28, x2 - x1), h: y2 - y1 };
}

/** Encaixes atuais, para que mover uma peça não mude as outras de lugar. */
export const encaixesDe = (m: Montagem): Encaixes => Object.fromEntries(m.pecas.filter((p) => p.tipo === 'encaixada' && p.item).map((p) => [p.id, p.pernas.flatMap((q) => (q.furo ? [q.furo] : [])).slice(0, 2)]));

/** Move uma peça. Devolve o motivo se ela não couber no novo lugar. */
export function moverPeca(c: ConteudoProjeto, cat: BaseCatalogo, m: Montagem, id: string, dc: number, dy: number): { conteudo: ConteudoProjeto } | { motivo: string } {
  const peca = m.pecas.find((p) => p.id === id);
  if (!peca?.item || peca.tipo === 'fora') return { motivo: 'Esta peça não fica na protoboard.' };
  const atuais = encaixesDe(m);
  const novos = atuais[id]!.map((f): Furo | null => { const l = LINHAS.find((x) => Y[x] === Y[f.l]! + (peca.componente!.fisico!.encaixe === 'ponte' ? 0 : dy)); const g = l ? { l, c: f.c + dc } : null; return g && furoExiste(g, m.protoboards) ? g : null; });
  if (novos.some((f) => !f)) return { motivo: `${peca.ref} não cabe nesse lugar.` };
  // A peça movida entra primeiro; as demais só mudam se ela ocupar o lugar delas.
  const conteudo = { ...c, encaixes: { ...atuais, [id]: novos as Furo[] } };
  const r = montarProtoboard(conteudo, cat);
  if (!r.ok) return { motivo: r.motivo };
  const outras = Object.entries(encaixesDe(r.montagem)).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(k === id ? novos : atuais[k]));
  if (outras.length) return { motivo: `${peca.ref} não cabe nesse lugar: os furos estão ocupados ou pertencem a outra rede.` };
  return { conteudo };
}

export interface PassoMontagem { titulo: string; detalhes: string[]; pecas: string[]; fios: string[] }

const lista = (x: string[]) => (x.length < 2 ? x.join('') : `${x.slice(0, -1).join(', ')} e ${x.at(-1)}`);

export function passosMontagem(m: Montagem): PassoMontagem[] {
  const nomePino = (item: string, pino: string) => {
    const p = m.pecas.find((x) => x.id === item)!;
    const q = item === PLACA ? m.placa!.pinos.find((x) => x.id === pino)! : null;
    return `${p.ref}.${q ? nomePinoPlaca(m.placa!, q) : pino}`;
  };
  const extremo = (e: Extremo) => (e.furo ? nomeFuro(e.furo) : nomePino(e.ponta!.item, e.ponta!.pino));
  const passos: PassoMontagem[] = [{ titulo: m.protoboards === 1 ? 'Separe uma protoboard de 830 pontos' : `Junte ${m.protoboards} protoboards de 830 pontos, lado a lado`, detalhes: ['Deixe o circuito sem alimentação até o fim da montagem.', 'A coluna 1 fica à esquerda e a linha a, em cima.'], pecas: [], fios: [] }];
  const ordem = [...m.pecas].sort((a, b) => Number(b.id === PLACA) - Number(a.id === PLACA) || Number(a.tipo === 'fora') - Number(b.tipo === 'fora'));
  for (const p of ordem) {
    const nome = p.id === PLACA ? m.placa!.nome : `${p.ref}, ${p.componente!.nome}`;
    if (p.tipo === 'fora') passos.push({ titulo: `Posicione ${nome} ao lado da protoboard`, detalhes: ['As ligações são feitas com fios.'], pecas: [p.id], fios: [] });
    else if (p.id === PLACA) {
      const [a, b] = [p.pernas[0]!, p.pernas.at(-1)!];
      passos.push({ titulo: `Encaixe a placa ${nome}`, detalhes: [`Pino ${m.placa!.pinos.find((x) => x.id === a.pino)!.rotulo} em ${nomeFuro(a.furo!)} e pino ${m.placa!.pinos.find((x) => x.id === b.pino)!.rotulo} em ${nomeFuro(b.furo!)}.`, 'O conector USB fica voltado para a esquerda.'], pecas: [p.id], fios: [] });
    } else {
      const furos = new Map<string, string[]>();
      for (const q of p.pernas) if (q.furo) { const l = furos.get(q.pino); if (l) l.push(nomeFuro(q.furo)); else furos.set(q.pino, [nomeFuro(q.furo)]); }
      const valor = p.item!.parametros.valor ?? p.componente!.parametros.find((x) => x.id === 'valor')?.padrao;
      passos.push({ titulo: `Encaixe ${nome}${valor ? ` de ${valor}` : ''}`, detalhes: [[...furos].map(([pino, f]) => `${pino} em ${lista(f)}`).join('; ') + '.'], pecas: [p.id], fios: [] });
    }
  }
  const grupos: [string, (r: Rede) => boolean][] = [['GND', (r) => r.sinal === 'gnd'], ['alimentação', (r) => r.sinal === 'alimentacao'], ['sinais', (r) => r.sinal !== 'gnd' && r.sinal !== 'alimentacao']];
  for (const [nome, serve] of grupos) {
    const fios = m.fios.filter((f) => serve(m.redes[f.rede]!));
    if (fios.length) passos.push({ titulo: `Ligue os fios de ${nome}`, detalhes: fios.map((f) => `Fio ${f.cor}: ${extremo(f.de)} até ${extremo(f.para)}`), pecas: [], fios: fios.map((f) => f.id) });
  }
  passos.push({ titulo: 'Confira antes de energizar', detalhes: ['Compare cada fio com esta lista.', 'Com o multímetro em continuidade, confirme que não há curto entre + e −.', 'Peça a revisão do professor antes de ligar o USB ou a fonte.'], pecas: [], fios: [] });
  return passos;
}
