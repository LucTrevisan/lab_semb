import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { base, contexto, finalizar, foto, modelo, page, passo, repositorio, salvo, temp, vigiar } from './base.ts';

interface Medida { objetos: { id: string; tipo: string; y: number; visivel: boolean }[]; camera: { alpha: number; beta: number; raio: number }; animando: boolean }
const medir = () => page.evaluate('cenaOpenLab.medir()') as Promise<Medida>;
const ate = (condicao: string) => page.waitForFunction(`(() => { const m = window.cenaOpenLab?.medir(); return !!m && (${condicao}); })()`);
const { id } = repositorio.criar(modelo);
const dht = modelo.itens.find((i) => i.componenteId === 'dht22')!;

await passo('protoboard: move com o mouse e com os botões, grava e desfaz', async () => {
  await page.goto(`${base}/projetos/${id}/ligacoes?vista=protoboard`);
  const peca = page.locator(`[data-peca="${dht.id}"]`);
  await peca.waitFor();
  const c = (await peca.boundingBox())!, [x, y] = [c.x + 12, c.y + c.height / 2];
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 260, y, { steps: 6 }); await page.mouse.up();
  await page.getByRole('button', { name: 'Voltar ao encaixe automático' }).waitFor();
  await salvo(page);
  const coluna = () => repositorio.obter(id)!.conteudo.encaixes[dht.id]![0]!.c;
  const antes = coluna();
  assert(antes > 20);
  await peca.click({ position: { x: 12, y: 30 } });
  await page.getByRole('button', { name: 'Mover para direita' }).click();
  await page.locator('[data-estado=pendente], [data-estado=salvando]').first().waitFor({ timeout: 2000 }).catch(() => {});
  await salvo(page);
  assert.equal(coluna(), antes + 1);
  await foto('protoboard-movida');
  await page.getByRole('button', { name: 'Voltar ao encaixe automático' }).click();
  await page.getByRole('button', { name: 'Voltar ao encaixe automático' }).waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Desfazer' }).first().click();
  await page.getByRole('button', { name: 'Voltar ao encaixe automático' }).waitFor();
});

await passo('protoboard: identifica o fio e abre a edição da ligação', async () => {
  await page.evaluate(`document.querySelector('[data-fio]').scrollIntoView({ block: 'center' })`);
  const p = await page.evaluate(`(() => { const c = document.querySelector('[data-fio] path'); const q = c.getPointAtLength(c.getTotalLength() / 2).matrixTransform(c.getScreenCTM()); return { x: q.x, y: q.y }; })()`) as { x: number; y: number };
  await page.mouse.click(p.x, p.y);
  const painel = page.getByRole('region', { name: 'Fio selecionado' });
  await painel.getByRole('button').first().click();
  await page.getByRole('region', { name: 'Ligação selecionada' }).waitFor();
});

await passo('passo a passo mostra só o que já foi montado', async () => {
  await page.getByRole('button', { name: 'Próximo passo' }).click();
  assert.equal(await page.locator('[data-peca]').count(), 0);
  await page.getByRole('button', { name: 'Próximo passo' }).click();
  assert.equal(await page.locator('[data-peca]').count(), 1);
  await page.getByText(/Passo 2 de \d+: Encaixe a placa/).waitFor();
  await page.getByRole('button', { name: 'Mostrar tudo montado' }).click();
  assert(await page.locator('[data-fio]').count() > 5);
});

await passo('3D: gira, vê de cima, separa, oculta fios e identifica a peça tocada', async () => {
  await page.goto(`${base}/projetos/${id}/ligacoes?vista=3d`);
  await ate('m.malhas > 0');
  const inicio = (await medir()).camera;
  await page.getByRole('button', { name: 'Girar para a direita' }).click();
  assert.notEqual((await medir()).camera.alpha, inicio.alpha);
  await page.getByRole('button', { name: 'Ver de cima' }).click();
  await ate('m.camera.beta < 0.05');
  await page.getByLabel('Separar peças').fill('1');
  await ate("m.objetos.filter((o) => o.tipo === 'peca').every((o) => o.y > 4)");
  await page.getByLabel('Separar peças').fill('0');
  await ate('m.objetos.every((o) => o.y < 0.1)');
  await page.getByLabel('Fios').uncheck();
  await ate("m.objetos.every((o) => o.tipo === 'peca' || !o.visivel)");
  await page.getByLabel('Fios').check();
  await page.getByLabel('Ver por dentro').check();
  await page.getByText('lâminas coloridas').waitFor();
  await page.getByLabel('Ver por dentro').uncheck();
  await page.getByLabel('Etiquetas').uncheck();
  // Procura as peças tocando em uma grade de pontos.
  await page.getByRole('button', { name: 'Ver em perspectiva' }).click();
  await page.locator('canvas').scrollIntoViewIfNeeded();
  const c = (await page.locator('canvas').boundingBox())!;
  const painel = page.getByRole('region', { name: 'Encaixe da peça' });
  let achou = false;
  for (let i = 3; i < 8 && !achou; i++) for (let j = 3; j < 8 && !achou; j++) { await page.mouse.click(c.x + (c.width * i) / 11, c.y + (c.height * j) / 11); await page.waitForTimeout(120); achou = await painel.isVisible(); }
  assert(achou, 'nenhum toque identificou uma peça');
  assert.match(await painel.innerText(), /Ligado a/);
  await foto('3d-peca');
});

await passo('3D: etiqueta seleciona a peça, a cena gira sozinha e vira imagem', async () => {
  await page.getByLabel('Etiquetas').check();
  await page.locator(`[data-etiqueta="${dht.id}"]`).click();
  await page.getByRole('region', { name: 'Encaixe da peça' }).getByRole('heading', { name: /DHT22/ }).waitFor();
  const alpha = (await medir()).camera.alpha;
  await page.getByLabel('Girar sozinho').check();
  await ate(`m.camera.alpha > ${alpha} + 0.05`);
  await page.getByLabel('Girar sozinho').uncheck();
  const espera = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Baixar imagem' }).click();
  const arquivo = join(temp, 'm.png');
  await (await espera).saveAs(arquivo);
  const b = readFileSync(arquivo);
  assert.equal(b.toString('latin1', 1, 4), 'PNG');
  assert(b.length > 50_000, 'a imagem parece vazia');
});

await passo('biblioteca: a ficha mostra a peça em 3D', async () => {
  const p = vigiar(await contexto.newPage());
  for (const rota of ['componentes/hc-sr04', 'componentes/protoboard-830', 'placas/arduino-uno']) {
    await p.goto(`${base}/${rota}`);
    await p.waitForFunction('window.pecaOpenLab?.medir().malhas > 0');
    const antes = await p.evaluate('pecaOpenLab.medir().alpha');
    await p.getByRole('button', { name: 'Girar para a direita' }).click();
    assert.notEqual(await p.evaluate('pecaOpenLab.medir().alpha'), antes);
  }
  await p.close();
});

await passo('3D: anima a montagem', async () => {
  await page.getByRole('button', { name: 'Animar montagem' }).click();
  await ate("m.objetos.filter((o) => o.visivel).length === 1");
  await page.getByRole('button', { name: 'Pausar' }).click();
  await page.getByRole('button', { name: 'Mostrar tudo montado' }).click();
  await ate('m.objetos.every((o) => o.visivel)');
});

await passo('3D: exporta um GLB válido', async () => {
  const espera = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Baixar GLB' }).click();
  const arquivo = join(temp, 'm.glb');
  await (await espera).saveAs(arquivo);
  const b = readFileSync(arquivo);
  assert.equal(b.toString('latin1', 0, 4), 'glTF');
  assert.equal(b.readUInt32LE(8), b.length);
  const g = JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12))) as { meshes: unknown[]; nodes: { name?: string }[] };
  assert(g.meshes.length > 20);
  assert(g.nodes.some((n) => n.name?.includes('DHT22')));
  assert(!g.nodes.some((n) => n.name?.startsWith('etiqueta')));
});

await passo('sem WebGL, explica e oferece a protoboard', async () => {
  const p = await contexto.newPage();
  await p.addInitScript(`const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/.test(t) ? null : g.call(this, t, ...a); };`);
  await p.goto(`${base}/projetos/${id}/ligacoes?vista=3d`);
  await p.getByText('não conseguiu iniciar o 3D').waitFor();
  await p.getByRole('link', { name: 'vista de protoboard' }).click();
  await p.locator('[data-fio]').first().waitFor();
  await p.close();
});

await passo('verificação: erro, correção, revisão humana e perda da validade', async () => {
  // LED ligado sem o resistor R1 do projeto.
  const led = modelo.itens.find((i) => i.componenteId === 'led-rgb')!;
  const r1 = modelo.ligacoes.find((l) => [l.de, l.para].some((p) => p.item === led.id && p.pino === 'R'))!;
  const ruim = repositorio.criar({ ...modelo, ligacoes: [...modelo.ligacoes, { ...r1, id: 'direto', de: { item: 'placa', pino: 'GPIO0' }, para: { item: led.id, pino: 'R' } }] }).id;
  const p = vigiar(await contexto.newPage());
  await p.goto(`${base}/projetos/${ruim}/verificacao`);
  await p.locator('[data-situacao=com-erros]').waitFor();
  await p.getByText('não garante que o circuito é seguro').waitFor();
  const erro = p.locator('[data-regra=led][data-nivel=erro]');
  for (const t of ['Peças envolvidas', 'O que pode acontecer', 'Por quê', 'Como corrigir']) await erro.getByText(t, { exact: true }).waitFor();
  assert.equal(await p.getByRole('button', { name: 'Registrar revisão' }).count(), 0);
  await foto('verificacao-erro', p);
  await erro.getByRole('link', { name: 'Ver nas ligações' }).click();
  await p.getByRole('region', { name: 'Ligação selecionada' }).waitFor();
  await p.getByRole('button', { name: 'Remover Placa.GPIO0 com LED1.R' }).click();
  await p.getByRole('link', { name: 'Verificação' }).click();
  await p.locator('[data-situacao=aguardando-revisao]').waitFor();
  const registrar = p.getByRole('button', { name: 'Registrar revisão' });
  await p.getByLabel('Quem revisou').fill('Revisor de teste');
  assert(await registrar.isDisabled());
  for (const c of await p.getByRole('region', { name: 'Revisão humana' }).getByRole('checkbox').all()) await c.check();
  await registrar.click();
  await p.locator('[data-situacao=revisado]').waitFor();
  await salvo(p); await p.reload();
  await p.locator('[data-situacao=revisado]').waitFor();
  await foto('verificacao-revisado', p);
  await p.getByRole('link', { name: 'Componentes' }).last().click();
  await p.getByLabel('Resistência de R1').selectOption('470 Ω');
  await p.getByRole('link', { name: 'Verificação' }).click();
  await p.locator('[data-situacao=aguardando-revisao]').waitFor();
  await p.getByText('não vale mais').waitFor();
  await p.close();
});

await finalizar();
