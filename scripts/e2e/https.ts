// Modo laboratório: o servidor de verdade, com HTTPS, aberto no Chrome instalado. Requer "npm run build" antes.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright-core';

const temp = mkdtempSync(join(tmpdir(), 'openlab-https-')), http = 18080, https = 18443;
const servidor = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', resolve(import.meta.dirname, '../laboratorio.ts')], {
  env: { ...process.env, HOST: '127.0.0.1', HTTPS: '1', PORT: String(http), PORT_HTTPS: String(https), OPENLAB_BANCO: join(temp, 'b.sqlite'), OPENLAB_HTTPS: join(temp, 'https') }, stdio: ['ignore', 'pipe', 'inherit'],
});
let navegador;
try {
  await new Promise<void>((ok, falha) => { servidor.stdout.on('data', (d) => { if (String(d).includes('lab_IoT em')) ok(); }); servidor.once('exit', () => falha(new Error('O servidor não abriu.'))); setTimeout(() => falha(new Error('O servidor demorou.')), 20_000).unref(); });
  navegador = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' });
  // A confiança no certificado é conferida em apps/server/test/https.test.ts; aqui o Chrome não o tem instalado.
  const c = await navegador.newContext({ ignoreHTTPSErrors: true, locale: 'pt-BR' }), p = await c.newPage(); c.setDefaultTimeout(8000);
  await p.goto(`https://localhost:${https}/turmas`);
  assert.deepEqual(await p.evaluate('[isSecureContext, "serial" in navigator]'), [true, true]);
  await p.getByLabel('Seu nome').fill('Marta Reis'); await p.getByLabel('Usuário').fill('marta'); await p.getByLabel('Senha').fill('senha-da-marta');
  await p.getByRole('button', { name: 'Criar conta de professor' }).click();
  await p.getByLabel('Nome da turma').waitFor();
  const [cookie] = await c.cookies();
  assert.deepEqual([cookie?.name, cookie?.secure, cookie?.httpOnly, cookie?.sameSite], ['openlab_sessao', true, true, 'Strict']);
  console.log('ok     HTTPS: contexto seguro com Web Serial, conta criada e cookie protegido');
} catch (e) { process.exitCode = 1; console.log(`FALHA  HTTPS\n${e instanceof Error ? e.message : e}`); }
finally {
  await navegador?.close();
  if (servidor.exitCode === null) { const fim = new Promise((ok) => servidor.once('exit', ok)); servidor.kill(); await fim; }
  rmSync(temp, { recursive: true, maxRetries: 5, retryDelay: 200 });
}
