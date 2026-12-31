import { z } from 'zod';

const Id = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'use letras minúsculas, números e hífens');
const Link = z.strictObject({ titulo: z.string().min(1), url: z.url({ protocol: /^https?$/ }) });

export const TIPOS_FUNCAO = ['adc', 'dac', 'pwm', 'i2c', 'spi', 'uart', 'touch', 'usb', 'jtag'] as const;
export type TipoFuncao = (typeof TIPOS_FUNCAO)[number];

export const NOMES_FUNCAO: Record<TipoFuncao, string> = {
  adc: 'ADC', dac: 'DAC', pwm: 'PWM', i2c: 'I2C', spi: 'SPI', uart: 'UART', touch: 'Toque', usb: 'USB', jtag: 'JTAG',
};

export const PinoPlaca = z.strictObject({
  id: z.string().min(1),
  rotulo: z.string().min(1),
  lado: z.enum(['esq', 'dir']),
  tipo: z.enum(['gpio', 'alimentacao', 'gnd', 'controle', 'nc']),
  gpio: z.number().int().optional(),
  /** Em pinos digitais, "entrada" significa que o pino não pode acionar cargas. */
  direcao: z.enum(['es', 'entrada']).optional(),
  tensao: z.string().optional(),
  /** Corrente que os circuitos ligados a este pino de alimentação podem consumir, com folga para a própria placa. */
  limiteMa: z.number().positive().optional(),
  /** Id de outro pino com a mesma trilha, como SDA e A4 no Uno. */
  equivale: z.string().optional(),
  funcoes: z.array(z.strictObject({ tipo: z.enum(TIPOS_FUNCAO), nome: z.string().min(1) })).default([]),
  avisos: z.array(z.strictObject({ nivel: z.enum(['alerta', 'info']), texto: z.string().min(1) })).default([]),
});
export type PinoPlaca = z.infer<typeof PinoPlaca>;

export const Placa = z.strictObject({
  id: Id,
  nome: z.string().min(1),
  resumo: z.string().min(1),
  mcu: z.strictObject({
    modelo: z.string(), nucleo: z.string(), clockMHz: z.number().positive(), flash: z.string(), ram: z.string(),
  }),
  semFio: z.array(z.string()),
  usb: z.string(),
  dimensoesMm: z.strictObject({ largura: z.number().positive(), comprimento: z.number().positive() }),
  tensaoLogica: z.number().positive(),
  toleraEntrada5V: z.boolean(),
  /** Como o número do pino é escrito no ambiente da placa: GPIO8, GP8 ou D8. */
  prefixoGpio: z.enum(['GPIO', 'GP', 'D']),
  correnteGpio: z.strictObject({
    maximaMa: z.number().positive(), recomendadaMa: z.number().positive(),
    /** Soma de todos os GPIOs. null: o fabricante não resume em um só número. */
    totalMa: z.number().positive().nullable(), nota: z.string(),
  }),
  /** Distância entre as duas fileiras de pinos, em passos de 2,54 mm. null: não encaixa em uma protoboard com furos livres dos dois lados. */
  entreFileiras: z.number().int().min(3).max(9).nullable(),
  /** Distância entre as fileiras em milímetros, quando a placa não encaixa na protoboard. */
  fileirasMm: z.number().positive().optional(),
  alimentacao: z.array(z.strictObject({ pino: z.string(), faixa: z.string(), nota: z.string() })),
  /** Funções que podem ser atribuídas por software a praticamente qualquer GPIO. */
  remapeavel: z.array(z.enum(TIPOS_FUNCAO)),
  ladoUsb: z.enum(['topo', 'base']),
  cor: z.string().regex(/^#[0-9a-f]{6}$/i),
  fqbn: z.string(),
  termos: z.array(z.string()).default([]),
  limitacoes: z.array(z.string()),
  datasheet: Link,
  documentacao: Link,
  pinos: z.array(PinoPlaca).min(1),
}).superRefine((placa, ctx) => {
  repetidos(placa.pinos.map((p) => p.id)).forEach((id) =>
    ctx.addIssue({ code: 'custom', path: ['pinos'], message: `pino repetido: ${id}` }));
  placa.pinos.forEach((p, i) => {
    if (p.equivale && !placa.pinos.some((x) => x.id === p.equivale))
      ctx.addIssue({ code: 'custom', path: ['pinos', i], message: `${p.id}: o pino equivalente "${p.equivale}" não existe` });
    if ((p.tipo === 'gpio') !== (p.direcao !== undefined))
      ctx.addIssue({ code: 'custom', path: ['pinos', i], message: `${p.id}: somente pinos gpio informam direção` });
    if (p.tipo === 'alimentacao' && !p.tensao)
      ctx.addIssue({ code: 'custom', path: ['pinos', i], message: `${p.id}: informe a tensão` });
  });
});
export type Placa = z.infer<typeof Placa>;

export const CATEGORIAS = {
  sensor: 'Sensores',
  atuador: 'Atuadores e sinalização',
  display: 'Displays',
  entrada: 'Entradas manuais',
  comunicacao: 'Comunicação',
  passivo: 'Passivos',
  semicondutor: 'Semicondutores',
  alimentacao: 'Alimentação',
  prototipagem: 'Prototipagem',
} as const;
export type Categoria = keyof typeof CATEGORIAS;

export const FORMAS = [
  'modulo', 'dht', 'ultrassom', 'pir', 'ldr', 'to92', 'to220', 'led', 'led-rgb', 'buzzer', 'servo', 'motor', 'rele',
  'oled', 'lcd', 'botao', 'potenciometro', 'resistor', 'capacitor-eletrolitico', 'capacitor-ceramico', 'diodo',
  'bateria', 'fonte', 'protoboard', 'jumper', 'sonda', 'fita-led',
] as const;
export type Forma = (typeof FORMAS)[number];

/** Valor fixo ou conforme uma opção da peça. */
const PorOpcao = z.union([z.number(), z.strictObject({ parametro: z.string(), valores: z.record(z.string(), z.number()) })]);

export const PinoComponente = z.strictObject({
  id: z.string().min(1),
  /** Tensão que o módulo coloca neste pino em nível alto. "vcc": a da própria alimentação. */
  nivel: z.union([z.number().positive(), z.literal('vcc')]).optional(),
  /** Só puxa para o GND; o nível alto vem de um pull-up. Várias saídas assim podem dividir o mesmo fio. */
  aberta: z.boolean().optional(),
  /** Maior tensão aceita na entrada. */
  maximoV: z.number().positive().optional(),
  /** Fração da alimentação a partir da qual a entrada reconhece nível alto. */
  altoMinimo: z.number().min(0).max(1).optional(),
  /** O pino é uma fonte: tensão máxima que fornece. */
  fornece: PorOpcao.optional(),
  nome: z.string().min(1),
  tipo: z.enum(['alimentacao', 'gnd', 'digital', 'analogico', 'i2c', 'spi', 'uart', 'potencia', 'passivo', 'nc']),
  descricao: z.string().min(1),
});
export type PinoComponente = z.infer<typeof PinoComponente>;

const Linhas = z.array(z.string()).default([]);
const PinoCodigo = z.strictObject({
  id: z.string().regex(/^[A-Z0-9]+$/),
  /** Pinos do componente que podem levar ao GPIO. Se o segundo for o usado, a lógica é invertida. */
  de: z.array(z.string()).min(1).max(2),
  /** Do ponto de vista da placa: "rx" recebe dados do módulo. */
  uso: z.enum(['entrada', 'saida', 'pwm', 'analogico', 'botao', 'sda', 'scl', 'sck', 'mosi', 'miso', 'rx', 'tx']),
  opcional: z.boolean().default(false),
  /** false: a ligação automática deixa este pino livre. */
  automatico: z.boolean().default(true),
  serie: z.string().optional(),
  pullup: z.string().optional(),
});
const Variante = z.strictObject({
  inclui: z.array(z.string()).optional(), globais: z.array(z.string()).optional(), funcoes: z.array(z.string()).optional(),
  setup: z.array(z.string()).optional(), ler: z.array(z.string()).optional(), bibliotecas: z.array(z.string()).optional(),
});

/** Modelo de código e de ligação do componente. Os marcadores [[...]] estão descritos em docs/CATALOGO.md. */
export const CodigoComponente = z.strictObject({
  pinos: z.array(PinoCodigo).default([]),
  inclui: Linhas, globais: Linhas, funcoes: Linhas, setup: Linhas, ler: Linhas,
  /** Lida a cada volta do loop, e não a cada intervalo. */
  rapida: z.boolean().default(false),
  minimoMs: z.number().int().min(0).default(0),
  leituras: z.array(z.strictObject({
    id: z.string().regex(/^[a-z]+$/), nome: z.string().min(1), tipo: z.enum(['numero', 'sim-nao', 'caractere']),
    unidade: z.string().default(''), casas: z.number().int().min(0).max(4).default(1), requer: z.string().optional(),
  })).default([]),
  /** Expressão que indica leitura válida. */
  ok: z.string().optional(),
  comandos: z.array(z.strictObject({
    id: z.string().regex(/^[a-z]+$/), nome: z.string().min(1), codigo: z.array(z.string()).min(1),
    argumento: z.discriminatedUnion('tipo', [
      z.strictObject({ tipo: z.literal('numero'), nome: z.string(), min: z.number(), max: z.number(), padrao: z.string(), unidade: z.string().default('') }),
      z.strictObject({ tipo: z.literal('opcao'), nome: z.string(), opcoes: z.record(z.string(), z.string()), padrao: z.string() }),
    ]).nullable().default(null),
  })).default([]),
  repouso: z.strictObject({ comando: z.string(), argumento: z.string().default('') }).optional(),
  tela: z.strictObject({ linhas: z.number().int().positive(), colunas: z.number().int().positive(), inicio: Linhas, linha: Linhas, fim: Linhas }).optional(),
  mapas: z.record(z.string(), z.strictObject({ parametro: z.string(), valores: z.record(z.string(), z.string()) })).default({}),
  variantes: z.partialRecord(z.enum(['esp32', 'avr', 'rp2040']), Variante).optional(),
  /** Ligações fixas da montagem. "logica" é a alimentação de mesma tensão dos GPIOs e "fonte", a fonte externa, se houver. */
  montagem: z.array(z.strictObject({
    de: z.string(), para: z.enum(['gnd', 'logica', 'vcc', 'fonte', 'solto']), por: z.string().optional(),
    quando: z.strictObject({ parametro: z.string(), valor: z.string() }).optional(),
  })).default([]),
  /** A carga precisa de transistor entre ela e o GPIO. */
  acionamento: z.enum(['transistor', 'mosfet']).optional(),
  /** Nunca pode ser ligada direto ao GPIO. */
  indireto: z.boolean().default(false),
}).superRefine((x, ctx) => {
  const erro = (message: string) => ctx.addIssue({ code: 'custom', message });
  if (x.comandos.length && !x.comandos.some((k) => k.id === x.repouso?.comando)) erro('informe em "repouso" um dos comandos');
  if (x.leituras.length && !x.ler.length) erro('há leituras, mas falta "ler"');
  for (const l of x.leituras) if (l.requer && !x.pinos.some((p) => p.id === l.requer)) erro(`a leitura ${l.id} requer um pino que não existe`);
});

export const Componente = z.strictObject({
  id: Id,
  nome: z.string().min(1),
  categoria: z.enum(Object.keys(CATEGORIAS) as [Categoria, ...Categoria[]]),
  descricao: z.string().min(1),
  prefixo: z.string().regex(/^[A-Z]{1,4}$/),
  forma: z.enum(FORMAS),
  cor: z.string().regex(/^#[0-9a-f]{6}$/i),
  pinos: z.array(PinoComponente),
  tensao: z.strictObject({ min: z.number(), max: z.number(), nota: z.string().optional() })
    .refine((t) => t.min <= t.max, 'tensão mínima maior que a máxima').nullable(),
  corrente: z.strictObject({ tipicaMa: z.number().optional(), maximaMa: z.number().optional(), nota: z.string().optional(), /** Opção que multiplica o consumo, como a quantidade de LEDs. */ multiplicar: z.string().optional() }).nullable(),
  parametros: z.array(z.strictObject({
    id: Id, nome: z.string().min(1), opcoes: z.array(z.string()).min(1), padrao: z.string(),
  }).refine((p) => p.opcoes.includes(p.padrao), 'o valor padrão deve estar entre as opções')).default([]),
  cuidados: z.array(z.string()).default([]),
  exemplos: z.array(z.string()).min(1),
  bibliotecas: z.array(z.string()).default([]),
  datasheet: Link.nullable(),
  /** Palavras que identificam a peça em um texto. Os genéricos só valem se nada mais específico for citado. */
  termos: z.array(z.string()).default([]),
  termosGenericos: z.array(z.string()).default([]),
  codigo: CodigoComponente.optional(),
  fisico: z.strictObject({
    /** fileira: pinos em linha. flexivel: terminais dobráveis. ponte: sobre o vão central. fora: ligado por fios. */
    encaixe: z.enum(['fileira', 'flexivel', 'ponte', 'fora']),
    /** Largura ao longo dos pinos, profundidade e altura. Medidas aproximadas. */
    corpoMm: z.tuple([z.number().positive(), z.number().positive(), z.number().positive()]),
    /** Distância entre pinos vizinhos, em passos de 2,54 mm. */
    passo: z.number().int().positive().default(1),
  }).optional(),
  diodos: z.array(z.strictObject({ a: z.string(), k: z.string(), vf: PorOpcao, quando: z.strictObject({ parametro: z.string(), valor: z.string() }).optional() })).default([]),
  /** Pinos entre os quais a peça deixa passar corrente. "ponte": saída de um driver, alimentada pelo pino a. */
  conduz: z.array(z.strictObject({ a: z.string(), b: z.string(), modo: z.enum(['sempre', 'comutado', 'ponte']), quedaV: z.number().min(0).default(0) })).default([]),
  enderecoI2c: z.union([z.string(), z.strictObject({ parametro: z.string() }), z.strictObject({ pino: z.string(), baixo: z.string(), alto: z.string() })]).optional(),
  /** Motor ou servo: gera picos de corrente e ruído na alimentação. */
  cargaMecanica: z.boolean().default(false),
}).superRefine((c, ctx) => {
  const pinos = new Set(c.pinos.map((p) => p.id));
  if (c.pinos.length && !c.fisico) ctx.addIssue({ code: 'custom', path: ['fisico'], message: 'informe as medidas e o tipo de encaixe' });
  for (const id of [...c.diodos.flatMap((d) => [d.a, d.k]), ...c.conduz.flatMap((d) => [d.a, d.b]), ...(c.codigo?.pinos.flatMap((p) => p.de) ?? []), ...(c.codigo?.montagem.map((m) => m.de) ?? [])])
    if (!pinos.has(id)) ctx.addIssue({ code: 'custom', path: ['codigo'], message: `o pino ${id} não existe no componente` });
  repetidos(c.pinos.map((p) => p.id)).forEach((id) =>
    ctx.addIssue({ code: 'custom', path: ['pinos'], message: `pino repetido: ${id}` }));
});
export type Componente = z.infer<typeof Componente>;

function repetidos(ids: string[]): string[] {
  return ids.filter((id, i) => ids.indexOf(id) !== i);
}
