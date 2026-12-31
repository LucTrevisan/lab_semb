import assert from 'node:assert/strict';
import { base, catalogo, finalizar, foto, page, passo, repositorio, salvo } from './base.ts';

const criar = (id: string) => repositorio.criar(catalogo.modelos.find((m) => m.id === id)!.conteudo);
const wifi = criar('carrinho-wifi'), bt = criar('carrinho-celular'), presenca = criar('sensor-presenca');
const botao = (name: string | RegExp) => page.getByRole('button', { name, exact: true });
type Medida = { pose: { x: number; z: number; rumo: number }; roda: number[]; partes: string[]; fios: number; cruzam: unknown; malhas: number; aberto: number };
const pista = () => page.evaluate('pistaOpenLab.medir()') as Promise<Medida>;
const celular = page.getByRole('region', { name: 'Celular' });

await passo('construir: carrinho montado, com fichas ligadas à cena', async () => {
  await page.goto(`${base}/projetos/${wifi.id}/construir`);
  await page.waitForFunction('window.carroOpenLab?.medir().malhas > 20', null, { timeout: 20_000 });
  const m = await page.evaluate('carroOpenLab.medir()') as Medida;
  console.log(JSON.stringify(m));
  assert.equal(m.fios, wifi.conteudo.ligacoes.length, 'todo fio do projeto aparece no carrinho');
  await page.waitForTimeout(600); await foto('construir-carrinho');
  await page.getByLabel('Separar peças').check(); await page.waitForFunction('carroOpenLab.medir().aberto === 1'); await foto('construir-separado'); await page.getByLabel('Separar peças').uncheck();
  await botao('Ver de cima').click(); await page.waitForTimeout(900); await foto('construir-cima');
  await page.getByRole('button', { name: /^U1/ }).first().click();
  await page.getByRole('combobox', { name: /ligado a$/ }).first().waitFor(); await foto('construir-ficha');
});

await passo('construir: trocar, retirar e desfazer a ligação de um pino', async () => {
  const seletor = page.getByRole('combobox', { name: 'IN1 ligado a' }), ligacoes = () => repositorio.obter(wifi.id)!.conteudo.ligacoes;
  const antes = await seletor.inputValue(), total = ligacoes().length;
  assert.match(antes, /^placa /);
  await seletor.selectOption('placa GPIO23'); await salvo(page);
  await page.waitForTimeout(900); await salvo(page);
  assert(ligacoes().some((l) => [l.de.pino, l.para.pino].sort().join() === 'GPIO23,IN1')); assert.equal(ligacoes().length, total);
  await seletor.selectOption(''); await page.waitForTimeout(900); await salvo(page);
  assert.equal(ligacoes().length, total - 1);
  await botao(/^Desfazer/).first().click(); await botao(/^Desfazer/).first().click(); await page.waitForTimeout(900); await salvo(page);
  assert.equal(await seletor.inputValue(), antes); assert.equal(ligacoes().length, total);
});

await passo('construir: protoboard, diagrama e as outras partes', async () => {
  const modo = (n: string) => page.getByRole('radio', { name: n, exact: true }).or(page.getByRole('button', { name: n, exact: true })).or(page.getByRole('link', { name: n, exact: true })).first();
  await modo('Protoboard').click(); await page.waitForFunction('window.cenaOpenLab?.medir().malhas > 0'); await page.waitForTimeout(500); await foto('construir-protoboard');
  await modo('Diagrama').click(); await page.waitForTimeout(400); await foto('construir-diagrama');
  for (const [nome, foto2] of [[/^Materiais/, 'materiais'], [/^Ligações \(/, 'ligacoes'], [/^Passos/, 'passos'], [/^Verificação$/, 'verificacao']] as const) {
    await page.getByRole('navigation', { name: 'Partes da construção' }).getByRole('link', { name: nome }).click(); await page.waitForTimeout(200); await foto(`construir-${foto2}`);
  }
  await page.getByRole('navigation', { name: 'Partes da construção' }).getByRole('link', { name: /^Passos/ }).click();
  await page.getByRole('button', { name: 'Ver o passo 3 em 3D' }).click(); await page.waitForFunction('window.cenaOpenLab?.medir().malhas > 0'); await page.waitForTimeout(400); await foto('construir-passo');
  await page.getByRole('tab', { name: 'Pedir por texto' }).click(); await foto('construir-texto');
  await page.getByRole('tab', { name: 'Pedir por texto' }).press('ArrowLeft'); await page.getByRole('list', { name: 'Peças do projeto' }).waitFor();
  await page.goto(`${base}/projetos/${presenca.id}/construir`); await page.getByRole('list', { name: 'Peças do projeto' }).waitFor();
  await modo('Dispositivo').click(); await page.locator('[data-dispositivo=pronto]').waitFor({ timeout: 20_000 }); await page.waitForFunction('window.gabineteOpenLab?.medir().malhas > 5'); await foto('construir-dispositivo');
});

await passo('carrinho Wi-Fi: o celular abre a página da placa e dirige na pista', async () => {
  await page.goto(`${base}/projetos/${wifi.id}/simulacao`);
  await celular.getByText('Inicie a simulação para a placa abrir a página.').waitFor();
  await botao('Iniciar').click();
  const pagina = page.frameLocator('iframe[title="Página servida pela placa"]');
  await pagina.getByRole('button').first().waitFor({ timeout: 15_000 });
  assert.equal(await celular.locator('[data-endereco]').textContent(), '192.168.4.1');
  console.log((await pagina.getByRole('button').evaluateAll((b) => b.map((x) => x.textContent || x.ariaLabel))).join('|'));
  await page.waitForFunction('window.pistaOpenLab?.medir().malhas > 10');
  await pagina.getByRole('button', { name: /recuar/i }).scrollIntoViewIfNeeded();
  const p0 = await pista(), frente = await pagina.getByRole('button', { name: /avançar|frente/i }).boundingBox();
  await page.mouse.move(frente!.x + frente!.width / 2, frente!.y + frente!.height / 2); await page.mouse.down();
  await page.waitForFunction((z) => (window as any).pistaOpenLab.medir().pose.z > z + 0.1, p0.pose.z, { timeout: 15_000 });
  await foto('pista-andando'); await page.mouse.up();
  await page.waitForTimeout(1200); const parado = await pista(); await page.waitForTimeout(600); const depois = await pista();
  assert.deepEqual(depois.pose, parado.pose, 'solto o botão, o carrinho para');
  assert(Math.abs(parado.pose.x) < 0.05, 'andou reto'); assert.notDeepEqual(parado.roda, p0.roda, 'as rodas giraram');
  const dir = await pagina.getByRole('button', { name: /direita/i }).boundingBox();
  await page.mouse.move(dir!.x + dir!.width / 2, dir!.y + dir!.height / 2); await page.mouse.down();
  await page.waitForFunction((r) => (window as any).pistaOpenLab.medir().pose.rumo > r + 0.4, parado.pose.rumo, { timeout: 15_000 }); await page.mouse.up();
  // Com a trava, a seta continua valendo depois de solta. O quadrado para, e desmarcar também.
  const trava = pagina.getByLabel('Continuar andando ao soltar'), z = async () => (await pista()).pose.z;
  const firme = async (d: number) => { const a = await pista(); await page.waitForTimeout(1500); const b = await pista(); const anda = Math.hypot(b.pose.x - a.pose.x, b.pose.z - a.pose.z); assert(d ? anda > 0.05 : anda === 0, `andou ${anda}`); };
  await botao('Voltar à partida').click(); await trava.check(); await pagina.getByRole('button', { name: 'Avançar' }).click(); await page.mouse.move(5, 5); await firme(1); await foto('pista-trava');
  await pagina.getByRole('button', { name: 'Parar' }).click(); await page.waitForTimeout(800); await firme(0);
  await pagina.getByRole('button', { name: 'Recuar' }).click(); await page.waitForTimeout(300); const antes = await z(); await page.waitForTimeout(800); assert(await z() < antes, 'recua travado');
  await trava.uncheck(); await page.waitForTimeout(800); await firme(0);
  await botao('Ver de cima').click(); await page.waitForTimeout(900); await foto('pista-cima');
  await botao('Voltar à partida').click(); assert.equal((await pista()).pose.z, p0.pose.z);
  // Em telas menores o celular fica abaixo da pista e continua dirigindo, também pelo teclado.
  for (const [width, height] of [[820, 1180], [390, 844]] as const) {
    await page.setViewportSize({ width, height }); await botao('Voltar à partida').click();
    const b = pagina.getByRole('button', { name: 'Avançar' }); await b.scrollIntoViewIfNeeded(); await b.focus(); await page.keyboard.down('Enter');
    await page.waitForFunction((z) => (window as any).pistaOpenLab.medir().pose.z > z + 0.05, p0.pose.z); await page.keyboard.up('Enter');
    if (process.argv[2]) await page.screenshot({ path: `${process.argv[2]}/pista-${width}.png` });
  }
  await page.setViewportSize({ width: 1366, height: 768 });
  await botao('Parar').click(); await celular.getByText('Inicie a simulação').waitFor();
});

await passo('carrinho Bluetooth: as letras das regras viram botões', async () => {
  await page.goto(`${base}/projetos/${bt.id}/simulacao`); await botao('Iniciar').click();
  await page.waitForFunction('window.pistaOpenLab?.medir().malhas > 10');
  const p0 = await pista(); await celular.getByRole('button', { name: /^F/ }).click();
  await page.waitForFunction((z) => (window as any).pistaOpenLab.medir().pose.z > z + 0.05, p0.pose.z, { timeout: 15_000 }); await foto('pista-bluetooth');
  await celular.getByRole('button', { name: /Parar$/ }).click(); await page.waitForTimeout(1000);
  const a = await pista(); await page.waitForTimeout(500); assert.deepEqual((await pista()).pose, a.pose);
});
await finalizar();
