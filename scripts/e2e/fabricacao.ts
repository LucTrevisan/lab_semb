import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { AdaptadorKicad } from '../../apps/server/src/kicad.ts';

(globalThis as { kicadDeTeste?: AdaptadorKicad }).kicadDeTeste = { versao: async () => '10.0.9', conferir: async () => [], fabricar: async (n) => [{ nome: `${n}-B_Cu.gbl`, dados: new Uint8Array([1]) }] };
const { base, finalizar, foto, modelo, page, passo, repositorio, salvo } = await import('./base.ts');
const { id } = repositorio.criar(modelo), pronta = () => page.locator('[data-pcb=pronta]').waitFor({ timeout: 20_000 }), caixa = () => page.locator('[data-gabinete=pronto]').waitFor({ timeout: 20_000 });
const conteudo = () => repositorio.obter(id)!.conteudo;
async function baixado(nome: string) { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), page.getByRole('button', { name: nome }).click()]); return { nome: d.suggestedFilename(), dados: readFileSync(await d.path()) }; }

await passo('placa: traça tudo a partir das ligações e destaca a rede tocada', async () => {
  await page.goto(`${base}/projetos/${id}/pcb`); await pronta();
  assert.equal(await page.locator('[aria-label="Conferência da placa"]').getAttribute('data-erros'), '0');
  assert.equal(await page.locator('[data-peca]').count() >= 5, true);
  const rede = page.locator('[data-rede]').first(); await rede.click();
  await page.getByRole('region', { name: 'Peça selecionada' }).getByText(/^Rede /).waitFor();
  await foto('pcb');
});
await passo('placa: arrasta, gira, grava e desfaz', async () => {
  const dht = modelo.itens.find((i) => i.componenteId === 'dht22')!, c = (await page.locator(`[data-peca="${dht.id}"]`).boundingBox())!;
  await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2); await page.mouse.down(); await page.mouse.move(c.x + c.width / 2 + 40, c.y + c.height / 2, { steps: 5 }); await page.mouse.up();
  await page.getByRole('button', { name: 'Posicionar tudo de novo' }).waitFor(); await pronta(); await salvo(page);
  const antes = conteudo().pcb.posicoes[dht.id]!;
  await page.getByRole('button', { name: 'Girar', exact: true }).click(); await pronta(); await page.waitForTimeout(900); await salvo(page);
  assert.equal(conteudo().pcb.posicoes[dht.id]!.giro, (antes.giro + 90) % 360);
  await page.getByRole('button', { name: 'Posicionar tudo de novo' }).click();
  await page.getByRole('button', { name: 'Fixar as posições atuais' }).waitFor(); await pronta();
  assert.equal(await page.locator('[aria-label="Conferência da placa"]').getAttribute('data-erros'), '0');
});
await passo('placa: medida inválida é recusada e a válida muda a placa', async () => {
  const campo = page.getByLabel(/^Largura/);
  await campo.fill('5'); await campo.press('Enter'); await page.getByText('Use um valor de 20 a 300.').waitFor();
  await campo.fill('80,5'); await campo.press('Enter'); await page.getByText(/Placa de 80,5 ×/).waitFor({ timeout: 20_000 }); await pronta();
});
await passo('fabricação: projeto do KiCad sempre, Gerber só depois da revisão', async () => {
  const k = await baixado('Baixar projeto do KiCad'); assert.match(k.nome, /-kicad\.zip$/); assert(k.dados.includes('.kicad_pcb') && k.dados.includes('(kicad_sch'));
  await page.getByRole('button', { name: /^Conferir no KiCad/ }).click(); await page.getByText('ERC e DRC do KiCad sem erros nem avisos.').waitFor({ timeout: 60_000 });
  assert(await page.getByRole('button', { name: 'Baixar Gerbers e furação' }).isDisabled());
  await page.getByRole('region', { name: 'Fabricação' }).getByRole('link', { name: 'Verificação' }).click();
  await page.getByLabel('Quem revisou').fill('Prof. Ana');
  for (const x of await page.getByRole('region', { name: 'Revisão humana' }).getByRole('checkbox').all()) await x.check();
  await page.getByRole('region', { name: 'Revisão humana' }).getByRole('button').click();
  await page.locator('[data-situacao=revisado]').waitFor();
  await page.getByRole('navigation', { name: 'Etapas do projeto' }).getByRole('link', { name: /PCB/ }).click(); await pronta();
  const g = await baixado('Baixar Gerbers e furação'); assert.match(g.nome, /-gerber\.zip$/); assert(g.dados.includes('B_Cu.gbl'));
});
await passo('placa: circuito com erro não vira placa', async () => {
  const ruim = repositorio.criar({ ...modelo, ligacoes: modelo.ligacoes.slice(1) }).id;
  await page.goto(`${base}/projetos/${ruim}/pcb`); await page.getByRole('heading', { name: 'A placa depende de um circuito sem erros' }).waitFor();
  assert.equal(await page.locator('[data-peca]').count(), 0);
});
await passo('gabinete: mostra peças em 3D, abre a tampa e fica transparente', async () => {
  await page.goto(`${base}/projetos/${id}/gabinete`); await caixa();
  const medir = () => page.evaluate('gabineteOpenLab.medir()') as Promise<{ tampaY: number; pecas: number; alfa: number; malhas: number }>;
  await page.waitForFunction('window.gabineteOpenLab?.medir().malhas > 5'); assert((await medir()).pecas > 5);
  await foto('gabinete');
  await page.getByLabel('Abrir a tampa').fill('0'); assert.equal((await medir()).tampaY, 0);
  await page.getByLabel('Transparente').check(); assert((await medir()).alfa < 1); await page.waitForTimeout(300); await foto('gabinete-transparente');
  await page.getByLabel('Peças', { exact: true }).uncheck(); assert.equal((await medir()).pecas, 0);
});
await passo('gabinete: move a peça da tampa, muda a parede e adiciona abertura', async () => {
  const p = page.locator('[data-tampa]').first(), idPeca = (await p.getAttribute('data-tampa'))!;
  await p.focus(); await page.keyboard.press('ArrowDown'); await caixa(); await page.getByRole('button', { name: 'Voltar às posições automáticas' }).waitFor(); await page.waitForTimeout(900); await salvo(page);
  assert(conteudo().gabinete.naTampa[idPeca]);
  const parede = page.getByLabel(/^Parede/); await parede.fill('3'); await parede.press('Enter'); await caixa();
  await page.getByRole('button', { name: 'Adicionar abertura' }).click(); await page.getByLabel('Face da abertura 1').waitFor(); await page.waitForTimeout(900); await salvo(page); await caixa();
  assert.equal(conteudo().gabinete.paredeMm, 3); assert.equal(conteudo().gabinete.aberturas.length, 1);
});
await passo('gabinete: STL válido e pacote completo', async () => {
  const s = await baixado('STL da base'); assert.match(s.nome, /-base\.stl$/); assert.equal(s.dados.length, 84 + s.dados.readUInt32LE(80) * 50);
  const z = await baixado('Baixar tudo para impressão'); for (const n of ['gabinete-base.stl', 'gabinete-tampa.stl', 'gabinete-base.scad', 'LEIA-ME.txt']) assert(z.dados.includes(n));
});
await finalizar();
