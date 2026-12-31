// Regrava os projetos prontos de catalogo/modelos a partir das descrições abaixo, com o mesmo motor usado no editor.
// Uso: npm run modelos
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { carregarCatalogo } from '../apps/server/src/catalogo.ts';
import { aplicarProposta, conteudoVazio, ConteudoProjeto, gerarCodigo, LOGICA_PADRAO, ModeloProjeto, type Logica, type Operacao, type Operador } from '../packages/core/src/index.ts';

const pasta = resolve(import.meta.dirname, '../catalogo');
const cat = carregarCatalogo(pasta);

interface Descricao {
  id: string; nome: string; resumo: string; descricao: string; requisitos: string[]; placa: string;
  /** "U1:dht22" ou "BT1:bateria-18650:celulas=2 (7,4 V)" */
  pecas: string[];
  /** "K1.ligar se U1.umidade menor 35 e SW1.pressionado nao" */
  regras: string[];
  intervaloMs?: number; mqtt?: Logica['mqtt']; /** Nome da rede da página de controle. */ pagina?: string;
}
const mqtt = (topico: string): Logica['mqtt'] => ({ servidor: '', porta: 1883, topico: `openlab/${topico}` });

const MODELOS: Descricao[] = [
  { id: 'irrigacao-automatica', nome: 'Irrigação automática', placa: 'esp32-c3-super-mini', resumo: 'Mede a umidade do solo e liga a bomba quando a terra está seca.',
    descricao: 'Vaso ou canteiro com sensor capacitivo de umidade. Quando a terra seca, o relé liga a bomba. O display mostra a umidade.',
    requisitos: ['Medir a umidade do solo', 'Ligar a bomba com umidade abaixo de 35 %', 'Mostrar a umidade no display'],
    pecas: ['PS1:fonte-5v', 'U1:umidade-solo-capacitivo', 'DS1:oled-ssd1306', 'K1:rele-5v-1ch', 'M1:bomba-agua-5v'], regras: ['K1.ligar se U1.umidade menor 35'] },
  { id: 'robo-seguidor-linha', nome: 'Robô seguidor de linha', placa: 'arduino-uno', resumo: 'Segue uma linha preta com dois sensores de reflexão e dois motores.',
    descricao: 'Robô com dois sensores voltados para o chão, um de cada lado do centro. Quando um deles perde a linha, o robô corrige a direção.',
    requisitos: ['Avançar com os dois sensores sobre a linha', 'Corrigir para o lado do sensor que ainda vê a linha', 'Parar quando a linha acabar'],
    pecas: ['BT1:bateria-18650:celulas=2 (7,4 V)', 'U1:tcrt5000', 'U2:tcrt5000', 'U3:l298n', 'M1:motor-dc-tt', 'M2:motor-dc-tt'], intervaloMs: 500,
    regras: ['U3.frente(150) se U1.linha sim e U2.linha sim', 'U3.esquerda(150) se U1.linha sim', 'U3.direita(150) se U2.linha sim'] },
  { id: 'robo-desvia-obstaculos', nome: 'Robô desvia-obstáculos', placa: 'arduino-uno', resumo: 'Avança e vira quando o sensor ultrassônico encontra um obstáculo.',
    descricao: 'Robô com sensor ultrassônico na frente. Abaixo de 20 cm, vira até o caminho ficar livre.',
    requisitos: ['Medir a distância à frente', 'Virar com obstáculo a menos de 20 cm', 'Avançar com o caminho livre'],
    pecas: ['BT1:bateria-18650:celulas=2 (7,4 V)', 'U1:hc-sr04', 'U2:l298n', 'M1:motor-dc-tt', 'M2:motor-dc-tt'], intervaloMs: 100,
    regras: ['U2.direita(160) se U1.distancia menor 20', 'U2.frente(160) se U1.distancia maior 20', 'U2.frente(160) se U1.distancia falha'] },
  { id: 'estacao-meteorologica', nome: 'Estação meteorológica', placa: 'esp32-devkit', resumo: 'Mede temperatura, umidade, pressão e luz e mostra tudo no display.',
    descricao: 'Estação com DHT22, BMP280 e LDR. As leituras aparecem no display OLED e no monitor serial. O envio por MQTT pode ser ativado em Funcionamento.',
    requisitos: ['Medir temperatura, umidade, pressão e luminosidade', 'Mostrar as leituras no display', 'Enviar as leituras pelo monitor serial'],
    pecas: ['U1:dht22', 'U2:bmp280', 'R9:ldr', 'DS1:oled-ssd1306'], regras: [], intervaloMs: 5000 },
  { id: 'monitor-temperatura', nome: 'Monitoramento de temperatura', placa: 'arduino-uno', resumo: 'Mostra a temperatura no LCD e avisa por LED e som acima do limite.',
    descricao: 'Termômetro com DS18B20 e display LCD. Acima de 30 °C acende o LED e, acima de 40 °C, toca o buzzer.',
    requisitos: ['Medir a temperatura com o DS18B20', 'Mostrar a temperatura no LCD', 'Acender o LED acima de 30 °C', 'Tocar o buzzer acima de 40 °C'],
    pecas: ['U1:ds18b20', 'DS1:lcd-1602-i2c', 'LED1:led', 'BZ1:buzzer'], regras: ['LED1.ligar se U1.temperatura maior 30', 'BZ1.tocar se U1.temperatura maior 40'] },
  { id: 'sistema-alarme', nome: 'Sistema de alarme', placa: 'arduino-uno', resumo: 'Dispara som e luz quando há movimento. Um botão silencia o som.',
    descricao: 'Alarme com sensor de presença. O LED acende e o buzzer toca com movimento. Enquanto o botão está pressionado, o som para.',
    requisitos: ['Detectar movimento', 'Acender o LED e tocar o buzzer', 'Silenciar o som com o botão pressionado'],
    pecas: ['U1:hc-sr501', 'SW1:botao', 'LED1:led:cor=Vermelho', 'BZ1:buzzer'], regras: ['LED1.ligar se U1.movimento sim', 'BZ1.tocar se U1.movimento sim e SW1.pressionado nao'] },
  { id: 'sensor-presenca', nome: 'Sensor de presença', placa: 'arduino-nano', resumo: 'Fecha um relé enquanto houver movimento no ambiente.',
    descricao: 'Interruptor por presença com sensor PIR. O tempo ligado é ajustado no próprio sensor. Em aula, comute somente extra-baixa tensão.',
    requisitos: ['Detectar movimento', 'Ligar o relé durante a detecção'],
    pecas: ['U1:hc-sr501', 'K1:rele-5v-1ch', 'LED1:led:cor=Verde'], regras: ['K1.ligar se U1.movimento sim', 'LED1.ligar se U1.movimento sim'] },
  { id: 'automacao-residencial', nome: 'Automação residencial', placa: 'esp32-devkit', resumo: 'Liga dois relés por Bluetooth e aciona a ventilação pela temperatura.',
    descricao: 'Central com dois relés. O primeiro obedece ao celular: a letra L liga e qualquer outra desliga. O segundo liga a ventilação acima de 28 °C. Em aula, comute somente extra-baixa tensão.',
    requisitos: ['Ligar e desligar o relé 1 pelo celular', 'Ligar o relé 2 acima de 28 °C', 'Mostrar a temperatura no monitor serial'],
    pecas: ['U1:hc-05', 'U2:dht22', 'K1:rele-5v-1ch', 'K2:rele-5v-1ch'], regras: ["K1.ligar se U1.comando igual L", 'K2.ligar se U2.temperatura maior 28'] },
  { id: 'controle-iluminacao', nome: 'Controle de iluminação', placa: 'arduino-nano', resumo: 'Acende uma fita de LED quando o ambiente escurece.',
    descricao: 'Luminária automática. O LDR mede a luz e a fita acende em branco abaixo de 30 %. O botão acende a fita a qualquer momento.',
    requisitos: ['Medir a luminosidade', 'Acender a fita no escuro', 'Acender a fita com o botão pressionado'],
    pecas: ['PS1:fonte-5v', 'R9:ldr', 'SW1:botao', 'LED1:ws2812b'], regras: ['LED1.cor(branco) se SW1.pressionado sim', 'LED1.cor(branco) se R9.luz menor 30'], intervaloMs: 500 },
  { id: 'monitor-energia', nome: 'Monitoramento de energia', placa: 'esp32-c3-super-mini', resumo: 'Mede tensão, corrente e potência de uma carga em corrente contínua.',
    descricao: 'Medidor para cargas de até 26 V em corrente contínua com o INA219. Ligue VIN+ à fonte e VIN- à carga medida. Não use na rede elétrica.',
    requisitos: ['Medir tensão, corrente e potência', 'Mostrar as medidas no display', 'Acender o LED acima de 500 mA'],
    pecas: ['U1:ina219', 'DS1:oled-ssd1306', 'LED1:led'], regras: ['LED1.ligar se U1.corrente maior 500'], intervaloMs: 1000 },
  { id: 'estacionamento', nome: 'Estacionamento com cancela', placa: 'arduino-uno', resumo: 'Abre a cancela quando um carro se aproxima e sinaliza com LEDs.',
    descricao: 'Maquete de estacionamento. O sensor ultrassônico percebe o carro, o servo abre a cancela e os LEDs indicam aberto ou fechado.',
    requisitos: ['Detectar um carro a menos de 10 cm', 'Abrir a cancela com o servo', 'Indicar aberto em verde e fechado em vermelho', 'Mostrar a distância no LCD'],
    pecas: ['PS1:fonte-5v', 'U1:hc-sr04', 'M1:servo-sg90', 'DS1:lcd-1602-i2c', 'LED1:led:cor=Verde', 'LED2:led:cor=Vermelho'], intervaloMs: 300,
    regras: ['M1.angulo(90) se U1.distancia menor 10', 'LED1.ligar se U1.distancia menor 10', 'LED2.ligar se U1.distancia maior 10', 'LED2.ligar se U1.distancia falha'] },
  { id: 'carrinho-celular', nome: 'Carrinho controlado por celular', placa: 'arduino-uno', resumo: 'Recebe letras por Bluetooth e comanda dois motores.',
    descricao: 'Carrinho com HC-05. Um aplicativo de terminal Bluetooth envia F, T, E, D ou P para avançar, recuar, virar e parar. O HC-05 usa Bluetooth clássico, que não funciona com iPhone.',
    requisitos: ['Receber comandos do celular', 'Avançar, recuar e virar', 'Parar com a letra P'],
    pecas: ['BT1:bateria-18650:celulas=2 (7,4 V)', 'U1:hc-05', 'U2:l298n', 'M1:motor-dc-tt', 'M2:motor-dc-tt'],
    regras: ['U2.frente(200) se U1.comando igual F', 'U2.re(200) se U1.comando igual T', 'U2.esquerda(180) se U1.comando igual E', 'U2.direita(180) se U1.comando igual D'] },
  { id: 'carrinho-wifi', nome: 'Carrinho controlado por Wi-Fi', placa: 'esp32-devkit', resumo: 'Cria a própria rede Wi-Fi e abre no celular uma página com os comandos.',
    descricao: 'O ESP32 cria uma rede Wi-Fi e serve uma página de controle. Conecte o celular a essa rede, abra o endereço da placa e segure as setas para dirigir. Funciona em Android e iPhone, sem instalar aplicativo. Se o celular sair do alcance, os motores param.',
    requisitos: ['Abrir a página de controle no celular', 'Avançar, recuar e virar enquanto a seta está pressionada', 'Ajustar a velocidade', 'Parar sozinho quando o celular perde a conexão'],
    pecas: ['BT1:bateria-18650:celulas=2 (7,4 V)', 'U1:l298n', 'M1:motor-dc-tt', 'M2:motor-dc-tt'], regras: [], pagina: 'Carrinho' },
  { id: 'monitor-iot-mqtt', nome: 'Monitoramento IoT via MQTT', placa: 'raspberry-pi-pico-w', resumo: 'Publica temperatura, umidade e luz em um servidor MQTT.',
    descricao: 'Nó sensor sem fio. Informe o endereço do servidor MQTT da escola em Funcionamento e preencha a rede em segredos.h no computador que grava a placa.',
    requisitos: ['Medir temperatura, umidade e luminosidade', 'Publicar cada leitura em um tópico', 'Reconectar sozinho se a rede cair'],
    pecas: ['U1:dht11', 'R9:ldr', 'LED1:led'], regras: ['LED1.ligar se U1.temperatura falha'], intervaloMs: 10000, mqtt: mqtt('sala1') },
];

function lerRegra(s: string): Operacao {
  const m = /^(\w+)\.(\w+)(?:\((\w+)\))? se (.+)$/.exec(s);
  if (!m) throw new Error(`Regra inválida: ${s}`);
  return {
    tipo: 'regra', motivo: '', acao: { ref: m[1]!, comando: m[2]!, argumento: m[3] ?? '' },
    condicoes: m[4]!.split(' e ').map((k) => {
      const [ponta, op, valor = '0'] = k.split(' ') as [string, Operador, string?];
      const [ref, leitura] = ponta.split('.') as [string, string];
      return { ref, leitura, op, valor: op === 'igual' ? valor.charCodeAt(0) : Number(valor) };
    }),
  };
}

let falhou = false;
function gravar(id: string, resumo: string, conteudo: ConteudoProjeto) {
  const erros = gerarCodigo(conteudo, cat).problemas.filter((p) => p.nivel === 'erro');
  for (const e of erros) { falhou = true; console.error(`${id}: ${e.texto}`); }
  writeFileSync(join(pasta, 'modelos', `${id}.json`), JSON.stringify(ModeloProjeto.parse({ id, resumo, conteudo }), null, 2) + '\n');
}

for (const d of MODELOS) {
  let n = 0;
  const novoId = () => `m${++n}`;
  const operacoes: Operacao[] = [
    { tipo: 'placa', placaId: d.placa, motivo: '' },
    ...d.pecas.map((p): Operacao => { const [ref, componenteId, par] = p.split(':') as [string, string, string?]; const [k, v] = par?.split('=') ?? []; return { tipo: 'adicionar', ref, componenteId, parametros: k ? { [k]: v! } : {}, motivo: '' }; }),
    ...d.regras.map(lerRegra),
  ];
  const vazio = conteudoVazio(d.nome);
  const r = aplicarProposta({
    ...vazio, ideia: { descricao: d.descricao, requisitos: d.requisitos.map((texto, i) => ({ id: `r${i + 1}`, texto })) },
    logica: { ...LOGICA_PADRAO, intervaloMs: d.intervaloMs ?? 2000, mqtt: d.mqtt ?? null, pagina: d.pagina ? { rede: d.pagina } : null },
  }, operacoes, cat, novoId);
  for (const x of r.recusadas) { falhou = true; console.error(`${d.id}: ${x.texto}: ${x.motivo}`); }
  for (const a of r.avisos) console.log(`${d.id}: ${a}`);
  gravar(d.id, d.resumo, r.conteudo);
}

// O projeto de validação tem ligações feitas à mão. Aqui só o funcionamento é definido.
const validacao = ModeloProjeto.parse(JSON.parse(readFileSync(join(pasta, 'modelos/monitor-ambiente-esp32c3.json'), 'utf8')));
let n = 0;
const r = aplicarProposta({ ...validacao.conteudo, logica: LOGICA_PADRAO }, [
  'LED1.cor(roxo) se U1.temperatura falha', 'LED1.cor(vermelho) se U1.temperatura maior 30', 'LED1.cor(amarelo) se U1.temperatura maior 26',
  'LED1.cor(amarelo) se U1.umidade menor 30', 'LED1.cor(azul) se U1.temperatura menor 18', 'LED1.cor(verde) se U1.temperatura maior 17',
].map(lerRegra), cat, () => `regra-${++n}`);
for (const x of r.recusadas) { falhou = true; console.error(x.texto, x.motivo); }
gravar(validacao.id, validacao.resumo, r.conteudo);
process.exitCode = falhou ? 1 : 0;
