import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { ConteudoProjeto, montarGabinete, type Gabinete, type Solido } from '@openlab/core';
import Modulo, { type Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { carregarCatalogo } from '../../server/src/catalogo.ts';
import { criarLetras } from '../src/gabinete/letras.ts';
import { avaliar, malhaDe, naMesa, paraStl } from '../src/gabinete/solido.ts';

const exigir = createRequire(import.meta.url), cat = carregarCatalogo(new URL('../../../catalogo', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const m = await Modulo();
const letras = criarLetras((exigir('opentype.js') as typeof import('opentype.js')).parse, new Uint8Array(readFileSync(exigir.resolve('@fontsource/archivo/files/archivo-latin-600-normal.woff'))).buffer as ArrayBuffer);
beforeAll(() => m.setup());
const solido = (s: Solido) => avaliar(m, s, letras);
type Op = Partial<ConteudoProjeto['gabinete']>;
function caixa(id: string, op: Op = {}): Gabinete { const c = cat.modelos.find((x) => x.id === id)!.conteudo, r = montarGabinete({ ...c, gabinete: { ...c.gabinete, ...op } }, cat); if (!r.ok) throw new Error(r.motivo); return r.gabinete; }
const cubo = (w: number, d: number, h: number, x: number, y: number, z: number): Manifold => m.Manifold.cube([w, d, h]).translate([x, y, z]);

describe('gabinete', () => {
  it.each(cat.modelos.flatMap((x) => [[x.id, 'pcb'], [x.id, 'protoboard']] as const))('%s com %s: base e tampa fechadas, inteiras e sem tocar nas peças', (id, conteudo) => {
    const g = caixa(id, { conteudo }), base = solido(g.base), tampa = solido(g.tampa);
    expect(g.avisos.filter((a) => a.nivel === 'erro')).toEqual([]);
    expect(base.intersect(tampa).volume()).toBeLessThan(0.01);
    for (const s of [base, tampa]) {
      expect(s.status()).toBe('NoError'); expect(s.decompose()).toHaveLength(1);
      for (const c of g.corpos) expect(s.intersect(cubo(c.w, c.d, c.h, c.x, c.y, c.z)).volume(), c.nome).toBeLessThan(0.5);
    }
    // Um plugue reto entra pela abertura do USB e chega ao interior.
    const usb = g.recortes.find((r) => r.motivo === 'USB')!;
    expect(['esquerda', 'direita']).toContain(usb.face);
    const y = usb.face === 'esquerda' ? g.externo.y - usb.x : usb.x, x = usb.face === 'esquerda' ? -5 : g.externo.x - 3.5;
    expect(base.intersect(cubo(8.5, usb.largura - 0.2, usb.altura - 0.2, x, y - usb.largura / 2 + 0.1, usb.y - usb.altura / 2 + 0.1)).volume()).toBeLessThan(0.01);
  });

  it('respeita a parede pedida e a abertura do usuário', () => {
    const semFuro = solido(caixa('irrigacao-automatica', { ventilacao: false }).base).volume(), g = caixa('irrigacao-automatica', { ventilacao: false, aberturas: [{ id: 'a', face: 'frente', forma: 'circulo', x: 20, y: 35, largura: 6, altura: 6 }] });
    expect(semFuro - solido(g.base).volume()).toBeCloseTo(Math.PI * 9 * 2, 0);
    expect(caixa('irrigacao-automatica', { paredeMm: 3 }).externo.z - caixa('irrigacao-automatica').externo.z).toBeCloseTo(2);
  });
  it('avisa quando a abertura ou a peça da tampa fica em lugar impossível', () => {
    expect(caixa('irrigacao-automatica', { aberturas: [{ id: 'a', face: 'tampa', forma: 'circulo', x: 1, y: 1, largura: 10, altura: 10 }] }).avisos.some((a) => a.nivel === 'erro')).toBe(true);
    const g = caixa('irrigacao-automatica'), k = g.pecasTampa[0]!;
    expect(caixa('irrigacao-automatica', { naTampa: { [k.id]: { x: 0, y: 0 } } }).avisos.some((a) => a.nivel === 'erro')).toBe(true);
  });
  it('exporta STL apoiado na mesa, com a tampa virada e o volume preservado', () => {
    const t = solido(caixa('irrigacao-automatica').tampa), malha = malhaDe(naMesa(t, true)), stl = paraStl(malha), v = new DataView(stl.buffer), n = v.getUint32(80, true);
    expect(stl.length).toBe(84 + n * 50); expect(n).toBeGreaterThan(100);
    let min = Infinity; for (let i = 2; i < malha.vertices.length; i += 3) min = Math.min(min, malha.vertices[i]!);
    expect(min).toBeCloseTo(0, 4); expect(malha.volumeMm3).toBeCloseTo(t.volume(), 1);
    // Virada, a face lisa fica embaixo: a primeira camada é quase toda preenchida.
    expect(naMesa(t, true).trimByPlane([0, 0, -1], -0.2).volume()).toBeGreaterThan(naMesa(t, false).trimByPlane([0, 0, -1], -0.2).volume() * 5);
  });
  it('grava na tampa todas as letras do texto', () => {
    const g = caixa('sensor-presenca', { texto: 'LILI' }), com = solido(g.tampa).volume(), sem = solido(caixa('sensor-presenca', { identificar: false }).tampa).volume();
    // Quatro letras retas: a área de cada uma vem do próprio contorno.
    const l = letras('LILI'), e = Math.min(g.texto!.h / l.altura, g.texto!.w / l.largura), area = l.contornos.reduce((s, c) => s + c.reduce((t, [x, y], i) => { const [a, b] = c[(i + 1) % c.length]!; return t + x * b - a * y; }, 0) / 2, 0) * e * e;
    expect(l.contornos).toHaveLength(4); expect(area).toBeGreaterThan(10); expect(sem - com).toBeCloseTo(area * 0.6, 1);
  });
  it('grava as letras sem espelhar: o "L" tem a haste à esquerda', () => {
    const l = letras('L'), xs = l.contornos[0]!.filter(([, y]) => y > l.altura * 0.6).map(([x]) => x);
    expect(Math.max(...xs)).toBeLessThan(l.largura * 0.5); expect(letras('ção').contornos.length).toBeGreaterThan(3); expect(letras('😀').contornos).toEqual([]);
  });
});
