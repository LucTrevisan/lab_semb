// Grava o código gerado de cada projeto pronto em <pasta>/<projeto>/<projeto>.ino, para conferir com o arduino-cli.
// Uso: node scripts/exportar-sketches.ts <pasta>
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { carregarCatalogo } from '../apps/server/src/catalogo.ts';
import { ARQUIVO_PRINCIPAL, gerarCodigo } from '../packages/core/src/index.ts';

const destino = process.argv[2];
if (!destino) throw new Error('Informe a pasta de destino.');
const cat = carregarCatalogo(resolve(import.meta.dirname, '../catalogo'));
for (const m of cat.modelos) {
  const { arquivos, problemas } = gerarCodigo(m.conteudo, cat);
  mkdirSync(join(destino, m.id), { recursive: true });
  for (const a of arquivos) writeFileSync(join(destino, m.id, a.nome === ARQUIVO_PRINCIPAL ? `${m.id}.ino` : a.nome), a.texto);
  console.log(`${m.id}\t${cat.placas.find((p) => p.id === m.conteudo.placaId)?.fqbn}${problemas.map((p) => `\n  ${p.nivel}: ${p.texto}`).join('')}`);
}
