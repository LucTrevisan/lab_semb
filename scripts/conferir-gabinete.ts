// Gera o gabinete de todos os projetos prontos e confere os sólidos. Uso: node scripts/conferir-gabinete.ts [filtro]
// Com OPENLAB_OPENSCAD apontando para o OpenSCAD, compara também o volume do arquivo .scad.
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { montarGabinete, paraScad } from '../packages/core/src/index.ts';
import { carregarCatalogo } from '../apps/server/src/catalogo.ts';
import { criarLetras } from '../apps/web/src/gabinete/letras.ts';
import { avaliar, malhaDe, naMesa, paraStl } from '../apps/web/src/gabinete/solido.ts';

const raiz = join(import.meta.dirname, '..'), exigir = createRequire(join(raiz, 'apps/web/package.json')), Module = (await import('../node_modules/manifold-3d/manifold.js')).default;
const m = await Module(); m.setup();
const { parse } = exigir('opentype.js') as typeof import('opentype.js');
const letras = criarLetras(parse, new Uint8Array(readFileSync(exigir.resolve('@fontsource/archivo/files/archivo-latin-600-normal.woff'))).buffer as ArrayBuffer);
const cat = carregarCatalogo(join(raiz, 'catalogo')), filtro = process.argv[2] ?? '', scad = process.env.OPENLAB_OPENSCAD, saida = process.env.OPENLAB_SAIDA, temporaria = mkdtempSync(join(tmpdir(), 'openlab-scad-'));
if (saida) mkdirSync(saida, { recursive: true });
let ruins = 0;

/** Volume pelo teorema da divergência; 0 em "soltas" quer dizer que cada aresta pertence a exatamente duas faces. */
function medirStl(b: Uint8Array): { volume: number; soltas: number } {
  const v = new DataView(b.buffer, b.byteOffset), n = v.getUint32(80, true), arestas = new Map<string, number>();
  let volume = 0;
  for (let t = 0; t < n; t++) {
    const p = [0, 1, 2].map((k) => [0, 1, 2].map((e) => v.getFloat32(84 + t * 50 + 12 + k * 12 + e * 4, true))), [a, c, d] = p as [number[], number[], number[]];
    volume += (a[0]! * (c[1]! * d[2]! - c[2]! * d[1]!) - a[1]! * (c[0]! * d[2]! - c[2]! * d[0]!) + a[2]! * (c[0]! * d[1]! - c[1]! * d[0]!)) / 6;
    for (let k = 0; k < 3; k++) { const x = p[k]!.join(), y = p[(k + 1) % 3]!.join(); arestas.set(`${x}|${y}`, (arestas.get(`${x}|${y}`) ?? 0) + 1); arestas.set(`${y}|${x}`, (arestas.get(`${y}|${x}`) ?? 0) - 1); }
  }
  return { volume, soltas: [...arestas.values()].filter((x) => x !== 0).length };
}
function lerStlTexto(t: string): number {
  const v = [...t.matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)].map((q) => [Number(q[1]), Number(q[2]), Number(q[3])] as const);
  let s = 0;
  for (let i = 0; i < v.length; i += 3) { const [a, c, d] = [v[i]!, v[i + 1]!, v[i + 2]!]; s += (a[0] * (c[1] * d[2] - c[2] * d[1]) - a[1] * (c[0] * d[2] - c[2] * d[0]) + a[2] * (c[0] * d[1] - c[1] * d[0])) / 6; }
  return s;
}
const tarefas = cat.modelos.filter((x) => x.id.includes(filtro)).flatMap((x) => (['pcb', 'protoboard'] as const).map((conteudo) => ({ x, conteudo })));
async function conferir({ x, conteudo }: (typeof tarefas)[number]) {
  const inicio = performance.now(), r = montarGabinete({ ...x.conteudo, gabinete: { ...x.conteudo.gabinete, conteudo, abas: conteudo === 'protoboard' } }, cat), nome = `${x.id}-${conteudo}`;
  if (!r.ok) { ruins++; return `✗ ${nome}: ${r.motivo}`; }
  const g = r.gabinete, falhas = g.avisos.filter((a) => a.nivel === 'erro').map((a) => a.texto), partes = { base: avaliar(m, g.base, letras), tampa: avaliar(m, g.tampa, letras) };
  const choque = partes.base.intersect(partes.tampa).volume();
  if (choque > 0.01) falhas.push(`a tampa e a base se atravessam (${choque.toFixed(1)} mm³)`);
  for (const [n, s] of Object.entries(partes)) {
    const pedacos = s.decompose().length;
    if (pedacos !== 1) falhas.push(`${n} tem ${pedacos} partes separadas`);
    for (const c of g.corpos) { const v = s.intersect(m.Manifold.cube([c.w, c.d, c.h]).translate([c.x, c.y, c.z])).volume(); if (v > 0.5) falhas.push(`${c.ref || c.nome} atravessa a ${n} (${v.toFixed(0)} mm³)`); }
    const stl = paraStl(malhaDe(naMesa(s, n === 'tampa'))), medida = medirStl(stl);
    if (medida.soltas) falhas.push(`${n}: ${medida.soltas} arestas abertas`);
    if (Math.abs(medida.volume - s.volume()) > 1) falhas.push(`${n}: volume do STL ${medida.volume.toFixed(1)}, esperado ${s.volume().toFixed(1)}`);
    if (saida) writeFileSync(join(saida, `${nome}-${n}.stl`), stl);
    if (scad) {
      const base = join(temporaria, `${nome}-${n}`);
      const fonte = `$fn = 48;\n${paraScad(n === 'base' ? g.base : g.tampa, letras)}\n`;
      writeFileSync(`${base}.scad`, fonte);
      if (saida) writeFileSync(join(saida, `${nome}-${n}.scad`), fonte);
      await promisify(execFile)(scad, ['-o', `${base}.stl`, `${base}.scad`], { windowsHide: true });
      const v = lerStlTexto(readFileSync(`${base}.stl`, 'utf8')), dif = Math.abs(v / s.volume() - 1);
      if (dif > 0.002) falhas.push(`${n}: o OpenSCAD deu ${v.toFixed(0)} mm³ e o Manifold, ${s.volume().toFixed(0)}`);
    }
  }
  if (falhas.length) ruins++;
  const e = g.externo;
  return [`${falhas.length ? '✗' : '✓'} ${nome} ${e.x.toFixed(0)}×${e.y.toFixed(0)}×${e.z.toFixed(0)} mm, ${((partes.base.volume() + partes.tampa.volume()) / 1000).toFixed(0)} cm³, ${(performance.now() - inicio).toFixed(0)} ms${g.texto ? `, "${g.texto.linhas.join(' / ')}" ${g.texto.h} mm` : ''}`, ...falhas.map((t) => `    ${t}`), ...g.avisos.filter((a) => a.nivel === 'alerta').map((a) => `    alerta: ${a.texto}`)].join('\n');
}
await Promise.all([1, 2, 3].map(async () => { for (let t = tarefas.shift(); t; t = tarefas.shift()) console.log(await conferir(t)); }));
rmSync(temporaria, { recursive: true, force: true });
process.exitCode = ruins ? 1 : 0;
