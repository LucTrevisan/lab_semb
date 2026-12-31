import { PLACA, tiraDe, type Extremo, type Montagem } from '@openlab/core';
import type { Retrato } from '@openlab/simulador';

/** Sentido do que passa por um fio: da placa, para a placa ou dados nos dois sentidos. "cheio" é a fração do tempo com sinal, de 0 a 1. */
export interface Fluxo { tipo: 'sai' | 'entra' | 'dados'; cheio: number }
export const COR_FLUXO = { sai: '#ffb020', entra: '#28c7e8', dados: '#c77dff' } as const;

/** Para cada fio, se o começo dele está mais perto da placa que o fim. Segue as tiras da protoboard. */
export function sentidos(m: Montagem): Map<string, boolean> {
  const no = (e: Extremo) => (e.furo ? tiraDe(e.furo) : `${e.ponta!.item} ${e.ponta!.pino}`), longe = new Map<string, number>(), vizinhos = new Map<string, string[]>();
  const juntar = (a: string, b: string) => { for (const [x, y] of [[a, b], [b, a]] as const) vizinhos.set(x, [...(vizinhos.get(x) ?? []), y]); };
  for (const f of m.fios) juntar(no(f.de), no(f.para));
  // O sinal atravessa os resistores.
  for (const p of m.pecas) if (p.componente?.forma === 'resistor' && p.pernas.length === 2 && p.pernas.every((q) => q.furo)) juntar(tiraDe(p.pernas[0]!.furo!), tiraDe(p.pernas[1]!.furo!));
  const fila: string[] = [];
  for (const q of m.pecas.find((p) => p.id === PLACA)?.pernas ?? []) { const k = q.furo ? tiraDe(q.furo) : `${PLACA} ${q.pino}`; if (!longe.has(k)) { longe.set(k, 0); fila.push(k); } }
  for (let i = 0; i < fila.length; i++) for (const v of vizinhos.get(fila[i]!) ?? []) if (!longe.has(v)) { longe.set(v, longe.get(fila[i]!)! + 1); fila.push(v); }
  return new Map(m.fios.map((f) => [f.id, (longe.get(no(f.de)) ?? Infinity) <= (longe.get(no(f.para)) ?? Infinity)]));
}

/** Pulsos de cada rede, tirados do nível dos pinos e das conversas contadas pelo simulador. */
export function fluxosDe(m: Montagem, r: Retrato, conversas: ReadonlySet<string>): Map<number, Fluxo[]> {
  const fluxos = new Map<number, Fluxo[]>(), gpio = new Map(m.placa?.pinos.flatMap((p) => (p.gpio === undefined ? [] : [[p.id, p.gpio] as const])) ?? []), pino = new Map(r.pinos.map((p) => [p.gpio, p]));
  const comDados = new Set(r.pecas.filter((p) => p.acessos > 0).map((p) => p.itemId));
  m.redes.forEach((rede, i) => {
    const g = rede.pontas.map((p) => (p.item === PLACA ? gpio.get(p.pino) : undefined)).find((x) => x !== undefined), p = g === undefined ? undefined : pino.get(g);
    if (!p) return;
    // Numa rede de dados, o nível parado não diz nada: só a conversa aparece.
    if (rede.pontas.some((q) => comDados.has(q.item))) { fluxos.set(i, rede.pontas.some((q) => conversas.has(q.item)) ? [{ tipo: 'dados', cheio: 0.7 }] : []); return; }
    fluxos.set(i, [{ tipo: p.modo === 'saida' ? 'sai' : 'entra', cheio: p.pwm ?? (p.nivel ? 1 : 0) }]);
  });
  // O sinal continua do outro lado de um resistor em série.
  for (const q of m.pecas) if (q.componente?.forma === 'resistor') {
    const lados = q.componente.pinos.map((p) => m.redes.findIndex((x) => x.pontas.some((y) => y.item === q.id && y.pino === p.id)));
    for (const [a, b] of [lados, [...lados].reverse()]) { const f = fluxos.get(a!); if (f?.[0]?.tipo === 'sai' && b! >= 0 && !fluxos.has(b!) && !['gnd', 'alimentacao'].includes(m.redes[b!]!.sinal)) fluxos.set(b!, f); }
  }
  return fluxos;
}
