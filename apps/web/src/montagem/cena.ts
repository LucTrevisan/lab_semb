import { PointerEventTypes } from '@babylonjs/core/Events/pointerEvents';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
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

// Unidade da cena: um passo de 2,54 mm. O topo da protoboard fica em y = 0 e a linha "a", ao fundo.
const MESA = -ALTURA_PB;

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

  constructor(canvas: HTMLCanvasElement, m: Montagem, aoTocar: (alvo: Alvo | null) => void, aoMarcar?: (marcas: Marca[]) => void) {
    this.montagem = m;
    const xs = [0, xy({ l: 'a', c: m.protoboards * COLUNAS }).x, ...m.pecas.flatMap((p) => [p.corpo.x, p.corpo.x + p.corpo.w])], ys = [0, 19, ...m.pecas.flatMap((p) => [p.corpo.y, p.corpo.y + p.corpo.h])];
    const [x1, x2, y1, y2] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    // Enquadra as peças, e não as colunas vazias da protoboard.
    const a = areaUtil(m), proporcao = Math.max(0.6, canvas.clientWidth / Math.max(1, canvas.clientHeight));
    this.centro = new Vector3(a.x + a.w / 2, 0, -(a.y + a.h / 2));
    this.raio = Math.max((a.w * 2.2) / proporcao, a.h * 1.8, 50);
    this.palco = new Palco(canvas, this.centro, this.raio);
    this.palco.bancada((x1 + x2) / 2, MESA, -(y1 + y2) / 2, x2 - x1 + 22, y2 - y1 + 22);
    for (let k = 0; k < m.protoboards; k++) this.corpoPb.push(...protoboard3d(this.palco, k, m.protoboards));
    this.palco.comSombra(this.corpoPb);
    this.laminas();
    m.pecas.forEach((p, i) => this.peca(p, i));
    m.fios.forEach((f, i) => this.fio(f, i));
    for (const o of this.objetos) this.palco.comSombra(o.no.getChildMeshes().filter((q) => q !== o.moldura));

    this.palco.scene.onPointerObservable.add((e) => {
      if (e.type !== PointerEventTypes.POINTERTAP) return;
      const { scene } = this.palco, malha = scene.pick(scene.pointerX, scene.pointerY)?.pickedMesh;
      aoTocar((malha?.parent?.metadata as { alvo?: Alvo } | null)?.alvo ?? null);
    });
    this.palco.aoAvancar = (dt) => this.avancar(dt);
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

  /** Fio flexível: ponta metálica no furo, capa preta nos pinos e curva solta no meio. */
  private fio(f: FioMontado, i: number) {
    const b = new Molde(this.palco.acervo), capa = this.palco.acervo.material('silicone', HEX_FIO[f.cor]), preto = mat.preto(b), estanho = mat.solda(b);
    const ponta = (e: FioMontado['de']): { p: Vector3; dir: Vector3 } => {
      if (e.furo) { b.tubo(estanho, [[e.x, -1.2, -e.y], [e.x, 0.3, -e.y]], 0.11, 8); return { p: new Vector3(e.x, 0.12, -e.y), dir: new Vector3(0, 1, 0) }; }
      const a = this.ancoras.get(`${e.ponta!.item} ${e.ponta!.pino}`) ?? { p: [e.x, MESA + 1.6, -e.y], dir: [0, 1, 0], tipo: 'cabo' } satisfies Ancora, [p, dir] = [new Vector3(...a.p), new Vector3(...a.dir)];
      if (a.tipo === 'pino') { b.bloco(preto, p.x, p.y, p.z, 0.86, 3.6, 0.86, { chanfro: 0.06, fundo: true }); return { p: p.add(new Vector3(0, 3.55, 0)), dir }; }
      if (a.tipo === 'borne') { const q = p.add(dir.scale(0.5)); b.tubo(estanho, [[p.x - dir.x, p.y - dir.y, p.z - dir.z], [q.x, q.y, q.z]], 0.11, 8); return { p: p.add(dir.scale(0.25)), dir }; }
      return { p, dir };
    };
    const [a, z] = [ponta(f.de), ponta(f.para)], d = Vector3.Distance(a.p, z.p), sobe = Math.max(a.p.y, z.p.y) + 1.5 + d * 0.17, k = Math.min(1.8, d * 0.09) / (d || 1), s = i % 2 ? 1 : 0.55;
    const lado = new Vector3((z.p.z - a.p.z) * k * s, 0, (a.p.x - z.p.x) * k * s);
    const puxa = (q: typeof a) => (q.dir.y > 0.5 ? new Vector3(q.p.x, sobe, q.p.z).add(lado) : q.p.add(q.dir.scale(2.5 + d * 0.22)).add(new Vector3(0, 0.6 + d * 0.06, 0)));
    const saida = (q: typeof a) => q.p.add(q.dir.scale(0.45)), [p0, p3, c1, c2] = [saida(a), saida(z), puxa(a), puxa(z)], n = 30;
    const curva = Array.from({ length: n + 1 }, (_, j) => { const t = j / n, u = 1 - t; return p0.scale(u ** 3).add(c1.scale(3 * u * u * t)).add(c2.scale(3 * u * t * t)).add(p3.scale(t ** 3)); });
    // O fio não atravessa a bancada.
    for (const q of curva) q.y = Math.max(q.y, MESA + 0.25);
    b.tubo(capa, [a.p, ...curva, z.p].map((q) => [q.x, q.y, q.z]), 0.24, 10);
    const no = b.concluir(`Fio ${f.cor} ${f.id}`); no.metadata = { alvo: { tipo: 'fio', id: f.id } };
    this.objetos.push({ id: f.id, no, nome: null, moldura: null, guias: null, subida: 18, tipo: 'fio', rede: f.rede, y: 0 });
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
  fechar() { this.palco.fechar(); }
}
