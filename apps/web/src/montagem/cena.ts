import { PointerEventTypes } from '@babylonjs/core/Events/pointerEvents';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Ray } from '@babylonjs/core/Culling/ray';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateLineSystem } from '@babylonjs/core/Meshes/Builders/linesBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import '@babylonjs/core/Rendering/edgesRenderer';
import '@babylonjs/core/Rendering/outlineRenderer';
import { areaUtil, COLUNAS, PLACA, xy, type FioMontado, type Montagem, type PecaMontada } from '@openlab/core';
import { HEX_FIO } from '../diagrama/cores.ts';
import type { Ancora } from './componentes.ts';
import { Molde } from './estudio.ts';
import { ALFA, BETA, Palco } from './palco.ts';
import { construirPeca } from './peca3d.ts';
import { mat } from './pecinhas.ts';
import { ALTURA_PB, protoboard3d } from './protoboard3d.ts';
import type { Fluxo } from './fluxos.ts';
import { Ocupacao, tracarFio } from './rota.ts';
import { Vivo } from './vivo.ts';

// Unidade da cena: um passo de 2,54 mm. O topo da protoboard fica em y = 0 e a linha "a", ao fundo.
const MESA = -ALTURA_PB;

/** Caixa simples, para marcar o espaço da capa preta de um pino. */
function caixa(x: number, y: number, z: number, lado: number, h: number): [number[], number[]] {
  const m = lado / 2, p = [0, h].flatMap((k) => [[-m, -m], [m, -m], [m, m], [-m, m]].flatMap(([a, b]) => [x + a!, y + k, z + b!]));
  return [p, [0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7, 4, 5, 6, 4, 6, 7]];
}

export type Camera = 'livre' | 'cima';
export interface EstadoCena {
  explosao: number; fios: boolean; interior: boolean;
  /** Passo da montagem em exibição. "novos" entram com animação. */
  visiveis: { pecas: Set<string>; fios: Set<string>; novos: Set<string> } | null;
  pecaId: string | null; redes: Set<number>; animar: boolean;
}
/** Ponto da peça na tela, para a etiqueta. */
export interface Marca { id: string; ref: string; nome: string; x: number; y: number }
type Alvo = { tipo: 'peca' | 'fio'; id: string };
interface Objeto { id: string; no: TransformNode; nome: { ref: string; nome: string; ponto: Vector3 } | null; moldura: Mesh | null; guias: Mesh | null; subida: number; tipo: 'peca' | 'fio'; rede: number | null; y: number }

export interface Luz { cor: [number, number, number]; brilho: number }
/** O que a simulação mostra em cada peça. */
export type Aparencia = { tipo: 'luz'; luzes: Luz[] } | { tipo: 'oled'; pixels: Uint8Array; ligado: boolean } | { tipo: 'lcd'; linhas: string[]; luz: boolean; ligado: boolean } | { tipo: 'giro'; voltas: number } | { tipo: 'angulo'; graus: number } | { tipo: 'som'; tocando: boolean };

export class Cena {
  private palco: Palco;
  private objetos: Objeto[] = [];
  private interior: AbstractMesh[] = [];
  private corpoPb: Mesh[] = [];
  private estado: EstadoCena | null = null;
  private quedas = new Map<Objeto, number>();
  private explosao = 0;
  private montagem: Montagem;
  private ancoras = new Map<string, Ancora>();
  private centro: Vector3;
  private raio: number;
  /** Trajeto de cada fio, para os testes conferirem se algum atravessa uma peça. */
  private trajetos = new Map<string, Vector3[]>();
  private espaco = new Ocupacao();
  private vivo!: Vivo;

  constructor(canvas: HTMLCanvasElement, m: Montagem, aoTocar: (alvo: Alvo | null) => void, aoMarcar?: (marcas: Marca[]) => void) {
    this.montagem = m;
    const xs = [0, xy({ l: 'a', c: m.protoboards * COLUNAS }).x, ...m.pecas.flatMap((p) => [p.corpo.x, p.corpo.x + p.corpo.w])], ys = [0, 19, ...m.pecas.flatMap((p) => [p.corpo.y, p.corpo.y + p.corpo.h])];
    const [x1, x2, y1, y2] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    // Enquadra as peças, e não as colunas vazias da protoboard.
    const a = areaUtil(m), proporcao = Math.max(0.6, canvas.clientWidth / Math.max(1, canvas.clientHeight));
    this.centro = new Vector3(a.x + a.w / 2, 0, -(a.y + a.h / 2));
    this.raio = Math.max((a.w * 2.2) / proporcao, a.h * 1.8, 50);
    this.palco = new Palco(canvas, this.centro, this.raio);
    this.vivo = new Vivo(this.palco, m, this.trajetos, (id) => this.objetos.find((o) => o.id === id)?.no ?? null);
    this.palco.bancada((x1 + x2) / 2, MESA, -(y1 + y2) / 2, x2 - x1 + 22, y2 - y1 + 22);
    for (let k = 0; k < m.protoboards; k++) this.corpoPb.push(...protoboard3d(this.palco, k, m.protoboards));
    this.palco.comSombra(this.corpoPb);
    for (const q of this.corpoPb) { const { minimumWorld: i, maximumWorld: s } = q.getBoundingInfo().boundingBox; this.espaco.piso(i.x, s.x, i.z, s.z, 0); }
    this.laminas();
    m.pecas.forEach((p, i) => this.peca(p, i));
    // Os fios curtos escolhem o trajeto primeiro, rente à protoboard. Os longos passam por cima deles.
    for (const f of m.fios.map((f, i) => this.fio(f, i)).sort((a, b) => a.comprimento - b.comprimento)) f.tracar();
    for (const o of this.objetos) this.palco.comSombra(o.no.getChildMeshes().filter((q) => q !== o.moldura));

    this.palco.scene.onPointerObservable.add((e) => {
      if (e.type !== PointerEventTypes.POINTERTAP) return;
      const { scene } = this.palco, malha = scene.pick(scene.pointerX, scene.pointerY)?.pickedMesh;
      aoTocar((malha?.parent?.metadata as { alvo?: Alvo } | null)?.alvo ?? null);
    });
    this.palco.aoAvancar = (dt) => this.avancar(dt);
    this.palco.aoAnimar = (dt) => this.vivo.animar(dt);
    this.palco.aoDesenhar = () => aoMarcar?.(this.marcas());
  }

  /** Lâminas metálicas de dentro: é por elas que os furos se ligam. */
  private laminas() {
    const m = this.montagem, b = new Molde(this.palco.acervo);
    for (let k = 0; k < m.protoboards; k++) {
      const lamina = (tira: string, x: number, z: number, w: number, d: number) => {
        const rede = m.tiras.get(tira);
        b.bloco(rede === undefined ? mat.escovado(b) : this.palco.acervo.material('escovado', HEX_FIO[m.fios.find((f) => f.rede === rede)?.cor ?? 'cinza']), x, -2.4, z, w, 1.6, d, { chanfro: 0.06 });
      };
      for (let c = 1; c <= COLUNAS; c++) { const col = k * COLUNAS + c, x = xy({ l: 'a', c: col }).x; lamina(`${col}s`, x, -6, 0.6, 4.6); lamina(`${col}i`, x, -13, 0.6, 4.6); }
      for (const l of ['T+', 'T-', 'B+', 'B-']) lamina(`${l}${k}`, xy({ l, c: k * COLUNAS + 1 }).x + 31, -xy({ l, c: 1 }).y, 59, 0.5);
    }
    for (const f of b.concluir('Lâminas internas').getChildMeshes(true)) { f.isPickable = false; f.setEnabled(false); this.interior.push(f); }
  }

  private peca(p: PecaMontada, i: number) {
    const b = new Molde(this.palco.acervo);
    const { topo, nome, ancoras } = construirPeca(b, this.montagem, p, MESA);
    for (const [q, a] of ancoras) this.ancoras.set(`${p.id} ${q}`, a);
    const no = b.concluir(p.id === PLACA ? nome.nome : `${p.ref} ${nome.nome}`), { scene } = this.palco;
    no.metadata = { alvo: { tipo: 'peca', id: p.id } };
    const furos = p.pernas.filter((q) => q.furo), subida = p.tipo === 'fora' ? 0 : p.id === PLACA ? 5 : 8 + (i % 3) * 3;
    for (const q of no.getChildMeshes()) { const v = q.getVerticesData('position')!, m = q.computeWorldMatrix(true), t = new Vector3(), fora = new Array<number>(v.length); for (let k = 0; k < v.length; k += 3) { Vector3.TransformCoordinatesFromFloatsToRef(v[k]!, v[k + 1]!, v[k + 2]!, m, t); fora[k] = t.x; fora[k + 1] = t.y; fora[k + 2] = t.z; } this.espaco.malha(fora, q.getIndices()!); }
    let guias: Mesh | null = null;
    if (subida) {
      const l = CreateLineSystem(`guias ${p.ref}`, { lines: furos.map((q) => [new Vector3(q.x, 0, -q.y), new Vector3(q.x, 1, -q.y)]) }, scene);
      l.color = Color3.FromHexString('#5f7078'); l.isPickable = false; l.setEnabled(false); guias = l;
    }
    // Moldura da peça selecionada.
    const { min, max } = no.getHierarchyBoundingVectors(true); if (p.tipo !== 'fora') min.y = 0;
    const tam = max.subtract(min).add(new Vector3(0.6, 0.6, 0.6)), moldura = CreateBox(`moldura ${p.ref}`, { width: tam.x, height: tam.y, depth: tam.z }, scene);
    const cor = new StandardMaterial(`moldura ${p.ref}`, scene); cor.diffuseColor = Color3.FromHexString('#f2b705'); cor.alpha = 0.1; cor.specularColor = Color3.Black();
    moldura.position = min.add(max).scale(0.5); moldura.material = cor; moldura.isPickable = false; moldura.parent = no;
    moldura.enableEdgesRendering(); moldura.edgesWidth = 14; moldura.edgesColor = Color4.FromHexString('#f2b705ff'); moldura.setEnabled(false);
    this.objetos.push({ id: p.id, no, moldura, nome: { ...nome, ponto: new Vector3((min.x + max.x) / 2, topo, (min.z + max.z) / 2) }, guias, subida, tipo: 'peca', rede: null, y: 0 });
  }

  /** Fio flexível: ponta metálica no furo, capa preta nos pinos e curva solta no meio. Devolve o traçado, feito quando todas as pontas já estão no lugar. */
  private fio(f: FioMontado, i: number): { comprimento: number; tracar: () => void } {
    const b = new Molde(this.palco.acervo), capa = this.palco.acervo.material('silicone', HEX_FIO[f.cor]), preto = mat.preto(b), estanho = mat.solda(b);
    const ponta = (e: FioMontado['de']): { p: Vector3; dir: Vector3 } => {
      if (e.furo) { b.tubo(estanho, [[e.x, -1.2, -e.y], [e.x, 0.3, -e.y]], 0.11, 8); return { p: new Vector3(e.x, 0.12, -e.y), dir: new Vector3(0, 1, 0) }; }
      const a = this.ancoras.get(`${e.ponta!.item} ${e.ponta!.pino}`) ?? { p: [e.x, MESA + 1.6, -e.y], dir: [0, 1, 0], tipo: 'cabo' } satisfies Ancora, [p, dir] = [new Vector3(...a.p), new Vector3(...a.dir)];
      if (a.tipo === 'pino') { b.bloco(preto, p.x, p.y, p.z, 0.86, 3.6, 0.86, { chanfro: 0.06, fundo: true }); this.espaco.malha(...caixa(p.x, p.y, p.z, 0.86, 3.4)); return { p: p.add(new Vector3(0, 3.55, 0)), dir }; }
      if (a.tipo === 'borne') { const q = p.add(dir.scale(0.5)); b.tubo(estanho, [[p.x - dir.x, p.y - dir.y, p.z - dir.z], [q.x, q.y, q.z]], 0.11, 8); return { p: p.add(dir.scale(0.25)), dir }; }
      return { p, dir };
    };
    const [a, z] = [ponta(f.de), ponta(f.para)];
    return { comprimento: Vector3.Distance(a.p, z.p), tracar: () => {
      const seta = (q: { p: Vector3; dir: Vector3 }) => ({ p: [q.p.x, q.p.y, q.p.z], dir: [q.dir.x, q.dir.y, q.dir.z] }) as const;
      const curva = tracarFio(seta(a), seta(z), this.espaco, MESA, i % 2 ? 1 : 0.55);
      this.trajetos.set(f.id, curva.map((q) => new Vector3(...q)));
      b.tubo(capa, curva.map((q) => [...q]), 0.24, 10);
      const no = b.concluir(`Fio ${f.cor} ${f.id}`); no.metadata = { alvo: { tipo: 'fio', id: f.id } };
      this.objetos.push({ id: f.id, no, nome: null, moldura: null, guias: null, subida: 18, tipo: 'fio', rede: f.rede, y: 0 });
    } };
  }

  aplicar(e: EstadoCena) {
    const antes = this.estado;
    this.estado = e;
    for (const m of this.interior) m.setEnabled(e.interior);
    for (const m of this.corpoPb) m.visibility = e.interior ? 0.16 : 1;
    for (const o of this.objetos) {
      const visivel = (o.tipo === 'fio' ? e.fios && (!e.visiveis || e.visiveis.fios.has(o.id)) : !e.visiveis || e.visiveis.pecas.has(o.id));
      const entrou = visivel && !!e.visiveis?.novos.has(o.id) && antes?.visiveis !== e.visiveis;
      o.no.setEnabled(visivel);
      if (entrou && e.animar) this.quedas.set(o, 0); else if (!visivel || !e.visiveis) this.quedas.delete(o);
      const destaque = o.tipo === 'fio' ? o.rede !== null && e.redes.has(o.rede) : o.id === e.pecaId;
      o.moldura?.setEnabled(destaque);
      if (o.tipo === 'fio') for (const m of o.no.getChildMeshes()) { m.renderOutline = destaque; m.outlineColor = Color3.FromHexString('#f2b705'); m.outlineWidth = 0.1; m.visibility = e.redes.size && !destaque ? 0.25 : 1; }
    }
    if (!e.animar && e.explosao !== this.explosao) { this.afastar(e.explosao - this.explosao); this.explosao = e.explosao; }
    this.posicionar();
    this.palco.sombrear(); this.palco.acordar(10);
  }

  /** Aproxima a cena do estado pedido, um quadro por vez. */
  private avancar(dt: number): boolean {
    const e = this.estado;
    if (!e) return false;
    const falta = e.explosao - this.explosao;
    if (!falta && !this.quedas.size) return false;
    const nova = Math.abs(falta) < 0.004 ? e.explosao : this.explosao + falta * Math.min(1, dt * 9);
    if (nova !== this.explosao) this.afastar(nova - this.explosao);
    this.explosao = nova;
    for (const [o, t] of this.quedas) if (t >= 1) this.quedas.delete(o); else this.quedas.set(o, Math.min(1, t + dt / 0.7));
    this.posicionar();
    return true;
  }

  private posicionar() {
    for (const o of this.objetos) {
      const t = this.quedas.get(o) ?? 1, y = o.subida * this.explosao + 14 * (1 - t) ** 2;
      o.no.position.y = y; o.y = y;
      if (o.guias) { const mostrar = y > 0.3 && o.no.isEnabled(); o.guias.setEnabled(mostrar); o.guias.scaling.y = Math.max(0.01, y); }
    }
  }
  private marcas(): Marca[] {
    return this.objetos.flatMap((o) => {
      if (!o.nome || !o.no.isEnabled()) return [];
      const q = this.palco.projetar(o.nome.ponto.add(new Vector3(0, o.y, 0)));
      return q.atras ? [] : [{ id: o.id, ref: o.nome.ref, nome: o.nome.nome, x: q.x, y: q.y }];
    });
  }

  /** A câmera acompanha as peças que sobem. */
  private afastar(parte: number) { const { camera } = this.palco; camera.target.y += parte * 9; camera.radius += parte * this.raio * 0.35; }
  olhar(de: Camera) {
    const { camera } = this.palco;
    camera.setTarget(this.centro.clone());
    camera.alpha = de === 'cima' ? -Math.PI / 2 : ALFA; camera.beta = de === 'cima' ? 0.001 : BETA; camera.radius = this.raio;
    this.afastar(this.explosao);
    this.palco.acordar(10);
  }
  aproximar(fator: number) { const { camera } = this.palco; camera.radius = Math.min(camera.upperRadiusLimit!, Math.max(camera.lowerRadiusLimit!, camera.radius * fator)); this.palco.acordar(10); }
  girar(graus: number) { this.palco.camera.alpha += (graus * Math.PI) / 180; this.palco.acordar(10); }
  girarSozinho(sim: boolean) { this.palco.girando = sim; this.palco.acordar(10); }
  fotografar() { return this.palco.fotografar(); }

  async exportarGlb(nome: string): Promise<Blob> {
    // O exportador grava as texturas com este shader, que o pacote não inclui sozinho.
    const [{ GLTF2Export }] = await Promise.all([import('@babylonjs/serializers/glTF/2.0/glTFSerializer'), import('@babylonjs/core/Shaders/postprocess.vertex')]);
    const fora = new Set<unknown>(this.objetos.flatMap((o) => [o.guias, o.moldura]));
    const r = await GLTF2Export.GLBAsync(this.palco.scene, nome, { shouldExportNode: (n) => !fora.has(n) && !n.name.startsWith('mesa') && n.isEnabled() });
    return r.files[`${nome}.glb`] as Blob;
  }

  /** Para os testes: posição de um objeto na tela, quantidade desenhada e altura. */
  medir() { const { engine, scene, camera } = this.palco; return { fps: engine.getFps(), pronta: scene.isReady(), malhas: scene.getActiveMeshes().length, objetos: this.objetos.map((o) => ({ id: o.id, tipo: o.tipo, y: o.y, visivel: o.no.isEnabled() })), camera: { alpha: camera.alpha, beta: camera.beta, raio: camera.radius }, animando: this.quedas.size > 0 }; }
  /** Estado da simulação: pulsos por rede e aparência de cada peça. null volta ao repouso. */
  simular(fluxos: Map<number, Fluxo[]> | null, pecas: Map<string, Aparencia>, correndo: boolean) { this.vivo.simular(fluxos, pecas, correndo); }
  pulsos() { return this.vivo.medir(); }
  /** Para os testes: fios que cruzam uma peça, medidos por raio contra os modelos. O contato junto às pontas é o próprio encaixe. */
  cruzamentos(): string[] {
    const pecas = this.objetos.filter((o) => o.tipo === 'peca'), r: string[] = [];
    for (const [id, pts] of this.trajetos) for (const o of pecas) {
      const [ini, fim] = [pts[0]!, pts.at(-1)!], malhas = o.no.getChildMeshes().filter((m) => m !== o.moldura && !m.name.startsWith('halo'));
      const fura = pts.slice(1).some((q, i) => { const p = pts[i]!, d = q.subtract(p), n = d.length(); if (n < 1e-6) return false; const raio = new Ray(p, d.scale(1 / n), n); return malhas.some((m) => { const h = raio.intersectsMesh(m); return h.hit && [ini, fim].every((e) => Vector3.Distance(e, h.pickedPoint!) > 0.7); }); });
      if (fura) r.push(`${id} em ${o.nome!.ref}`);
    }
    return r;
  }
  fechar() { this.palco.fechar(); }
}
