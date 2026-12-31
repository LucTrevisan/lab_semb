import { describe, expect, it } from 'vitest';
import {
  adicionarItem, conferirMontagem, conteudoVazio, encaixesDe, furoExiste, ligarAutomaticamente, montarProtoboard, moverPeca, nomeFuro, passosMontagem,
  PLACA, removerItem, type ConteudoProjeto, type Montagem,
} from '../src/index.ts';
import { cat, montar } from './montar.ts';

const pronta = (c: ConteudoProjeto): Montagem => { const r = montarProtoboard(c, cat); if (!r.ok) throw new Error(r.motivo); return r.montagem; };
const modelo = cat.modelos.find((m) => m.id === 'monitor-ambiente-esp32c3')!.conteudo;

describe('protoboard', () => {
  it('conhece os furos', () => {
    expect(furoExiste({ l: 'a', c: 63 }, 1)).toBe(true);
    expect(furoExiste({ l: 'a', c: 64 }, 1)).toBe(false);
    expect(Array.from({ length: 63 }, (_, i) => furoExiste({ l: 'T+', c: i + 1 }, 1)).filter(Boolean)).toHaveLength(50);
    expect(nomeFuro({ l: 'c', c: 65 })).toBe('c2 da protoboard 2');
  });

  it.each(cat.modelos.map((m) => [m.id, m.conteudo] as const))('monta %s com o mesmo circuito do projeto', (_, c) => {
    const m = pronta(c);
    expect(conferirMontagem(c, cat, m)).toEqual([]);
    expect(new Set(m.pecas.map((p) => p.id)).size).toBe(1 + c.itens.filter((i) => cat.componentes.find((k) => k.id === i.componenteId)!.pinos.length).length);
  });

  it('a conferência encontra fio trocado, fio a menos e furo repetido', () => {
    const m = pronta(modelo);
    const sinal = m.fios.find((f) => m.redes[f.rede]!.sinal === 'gnd')!, outro = m.fios.find((f) => m.redes[f.rede]!.sinal === 'alimentacao')!;
    expect(conferirMontagem(modelo, cat, { ...m, fios: m.fios.filter((f) => f !== sinal) }).join()).toMatch(/interrompida/);
    expect(conferirMontagem(modelo, cat, { ...m, fios: m.fios.map((f) => (f === sinal ? { ...f, para: outro.para } : f)) }).join()).toMatch(/usam o furo/);
    const livre = { furo: { l: outro.para.furo!.l === 'a' ? 'b' : 'a', c: 60 }, ponta: null, x: 0, y: 0 };
    expect(conferirMontagem(modelo, cat, { ...m, fios: [...m.fios, { ...sinal, id: 'x', de: { ...livre, furo: { l: 'T-', c: 57 } }, para: { ...livre, furo: { l: outro.de.furo!.l.startsWith('B') ? 'B+' : 'T+', c: 57 } } }] }).join()).toMatch(/unidas|usam o furo/);
  });

  it('monta combinações sorteadas de peças em todas as placas', () => {
    let s = 7;
    const sorteio = (n: number) => (s = (s * 48271) % 2147483647) % n;
    const usaveis = cat.componentes.filter((k) => k.pinos.length && k.codigo);
    let montados = 0, semEspaco = 0;
    for (let i = 0; i < 42; i++) {
      let c: ConteudoProjeto = { ...conteudoVazio('T'), placaId: cat.placas[i % cat.placas.length]!.id };
      for (let n = 0; n < 2 + sorteio(7); n++) c = adicionarItem(c, usaveis[sorteio(usaveis.length)]!, `p${n}`);
      c = ligarAutomaticamente(c, cat, (() => { let k = 0; return () => `n${k++}`; })()).conteudo;
      const r = montarProtoboard(c, cat);
      if (r.ok) { montados++; expect(conferirMontagem(c, cat, r.montagem)).toEqual([]); } else { semEspaco++; expect(r.motivo).toMatch(/espaço|furos livres/); }
    }
    expect(semEspaco).toBe(0);
    expect(montados).toBe(42);
  });

  it('move uma peça sem mexer nas outras e recusa lugar ocupado', () => {
    const m = pronta(modelo);
    const id = modelo.itens.find((i) => i.componenteId === 'dht22')!.id;
    const longe = moverPeca(modelo, cat, m, id, 30, 0);
    if (!('conteudo' in longe)) throw new Error(longe.motivo);
    const novo = pronta(longe.conteudo);
    expect(encaixesDe(novo)[id]![0]!.c).toBe(encaixesDe(m)[id]![0]!.c + 30);
    const { [id]: _a, ...antes } = encaixesDe(m), { [id]: _b, ...depois } = encaixesDe(novo);
    expect(depois).toEqual(antes);
    expect(moverPeca(modelo, cat, m, id, -10, 0)).toHaveProperty('motivo');
    expect(moverPeca(modelo, cat, m, PLACA, 1, 0)).toHaveProperty('motivo');
    expect(removerItem(longe.conteudo, id).encaixes[id]).toBeUndefined();
  });

  it('a mesma entrada dá sempre a mesma montagem, e os passos citam todos os fios e peças', () => {
    const m = pronta(modelo);
    expect(pronta(modelo)).toEqual(m);
    const passos = passosMontagem(m);
    expect(passos.flatMap((p) => p.fios).sort()).toEqual(m.fios.map((f) => f.id).sort());
    expect(passos.flatMap((p) => p.pecas).sort()).toEqual(m.pecas.map((p) => p.id).sort());
  });

  it('usa mais protoboards quando falta espaço', () => {
    const n = 30;
    const c = montar('arduino-uno', Array.from({ length: n }, (_, i) => `u${i}:hc-sr04`).join('|'), Array.from({ length: n }, (_, i) => `placa.5V u${i}.VCC|placa.GND1 u${i}.GND`).join('|'));
    expect(pronta(c).protoboards).toBeGreaterThan(1);
  });
});
