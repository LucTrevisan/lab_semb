// Compila os projetos prontos com o arduino-cli e, no Uno e no Nano, compara o firmware executado com a simulação comportamental.
// Uso: node scripts/conferir-firmware.ts <pasta-de-trabalho> [projeto...]
import { resolve } from 'node:path';
import { carregarCatalogo } from '../apps/server/src/catalogo.ts';
import { criarFirmware } from '../apps/server/src/firmware.ts';
import { codigoAtual } from '../packages/core/src/index.ts';
import { MotorAvr, MotorComportamental, type Motor } from '../packages/simulador/src/index.ts';

const [pasta, ...ids] = process.argv.slice(2);
if (!pasta) throw new Error('Informe a pasta de trabalho.');
const cat = carregarCatalogo(resolve(import.meta.dirname, '../catalogo')), cli = criarFirmware(process.env, resolve(pasta));
if (!cli) throw new Error('arduino-cli não encontrado. Defina OPENLAB_ARDUINO_CLI.');
const sinal = AbortSignal.timeout(20 * 60_000), { nucleos } = await cli.estado(sinal);
let falhas = 0;

/** Leituras distintas, na ordem. As repetições dependem só do instante em que o programa começa. */
const leituras = (m: Motor) => { m.executar(4e6, () => false); return [...new Set(m.lerSerial().split('\r\n'))].filter(Boolean); };
/** Compara textos com tolerância de 3 % nos números, porque o tempo real de cada instrução muda um pouco as medidas. */
const parecidas = (a: string, b: string) => a.replace(/[\d.]+/g, '#') === b.replace(/[\d.]+/g, '#') && (a.match(/\d+(\.\d+)?/g) ?? []).every((n, i) => Math.abs(Number(n) - Number(b.match(/\d+(\.\d+)?/g)![i])) <= Math.max(0.1, Number(n) * 0.03));

for (const m of cat.modelos.filter((x) => !ids.length || ids.includes(x.id))) {
  const placa = cat.placas.find((p) => p.id === m.conteudo.placaId)!, { arquivos, gerado } = codigoAtual(m.conteudo, cat);
  if (!nucleos.some((n) => placa.fqbn.startsWith(`${n.id}:`))) { console.log(`--     ${m.id}: núcleo ${placa.fqbn.split(':')[0]} não instalado`); continue; }
  const antes = performance.now();
  const r = await cli.compilar(placa.fqbn, arquivos, sinal, () => {});
  const seg = ((performance.now() - antes) / 1000).toFixed(0);
  if (!r.ok) { falhas++; console.log(`FALHA  ${m.id} (${gerado.bibliotecas.join(', ')}): ${r.erros.filter((e) => e.nivel === 'erro').map((e) => `${e.arquivo}:${e.linha} ${e.texto}`).join(' | ')}`); continue; }
  const b = r.binario!, detalhe = b.formato === 'esp' ? `${b.partes.length} partes em ${b.partes.map((p) => `0x${p.endereco.toString(16)}`).join(', ')}` : b.formato;
  let comparacao = '';
  if (b.formato === 'hex') {
    const firmware = leituras(new MotorAvr(m.conteudo, cat, b.dados)), comport = leituras(new MotorComportamental(m.conteudo, cat, arquivos));
    const diferentes = comport.filter((x) => !firmware.some((y) => parecidas(x, y)));
    comparacao = diferentes.length ? `, DIFERE da simulação: ${diferentes.join(' | ')}` : `, igual à simulação em ${comport.length} mensagens`;
    if (diferentes.length) falhas++;
  }
  console.log(`ok     ${m.id}: ${seg} s, ${r.tamanho?.programa} de ${r.tamanho?.programaMax} bytes, ${detalhe}${comparacao}`);
}
process.exitCode = falhas ? 1 : 0;
