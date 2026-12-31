import { resolve } from 'node:path';
import { montarProtoboard, PLACA, type Montagem } from '@openlab/core';
import type { Retrato } from '@openlab/simulador';
import { describe, expect, it } from 'vitest';
import { carregarCatalogo } from '../../server/src/catalogo.ts';
import { fluxosDe, sentidos } from '../src/montagem/fluxos.ts';
import { Ocupacao, tracarFio, type P3 } from '../src/montagem/rota.ts';

const cat = carregarCatalogo(resolve(import.meta.dirname, '../../../catalogo'));
const montar = (id: string): Montagem => { const r = montarProtoboard(cat.modelos.find((m) => m.id === id)!.conteudo, cat); if (!r.ok) throw new Error(r.motivo); return r.montagem; };
const retrato = (m: Montagem, parte: { nivel: boolean; pwm?: number; modo?: 'saida' | 'entrada' }, acessos: Record<string, number> = {}): Retrato => ({
  us: 0, avisos: [], tracos: { passoUs: 1, inicioUs: 0, sinais: [] },
  pinos: m.placa!.pinos.flatMap((p) => (p.gpio === undefined ? [] : [{ gpio: p.gpio, nome: p.id, usadoPor: 'x', modo: parte.modo ?? 'saida', pwm: parte.pwm ?? null, nivel: parte.nivel, volts: 0 }])),
  pecas: m.pecas.filter((p) => p.item).map((p) => ({ itemId: p.id, ref: p.ref, alimentacao: null, estado: null, acessos: acessos[p.id] ?? 0 })),
});

describe('sinais nos fios', () => {
  it('o fio que sai da placa tem o começo no lado dela, mesmo depois de um resistor', () => {
    const m = montar('sensor-presenca'), s = sentidos(m);
    for (const f of m.fios) {
      const daPlaca = (e: typeof f.de) => e.ponta?.item === PLACA || m.pecas.find((p) => p.id === PLACA)!.pernas.some((q) => q.furo && e.furo && q.furo.c === e.furo.c && (q.furo.l < 'f') === (e.furo.l < 'f') && !/[TB]/.test(e.furo.l));
      if (daPlaca(f.de) !== daPlaca(f.para)) expect(s.get(f.id), f.id).toBe(daPlaca(f.de));
    }
  });
  it('nível, PWM e sentido vêm dos pinos, e a alimentação não ganha pulsos', () => {
    const m = montar('sensor-presenca'), alto = fluxosDe(m, retrato(m, { nivel: true }), new Set()), baixo = fluxosDe(m, retrato(m, { nivel: false }), new Set());
    expect([...alto.values()].flat().every((f) => f.tipo === 'sai' && f.cheio === 1)).toBe(true);
    expect([...baixo.values()].flat().every((f) => f.cheio === 0)).toBe(true);
    for (const i of alto.keys()) expect(['gnd', 'alimentacao']).not.toContain(m.redes[i]!.sinal);
    expect([...fluxosDe(m, retrato(m, { nivel: true, pwm: 0.25 }), new Set()).values()].flat()[0]!.cheio).toBe(0.25);
    expect([...fluxosDe(m, retrato(m, { nivel: true, modo: 'entrada' }), new Set()).values()].flat().every((f) => f.tipo === 'entra')).toBe(true);
    // A rede entre o resistor e o LED repete o sinal do pino.
    const led = m.pecas.find((p) => p.componente?.forma === 'led')!, rede = m.redes.findIndex((r) => r.pontas.some((q) => q.item === led.id) && r.sinal !== 'gnd');
    expect(alto.get(rede)?.[0]?.tipo).toBe('sai');
  });
  it('dados só aparecem quando houve conversa com a peça', () => {
    const m = montar('monitor-ambiente-esp32c3'), oled = m.pecas.find((p) => p.componente?.forma === 'oled')!.id, r = retrato(m, { nivel: true }, { [oled]: 3 });
    const redes = m.redes.flatMap((x, i) => (x.sinal === 'comunicacao' && x.pontas.some((p) => p.item === oled) ? [i] : []));
    expect(redes.length).toBe(2);
    for (const i of redes) { expect(fluxosDe(m, r, new Set()).get(i)).toEqual([]); expect(fluxosDe(m, r, new Set([oled])).get(i)?.[0]?.tipo).toBe('dados'); }
  });
});

describe('trajeto dos fios em 3D', () => {
  /** Parede entre as pontas: x = 5, de z -4 a 4, com 6 de altura. */
  const p = [[5, 0, -4], [5, 0, 4], [5, 6, 4], [5, 6, -4]].flat(), i = [0, 1, 2, 0, 2, 3], a = { p: [0, 0, 0], dir: [0, 1, 0] } as const, z = { p: [10, 0, 0], dir: [0, 1, 0] } as const;
  const fura = (c: P3[]) => c.some((q, k) => { const w = c[k + 1]; if (!w || (q[0] - 5) * (w[0] - 5) > 0) return false; const t = (5 - q[0]) / (w[0] - q[0]), y = q[1] + t * (w[1] - q[1]), x = q[2] + t * (w[2] - q[2]); return y < 6 && Math.abs(x) < 4; });
  it('contorna a peça que está no caminho e, sem ela, segue baixo', () => {
    const livre = tracarFio(a, z, new Ocupacao(), -10, 1), espaco = new Ocupacao(); espaco.malha(p, i);
    expect(fura(livre)).toBe(true);
    const curva = tracarFio(a, z, espaco, -10, 1);
    expect(fura(curva)).toBe(false); expect(curva[0]).toEqual(a.p); expect(curva.at(-1)).toEqual(z.p);
  });
});
