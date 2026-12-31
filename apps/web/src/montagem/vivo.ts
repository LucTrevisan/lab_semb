import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Constants } from '@babylonjs/core/Engines/constants';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import '@babylonjs/core/Meshes/instancedMesh';
import type { InstancedMesh } from '@babylonjs/core/Meshes/instancedMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Montagem } from '@openlab/core';
import { COR_FLUXO, sentidos, type Fluxo } from './fluxos.ts';
import type { Aparencia } from './cena.ts';
import type { Palco } from './palco.ts';

/** Unidades por segundo e distância entre pulsos. */
const VELOCIDADE = 13, ENTRE = 7;

interface Trilho { rede: number; pontos: Vector3[]; ate: number[]; no: TransformNode; daPlaca: boolean; pulsos: { malha: InstancedMesh; onde: number; tipo: Fluxo['tipo']; volta: boolean }[]; falta: number }
interface Halo { malha: Mesh; material: StandardMaterial }

/** Parte viva da montagem: pulsos nos fios, luzes, telas e eixos, sempre a partir do retrato da simulação. */
export class Vivo {
  private trilhos: Trilho[] | null = null; private esferas: Record<Fluxo['tipo'], Mesh> | null = null; private fluxos: Map<number, Fluxo[]> | null = null; private correndo = false;
  private halos = new Map<string, Halo>(); private brilho: DynamicTexture | null = null; private anel: DynamicTexture | null = null; private telas = new Map<string, unknown>();
  private giros = new Map<string, { no: TransformNode; voltas: number }>(); private sons = new Set<string>(); private fase = 0; private sentido = new Map<string, boolean>();
  private palco: Palco; private m: Montagem; private trajetos: Map<string, Vector3[]>; private peca: (id: string) => TransformNode | null;
  constructor(palco: Palco, m: Montagem, trajetos: Map<string, Vector3[]>, peca: (id: string) => TransformNode | null) { this.palco = palco; this.m = m; this.trajetos = trajetos; this.peca = peca; }

  simular(fluxos: Map<number, Fluxo[]> | null, pecas: Map<string, Aparencia>, correndo: boolean) {
    this.fluxos = fluxos; this.correndo = correndo;
    if (fluxos && !this.trilhos) this.preparar();
    if (!fluxos) for (const t of this.trilhos ?? []) { for (const p of t.pulsos) p.malha.dispose(); t.pulsos = []; }
    for (const h of this.halos.values()) h.malha.setEnabled(false);
    this.giros.clear(); this.sons.clear();
    for (const [id, a] of pecas) this.mostrar(id, a);
    for (const k of this.telas.keys()) if (!pecas.has(k)) this.apagar(k);
    this.palco.acordar(3);
  }
  private preparar() {
    this.sentido = sentidos(this.m);
    this.esferas = Object.fromEntries((Object.keys(COR_FLUXO) as Fluxo['tipo'][]).map((t) => {
      const e = CreateSphere(`pulso ${t}`, { diameter: 1.05, segments: 10 }, this.palco.scene), m = new StandardMaterial(`pulso ${t}`, this.palco.scene);
      m.emissiveColor = Color3.FromHexString(COR_FLUXO[t]); m.disableLighting = true; e.material = m; e.isPickable = false; e.isVisible = false; return [t, e];
    })) as Record<Fluxo['tipo'], Mesh>;
    this.trilhos = this.m.fios.flatMap((f, i) => {
      const pontos = this.trajetos.get(f.id), no = this.peca(f.id); if (!pontos || !no) return [];
      let soma = 0; const ate = pontos.map((p, k) => (soma += k ? Vector3.Distance(p, pontos[k - 1]!) : 0));
      return [{ rede: f.rede, pontos, ate, no, daPlaca: this.sentido.get(f.id)!, pulsos: [], falta: (i * 2.3) % ENTRE }];
    });
  }
  /** Um passo dos pulsos, eixos e ondas de som. Devolve true se algo se mexeu. */
  animar(dt: number): boolean {
    let anda = false; this.fase += dt;
    if (this.fluxos && this.correndo) for (const t of this.trilhos ?? []) {
      const lista = this.fluxos.get(t.rede) ?? [], total = t.ate.at(-1)!;
      // Com PWM, os pulsos ficam mais espaçados quanto menor o tempo ligado.
      const cheio = Math.max(0, ...lista.map((f) => f.cheio));
      if (cheio > 0.01 && t.no.isEnabled()) { t.falta -= dt * VELOCIDADE * Math.max(0.15, cheio); if (t.falta <= 0) { t.falta += ENTRE; for (const f of lista) if (f.cheio > 0.01) for (const volta of f.tipo === 'dados' ? [false, true] : [f.tipo === 'entra']) { const malha = this.esferas![f.tipo].createInstance('pulso'); malha.isPickable = false; t.pulsos.push({ malha, onde: 0, tipo: f.tipo, volta: volta === t.daPlaca }); } } }
      t.pulsos = t.pulsos.filter((p) => {
        p.onde += dt * VELOCIDADE; if (p.onde >= total || !t.no.isEnabled()) { p.malha.dispose(); return false; }
        const d = p.volta ? total - p.onde : p.onde; let k = 1; while (k < t.ate.length - 1 && t.ate[k]! < d) k++;
        Vector3.LerpToRef(t.pontos[k - 1]!, t.pontos[k]!, (d - t.ate[k - 1]!) / Math.max(1e-6, t.ate[k]! - t.ate[k - 1]!), p.malha.position); p.malha.position.y += t.no.position.y; return true;
      });
      if (t.pulsos.length || cheio > 0.01) anda = true;
    }
    if (this.correndo) {
      for (const g of this.giros.values()) if (Math.abs(g.voltas) > 0.01) { g.no.rotate(Vector3.UpReadOnly, dt * g.voltas * 2 * Math.PI); anda = true; }
      for (const id of this.sons) { const h = this.halos.get(`${id} som`)!, f = (this.fase * 1.6) % 1; h.malha.scaling.setAll(4 + f * 9); h.material.alpha = 0.8 * (1 - f); anda = true; }
    }
    return anda;
  }

  /** Texturas de brilho e de onda, desenhadas uma vez. */
  private textura(onda: boolean) {
    const pronta = onda ? this.anel : this.brilho; if (pronta) return pronta;
    const t = new DynamicTexture(onda ? 'onda' : 'brilho', 128, this.palco.scene, true), c = t.getContext() as CanvasRenderingContext2D, g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [k, a] of onda ? [[0, 0], [0.8, 0], [0.9, 1], [1, 0]] as const : [[0, 1], [0.18, 0.75], [0.45, 0.22], [1, 0]] as const) g.addColorStop(k, `rgba(${Array(3).fill(Math.round(a * 255)).join()},1)`);
    c.fillStyle = g; c.fillRect(0, 0, 128, 128); t.update(); t.getAlphaFromRGB = true;
    if (onda) this.anel = t; else this.brilho = t;
    return t;
  }
  private halo(chave: string, no: TransformNode, onda = false): Halo {
    let h = this.halos.get(chave);
    if (!h) {
      const malha = CreatePlane(`halo ${chave}`, { size: 1 }, this.palco.scene), material = new StandardMaterial(`halo ${chave}`, this.palco.scene);
      material.opacityTexture = this.textura(onda); material.disableLighting = true; material.alphaMode = Constants.ALPHA_ADD; material.alpha = 0.99; material.disableDepthWrite = true; material.backFaceCulling = false;
      malha.material = material; malha.isPickable = false; malha.parent = no; if (onda) malha.rotation.x = Math.PI / 2; else malha.billboardMode = Mesh.BILLBOARDMODE_ALL;
      h = { malha, material }; this.halos.set(chave, h);
    }
    return h;
  }
  private mostrar(id: string, a: Aparencia) {
    const no = this.peca(id); if (!no) return;
    const achar = (nome: string) => no.getDescendants().find((n) => n.name === nome) as TransformNode | undefined;
    if (a.tipo === 'luz') a.luzes.forEach((l, i) => {
      const onde = achar(a.luzes.length > 1 ? `luz ${i}` : 'luz') ?? achar(`luz ${i}`); if (!onde) return;
      const h = this.halo(`${id} ${i}`, onde), b = Math.sqrt(Math.max(0, Math.min(1, l.brilho)));
      h.malha.setEnabled(b > 0.03); h.malha.scaling.setAll(a.luzes.length > 1 ? 3.4 : 3 + b * 6); h.material.emissiveColor = new Color3(...l.cor).scale(b);
    });
    else if (a.tipo === 'som') { const onde = achar('som'); if (onde && a.tocando) { this.halo(`${id} som`, onde, true).malha.setEnabled(true); this.sons.add(id); } }
    else if (a.tipo === 'giro') { const g = achar('giro'); if (g) this.giros.set(id, { no: g, voltas: a.voltas }); }
    else if (a.tipo === 'angulo') { const g = achar('giro'); if (g) g.rotationQuaternion = Quaternion.RotationAxis(Vector3.UpReadOnly, ((90 - a.graus) * Math.PI) / 180); }
    else this.tela(id, a);
  }
  /** Desenha na própria textura do display. */
  private tela(id: string, a: Extract<Aparencia, { tipo: 'oled' | 'lcd' }>) {
    const chave = a.tipo === 'oled' ? a.pixels : `${a.ligado} ${a.luz} ${a.linhas.join('|')}`, antes = this.telas.get(id);
    if (antes === chave || (a.tipo === 'oled' && antes instanceof Uint8Array && antes.length === a.pixels.length && antes.every((v, i) => v === a.pixels[i]))) return;
    this.telas.set(id, chave);
    const m = this.palco.scene.getMaterialByName(`${a.tipo} ${id}`) as PBRMaterial | null; if (!m) return;
    const t = m.albedoTexture as DynamicTexture, c = t.getContext() as CanvasRenderingContext2D, { width: W, height: H } = t.getSize();
    m.emissiveTexture = t; m.emissiveColor = Color3.White(); m.emissiveIntensity = a.ligado && (a.tipo === 'oled' || a.luz) ? (a.tipo === 'oled' ? 1 : 0.35) : 0;
    if (a.tipo === 'oled') {
      // Mesma área clara pintada no modelo: 86% da largura e 66% da altura, um pouco acima do meio.
      const [w, h] = [W * 0.86, H * 0.66], [x, y] = [(W - w) / 2, H * 0.41 - h / 2], e = Math.min(w / 128, h / 64), [x0, y0] = [x + (w - e * 128) / 2, y + (h - e * 64) / 2];
      c.fillStyle = '#05080b'; c.fillRect(x, y, w, h); c.fillStyle = '#eaf6ff';
      if (a.ligado) for (let j = 0; j < 64; j++) for (let i = 0; i < 128; i++) if ((a.pixels[i + (j >> 3) * 128]! >> (j & 7)) & 1) c.fillRect(x0 + i * e, y0 + j * e, e + 0.35, e + 0.35);
    } else {
      c.fillStyle = a.luz && a.ligado ? '#a9c92a' : '#7d8f27'; c.fillRect(0, 0, W, H);
      const cel = (W * 0.965) / 16, alto = H * 0.35; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `600 ${alto * 0.95}px ui-monospace, Consolas, monospace`;
      for (let l = 0; l < 2; l++) for (let i = 0; i < 16; i++) { const x = W / 2 + (i - 7.5) * cel, y = H * (l ? 0.71 : 0.29); c.fillStyle = 'rgba(20,30,0,0.09)'; c.fillRect(x - cel * 0.41, y - alto / 2, cel * 0.82, alto); if (a.ligado) { c.fillStyle = '#17210a'; c.fillText(a.linhas[l]?.[i] ?? ' ', x, y); } }
    }
    t.update();
  }
  private apagar(id: string) { for (const n of ['oled', 'lcd']) { const m = this.palco.scene.getMaterialByName(`${n} ${id}`) as PBRMaterial | null; if (m) m.emissiveIntensity = 0; } }
  medir() {
    const tipos = { sai: 0, entra: 0, dados: 0 }; for (const t of this.trilhos ?? []) for (const p of t.pulsos) tipos[p.tipo]++;
    return { ...tipos, luzes: [...this.halos.values()].filter((h) => h.malha.isEnabled()).length, telas: [...this.telas.keys()], giros: [...this.giros.values()].filter((g) => Math.abs(g.voltas) > 0.01).length };
  }
}
