import { resolve } from 'node:path';
import { adicionarItem, conteudoVazio, type ConteudoProjeto } from '@openlab/core';
import { expect, it } from 'vitest';
import { carregarCatalogo } from '../../server/src/catalogo.ts';
import { acharPino, fioReto, fixarPosicoes, posicionar, type Elemento } from '../src/diagrama/geometria.ts';

const cat = carregarCatalogo(resolve(import.meta.dirname, '../../../catalogo'));
const modelo = cat.modelos.find((m) => m.id === 'monitor-ambiente-esp32c3')!.conteudo;
const colisoes = (es: Elemento[]) => es.flatMap((a, i) => es.slice(i + 1).filter((b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).map((b) => `${a.ref}/${b.ref}`));

it('organiza o projeto de validação sem sobreposição e com todos os pinos ligados', () => {
  const es = posicionar(modelo, cat);
  expect(es.map((e) => e.ref).sort()).toEqual(['DS1', 'LED1', 'Placa', 'R1', 'R2', 'R3', 'R4', 'U1']);
  expect(colisoes(es)).toEqual([]);
  for (const l of modelo.ligacoes) for (const p of [l.de, l.para]) expect(acharPino(es, p)).toBeDefined();
});

it('peça nova não move as existentes nem cai sobre elas', () => {
  const fixo = fixarPosicoes(modelo, cat);
  const novo = ['botao', 'l298n', 'dht22'].reduce<ConteudoProjeto>((c, id, i) => adicionarItem(c, cat.componentes.find((x) => x.id === id)!, `n${i}`), fixo);
  const es = posicionar(novo, cat);
  for (const [id, p] of Object.entries(fixo.posicoes)) expect(es.find((e) => e.id === id)).toMatchObject(p);
  expect(es).toHaveLength(11);
  expect(colisoes(es)).toEqual([]);
});

it('organiza qualquer placa com todos os componentes', () => {
  for (const placa of cat.placas) {
    const c = cat.componentes.reduce<ConteudoProjeto>((x, comp) => adicionarItem(x, comp, comp.id), { ...conteudoVazio('T'), placaId: placa.id });
    expect(colisoes(posicionar(c, cat)), placa.id).toEqual([]);
  }
});

it('o fio reto sai do pino para fora da peça', () => {
  for (const [a, b] of [['dir', 'esq'], ['esq', 'dir'], ['dir', 'dir'], ['esq', 'esq']] as const)
    for (const bx of [-300, 300]) {
      const d = fioReto({ x: 0, y: 0, lado: a }, { x: bx, y: 100, lado: b }, 3);
      const h = [...d.matchAll(/H(-?[\d.]+)/g)].map((m) => Number(m[1]));
      expect(Math.sign(h[0]!), d).toBe(a === 'dir' ? 1 : -1);
      expect(Math.sign(h.at(-2)! - bx), d).toBe(b === 'dir' ? 1 : -1);
    }
});
