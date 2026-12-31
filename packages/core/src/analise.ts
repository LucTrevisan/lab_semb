import { ARQUIVO_PRINCIPAL, type Arquivo, type CodigoAtual } from './codigo.ts';

export interface AchadoCodigo { nivel: 'erro' | 'alerta'; arquivo: string; linha: number; texto: string }

/** Apaga comentários e textos entre aspas, preservando linhas e colunas. */
function limpar(codigo: string): string {
  return codigo.replace(/\bR"([^()\\\s]{0,16})\([\s\S]*?\)\1"|\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g, (t) => t.replace(/[^\n]/g, ' '));
}

/** Verificação rápida no navegador. Não substitui a compilação. */
export function analisarCodigo(atual: CodigoAtual): AchadoCodigo[] {
  const achados: AchadoCodigo[] = [];
  for (const { nome, texto } of atual.arquivos) {
    const limpo = limpar(texto);
    const pilha: { ch: string; linha: number }[] = [];
    let linha = 1;
    const par: Record<string, string> = { ')': '(', ']': '[', '}': '{' };
    for (const ch of limpo) {
      if (ch === '\n') linha++;
      else if ('([{'.includes(ch)) pilha.push({ ch, linha });
      else if (par[ch]) {
        const aberto = pilha.pop();
        if (aberto?.ch !== par[ch]) {
          achados.push({ nivel: 'erro', arquivo: nome, linha, texto: aberto ? `"${ch}" fecha o "${aberto.ch}" aberto na linha ${aberto.linha}.` : `"${ch}" sem abertura.` });
          pilha.length = 0;
          break;
        }
      }
    }
    for (const p of pilha.slice(-3)) achados.push({ nivel: 'erro', arquivo: nome, linha: p.linha, texto: `"${p.ch}" aberto e não fechado.` });
  }
  const principal = atual.arquivos.find((a) => a.nome === ARQUIVO_PRINCIPAL)!;
  const tudo = atual.arquivos.map((a) => limpar(a.texto)).join('\n');
  for (const f of ['setup', 'loop']) if (!new RegExp(`\\bvoid\\s+${f}\\s*\\(`).test(tudo)) achados.push({ nivel: 'erro', arquivo: principal.nome, linha: 1, texto: `Falta a função ${f}().` });

  if (atual.origem === 'manual') for (const { constante, valor, ref, pino } of atual.gerado.pinos) for (const a of atual.arquivos) {
    const linhas = limpar(a.texto).split('\n');
    const i = linhas.findIndex((l) => new RegExp(`\\b${constante}\\s*=`).test(l));
    const escrito = i >= 0 ? /=\s*([A-Za-z0-9]+)/.exec(linhas[i]!)?.[1] : undefined;
    if (escrito && escrito !== valor) achados.push({ nivel: 'erro', arquivo: a.nome, linha: i + 1, texto: `${constante} vale ${escrito}, mas ${ref} (${pino}) está ligado ao pino ${valor}.` });
  }
  return achados;
}

/** Bibliotecas citadas em #include que não acompanham o Arduino. */
const BIBLIOTECA_DO_INCLUDE: Record<string, string | null> = {
  'Arduino.h': null, 'Wire.h': null, 'SPI.h': null, 'WiFi.h': null, 'WebServer.h': null, 'SoftwareSerial.h': null, 'EEPROM.h': null, 'HardwareSerial.h': null, 'math.h': null, 'string.h': null, 'stdint.h': null,
  'DHT.h': 'DHT sensor library', 'OneWire.h': 'OneWire', 'DallasTemperature.h': 'DallasTemperature', 'Adafruit_BMP280.h': 'Adafruit BMP280 Library', 'Adafruit_INA219.h': 'Adafruit INA219',
  'Adafruit_NeoPixel.h': 'Adafruit NeoPixel', 'Servo.h': 'Servo', 'ESP32Servo.h': 'ESP32Servo', 'Adafruit_SSD1306.h': 'Adafruit SSD1306', 'Adafruit_GFX.h': 'Adafruit GFX Library',
  'LiquidCrystal_I2C.h': 'LiquidCrystal I2C', 'MFRC522.h': 'MFRC522', 'PubSubClient.h': 'PubSubClient', 'RF24.h': 'RF24', 'ArduinoJson.h': 'ArduinoJson',
};
export function bibliotecasDoCodigo(arquivos: Arquivo[]): { nome: string; conhecida: boolean }[] {
  const nomes = new Map<string, boolean>();
  for (const a of arquivos) for (const m of a.texto.matchAll(/^[ \t]*#include\s*<([^>]+)>/gm)) {
    const b = BIBLIOTECA_DO_INCLUDE[m[1]!];
    if (b === undefined) nomes.set(m[1]!, false); else if (b) nomes.set(b, true);
  }
  return [...nomes].map(([nome, conhecida]) => ({ nome, conhecida })).sort((a, b) => a.nome.localeCompare(b.nome));
}

const GLOSSARIO: [RegExp, string, string][] = [
  [/^\s*#include\b/m, '#include', 'Inclui um arquivo com funções prontas, em geral de uma biblioteca.'],
  [/\bvoid\s+setup\s*\(/, 'setup()', 'Executada uma vez, ao ligar ou reiniciar a placa. Aqui ficam as configurações iniciais.'],
  [/\bvoid\s+loop\s*\(/, 'loop()', 'Repetida sem parar enquanto a placa estiver ligada. É o ciclo principal do programa.'],
  [/\bconst\s+int\s+PINO_/, 'constante de pino', 'Dá nome ao número do pino. Se a ligação mudar, basta alterar aqui.'],
  [/\bpinMode\s*\(/, 'pinMode(pino, modo)', 'Define se o pino é entrada (INPUT, INPUT_PULLUP) ou saída (OUTPUT).'],
  [/\bINPUT_PULLUP\b/, 'INPUT_PULLUP', 'Liga um resistor interno à alimentação. O pino lê HIGH em repouso e LOW quando o botão o conecta ao GND.'],
  [/\bdigitalWrite\s*\(/, 'digitalWrite(pino, nível)', 'Coloca a saída em nível alto (HIGH) ou baixo (LOW).'],
  [/\bdigitalRead\s*\(/, 'digitalRead(pino)', 'Lê a entrada digital: HIGH ou LOW.'],
  [/\banalogRead\s*\(/, 'analogRead(pino)', 'Converte a tensão do pino em um número: de 0 a 1023 no Arduino Uno, ou de 0 a 4095 com 12 bits.'],
  [/\banalogReadResolution\s*\(/, 'analogReadResolution(bits)', 'Define a resolução do conversor analógico. Com 12 bits, o máximo é 4095.'],
  [/\banalogWrite\s*\(/, 'analogWrite(pino, valor)', 'Gera PWM: liga e desliga o pino muito rápido. De 0 a 255, controla brilho ou velocidade.'],
  [/\bmillis\s*\(/, 'millis()', 'Milissegundos desde que a placa ligou. Comparar com um horário guardado permite esperar sem parar o programa.'],
  [/\bdelay\s*\(/, 'delay(ms)', 'Para o programa pelo tempo indicado. Nesse período, botões e sensores não são lidos.'],
  [/\bdelayMicroseconds\s*\(/, 'delayMicroseconds(µs)', 'Pausa muito curta, em microssegundos.'],
  [/\bpulseIn\s*\(/, 'pulseIn(pino, nível, limite)', 'Mede quanto dura um pulso, em microssegundos. Retorna 0 se passar do limite.'],
  [/\bSerial\.begin\s*\(/, 'Serial.begin(velocidade)', 'Inicia a comunicação com o computador. Use a mesma velocidade no monitor serial.'],
  [/\bSerial\.print(ln)?\s*\(/, 'Serial.print / println', 'Envia texto ao monitor serial. println pula para a próxima linha.'],
  [/\bWire\.begin\s*\(/, 'Wire.begin()', 'Inicia o barramento I2C, usado por displays e sensores com SDA e SCL.'],
  [/\bSPI\.begin\s*\(/, 'SPI.begin()', 'Inicia o barramento SPI, com clock e uma linha de dados para cada direção.'],
  [/\btone\s*\(/, 'tone(pino, frequência)', 'Gera um som na frequência indicada, em hertz.'],
  [/\bisnan\s*\(/, 'isnan(valor)', 'Verdadeiro quando o valor não é um número. O DHT devolve isso quando a leitura falha.'],
  [/\bWiFi\.begin\s*\(/, 'WiFi.begin(rede, senha)', 'Começa a conexão com a rede Wi-Fi, sem esperar que ela termine.'],
  [/\bWiFi\.softAP\s*\(/, 'WiFi.softAP(rede, senha)', 'A placa cria a própria rede Wi-Fi. A senha precisa de 8 caracteres ou mais.'],
  [/\bservidor\.on\s*\(/, 'servidor.on(endereço, função)', 'Diz qual função responde quando o celular pede aquele endereço.'],
  [/\bservidor\.handleClient\s*\(/, 'servidor.handleClient()', 'Atende os pedidos que chegaram. Precisa ser chamada a cada volta do loop.'],
  [/\bservidor\.send\s*\(/, 'servidor.send(código, tipo, conteúdo)', 'Responde ao celular. O código 200 indica que deu certo.'],
  [/\bmqtt\.publish\s*\(/, 'mqtt.publish(tópico, valor)', 'Envia o valor ao servidor MQTT. Quem assina o tópico recebe a mensagem.'],
  [/\bmqtt\.connect\s*\(/, 'mqtt.connect(cliente)', 'Conecta ao servidor MQTT com um nome de cliente, que deve ser único.'],
  [/_estado\b/, 'variável de estado', 'Guarda a última regra aplicada, para enviar o comando só quando algo muda.'],
  [/_ok\b/, 'indicador de leitura válida', 'Verdadeiro quando o sensor respondeu. As regras só usam valores válidos.'],
  [/\bif\s*\(/, 'if (condição)', 'Executa o trecho seguinte só se a condição for verdadeira.'],
  [/\belse\b/, 'else', 'Executa quando a condição anterior é falsa.'],
  [/\bfor\s*\(/, 'for (início; condição; passo)', 'Repete um trecho por um número controlado de vezes.'],
  [/\bwhile\s*\(/, 'while (condição)', 'Repete enquanto a condição for verdadeira. Se ela nunca mudar, o programa trava ali.'],
  [/&&/, '&&', 'E lógico: as duas condições precisam ser verdadeiras.'],
  [/\|\|/, '||', 'OU lógico: basta uma condição verdadeira.'],
  [/\bfloat\b/, 'float', 'Tipo para números com casas decimais.'],
  [/\bbool\b/, 'bool', 'Tipo que guarda verdadeiro (true) ou falso (false).'],
  [/\bunsigned long\b/, 'unsigned long', 'Número inteiro grande e sem sinal, usado com millis().'],
];
export function explicarTrecho(trecho: string): { termo: string; texto: string }[] {
  const limpo = limpar(trecho);
  return GLOSSARIO.filter(([re]) => re.test(limpo)).map(([, termo, texto]) => ({ termo, texto }));
}

export interface LinhaDiferenca { tipo: 'igual' | 'mais' | 'menos'; texto: string }
/** Diferença linha a linha, pela maior subsequência comum. */
export function compararTextos(antes: string, depois: string): LinhaDiferenca[] {
  const a = antes.split('\n'), b = depois.split('\n');
  let inicio = 0;
  while (inicio < a.length && inicio < b.length && a[inicio] === b[inicio]) inicio++;
  let fim = 0;
  while (fim < a.length - inicio && fim < b.length - inicio && a[a.length - 1 - fim] === b[b.length - 1 - fim]) fim++;
  const x = a.slice(inicio, a.length - fim), y = b.slice(inicio, b.length - fim);
  const igual = (l: string[]): LinhaDiferenca[] => l.map((texto) => ({ tipo: 'igual', texto }));
  const meio: LinhaDiferenca[] = [];
  if (x.length * y.length > 4_000_000) meio.push(...x.map((texto) => ({ tipo: 'menos' as const, texto })), ...y.map((texto) => ({ tipo: 'mais' as const, texto })));
  else {
    const t = Array.from({ length: x.length + 1 }, () => new Uint32Array(y.length + 1));
    for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) t[i]![j] = x[i] === y[j] ? t[i + 1]![j + 1]! + 1 : Math.max(t[i + 1]![j]!, t[i]![j + 1]!);
    let i = 0, j = 0;
    while (i < x.length || j < y.length) {
      if (i < x.length && j < y.length && x[i] === y[j]) { meio.push({ tipo: 'igual', texto: x[i]! }); i++; j++; }
      else if (j >= y.length || (i < x.length && t[i + 1]![j]! >= t[i]![j + 1]!)) meio.push({ tipo: 'menos', texto: x[i++]! });
      else meio.push({ tipo: 'mais', texto: y[j++]! });
    }
  }
  return [...igual(a.slice(0, inicio)), ...meio, ...igual(a.slice(a.length - fim))];
}
