// Gera a PCB de todos os projetos prontos, passa pelo ERC e pelo DRC do KiCad e exporta os Gerbers. Uso: node scripts/conferir-kicad.ts [filtro]
// O kicad-cli é procurado como no servidor; OPENLAB_KICAD_CLI indica outro.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { conferirPcb, montarPcb, projetoKicad, rotear, zipar } from '../packages/core/src/index.ts';
import { carregarCatalogo } from '../apps/server/src/catalogo.ts';
import { criarKicad } from '../apps/server/src/kicad.ts';

const filtro = process.argv[2] ?? '', temporaria = mkdtempSync(join(tmpdir(), 'openlab-kicad-')), saida = process.env.OPENLAB_SAIDA;
const cat = carregarCatalogo(join(import.meta.dirname, '..', 'catalogo')), kicad = criarKicad(process.env, temporaria);
if (!kicad) { console.error('O kicad-cli não foi encontrado.'); process.exit(2); }
const sinal = () => AbortSignal.timeout(120_000);
let ruins = 0;
async function conferir(m: (typeof cat.modelos)[number]) {
  const r = montarPcb(m.conteudo, cat);
  if (!r.ok) { ruins++; return `✗ ${m.id}: ${r.motivo}`; }
  const rotas = rotear(r.pcb), proprios = conferirPcb(r.pcb, rotas), { nome, arquivos } = projetoKicad(m.conteudo, r.pcb, rotas);
  const achados = await kicad!.conferir(nome, arquivos, sinal()), gerbers = await kicad!.fabricar(nome, arquivos, r.pcb.camadas, sinal());
  if (saida) { mkdirSync(saida, { recursive: true }); writeFileSync(join(saida, `${m.id}.zip`), zipar([...arquivos, ...gerbers.map((g) => ({ ...g, nome: `gerber/${g.nome}` }))])); }
  const bom = !achados.length && !proprios.length && gerbers.length === 9;
  if (!bom) ruins++;
  return [`${bom ? '✓' : '✗'} ${m.id} ${r.pcb.largura}×${r.pcb.altura} mm, ${r.pcb.redes.length} redes, ${rotas.vias.length} vias, ${gerbers.length} arquivos de fabricação`, ...proprios.map((p) => `    próprio, ${p.nivel}: ${p.texto}`), ...achados.map((a) => `    KiCad, ${a.nivel}: ${a.texto} (${a.tipo}): ${a.itens.join(' | ')}`)].join('\n');
}
const fila = cat.modelos.filter((m) => m.id.includes(filtro));
await Promise.all([1, 2, 3].map(async () => { for (let m = fila.shift(); m; m = fila.shift()) console.log(await conferir(m)); }));
rmSync(temporaria, { recursive: true, force: true });
process.exitCode = ruins ? 1 : 0;
