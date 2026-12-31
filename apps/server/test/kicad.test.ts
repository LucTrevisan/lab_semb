import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { registrarRevisao, type ArquivoZip } from '@openlab/core';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { criarApp } from '../src/app.ts';
import { carregarCatalogo } from '../src/catalogo.ts';
import { criarKicad, ErroKicad, lerDrc, lerErc, type AchadoKicad, type AdaptadorKicad } from '../src/kicad.ts';
import { RepositorioProjetos } from '../src/repositorio.ts';

const pasta = mkdtempSync(join(tmpdir(), 'openlab-kicad-teste-')), repositorio = new RepositorioProjetos(join(pasta, 'b.sqlite'));
const catalogo = carregarCatalogo(join(import.meta.dirname, '../../../catalogo')), conteudo = catalogo.modelos.find((m) => m.id === 'irrigacao-automatica')!.conteudo, revisado = registrarRevisao(conteudo, catalogo, 'Ana', '', '2026-12-30T12:00:00.000Z');
let recebidos: ArquivoZip[] = [], achados: AchadoKicad[] = [], falha: Error | null = null, versao = '10.0.9', gerou = 0;
const falso: AdaptadorKicad = {
  versao: async () => versao,
  conferir: async (_n, a) => { recebidos = a; if (falha) throw falha; return achados; },
  fabricar: async (n) => { gerou++; return [{ nome: `${n}-B_Cu.gbl`, dados: new Uint8Array([1, 2, 3]) }]; },
};
const app = criarApp({ repositorio, catalogo, kicad: falso }), semKicad = criarApp({ repositorio, catalogo });
beforeEach(() => { achados = []; falha = null; versao = '10.0.9'; gerou = 0; });
afterAll(async () => { await app.close(); await semKicad.close(); repositorio.fechar(); rmSync(pasta, { recursive: true, force: true }); });
const enviar = (url: string, payload: object, a = app) => a.inject({ method: 'POST', url: `/api/kicad/${url}`, payload });

// Cada pedido traça a placa de verdade, em uma linha de execução própria.
describe('KiCad no servidor', { timeout: 30_000 }, () => {
  it('informa se existe e se a versão serve', async () => {
    expect((await semKicad.inject('/api/kicad')).json()).toEqual({ ativo: false });
    expect((await app.inject('/api/kicad')).json()).toEqual({ ativo: true, versao: '10.0.9', problema: null });
    versao = '7.0.1'; expect((await app.inject('/api/kicad')).json().problema).toContain('versão 8');
    expect((await enviar('conferir', { conteudo }, semKicad)).statusCode).toBe(503);
  });
  it('gera os arquivos a partir do projeto e devolve os achados', async () => {
    achados = [{ origem: 'placa', nivel: 'alerta', tipo: 'silk_overlap', texto: 'x', itens: [] }];
    const r = await enviar('conferir', { conteudo });
    expect(r.statusCode).toBe(200); expect(r.json().achados).toEqual(achados);
    expect(recebidos.map((a) => a.nome)).toEqual(expect.arrayContaining(['irrigacao-automatica.kicad_pcb', 'irrigacao-automatica.kicad_sch', 'fp-lib-table']));
    expect((await enviar('conferir', { conteudo, arquivos: [] })).statusCode).toBe(400);
  });
  it('só fabrica circuito revisado e placa sem erros', async () => {
    expect((await enviar('fabricacao', { conteudo })).json().codigo).toBe('falta-revisao');
    achados = [{ origem: 'placa', nivel: 'erro', tipo: 'clearance', texto: 'Distância menor que a folga', itens: ['a'] }];
    expect((await enviar('fabricacao', { conteudo: revisado })).json().codigo).toBe('placa-com-erros');
    achados = [];
    const [placa] = conteudo.itens;
    const juntas = { ...revisado, pcb: { ...revisado.pcb, posicoes: Object.fromEntries(['placa', ...conteudo.itens.map((i) => i.id)].map((id) => [id, { x: 40, y: 40, giro: 0 as const }])) } };
    expect(placa).toBeDefined(); expect((await enviar('fabricacao', { conteudo: juntas })).json().codigo).toBe('placa-com-erros');
    const semLigacao = { ...revisado, ligacoes: revisado.ligacoes.slice(1) };
    expect((await enviar('fabricacao', { conteudo: semLigacao })).statusCode).toBe(409);
    expect(gerou).toBe(0);
    const r = await enviar('fabricacao', { conteudo: revisado });
    expect(r.statusCode).toBe(200); expect(r.headers['content-type']).toBe('application/zip'); expect(r.rawPayload.subarray(0, 2).toString()).toBe('PK'); expect(gerou).toBe(1);
  });
  it('explica a falha do programa e continua atendendo', async () => {
    falha = new ErroKicad('O KiCad não concluiu a tarefa.');
    const r = await enviar('conferir', { conteudo });
    expect(r.statusCode).toBe(502); expect(r.json().mensagem).toBe(falha.message);
    falha = null; expect((await enviar('conferir', { conteudo })).statusCode).toBe(200);
  });
  it('lê os relatórios e trata divergência do esquema como erro', () => {
    const v = { severity: 'warning', type: 'net_conflict', description: 'Pad missing net', items: [{ description: 'PTH pad 1' }] };
    expect(lerErc(JSON.stringify({ sheets: [{ violations: [{ ...v, severity: 'error', type: 'power_pin_not_driven' }] }] }))).toEqual([{ origem: 'esquema', nivel: 'erro', tipo: 'power_pin_not_driven', texto: 'Pino de alimentação sem fonte na rede', itens: ['PTH pad 1'] }]);
    const d = lerDrc(JSON.stringify({ violations: [{ ...v, type: 'desconhecido' }], unconnected_items: [], schematic_parity: [v] }));
    expect(d.map((x) => [x.nivel, x.texto])).toEqual([['alerta', 'Pad missing net'], ['erro', 'A placa e o esquema têm redes diferentes']]);
  });
  it('programa inexistente vira mensagem, e não queda do servidor', async () => {
    const k = criarKicad({ OPENLAB_KICAD_CLI: join(pasta, 'nao-existe.exe') }, join(pasta, 'k'))!;
    await expect(k.versao(AbortSignal.timeout(5000))).rejects.toThrow(ErroKicad);
  });
});
