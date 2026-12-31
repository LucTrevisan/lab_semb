import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { CreateTube } from '@babylonjs/core/Meshes/Builders/tubeBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import '@babylonjs/core/Rendering/edgesRenderer';
import { itensPorFios, montarProtoboard, PASSO_MM, PLACA, POSTE, type BaseCatalogo, type ConteudoProjeto, type Gabinete, type Montagem, type PecaMontada } from '@openlab/core';
import { HEX_FIO } from '../diagrama/cores.ts';
import type { Ancora } from '../montagem/componentes.ts';
import { Molde } from '../montagem/estudio.ts';
import { ALFA, Palco } from '../montagem/palco.ts';
import { construirPeca } from '../montagem/peca3d.ts';
import { mat, MM } from '../montagem/pecinhas.ts';
import { apararAbaixo, modeloDoItem, montarPlaca3d, type PlacaPronta } from '../montagem/placa3d.ts';
import { protoboard3d } from '../montagem/protoboard3d.ts';
import { Ocupacao, tracarFio } from '../montagem/rota.ts';
import type { PlacaCalculada } from '../pcb/usePcb.ts';
import type { Malha } from './solido.ts';

export type Modo = 'fechado' | 'aberto' | 'lado' | 'dentro' | 'raiox' | 'desmontado';
export interface EstadoCaixa { modo: Modo; pecas: boolean; etiquetas: boolean; animar: boolean }
export const COR_BASE = '#d9dfe2', COR_TAMPA = '#2467b8';

/** Pose da caixa. Medidas em milímetros; "lado" e "explosao" vão de 0 a 1. */
interface Pose { subida: number; lado: number; explosao: number; alfaBase: number; alfaTampa: number; parafuso: number }
/** Parte que se move. "sobe" é quanto ela se afasta ao desmontar, em mm. */
interface Movel { no: TransformNode; y: number; sobe: number; entra: number }
interface PontaCabo { no: TransformNode; p: Vector3; dir: Vector3; /** Capa do terminal, que some junto com o cabo. */ capa?: TransformNode }
interface Cabo { malha: Mesh; de: PontaCabo; para: PontaCabo; repouso: Vector3[] | null; daTampa: boolean; entra: number; antes: string }
const PONTOS = 43, suave = (t: number) => { const x = Math.min(1, Math.max(0, t)); return 1 - (1 - x) ** 3; };

/** Gabinete com a montagem real dentro. O projeto está em milímetros, com z para cima; a cena usa passos de 2,54 mm, com y para cima. */
export class CenaGabinete {
  private palco: Palco; private raiz: TransformNode | null = null; private tampa: TransformNode | null = null; private placa: PlacaPronta | null = null;
  private moveis: Movel[] = []; private cabos: Cabo[] = []; private etiquetas: Mesh[] = []; private conteudo: TransformNode[] = []; private parafusos: TransformNode[] = [];
  private plasticos: { base: PBRMaterial; tampa: PBRMaterial } | null = null; private cascas: Mesh[] = [];
  private estado: EstadoCaixa = { modo: 'aberto', pecas: true, etiquetas: true, animar: false }; private tamanho = { x: 0, y: 0, z: 0 };
  private pose: Pose = { subida: 0, lado: 0, explosao: 0, alfaBase: 1, alfaTampa: 1, parafuso: 0 }; private camera: { alvo: Vector3; raio: number; beta: number } | null = null;
  /** Segundos desde o início da animação de montagem. */
  private tempo = Infinity; private fim = 0; private mesa = '';

  constructor(canvas: HTMLCanvasElement) {
    this.palco = new Palco(canvas, Vector3.Zero(), 60); this.palco.camera.lowerRadiusLimit = 8;
    this.palco.aoAvancar = (dt) => this.avancar(dt);
    this.palco.camera.onViewMatrixChangedObservable.add(() => this.escalarEtiquetas());
    // O usuário assume a câmera quando toca na cena.
    for (const t of ['pointerdown', 'wheel', 'keydown'] as const) canvas.addEventListener(t, () => { this.camera = null; }, { passive: true });
  }

  mostrar(g: Omit<Gabinete, 'base' | 'tampa'>, base: Malha, tampa: Malha, projeto: { c: ConteudoProjeto; cat: BaseCatalogo; placa: PlacaCalculada | null }) {
    const primeira = !this.raiz, outra = this.tamanho.x !== g.externo.x || this.tamanho.y !== g.externo.y || this.tamanho.z !== g.externo.z, { scene } = this.palco;
    this.placa?.descartar(); this.placa = null; for (const e of this.etiquetas) e.material?.dispose(false, true); this.raiz?.dispose(false, false);
    this.moveis = []; this.cabos = []; this.etiquetas = []; this.conteudo = []; this.parafusos = []; this.cascas = [];
    this.tamanho = g.externo;
    this.raiz = new TransformNode('gabinete', scene); this.raiz.position.set((-g.externo.x / 2) * MM, 0, (-g.externo.y / 2) * MM);
    this.tampa = new TransformNode('tampa', scene); this.tampa.parent = this.raiz;
    this.plasticos ??= { base: this.plastico('base', COR_BASE), tampa: this.plastico('tampa', COR_TAMPA) };
    this.casca('base', base, this.plasticos.base, this.raiz, '#5b6a71aa'); this.casca('tampa', tampa, this.plasticos.tampa, this.tampa, '#123a6ccc');
    const mesa = `${g.externo.x.toFixed()} ${g.externo.y.toFixed()}`;
    if (mesa !== this.mesa) { for (const n of scene.transformNodes.filter((n) => n.name === 'mesa')) n.dispose(); this.palco.bancada(0, -0.02, 0, g.externo.x * MM * 3 + 24, g.externo.y * MM + 34); this.mesa = mesa; }
    this.interior(g, projeto); this.parafusar(g);
    this.palco.comSombra([...this.raiz.getChildMeshes()].filter((m) => !this.etiquetas.includes(m as Mesh)));
    if (primeira) this.pose = this.alvo();
    this.posicionar(); if (primeira || outra) this.olhar(false, true);
    this.palco.sombrear(); this.palco.acordar(20);
  }

  private plastico(nome: string, cor: string) { const m = this.palco.acervo.material('fosco', cor).clone(`plástico da ${nome}`)!; m.backFaceCulling = false; m.twoSidedLighting = true; return m; }
  private casca(nome: string, m: Malha, material: PBRMaterial, pai: TransformNode, aresta: string) {
    // Trocar y por z inverte a orientação dos triângulos, o que já corresponde à convenção do Babylon.
    const p = new Float32Array(m.vertices.length);
    for (let i = 0; i < p.length; i += 3) { p[i] = m.vertices[i]! * MM; p[i + 1] = m.vertices[i + 2]! * MM; p[i + 2] = m.vertices[i + 1]! * MM; }
    const malha = new Mesh(nome, this.palco.scene), dados = new VertexData(); dados.positions = p; dados.indices = m.triangulos; dados.applyToMesh(malha); malha.convertToFlatShadedMesh();
    malha.material = material; malha.parent = pai; malha.isPickable = false; malha.enableEdgesRendering(0.9); malha.edgesWidth = 4; malha.edgesColor = Color4.FromHexString(aresta);
    this.cascas.push(malha);
  }

  /** Põe a placa de circuito ou a protoboard, os módulos soltos, os da tampa e os cabos entre eles. */
  private interior(g: Omit<Gabinete, 'base' | 'tampa'>, { c, cat, placa }: { c: ConteudoProjeto; cat: BaseCatalogo; placa: PlacaCalculada | null }) {
    const { acervo, scene } = this.palco, raiz = this.raiz!, porFios = new Map(itensPorFios(c, cat).map((q) => [q.item.id, q])), r = montarProtoboard(c, cat), m = r.ok ? r.montagem : null;
    const pontas = new Map<string, PontaCabo>(), modulos = new Map<string, Map<string, PontaCabo>>(), naTampa = new Set<string>();
    const parte = (no: TransformNode, sobe: number, entra: number) => { this.moveis.push({ no, y: no.position.y, sobe, entra }); return no; };
    const capa = (no: TransformNode, a: Ancora, alto: number): PontaCabo => {
      const p = new Vector3(...a.p), dir = new Vector3(...a.dir);
      if (a.tipo !== 'pino') return { no, p, dir };
      const b = new Molde(acervo); b.bloco(mat.preto(b), a.p[0], a.p[1], a.p[2], 0.92, alto, 0.92, { chanfro: 0.06, fundo: true }); const c = b.concluir('capa'); c.parent = no;
      return { no, p: p.add(new Vector3(0, alto - 0.05, 0)), dir, capa: c };
    };
    let ordem = 0;
    const corpoPcb = g.corpos.find((k) => k.id === 'pcb');
    if (corpoPcb) {
      if (!placa || Math.abs(placa.pcb.largura - corpoPcb.w) > 0.01 || Math.abs(placa.pcb.altura - corpoPcb.d) > 0.01) return;
      const p = this.placa = montarPlaca3d(acervo, cat, placa.pcb, placa.rotas, c.nome);
      p.raiz.parent = raiz; p.raiz.position.set((corpoPcb.x + corpoPcb.w / 2) * MM, (corpoPcb.z + corpoPcb.h) * MM, (corpoPcb.y + corpoPcb.d / 2) * MM);
      parte(p.raiz, g.externo.z + 6, 0.2); this.conteudo.push(p.raiz);
      p.partes.forEach((q, i) => { parte(q.no, q.id === PLACA ? 16 : 9, 0.9 + i * 0.14); ordem = i + 1; });
      for (const q of p.partes) if (q.ref) this.etiqueta(q.ref, q.no, this.centro(q.no));
      for (const [k, a] of p.conectores) { const q = p.partes.find((x) => x.id === k.slice(0, k.lastIndexOf(' ')))!; pontas.set(k, capa(q.no, a, 2.6)); }
    } else if (m) {
      const pb = g.corpos.find((k) => k.id === 'protoboard0')!, no = new TransformNode('protoboard', scene); no.parent = raiz;
      no.position.set((pb.x + 1.4 * PASSO_MM) * MM, (pb.z + pb.h) * MM, (pb.y + pb.d - (54.6 - 19 * PASSO_MM) / 2) * MM);
      for (let k = 0; k < m.protoboards; k++) for (const q of protoboard3d(this.palco, k, m.protoboards)) { let topo: Mesh | TransformNode = q; while (topo.parent && topo.parent !== no) topo = topo.parent as TransformNode; topo.parent = no; }
      parte(no, g.externo.z + 6, 0.2); this.conteudo.push(no);
      const daqui = m.pecas.filter((p) => p.tipo !== 'fora' && !porFios.has(p.id));
      daqui.forEach((p, i) => { const b = new Molde(acervo); construirPeca(b, m, p, 0); const q = b.concluir(p.ref); q.parent = no; parte(q, p.id === PLACA ? 16 : 10, 0.9 + i * 0.12); ordem = i + 1; if (p.ref) this.etiqueta(p.ref, q, this.centro(q)); });
      for (const p of m.pecas) if (porFios.has(p.id)) for (const q of p.pernas) if (q.furo) pontas.set(`${p.id} ${q.pino}`, { no, p: new Vector3(q.x, 0.1, -q.y), dir: Vector3.Up() });
    }

    // Módulos ligados por fios, dentro da caixa ou presos na tampa.
    for (const k of g.corpos) {
      const solto = porFios.get(k.id), uno = k.id === PLACA && !corpoPcb && m?.pecas.find((p) => p.id === PLACA)?.tipo === 'fora';
      if ((!solto || k.forma === 'conector') && !uno) continue;
      const q = uno ? this.controladora(m!, m!.pecas.find((p) => p.id === PLACA)!) : modeloDoItem(acervo, cat, solto!.item);
      if (!q) continue;
      const emPe = !uno && solto!.componente.fisico!.encaixe !== 'fora', virado = k.naTampa && emPe && ['oled', 'dht', 'ultrassom', 'modulo'].includes(k.forma);
      if (emPe && !k.naTampa) apararAbaixo(q.no, 0);
      if (emPe && k.naTampa) apararAbaixo(q.no, -1.5);
      const eixo = new TransformNode(`eixo ${k.ref}`, scene), no = new TransformNode(`módulo ${k.ref}`, scene); q.no.parent = eixo; q.no.position.set(-q.centro.x, 0, -q.centro.z); eixo.parent = no;
      if (virado) eixo.rotation.x = Math.PI / 2;
      let { min, max } = no.getHierarchyBoundingVectors(true);
      if (!virado && !uno && (max.x - min.x > max.z - min.z) !== (k.w > k.d) && Math.abs(k.w - k.d) > 1) { eixo.rotation.y = Math.PI / 2; ({ min, max } = no.getHierarchyBoundingVectors(true)); }
      no.parent = k.naTampa ? this.tampa : raiz;
      no.position.set((k.x + k.w / 2) * MM - (virado ? (min.x + max.x) / 2 : 0), k.naTampa ? (k.z + k.h) * MM - max.y : k.z * MM - min.y, virado ? (k.y + k.d) * MM - max.z : (k.y + k.d / 2) * MM);
      if (k.naTampa) naTampa.add(k.id);
      parte(no, k.naTampa ? 0 : g.externo.z + 6, k.naTampa ? -1 : 1 + ordem++ * 0.14); this.conteudo.push(no); this.etiqueta(k.ref || 'Placa', no, this.centro(no));
      const fim = new Map<string, PontaCabo>();
      for (const [pino, a] of q.ancoras) {
        if (k.naTampa) fim.set(pino, { no: q.no, p: new Vector3(a.p[0], -0.1, a.p[2]), dir: Vector3.Down() });
        else fim.set(pino, capa(q.no, uno ? { ...a, tipo: 'cabo' } : a, 2.6));
      }
      if (!q.ancoras.size) for (const a of q.pinos) fim.set(a.pino, virado || k.naTampa ? { no: q.no, p: new Vector3(a.x, -1.4, a.z), dir: Vector3.Down() } : { no: q.no, p: new Vector3(a.x, 0.5, a.z), dir: new Vector3(0, 0, -1) });
      modulos.set(k.id, fim);
    }

    // Cabos. Cada um tem a cor da rede, a mesma da montagem.
    const cor = (item: string, pino: string) => { const n = m?.redes.findIndex((x) => x.pontas.some((p) => p.item === item && p.pino === pino)) ?? -1; return HEX_FIO[m?.fios.find((f) => f.rede === n)?.cor ?? 'cinza']; };
    const lista: { de: PontaCabo; para: PontaCabo; cor: string; tampa: boolean; ate?: Vector3[] }[] = [];
    const saida = (ref: string) => g.recortes.find((x) => x.motivo === `fios de ${ref}` || x.motivo === 'fios');
    const usados = new Map<string, number>();
    const ligar = (item: string, pino: string, de: PontaCabo, hex: string) => {
      const fim = modulos.get(item)?.get(pino);
      if (fim) { lista.push({ de, para: fim, cor: hex, tampa: naTampa.has(item) }); return; }
      const ref = c.itens.find((x) => x.id === item)?.ref ?? '', a = saida(ref); if (!a) return;
      // Peça de fora: o cabo passa pela abertura e segue até ela.
      const n = usados.get(a.motivo) ?? 0; usados.set(a.motivo, n + 1);
      const { x: W, y: D } = g.externo, vao = ((n % 5) - 2) * Math.min(1.8, a.largura / 6), [x, z, dx, dz] = a.face === 'frente' ? [a.x + vao, 0, 0, -1] : a.face === 'tras' ? [W - a.x + vao, D, 0, 1] : a.face === 'esquerda' ? [0, D - a.x + vao, -1, 0] : [W, a.x + vao, 1, 0];
      const boca = new Vector3(x * MM, (a.y + (n > 4 ? 1.2 : -1.2)) * MM, z * MM), fora = new Vector3(dx, 0, dz);
      lista.push({ de, para: { no: raiz, p: boca.subtract(fora.scale(1.2)), dir: fora.scale(-1) }, cor: hex, tampa: false, ate: [boca.add(fora.scale(1.5)), new Vector3(boca.x + dx * 5, Math.max(0.25, boca.y * 0.5), boca.z + dz * 5), new Vector3(boca.x + dx * 8.5, 0.25, boca.z + dz * 8.5)] });
    };
    for (const [k, de] of pontas) { const i = k.lastIndexOf(' '); ligar(k.slice(0, i), k.slice(i + 1), de, cor(k.slice(0, i), k.slice(i + 1))); }
    if (!corpoPcb && m) {
      const pb = this.conteudo[0]!, furo = (e: { x: number; y: number }): PontaCabo => ({ no: pb, p: new Vector3(e.x, 0.1, -e.y), dir: Vector3.Up() });
      for (const f of m.fios) {
        const [a, z] = [f.de, f.para], solta = a.furo ? z : a, presa = a.furo ? a : z; if (!presa.furo) continue;
        if (solta.furo) lista.push({ de: furo(a), para: furo(z), cor: HEX_FIO[f.cor], tampa: false }); else ligar(solta.ponta!.item, solta.ponta!.pino, furo(presa), HEX_FIO[f.cor]);
      }
    }
    // Em repouso, com a tampa no lugar, os cabos desviam das peças e da caixa.
    const espaco = new Ocupacao(), t = new Vector3();
    for (const x of raiz.getChildMeshes()) { if (this.etiquetas.includes(x as Mesh)) continue; const v = x.getVerticesData('position'), i = x.getIndices(); if (!v || !i) continue; const w = x.computeWorldMatrix(true), q = new Array<number>(v.length); for (let j = 0; j < v.length; j += 3) { Vector3.TransformCoordinatesFromFloatsToRef(v[j]!, v[j + 1]!, v[j + 2]!, w, t); q[j] = t.x; q[j + 1] = t.y; q[j + 2] = t.z; } espaco.malha(q, i); }
    lista.sort((a, b) => Vector3.Distance(this.mundo(a.de).p, this.mundo(a.para).p) - Vector3.Distance(this.mundo(b.de).p, this.mundo(b.para).p));
    lista.forEach((k, i) => {
      const [a, z] = [this.mundo(k.de), this.mundo(k.para)], seta = (q: { p: Vector3; dir: Vector3 }) => ({ p: [q.p.x, q.p.y, q.p.z], dir: [q.dir.x, q.dir.y, q.dir.z] }) as const;
      let repouso = k.tampa ? null : tracarFio(seta(a), seta(z), espaco, 0.3, i % 2 ? 1 : 0.55).map((p) => new Vector3(...p));
      if (repouso && k.ate) repouso = [...repouso, ...k.ate.map((p) => p.add(raiz.position))];
      const caminho = repouso ?? this.curvaDaTampa(a, z), malha = CreateTube(`cabo ${i}`, { path: caminho, radius: 0.24, tessellation: 8, updatable: true, cap: Mesh.CAP_ALL }, scene);
      malha.material = acervo.material('silicone', k.cor); malha.isPickable = false;
      const no = new TransformNode(`cabo ${i}`, scene); no.parent = raiz; no.position.copyFrom(raiz.position.scale(-1)); malha.parent = no; this.conteudo.push(no);
      this.cabos.push({ malha, de: k.de, para: k.para, repouso, daTampa: k.tampa, entra: 1.4 + ordem * 0.14 + i * 0.05, antes: '' });
    });
    this.fim = 1.6 + ordem * 0.14 + lista.length * 0.05;
  }
  /** Placa solta, sem protoboard por baixo, com o USB para a parede da esquerda. */
  private controladora(m: Montagem, p: PecaMontada) {
    const b = new Molde(this.palco.acervo), { ancoras, topo } = construirPeca(b, m, p, 0), dentro = b.concluir('placa'), no = new TransformNode('placa solta', this.palco.scene), centro = { x: p.corpo.x + p.corpo.w / 2, z: -(p.corpo.y + p.corpo.h / 2) }, giro = (m.placa!.ladoUsb === 'topo' ? -90 : 90) * (Math.PI / 180);
    // Desfaz o giro da bancada em torno do centro.
    const eixo = new TransformNode('giro da placa', this.palco.scene); dentro.parent = eixo; dentro.position.set(-centro.x, 0, -centro.z); eixo.rotation.y = giro; eixo.position.set(centro.x, 0, centro.z); eixo.parent = no;
    const novas = new Map([...ancoras].map(([k, a]): [string, Ancora] => { const [dx, dz] = [a.p[0] - centro.x, a.p[2] - centro.z]; return [k, { ...a, p: [centro.x + dx * Math.cos(giro) + dz * Math.sin(giro), a.p[1], centro.z - dx * Math.sin(giro) + dz * Math.cos(giro)] }]; }));
    return { no, topo, centro, ancoras: novas, pinos: [] as { pino: string; x: number; z: number }[] };
  }
  private parafusar(g: Omit<Gabinete, 'base' | 'tampa'>) {
    const p = (g.externo.x - g.interno.x) / 2 + POSTE / 2, { x: X, y: Y } = g.externo;
    for (const [x, y] of [[p, p], [X - p, p], [p, Y - p], [X - p, Y - p]] as const) {
      const b = new Molde(this.palco.acervo); b.cilindro(mat.escovado(b), 0, -9 * MM, 0, 2.8 * MM, 9 * MM); b.torno(mat.lata(b), 0, 0, [[0, 2.9 * MM], [1 * MM, 2.8 * MM], [1.9 * MM, 1.9 * MM], [2.1 * MM, 1 * MM]]);
      for (const giro of [0, 90]) b.em(0, 2.11 * MM, 0, giro, () => b.bloco(b.acervo.material('fosco', '#24292c'), 0, 0, 0, 2.6 * MM, 0.02, 0.6 * MM));
      const no = b.concluir('parafuso'); no.parent = this.raiz; no.position.set(x * MM, 0, y * MM); this.parafusos.push(no);
    }
  }

  private centro(no: TransformNode) { const { min, max } = no.getHierarchyBoundingVectors(true), topo = new Vector3((min.x + max.x) / 2, max.y + 1, (min.z + max.z) / 2); return Vector3.TransformCoordinates(topo, no.computeWorldMatrix(true).clone().invert()); }
  private etiqueta(texto: string, pai: TransformNode, onde: Vector3) {
    const fonte = '600 62px "Archivo Variable", sans-serif', medida = document.createElement('canvas').getContext('2d')!; medida.font = fonte;
    const largura = Math.ceil(medida.measureText(texto).width) + 48, { scene } = this.palco, t = new DynamicTexture(`e ${texto}`, { width: largura, height: 96 }, scene, true), ctx = t.getContext() as CanvasRenderingContext2D;
    ctx.fillStyle = '#14294b'; ctx.fillRect(0, 0, largura, 96); ctx.fillStyle = '#fff'; ctx.font = fonte; ctx.textBaseline = 'middle'; ctx.fillText(texto, 24, 52); t.update();
    const m = new StandardMaterial(`e ${texto}`, scene); m.emissiveTexture = t; m.disableLighting = true;
    const p = CreatePlane(`e ${texto}`, { width: largura / 96, height: 1 }, scene); p.material = m; p.position = onde; p.billboardMode = Mesh.BILLBOARDMODE_ALL; p.isPickable = false; p.renderingGroupId = 1; p.parent = pai;
    this.etiquetas.push(p); this.escalarEtiquetas();
  }
  private escalarEtiquetas() { const k = this.palco.camera.radius / 38; for (const e of this.etiquetas) e.scaling.setAll(k); }

  private mundo(q: PontaCabo) { const w = q.no.computeWorldMatrix(true); return { p: Vector3.TransformCoordinates(q.p, w), dir: Vector3.TransformNormal(q.dir, w).normalize() }; }
  /** Cabo que vai até a tampa. Com ela ao lado, ele passa por cima da parede. */
  private curvaDaTampa(a: { p: Vector3; dir: Vector3 }, z: { p: Vector3; dir: Vector3 }): Vector3[] {
    const d = Vector3.Distance(a.p, z.p), passa = Math.max(0, this.tamanho.z * MM - Math.max(a.p.y, z.p.y)) * 1.5 * this.pose.lado, [l1, l2] = [Math.min(9, d * 0.4) + passa, Math.min(9, d * 0.4) + passa], [c1, c2] = [a.p.add(a.dir.scale(l1)), z.p.add(z.dir.scale(l2))];
    return Array.from({ length: PONTOS }, (_, i) => { const t = i / (PONTOS - 1), u = 1 - t; return a.p.scale(u ** 3).add(c1.scale(3 * u * u * t)).add(c2.scale(3 * u * t * t)).add(z.p.scale(t ** 3)); });
  }

  aplicar(e: EstadoCaixa) {
    const mudou = e.modo !== this.estado.modo;
    this.estado = e;
    if (mudou) { this.tempo = Infinity; this.olhar(); }
    if (!e.animar) this.pose = this.alvo();
    this.posicionar(); this.palco.sombrear(); this.palco.acordar(10);
  }
  /** Começa a animação: a placa entra na caixa, depois peças, cabos, tampa e parafusos. */
  montar() { this.tempo = 0; this.pose = { subida: 0, lado: 0, explosao: 0, alfaBase: 0.35, alfaTampa: 1, parafuso: 0 }; this.olhar(); this.posicionar(); this.palco.acordar(10); }
  private duracao() { return this.fim + 3.2; }
  private alvo(): Pose {
    const { z } = this.tamanho, b: Pose = { subida: 0, lado: 0, explosao: 0, alfaBase: 1, alfaTampa: 1, parafuso: 0 };
    // Enquanto as peças entram, a base fica translúcida.
    if (this.tempo < this.fim) return { ...b, alfaBase: 0.35 };
    switch (this.estado.modo) {
      case 'fechado': return b;
      case 'aberto': return { ...b, subida: z + 22, parafuso: 16 };
      case 'lado': return { ...b, lado: 1, parafuso: 60 };
      case 'dentro': return { ...b, subida: z + 40, alfaTampa: 0, alfaBase: 0.35, parafuso: 60 };
      case 'raiox': return { ...b, alfaBase: 0.22, alfaTampa: 0.22 };
      case 'desmontado': return { ...b, subida: 2 * z + 66, explosao: 1, parafuso: 18 };
    }
  }
  private avancar(dt: number): boolean {
    let anda = false;
    if (this.tempo < this.duracao()) { this.tempo += dt; anda = true; }
    const alvo = this.alvo();
    for (const k of Object.keys(alvo) as (keyof Pose)[]) { const falta = alvo[k] - this.pose[k]; if (falta) { this.pose[k] = Math.abs(falta) < 0.004 ? alvo[k] : this.pose[k] + falta * Math.min(1, dt * 5); anda = true; } }
    if (anda) this.posicionar();
    if (this.camera) {
      const { camera } = this.palco, k = this.estado.animar ? Math.min(1, dt * 5) : 1, q = this.camera, perto = Vector3.Distance(camera.target, q.alvo) + Math.abs(camera.radius - q.raio) + Math.abs(camera.beta - q.beta) * 20 < 0.05;
      camera.target.addInPlace(q.alvo.subtract(camera.target).scale(k)); camera.radius += (q.raio - camera.radius) * k; camera.beta += (q.beta - camera.beta) * k;
      if (perto) this.camera = null; this.palco.acordar(4);
    }
    return anda;
  }
  private posicionar() {
    if (!this.raiz || !this.tampa || !this.plasticos) return;
    const { x: X, z: Z } = this.tamanho, q = this.pose, monta = this.tempo < this.duracao(), t = this.tempo, passo = (inicio: number, dura: number) => (monta ? suave((t - inicio) / dura) : 1);
    for (const m of this.moveis) { const e = m.entra < 0 ? 1 : passo(m.entra, 0.7); m.no.setEnabled(e > 0); m.no.position.y = m.y + (m.sobe * q.explosao + (1 - e) * 55) * MM; }
    // Ao lado, a tampa fica virada sobre a mesa, com as peças para cima.
    const tampaDesce = passo(this.fim, 1.1), l = q.lado, arco = Math.sin(Math.PI * Math.min(1, l));
    this.tampa.position.set(l * (2 * X + 16) * MM, (q.subida + l * Z + arco * (Z + 30) + (1 - tampaDesce) * (Z + 70)) * MM, 0); this.tampa.rotation.z = l * Math.PI;
    this.tampa.setEnabled(q.alfaTampa > 0.02 && tampaDesce > 0);
    this.parafusos.forEach((p, i) => { const e = passo(this.fim + 1.1 + i * 0.25, 0.9), alto = q.parafuso + (1 - e) * 30; p.setEnabled(e > 0 && q.parafuso < 30 && q.lado < 0.1 && q.alfaTampa > 0.02); p.position.y = (Z + q.subida + alto) * MM; p.rotation.y = -alto * 1.2; });
    for (const [m, a] of [[this.plasticos.base, q.alfaBase], [this.plasticos.tampa, q.alfaTampa]] as const) { m.alpha = a; m.transparencyMode = a < 1 ? 2 : 0; m.backFaceCulling = a < 1; }
    for (const m of this.cascas) { const lista = this.palco.sombra.getShadowMap()!.renderList!, i = lista.indexOf(m), cheia = m.material!.alpha > 0.6; if (cheia && i < 0) lista.push(m); else if (!cheia && i >= 0) lista.splice(i, 1); }
    const { pecas } = this.estado, comTampa = this.tampa.isEnabled();
    for (const no of this.conteudo) if (!pecas) no.setEnabled(false); else if (!this.moveis.some((m) => m.no === no)) no.setEnabled(true);
    for (const k of this.cabos) {
      const e = passo(k.entra, 0.5), ver = pecas && e > 0 && (!k.daTampa || (comTampa && tampaDesce > 0.98)); k.malha.setEnabled(ver); k.malha.visibility = e; k.de.capa?.setEnabled(ver); k.para.capa?.setEnabled(ver);
      if (!ver) continue;
      const [a, z] = [this.mundo(k.de), this.mundo(k.para)], chave = [a.p, z.p].map((p) => `${p.x.toFixed(3)} ${p.y.toFixed(3)} ${p.z.toFixed(3)}`).join() + q.lado.toFixed(3);
      if (chave === k.antes) continue;
      k.antes = chave;
      const caminho = k.repouso ? k.repouso.map((p, i) => { const f = i / (k.repouso!.length - 1); return p.add(a.p.subtract(k.repouso![0]!).scale(1 - f)).add(f >= 1 || i > 42 ? Vector3.Zero() : z.p.subtract(k.repouso![Math.min(42, k.repouso!.length - 1)]!).scale(f)); }) : this.curvaDaTampa(a, z);
      CreateTube(k.malha.name, { path: caminho, instance: k.malha, radius: 0.24 }); k.malha.refreshBoundingInfo();
    }
    for (const e of this.etiquetas) e.setEnabled(pecas && this.estado.etiquetas && !monta);
  }

  olhar(deCima = false, jaLa = false) {
    const { x, y, z } = this.tamanho, { camera, canvas } = this.palco, modo = this.tempo < Infinity ? 'aberto' : this.estado.modo, tela = Math.min(1.5, canvas.clientWidth / Math.max(1, canvas.clientHeight));
    const alto = modo === 'aberto' ? 2 * z + 22 : modo === 'desmontado' ? 3 * z + 82 : z, largo = modo === 'lado' ? 2 * x + 30 : x, k = modo === 'dentro' ? 1.35 : 1.9;
    const raio = (Math.max((largo * k) / tela, y * k, alto * 2.1) + 25) * MM, alvo = new Vector3(modo === 'lado' ? ((x + 16) / 2) * MM : 0, alto * (modo === 'dentro' ? 0.25 : 0.42) * MM, 0), beta = deCima ? 0.02 : modo === 'dentro' ? 0.72 : modo === 'desmontado' ? 1.12 : modo === 'aberto' ? 1.02 : 0.9;
    camera.upperRadiusLimit = raio * 3; if (deCima) camera.alpha = -Math.PI / 2; else if (jaLa) camera.alpha = ALFA;
    if (jaLa) { camera.setTarget(alvo); camera.radius = raio; camera.beta = beta; this.camera = null; } else this.camera = { alvo, raio, beta };
    this.palco.acordar(10);
  }
  girar(graus: number) { this.palco.camera.alpha += (graus * Math.PI) / 180; this.palco.acordar(10); }
  girarSozinho(sim: boolean) { this.palco.girando = sim; this.palco.acordar(10); }
  aproximar(f: number) { const { camera } = this.palco; this.camera = null; camera.radius = Math.min(camera.upperRadiusLimit!, Math.max(camera.lowerRadiusLimit!, camera.radius * f)); this.palco.acordar(10); }
  fotografar() { return this.palco.fotografar(); }
  /** Para os testes. */
  medir() {
    const visiveis = this.moveis.filter((m) => m.no.isEnabled()).length;
    return { malhas: this.palco.scene.getActiveMeshes().length, tampaY: this.pose.subida, lado: this.pose.lado, explosao: this.pose.explosao, pecas: this.estado.pecas ? visiveis : 0, cabos: this.cabos.filter((k) => k.malha.isEnabled()).length, alfa: this.pose.alfaBase, alfaTampa: this.pose.alfaTampa, animando: this.tempo < this.duracao(), tamanho: this.tamanho };
  }
  fechar() { this.palco.fechar(); }
}
