// Gera docs/LICENCAS-TERCEIROS.md a partir do package-lock.json e falha se houver licença fora da lista aceita.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ACEITAS = new Set(['Zlib', 'MIT', 'MIT-0', 'ISC', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', '0BSD', 'BlueOak-1.0.0', 'OFL-1.1', 'MPL-2.0', 'CC0-1.0', 'Unlicense', 'Python-2.0']);
const raiz = resolve(import.meta.dirname, '..');
type Pacote = { version?: string; license?: string; dev?: boolean; link?: boolean };
const lock = JSON.parse(readFileSync(join(raiz, 'package-lock.json'), 'utf8')) as { packages: Record<string, Pacote> };
const pacotes = Object.entries(lock.packages)
  .filter(([caminho, p]) => caminho.includes('node_modules/') && !p.link)
  .map(([caminho, p]) => ({ nome: caminho.split('node_modules/').at(-1)!, versao: p.version ?? '', licenca: p.license ?? 'não informada', dev: !!p.dev }))
  .sort((a, b) => a.nome.localeCompare(b.nome));
const aceita = (l: string) => l.replace(/[()]/g, '').split(' OR ').some((o) => o.split(' AND ').every((x) => ACEITAS.has(x)));
const recusados = pacotes.filter((p) => !aceita(p.licenca));
const tabela = (dev: boolean) => ['| Pacote | Versão | Licença |', '|---|---|---|',
  ...pacotes.filter((p) => p.dev === dev).map((p) => `| ${p.nome} | ${p.versao} | ${p.licenca} |`)].join('\n');
writeFileSync(join(raiz, 'docs/LICENCAS-TERCEIROS.md'),
  `# Licenças de terceiros\n\nGerado por \`npm run licencas\`. Não edite à mão.\n\n## Em uso pela aplicação\n\n${tabela(false)}\n\n## Somente para desenvolvimento\n\n${tabela(true)}\n`);
console.log(`${pacotes.length} pacotes verificados`);
for (const p of recusados) console.error(`Licença não aceita: ${p.nome} (${p.licenca})`);
process.exitCode = recusados.length ? 1 : 0;
