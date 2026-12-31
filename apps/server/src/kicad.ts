import { execFile, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { ArquivoZip } from '@openlab/core';

export interface AchadoKicad { origem: 'esquema' | 'placa'; nivel: 'erro' | 'alerta'; tipo: string; texto: string; itens: string[] }
/** Programa que confere e exporta a placa. Sem ele, o projeto do KiCad ainda pode ser baixado. */
export interface AdaptadorKicad {
  versao(sinal: AbortSignal): Promise<string>;
  conferir(nome: string, arquivos: ArquivoZip[], sinal: AbortSignal): Promise<AchadoKicad[]>;
  /** Gerbers e furação, um arquivo por camada. */
  fabricar(nome: string, arquivos: ArquivoZip[], camadas: 1 | 2, sinal: AbortSignal): Promise<ArquivoZip[]>;
}
export class ErroKicad extends Error {}

const TEXTOS: Record<string, string> = {
  power_pin_not_driven: 'Pino de alimentação sem fonte na rede', pin_not_connected: 'Pino sem ligação', pin_to_pin: 'Pinos incompatíveis na mesma rede', no_connect_connected: 'Pino marcado como livre está ligado',
  label_dangling: 'Nome de rede solto', isolated_pin_label: 'Rede com um só pino', clearance: 'Distância menor que a folga', shorting_items: 'Curto entre redes', tracks_crossing: 'Trilhas cruzadas',
  unconnected_items: 'Falta uma trilha', copper_edge_clearance: 'Cobre perto demais da borda', hole_clearance: 'Cobre perto demais de um furo', hole_to_hole: 'Furos próximos demais', courtyards_overlap: 'Peças no mesmo espaço',
  silk_overlap: 'Textos ou traços sobrepostos na serigrafia', silk_edge_clearance: 'Serigrafia cortada pela borda', silk_over_copper: 'Serigrafia sobre o cobre', solder_mask_bridge: 'Máscara de solda sem separação', track_width: 'Largura de trilha fora do limite',
  invalid_outline: 'Contorno da placa inválido', pth_inside_courtyard: 'Furo dentro do espaço de outra peça', npth_inside_courtyard: 'Furo de fixação dentro do espaço de uma peça', track_dangling: 'Trilha com ponta solta', via_dangling: 'Via sem uso',
  net_conflict: 'A placa e o esquema têm redes diferentes', missing_footprint: 'Peça do esquema ausente na placa', extra_footprint: 'Peça da placa ausente no esquema',
};
interface Violacao { severity: string; type: string; description: string; items?: { description: string }[] }
const lerViolacao = (origem: AchadoKicad['origem']) => (v: Violacao): AchadoKicad => ({ origem, nivel: v.severity === 'error' ? 'erro' : 'alerta', tipo: v.type, texto: TEXTOS[v.type] ?? v.description, itens: (v.items ?? []).map((i) => i.description) });
export const lerErc = (json: string): AchadoKicad[] => (JSON.parse(json) as { sheets: { violations: Violacao[] }[] }).sheets.flatMap((f) => f.violations.map(lerViolacao('esquema')));
export function lerDrc(json: string): AchadoKicad[] {
  const d = JSON.parse(json) as { violations: Violacao[]; unconnected_items: Violacao[]; schematic_parity: Violacao[] };
  // Divergência entre a placa e o esquema impede a fabricação, mesmo quando o KiCad a trata como aviso.
  return [...d.violations.map(lerViolacao('placa')), ...d.unconnected_items.map(lerViolacao('placa')), ...d.schematic_parity.map((v) => ({ ...lerViolacao('placa')(v), nivel: 'erro' as const }))];
}

export function criarKicad(env: NodeJS.ProcessEnv, pasta: string): AdaptadorKicad | null {
  const cli = acharCli(env);
  if (!cli) return null;
  const config = join(pasta, 'config');
  // Sem estas variáveis, o kicad-cli cria pastas no perfil do usuário e usa as preferências dele.
  const ambiente = { ...env, KICAD_CONFIG_HOME: config, KICAD_DOCUMENTS_HOME: config };
  const rodar = (cwd: string, args: string[], sinal: AbortSignal) => new Promise<string>((ok, falhou) => {
    execFile(cli, args, { cwd, env: ambiente, signal: sinal, windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (e, saida, erros) => {
      if (!e) ok(saida);
      else if (sinal.aborted) falhou(new ErroKicad('O KiCad demorou demais e foi interrompido.'));
      else falhou(new ErroKicad(`O KiCad não concluiu a tarefa. ${`${erros}\n${saida}`.trim().split(/\r?\n/).slice(-3).join(' ').slice(0, 400) || e.message}`));
    });
  });
  async function comProjeto<T>(arquivos: ArquivoZip[], tarefa: (dir: string) => Promise<T>): Promise<T> {
    mkdirSync(config, { recursive: true });
    const dir = mkdtempSync(join(pasta, 'placa-'));
    try {
      for (const a of arquivos) { const alvo = join(dir, a.nome); mkdirSync(dirname(alvo), { recursive: true }); writeFileSync(alvo, a.dados); }
      return await tarefa(dir);
    } finally { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
  }
  return {
    versao: async (sinal) => { mkdirSync(config, { recursive: true }); return (await rodar(pasta, ['version'], sinal)).trim(); },
    conferir: (nome, arquivos, sinal) => comProjeto(arquivos, async (dir) => {
      await rodar(dir, ['sch', 'erc', '--format', 'json', '--severity-all', '-o', 'erc.json', `${nome}.kicad_sch`], sinal);
      await rodar(dir, ['pcb', 'drc', '--format', 'json', '--severity-all', '--schematic-parity', '-o', 'drc.json', `${nome}.kicad_pcb`], sinal);
      return [...lerErc(readFileSync(join(dir, 'erc.json'), 'utf8')), ...lerDrc(readFileSync(join(dir, 'drc.json'), 'utf8'))];
    }),
    fabricar: (nome, arquivos, camadas, sinal) => comProjeto(arquivos, async (dir) => {
      const saida = join(dir, 'gerber'), cobre = camadas === 1 ? 'B.Cu' : 'F.Cu,B.Cu';
      mkdirSync(saida);
      await rodar(dir, ['pcb', 'export', 'gerbers', '-o', 'gerber', '--layers', `${cobre},F.Mask,B.Mask,F.SilkS,Edge.Cuts`, '--subtract-soldermask', `${nome}.kicad_pcb`], sinal);
      await rodar(dir, ['pcb', 'export', 'drill', '-o', 'gerber/', '--format', 'excellon', '--excellon-units', 'mm', '--excellon-separate-th', `${nome}.kicad_pcb`], sinal);
      return readdirSync(saida).sort().map((n) => ({ nome: n, dados: new Uint8Array(readFileSync(join(saida, n))) }));
    }),
  };
}

function acharCli(env: NodeJS.ProcessEnv): string | null {
  if (env.OPENLAB_KICAD_CLI) return env.OPENLAB_KICAD_CLI;
  const candidatos: string[] = [];
  if (process.platform === 'win32') for (const base of [env.ProgramFiles, env.LOCALAPPDATA && join(env.LOCALAPPDATA, 'Programs')]) {
    const pasta = base && join(base, 'KiCad');
    if (pasta && existsSync(pasta)) candidatos.push(...readdirSync(pasta).filter((v) => Number.parseFloat(v) >= 8).sort((a, b) => Number.parseFloat(b) - Number.parseFloat(a)).map((v) => join(pasta, v, 'bin', 'kicad-cli.exe')));
  }
  if (process.platform === 'darwin') candidatos.push('/Applications/KiCad/KiCad.app/Contents/MacOS/kicad-cli');
  const achado = candidatos.find((c) => existsSync(c));
  if (achado) return achado;
  const busca = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['kicad-cli'], { encoding: 'utf8', windowsHide: true });
  return busca.status === 0 ? busca.stdout.split(/\r?\n/)[0]!.trim() || null : null;
}
