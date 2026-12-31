import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import '@babylonjs/core/Culling/ray';
import { Engine } from '@babylonjs/core/Engines/engine';
import '@babylonjs/core/Engines/Extensions/engine.dynamicTexture';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Scene } from '@babylonjs/core/scene';
import { Acervo, iluminarEstudio, Molde } from './estudio.ts';

/** Um pouco de lado, para os módulos em pé não esconderem o que está atrás. */
export const ALFA = -Math.PI / 2 + 0.4, BETA = 0.76;

/** Motor, câmera, luz e bancada. Só redesenha quando algo muda, para poupar notebooks sem placa de vídeo. */
export class Palco {
  readonly scene: Scene; readonly engine: Engine; readonly camera: ArcRotateCamera; readonly acervo: Acervo; readonly sombra: ShadowGenerator;
  /** Chamado antes de cada quadro. Devolve true se ainda há movimento. */
  aoAvancar: (dt: number) => boolean = () => false;
  /** Movimento que não muda as sombras, como luzes e pulsos. */
  aoAnimar: (dt: number) => boolean = () => false;
  aoDesenhar: () => void = () => {};
  girando = false;
  private quadros = 30; private observador: ResizeObserver; private nivel: number; private lentos = 0; private movendo = 0; private antes = 0;

  readonly canvas: HTMLCanvasElement;
  constructor(canvas: HTMLCanvasElement, centro: Vector3, raio: number, { transparente = false } = {}) {
    this.canvas = canvas;
    this.engine = new Engine(canvas, true, { stencil: false, preserveDrawingBuffer: false, alpha: transparente });
    this.nivel = 1 / Math.min(2, window.devicePixelRatio || 1);
    this.engine.setHardwareScalingLevel(this.nivel);
    this.scene = new Scene(this.engine);
    this.scene.clearColor = Color4.FromHexString(transparente ? '#00000000' : '#d5dde0ff');
    this.scene.skipPointerMovePicking = true;
    iluminarEstudio(this.scene);
    this.camera = new ArcRotateCamera('camera', ALFA, BETA, raio, centro.clone(), this.scene);
    this.camera.minZ = 0.5; this.camera.maxZ = 1200; this.camera.fov = 0.62;
    this.camera.lowerRadiusLimit = 6; this.camera.upperRadiusLimit = raio * 3; this.camera.upperBetaLimit = Math.PI * 0.75;
    this.camera.wheelDeltaPercentage = 0.02; this.camera.pinchDeltaPercentage = 0.004; this.camera.panningSensibility = 60;
    this.camera.attachControl(canvas, true);
    const sol = new DirectionalLight('sol', new Vector3(0.42, -1, 0.34), this.scene); sol.intensity = 1.6; sol.diffuse = new Color3(1, 0.97, 0.93); sol.position = centro.add(new Vector3(-25, 60, -20));
    this.sombra = new ShadowGenerator(2048, sol); this.sombra.usePercentageCloserFiltering = true; this.sombra.filteringQuality = ShadowGenerator.QUALITY_HIGH; this.sombra.setDarkness(0.12); this.sombra.bias = 0.0012; this.sombra.normalBias = 0.012;
    this.sombra.getShadowMap()!.refreshRate = 0;
    this.acervo = new Acervo(this.scene);

    const acordar = () => this.acordar(60);
    for (const t of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown'] as const) canvas.addEventListener(t, acordar, { passive: true });
    this.camera.onViewMatrixChangedObservable.add(() => { this.movendo = 6; this.acordar(8); });
    this.observador = new ResizeObserver(() => { this.engine.resize(); acordar(); });
    this.observador.observe(canvas);
    // Texturas e sombreadores chegam aos poucos: desenha até tudo estar pronto.
    this.scene.executeWhenReady(() => { this.sombrear(); acordar(); });
    this.engine.runRenderLoop(() => this.quadro());
  }
  private quadro() {
    const agora = performance.now(), dt = Math.min(0.05, this.engine.getDeltaTime() / 1000);
    if (this.girando) { this.camera.alpha += dt * 0.28; this.acordar(3); }
    if (this.aoAvancar(dt)) { this.sombrear(); this.acordar(3); }
    if (this.aoAnimar(dt)) this.acordar(1);
    if (this.quadros <= 0) { this.antes = 0; return; }
    this.quadros--;
    // Em computadores lentos, a imagem perde nitidez enquanto gira e volta ao normal parada.
    if (this.movendo > 0) {
      this.movendo--;
      if (this.antes) { this.lentos = agora - this.antes > 70 ? this.lentos + 1 : Math.max(0, this.lentos - 1); }
      if (this.lentos > 5) this.escalar(this.nivel * 2);
      if (!this.movendo) this.escalar(this.nivel);
    }
    this.antes = agora;
    this.scene.render(); this.aoDesenhar();
  }
  private escalar(nivel: number) { if (this.engine.getHardwareScalingLevel() !== nivel) { this.engine.setHardwareScalingLevel(nivel); this.acordar(2); } }
  acordar(n: number) { this.quadros = Math.max(this.quadros, n); }
  /** As sombras só são refeitas quando uma peça se move. */
  sombrear() { this.sombra.getShadowMap()?.resetRefreshCounter(); }
  projetar(p: Vector3): { x: number; y: number; atras: boolean } {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, q = Vector3.TransformCoordinates(p, this.scene.getTransformMatrix());
    return { x: ((q.x + 1) / 2) * w, y: ((1 - q.y) / 2) * h, atras: q.z < 0 || q.z > 1 };
  }

  /** Tampo claro com uma manta antiestática por cima. y é a face da manta. */
  bancada(x: number, y: number, z: number, w: number, d: number) {
    const m = new Molde(this.acervo);
    const tampo = this.acervo.pintado('mesa tampo', 60, 60, 17, (t) => {
      t.fundo('#c3b49b', 0.62);
      // Veios longos, sempre os mesmos.
      let s = 7; const acaso = () => (s = (s * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 520; i++) t.ret(acaso() * 60 - 30, acaso() * 60 - 30, 6 + acaso() * 34, 0.05 + acaso() * 0.16, acaso() > 0.5 ? 'rgba(120,92,58,0.10)' : 'rgba(255,248,232,0.14)', 0, 0.62);
    });
    for (const q of [tampo.albedoTexture, tampo.metallicTexture] as Texture[]) { q.wrapU = q.wrapV = Texture.MIRROR_ADDRESSMODE; q.uScale = q.vScale = 10; }
    m.face(tampo, x, y - 0.55, z, 600, 600);
    const manta = this.acervo.pintado(`mesa manta ${w.toFixed(0)} ${d.toFixed(0)}`, w, d, 24, (t) => {
      t.fundo('#33505f', 0.8);
      const passo = 5; for (let u = 0; u < w / 2; u += passo) for (const s of [-1, 1]) t.ret(s * u, 0, 0.07, d, 'rgba(255,255,255,0.13)', 0, 0.8);
      for (let v = 0; v < d / 2; v += passo) for (const s of [-1, 1]) t.ret(0, s * v, w, 0.07, 'rgba(255,255,255,0.13)', 0, 0.8);
      t.contorno(0, 0, w - 2.4, d - 2.4, 'rgba(255,255,255,0.3)', 0.12);
      t.texto(w / 2 - 2.6, -d / 2 + 2.4, 'manta antiestática', 0.8, { cor: 'rgba(255,255,255,0.42)', alinha: 'right' });
    });
    m.corpo(this.acervo.material('fosco', '#2f4b5a'), x, z, w, d, 2.4, [[y - 0.55, 0], [y - 0.06, 0], [y, 0.06]], { topo: false }); m.face(manta, x, y + 0.001, z, w - 0.12, d - 0.12, 2.34);
    const no = m.concluir('mesa'); for (const q of no.getChildMeshes()) { q.receiveShadows = true; q.isPickable = false; }
  }
  comSombra(malhas: AbstractMesh[]) { for (const m of malhas) { if (!(m.material && m.material.alpha < 0.5)) this.sombra.addShadowCaster(m, false); m.receiveShadows = !m.material || m.material.alpha === 1; } }

  async fotografar(): Promise<Blob> {
    await this.scene.whenReadyAsync(); this.escalar(this.nivel); this.sombrear(); this.scene.render(); this.scene.render();
    return new Promise((ok, erro) => this.canvas.toBlob((b) => (b ? ok(b) : erro(new Error('O navegador não gerou a imagem'))), 'image/png'));
  }
  fechar() { this.observador.disconnect(); this.engine.stopRenderLoop(); this.scene.dispose(); this.engine.dispose(); }
}
