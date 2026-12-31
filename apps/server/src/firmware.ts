import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import { ARQUIVO_PRINCIPAL, type Arquivo } from '@openlab/core';

export interface ErroCompilador { nivel: 'erro' | 'alerta'; arquivo: string; linha: number; coluna: number; texto: string }
export type Binario =
  | { formato: 'hex'; dados: string }
  | { formato: 'uf2'; dados: string }
  | { formato: 'esp'; modoFlash: string; frequencia: string; tamanho: string; partes: { endereco: number; dados: string }[] };
export interface ResultadoCompilacao {
  ok: boolean; erros: ErroCompilador[]; binario: Binario | null;
  tamanho: { programa: number; programaMax: number; memoria: number | null; memoriaMax: number | null } | null;
  /** Bibliotecas citadas em #include que o compilador não achou. */
  faltando: string[];
}
export interface PortaSerial { porta: string; nome: string; placa: string | null }
export interface EstadoFirmware { versao: string; nucleos: { id: string; versao: string }[]; bibliotecas: string[] }
export type AoSair = (texto: string) => void;

/** Compilador e gravador usados pelo servidor. Sem eles, o restante do lab_IoT continua funcionando. */
export interface AdaptadorFirmware {
  estado(sinal: AbortSignal): Promise<EstadoFirmware>;
  compilar(fqbn: string, arquivos: Arquivo[], sinal: AbortSignal, aoSair: AoSair): Promise<ResultadoCompilacao>;
  instalarBibliotecas(nomes: string[], sinal: AbortSignal, aoSair: AoSair): Promise<void>;
  portas(sinal: AbortSignal): Promise<PortaSerial[]>;
  /** Grava o que "compilar" acabou de produzir para a mesma placa e os mesmos arquivos. */
  gravar(fqbn: string, arquivos: Arquivo[], porta: string, sinal: AbortSignal, aoSair: AoSair): Promise<ResultadoCompilacao>;
}
export class ErroFirmware extends Error {}

const NOME_SKETCH = 'projeto';

/** Comentários somem; textos ficam, porque um "/*" dentro deles não abre comentário. O conteúdo de R"(...)" não interessa. */
const semComentarios = (t: string) => t.replace(/\\[ \t]*\r?\n/g, '')
  .replace(/R"([^\s()\\"]{0,16})\([\s\S]*?\)\1"|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\n]*/g, (x) => (x.startsWith('R"') ? '""' : x.startsWith('/') ? ' ' : x));

/** Impede que o programa leia arquivos do servidor ou mude as opções do compilador. Devolve o motivo da recusa, ou null. */
export function recusaDosArquivos(arquivos: Arquivo[]): string | null {
  for (const a of arquivos) {
    if (/^(build_opt|file_opts)\.h$/i.test(a.nome)) return `${a.nome} muda as opções do compilador e não é aceito.`;
    const t = semComentarios(a.texto), codigo = t.replace(/"(?:\\.|[^"\\\n])*"/g, '""');
    if (/##|%:%:|\?\?=/.test(codigo)) return `${a.nome}: a junção de palavras com ## não é aceita no compilador do servidor.`;
    // O montador tem comandos que leem arquivos: só passam instruções simples, como asm("nop").
    const contar = (r: RegExp, x: string) => [...x.matchAll(r)].length;
    if (contar(/\b(?:asm|__asm|__asm__)\b/g, codigo) !== contar(/\b(?:asm|__asm|__asm__)\b\s*(?:volatile\b|__volatile__\b)?\s*\(\s*"[^".\\]*"\s*[:)]/g, t)) return `${a.nome}: no compilador do servidor, asm aceita só uma instrução simples, como asm("nop").`;
    if (/__attribute|\[\[/.test(codigo) && contar(/\b(?:section|__section__)\b/g, codigo) !== contar(/\b(?:section|__section__)\b\s*\(\s*"[\w.$-]*"\s*\)/g, t)) return `${a.nome}: o nome de section precisa ser um texto simples.`;
    for (const m of t.matchAll(/^[ \t]*(?:#|%:)[ \t]*(include_next|include|import|embed)\b[ \t]*(.*)$/gm)) {
      const alvo = /^(?:<([^>]+)>|"([^"]+)")/.exec(m[2]!), nome = alvo?.[1] ?? alvo?.[2];
      if (m[1] !== 'include' || !nome) return `${a.nome}: use #include com o nome da biblioteca entre < > ou aspas.`;
      if (/\.\.|^[/\\~]|^[a-z]:/i.test(nome)) return `${a.nome}: #include aceita só bibliotecas e arquivos do projeto (${nome}).`;
    }
  }
  return null;
}

/** Erros do GCC com o nome do arquivo no projeto. As mensagens de dentro das bibliotecas apontam o arquivo delas. */
export function lerErros(saida: string): { erros: ErroCompilador[]; faltando: string[] } {
  const erros: ErroCompilador[] = [], faltando = new Set<string>();
  for (const m of saida.matchAll(/^(.+?):(\d+)(?::(\d+))?: (fatal error|error|warning): (.+)$/gm)) {
    const base = m[1]!.split(/[\\/]/).at(-1)!, arquivo = base === `${NOME_SKETCH}.ino` ? ARQUIVO_PRINCIPAL : base.replace(/\.ino\.cpp$/, '.ino');
    const texto = m[5]!.trim(), nivel = m[4] === 'warning' ? 'alerta' as const : 'erro' as const;
    if (!erros.some((e) => e.arquivo === arquivo && e.linha === Number(m[2]) && e.texto === texto)) erros.push({ nivel, arquivo, linha: Number(m[2]), coluna: Number(m[3] ?? 0), texto });
    const f = /^(\S+\.h(?:pp)?): No such file/.exec(texto);
    if (f) faltando.add(f[1]!);
  }
  return { erros: erros.slice(0, 60), faltando: [...faltando] };
}
export function lerTamanho(saida: string): ResultadoCompilacao['tamanho'] {
  const p = /Sketch uses (\d+) bytes.*?Maximum is (\d+)/.exec(saida), m = /Global variables use (\d+) bytes(?:.*?Maximum is (\d+))?/.exec(saida);
  return p ? { programa: Number(p[1]), programaMax: Number(p[2]), memoria: m ? Number(m[1]) : null, memoriaMax: m?.[2] ? Number(m[2]) : null } : null;
}
/** Arquivo flash_args do núcleo ESP32: opções da memória e o endereço de cada parte. */
export function lerFlashArgs(texto: string, ler: (nome: string) => Buffer): Extract<Binario, { formato: 'esp' }> {
  const opcao = (n: string, padrao: string) => new RegExp(`--flash[_-]${n}\\s+(\\S+)`).exec(texto)?.[1] ?? padrao;
  const partes = [...texto.matchAll(/(0x[0-9a-f]+)\s+(\S+\.bin)/gi)].map((m) => ({ endereco: parseInt(m[1]!, 16), dados: ler(m[2]!).toString('base64') }));
  return { formato: 'esp', modoFlash: opcao('mode', 'keep'), frequencia: opcao('freq', 'keep'), tamanho: opcao('size', 'keep'), partes };
}

/** Procura o arduino-cli: variável de ambiente, PATH e a cópia que vem no Arduino IDE 2. */
export function acharArduinoCli(env: NodeJS.ProcessEnv, existe: (p: string) => boolean = existsSync): string | null {
  const pedido = env.OPENLAB_ARDUINO_CLI?.trim();
  if (pedido) return /^(desligado|0|nao|não)$/i.test(pedido) ? null : pedido;
  const nome = process.platform === 'win32' ? 'arduino-cli.exe' : 'arduino-cli', ide = join('resources', 'app', 'lib', 'backend', 'resources', nome);
  return [
    ...(env.PATH ?? env.Path ?? '').split(delimiter).filter(Boolean).map((p) => join(p, nome)),
    ...[env.ProgramFiles, env.LOCALAPPDATA && join(env.LOCALAPPDATA, 'Programs')].filter((p): p is string => !!p).map((p) => join(p, 'Arduino IDE', ide)),
    '/Applications/Arduino IDE.app/Contents/Resources/app/lib/backend/resources/arduino-cli',
  ].find(existe) ?? null;
}

interface Saida { codigo: number; texto: string }

export class ArduinoCli implements AdaptadorFirmware {
  private exe: string; private pasta: string; private env: NodeJS.ProcessEnv;
  private bibliotecasDoUsuario: string | null | undefined;
  private prontos = new Map<string, ResultadoCompilacao>();
  /** Assinatura do que está compilado na pasta de cada placa. */
  private naPasta = new Map<string, string>();

  /** "pasta" guarda bibliotecas instaladas pelo lab_IoT e os arquivos de compilação. As pastas do Arduino IDE não são alteradas. */
  constructor(exe: string, pasta: string) {
    this.exe = exe; this.pasta = pasta;
    // As chaves e os endereços do lab_IoT não passam para o compilador.
    this.env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('OPENLAB_'))), ARDUINO_LOCALE: 'en', ARDUINO_UPDATER_ENABLE_NOTIFICATION: 'false' };
  }

  private executar(args: string[], sinal: AbortSignal, aoSair?: AoSair, proprias = true): Promise<Saida> {
    return new Promise((ok, falha) => {
      const env = proprias ? { ...this.env, ARDUINO_DIRECTORIES_USER: join(this.pasta, 'arduino') } : this.env;
      const p = spawn(this.exe, args, { env, signal: sinal, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      let texto = '';
      for (const s of [p.stdout, p.stderr]) { s.setEncoding('utf8'); s.on('data', (d: string) => { if (texto.length < 4e6) texto += d; aoSair?.(d); }); }
      p.once('error', (e: NodeJS.ErrnoException) => falha(sinal.aborted ? new ErroFirmware('A tarefa foi interrompida.') : new ErroFirmware(e.code === 'ENOENT' ? `O arduino-cli não foi encontrado em ${this.exe}.` : `O arduino-cli não pôde ser executado: ${e.message}`)));
      p.once('close', (c) => ok({ codigo: c ?? 1, texto }));
    });
  }
  private async json<T>(args: string[], sinal: AbortSignal, proprias = true): Promise<T> {
    const { codigo, texto } = await this.executar([...args, '--json'], sinal, undefined, proprias);
    try { if (codigo === 0) return JSON.parse(texto.slice(texto.search(/[[{]/))) as T; } catch { /* cai na mensagem abaixo */ }
    throw new ErroFirmware(`O arduino-cli respondeu com erro: ${texto.trim().slice(0, 300)}`);
  }
  /** Bibliotecas que a pessoa já instalou pelo Arduino IDE: são usadas, mas nunca alteradas. */
  private async pastaDoUsuario(sinal: AbortSignal): Promise<string | null> {
    if (this.bibliotecasDoUsuario !== undefined) return this.bibliotecasDoUsuario;
    const { codigo, texto } = await this.executar(['config', 'get', 'directories.user'], sinal, undefined, false).catch(() => ({ codigo: 1, texto: '' }));
    const p = codigo === 0 && texto.trim() ? join(texto.trim().split(/\r?\n/).at(-1)!, 'libraries') : join(homedir(), 'Documents', 'Arduino', 'libraries');
    return this.bibliotecasDoUsuario = existsSync(p) ? p : null;
  }

  async estado(sinal: AbortSignal): Promise<EstadoFirmware> {
    type Bib = { installed_libraries?: { library: { name: string } }[] };
    const [v, n, minhas, doUsuario] = await Promise.all([
      this.json<{ VersionString: string }>(['version'], sinal),
      this.json<{ platforms?: { id: string; installed_version?: string }[] }>(['core', 'list'], sinal),
      this.json<Bib>(['lib', 'list'], sinal), this.json<Bib>(['lib', 'list'], sinal, false),
    ]);
    return {
      versao: v.VersionString, nucleos: (n.platforms ?? []).map((p) => ({ id: p.id, versao: p.installed_version ?? '' })),
      bibliotecas: [...new Set([...minhas.installed_libraries ?? [], ...doUsuario.installed_libraries ?? []].map((b) => b.library.name))].sort(),
    };
  }

  private pastaDe(fqbn: string) { return join(this.pasta, 'compilacao', fqbn.replace(/[^\w-]+/g, '_')); }

  async compilar(fqbn: string, arquivos: Arquivo[], sinal: AbortSignal, aoSair: AoSair): Promise<ResultadoCompilacao> {
    const recusa = recusaDosArquivos(arquivos);
    if (recusa) throw new ErroFirmware(recusa);
    const assinatura = createHash('sha256').update(JSON.stringify([fqbn, arquivos])).digest('hex'), pronto = this.prontos.get(assinatura);
    if (pronto) { aoSair('Este programa já estava compilado.\n'); return pronto; }
    const base = this.pastaDe(fqbn), sketch = join(base, NOME_SKETCH), build = join(base, 'build');
    this.naPasta.delete(fqbn);
    rmSync(sketch, { recursive: true, force: true });
    mkdirSync(sketch, { recursive: true });
    for (const a of arquivos) writeFileSync(join(sketch, a.nome === ARQUIVO_PRINCIPAL ? `${NOME_SKETCH}.ino` : a.nome), a.texto);
    const extras = await this.pastaDoUsuario(sinal);
    // As mensagens passam sem os caminhos do servidor.
    const limpar = (t: string) => [this.pasta, extras, homedir()].reduce<string>((x, p) => (p ? x.replaceAll(p, '…') : x), t);
    const { codigo, texto } = await this.executar(['compile', '-b', fqbn, '--build-path', build, '--warnings', 'default', '--no-color', ...(extras ? ['--libraries', extras] : []), sketch], sinal, (t) => aoSair(limpar(t)));
    const { erros, faltando } = lerErros(texto), ok = codigo === 0;
    if (!ok && !erros.some((e) => e.nivel === 'erro')) {
      const grande = /(text section exceeds|Sketch too big|not enough memory|data section exceeds)/i.test(texto);
      const motivo = /platform not installed|Unknown FQBN|not found/i.test(texto) ? 'O pacote desta placa não está instalado no arduino-cli.' : grande ? 'O programa não cabe na memória da placa.' : limpar(/(?:Error|error)[^\n]*$/m.exec(texto)?.[0] ?? 'O compilador parou sem explicar o motivo. Veja a saída completa.');
      erros.push({ nivel: 'erro', arquivo: '', linha: 0, coluna: 0, texto: motivo });
    }
    const r: ResultadoCompilacao = { ok, erros, faltando, tamanho: lerTamanho(texto), binario: ok ? this.binario(build) : null };
    if (ok) {
      this.naPasta.set(fqbn, assinatura);
      this.prontos.set(assinatura, r);
      if (this.prontos.size > 8) this.prontos.delete(this.prontos.keys().next().value!);
    }
    return r;
  }
  private binario(build: string): Binario {
    const ler = (n: string) => readFileSync(join(build, n)), tem = (n: string) => existsSync(join(build, n)), p = `${NOME_SKETCH}.ino`;
    if (tem('flash_args')) return lerFlashArgs(ler('flash_args').toString('utf8'), ler);
    if (tem(`${p}.uf2`)) return { formato: 'uf2', dados: ler(`${p}.uf2`).toString('base64') };
    if (tem(`${p}.hex`)) return { formato: 'hex', dados: ler(`${p}.hex`).toString('utf8') };
    throw new ErroFirmware('O compilador não gerou um arquivo que o lab_IoT saiba gravar.');
  }

  async instalarBibliotecas(nomes: string[], sinal: AbortSignal, aoSair: AoSair): Promise<void> {
    await this.executar(['lib', 'update-index'], sinal, aoSair);
    const { codigo, texto } = await this.executar(['lib', 'install', '--no-color', ...nomes], sinal, aoSair);
    if (codigo !== 0) throw new ErroFirmware(/dial|lookup|timeout|no such host|connection/i.test(texto) ? 'Sem acesso à internet para baixar as bibliotecas. Instale-as pelo Arduino IDE quando houver conexão.' : `A instalação falhou: ${texto.trim().split('\n').at(-1)}`);
    this.prontos.clear();
  }

  async portas(sinal: AbortSignal): Promise<PortaSerial[]> {
    type Lista = { detected_ports?: { matching_boards?: { name: string }[]; port: { address: string; protocol: string; protocol_label?: string; properties?: Record<string, string> } }[] };
    const l = await this.json<Lista>(['board', 'list'], sinal);
    return (l.detected_ports ?? []).filter((p) => p.port.protocol === 'serial')
      .map((p) => ({ porta: p.port.address, nome: p.port.protocol_label ?? 'Porta serial', placa: p.matching_boards?.[0]?.name ?? null }));
  }

  async gravar(fqbn: string, arquivos: Arquivo[], porta: string, sinal: AbortSignal, aoSair: AoSair): Promise<ResultadoCompilacao> {
    let r = await this.compilar(fqbn, arquivos, sinal, aoSair);
    if (!r.ok) return r;
    const assinatura = createHash('sha256').update(JSON.stringify([fqbn, arquivos])).digest('hex');
    // A pasta da placa pode ter ficado com outro programa: nesse caso, compila de novo antes de gravar.
    if (this.naPasta.get(fqbn) !== assinatura) { this.prontos.delete(assinatura); r = await this.compilar(fqbn, arquivos, sinal, aoSair); if (!r.ok) return r; }
    const enviar = (b: string) => this.executar(['upload', '-b', b, '-p', porta, '--input-dir', join(this.pastaDe(fqbn), 'build'), '--no-color', '-v'], sinal, aoSair);
    let s = await enviar(fqbn);
    // Muitos Nano compatíveis vêm com o carregador antigo, em outra velocidade.
    if (s.codigo !== 0 && fqbn === 'arduino:avr:nano') { aoSair('\nTentando com o carregador antigo do Nano.\n'); s = await enviar('arduino:avr:nano:cpu=atmega328old'); }
    if (s.codigo !== 0) throw new ErroFirmware(motivoDaGravacao(s.texto));
    return r;
  }
}
export function motivoDaGravacao(t: string): string {
  if (/access is denied|permission denied|busy|PermissionError|Acesso negado/i.test(t)) return 'A porta está em uso ou sem permissão. Feche o monitor serial e outros programas que a usam.';
  if (/cannot find|no such file|could not open port|FileNotFoundError|can't open device/i.test(t)) return 'A porta não existe mais. Confira o cabo USB e atualize a lista de portas.';
  if (/not in sync|programmer is not responding|Failed to connect|No serial data received|Wrong boot mode/i.test(t)) return 'A placa não respondeu. Confira se a placa do projeto é a que está ligada. No ESP32, segure BOOT ao iniciar a gravação.';
  return 'A gravação falhou. Veja a saída completa para saber o motivo.';
}

export function criarFirmware(env: NodeJS.ProcessEnv, pasta: string): ArduinoCli | null {
  const exe = acharArduinoCli(env);
  if (!exe) return null;
  const teste = spawnSync(exe, ['version'], { windowsHide: true, timeout: 15_000 });
  if (teste.status !== 0) { console.warn(`arduino-cli em ${exe} não funcionou. A compilação fica desligada.`); return null; }
  return new ArduinoCli(exe, pasta);
}
