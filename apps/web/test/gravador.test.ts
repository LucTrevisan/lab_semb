import { conteudoVazio } from '@openlab/core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ErroConflito, Gravador, type EstadoGravacao } from '../src/dados/gravador.ts';

const c = (nome: string) => conteudoVazio(nome);
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

it('agrupa alterações rápidas em um só envio', async () => {
  const enviar = vi.fn(async (r: number) => ({ revisao: r + 1 }));
  const g = new Gravador(1, enviar, () => {});
  g.alterar(c('a')); g.alterar(c('b'));
  await vi.runAllTimersAsync();
  expect(enviar.mock.calls).toEqual([[1, c('b')]]);
  expect(g.temPendencia).toBe(false);
});

it('envia o que mudou durante um envio, com a revisão nova', async () => {
  let liberar = () => {};
  const enviar = vi.fn((r: number) => new Promise<{ revisao: number }>((ok) => { liberar = () => ok({ revisao: r + 1 }); }));
  const g = new Gravador(1, enviar, () => {});
  g.alterar(c('a'));
  const fim = g.gravarAgora();
  g.alterar(c('b'));
  liberar(); await vi.advanceTimersByTimeAsync(0);
  liberar(); await fim;
  expect(enviar.mock.calls).toEqual([[1, c('a')], [2, c('b')]]);
});

it('mantém a alteração quando a rede falha e permite tentar de novo', async () => {
  const estados: EstadoGravacao[] = [];
  const enviar = vi.fn(async (r: number) => ({ revisao: r + 1 })).mockRejectedValueOnce(new Error('sem rede'));
  const g = new Gravador(1, enviar, (e) => estados.push(e));
  g.alterar(c('a'));
  await vi.runAllTimersAsync();
  expect(g.temPendencia).toBe(true);
  await g.gravarAgora();
  expect(estados).toEqual(['pendente', 'salvando', 'erro', 'salvando', 'salvo']);
});

it('para de enviar depois de um conflito', async () => {
  const enviar = vi.fn(async () => { throw new ErroConflito('conflito'); });
  const g = new Gravador(1, enviar, () => {});
  g.alterar(c('a')); await vi.runAllTimersAsync();
  g.alterar(c('b')); await vi.runAllTimersAsync();
  expect(enviar).toHaveBeenCalledTimes(1);
});
