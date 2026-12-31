import { X509Certificate } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { get } from 'node:https';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, it } from 'vitest';
import { criarApp } from '../src/app.ts';
import { carregarCatalogo } from '../src/catalogo.ts';
import { ipPrivado, prepararTls } from '../src/https.ts';
import { RepositorioProjetos } from '../src/repositorio.ts';

it('reconhece redes privadas', () => { expect(['10.1.2.3', '172.31.0.1', '192.168.0.9', '8.8.8.8', '172.32.0.1'].map(ipPrivado)).toEqual([true, true, true, false, false]); });

it('emite um certificado aceito por quem instala a autoridade e o refaz quando o endereço muda', async () => {
  const pasta = mkdtempSync(join(tmpdir(), 'openlab-tls-')), repo = new RepositorioProjetos(':memory:');
  const a = prepararTls(pasta, [], ['192.168.0.10', '8.8.8.8'], 'lab-01');
  const cert = new X509Certificate(a.cert);
  expect([cert.checkIP('192.168.0.10'), cert.checkIP('8.8.8.8'), cert.checkHost('lab-01.local')]).toEqual(['192.168.0.10', undefined, 'lab-01.local']);
  expect(prepararTls(pasta, [], ['192.168.0.10'], 'lab-01').cert).toBe(a.cert);
  const b = prepararTls(pasta, [], ['10.0.0.5'], 'lab-01');
  expect(b.cert).not.toBe(a.cert); expect(b.autoridade).toBe(a.autoridade);

  const app = criarApp({ repositorio: repo, catalogo: carregarCatalogo(resolve(import.meta.dirname, '../../../catalogo')), https: b });
  try {
    await app.listen({ port: 0, host: '127.0.0.1' });
    const port = (app.server.address() as { port: number }).port;
    const pedir = (opcoes: object) => new Promise<number | string>((ok) => get({ host: '127.0.0.1', port, path: '/api/saude', agent: false, ...opcoes }, (r) => { r.resume(); ok(r.statusCode!); }).on('error', (e) => ok((e as { code?: string }).code ?? 'erro')));
    expect(await pedir({ ca: b.autoridade })).toBe(200);
    expect(await pedir({ ca: b.autoridade, servername: 'localhost', host: 'localhost', family: 4 })).toBe(200);
    expect(await pedir({})).toMatch(/CERT|SIGNATURE/);
  } finally { await app.close(); repo.fechar(); rmSync(pasta, { recursive: true }); }
});
