import { randomInt } from 'node:crypto';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { criarApp } from './app.ts';
import { carregarCatalogo } from './catalogo.ts';
import { criarFirmware } from './firmware.ts';
import { enderecosDaRede, prepararTls } from './https.ts';
import { configDoAmbiente, criarIa } from './ia.ts';
import { criarKicad } from './kicad.ts';
import { RepositorioProjetos } from './repositorio.ts';

const raiz = resolve(import.meta.dirname, '../../..');
const porta = Number(process.env.PORT ?? 8080);
const host = process.env.HOST ?? '127.0.0.1';

const catalogo = carregarCatalogo(process.env.OPENLAB_CATALOGO ?? join(raiz, 'catalogo'));
for (const p of catalogo.problemas) console.warn(`Catálogo: ${p.arquivo}\n${p.motivo}`);

const repositorio = new RepositorioProjetos(process.env.OPENLAB_BANCO ?? join(raiz, 'dados/openlab.sqlite'));
const ia = criarIa(configDoAmbiente(process.env));
const firmware = criarFirmware(process.env, process.env.OPENLAB_FIRMWARE ?? join(raiz, 'dados/firmware'));
const kicad = criarKicad(process.env, process.env.OPENLAB_KICAD ?? join(raiz, 'dados/kicad'));
const tls = process.env.HTTPS === '1' ? prepararTls(process.env.OPENLAB_HTTPS ?? join(raiz, 'dados/https'), (process.env.OPENLAB_ENDERECOS ?? '').split(',').map((x) => x.trim()).filter(Boolean)) : null;
const portaHttps = Number(process.env.PORT_HTTPS ?? 8443);
const semContas = !repositorio.db.prepare('SELECT 1 FROM usuarios LIMIT 1').get();
const codigoInstalacao = semContas ? String(randomInt(10_000_000, 100_000_000)) : null;
const app = criarApp({ repositorio, https: tls, codigoInstalacao, catalogo, ia, firmware, kicad, pastaWeb: join(raiz, 'apps/web/dist'), log: true });

for (const sinal of ['SIGINT', 'SIGTERM'] as const)
  process.once(sinal, () => void fechar().then(() => { repositorio.fechar(); process.exit(0); }));

let fechar = () => app.close() as Promise<unknown>;
if (!tls) await app.listen({ port: porta, host });
else {
  await app.listen({ port: portaHttps, host });
  // A porta sem criptografia atende este computador e, para os outros, só leva ao endereço seguro.
  const simples = createServer((req, res) => {
    if (/^(127\.|::1$|::ffff:127\.)/.test(req.socket.remoteAddress ?? '') && !req.headers['x-forwarded-for']) { app.routing(req, res); return; }
    if (req.url === '/openlab.crt') { res.writeHead(200, { 'content-type': 'application/x-x509-ca-cert', 'content-disposition': 'attachment; filename="openlab.crt"' }).end(tls.autoridade); return; }
    const alvo = (req.headers.host ?? '').replace(/:\d+$/, '');
    if (!/^[a-z0-9.-]+$/i.test(alvo)) { res.writeHead(400).end(); return; }
    res.writeHead(307, { location: `https://${alvo}:${portaHttps}${req.url ?? '/'}` }).end();
  });
  await new Promise<void>((ok, falha) => simples.once('error', falha).listen(porta, host, ok));
  fechar = () => { simples.close(); simples.closeAllConnections(); return app.close(); };
}
const naRede = !/^(127\.|localhost$|::1$)/.test(host);
if (naRede) for (const ip of enderecosDaRede()) console.log(`Na rede: ${tls ? `https://${ip}:${portaHttps}  (certificado para instalar: http://${ip}:${porta}/openlab.crt)` : `http://${ip}:${porta}`}`);
if (naRede && !tls) console.warn('Aviso: sem HTTPS, as senhas passam pela rede sem proteção. Use "npm run laboratorio".');
if (naRede && codigoInstalacao) console.warn(`Aviso: nenhuma conta criada, e qualquer pessoa da rede vê todos os projetos. Crie a conta do professor em Turmas. Código para criar de outro computador: ${codigoInstalacao}`);
console.log(`lab_IoT em http://${host === '0.0.0.0' ? 'localhost' : host}:${porta} (${catalogo.placas.length} placas, ${catalogo.componentes.length} componentes, IA ${ia ? `${ia.nome} em ${ia.destino}` : 'desligada'}, compilador ${firmware ? 'ligado' : 'não encontrado'}, KiCad ${kicad ? 'ligado' : 'não encontrado'})`);
