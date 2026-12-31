import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AdaptadorIa } from '../../apps/server/src/ia.ts';
import { conteudoVazio, type ConteudoProjeto } from '../../packages/core/src/index.ts';

// IA simulada: confere o caminho completo da proposta, não a qualidade de um modelo real.
const ia: AdaptadorIa = {
  nome: 'Teste', modelo: 'simulado', destino: 'ia.exemplo', local: false, verificar: async () => null,
  conversar: async (m) => (m[0]!.texto.startsWith('Você explica') ? 'Explicação simulada.' : JSON.stringify({
    explicacao: 'Inclui um aviso sonoro.', limitacoes: ['O volume não é ajustável.'], operacoes: [
      { tipo: 'adicionar', ref: 'BZ1', componenteId: 'buzzer', motivo: 'Avisa sem olhar o display.' }, { tipo: 'adicionar', ref: 'X1', componenteId: 'inventado' },
      { tipo: 'regra', condicoes: [{ ref: 'U1', leitura: 'temperatura', op: 'maior', valor: 35 }], acao: { ref: 'BZ1', comando: 'tocar' } },
    ],
  })),
};
Object.assign(globalThis, { iaDeTeste: ia });
const { base, finalizar, foto, modelo, page, passo, repositorio, salvo, temp } = await import('./base.ts');

const lido = async (id: string): Promise<ConteudoProjeto> => { await salvo(page); return repositorio.obter(id)!.conteudo; };
const editor = () => page.locator('.cm-content');
const irrigacao = repositorio.criar(conteudoVazio('Horta'));
const validacao = repositorio.criar(modelo);

await passo('monta o projeto pelo texto do escopo, sem IA', async () => {
  await page.goto(`${base}/projetos/${irrigacao.id}`);
  await page.getByLabel('Pedido').fill('Desenvolva um sistema de irrigação automática utilizando ESP32-C3, sensor de umidade do solo, display OLED e módulo relé.');
  await page.getByLabel('Forma de leitura').selectOption('texto');
  await page.getByRole('button', { name: 'Ver proposta' }).click();
  const p = page.getByRole('region', { name: 'Proposta' });
  await p.getByText('Adicionar K1').waitFor();
  assert.equal((await lido(irrigacao.id)).itens.length, 0, 'nada muda antes de aplicar');
  await foto('proposta');
  await p.getByRole('button', { name: 'Aplicar e ver as ligações' }).click();
  await page.waitForURL(/ligacoes/);
  const c = await lido(irrigacao.id);
  assert.deepEqual(c.itens.map((i) => i.ref).sort(), ['DS1', 'K1', 'U1']);
  assert(c.ligacoes.length >= 10);
  assert.match(c.ideia.descricao, /irrigação/);
  await foto('proposta-ligacoes');
});

await passo('cria uma regra e ela aparece no programa', async () => {
  await page.goto(`${base}/projetos/${irrigacao.id}/codigo?vista=funcionamento`);
  await page.getByRole('button', { name: 'Nova regra' }).click();
  await page.getByLabel('Comparação da regra 1, condição 1').selectOption('menor');
  await page.getByLabel('Valor da regra 1, condição 1').fill('32,5');
  await page.getByLabel('Intervalo entre leituras').fill('5');
  await page.getByLabel('Publicar as leituras').check();
  await page.getByRole('textbox', { name: 'Servidor' }).fill('http://x');
  await page.getByText('sem http://').waitFor();
  await page.getByRole('textbox', { name: 'Servidor' }).fill('192.168.0.10');
  await foto('funcionamento');
  await page.getByRole('link', { name: 'Programa', exact: true }).click();
  await page.getByRole('button', { name: 'segredos.h' }).waitFor();
  const c = await lido(irrigacao.id);
  assert.equal(c.logica.intervaloMs, 5000);
  assert.equal(c.logica.regras[0]!.condicoes[0]!.valor, 32.5);
  assert.equal(c.logica.mqtt!.servidor, '192.168.0.10');
});

await passo('edita, avisa que ficou desatualizado, compara e volta ao gerado', async () => {
  const url = `${base}/projetos/${validacao.id}/codigo`;
  await page.goto(url);
  await editor().getByText('Sistema inteligente').waitFor();
  await foto('programa');
  await editor().click();
  await page.keyboard.press('Control+Home');
  await page.keyboard.type('// minha linha\n');
  await page.getByText('Você editou este código').waitFor();
  assert((await lido(validacao.id)).codigo.manual!.arquivos[0]!.texto.startsWith('// minha linha\n/*'));
  await page.goto(`${url}?vista=funcionamento`);
  await page.getByLabel('Intervalo entre leituras').fill('7');
  await page.getByRole('link', { name: 'Programa', exact: true }).click();
  await page.getByText('ainda não tem essas mudanças').waitFor();
  await page.getByRole('button', { name: 'Comparar com o gerado' }).click();
  const d = page.getByRole('region', { name: 'Comparação' });
  await d.getByText('+ // minha linha').waitFor();
  await d.getByText('INTERVALO_MS = 7000').waitFor();
  await foto('comparacao');
  await page.getByRole('button', { name: 'Voltar ao código gerado' }).click();
  await page.getByText('Código gerado restaurado').waitFor();
  const c = await lido(validacao.id);
  assert.equal(c.codigo.manual, null);
  assert.equal(c.codigo.versoes.length, 1);
});

await passo('aponta o erro, leva à linha e explica o trecho', async () => {
  await editor().click();
  await page.keyboard.press('Control+Home');
  await page.keyboard.type('void x() {\n');
  await page.getByRole('button', { name: /aberto e não fechado/ }).click();
  await page.getByRole('button', { name: 'Explicar com IA (envia o código a ia.exemplo)' }).click();
  await page.getByText('Explicação simulada.').waitFor();
  await editor().click();
  for (let i = 0; i < 6; i++) await page.keyboard.press('Control+z');
  await page.getByText('Nenhum problema encontrado').waitFor();
  await page.keyboard.press('Control+a');
  await page.getByText('pinMode(pino, modo)').waitFor();
});

await passo('baixa o .ino e a pasta, e organiza arquivos e versões', async () => {
  const baixar = async (nome: string) => { const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: nome }).click()]); const f = join(temp, d.suggestedFilename()); await d.saveAs(f); return { nome: d.suggestedFilename(), dados: readFileSync(f) }; };
  const ino = await baixar('Baixar .ino');
  assert.match(ino.nome, /^sistema-inteligente.*\.ino$/);
  assert.match(ino.dados.toString(), /INTERVALO_MS = 7000/);
  assert.equal((await baixar('Baixar pasta')).dados.subarray(0, 2).toString(), 'PK');
  await page.getByRole('button', { name: 'Novo arquivo' }).click();
  await page.getByLabel('Nome do arquivo').fill('../x');
  await page.getByRole('button', { name: 'Criar', exact: true }).click();
  await page.getByText('com final .h').waitFor();
  await page.getByLabel('Nome do arquivo').fill('funcoes.h');
  await page.getByRole('button', { name: 'Criar', exact: true }).click();
  await editor().getByText('#pragma once').waitFor();
  assert.equal((await lido(validacao.id)).codigo.manual!.arquivos.length, 2);
  await page.getByRole('button', { name: 'Remover funcoes.h' }).click();
  await page.getByRole('link', { name: 'Versões' }).click();
  await page.getByLabel('Nome da versão').fill('Bancada');
  await page.getByRole('button', { name: 'Guardar versão atual' }).click();
  await page.getByRole('button', { name: 'Restaurar Minha edição, antes de voltar ao gerado' }).click();
  const c = await lido(validacao.id);
  assert.deepEqual(c.codigo.versoes.map((v) => v.nome), ['Bancada', 'Minha edição, antes de voltar ao gerado']);
  assert(c.codigo.manual!.arquivos[0]!.texto.startsWith('// minha linha'));
  await foto('versoes');
});

await passo('pedido com IA: mostra o destino, recusa o que não existe e desfaz', async () => {
  await page.goto(`${base}/projetos/${validacao.id}`);
  await page.getByText('enviados a ia.exemplo').waitFor();
  await page.getByLabel('Pedido').fill('Avise com som se passar de 35 graus');
  await page.getByRole('button', { name: 'Ver proposta' }).click();
  const p = page.getByRole('region', { name: 'Proposta' });
  await p.getByText('não existe no catálogo').waitFor();
  await foto('proposta-ia');
  await p.getByRole('button', { name: 'Aplicar ao projeto' }).click();
  await page.getByText('Alterações aplicadas').waitFor();
  assert((await lido(validacao.id)).itens.some((i) => i.componenteId === 'buzzer'));
  await page.getByRole('status').getByRole('button', { name: 'Desfazer' }).click();
  await page.getByLabel('Desfazer').first().waitFor();
  await page.waitForTimeout(300);
  assert.equal((await lido(validacao.id)).itens.length, modelo.itens.length);
});

await finalizar();
