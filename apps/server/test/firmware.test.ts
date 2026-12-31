import { join, resolve } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { criarApp } from '../src/app.ts';
import { carregarCatalogo } from '../src/catalogo.ts';
import { acharArduinoCli, ErroFirmware, lerErros, lerFlashArgs, lerTamanho, motivoDaGravacao, recusaDosArquivos, type AdaptadorFirmware, type ResultadoCompilacao } from '../src/firmware.ts';
import { RepositorioProjetos } from '../src/repositorio.ts';

const recusa = (texto: string, nome = 'principal.ino') => recusaDosArquivos([{ nome, texto }]);

describe('arquivos enviados ao compilador', () => {
  it('aceita programas comuns', () => {
    for (const t of ['#include <Wire.h>\n#include "funcoes.h"\nvoid setup(){}', 'const char p[] = R"html(<a href="../x">/* oi */ asm</a>)html";', 'asm volatile("nop");', 'asm("sei" : : );', '// asm(".incbin")\n/* #include "../x" */', 'const char* s = "a##b asm";', 'int section = 2;'])
      expect(recusa(t), t).toBeNull();
  });
  it('recusa o que leria arquivos do servidor', () => {
    for (const t of [
      '#include "../../.env"', '#include </etc/passwd>', '#include "C:/x"', '#include ARQUIVO', '#embed "x"', '#inc\\\nlude "../x"', '%:include "../x"',
      'const char* a = "/*";\n#include "../x"\nconst char* b = "*/";', "char c = '\"';\n#include \"../x\"\nchar d = '\"';",
      'asm(".incbin \\"x\\"");', 'asm(".inc" "bin \\"x\\"");', 'asm("\\x2eincbin");', 'asm(X);', '#define A asm\nA(".include");', '#define J(a,b) a##b\nJ(a,sm)(".incbin");',
      '__attribute__((section(".a\\n.incbin \\"x\\""))) int i;', '#define S section\n__attribute__((S("x"))) int i;',
    ]) expect(recusa(t), t).not.toBeNull();
    expect(recusa('-include x', 'build_opt.h')).not.toBeNull();
  });
});

describe('saída do arduino-cli', () => {
  it('liga os erros às linhas do projeto, sem repetição', () => {
    const t = 'C:\\x\\sketch\\projeto.ino:4:3: error: \'x\' was not declared in this scope\nC:\\x\\sketch\\projeto.ino:4:3: error: \'x\' was not declared in this scope\n/a/funcoes.h:2:1: warning: unused\n/a/projeto.ino:1:10: fatal error: DHT.h: No such file or directory\n';
    const r = lerErros(t);
    expect(r.erros).toMatchObject([{ nivel: 'erro', linha: 4, coluna: 3 }, { nivel: 'alerta', arquivo: 'funcoes.h', linha: 2 }, { nivel: 'erro', linha: 1 }]);
    expect(r.erros[0]!.arquivo).toBe(r.erros[2]!.arquivo);
    expect(r.faltando).toEqual(['DHT.h']);
  });
  it('lê o tamanho e as partes do ESP32', () => {
    expect(lerTamanho('Sketch uses 3692 bytes (12%) of program storage space. Maximum is 30720 bytes.\nGlobal variables use 230 bytes (11%) of dynamic memory, leaving 1818 bytes for local variables. Maximum is 2048 bytes.')).toEqual({ programa: 3692, programaMax: 30720, memoria: 230, memoriaMax: 2048 });
    const b = lerFlashArgs('--flash-mode dio --flash-freq 80m --flash-size 4MB \n0x0 projeto.ino.bootloader.bin \n0x10000 projeto.ino.bin ', (n) => Buffer.from(n));
    expect(b).toMatchObject({ modoFlash: 'dio', frequencia: '80m', tamanho: '4MB' });
    expect(b.partes.map((p) => p.endereco)).toEqual([0, 0x10000]);
  });
  it('explica as falhas de gravação e acha o programa', () => {
    expect(motivoDaGravacao('avrdude: stk500_getsync(): not in sync: resp=0x00')).toMatch('não respondeu');
    expect(motivoDaGravacao('Access is denied')).toMatch('em uso');
    expect(acharArduinoCli({ OPENLAB_ARDUINO_CLI: 'desligado', PATH: 'x' }, () => true)).toBeNull();
    expect(acharArduinoCli({ PATH: 'pasta' }, (p) => p.startsWith('pasta'))).toMatch(join('pasta', 'arduino-cli'));
    expect(acharArduinoCli({ PATH: 'pasta' }, () => false)).toBeNull();
  });
});

describe('rotas do compilador', () => {
  const catalogo = carregarCatalogo(resolve(import.meta.dirname, '../../../catalogo')), repositorio = new RepositorioProjetos(':memory:');
  const pronto: ResultadoCompilacao = { ok: true, erros: [], faltando: [], tamanho: null, binario: { formato: 'hex', dados: ':00000001FF' } };
  let app: FastifyInstance, chamadas: string[] = [], juntas = 0, maisJuntas = 0;
  const falso: AdaptadorFirmware = {
    estado: async () => ({ versao: '1', nucleos: [{ id: 'arduino:avr', versao: '1' }], bibliotecas: ['OneWire'] }),
    compilar: async (fqbn, a, _s, aoSair) => { maisJuntas = Math.max(maisJuntas, ++juntas); aoSair('trabalhando\n'); await new Promise((r) => { setTimeout(r, 10); }); juntas--; chamadas.push(fqbn); if (a[0]!.texto === 'falha') throw new ErroFirmware('motivo'); return pronto; },
    instalarBibliotecas: async (n) => { chamadas.push(...n); }, portas: async () => [{ porta: 'COM3', nome: 'USB', placa: 'Arduino Uno' }],
    gravar: async (_f, _a, porta) => { chamadas.push(porta); return pronto; },
  };
  const iniciar = (f: AdaptadorFirmware | null) => { chamadas = []; maisJuntas = 0; app = criarApp({ repositorio, catalogo, firmware: f }); };
  afterEach(() => app.close());
  const corpo = (texto = 'void setup(){}') => ({ placaId: 'arduino-uno', arquivos: [{ nome: 'principal.ino', texto }] });
  const pedir = (url: string, payload: object, remoteAddress = '127.0.0.1') => app.inject({ method: 'POST', url: `/api/firmware/${url}`, payload, remoteAddress });
  const linhas = (t: string) => t.trim().split('\n').map((l) => JSON.parse(l) as { tipo: string; mensagem?: string });

  it('funciona sem compilador e diz que ele falta', async () => {
    iniciar(null);
    expect((await app.inject('/api/firmware')).json()).toMatchObject({ ativo: false });
    expect((await pedir('compilar', corpo())).statusCode).toBe(503);
  });
  it('compila um pedido por vez e envia a saída', async () => {
    iniciar(falso);
    expect((await app.inject('/api/firmware')).json()).toMatchObject({ ativo: true, local: true, placas: ['arduino-nano', 'arduino-uno'] });
    const r = await Promise.all([pedir('compilar', corpo()), pedir('compilar', corpo('falha')), pedir('compilar', corpo())]);
    expect(maisJuntas).toBe(1);
    expect(linhas(r[0].body).map((l) => l.tipo)).toEqual(['saida', 'fim']);
    expect(linhas(r[1].body).at(-1)).toEqual({ tipo: 'erro', mensagem: 'motivo' });
    expect(linhas(r[2].body).map((l) => l.tipo)).toEqual(['fila', 'saida', 'fim']);
  });
  it('só usa as portas USB a pedido do próprio computador', async () => {
    iniciar(falso);
    const gravar = { ...corpo(), porta: 'COM3' };
    expect((await pedir('gravar', gravar, '192.168.0.9')).statusCode).toBe(403);
    expect((await app.inject({ url: '/api/firmware/portas', remoteAddress: '192.168.0.9' })).statusCode).toBe(403);
    expect((await app.inject({ url: '/api/firmware/portas', headers: { 'x-forwarded-for': '192.168.0.9' } })).statusCode).toBe(403);
    expect((await app.inject('/api/firmware/portas')).json()).toHaveLength(1);
    expect((await pedir('gravar', { ...gravar, porta: 'COM3 --x' })).statusCode).toBe(400);
    expect(linhas((await pedir('gravar', gravar)).body).at(-1)!.tipo).toBe('fim');
    expect(chamadas).toEqual(['COM3']);
  });
  it('instala só bibliotecas do catálogo', async () => {
    iniciar(falso);
    expect((await pedir('bibliotecas', { nomes: ['Coisa'] })).statusCode).toBe(400);
    expect((await pedir('bibliotecas', { nomes: ['--git-url'] })).statusCode).toBe(400);
    await pedir('bibliotecas', { nomes: ['PubSubClient'] });
    expect(chamadas).toEqual(['PubSubClient']);
  });
});
