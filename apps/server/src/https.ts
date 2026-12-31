import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign, X509Certificate, type KeyObject } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { hostname, networkInterfaces } from 'node:os';
import { join } from 'node:path';

// Certificado próprio para a rede do laboratório, sem serviço externo. Só o necessário de ASN.1 (DER) e X.509.
const der = (tag: number, ...partes: Uint8Array[]): Buffer => {
  const corpo = Buffer.concat(partes), n = corpo.length;
  const tam = n < 128 ? [n] : n < 256 ? [0x81, n] : [0x82, n >> 8, n & 255];
  return Buffer.concat([Buffer.from([tag, ...tam]), corpo]);
};
const seq = (...p: Uint8Array[]) => der(0x30, ...p);
const oid = (hex: string) => der(6, Buffer.from(hex, 'hex'));
const ECDSA = seq(oid('2a8648ce3d040302'));
const nomeX = (cn: string) => seq(der(0x31, seq(oid('550403'), der(0x0c, Buffer.from(cn)))));
const data = (d: Date) => der(0x18, Buffer.from(`${d.toISOString().replace(/[-:T]/g, '').slice(0, 14)}Z`));
const extensao = (id: string, critica: boolean, valor: Uint8Array) => seq(oid(id), ...(critica ? [der(1, Buffer.from([255]))] : []), der(4, valor));
const chaveId = (k: KeyObject) => createHash('sha1').update(k.export({ type: 'spki', format: 'der' })).digest();
const ipv4 = (ip: string) => Buffer.from(ip.split('.').map(Number));

/** Redes privadas: a autoridade só vale para elas e para os nomes deste computador, mesmo se a chave vazar. */
const REDES = [['10.0.0.0', '255.0.0.0'], ['172.16.0.0', '255.240.0.0'], ['192.168.0.0', '255.255.0.0'], ['169.254.0.0', '255.255.0.0'], ['127.0.0.0', '255.0.0.0']] as const;
export const ipPrivado = (ip: string) => REDES.some(([r, m]) => ipv4(ip).every((b, i) => (b & ipv4(m)[i]!) === ipv4(r)[i]));

function certificado(d: { titular: string; emissor: string; publica: KeyObject; assina: KeyObject; dias: number; extensoes: Uint8Array[] }): string {
  const serie = randomBytes(16); serie[0] = (serie[0]! & 0x7f) | 1;
  const corpo = seq(der(0xa0, der(2, Buffer.from([2]))), der(2, serie), ECDSA, nomeX(d.emissor), seq(data(new Date(Date.now() - 86_400_000)), data(new Date(Date.now() + d.dias * 86_400_000))), nomeX(d.titular),
    d.publica.export({ type: 'spki', format: 'der' }), der(0xa3, seq(...d.extensoes)));
  const tudo = seq(corpo, ECDSA, der(3, Buffer.from([0]), sign('sha256', corpo, d.assina)));
  return `-----BEGIN CERTIFICATE-----\n${tudo.toString('base64').match(/.{1,64}/g)!.join('\n')}\n-----END CERTIFICATE-----\n`;
}
const par = () => generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const pem = (k: KeyObject) => k.export({ type: 'pkcs8', format: 'pem' }) as string;

function criarAutoridade(nome: string, maquina: string) {
  const { publicKey, privateKey } = par();
  const permitidos = [...REDES.map(([r, m]) => seq(der(0x87, ipv4(r), ipv4(m)))), ...['localhost', maquina, 'local'].map((n) => seq(der(0x82, Buffer.from(n))))];
  return { chave: pem(privateKey), cert: certificado({ titular: nome, emissor: nome, publica: publicKey, assina: privateKey, dias: 3650, extensoes: [
    extensao('551d13', true, seq(der(1, Buffer.from([255])), der(2, Buffer.from([0])))), extensao('551d0f', true, der(3, Buffer.from([1, 0x06]))), extensao('551d0e', false, der(4, chaveId(publicKey))),
    extensao('551d1e', true, seq(der(0xa0, ...permitidos))),
  ] }) };
}
function criarServidor(autoridade: { chave: string; cert: string }, nomes: string[], ips: string[]) {
  const { publicKey, privateKey } = par(), ca = new X509Certificate(autoridade.cert), assina = createPrivateKey(autoridade.chave);
  return { chave: pem(privateKey), cert: certificado({ titular: 'Lab IoT', emissor: ca.subject.replace(/^CN=/, ''), publica: publicKey, assina, dias: 390, extensoes: [
    extensao('551d13', true, seq()), extensao('551d0f', true, der(3, Buffer.from([7, 0x80]))), extensao('551d25', false, seq(oid('2b06010505070301'))),
    extensao('551d23', false, seq(der(0x80, chaveId(createPublicKey(ca.publicKey.export({ type: 'spki', format: 'pem' })))))),
    extensao('551d11', false, seq(...nomes.map((n) => der(0x82, Buffer.from(n))), ...ips.map((i) => der(0x87, ipv4(i))))),
  ] }) };
}

export const enderecosDaRede = (): string[] => Object.values(networkInterfaces()).flatMap((l) => l ?? []).filter((i) => i.family === 'IPv4' && !i.internal).map((i) => i.address);
export interface Tls { key: string; cert: string; autoridade: string; nomes: string[] }

/** Cria a autoridade uma vez e refaz o certificado do servidor quando o endereço muda ou o prazo está no fim. */
export function prepararTls(pasta: string, extras: string[] = [], ips = enderecosDaRede(), maquina = hostname().toLowerCase()): Tls {
  mkdirSync(pasta, { recursive: true });
  const arq = (n: string) => join(pasta, n), ler = (n: string) => readFileSync(arq(n), 'utf8'), gravar = (n: string, t: string, mode = 0o600) => writeFileSync(arq(n), t, { mode });
  if (!existsSync(arq('autoridade.key')) || !existsSync(arq('autoridade.crt'))) { const a = criarAutoridade(`Lab IoT ${maquina} ${randomBytes(3).toString('hex')}`, maquina); gravar('autoridade.key', a.chave); gravar('autoridade.crt', a.cert, 0o644); }
  const autoridade = { chave: ler('autoridade.key'), cert: ler('autoridade.crt') };
  const validos = [...new Set(['127.0.0.1', ...ips, ...extras.filter((e) => /^\d+(\.\d+){3}$/.test(e))])].filter(ipPrivado);
  const nomes = [...new Set(['localhost', maquina, `${maquina}.local`, ...extras.filter((e) => /\.local$/.test(e))])];
  const serve = () => {
    if (!existsSync(arq('servidor.crt')) || !existsSync(arq('servidor.key'))) return false;
    const c = new X509Certificate(ler('servidor.crt'));
    return Date.parse(c.validTo) - Date.now() > 30 * 86_400_000 && c.verify(new X509Certificate(autoridade.cert).publicKey) && validos.every((i) => c.checkIP(i)) && nomes.every((n) => c.checkHost(n));
  };
  if (!serve()) { const s = criarServidor(autoridade, nomes, validos); gravar('servidor.key', s.chave); gravar('servidor.crt', s.cert); }
  return { key: ler('servidor.key'), cert: ler('servidor.crt') + autoridade.cert, autoridade: autoridade.cert, nomes: [...validos.filter((i) => i !== '127.0.0.1'), maquina] };
}
