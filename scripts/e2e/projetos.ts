import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { conteudoVazio } from '../../packages/core/src/index.ts';
import { base, contexto, finalizar, foto, modelo, page, passo, repositorio, salvo, temp, vigiar } from './base.ts';

await passo('cria projeto, edita e mantém tudo após recarregar', async () => {
  await page.goto(base);
  await page.getByLabel('Nome do novo projeto').fill('Alarme da sala');
  await page.getByRole('button', { name: 'Criar projeto' }).click();
  await page.getByLabel('O que o dispositivo deve fazer?').fill('Detectar movimento');
  await page.getByLabel('Turma').fill('Técnico 2A');
  await page.getByLabel('Novo requisito').fill('Tocar o buzzer');
  await page.getByRole('button', { name: 'Adicionar' }).click();
  await page.getByRole('navigation', { name: 'Etapas do projeto' }).getByRole('link', { name: 'Componentes' }).click();
  await page.getByLabel('Placa controladora').selectOption('arduino-uno');
  for (const nome of ['Resistor 1/4 W', 'Resistor 1/4 W', 'Buzzer']) await page.getByRole('button', { name: `Adicionar ${nome}`, exact: true }).click();
  await page.getByLabel('Resistência de R2').selectOption('10 kΩ');
  await page.getByRole('button', { name: 'Remover R1' }).click();
  await salvo(page);
  await page.reload();
  assert.equal(await page.getByLabel('Resistência de R2').inputValue(), '10 kΩ');
  assert.equal(await page.getByRole('list', { name: 'Peças do projeto' }).getByRole('listitem').count(), 2);
  assert.equal(await page.getByLabel('Placa controladora').inputValue(), 'arduino-uno');
});

await passo('não perde a alteração feita logo antes de sair do editor', async () => {
  await page.getByLabel('Nome do projeto').fill('Alarme do laboratório');
  await page.getByRole('link', { name: 'Projetos' }).first().click();
  await page.getByRole('link', { name: 'Alarme do laboratório', exact: true }).waitFor();
});

await passo('carrossel: mostra as fotos e passa até o último projeto', async () => {
  await page.goto(base);
  const proximo = page.getByRole('button', { name: 'Próximos projetos' }), anterior = page.getByRole('button', { name: 'Projetos anteriores' });
  assert(await anterior.isDisabled());
  const foto1 = page.getByAltText(/^Montagem em 3D/).first();
  await foto1.scrollIntoViewIfNeeded();
  await page.waitForFunction(`document.querySelector('img[alt^="Montagem em 3D"]').naturalWidth === 720`);
  for (let i = 0; i < 14 && !(await proximo.isDisabled()); i++) { await proximo.click(); await page.waitForTimeout(600); }
  assert(await proximo.isDisabled(), 'o carrossel não chegou ao fim');
  await anterior.click();
});

await passo('projeto de validação: cria, exporta e importa sem perda', async () => {
  await page.goto(base);
  await foto('painel');
  await page.getByRole('button', { name: 'Criar a partir de Sistema inteligente de monitoramento de ambiente' }).click();
  await page.getByLabel('Requisito 6', { exact: true }).waitFor();
  await foto('ideia');
  const [arquivo] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar' }).click()]);
  const caminho = join(temp, arquivo.suggestedFilename());
  await arquivo.saveAs(caminho);
  assert.deepEqual(JSON.parse(readFileSync(caminho, 'utf8')).conteudo, modelo);
  await page.getByRole('link', { name: 'Projetos' }).first().click();
  await page.locator('input[type=file]').setInputFiles(caminho);
  await page.getByLabel('Requisito 6', { exact: true }).waitFor();
  const id = page.url().split('/').at(-1)!;
  assert.deepEqual(repositorio.obter(id)?.conteudo, modelo);
  await page.goto(`${page.url()}/componentes`);
  await page.getByText('Peças do projeto (9)').waitFor();
  await foto('componentes-do-projeto');
});

await passo('recusa arquivo que não é projeto', async () => {
  await page.goto(`${base}/projetos`);
  await page.locator('input[type=file]').setInputFiles({ name: 'foto.json', mimeType: 'application/json', buffer: Buffer.from('nada') });
  await page.getByText('não é um projeto do lab_IoT').waitFor();
});

await passo('conflito entre janelas preserva as duas versões', async () => {
  const p = repositorio.criar(conteudoVazio('Disputado'));
  const outra = vigiar(await contexto.newPage());
  await Promise.all([page.goto(`${base}/projetos/${p.id}`), outra.goto(`${base}/projetos/${p.id}`)]);
  await outra.getByLabel('Turma').waitFor();
  await page.getByLabel('Turma').fill('Janela A');
  await salvo(page);
  await page.waitForFunction(`fetch('/api/projetos/${p.id}').then(r => r.json()).then(p => p.revisao === 2)`);
  await outra.getByLabel('Turma').fill('Janela B');
  await outra.getByRole('button', { name: 'Salvar a minha como cópia' }).click();
  await outra.getByText('A cópia foi salva').waitFor();
  assert.equal(await outra.getByLabel('Turma').inputValue(), 'Janela B');
  assert.equal(repositorio.obter(p.id)?.conteudo.turma, 'Janela A');
  await outra.close();
});

await passo('exclui, desfaz e exclui definitivamente', async () => {
  await page.goto(`${base}/projetos`);
  const excluir = page.getByRole('button', { name: 'Mover Disputado para a lixeira', exact: true });
  await excluir.click();
  await page.getByRole('button', { name: 'Desfazer' }).click();
  await page.getByText('Projeto restaurado').waitFor();
  await excluir.click();
  await page.getByRole('button', { name: 'Abrir lixeira' }).click();
  await page.getByRole('button', { name: 'Excluir definitivamente Disputado' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Excluir definitivamente' }).click();
  await page.getByText('A lixeira está vazia').waitFor();
  await page.getByRole('button', { name: 'Voltar aos projetos' }).click();
  await page.getByRole('table').waitFor();
  await foto('projetos');
});

await passo('pinagem mostra funções e restrições', async () => {
  await page.goto(`${base}/placas/esp32-c3-super-mini`);
  await page.locator('[data-pino=GPIO9]').click();
  await page.getByText('botão BOOT').waitFor();
  await page.getByRole('button', { name: 'I2C', exact: true }).click();
  assert.equal(await page.locator('[data-pino]:not(.opacity-20)').count(), 2);
  await foto('placa-c3');
});

await passo('busca ignora acentos', async () => {
  await page.goto(`${base}/componentes?busca=pressao`);
  await page.getByText('BMP280').waitFor();
});

await finalizar();
