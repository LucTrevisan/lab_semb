import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { calcularRedes, conteudoVazio, detalharLigacoes, montarProtoboard, PLACA, type BaseCatalogo, type ConteudoProjeto, type ItemProjeto, type Ponta as PontaProjeto } from '@openlab/core';
import { HEX_FIO } from '../diagrama/cores.ts';
import type { Marca } from '../montagem/cena.ts';
import type { Ancora } from '../montagem/componentes.ts';
import { Molde } from '../montagem/estudio.ts';
import { Palco } from '../montagem/palco.ts';
import { construirPeca } from '../montagem/peca3d.ts';
import { mat } from '../montagem/pecinhas.ts';
import { apararAbaixo } from '../montagem/placa3d.ts';
import { Ocupacao, tracarFio, type P3 } from '../montagem/rota.ts';
import { CAIXAS, ENTRE_RODAS, ladosDoCarrinho, PARTIDA, PISTA, RAIO_RODA, type Pose } from './movimento.ts';

// Unidade: um passo de 2,54 mm. No carrinho, a frente aponta para +z e a esquerda fica em -x.
const M = 1000 / 2.54, RODA = RAIO_RODA * M, LARGURA = 48, ESP = 1.2, SOQUETE = 3;
interface Parte { id: string; ref: string; nome: string; no: TransformNode; y: number; topo: number }
interface Modelo { no: TransformNode; w: number; d: number; topo: number; pontas: Map<string, Ancora> }

/** Carrinho montado com as peças do projeto, sobre a bancada ou em uma pista. */
export class CenaCarro {
  private palco: Palco; private raiz: TransformNode; private rodas: TransformNode[] = []; private partes: Parte[] = []; private fios: TransformNode[] = [];
  private topo = 0; private comprimento = 0; private pista: boolean; private aberto = 0; private alvoAberto = 0; private pose: Pose; private espaco = new Ocupacao(); private cruzam: string[] = [];
  seguir = true;

  constructor(canvas: HTMLCanvasElement, cat: BaseCatalogo, c: ConteudoProjeto, { pista = false, aoTocar, aoMarcar }: { pista?: boolean; aoTocar?: (id: string | null) => void; aoMarcar?: (m: Marca[]) => void } = {}) {
    this.pista = pista; this.pose = pista ? PARTIDA : { x: 0, z: 0, rumo: 0 };
    this.palco = new Palco(canvas, new Vector3(0, 12, 0), pista ? 235 : 175);
    const { camera, scene, acervo } = this.palco;
    camera.maxZ = 3000; camera.lowerRadiusLimit = 40; camera.upperRadiusLimit = pista ? 1100 : 420; camera.upperBetaLimit = 1.48;
    this.raiz = new TransformNode('carrinho', scene);
    this.montar(cat, c);
    this.palco.comSombra(this.raiz.getChildMeshes());
    if (pista) this.chao(); else this.palco.bancada(0, 0, 0, 130, this.comprimento + 50);
    this.olhar('livre'); this.posicionar();
    this.palco.aoAvancar = (dt) => {
      if (Math.abs(this.alvoAberto - this.aberto) < 0.004) return false;
      this.aberto += (this.alvoAberto - this.aberto) * Math.min(1, dt * 8); if (Math.abs(this.alvoAberto - this.aberto) < 0.004) this.aberto = this.alvoAberto;
      this.levantar(); return true;
    };
    this.palco.aoDesenhar = () => aoMarcar?.(this.marcas());
    if (aoTocar) scene.onPointerObservable.add((e) => { if (e.type !== 32) return; let n = scene.pick(scene.pointerX, scene.pointerY)?.pickedMesh?.parent as TransformNode | null; while (n && !(n.metadata as { peca?: string } | null)?.peca) n = n.parent as TransformNode | null; aoTocar((n?.metadata as { peca: string } | null)?.peca ?? null); });
    acervo.scene.onReadyObservable.addOnce(() => this.palco.acordar(30));
  }

  /** Modelo da peça com o centro na origem. As que têm pinos para baixo ganham barras fêmeas, com um furo extra por pino para o fio. */
  private modelo(cat: BaseCatalogo, item: ItemProjeto | null, placaId: string | null): Modelo | null {
    const r = montarProtoboard({ ...conteudoVazio('peça'), placaId: item ? null : placaId, itens: item ? [item] : [] }, cat), p = r.ok ? r.montagem.pecas[0] : undefined;
    if (!r.ok || !p) return null;
    const b = new Molde(this.palco.acervo), fora = p.tipo === 'fora', cx = p.corpo.x + p.corpo.w / 2, cz = -(p.corpo.y + p.corpo.h / 2), y = fora ? 0 : SOQUETE;
    const { ancoras, topo } = construirPeca(b, r.montagem, p, 0), corpo = b.concluir('corpo'), no = new TransformNode(p.ref || 'placa', this.palco.scene);
    if (!fora) apararAbaixo(corpo, -SOQUETE + 0.2);
    corpo.position.set(-cx, y, -cz); corpo.parent = no;
    const pontas = new Map<string, Ancora>([...ancoras].map(([k, a]) => [k, { ...a, p: [a.p[0] - cx, a.p[1] + y, a.p[2] - cz] }]));
    if (!fora) {
      const s = new Molde(this.palco.acervo), filas = new Map<string, { x1: number; x2: number; z: number; f: number }>();
      for (const q of p.pernas) {
        const x = q.x - cx, z = -q.y - cz, f = z < -0.2 ? -1 : 1, k = z.toFixed(1), l = filas.get(k) ?? { x1: x, x2: x, z, f };
        l.x1 = Math.min(l.x1, x); l.x2 = Math.max(l.x2, x); filas.set(k, l);
        // O corpo pode avançar sobre os pinos: o furo do fio fica logo depois dele.
        const zf = f * Math.max(Math.abs(z) + 1, p.corpo.h / 2 + 0.7);
        if (!pontas.has(q.pino)) pontas.set(q.pino, { p: [x, SOQUETE, zf], dir: [0, 1, 0], tipo: 'pino' });
        s.cilindro(mat.lata(s), x, SOQUETE, zf, 0.42, 0.012);
      }
      for (const l of filas.values()) { const fim = l.f * Math.max(Math.abs(l.z) + 1, p.corpo.h / 2 + 0.7) + l.f * 0.5, ini = l.z - l.f * 0.5; s.bloco(mat.preto(s), (l.x1 + l.x2) / 2, 0, (ini + fim) / 2, l.x2 - l.x1 + 1, SOQUETE, Math.abs(fim - ini), { chanfro: 0.04 }); }
      s.concluir('barras').parent = no;
    }
    const { min, max } = no.getHierarchyBoundingVectors(true);
    return { no, w: max.x - min.x, d: max.z - min.z, topo: topo + y, pontas };
  }

  private montar(cat: BaseCatalogo, c: ConteudoProjeto) {
    const { acervo } = this.palco, lados = ladosDoCarrinho(c, cat)!, base = RODA + 4.6;
    this.topo = base + ESP;
    const pontas = new Map<string, { p: Vector3; dir: Vector3; tipo: Ancora['tipo'] }>(), nome = (id: string) => cat.componentes.find((x) => x.id === id)?.nome ?? id;
    const guardar = (id: string, m: Modelo) => { m.no.computeWorldMatrix(true); for (const [pino, a] of m.pontas) pontas.set(`${id} ${pino}`, { p: Vector3.TransformCoordinates(new Vector3(...a.p), m.no.getWorldMatrix()), dir: Vector3.TransformNormal(new Vector3(...a.dir), m.no.getWorldMatrix()), tipo: a.tipo }); };

    // De trás para a frente: energia, potência, controle e o restante.
    const ordem = (i: ItemProjeto) => { const x = cat.componentes.find((k) => k.id === i.componenteId); return x?.categoria === 'alimentacao' ? 0 : x?.id === 'l298n' ? 1 : x?.id === 'hc-sr04' ? 4 : 3; };
    const soltos = c.itens.filter((i) => i.id !== lados.esquerda && i.id !== lados.direita).sort((a, b) => ordem(a) - ordem(b));
    const lista: { item: ItemProjeto | null; k: number }[] = soltos.map((item) => ({ item, k: ordem(item) }));
    lista.splice(lista.filter((x) => x.k < 2).length, 0, { item: null, k: 2 });
    const filas: { id: string; ref: string; nome: string; m: Modelo; w: number; d: number }[][] = [];
    let anterior = -1;
    for (const { item, k } of lista) {
      const m = this.modelo(cat, item, c.placaId); if (!m) continue;
      const vira = m.w > LARGURA - 2 && m.d <= LARGURA - 2; if (vira) m.no.rotation.y = Math.PI / 2;
      const x = { id: item?.id ?? PLACA, ref: item?.ref ?? '', nome: item ? nome(item.componenteId) : cat.placas.find((p) => p.id === c.placaId)?.nome ?? '', m, w: vira ? m.d : m.w, d: vira ? m.w : m.d }, fila = filas.at(-1);
      // As peças pequenas dividem a mesma fileira.
      if (fila && k === anterior && k >= 3 && fila.reduce((s, q) => s + q.w + 2, x.w) <= LARGURA - 3) fila.push(x); else filas.push([x]);
      anterior = k;
    }
    const VAO = 3.5, fundos = filas.map((f) => Math.max(...f.map((x) => x.d))), soma = fundos.reduce((s, d) => s + d + VAO, VAO), L = this.comprimento = Math.max(82, soma), folga = (L - soma) / (filas.length + 1);
    let z = -L / 2 + VAO + folga;
    filas.forEach((f, i) => {
      const total = f.reduce((s, x) => s + x.w + 2, -2); let x = -total / 2;
      for (const q of f) { q.m.no.position.set(x + q.w / 2, this.topo, z + fundos[i]! / 2); x += q.w + 2; q.m.no.parent = this.raiz; q.m.no.metadata = { peca: q.id }; this.partes.push({ id: q.id, ref: q.ref, nome: q.nome, no: q.m.no, y: this.topo, topo: q.m.topo }); guardar(q.id, q.m); }
      z += fundos[i]! + VAO + folga;
    });

    // Chapa, apoio da frente, motores e rodas.
    const b = new Molde(acervo), chapa = acervo.material('brilhante', '#e7ecee'), cinza = acervo.material('plastico', '#59646a');
    b.bloco(chapa, 0, base, 0, LARGURA, ESP, L, { r: 7, chanfro: 0.12, fundo: true });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.cilindro(mat.lata(b), sx * (LARGURA / 2 - 3.5), this.topo, sz * (L / 2 - 3.5), 2, 0.35, 0.08);
    const zr = L / 2 - 11; b.cilindro(cinza, 0, 6.6, zr, 9, base - 6.6, 0.1, true); b.cupula(cinza, 0, 3.6, zr, 8.6, 3.2);
    b.em(0, 3.7, zr, 0, () => { b.cupula(mat.lata(b), 0, 0, 0, 7.4, 3.7); b.em(0, 0, 0, 0, () => b.cupula(mat.lata(b), 0, 0, 0, 7.4, 3.7), 180); });
    const zm = -L / 2 + 22, eixo = (ENTRE_RODAS * M) / 2, furos = new Map<string, P3>();
    for (const [i, id] of [lados.esquerda, lados.direita].entries()) {
      const s = i ? 1 : -1, item = c.itens.find((x) => x.id === id)!, m = this.modelo(cat, item, null);
      if (m) {
        // O corpo do motor aponta para trás e o eixo sai para o lado de fora.
        m.no.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2; m.no.parent = this.raiz; m.no.metadata = { peca: id }; m.no.computeWorldMatrix(true);
        const giro = m.no.getChildTransformNodes().find((q) => q.name === 'giro'), a = giro ? (giro.computeWorldMatrix(true), giro.getAbsolutePosition()) : Vector3.Zero();
        const { min, max } = m.no.getHierarchyBoundingVectors(true);
        m.no.position.set(s * (LARGURA / 2 - 1) - (s > 0 ? max.x - 2 : min.x + 2), RODA - a.y, zm - a.z);
        giro?.setEnabled(false);
        this.partes.push({ id, ref: item.ref, nome: nome(item.componenteId), no: m.no, y: m.no.position.y, topo: 8 }); guardar(id, m);
        const terminais = [...m.pontas.keys()];
        terminais.forEach((pino, k) => { const t = pontas.get(`${id} ${pino}`)!.p, f: P3 = [s * (LARGURA / 2 - 9 - k * 2.2), this.topo, Math.max(-L / 2 + 5, Math.min(L / 2 - 5, t.z))]; furos.set(`${id} ${pino}`, f); b.cilindro(mat.preto(b), f[0], this.topo, f[2], 1.5, 0.3, 0.08); });
      }
      const r = new Molde(acervo), pneu = acervo.material('fosco', '#1b1e20'), aro = acervo.material('plastico', '#efb41c'), W = 9.6;
      r.em(-W / 2, 0, 0, 0, () => {
        r.torno(pneu, 0, 0, [[0, RODA * 0.74], [0.3, RODA * 0.95], [1, RODA], [W - 1, RODA], [W - 0.3, RODA * 0.95], [W, RODA * 0.74]]);
        for (const y of [0.35, W - 0.75]) { r.torno(aro, 0, 0, [[y, RODA * 0.74], [y + 0.4, RODA * 0.72]], false); r.cilindro(aro, 0, y, 0, RODA * 0.5, 0.75, 0.08, true); }
        for (let k = 0; k < 24; k++) r.em(0, 0, 0, k * 15, () => r.bloco(pneu, 0, 0.8, RODA - 0.1, 1.3, W - 1.6, 0.55, { chanfro: 0.1 }));
        for (let k = 0; k < 5; k++) r.em(0, 0, 0, k * 72, () => { for (const y of [-0.02, W - 0.32]) r.bloco(acervo.material('fosco', '#8a6a12'), 0, y + (y < 0 ? 0 : 0.36), RODA * 0.48, 2.2, 0.02, 4.4, { r: 1 }); });
      }, 0, -90);
      const no = r.concluir('roda'); no.parent = this.raiz; no.position.set(s * eixo, RODA, zm); no.metadata = { peca: id }; this.rodas.push(no);
    }
    b.concluir('chassi').parent = this.raiz;

    // Fios por cima da chapa, desviando das peças.
    this.espaco.piso(-LARGURA / 2, LARGURA / 2, -L / 2, L / 2, this.topo);
    for (const p of this.partes) if (p.y === this.topo) for (const q of p.no.getChildMeshes() as Mesh[]) {
      const v = q.getVerticesData('position'), i = q.getIndices(); if (!v || !i) continue;
      const w = q.computeWorldMatrix(true), t = new Vector3(), o = new Array<number>(v.length);
      for (let k = 0; k < v.length; k += 3) { Vector3.TransformCoordinatesFromFloatsToRef(v[k]!, v[k + 1]!, v[k + 2]!, w, t); o[k] = t.x; o[k + 1] = t.y; o[k + 2] = t.z; }
      this.espaco.malha(o, i);
    }
    const ponta = (q: PontaProjeto): { p: P3; dir: P3 } | null => {
      const k = `${q.item} ${q.pino}`, f = furos.get(k); if (f) return { p: [f[0], f[1] + 0.3, f[2]], dir: [0, 1, 0] };
      const a = pontas.get(k); return a ? { p: [a.p.x, a.p.y, a.p.z], dir: [a.dir.x, a.dir.y, a.dir.z] } : null;
    };
    const ligacoes = detalharLigacoes(c, calcularRedes(c, cat)).flatMap((l) => { const [de, para] = [ponta(l.ligacao.de), ponta(l.ligacao.para)]; return de && para ? [{ l, de, para, d: Math.hypot(de.p[0] - para.p[0], de.p[2] - para.p[2]) }] : []; }).sort((a, q) => a.d - q.d);
    ligacoes.forEach(({ l, de, para }, i) => {
      const f = new Molde(acervo), capa = acervo.material('silicone', HEX_FIO[l.cor]), curva = tracarFio(de, para, this.espaco, this.topo, i % 2 ? 1 : 0.55);
      if (curva.some((q) => Math.min(...[de.p, para.p].map((e) => Math.hypot(q[0] - e[0], q[1] - e[1], q[2] - e[2]))) > 1.6 && this.espaco.ocupado(q))) this.cruzam.push(l.ligacao.id);
      f.tubo(capa, curva.map((q) => [...q]), 0.3, 8);
      for (const q of [l.ligacao.de, l.ligacao.para]) { const k = `${q.item} ${q.pino}`, h = furos.get(k), t = pontas.get(k); if (h && t) f.tubo(capa, [[h[0], h[1], h[2]], [h[0], base - 1.5, h[2]], [t.p.x, t.p.y, t.p.z]], 0.3, 6); }
      const no = f.concluir(`Fio ${l.ligacao.id}`); no.parent = this.raiz; this.fios.push(no);
    });

  }

  /** Piso com a área de partida. As caixas têm sombra pintada, para a sombra do carrinho continuar nítida. */
  private chao() {
    const { acervo } = this.palco, W = PISTA.w * M, D = PISTA.d * M, b = new Molde(acervo);
    const piso = acervo.pintado('pista', W, D, 2, (t) => {
      t.fundo('#c9d3d8', 0.85);
      const passo = 0.1 * M; for (let u = passo; u < W / 2; u += passo) for (const s of [-1, 1]) t.ret(s * u, 0, 0.7, D, 'rgba(40,66,84,0.16)', 0, 0.85); for (let v = passo; v < D / 2; v += passo) for (const s of [-1, 1]) t.ret(0, s * v, W, 0.7, 'rgba(40,66,84,0.16)', 0, 0.85);
      for (const c of CAIXAS) for (let k = 0; k < 6; k++) t.ret(c.x * M + 5, c.z * M + 4, c.w * M + 14 - k * 3, c.d * M + 14 - k * 3, 'rgba(20,34,46,0.09)', 0, 0.85);
      const x = PARTIDA.x * M, z = PARTIDA.z * M, w = 104, d = 116; for (const s of [-1, 1]) { t.ret(x + s * w / 2, z, 3, d, '#14294b', 0, 0.7); t.ret(x, z + s * d / 2, w + 3, 3, '#14294b', 0, 0.7); }
      t.texto(x, z - d / 2 - 13, 'PARTIDA', 11, { cor: '#14294b' });
    });
    b.face(piso, 0, 0, 0, W, D);
    const borda = acervo.material('fosco', '#e9eef0'); for (const s of [-1, 1]) { b.bloco(borda, s * (W / 2 + 5), 0, 0, 10, 24, D + 20, { chanfro: 0.8 }); b.bloco(borda, 0, 0, s * (D / 2 + 5), W, 24, 10, { chanfro: 0.8 }); }
    b.face(acervo.material('fosco', '#8b9aa3'), 0, -0.4, 0, 4000, 4000);
    for (const c of CAIXAS) { b.bloco(acervo.material('plastico', c.cor), c.x * M, 0, c.z * M, c.w * M, c.h * M, c.d * M, { r: 3, chanfro: 1.2 }); b.bloco(borda, c.x * M, c.h * M, c.z * M, c.w * M - 12, 0.3, c.d * M - 12, { r: 2 }); }
    for (const q of b.concluir('pista').getChildMeshes()) { q.receiveShadows = true; q.isPickable = false; }
  }

  private posicionar() {
    this.raiz.position.set(this.pose.x * M, 0, this.pose.z * M); this.raiz.rotation.y = this.pose.rumo;
    if (this.pista && this.seguir) this.palco.camera.target.set(this.raiz.position.x, 12, this.raiz.position.z);
    this.palco.sombrear(); this.palco.acordar(4);
  }
  /** Leva o carrinho para a pose e gira as rodas pelos ângulos dados, em radianos. */
  mover(p: Pose, giroEsquerda: number, giroDireita: number) { this.pose = p; this.rodas[0]!.rotation.x += giroEsquerda; this.rodas[1]!.rotation.x += giroDireita; this.posicionar(); }
  private levantar() { this.partes.forEach((p, i) => { p.no.position.y = p.y + (p.y === this.topo ? 14 + (i % 3) * 7 : -0) * this.aberto; }); for (const f of this.fios) f.setEnabled(this.aberto < 0.02); }
  separar(sim: boolean, animar: boolean) { this.alvoAberto = sim ? 1 : 0; if (!animar) { this.aberto = this.alvoAberto; this.levantar(); this.palco.sombrear(); } this.palco.acordar(20); }
  olhar(de: 'livre' | 'cima') {
    const { camera } = this.palco; camera.setTarget(new Vector3(this.raiz.position.x, 12, this.raiz.position.z));
    camera.alpha = de === 'cima' ? -Math.PI / 2 : -Math.PI / 2 - 0.42; camera.beta = de === 'cima' ? 0.001 : this.pista ? 0.98 : 0.9;
    const proporcao = Math.min(1, (this.palco.canvas.clientWidth / Math.max(1, this.palco.canvas.clientHeight)) * 0.75); camera.radius = (this.pista ? (de === 'cima' ? 620 : 300) : 185) / proporcao; this.palco.acordar(10);
  }
  private marcas(): Marca[] { return this.partes.flatMap((p) => { const q = this.palco.projetar(p.no.getAbsolutePosition().add(new Vector3(0, p.topo, 0))); return q.atras ? [] : [{ id: p.id, ref: p.ref, nome: p.nome, x: q.x, y: q.y }]; }); }
  girar(graus: number) { this.palco.camera.alpha += (graus * Math.PI) / 180; this.palco.acordar(10); }
  girarSozinho(sim: boolean) { this.palco.girando = sim; this.palco.acordar(10); }
  aproximar(f: number) { const { camera } = this.palco; camera.radius = Math.min(camera.upperRadiusLimit!, Math.max(camera.lowerRadiusLimit!, camera.radius * f)); this.palco.acordar(10); }
  fotografar() { return this.palco.fotografar(); }
  fechar() { this.palco.fechar(); }
  /** Para os testes. */
  medir() { return { pose: this.pose, roda: this.rodas.map((r) => r.rotation.x), partes: this.partes.map((p) => p.id), fios: this.fios.length, cruzam: this.cruzam, malhas: this.palco.scene.getActiveMeshes().length, aberto: this.aberto }; }
}
