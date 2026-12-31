// Base dos testes de ponta a ponta: servidor real, banco temporário e o Chrome instalado. Requer "npm run build" antes.
// Uso: node scripts/e2e/<parte>.ts [pasta-para-capturas]
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, type Page } from 'playwright-core';
import { criarApp } from '../../apps/server/src/app.ts';
import { carregarCatalogo } from '../../apps/server/src/catalogo.ts';
import type { AdaptadorFirmware } from '../../apps/server/src/firmware.ts';
import { criarKicad, type AdaptadorKicad } from '../../apps/server/src/kicad.ts';
import type { AdaptadorIa } from '../../apps/server/src/ia.ts';
import { RepositorioProjetos } from '../../apps/server/src/repositorio.ts';

const raiz = resolve(import.meta.dirname, '../..');
const pastaWeb = join(raiz, 'apps/web/dist');
assert(existsSync(pastaWeb), 'Execute "npm run build" antes.');
const capturas = process.argv[2];
export const temp = mkdtempSync(join(tmpdir(), 'openlab-e2e-'));
export const repositorio = new RepositorioProjetos(join(temp, 'b.sqlite'));
export const catalogo = carregarCatalogo(join(raiz, 'catalogo'));
export const modelo = catalogo.modelos.find((m) => m.id === 'monitor-ambiente-esp32c3')!.conteudo;
/** Uma parte pode definir uma IA ou um compilador simulado antes de importar este arquivo. */
const app = criarApp({ repositorio, catalogo, pastaWeb, ia: (globalThis as { iaDeTeste?: AdaptadorIa }).iaDeTeste ?? null, firmware: (globalThis as { firmwareDeTeste?: AdaptadorFirmware }).firmwareDeTeste ?? null,
  // Com OPENLAB_KICAD_CLI, a parte de fabricação usa o KiCad de verdade.
  kicad: process.env.OPENLAB_KICAD_CLI ? criarKicad(process.env, join(temp, 'kicad')) : (globalThis as { kicadDeTeste?: AdaptadorKicad }).kicadDeTeste ?? null });
export const base = await app.listen({ port: 0, host: '127.0.0.1' });
const navegador = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' });
export const contexto = await navegador.newContext({ viewport: { width: 1366, height: 768 }, locale: 'pt-BR' });
contexto.setDefaultTimeout(8000);

const erros: string[] = [];
export function vigiar(p: Page): Page {
  p.on('pageerror', (e) => erros.push(`${p.url()}: ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('409')) erros.push(`${p.url()}: ${m.text()}`); });
  p.on('request', (r) => { if (!r.url().startsWith(base) && !/^(data|blob):/.test(r.url())) erros.push(`requisição externa: ${r.url()}`); });
  return p;
}
export const page = vigiar(await contexto.newPage());
export const salvo = (p: Page) => p.locator('[data-estado=salvo]').waitFor();
export const foto = async (nome: string, p = page) => { if (capturas) await p.screenshot({ path: join(capturas, `${nome}.png`), fullPage: true }); };

let falhas = 0;
export async function passo(nome: string, f: () => Promise<void>) {
  try { await f(); console.log(`ok     ${nome}`); }
  catch (e) { falhas++; console.log(`FALHA  ${nome}\n${e instanceof Error ? e.message : e}`); await foto(`falha-${process.pid}-${falhas}`); }
}
export async function finalizar() {
  await passo('sem erros no console e sem acesso à internet', async () => assert.deepEqual(erros, []));
  await navegador.close();
  await app.close();
  repositorio.fechar();
  rmSync(temp, { recursive: true });
  process.exitCode = falhas ? 1 : 0;
}
