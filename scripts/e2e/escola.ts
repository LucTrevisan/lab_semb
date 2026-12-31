import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { base, catalogo, contexto, finalizar, foto, page, passo, repositorio, salvo, temp, vigiar } from './base.ts';

const irrigacao = catalogo.modelos.find((m) => m.id === 'irrigacao-automatica')!.conteudo;
const baixado = async (p: Page, botao: string, espera = 60_000) => { const [d] = await Promise.all([p.waitForEvent('download', { timeout: espera }), p.getByRole('button', { name: botao }).click()]); const c = join(temp, d.suggestedFilename()); await d.saveAs(c); return c; };

const doc = repositorio.criar(irrigacao);
await passo('documentação: edita textos, registra testes e baixa PDF, DOCX, PPTX e CSV', async () => {
  await page.goto(`${base}/projetos/${doc.id}/documentacao?vista=relatorio`);
  await page.getByRole('button', { name: 'Editar Conclusão' }).click();
  await page.getByRole('textbox', { name: 'Conclusão' }).fill('O sensor precisa de calibração.');
  await page.getByRole('button', { name: 'Salvar texto' }).click();
  await page.getByLabel('Resultado do requisito 1').selectOption('sim');
  await page.getByLabel('Observação do requisito 1').fill('Mediu de 20 a 80 %');
  await page.getByText('1 foi testado: 1 atende').waitFor();
  await page.locator('[data-imagens=prontas]').waitFor({ timeout: 40_000 });
  await foto('doc-relatorio');
  await salvo(page);
  assert.equal(repositorio.obter(doc.id)!.conteudo.documentacao.textos.conclusao, 'O sensor precisa de calibração.');
  await page.getByRole('link', { name: 'Roteiro de montagem' }).click();
  await page.locator('[data-documento=roteiro][data-imagens=prontas]').waitFor({ timeout: 60_000 });
  assert.equal(await page.locator('article figure img').count(), 3);
  await foto('doc-roteiro');
  for (const [botao, inicio, min] of [['Baixar PDF', '%PDF', 60_000], ['Baixar DOCX', 'PK', 60_000], ['Baixar PPTX', 'PK', 60_000]] as const) {
    const c = await baixado(page, botao);
    assert(readFileSync(c, 'latin1').startsWith(inicio) && statSync(c).size > min, `${c} tem ${statSync(c).size} bytes`);
  }
  assert.match(readFileSync(await baixado(page, 'Baixar CSV'), 'utf8'), /De;Para;Sinal;Fio/);
  await page.getByRole('link', { name: 'Avaliação' }).click();
  await page.getByRole('button', { name: 'Editar Critérios de avaliação' }).click();
  await page.getByLabel('Peso').first().fill('30');
  await page.getByRole('button', { name: 'Concluir' }).click();
  await salvo(page);
  assert.equal(repositorio.obter(doc.id)!.conteudo.documentacao.rubrica![0]!.peso, 30);
});

const senhas = new Map<string, string>();
let turma = '';
await passo('professor cria a conta, a turma e os alunos', async () => {
  await page.goto(`${base}/turmas`);
  await page.getByLabel('Seu nome').fill('Marta Reis'); await page.getByLabel('Usuário').fill('marta'); await page.getByLabel('Senha').fill('senha-da-marta');
  await page.getByRole('button', { name: 'Criar conta de professor' }).click();
  await page.getByLabel('Nome da turma').fill('Eletrônica 2');
  await page.getByRole('button', { name: 'Criar turma' }).click();
  await page.getByLabel('Incluir alunos').fill('Ana Lima\nBeto Sá\nCris Paz\nDavi Reis');
  await page.getByRole('button', { name: 'Incluir alunos' }).click();
  const linhas = page.getByRole('table', { name: 'Senhas provisórias' }).locator('tbody tr');
  await linhas.nth(3).waitFor();
  for (const l of await linhas.all()) { const [, login, senha] = await l.locator('td').allInnerTexts(); senhas.set(login!, senha!); }
  assert.deepEqual([...senhas.keys()], ['ana.lima', 'beto.sa', 'cris.paz', 'davi.reis']);
  turma = page.url().split('/').at(-1)!;
  await foto('turma');
  await page.goto(`${base}/projetos`);
  await page.getByRole('link', { name: irrigacao.nome, exact: true }).waitFor();
});

async function entrar(login: string): Promise<Page> {
  const c = await contexto.browser()!.newContext({ viewport: { width: 1366, height: 768 }, locale: 'pt-BR' }); c.setDefaultTimeout(8000);
  const p = await c.newPage(); await p.goto(base);
  await p.getByLabel('Usuário').fill(login); await p.getByLabel('Senha').fill(senhas.get(login)!);
  if (login === 'ana.lima') await foto('entrar', p);
  await p.getByRole('button', { name: 'Entrar' }).click();
  await p.getByLabel('Senha que você recebeu').fill(senhas.get(login)!); await p.getByLabel('Nova senha', { exact: true }).fill('minha-senha-1'); await p.getByLabel('Repita a nova senha').fill('minha-senha-1');
  await p.getByRole('button', { name: 'Criar senha' }).click();
  await p.getByRole('link', { name: 'Turmas' }).click();
  return vigiar(p);
}
let ana!: Page, atividade = '';
await passo('atividade individual: publica, o aluno monta e entrega', async () => {
  await page.goto(`${base}/turmas/${turma}/nova-atividade`);
  await page.getByLabel('Partir de').selectOption({ label: irrigacao.nome });
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByLabel('Prazo', { exact: true }).fill('2099-12-01T18:00');
  await page.getByLabel(/^Publicada/).check();
  await foto('nova-atividade');
  await page.getByRole('button', { name: 'Criar atividade' }).click();
  await page.getByRole('region', { name: 'Acompanhamento' }).waitFor();
  atividade = page.url();
  ana = await entrar('ana.lima');
  await ana.getByRole('link', { name: irrigacao.nome }).click();
  await ana.getByRole('heading', { name: 'Desafio técnico' }).waitFor();
  await foto('aluno-atividade', ana);
  await ana.getByRole('button', { name: 'Começar' }).click();
  await ana.getByLabel('O que o dispositivo deve fazer?').waitFor();
  const id = ana.url().split('/projetos/')[1]!.split('/')[0]!, p = repositorio.obter(id)!;
  assert.deepEqual([p.conteudo.autor, p.conteudo.itens.length, p.conteudo.ideia.requisitos.length], ['Ana Lima', 0, 3]);
  await ana.getByRole('link', { name: 'Componentes', exact: false }).last().click();
  await ana.getByLabel('Placa controladora').selectOption('arduino-uno');
  await salvo(ana);
  // LED sem resistor: o professor deve ver o erro. A montagem direta no banco poupa cliques já testados em outra parte.
  const r = repositorio.obter(id)!;
  repositorio.gravar(id, r.revisao, { ...r.conteudo, itens: [{ id: 'l', ref: 'LED1', componenteId: 'led', parametros: {} }], ligacoes: [{ id: 'a', de: { item: 'placa', pino: 'GPIO2' }, para: { item: 'l', pino: 'A' }, sinal: null, cor: null }, { id: 'b', de: { item: 'l', pino: 'K' }, para: { item: 'placa', pino: 'GND1' }, sinal: null, cor: null }] });
  await ana.reload(); await ana.getByRole('link', { name: 'Entregar' }).click();
  await ana.getByLabel('Comentário para o professor').fill('Primeira versão');
  await ana.getByRole('button', { name: 'Entregar projeto' }).click();
  await ana.getByRole('link', { name: 'Entrega 1' }).waitFor();
});

await passo('professor acompanha, vê os erros, compara versões e avalia; o aluno vê a nota', async () => {
  await page.reload();
  const linha = page.getByRole('table', { name: 'Acompanhamento da atividade' }).locator('tr', { hasText: 'Ana Lima' });
  assert.match(await linha.innerText(), /Entregue.*Com erros.*1 no circuito/s);
  await page.getByRole('region', { name: 'Erros mais comuns' }).getByText('LED com resistor limitador').waitFor();
  await foto('acompanhamento');
  await linha.getByRole('link', { name: 'Avaliar Ana Lima' }).click();
  await page.getByRole('link', { name: 'Abrir a entrega 1' }).click();
  await page.getByText('O circuito tem erros').waitFor();
  await page.getByText('as mudanças não são gravadas').waitFor();
  await foto('entrega');
  await page.goBack();
  await page.getByRole('combobox', { name: /^Antes/ }).selectOption({ label: 'Ponto de partida da atividade' });
  await page.getByRole('button', { name: 'Comparar' }).click();
  await page.getByRole('list', { name: 'Diferenças' }).getByText('Peça LED1').waitFor();
  const quadro = page.getByRole('region', { name: 'Avaliação' });
  assert(await quadro.getByRole('button', { name: 'Enviar avaliação' }).isDisabled());
  for (const f of await quadro.locator('fieldset').all()) await f.getByRole('radio').nth(2).check();
  assert.equal(await page.locator('[data-nota]').innerText(), 'Nota 7,0');
  await quadro.getByLabel('Comentário para o aluno').fill('Falta o resistor do LED.');
  await foto('avaliar');
  await quadro.getByRole('button', { name: 'Enviar avaliação' }).click();
  await page.getByText('Avaliação enviada').waitFor();
  await ana.reload(); await ana.getByText('Nota 7,0').waitFor(); await ana.getByText('Falta o resistor do LED.').waitFor();
  await page.goto(atividade);
  await page.getByRole('button', { name: 'Guardar na biblioteca' }).click(); await page.getByText('guardada na biblioteca').waitFor();
  assert.match(readFileSync(await baixado(page, 'Exportar resultados (CSV)'), 'utf8'), /Ana Lima;ana\.lima;;Avaliado;.*;7;1;/);
});

await passo('equipes: a biblioteca vira atividade e dois alunos dividem o projeto', async () => {
  await page.goto(`${base}/biblioteca`);
  await page.getByLabel('Turma que vai receber').selectOption({ label: 'Eletrônica 2' });
  await page.getByRole('button', { name: /^Usar/ }).click();
  await page.getByLabel('Título').fill('Irrigação em equipe'); await page.getByLabel('Forma').selectOption('equipe'); await page.getByLabel(/^Uma cópia do projeto de apoio/).check(); await page.getByLabel(/^Publicada/).check();
  await page.getByRole('button', { name: 'Criar atividade' }).click();
  await page.getByLabel('Alunos por equipe').fill('2'); await page.getByRole('button', { name: 'Sortear equipes' }).click();
  await page.getByLabel('Equipe de Ana Lima').selectOption({ label: 'Equipe 1' }); await page.getByLabel('Equipe de Beto Sá').selectOption({ label: 'Equipe 1' });
  await page.getByRole('button', { name: 'Salvar equipes' }).click(); await page.getByText('Equipes salvas').waitFor();
  await foto('equipes');
  const beto = await entrar('beto.sa');
  const url: string[] = [];
  for (const p of [ana, beto]) {
    await p.goto(`${base}/turmas`); await p.getByRole('link', { name: 'Irrigação em equipe' }).click();
    await p.getByRole('button', { name: /^(Começar|Abrir o projeto)$/ }).click(); await p.getByLabel('Autor ou equipe').waitFor(); url.push(p.url());
  }
  assert.equal(url[0], url[1]);
  assert.match(await beto.getByLabel('Autor ou equipe').inputValue(), /^Equipe 1: .*Ana Lima/);
  // Os dois mexem ao mesmo tempo: o segundo é avisado e não apaga o do primeiro.
  await ana.getByLabel('Novo requisito').fill('Avisar falta de água'); await ana.getByRole('button', { name: 'Adicionar' }).click(); await salvo(ana);
  await beto.getByLabel('Turma').fill('X'); await beto.getByText('foi alterado em outra janela ou por outra pessoa').waitFor();
  await beto.getByRole('button', { name: 'Descartar a minha e abrir a atual' }).click();
  await beto.locator('input[value="Avisar falta de água"]').waitFor();
});

await passo('telas da escola cabem em notebook, tablet e celular', async () => {
  const largas: string[] = [];
  for (const [w, h] of [[1366, 768], [820, 1180], [390, 844]] as const) {
    await page.setViewportSize({ width: w, height: h });
    for (const rota of ['/turmas', `/turmas/${turma}`, `/turmas/${turma}/nova-atividade?de=modelo:sistema-alarme`, atividade.replace(base, ''), `${atividade.replace(base, '')}/editar`, '/biblioteca', '/conta', `/projetos/${doc.id}/documentacao?vista=avaliacao`]) {
      await page.goto(base + rota); await page.locator('h1').first().waitFor({ state: 'attached' }); await page.waitForLoadState('networkidle');
      if (await page.evaluate('document.documentElement.scrollWidth > innerWidth')) largas.push(`${rota} em ${w}`);
      if (w === 390) await foto(`celular${rota.replace(/[^a-z]+/g, '-').slice(0, 30)}`);
    }
  }
  assert.deepEqual(largas, []);
});
await finalizar();
