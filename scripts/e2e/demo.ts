// Edição de demonstração, servida como o GitHub Pages: arquivos parados em uma subpasta e 404.html para o resto.
// Requer "npm run build:demo" antes. Uso: node scripts/e2e/demo.ts [pasta-para-capturas]
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize, resolve } from 'node:path';
import { chromium, type Page } from 'playwright-core';

const pasta = resolve(import.meta.dirname, '../../apps/web/dist-demo'), capturas = process.argv[2];
assert(existsSync(pasta), 'Execute "npm run build:demo" antes.');
const raiz = /src="([^"]*\/)assets\//.exec(readFileSync(join(pasta, 'index.html'), 'utf8'))![1]!;
const TIPOS: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.wasm': 'application/wasm', '.woff2': 'font/woff2' };
const servidor = createServer((req, res) => {
  const caminho = decodeURIComponent(new URL(req.url!, 'http://x').pathname), a = caminho.startsWith(raiz) ? join(pasta, normalize(caminho.slice(raiz.length)) || 'index.html') : '';
  const arq = a && existsSync(a) && statSync(a).isDirectory() ? join(a, 'index.html') : a, tem = !!arq && existsSync(arq);
  res.writeHead(tem ? 200 : 404, { 'content-type': TIPOS[tem ? extname(arq) : '.html'] ?? 'application/octet-stream' }).end(readFileSync(tem ? arq : join(pasta, '404.html')));
});
await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok));
const origem = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`, base = origem + raiz.slice(0, -1);
const navegador = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' });
const contexto = await navegador.newContext({ viewport: { width: 1366, height: 768 }, locale: 'pt-BR' }); contexto.setDefaultTimeout(10_000);
const problemas: string[] = [];
function vigiar(p: Page): Page {
  p.on('pageerror', (e) => problemas.push(`${p.url()}: ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) problemas.push(`${p.url()}: ${m.text()}`); });
  p.on('request', (r) => { const u = r.url(); if (!/^(data|blob):/.test(u) && (!u.startsWith(origem + raiz) || u.includes('/api/'))) problemas.push(`pedido fora do site: ${u}`); });
  // Só a página em si pode vir do 404.html.
  p.on('response', (r) => { if (r.status() >= 400 && !r.request().isNavigationRequest()) problemas.push(`faltou ${r.url()}`); });
  return p;
}
const page = vigiar(await contexto.newPage());
const foto = async (nome: string) => { if (capturas) await page.screenshot({ path: join(capturas, `${nome}.png`), fullPage: true }); };
const salvo = (p = page) => p.locator('[data-estado=salvo]').waitFor();
let falhas = 0;
async function passo(nome: string, f: () => Promise<void>) { try { await f(); console.log(`ok     ${nome}`); } catch (e) { falhas++; console.log(`FALHA  ${nome}\n${e instanceof Error ? e.message : e}`); await foto(`falha-${falhas}`); } }
const baixado = async (acao: () => Promise<void>, espera = 60_000) => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: espera }), acao()]); return { nome: d.suggestedFilename(), dados: readFileSync(await d.path()) }; };

let projeto = '';
await passo('abre um projeto pronto e guarda a edição no navegador', async () => {
  await page.goto(`${base}/`);
  await page.getByText('Demonstração: os projetos ficam só neste navegador').waitFor();
  await page.waitForFunction('[...document.querySelectorAll("img[src*=figuras]")].filter((i) => i.complete && i.naturalWidth > 100).length >= 3');
  await foto('demo-painel');
  await page.getByRole('textbox').first().fill('Meu teste'); await page.keyboard.press('Enter');
  await page.getByLabel('Autor ou equipe').fill('Visitante'); await salvo();
  projeto = page.url().split('/projetos/')[1]!.split('/')[0]!;
  await page.reload();
  assert.equal(await page.getByLabel('Autor ou equipe').inputValue(), 'Visitante');
});
await passo('duas abas: a segunda é avisada e nada é sobrescrito', async () => {
  const outra = vigiar(await contexto.newPage());
  await outra.goto(`${base}/projetos/${projeto}`); await outra.getByLabel('Autor ou equipe').waitFor();
  await page.getByLabel('Autor ou equipe').fill('Primeira aba'); await salvo();
  await outra.getByLabel('Autor ou equipe').fill('Segunda aba');
  await outra.getByText('foi alterado em outra janela').waitFor();
  await outra.getByRole('button', { name: 'Descartar a minha e abrir a atual' }).click();
  await outra.waitForFunction('[...document.querySelectorAll("input")].some((i) => i.value === "Primeira aba")');
  await outra.close();
});
await passo('exporta, importa, duplica, exclui, desfaz e apaga de vez', async () => {
  await page.goto(`${base}/projetos`);
  const f = await baixado(() => page.getByRole('button', { name: 'Exportar Meu teste' }).click());
  assert.equal(JSON.parse(f.dados.toString()).conteudo.autor, 'Primeira aba');
  await page.locator('input[type=file]').setInputFiles({ name: 'ruim.json', mimeType: 'application/json', buffer: Buffer.from('{"formato":"x"}') });
  await page.getByText('não pôde ser importado').waitFor();
  await page.locator('input[type=file]').setInputFiles({ name: f.nome, mimeType: 'application/json', buffer: f.dados });
  await page.getByLabel('Autor ou equipe').waitFor(); assert(!page.url().includes(projeto));
  await page.goto(`${base}/projetos`);
  const linhas = page.locator('tbody tr'); await linhas.nth(1).waitFor();
  await page.getByRole('button', { name: /^Duplicar Meu teste/ }).first().click(); await linhas.nth(2).waitFor();
  await page.getByRole('button', { name: /^(Excluir|Mover) .*Meu teste/ }).first().click();
  await page.getByRole('status').getByRole('button', { name: 'Desfazer' }).click(); await linhas.nth(2).waitFor();
});
await passo('projeto completo: todas as etapas abrem direto pelo endereço', async () => {
  await page.goto(`${base}/`);
  await page.evaluate(`(async () => { const c = await (await fetch('${raiz}catalogo.json')).json(); const m = c.modelos.find((x) => x.id === 'irrigacao-automatica'); const agora = new Date().toISOString();
    await new Promise((ok, falha) => { const r = indexedDB.open('openlab-demo', 1); r.onsuccess = () => { const t = r.result.transaction('projetos', 'readwrite'); t.objectStore('projetos').put({ id: 'completo', revisao: 1, criadoEm: agora, atualizadoEm: agora, excluidoEm: null, conteudo: m.conteudo }); t.oncomplete = () => { r.result.close(); ok(); }; t.onerror = falha; }; }); })()`);
  const abrir = (aba: string) => page.goto(`${base}/projetos/completo/${aba}`);
  await abrir('ligacoes?vista=3d'); await page.waitForFunction('window.cenaOpenLab?.medir().malhas > 0', undefined, { timeout: 30_000 }); await foto('demo-3d');
  await abrir('verificacao'); await page.getByText('Regras verificadas').waitFor();
  await abrir('simulacao'); await page.getByText('Compilar fica na versão instalada').or(page.getByText('executa firmware só do Arduino Uno')).first().waitFor();
  await page.getByRole('button', { name: 'Iniciar' }).click(); await page.locator('[data-tempo]').waitFor();
  await abrir('codigo'); await page.getByText('Compilar fica na versão instalada').waitFor();
  await abrir('codigo?vista=gravar'); await page.getByText('Depois de gravar pelo Arduino IDE').waitFor(); await page.getByRole('button', { name: 'Conectar' }).waitFor(); await foto('demo-gravar');
  await abrir('pcb'); await page.locator('[data-pcb=pronta]').waitFor({ timeout: 30_000 }); await page.getByText('A conferência e os Gerbers ficam na versão instalada').waitFor();
  const k = await baixado(() => page.getByRole('button', { name: 'Baixar projeto do KiCad' }).click()); assert.match(k.nome, /-kicad\.zip$/);
  await abrir('gabinete'); await page.locator('[data-gabinete=pronto]').waitFor({ timeout: 30_000 });
});
await passo('baixa o roteiro em PDF com as três imagens', async () => {
  await page.goto(`${base}/projetos/completo/documentacao?vista=roteiro`);
  await page.locator('[data-imagens=prontas]').waitFor({ timeout: 60_000 });
  assert.equal(await page.locator('article figure img').count(), 3);
  const f = await baixado(() => page.getByRole('button', { name: 'Baixar PDF' }).click());
  assert(f.dados.toString('latin1', 0, 4) === '%PDF' && f.dados.length > 60_000);
});
await passo('explica o que só existe na versão instalada', async () => {
  await page.goto(`${base}/turmas`); await page.getByText('Nesta demonstração não há contas').waitFor(); await foto('demo-turmas');
  assert.equal(await page.getByLabel('Senha').count(), 0);
  await page.goto(`${base}/sobre`);
  assert.match((await page.getByRole('link', { name: 'código-fonte' }).getAttribute('href'))!, /^https:\/\/github\.com\//);
});
await passo('cabe em notebook, tablet e celular', async () => {
  const largas: string[] = [];
  for (const [w, h] of [[1366, 768], [820, 1180], [390, 844]] as const) { await page.setViewportSize({ width: w, height: h });
    for (const r of ['/', '/projetos', '/turmas', '/sobre', '/placas/arduino-uno', '/projetos/completo/codigo?vista=gravar']) { await page.goto(base + r); await page.locator('h1').first().waitFor({ state: 'attached' }); if (await page.evaluate('document.documentElement.scrollWidth > innerWidth')) largas.push(`${r} em ${w}`); } }
  assert.deepEqual(largas, []);
});
await passo('celular dirige o carrinho Wi-Fi sem servidor', async () => {
  await page.goto(`${base}/`); await page.getByRole('button', { name: 'Criar a partir de Carrinho controlado por Wi-Fi' }).first().click(); await page.waitForURL(/\/projetos\/.+/);
  const id = page.url().split('/projetos/')[1]!.split('/')[0]!;
  await page.goto(`${base}/projetos/${id}/construir`); await page.waitForFunction('window.carroOpenLab?.medir().malhas > 20'); await foto('demo-construir');
  await page.goto(`${base}/projetos/${id}/simulacao`); await page.getByRole('button', { name: 'Iniciar', exact: true }).click();
  const frente = page.frameLocator('iframe[title="Página servida pela placa"]').getByRole('button', { name: 'Avançar' });
  await frente.waitFor(); await page.waitForFunction('window.pistaOpenLab');
  const z = await page.evaluate('pistaOpenLab.medir().pose.z'); await frente.focus(); await page.keyboard.down('Enter');
  await page.waitForFunction((a) => (window as any).pistaOpenLab.medir().pose.z > (a as number) + 0.05, z); await page.keyboard.up('Enter'); await foto('demo-pista');
});
await passo('sem erros, sem arquivos faltando e sem pedidos a servidor', async () => assert.deepEqual([...new Set(problemas)], []));
await navegador.close(); servidor.close();
process.exitCode = falhas ? 1 : 0;
