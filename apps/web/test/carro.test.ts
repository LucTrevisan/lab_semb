import { expect, test } from 'vitest';
import { andar, CAIXAS, PARTIDA, PISTA } from '../src/carro/movimento.ts';

const anda = (e: number, d: number, s: number, de = PARTIDA) => andar(de, e, d, s);
test('rodas iguais andam reto, e parado fica no lugar', () => {
  const p = anda(0.5, 0.5, 1);
  expect(p.x).toBeCloseTo(0); expect(p.rumo).toBeCloseTo(0); expect(p.z).toBeGreaterThan(PARTIDA.z + 0.2); expect(p.bateu).toBe(false);
  expect(anda(-0.5, -0.5, 0.5).z).toBeLessThan(PARTIDA.z);
  expect(anda(0, 0, 5)).toMatchObject(PARTIDA);
});
test('roda esquerda mais rápida vira à direita; opostas giram no lugar', () => {
  expect(anda(0.6, 0.3, 0.5).rumo).toBeGreaterThan(0); expect(anda(0.6, 0.3, 0.5).x).toBeGreaterThan(0);
  const g = anda(-0.5, 0.5, 0.4);
  expect(g.rumo).toBeLessThan(0); expect(Math.hypot(g.x - PARTIDA.x, g.z - PARTIDA.z)).toBeLessThan(1e-9);
});
test('para no obstáculo e nas bordas, em qualquer tamanho de passo', () => {
  const p = anda(1, 1, 10), caixa = CAIXAS[0]!;
  expect(p.bateu).toBe(true); expect(p.z).toBeLessThan(caixa.z - caixa.d / 2);
  for (const rumo of [0.7, 1.6, 2.5, 3.9, 5]) { const q = anda(1, 1, 10, { ...PARTIDA, rumo }); expect(Math.abs(q.x)).toBeLessThan(PISTA.w / 2); expect(Math.abs(q.z)).toBeLessThan(PISTA.d / 2); }
});
