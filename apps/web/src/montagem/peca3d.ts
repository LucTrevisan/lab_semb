import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { montarProtoboard, conteudoVazio, PLACA, type BaseCatalogo, type Montagem, type PecaMontada } from '@openlab/core';
import { construirComponente, type Ancora } from './componentes.ts';
import { Molde } from './estudio.ts';
import { ALFA, Palco } from './palco.ts';
import { mat, pino } from './pecinhas.ts';
import { construirPlaca } from './placas.ts';
import { protoboard3d } from './protoboard3d.ts';
import { posicaoUno } from './uno.ts';

export interface PecaPronta { topo: number; nome: { ref: string; nome: string }; ancoras: Map<string, Ancora> }

/** Modela uma peça da montagem, placa ou componente. "mesa" é a altura da bancada. */
export function construirPeca(b: Molde, m: Montagem, p: PecaMontada, mesa: number): PecaPronta {
  if (p.id !== PLACA) return { ...construirComponente(b, p, mesa), nome: { ref: p.ref, nome: p.componente!.nome } };
  const cx = p.corpo.x + p.corpo.w / 2, cz = -(p.corpo.y + p.corpo.h / 2);
  const placa = m.placa!, fora = p.tipo === 'fora', giro = fora ? (placa.ladoUsb === 'topo' ? 90 : -90) : 0, y = fora ? 1.3 : 1.56, uno = placa.id === 'arduino-uno';
  // Posição dos pinos vista da placa, que é desenhada com o USB à esquerda.
  const local = p.pernas.map((q) => { const [dx, dz] = [q.x - cx, -q.y - cz]; return { id: q.pino, x: giro === 90 ? -dz : giro === -90 ? dz : dx, z: giro === 90 ? dx : giro === -90 ? -dx : dz }; });
  // No Uno, as barras têm o espaçamento da placa real, com o vão entre os pinos 7 e 8.
  if (uno) for (const q of local) Object.assign(q, posicaoUno(q.id) ?? {});
  let topo = 0;
  b.em(cx, fora ? mesa : 0, cz, giro, () => {
    topo = construirPlaca(b, placa, local, y, !fora) + (fora ? mesa : 0);
    if (fora && !uno) for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.cilindro(b.acervo.material('plastico', '#22282b'), sx * p.corpo.h * 0.42, 0, sz * p.corpo.w * 0.4, 1.4, y - 0.5);
  });
  const ancoras = new Map(fora ? local.map((q): [string, Ancora] => [q.id, { p: [cx + (giro === 90 ? q.z : -q.z), mesa + y + (uno ? 3.3 : 0.7), cz + (giro === 90 ? -q.x : q.x)], dir: [0, 1, 0], tipo: uno ? 'borne' : 'pino' }]) : []);
  return { topo, nome: { ref: '', nome: placa.nome }, ancoras };
}

/** Uma peça sozinha, para a biblioteca. Usa os mesmos modelos da montagem. */
export function montagemDe(cat: BaseCatalogo, id: string): Montagem | null {
  const vazio = conteudoVazio('peça'), placa = cat.placas.some((p) => p.id === id);
  const c = cat.componentes.find((x) => x.id === id);
  const r = montarProtoboard(placa ? { ...vazio, placaId: id } : { ...vazio, itens: [{ id: 'peca', componenteId: id, ref: 'P1', parametros: Object.fromEntries(c?.parametros.map((q) => [q.id, q.padrao]) ?? []) }] }, cat);
  return r.ok && r.montagem.pecas.length ? r.montagem : null;
}

const JUMPERS = [['#c62f26', 0], ['#16191b', 1], ['#e0a500', 2], ['#2f6fd0', 3], ['#2f8f55', 4]] as const;
/** Itens sem pinos, que não entram na montagem como peça. */
export const TEM_MODELO_PROPRIO = new Set(['protoboard-830', 'jumpers']);

export class CenaPeca {
  private palco: Palco; private raio: number; private centro: Vector3;
  constructor(canvas: HTMLCanvasElement, m: Montagem | string, { fundo = true } = {}) {
    this.palco = new Palco(canvas, Vector3.Zero(), 30, { transparente: !fundo });
    const b = new Molde(this.palco.acervo); const { acervo } = this.palco, soltas: AbstractMesh[] = [];
    if (typeof m !== 'string') construirPeca(b, m, m.pecas[0]!, 0);
    else if (m === 'protoboard-830') { const malhas = protoboard3d(this.palco, 0, 1), pai = malhas.at(-1)!.parent as TransformNode; for (const q of malhas) q.parent ??= pai; soltas.push(...malhas); }
    else for (const [cor, i] of JUMPERS) {
      const z = i * 1.5, arco = Array.from({ length: 31 }, (_, k): [number, number, number] => { const t = k / 30; return [-9 + t * 18, 0.45 + Math.sin(t * Math.PI) * (2.2 + i * 0.3), z + Math.sin(t * Math.PI * 2) * 1.2]; });
      b.tubo(acervo.material('silicone', cor), arco, 0.26, 10);
      for (const s of [-1, 1]) b.em(s * 8.6, 0.48, z, 0, () => { b.bloco(mat.preto(b), 0, 0, 0, 0.95, 5, 0.95, { chanfro: 0.06, fundo: true }); pino(b, 0, 4.9, 0, 2.4, mat.lata(b)); }, 0, s * -90);
    }
    const no = soltas.length ? soltas[0]!.parent as TransformNode : b.concluir('peca'), { min, max } = no.getHierarchyBoundingVectors(true), tam = max.subtract(min);
    this.centro = min.add(max).scale(0.5); this.raio = Math.max(tam.length() * (tam.y < tam.length() * 0.3 ? 1.32 : 1.5), tam.y * 2.05, 6) / Math.min(1, canvas.clientWidth / Math.max(1, canvas.clientHeight));
    this.palco.comSombra(no.getChildMeshes());
    if (fundo) this.palco.bancada(this.centro.x, min.y, this.centro.z, Math.max(30, tam.x * 2.2), Math.max(24, tam.z * 2.4));
    this.olhar();
  }
  olhar() {
    const { camera } = this.palco; camera.setTarget(this.centro.clone()); camera.alpha = ALFA - 0.1; camera.beta = 1.02; camera.radius = this.raio;
    camera.lowerRadiusLimit = this.raio * 0.3; camera.upperRadiusLimit = this.raio * 3; this.palco.acordar(10);
  }
  girar(graus: number) { this.palco.camera.alpha += (graus * Math.PI) / 180; this.palco.acordar(10); }
  aproximar(f: number) { const { camera } = this.palco; camera.radius = Math.min(camera.upperRadiusLimit!, Math.max(camera.lowerRadiusLimit!, camera.radius * f)); this.palco.acordar(10); }
  girarSozinho(sim: boolean) { this.palco.girando = sim; this.palco.acordar(10); }
  fotografar() { return this.palco.fotografar(); }
  medir() { return { malhas: this.palco.scene.getActiveMeshes().length, alpha: this.palco.camera.alpha, pronta: this.palco.scene.isReady() }; }
  fechar() { this.palco.fechar(); }
}
