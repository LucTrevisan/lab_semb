import { z } from 'zod';
import type { Componente, PinoPlaca, Placa } from './catalogo.ts';
import { calcularRedes, type BaseCatalogo, type Rede } from './ligacoes.ts';
import { descreverRegra, problemaDaRegra, type Condicao } from './logica.ts';
import { ehTracao, paginaDeControle } from './pagina.ts';
import type { ConteudoProjeto, ItemProjeto } from './projeto.ts';
import { Tracado } from './tracado.ts';

export const ARQUIVO_PRINCIPAL = 'principal.ino';
export const Arquivo = z.strictObject({
  nome: z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,50}\.(ino|h|cpp)$/, 'use letras, números, _ ou -, com final .ino, .h ou .cpp'),
  texto: z.string().max(200_000),
});
export type Arquivo = z.infer<typeof Arquivo>;
const Arquivos = z.array(Arquivo).min(1).max(12).refine((a) => a.some((x) => x.nome === ARQUIVO_PRINCIPAL), `falta o arquivo ${ARQUIVO_PRINCIPAL}`)
  .refine((a) => new Set(a.map((x) => x.nome.toLowerCase())).size === a.length, 'há arquivos com o mesmo nome');

export const CodigoProjeto = z.strictObject({
  didatico: z.boolean(),
  /** Presente quando o usuário editou o código. A assinatura identifica o código gerado que serviu de base. */
  manual: z.strictObject({ arquivos: Arquivos, assinatura: z.string().max(40) }).nullable(),
  versoes: z.array(z.strictObject({
    id: z.string().min(1).max(64), nome: z.string().trim().min(1).max(120), criadaEm: z.string().max(40), arquivos: Arquivos,
  })),
});
export type CodigoProjeto = z.infer<typeof CodigoProjeto>;
export const CODIGO_PADRAO: CodigoProjeto = { didatico: true, manual: null, versoes: [] };

export type Arquitetura = 'esp32' | 'avr' | 'rp2040';
export const arquiteturaDe = (placa: Placa): Arquitetura => (placa.fqbn.startsWith('esp32:') ? 'esp32' : placa.fqbn.startsWith('rp2040:') ? 'rp2040' : 'avr');

export interface ProblemaCodigo {
  nivel: 'erro' | 'alerta'; texto: string;
  /** Problema que é do circuito, e não só do código: a verificação elétrica o reaproveita. */
  circuito?: { regra: 'pinos' | 'entradas-saidas' | 'interfaces' | 'conflitos' | 'motores'; itens: string[]; correcao: string };
}
export interface PinoUsado { constante: string; valor: string; ref: string; pino: string }
export interface CodigoGerado { arquivos: Arquivo[]; bibliotecas: string[]; problemas: ProblemaCodigo[]; pinos: PinoUsado[] }

type Codigo = NonNullable<Componente['codigo']>;
type PinoCodigo = Codigo['pinos'][number];
interface PinoLigado { def: PinoCodigo; gpio: PinoPlaca; invertido: boolean; fator: number; constante: string; repetido?: boolean }
interface Peca { item: ItemProjeto; comp: Componente; cod: Codigo; v: string; pinos: Map<string, PinoLigado>; leituras: Codigo['leituras'] }

const semAcento = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\x20-\x7e]/g, '');
const literal = (s: string) => `"${s.replace(/[\r\n]+/g, ' ').replace(/["\\]/g, '\\$&')}"`;
const comentario = (s: string) => s.replace(/[\r\n]+/g, ' ').replaceAll('*/', '* /').replace(/\\+$/, '');
/** Número escrito no código. No Arduino, os pinos analógicos usam o próprio rótulo. */
export const numeroPino = (p: PinoPlaca) => (/^A\d+$/.test(p.rotulo) ? p.rotulo : String(p.gpio));
const temFuncao = (p: PinoPlaca, tipo: string, nome?: RegExp) => p.funcoes.some((f) => f.tipo === tipo && (!nome || nome.test(f.nome)));

/** Função fixa exigida do pino em placas sem remapeamento. */
export function funcaoExigida(uso: PinoCodigo['uso'], arq: Arquitetura): { tipo: string; nome: RegExp } | null {
  if (arq === 'esp32') return null;
  const pico = arq === 'rp2040';
  switch (uso) {
    case 'sda': return { tipo: 'i2c', nome: pico ? /^I2C0 SDA$/ : /^SDA$/ };
    case 'scl': return { tipo: 'i2c', nome: pico ? /^I2C0 SCL$/ : /^SCL$/ };
    case 'sck': return { tipo: 'spi', nome: pico ? /^SPI0 SCK$/ : /^SCK$/ };
    case 'mosi': return { tipo: 'spi', nome: pico ? /^SPI0 TX$/ : /^MOSI$/ };
    case 'miso': return { tipo: 'spi', nome: pico ? /^SPI0 RX$/ : /^MISO$/ };
    case 'rx': return pico ? { tipo: 'uart', nome: /^UART0 RX$/ } : null;
    case 'tx': return pico ? { tipo: 'uart', nome: /^UART0 TX$/ } : null;
    default: return null;
  }
}

/** Por que o GPIO não serve para o uso pedido, ou null. */
export function incompatibilidade(p: PinoPlaca, uso: PinoCodigo['uso'], placa: Placa, wifi: boolean): ProblemaCodigo | null {
  const arq = arquiteturaDe(placa);
  const erro = (texto: string): ProblemaCodigo => ({ nivel: 'erro', texto });
  const saida = !['entrada', 'botao', 'analogico', 'miso', 'rx'].includes(uso);
  if (saida && p.direcao === 'entrada') return erro('é somente entrada e não pode acionar esse pino');
  if (uso === 'analogico') {
    if (!temFuncao(p, 'adc')) return erro('não tem conversor analógico (ADC)');
    if (arq === 'esp32' && temFuncao(p, 'adc', /^ADC2/) && (wifi || placa.id.startsWith('esp32-c3')))
      return erro(wifi ? 'usa o ADC2, que não funciona com o Wi-Fi ligado' : 'usa o ADC2, que não é confiável nesta placa');
  } else if (arq === 'avr' && !temFuncao(p, 'i2c') && /^A[67]$/.test(p.rotulo)) return erro('é somente analógico');
  if (uso === 'pwm' && !temFuncao(p, 'pwm') && !placa.remapeavel.includes('pwm')) return erro('não tem PWM');
  const exigida = funcaoExigida(uso, arq);
  if (exigida && !temFuncao(p, exigida.tipo, exigida.nome)) {
    const certos = placa.pinos.filter((x) => temFuncao(x, exigida.tipo, exigida.nome)).map((x) => x.rotulo);
    return erro(`não faz ${uso.toUpperCase()}. Use ${certos.join(' ou ')}`);
  }
  return null;
}

const BARRAMENTO = new Set(['sda', 'scl', 'sck', 'mosi', 'miso']);

export function gerarCodigo(c: ConteudoProjeto, cat: BaseCatalogo, redes: Rede[] = calcularRedes(c, cat)): CodigoGerado {
  const problemas: ProblemaCodigo[] = [];
  const alerta = (texto: string) => problemas.push({ nivel: 'alerta', texto });
  const erro = (texto: string, circuito?: ProblemaCodigo['circuito']) => problemas.push({ nivel: 'erro', texto, ...(circuito ? { circuito } : {}) });
  const placa = cat.placas.find((p) => p.id === c.placaId);
  if (!placa) {
    erro('Escolha a placa na etapa Componentes para gerar o código.');
    return { arquivos: [{ nome: ARQUIVO_PRINCIPAL, texto: '// Escolha a placa do projeto para gerar o código.\n\nvoid setup() {\n}\n\nvoid loop() {\n}\n' }], bibliotecas: [], problemas, pinos: [] };
  }
  const arq = arquiteturaDe(placa);
  const temWifi = placa.semFio.some((s) => s.startsWith('Wi-Fi')), mqtt = temWifi ? c.logica.mqtt : null, pagina = temWifi ? c.logica.pagina : null;
  if (c.logica.mqtt && !mqtt) erro(`${placa.nome} não tem Wi-Fi. O envio por MQTT ficou fora do código.`);
  if (c.logica.pagina && !pagina) erro(`${placa.nome} não tem Wi-Fi. A página de controle ficou fora do código.`);
  if (mqtt && !mqtt.servidor) alerta('Informe o endereço do servidor MQTT em Funcionamento.');

  const pecas = resolverPecas(c, cat, placa, !!(mqtt || pagina), redes, problemas);
  // A biblioteca Servo usa o temporizador que gera o PWM destes pinos no ATmega328P.
  if (arq === 'avr' && pecas.some((p) => p.comp.bibliotecas.includes('Servo')))
    for (const p of pecas) for (const x of p.pinos.values()) if (x.def.uso === 'pwm' && (x.gpio.gpio === 9 || x.gpio.gpio === 10)) erro(`${p.item.ref}: o servo desativa o PWM dos pinos 9 e 10. Ligue ${x.def.de[0]} a outro pino com PWM.`, { regra: 'interfaces', itens: [p.item.id], correcao: `Mude ${x.def.de[0]} para um pino com PWM que não seja 9 nem 10.` });
  const pinos = pecas.flatMap((p) => [...p.pinos.values()].filter((x) => !x.repetido).map((x): PinoUsado => ({ constante: x.constante, valor: numeroPino(x.gpio), ref: p.item.ref, pino: x.def.id })));
  const barramento = (uso: string) => {
    const usados = pecas.flatMap((p) => [...p.pinos.values()].filter((x) => x.def.uso === uso));
    if (new Set(usados.map((x) => x.gpio.id)).size > 1) erro(`As peças usam pinos ${uso.toUpperCase()} diferentes. Ligue todas ao mesmo pino.`, { regra: 'interfaces', itens: pecas.filter((p) => [...p.pinos.values()].some((x) => x.def.uso === uso)).map((p) => p.item.id), correcao: `Una todos os pinos ${uso.toUpperCase()} no mesmo pino da placa.` });
    return usados[0]?.constante;
  };

  // Monta cada trecho a partir dos modelos do catálogo.
  const variante = (p: Peca) => p.cod.variantes?.[arq];
  const expandir = (p: Peca, linhas: string[], extra: Record<string, string> = {}) => linhas.flatMap((bruta) => {
    const condicao = /^\{\?([a-z0-9-]+)=([^}]+)\}\s*/.exec(bruta);
    if (condicao && valorParametro(p, condicao[1]!) !== condicao[2]) return [];
    let falta = false;
    const linha = bruta.slice(condicao?.[0].length ?? 0).replace(/\[\[([^\]]+)\]\]/g, (_, chave: string) => {
      const valor = extra[chave] ?? substituir(p, chave, arq, placa);
      if (valor === null) falta = true;
      return valor ?? '';
    });
    if (falta || (!c.codigo.didatico && linha.trimStart().startsWith('//~'))) return [];
    return [linha.replace('//~', '//')];
  });
  const campo = (p: Peca, nome: 'inclui' | 'globais' | 'funcoes' | 'setup' | 'ler') => expandir(p, variante(p)?.[nome] ?? p.cod[nome]);
  const nota = (texto: string) => (c.codigo.didatico ? [`// ${texto}`] : []);
  const bloco = (linhas: string[], n = 2) => linhas.map((l) => (l ? ' '.repeat(n) + l : l));
  const secao = (titulo: string, linhas: string[]) => (linhas.length ? [`// ---------- ${titulo} ----------`, ...linhas, ''] : []);

  const comLeituras = pecas.filter((p) => p.leituras.length);
  const lentas = comLeituras.filter((p) => !p.cod.rapida), rapidas = comLeituras.filter((p) => p.cod.rapida);
  const telas = pecas.filter((p) => p.cod.tela);
  const atuadores = pecas.filter((p) => p.cod.comandos.length);
  const intervalo = Math.max(c.logica.intervaloMs, ...lentas.map((p) => p.cod.minimoMs));
  if (intervalo > c.logica.intervaloMs) alerta(`O intervalo foi ajustado para ${intervalo} ms, o mínimo exigido por ${lentas.filter((p) => p.cod.minimoMs === intervalo).map((p) => p.item.ref).join(', ')}.`);

  const regras = c.logica.regras.filter((r) => {
    const ref = (id: string) => c.itens.find((i) => i.id === id)?.ref ?? id;
    const problema = problemaDaRegra(c, cat.componentes, r);
    const fora = [...r.condicoes.map((k) => k.item), r.acao.item].find((id) => !pecas.some((p) => p.item.id === id));
    const semLeitura = r.condicoes.find((k) => !pecas.find((p) => p.item.id === k.item)?.leituras.some((l) => l.id === k.leitura));
    if (problema) alerta(`Regra ignorada: ${problema}`);
    else if (fora) alerta(`Regra ignorada: ${ref(fora)} não está ligado à placa (${descreverRegra(c, cat.componentes, r)}).`);
    else if (semLeitura) alerta(`Regra ignorada: o pino que fornece essa leitura de ${ref(semLeitura.item)} não está ligado (${descreverRegra(c, cat.componentes, r)}).`);
    return !problema && !fora && !semLeitura;
  });
  // Uma regra e a página não disputam a mesma peça: quem tem regra só obedece a ela.
  const daPagina = pagina ? atuadores.filter((p) => !regras.some((r) => r.acao.item === p.item.id)) : [];
  if (pagina && !daPagina.length && !comLeituras.length) alerta('A página de controle está vazia: ligue à placa um atuador ou um sensor.');
  if (!pagina) for (const p of atuadores) if (!regras.some((r) => r.acao.item === p.item.id)) alerta(`${p.item.ref} está ligado, mas nenhuma regra o aciona. Defina em Funcionamento.`);

  const sda = barramento('sda'), scl = barramento('scl'), sck = barramento('sck'), miso = barramento('miso'), mosi = barramento('mosi');
  const inclui = new Set([...(sda ? ['<Wire.h>'] : []), ...(sck ? ['<SPI.h>'] : []), ...(mqtt || pagina ? ['<WiFi.h>'] : []), ...(pagina ? ['<WebServer.h>'] : []), ...(mqtt ? ['<PubSubClient.h>'] : []), ...pecas.flatMap((p) => campo(p, 'inclui'))]);
  const bibliotecas = [...new Set([...pecas.flatMap((p) => variante(p)?.bibliotecas ?? p.comp.bibliotecas), ...(mqtt ? ['PubSubClient'] : [])])].sort();

  const variaveis = comLeituras.flatMap((p) => [
    ...p.leituras.map((l) => `${l.tipo === 'numero' ? 'float' : l.tipo === 'sim-nao' ? 'bool' : 'char'} ${p.v}_${l.id} = ${l.tipo === 'numero' ? '0' : l.tipo === 'sim-nao' ? 'false' : "'\\0'"};  // ${l.nome} de ${p.item.ref}${l.unidade ? ` (${l.unidade})` : ''}`),
    ...(p.cod.ok ? [`bool ${p.v}_ok = false;  // true quando a última leitura de ${p.item.ref} deu certo`] : []),
  ]);

  const lerPeca = (p: Peca) => [`// ${p.item.ref}: ${p.comp.nome}`, '{', ...bloco(campo(p, 'ler')), ...(p.cod.ok ? bloco([`${p.v}_ok = ${expandir(p, [p.cod.ok])[0]};`]) : []), '}'];
  const funcao = (nome: string, corpo: string[], notas: string[] = []) => [...notas.flatMap(nota), `void ${nome}() {`, ...bloco(corpo), '}', ''];

  const texto = (p: Peca, l: Codigo['leituras'][number]) => l.tipo === 'numero' ? `String(${p.v}_${l.id}, ${l.casas})` : l.tipo === 'sim-nao' ? `String(${p.v}_${l.id} ? "sim" : "nao")` : `String(${p.v}_${l.id})`;
  const enviarSerial = comLeituras.flatMap((p) => {
    const linhas = p.leituras.map((l) => `Serial.println(${literal(`${l.nome} (${p.item.ref}): `)} + ${texto(p, l)}${l.unidade ? ` + ${literal(` ${l.unidade}`)}` : ''});`);
    return p.cod.ok ? [`if (${p.v}_ok) {`, ...bloco(linhas), '} else {', `  Serial.println(${literal(`Falha na leitura de ${p.item.ref}`)});`, '}'] : linhas;
  });

  const paraTela = comLeituras.flatMap((p) => p.leituras.map((l) => ({ p, l })));
  const mostrar = telas.flatMap((t) => {
    const tela = t.cod.tela!;
    if (paraTela.length > tela.linhas) alerta(`${t.item.ref} mostra só ${tela.linhas} das ${paraTela.length} leituras.`);
    return [
      `// ${t.item.ref}`, ...expandir(t, tela.inicio),
      ...paraTela.slice(0, tela.linhas).flatMap(({ p, l }, i) => {
        const rotulo = semAcento(l.nome).slice(0, Math.max(4, tela.colunas - 9));
        const valor = `String(${literal(`${rotulo}: `)}) + ${texto(p, l)}${l.unidade ? ` + ${literal(` ${semAcento(l.unidade)}`)}` : ''}`;
        const completo = p.cod.ok ? `${p.v}_ok ? ${valor} : String(${literal(`${rotulo}: falha`)})` : valor;
        return expandir(t, tela.linha, { TEXTO: completo, LINHA: String(i) });
      }),
      ...(paraTela.length ? [] : expandir(t, tela.linha, { TEXTO: literal(semAcento(c.nome).slice(0, tela.colunas)), LINHA: '0' })),
      ...expandir(t, tela.fim),
    ];
  });

  const comandar = (p: Peca, comando: string, argumento: string) => {
    const cmd = p.cod.comandos.find((x) => x.id === comando)!;
    const arg = cmd.argumento?.tipo === 'opcao' ? cmd.argumento.opcoes[argumento] ?? '' : argumento;
    return expandir(p, cmd.codigo, { ARG: arg });
  };
  const comRegras = atuadores.filter((p) => regras.some((r) => r.acao.item === p.item.id));
  const funcoesAtuadores = comRegras.flatMap((p) => {
    const minhas = regras.filter((r) => r.acao.item === p.item.id);
    return [
      ...nota(`Decide o estado de ${p.item.ref}. Vale a primeira condição atendida; sem nenhuma, ele fica em repouso.`),
      `void atualizar${p.item.ref}() {`,
      '  int estado = 0;  // repouso',
      ...minhas.flatMap((r, i) => [`  ${i ? 'else ' : ''}if (${r.condicoes.map((k) => condicaoC(k, pecas)).join(' && ')}) estado = ${i + 1};  // ${comentario(descreverRegra(c, cat.componentes, r))}`]),
      ...bloco(nota('Só envia o comando quando o estado muda.')),
      `  if (estado == ${p.v}_estado) return;`,
      `  ${p.v}_estado = estado;`,
      ...minhas.flatMap((r, i) => [`  ${i ? '} else ' : ''}if (estado == ${i + 1}) {`, ...bloco(comandar(p, r.acao.comando, r.acao.argumento), 4)]),
      '  } else {', ...bloco(comandar(p, p.cod.repouso!.comando, p.cod.repouso!.argumento), 4), '  }', '}', '',
    ];
  });

  const topicos = comLeituras.flatMap((p) => {
    const linhas = p.leituras.map((l) => `mqtt.publish(${literal(`${mqtt?.topico}/${p.v}/${l.id}`)}, ${texto(p, l)}.c_str());`);
    return p.cod.ok ? [`if (${p.v}_ok) {`, ...bloco(linhas), '}'] : linhas;
  });

  // Página de controle: a tração para sozinha se o celular ficar em silêncio.
  const tracao = daPagina.filter((p) => ehTracao(p.cod.comandos));
  const aoReceber = daPagina.flatMap((p, i) => [`${i ? '} else ' : ''}if (peca == "${p.v}") {  // ${p.item.ref}`, ...p.cod.comandos.flatMap((k, j) => {
    const a = k.argumento, corpo = a?.tipo === 'numero' ? [`valor = constrain(valor, ${a.min}, ${a.max});`, ...expandir(p, k.codigo, { ARG: 'valor' })]
      : a ? Object.entries(a.opcoes).flatMap(([nome, arg], n) => [`${n ? '} else ' : ''}if (texto == ${literal(nome)}) {`, ...bloco(expandir(p, k.codigo, { ARG: arg }))]).concat('}') : expandir(p, k.codigo);
    return bloco([`${j ? '} else ' : ''}if (acao == "${k.id}") {`, ...bloco(corpo), ...(tracao.includes(p) ? [`  ${p.v}_andando = ${k.id !== 'parar'};`, '  ultimoComando = millis();'] : [])]);
  }), '  }']);
  const responderLeituras = comLeituras.flatMap((p) => p.leituras.map((l) => ({ p, l }))).map(({ p, l }, i) => {
    const valor = `${texto(p, l)}${l.unidade ? ` + ${literal(` ${l.unidade}`)}` : ''}`;
    return `resposta += String(${literal(`${i ? ',' : ''}${JSON.stringify(`${l.nome} (${p.item.ref})`)}:"`)}) + ${p.cod.ok ? `(${p.v}_ok ? ${valor} : String("falha"))` : valor} + ${literal('"')};`;
  });
  const funcoesPagina = !pagina ? [] : [
    ...funcao('abrirPagina', ['servidor.send(200, "text/html; charset=utf-8", PAGINA);'], ['Responde quando o celular abre o endereço da placa.']),
    ...(aoReceber.length ? funcao('receberComando', ['String peca = servidor.arg("peca");', 'String acao = servidor.arg("acao");', 'String texto = servidor.arg("valor");', 'int valor = texto.toInt();', ...aoReceber, '}', 'servidor.send(200, "text/plain", "ok");'], ['Executa o botão tocado no celular: /comando?peca=...&acao=...&valor=...']) : []),
    ...(responderLeituras.length ? funcao('enviarLeituras', ['String resposta = "{";', ...responderLeituras, 'resposta += "}";', 'servidor.send(200, "application/json; charset=utf-8", resposta);'], ['Devolve as leituras em JSON, para a página mostrar.']) : []),
    ...(tracao.length ? funcao('pararSemComando', tracao.flatMap((p) => [`if (${p.v}_andando && millis() - ultimoComando > 800) {`, ...bloco(comandar(p, 'parar', '')), `  ${p.v}_andando = false;`, '}']), ['Se o celular sair do alcance, os motores param em menos de 1 s.']) : []),
  ];

  const wire = !sda || !scl ? [] : arq === 'esp32' ? [`Wire.begin(${sda}, ${scl});`] : arq === 'rp2040' ? [`Wire.setSDA(${sda});`, `Wire.setSCL(${scl});`, 'Wire.begin();'] : ['Wire.begin();'];
  const spi = !sck || !miso || !mosi ? [] : arq === 'esp32' ? [`SPI.begin(${sck}, ${miso}, ${mosi});`] : arq === 'rp2040' ? [`SPI.setSCK(${sck});`, `SPI.setRX(${miso});`, `SPI.setTX(${mosi});`, 'SPI.begin();'] : ['SPI.begin();'];
  const temAnalogico = pecas.some((p) => [...p.pinos.values()].some((x) => x.def.uso === 'analogico'));

  const linhas = [
    '/*',
    `  ${comentario(c.nome)}`,
    ...(c.autor ? [`  Autor: ${comentario(c.autor)}`] : []),
    `  Placa: ${placa.nome}`,
    '',
    '  Gerado pelo Lab IoT a partir das ligações e das regras do projeto.',
    ...(bibliotecas.length ? [`  Bibliotecas: ${bibliotecas.join(', ')}`] : []),
    '*/',
    '',
    ...[...inclui].map((i) => `#include ${i}`),
    ...(mqtt || pagina ? ['#include "segredos.h"'] : []), ...(pagina ? ['#include "pagina.h"'] : []),
    ...(inclui.size ? [''] : []),
    ...secao('Pinos', pecas.flatMap((p) => [...p.pinos.values()].filter((x) => !x.repetido).map((x) => `const int ${x.constante} = ${numeroPino(x.gpio)};  // ${p.item.ref}, pino ${nomeReal(p, x)}`))),
    ...secao('Configurações', [
      ...nota('Tempo entre as leituras, em milissegundos.'), `const unsigned long INTERVALO_MS = ${intervalo};`,
      ...(mqtt ? [`const char* MQTT_SERVIDOR = ${literal(mqtt.servidor)};`, `const int MQTT_PORTA = ${mqtt.porta};`] : []),
      ...(pagina ? [`const char* REDE_DA_PLACA = ${literal(pagina.rede)};`] : []),
    ]),
    ...secao('Módulos', [...pecas.flatMap((p) => campo(p, 'globais')), ...(mqtt ? ['WiFiClient rede;', 'PubSubClient mqtt(rede);', 'unsigned long ultimaTentativa = 0;'] : []), ...(pagina ? ['WebServer servidor(80);'] : [])]),
    ...secao('Leituras e estados', [...variaveis, 'unsigned long ultimaLeitura = 0;', ...comRegras.map((p) => `int ${p.v}_estado = -1;  // última regra aplicada a ${p.item.ref}`), ...tracao.map((p) => `bool ${p.v}_andando = false;`), ...(tracao.length ? ['unsigned long ultimoComando = 0;'] : [])]),
    ...pecas.flatMap((p) => { const f = campo(p, 'funcoes'); return f.length ? [...f, ''] : []; }),
    ...(rapidas.length ? funcao('lerEntradas', rapidas.flatMap(lerPeca), ['Entradas lidas a cada volta do loop, para responder na hora.']) : []),
    ...(lentas.length ? funcao('lerSensores', lentas.flatMap(lerPeca), ['Sensores lidos a cada INTERVALO_MS.']) : []),
    ...(enviarSerial.length ? funcao('enviarSerial', enviarSerial, ['Mostra as leituras no monitor serial (115200 baud).']) : []),
    ...(telas.length ? funcao('mostrarNaTela', mostrar) : []),
    ...funcoesAtuadores,
    ...(mqtt ? [...funcao('manterConexao', [
      'if (WiFi.status() != WL_CONNECTED) return;', 'if (mqtt.connected()) {', '  mqtt.loop();', '  return;', '}',
      ...nota('Tenta de novo a cada 5 s, sem parar o restante do programa.'),
      'if (ultimaTentativa != 0 && millis() - ultimaTentativa < 5000) return;', 'ultimaTentativa = millis();',
      `String cliente = String(${literal(`openlab-`)}) + String(random(0xffff), HEX);`,
      'if (mqtt.connect(cliente.c_str())) Serial.println("MQTT conectado");',
    ], ['Mantém a ligação com o servidor MQTT.']), ...funcao('publicarLeituras', ['if (!mqtt.connected()) return;', ...topicos])] : []),
    ...funcoesPagina,
    'void setup() {',
    ...bloco([
      'Serial.begin(115200);',
      ...(temAnalogico && arq !== 'avr' ? ['analogReadResolution(12);'] : []), ...wire, ...spi,
      ...pecas.flatMap((p) => { const s = campo(p, 'setup'); return s.length ? [`// ${p.item.ref}`, ...s] : []; }),
      ...(mqtt ? ['WiFi.begin(WIFI_REDE, WIFI_SENHA);', 'mqtt.setServer(MQTT_SERVIDOR, MQTT_PORTA);'] : []),
      ...(pagina ? [...(mqtt ? ['WiFi.mode(WIFI_AP_STA);'] : []), 'WiFi.softAP(REDE_DA_PLACA, SENHA_DA_PLACA);', 'servidor.on("/", abrirPagina);', ...(aoReceber.length ? ['servidor.on("/comando", receberComando);'] : []), ...(responderLeituras.length ? ['servidor.on("/leituras", enviarLeituras);'] : []), 'servidor.begin();', 'Serial.print("Conecte o celular e abra http://");', 'Serial.println(WiFi.softAPIP());'] : []),
    ]),
    '}', '',
    'void loop() {',
    ...bloco([
      ...(mqtt ? ['manterConexao();'] : []), ...(pagina ? ['servidor.handleClient();'] : []), ...(tracao.length ? ['pararSemComando();'] : []),
      ...(rapidas.length ? ['lerEntradas();'] : []),
      ...nota('millis() permite esperar sem travar o programa, ao contrário de delay().'),
      'if (ultimaLeitura == 0 || millis() - ultimaLeitura >= INTERVALO_MS) {',
      '  ultimaLeitura = millis();',
      ...bloco([...(lentas.length ? ['lerSensores();'] : []), ...(enviarSerial.length ? ['enviarSerial();'] : []), ...(telas.length ? ['mostrarNaTela();'] : []), ...(mqtt ? ['publicarLeituras();'] : [])]),
      '}',
      ...comRegras.map((p) => `atualizar${p.item.ref}();`),
    ]),
    '}', '',
  ];
  const arquivos: Arquivo[] = [{ nome: ARQUIVO_PRINCIPAL, texto: linhas.join('\n') }];
  if (mqtt || pagina) arquivos.push({ nome: 'segredos.h', texto: ['// Dados da rede Wi-Fi. Preencha no computador que vai gravar a placa.', '// Não preencha dentro do Lab IoT: o projeto pode ser visto por outras pessoas.', '#pragma once', '', ...(mqtt ? ['const char* WIFI_REDE = "NOME_DA_REDE";', 'const char* WIFI_SENHA = "SENHA_DA_REDE";'] : []), ...(pagina ? ['// Senha da rede que a placa cria, com 8 caracteres ou mais.', 'const char* SENHA_DA_PLACA = "troque-esta-senha";'] : []), ''].join('\n') });
  if (pagina) arquivos.push({ nome: 'pagina.h', texto: ['// Página que a placa envia ao celular.', '#pragma once', '', `const char PAGINA[] = R"HTML(${paginaDeControle(c.nome, daPagina.map((p) => ({ v: p.v, ref: p.item.ref, nome: p.comp.nome, comandos: p.cod.comandos })), comLeituras.length > 0)})HTML";`, ''].join('\n') });
  return { arquivos, bibliotecas, problemas, pinos };
}

function resolverPecas(c: ConteudoProjeto, cat: BaseCatalogo, placa: Placa, wifi: boolean, redes: Rede[], problemas: ProblemaCodigo[]): Peca[] {
  const tracado = new Tracado(c, cat, redes);
  const pecas: Peca[] = [];
  const usados = new Map<string, string>();
  for (const item of c.itens) {
    const comp = cat.componentes.find((x) => x.id === item.componenteId);
    const cod = comp?.codigo;
    if (!comp || !cod) {
      if (comp && !['passivo', 'semicondutor', 'prototipagem', 'alimentacao'].includes(comp.categoria))
        problemas.push({ nivel: 'alerta', texto: `${item.ref} (${comp.nome}) não tem código automático. Edite o código para usá-lo.` });
      continue;
    }
    const pinos = new Map<string, PinoLigado>();
    const faltando: string[] = [];
    let recusada = false;
    for (const def of cod.pinos) {
      const [i, caminho] = def.de.map((pino, n) => [n, tracado.ateGpio({ item: item.id, pino })] as const).find(([, x]) => x) ?? [0, null];
      if (!caminho) { if (!def.opcional) faltando.push(def.de.join(' ou ')); continue; }
      const { gpio } = caminho;
      if (cod.indireto && !caminho.porTransistor) {
        problemas.push({ nivel: 'erro', texto: `${item.ref} está ligado direto ao pino ${gpio.rotulo}. Um GPIO não fornece corrente para ${comp.nome}: use transistor, relé ou ponte H.`, circuito: { regra: 'motores', itens: [item.id], correcao: 'Acione por MOSFET com diodo, relé ou ponte H, com a carga em uma fonte própria.' } });
        recusada = true; continue;
      }
      const incompativel = incompatibilidade(gpio, def.uso, placa, wifi);
      if (incompativel) { problemas.push({ ...incompativel, texto: `${item.ref}, ${def.de[i]}: o pino ${gpio.rotulo} da placa ${incompativel.texto}.`, circuito: { regra: gpio.direcao === 'entrada' && /somente entrada/.test(incompativel.texto) ? 'entradas-saidas' : 'pinos', itens: [item.id], correcao: `Ligue ${def.de[i]} a outro pino da placa. A pinagem mostra as funções de cada um.` } }); recusada = true; continue; }
      const dono = usados.get(gpio.id);
      if (dono && dono !== `*${def.uso}`) { problemas.push({ nivel: 'erro', texto: `O pino ${gpio.rotulo} da placa está em uso por ${dono.replace(/^\*/, 'barramento ')} e por ${item.ref}.`, circuito: { regra: 'conflitos', itens: [item.id], correcao: `Ligue ${item.ref} a um pino livre.` } }); recusada = true; continue; }
      usados.set(gpio.id, BARRAMENTO.has(def.uso) ? `*${def.uso}` : item.ref);
      let invertido = i === 1 && !caminho.porTransistor;
      if (def.uso === 'botao') {
        const outro = tracado.rede({ item: item.id, pino: def.de[1 - i]! })?.sinal;
        if (outro !== 'gnd' && outro !== 'alimentacao') { faltando.push(`${def.de[1 - i]} (ao GND)`); continue; }
        invertido = outro === 'gnd';
        if (invertido && gpio.direcao === 'entrada') problemas.push({ nivel: 'alerta', texto: `${item.ref}: o pino ${gpio.rotulo} não tem pull-up interno. Use um resistor de 10 kΩ entre ele e 3,3 V.`, circuito: { regra: 'entradas-saidas', itens: [item.id], correcao: 'Acrescente um resistor de 10 kΩ entre o pino e 3,3 V ou use um pino com pull-up interno.' } });
      } else if (def.uso === 'analogico' && def.de.length === 2) invertido = tracado.rede({ item: item.id, pino: def.de[1 - i]! })?.sinal === 'gnd';
      const constante = BARRAMENTO.has(def.uso) ? `PINO_${def.uso.toUpperCase()}` : `PINO_${item.ref}${cod.pinos.length > 1 ? `_${def.id}` : ''}`;
      pinos.set(def.id, { def, gpio, invertido, fator: caminho.fator, constante });
    }
    if (recusada) continue;
    if (faltando.length || (cod.pinos.length && !pinos.size)) {
      if (!cod.indireto) problemas.push({ nivel: 'alerta', texto: `${item.ref} ficou fora do código: falta ligar ${faltando.length > 1 ? 'os pinos' : 'o pino'} ${faltando.join(', ') || cod.pinos.map((p) => p.de[0]).join(' ou ')}.`, circuito: { regra: 'entradas-saidas', itens: [item.id], correcao: 'Complete as ligações ou retire a peça do projeto.' } });
      continue;
    }
    pecas.push({ item, comp, cod, v: item.ref.toLowerCase(), pinos, leituras: cod.leituras.filter((l) => !l.requer || pinos.has(l.requer)) });
  }
  // Constantes de barramento aparecem uma vez só.
  const vistas = new Set<string>();
  for (const p of pecas) for (const [id, x] of p.pinos) if (BARRAMENTO.has(x.def.uso)) { if (vistas.has(x.constante + x.gpio.id)) p.pinos.set(id, { ...x, repetido: true }); vistas.add(x.constante + x.gpio.id); }
  return pecas;
}

const nomeReal = (p: Peca, x: PinoLigado) => (x.def.de.length > 1 ? x.def.de.join('/') : x.def.de[0] ?? p.item.ref);
const valorParametro = (p: Peca, id: string) => p.item.parametros[id] ?? p.comp.parametros.find((x) => x.id === id)?.padrao ?? '';

function substituir(p: Peca, chave: string, arq: Arquitetura, placa: Placa): string | null {
  const [tipo, id = ''] = chave.split('.') as [string, string?];
  const pino = p.pinos.get(id);
  switch (tipo) {
    case 'v': return p.v;
    case 'ref': return p.item.ref;
    case 'PINO': return pino?.constante ?? null;
    case 'LIGADO': return pino ? (pino.invertido ? 'LOW' : 'HIGH') : null;
    case 'DESLIGADO': return pino ? (pino.invertido ? 'HIGH' : 'LOW') : null;
    case 'SENTIDO': return pino ? (pino.invertido ? '100 - ' : '') : null;
    case 'MODO': return pino ? (pino.invertido ? 'INPUT_PULLUP' : 'INPUT') : null;
    case 'FATOR': return pino ? String(Math.round(pino.fator * 1000) / 1000) : null;
    case 'param': return valorParametro(p, id);
    case 'mapa': { const m = p.cod.mapas[id]; return m?.valores[valorParametro(p, m.parametro)] ?? null; }
    case 'ADC_MAX': return arq === 'avr' ? '1023' : '4095';
    case 'VREF': return placa.tensaoLogica.toFixed(1);
    default: throw new Error(`Marcador desconhecido no catálogo: ${chave} (${p.comp.id})`);
  }
}

function condicaoC(k: Condicao, pecas: Peca[]): string {
  const p = pecas.find((x) => x.item.id === k.item)!;
  const v = `${p.v}_${k.leitura}`, ok = p.cod.ok ? `${p.v}_ok && ` : '';
  switch (k.op) {
    case 'maior': return `${ok}${v} > ${k.valor}`;
    case 'menor': return `${ok}${v} < ${k.valor}`;
    case 'igual': return `${ok}${v} == ${/[A-Za-z0-9]/.test(String.fromCharCode(k.valor)) ? `'${String.fromCharCode(k.valor)}'` : k.valor}`;
    case 'sim': return `${ok}${v}`;
    case 'nao': return `${ok}!${v}`;
    case 'falha': return `!${p.v}_ok`;
  }
}

/** Identifica um conteúdo, como os arquivos do código ou o circuito. Não é criptográfica. */
/** O programa cita a plataforma pelo nome. Com o nome antigo, edições feitas antes da troca de marca continuam em dia. */
export const assinarCodigo = (arquivos: Arquivo[]): string => assinar(arquivos.map((a) => ({ ...a, texto: a.texto.replaceAll(/Lab IoT|lab_IoT/g, 'Open Lab') })));

export function assinar(conteudo: unknown): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (const ch of JSON.stringify(conteudo)) {
    const n = ch.codePointAt(0)!;
    a = Math.imul(a ^ n, 2654435761); b = Math.imul(b ^ n, 1597334677);
  }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}

export interface CodigoAtual { arquivos: Arquivo[]; origem: 'gerado' | 'manual'; desatualizado: boolean; gerado: CodigoGerado }

/** Código que vale para o projeto. Todos os módulos (simulação, gravação, documentos) devem ler daqui. */
export function codigoAtual(c: ConteudoProjeto, cat: BaseCatalogo): CodigoAtual {
  const gerado = gerarCodigo(c, cat);
  const m = c.codigo.manual;
  return m ? { arquivos: m.arquivos, origem: 'manual', desatualizado: m.assinatura !== assinarCodigo(gerado.arquivos), gerado }
    : { arquivos: gerado.arquivos, origem: 'gerado', desatualizado: false, gerado };
}

export function editarArquivos(c: ConteudoProjeto, cat: BaseCatalogo, mudar: (a: Arquivo[]) => Arquivo[]): ConteudoProjeto {
  const atual = c.codigo.manual ?? (() => { const { arquivos } = gerarCodigo(c, cat); return { arquivos, assinatura: assinarCodigo(arquivos) }; })();
  return { ...c, codigo: { ...c.codigo, manual: { ...atual, arquivos: mudar(atual.arquivos) } } };
}
