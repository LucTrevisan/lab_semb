import { calcularRedes, type BaseCatalogo, type ConteudoProjeto } from '@openlab/core';

/** Posição no chão, em metros. "rumo" é o ângulo da frente do carrinho: 0 aponta para +z e cresce no sentido horário. */
export interface Pose { x: number; z: number; rumo: number }
export interface Caixa { x: number; z: number; w: number; d: number; h: number; cor: string }

export const PARTIDA: Pose = { x: 0, z: -0.45, rumo: 0 };
export const PISTA = { w: 2.6, d: 2 };
export const CAIXAS: Caixa[] = [
  { x: 0, z: 0.55, w: 0.26, d: 0.2, h: 0.2, cor: '#2f8f55' }, { x: -0.8, z: 0.15, w: 0.22, d: 0.3, h: 0.16, cor: '#d9a21b' },
  { x: 0.85, z: -0.15, w: 0.2, d: 0.26, h: 0.24, cor: '#2467b8' }, { x: 0.75, z: 0.72, w: 0.3, d: 0.16, h: 0.12, cor: '#b9412f' },
];
export const ENTRE_RODAS = 0.152, RAIO_RODA = 0.0325;
/** Motor TT de 200 rpm a 6 V, com roda de 65 mm. */
const VMAX = (200 / 60) * 2 * Math.PI * RAIO_RODA, RAIO_CARRO = 0.135;

const livre = (x: number, z: number) => Math.abs(x) <= PISTA.w / 2 - RAIO_CARRO && Math.abs(z) <= PISTA.d / 2 - RAIO_CARRO
  && CAIXAS.every((c) => Math.hypot(Math.max(0, Math.abs(x - c.x) - c.w / 2), Math.max(0, Math.abs(z - c.z) - c.d / 2)) >= RAIO_CARRO);

/** Anda por "dt" segundos com as rodas na velocidade dada, de -1 a 1. Encostado em um obstáculo, o carrinho só gira. */
export function andar(p: Pose, esquerda: number, direita: number, dt: number): Pose & { bateu: boolean } {
  let { x, z, rumo } = p, bateu = false;
  const n = Math.max(1, Math.ceil(dt / 0.01)), h = dt / n, v = ((esquerda + direita) / 2) * VMAX, giro = ((esquerda - direita) * VMAX) / ENTRE_RODAS;
  for (let i = 0; i < n; i++) {
    const meio = rumo + (giro * h) / 2, nx = x + Math.sin(meio) * v * h, nz = z + Math.cos(meio) * v * h;
    rumo += giro * h;
    if (livre(nx, nz)) { x = nx; z = nz; } else if (v) bateu = true;
  }
  return { x, z, rumo, bateu };
}

/** Motores de cada lado, pelas saídas da ponte H: OUT1 e OUT2 à esquerda, OUT3 e OUT4 à direita. null: o projeto não é um carrinho. */
export function ladosDoCarrinho(c: ConteudoProjeto, cat: BaseCatalogo): { esquerda: string; direita: string } | null {
  const ponte = c.itens.find((i) => i.componenteId === 'l298n'), motores = new Set(c.itens.filter((i) => i.componenteId === 'motor-dc-tt').map((i) => i.id));
  if (!ponte || motores.size < 2) return null;
  const redes = calcularRedes(c, cat);
  const em = (saidas: string[]) => redes.filter((r) => r.pontas.some((p) => p.item === ponte.id && saidas.includes(p.pino))).flatMap((r) => r.pontas).find((p) => motores.has(p.item))?.item;
  const esquerda = em(['OUT1', 'OUT2']), direita = em(['OUT3', 'OUT4']);
  return esquerda && direita && esquerda !== direita ? { esquerda, direita } : null;
}
