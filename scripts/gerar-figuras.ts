// Fotografa os modelos 3D para a biblioteca e o carrossel. Rode depois de mudar um modelo, uma peça ou um projeto pronto.
// Uso: npm run figuras [-- id ...]. Requer o Chrome.
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';
import { carregarCatalogo } from '../apps/server/src/catalogo.ts';

const raiz = resolve(import.meta.dirname, '..'), web = join(raiz, 'apps/web'), saida = process.env.OPENLAB_SAIDA ?? join(web, 'public/figuras'), so = process.argv.slice(2);
const { createServer } = (await import(pathToFileURL(createRequire(join(web, 'package.json')).resolve('vite')).href)) as typeof import('vite');
const servidor = await createServer({ root: web, server: { port: 0, host: '127.0.0.1' }, logLevel: 'error', cacheDir: join(raiz, 'node_modules/.vite-figuras') });
await servidor.listen();
const base = servidor.resolvedUrls!.local[0]!, cat = carregarCatalogo(join(raiz, 'catalogo'));
const dados = { placas: cat.placas, componentes: cat.componentes }, navegador = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' });
const tarefas = [
  ...[...cat.placas, ...cat.componentes].map((c) => ({ nome: c.id, chamada: 'peca', de: c.id as unknown, w: Number(process.env.OPENLAB_LARGURA ?? 360), h: Number(process.env.OPENLAB_LARGURA ?? 360) * 0.75 })),
  ...cat.modelos.map((m) => ({ nome: `projeto-${m.id}`, chamada: 'projeto', de: m.conteudo as unknown, w: 720, h: 450 })),
].filter((t) => !so.length || so.includes(t.nome));
mkdirSync(saida, { recursive: true });
let falhas = 0, total = 0;
// Duas páginas em paralelo.
await Promise.all([0, 1].map(async () => {
  const p = await navegador.newPage({ viewport: { width: 1200, height: 900 } });
  p.on('pageerror', (e) => console.log(e.message));
  await p.goto(`${base}figuras.html`); await p.waitForFunction('window.figuras', undefined, { timeout: 15000 });
  for (let t = tarefas.shift(); t; t = tarefas.shift()) {
    try {
      const b64 = await p.evaluate(`figuras.${t.chamada}(${JSON.stringify(dados)}, ${JSON.stringify(t.de)}, ${t.w}, ${t.h})`) as string | null;
      if (!b64) { console.log(`sem modelo  ${t.nome}`); continue; }
      const bytes = Buffer.from(b64, 'base64'); total += bytes.length; writeFileSync(join(saida, `${t.nome}.webp`), bytes);
    } catch (e) { falhas++; console.log(`FALHA  ${t.nome}: ${e instanceof Error ? e.message.slice(0, 400) : e}`); }
  }
}));
// A tela só pede as figuras desta lista. As outras peças usam o desenho simples.
if (!process.env.OPENLAB_SAIDA) writeFileSync(join(web, 'src/dados/figuras.json'), `${JSON.stringify(readdirSync(saida).filter((f) => f.endsWith('.webp')).map((f) => f.slice(0, -5)).sort(), null, 1)}\n`);
console.log(`${Math.round(total / 1024)} KB em ${saida}`);
await navegador.close(); await servidor.close(); process.exitCode = falhas ? 1 : 0;
