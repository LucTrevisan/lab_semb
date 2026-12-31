import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { BaseCatalogo, Pcb, Rotas } from '@openlab/core';
import { ALFA, Palco } from '../montagem/palco.ts';
import { montarPlaca3d, type PlacaPronta } from '../montagem/placa3d.ts';

const MESA = -2.6;
const suave = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;

/** Placa de circuito montada em 3D. As peças descem uma a uma até o lugar. */
export class CenaPcb {
  private palco: Palco; private placa: PlacaPronta | null = null; private tamanho = ''; private raio = 40;
  private tempo = Infinity; private porBaixo = false; private virada = 0; private pecas = true;
  constructor(canvas: HTMLCanvasElement) {
    this.palco = new Palco(canvas, Vector3.Zero(), 40);
    this.palco.aoAvancar = (dt) => {
      let anda = false;
      if (this.tempo < this.duracao()) { this.tempo += dt; anda = true; }
      const alvo = this.porBaixo ? 1 : 0; if (this.virada !== alvo) { const d = alvo - this.virada; this.virada = Math.abs(d) < 0.01 ? alvo : this.virada + d * Math.min(1, dt * 6); anda = true; }
      if (anda) this.posicionar();
      return anda;
    };
  }
  private duracao() { return 0.5 + (this.placa?.partes.length ?? 0) * 0.32 + 0.7; }
  mostrar(cat: BaseCatalogo, pcb: Pcb, rotas: Rotas | null, titulo: string) {
    this.placa?.descartar();
    this.placa = montarPlaca3d(this.palco.acervo, cat, pcb, rotas, titulo);
    this.palco.comSombra(this.placa.raiz.getChildMeshes());
    const t = `${pcb.largura} ${pcb.altura}`;
    if (t !== this.tamanho) {
      const [w, d] = [pcb.largura / 2.54, pcb.altura / 2.54]; if (!this.tamanho) this.palco.bancada(0, MESA - 1.6, 0, Math.max(60, w * 2), Math.max(46, d * 2));
      this.tamanho = t; this.raio = Math.max(w * 1.75, d * 2, 26) / Math.min(1, this.palco.canvas.clientWidth / Math.max(1, this.palco.canvas.clientHeight)); this.olhar();
    }
    this.posicionar(); this.palco.sombrear(); this.palco.acordar(20);
  }
  private posicionar() {
    if (!this.placa) return;
    this.placa.partes.forEach((p, i) => { const t = this.tempo === Infinity ? 1 : (this.tempo - 0.5 - i * 0.32) / 0.7; p.no.setEnabled(this.pecas && t > 0); p.no.position.y = 13 * (1 - suave(t)); });
    const r = this.placa.raiz; r.rotation.x = this.virada * Math.PI; r.position.y = Math.sin(this.virada * Math.PI) * 9 + this.virada * 5.5;
  }
  montar() { this.porBaixo = false; this.tempo = 0; this.posicionar(); this.palco.acordar(10); }
  virar(sim: boolean) { this.porBaixo = sim; this.palco.acordar(10); }
  comPecas(sim: boolean) { this.pecas = sim; this.posicionar(); this.palco.sombrear(); this.palco.acordar(10); }
  olhar() { const { camera } = this.palco; camera.setTarget(new Vector3(0, 1, 0)); camera.alpha = ALFA - 0.15; camera.beta = 0.82; camera.radius = this.raio; camera.upperRadiusLimit = this.raio * 3; this.palco.acordar(10); }
  girar(graus: number) { this.palco.camera.alpha += (graus * Math.PI) / 180; this.palco.acordar(10); }
  girarSozinho(sim: boolean) { this.palco.girando = sim; this.palco.acordar(10); }
  aproximar(f: number) { const { camera } = this.palco; camera.radius = Math.min(camera.upperRadiusLimit!, Math.max(camera.lowerRadiusLimit!, camera.radius * f)); this.palco.acordar(10); }
  fotografar() { return this.palco.fotografar(); }
  /** Para os testes. */
  medir() { return { malhas: this.palco.scene.getActiveMeshes().length, partes: this.placa?.partes.map((p) => ({ ref: p.ref, y: p.no.position.y, visivel: p.no.isEnabled() })) ?? [], virada: this.virada, animando: this.tempo < this.duracao() }; }
  fechar() { this.palco.fechar(); }
}
