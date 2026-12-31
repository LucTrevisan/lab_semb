import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { conteudoVazio, type ConteudoProjeto } from '../../packages/core/src/index.ts';
import { base, finalizar, foto, modelo, page, passo, repositorio, salvo, temp } from './base.ts';

const lido = async (id: string): Promise<ConteudoProjeto> => { await salvo(page); return repositorio.obter(id)!.conteudo; };
const pino = (p: Page, item: string, nome: string) => p.locator(`[data-item="${item}"][data-pino="${nome}"]`);
async function centro(item: string, nome: string) {
  const c = (await pino(page, item, nome).locator('circle').first().boundingBox())!;
  return { x: c.x + c.width / 2, y: c.y + c.height / 2 };
}
const linhas = () => page.getByRole('table', { name: 'Ligações do projeto' }).locator('tbody tr');

const novo = repositorio.criar({
  ...conteudoVazio('Botão e LED'), placaId: 'arduino-uno',
  itens: [{ id: 'b', ref: 'SW1', componenteId: 'botao', parametros: {} }, { id: 'l', ref: 'LED1', componenteId: 'led', parametros: { cor: 'Verde' } }],
});

await passo('liga arrastando de um pino ao outro e tocando nos dois', async () => {
  await page.goto(`${base}/projetos/${novo.id}/ligacoes`);
  const [a, b] = [await centro('placa', 'GPIO2'), await centro('b', '1')];
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await page.mouse.up();
  await linhas().nth(0).waitFor();
  for (const [item, nome] of [['b', '2'], ['placa', 'GND1']] as const) { const p = await centro(item, nome); await page.mouse.click(p.x, p.y); }
  await linhas().nth(1).waitFor();
  assert.deepEqual((await lido(novo.id)).ligacoes.map((l) => [l.de, l.para]), [
    [{ item: 'placa', pino: 'GPIO2' }, { item: 'b', pino: '1' }], [{ item: 'b', pino: '2' }, { item: 'placa', pino: 'GND1' }],
  ]);
  assert.match(await linhas().nth(1).innerText(), /GND\s+Preto/);
});

await passo('liga pelo formulário e recusa ligação repetida', async () => {
  const form = page.getByRole('region', { name: 'Nova ligação' });
  const preencher = async () => {
    await form.getByLabel('Origem: peça').selectOption('placa');
    await form.getByLabel('Origem: pino').selectOption('GPIO9');
    await form.getByLabel('Destino: peça').selectOption('l');
    await form.getByLabel('Destino: pino').selectOption('A');
    await form.getByRole('button', { name: 'Ligar pinos' }).click();
  };
  await preencher();
  await linhas().nth(2).waitFor();
  await preencher();
  await form.getByText('já estão ligados').waitFor();
  assert.equal(await linhas().count(), 3);
});

await passo('edita pinos, sinal e cor de uma ligação', async () => {
  await page.getByRole('button', { name: 'Editar Placa.D9 com LED1.A' }).click();
  const painel = page.getByRole('region', { name: 'Ligação selecionada' });
  await painel.getByLabel('Origem: pino').selectOption('GPIO10');
  await painel.getByRole('button', { name: 'Alterar pinos' }).click();
  await painel.getByLabel('Cor do fio').selectOption('amarelo');
  await painel.getByLabel('Tipo de sinal').selectOption('analogico');
  const l = (await lido(novo.id)).ligacoes[2]!;
  assert.deepEqual([l.de.pino, l.cor, l.sinal], ['GPIO10', 'amarelo', 'analogico']);
});

await passo('leva a ponta do fio a outro GPIO com o mouse', async () => {
  const l = page.locator.bind(page), levar = async (item: string, nome: string, p = 'de') => {
    const alca = (await l(`[data-alca="${p}"]`).locator('circle').last().boundingBox())!, fim = await centro(item, nome);
    await page.mouse.move(alca.x + alca.width / 2, alca.y + alca.height / 2);
    await page.mouse.down();
    await page.mouse.move(fim.x, fim.y, { steps: 6 });
    await page.mouse.up();
  };
  const primeira = async () => { const x = (await lido(novo.id)).ligacoes[0]!; return [x.de.pino, x.para.pino]; };
  await page.getByRole('button', { name: 'Editar Placa.D2 com SW1.1' }).click();
  await l('svg [data-alca]').first().scrollIntoViewIfNeeded();
  await foto('alcas');
  await levar('placa', 'GPIO7');
  await page.getByText('Fio levado de Placa.D2 para Placa.D7').waitFor();
  assert.deepEqual(await primeira(), ['GPIO7', '1']);
  // As duas pontas no mesmo pino: a troca é recusada e nada muda.
  await levar('b', '1');
  await page.getByText('Escolha dois pinos diferentes').waitFor();
  assert.deepEqual(await primeira(), ['GPIO7', '1']);
  // Soltar no vazio mantém o fio.
  const alca = (await l('[data-alca="de"]').boundingBox())!;
  await page.mouse.move(alca.x + alca.width / 2, alca.y + alca.height / 2);
  await page.mouse.down(); await page.mouse.move(alca.x + 5, alca.y + 200, { steps: 3 }); await page.mouse.up();
  assert.deepEqual(await primeira(), ['GPIO7', '1']);
  await page.keyboard.press('Control+z');
  assert.deepEqual(await primeira(), ['GPIO2', '1']);
  // No esquemático e na outra ponta, o gesto é o mesmo.
  await page.getByRole('link', { name: 'Esquemático' }).click();
  await page.getByRole('group', { name: 'Esquemático' }).waitFor();
  await page.getByRole('button', { name: 'Editar Placa.D2 com SW1.1' }).click();
  await l('svg [data-alca]').first().scrollIntoViewIfNeeded();
  await foto('alcas-esquematico');
  await levar('l', 'K', 'para');
  assert.deepEqual(await primeira(), ['GPIO2', 'K']);
  await page.keyboard.press('Control+z');
  assert.deepEqual(await primeira(), ['GPIO2', '1']);
  await page.getByRole('link', { name: 'Montagem' }).click();
});

await passo('move, desfaz, refaz e remove com a tecla Delete', async () => {
  const antes = (await lido(novo.id)).posicoes.b!;
  await page.locator('[data-elemento="b"]').scrollIntoViewIfNeeded();
  const corpo = (await page.locator('[data-elemento="b"]').boundingBox())!;
  await page.mouse.move(corpo.x + corpo.width / 2, corpo.y + corpo.height / 2);
  await page.mouse.down();
  await page.mouse.move(corpo.x + corpo.width / 2, corpo.y + corpo.height / 2 + 60, { steps: 4 });
  await page.mouse.up();
  await page.getByRole('region', { name: 'Peça selecionada' }).waitFor();
  const depois = (await lido(novo.id)).posicoes.b!;
  assert(depois.y > antes.y, 'a peça deveria ter descido');
  await page.keyboard.press('Control+z');
  assert.deepEqual((await lido(novo.id)).posicoes.b, antes);
  await page.keyboard.press('Control+y');
  assert.deepEqual((await lido(novo.id)).posicoes.b, depois);
  await page.getByRole('button', { name: 'Editar SW1.2 com Placa.GND' }).click();
  await page.keyboard.press('Delete');
  assert.equal((await lido(novo.id)).ligacoes.length, 2);
});

await passo('avisa curto entre alimentação e GND', async () => {
  const c = repositorio.criar({ ...conteudoVazio('Curto'), placaId: 'arduino-uno', ligacoes: [{ id: 'x', de: { item: 'placa', pino: '5V' }, para: { item: 'placa', pino: 'GND1' }, sinal: null, cor: null }] });
  await page.goto(`${base}/projetos/${c.id}/ligacoes`);
  await page.getByRole('alert').getByText('curto-circuito').waitFor();
});

const validacao = repositorio.criar(modelo);
await passo('projeto de validação: toda ligação aparece nas vistas e é editável', async () => {
  await page.goto(`${base}/projetos/${validacao.id}/ligacoes`);
  await page.getByText(`Ligações (${modelo.ligacoes.length})`).waitFor();
  assert.equal(await page.locator('svg g[data-ligacao]').count(), modelo.ligacoes.length);
  assert.equal(await page.getByRole('button', { name: /^Editar / }).count(), modelo.ligacoes.length);
  await foto('montagem');
  await page.getByRole('link', { name: 'Esquemático' }).click();
  await page.getByRole('group', { name: 'Esquemático' }).waitFor();
  // Ligações de GND e 3V3 viram um símbolo por pino; as demais continuam como fios.
  const deRede = modelo.ligacoes.filter((l) => [l.de.pino, l.para.pino].some((p) => p === '3V3' || p === 'GND'));
  const pinosDeRede = new Set(deRede.flatMap((l) => [l.de, l.para].map((p) => `${p.item}/${p.pino}`)));
  assert.equal(await page.locator('svg g[data-ligacao]').count(), modelo.ligacoes.length - deRede.length + pinosDeRede.size);
  await foto('esquematico');
  await page.getByRole('link', { name: 'Blocos' }).click();
  await page.getByText('I2C', { exact: true }).waitFor();
  assert.equal(await page.locator('svg g[data-elemento]').count(), 4);
  await foto('blocos');
});

await passo('trocar de placa avisa e pode ser desfeito', async () => {
  await page.goto(`${base}/projetos/${validacao.id}/componentes`);
  await page.getByLabel('Placa controladora').selectOption('esp32-devkit');
  await page.getByText('As 12 ligações com a placa anterior foram removidas').waitFor();
  assert.equal((await lido(validacao.id)).ligacoes.length, 4);
  await page.getByRole('status').getByRole('button', { name: 'Desfazer' }).click();
  assert.deepEqual((await lido(validacao.id)).ligacoes, modelo.ligacoes);
});

await passo('lista de materiais: quantidades, preços, item extra e CSV', async () => {
  await page.getByRole('link', { name: 'Lista de materiais' }).click();
  await page.getByLabel('Preço de Resistor 1/4 W 220 Ω').fill('0,15');
  await page.getByLabel('Quantidade de Resistor 1/4 W 220 Ω').fill('10');
  await page.getByLabel('Preço de ESP32-C3 Super Mini').fill('25');
  await page.getByLabel('Já tenho Sensor DHT22 (AM2302)').check();
  await page.getByLabel('Incluir outro item').fill('Caixa plástica');
  await page.getByRole('button', { name: 'Incluir' }).click();
  await page.getByLabel('Preço de Caixa plástica').fill('abc');
  await page.getByText('use o formato 12,50').waitFor();
  await page.getByLabel('Preço de Caixa plástica').fill('8,50');
  await page.keyboard.press('Enter');
  await page.getByText('Falta comprar: R$ 35,00').waitFor();
  await foto('materiais');
  const [arquivo] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Baixar CSV' }).click()]);
  await arquivo.saveAs(join(temp, 'm.csv'));
  const csv = readFileSync(join(temp, 'm.csv'), 'utf8');
  assert.match(csv, /R1, R2, R3;Resistor 1\/4 W;220 Ω;3;10;0,15;1,50;Não/);
  assert.match(csv, /;Caixa plástica;;0;1;8,50;8,50;Não/);
  await salvo(page);
  await page.reload();
  await page.getByText('Falta comprar: R$ 35,00').waitFor();
  await page.emulateMedia({ media: 'print' });
  await foto('impressao');
  assert.equal(await page.getByRole('button', { name: 'Baixar CSV' }).isVisible(), false);
  await page.emulateMedia({ media: 'screen' });
});

await finalizar();
