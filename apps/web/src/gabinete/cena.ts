import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { Engine } from '@babylonjs/core/Engines/engine';
import '@babylonjs/core/Engines/Extensions/engine.dynamicTexture';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import '@babylonjs/core/Rendering/edgesRenderer';
import { Scene } from '@babylonjs/core/scene';
import type { Corpo, Gabinete } from '@openlab/core';
import type { Malha } from './solido.ts';

export interface EstadoCaixa { abertura: number; transparente: boolean; pecas: boolean; etiquetas: boolean }
const REDONDAS = new Set(['led', 'led-rgb', 'buzzer', 'capacitor-eletrolitico', 'ldr', 'potenciometro']);
const ALFA = -Math.PI / 2 + 0.5, BETA = 0.95;

/** Gabinete em milímetros. O z do projeto vira o y da cena, que é para cima no Babylon. */
export class CenaGabinete {
  private engine: Engine; private scene: Scene; private camera: ArcRotateCamera; private observador: ResizeObserver;
  private quadros = 30; private solidos: Mesh[] = []; private tampa: TransformNode | null = null; private raiz: TransformNode | null = null; private pecas: Mesh[] = []; private etiquetas: Mesh[] = [];
  private estado: EstadoCaixa = { abertura: 0, transparente: false, pecas: true, etiquetas: true };
  private tamanho = { x: 0, y: 0, z: 0 };

  constructor(canvas: HTMLCanvasElement) {
    this.engine = new Engine(canvas, true); this.scene = new Scene(this.engine);
    this.scene.clearColor = Color4.FromHexString('#e3eaecff');
    this.camera = new ArcRotateCamera('camera', ALFA, BETA, 200, Vector3.Zero(), this.scene);
    this.camera.minZ = 1; this.camera.maxZ = 5000; this.camera.lowerRadiusLimit = 30; this.camera.upperRadiusLimit = 1500; this.camera.wheelDeltaPercentage = 0.02; this.camera.pinchDeltaPercentage = 0.004; this.camera.panningSensibility = 14;
    this.camera.attachControl(canvas, true);
    const ceu = new HemisphericLight('ceu', new Vector3(0.2, 1, -0.3), this.scene); ceu.intensity = 0.7; ceu.groundColor = new Color3(0.4, 0.43, 0.46);
    const sol = new DirectionalLight('sol', new Vector3(-0.5, -1, 0.7), this.scene); sol.intensity = 0.55;
    const acordar = () => { this.quadros = Math.max(this.quadros, 60); };
    for (const t of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown'] as const) canvas.addEventListener(t, acordar, { passive: true });
    this.camera.onViewMatrixChangedObservable.add(() => { this.escalarEtiquetas(); this.quadros = Math.max(this.quadros, 5); });
    this.observador = new ResizeObserver(() => { this.engine.resize(); acordar(); }); this.observador.observe(canvas);
    this.engine.runRenderLoop(() => { if (this.quadros > 0) { this.quadros--; this.scene.render(); } });
  }

  mostrar(g: Omit<Gabinete, 'base' | 'tampa'>, base: Malha, tampa: Malha) {
    const primeira = !this.raiz, outra = this.tamanho.x !== g.externo.x || this.tamanho.y !== g.externo.y || this.tamanho.z !== g.externo.z;
    this.raiz?.dispose(false, true);
    this.solidos = []; this.pecas = []; this.etiquetas = [];
    this.raiz = new TransformNode('gabinete', this.scene); this.tampa = new TransformNode('tampa', this.scene); this.tampa.parent = this.raiz;
    this.raiz.position.set(-g.externo.x / 2, 0, -g.externo.y / 2);
    this.solido('base', base, '#8fa3ad', this.raiz); this.solido('tampa', tampa, '#a9bac2', this.tampa);
    for (const c of g.corpos) this.corpo(c);
    this.tamanho = g.externo;
    this.aplicar(this.estado);
    if (primeira || outra) this.olhar();
  }
  private cor(nome: string, hex: string) { const m = new StandardMaterial(nome, this.scene); m.diffuseColor = Color3.FromHexString(hex); m.specularColor = new Color3(0.1, 0.1, 0.1); return m; }
  private solido(nome: string, m: Malha, cor: string, pai: TransformNode) {
    // Trocar y por z inverte a orientação dos triângulos, o que já corresponde à convenção do Babylon.
    const posicoes = new Float32Array(m.vertices.length);
    for (let i = 0; i < posicoes.length; i += 3) { posicoes[i] = m.vertices[i]!; posicoes[i + 1] = m.vertices[i + 2]!; posicoes[i + 2] = m.vertices[i + 1]!; }
    const malha = new Mesh(nome, this.scene), dados = new VertexData();
    dados.positions = posicoes; dados.indices = m.triangulos; dados.applyToMesh(malha);
    malha.convertToFlatShadedMesh();
    const material = this.cor(nome, cor); material.backFaceCulling = false; material.twoSidedLighting = true;
    malha.material = material; malha.parent = pai; malha.isPickable = false;
    malha.enableEdgesRendering(0.9); malha.edgesWidth = 14; malha.edgesColor = Color4.FromHexString('#2f414aff');
    this.solidos.push(malha);
  }
  private corpo(c: Corpo) {
    const redonda = REDONDAS.has(c.forma) && Math.abs(c.w - c.d) < 3;
    const m = redonda ? CreateCylinder(c.ref || c.nome, { diameter: Math.min(c.w, c.d), height: c.h, tessellation: 24 }, this.scene) : CreateBox(c.ref || c.nome, { width: c.w, height: c.h, depth: c.d }, this.scene);
    m.position.set(c.x + c.w / 2, c.z + c.h / 2, c.y + c.d / 2); m.material = this.cor(c.id, c.cor); m.parent = c.naTampa ? this.tampa : this.raiz;
    m.enableEdgesRendering(); m.edgesWidth = 8; m.edgesColor = Color4.FromHexString('#17262e88');
    this.pecas.push(m);
    if (c.ref) this.etiqueta(c.ref, m, c.h / 2 + 4);
  }
  private etiqueta(texto: string, pai: Mesh, y: number) {
    const fonte = '600 62px "Archivo Variable", sans-serif', medida = document.createElement('canvas').getContext('2d')!; medida.font = fonte;
    const largura = Math.ceil(medida.measureText(texto).width) + 48, t = new DynamicTexture(`e ${texto}`, { width: largura, height: 96 }, this.scene, true), ctx = t.getContext() as CanvasRenderingContext2D;
    ctx.fillStyle = '#14294b'; ctx.fillRect(0, 0, largura, 96); ctx.fillStyle = '#fff'; ctx.font = fonte; ctx.textBaseline = 'middle'; ctx.fillText(texto, 24, 52); t.update();
    const m = new StandardMaterial(`e ${texto}`, this.scene); m.emissiveTexture = t; m.disableLighting = true;
    const p = CreatePlane(`e ${texto}`, { width: largura / 96, height: 1 }, this.scene); p.material = m; p.position.y = y; p.billboardMode = Mesh.BILLBOARDMODE_ALL; p.isPickable = false; p.renderingGroupId = 1; p.parent = pai;
    this.etiquetas.push(p);
  }
  private escalarEtiquetas() { const k = this.camera.radius / 34; for (const e of this.etiquetas) e.scaling.setAll(k); }

  aplicar(e: EstadoCaixa) {
    this.estado = e;
    if (this.tampa) this.tampa.position.y = e.abertura * (this.tamanho.z + 25);
    for (const s of this.solidos) (s.material as StandardMaterial).alpha = e.transparente ? 0.28 : 1;
    for (const p of this.pecas) p.setEnabled(e.pecas);
    for (const t of this.etiquetas) t.setEnabled(e.pecas && e.etiquetas);
    this.camera.target.y = this.tamanho.z * (0.4 + e.abertura * 0.5);
    this.quadros = Math.max(this.quadros, 10);
  }
  olhar(deCima = false) {
    const { x, y, z } = this.tamanho, tela = this.engine.getRenderWidth() / Math.max(1, this.engine.getRenderHeight());
    this.camera.setTarget(new Vector3(0, z * (0.4 + this.estado.abertura * 0.5), 0));
    this.camera.alpha = deCima ? -Math.PI / 2 : ALFA; this.camera.beta = deCima ? 0.001 : BETA;
    this.camera.radius = Math.max((x * 1.5) / Math.min(tela, 1.6), y * 1.6, z * (2 + this.estado.abertura * 1.6)) + 40;
    this.quadros = Math.max(this.quadros, 10);
  }
  girar(graus: number) { this.camera.alpha += (graus * Math.PI) / 180; this.quadros = Math.max(this.quadros, 10); }
  aproximar(f: number) { this.camera.radius = Math.min(1500, Math.max(30, this.camera.radius * f)); this.quadros = Math.max(this.quadros, 10); }
  /** Para os testes. */
  medir() { return { malhas: this.scene.getActiveMeshes().length, tampaY: this.tampa?.position.y ?? 0, pecas: this.pecas.filter((p) => p.isEnabled()).length, alfa: (this.solidos[0]?.material as StandardMaterial | undefined)?.alpha ?? 1, tamanho: this.tamanho }; }
  fechar() { this.observador.disconnect(); this.engine.stopRenderLoop(); this.scene.dispose(); this.engine.dispose(); }
}
