# Simulação, compilação e gravação

## Dois modos, sempre identificados

| | Simulação comportamental | Execução do firmware |
|---|---|---|
| O que roda | O texto do programa, interpretado | O arquivo gravável, instrução por instrução |
| Bibliotecas | Trocadas por modelos | As reais, compiladas |
| Placas | Todas | Arduino Uno e Nano (ATmega328P) |
| Precisa do arduino-cli | Não | Sim |
| Sinais de I2C, SPI e serial nos gráficos | Não | Sim |

Nos dois modos, as peças em volta da placa são modelos. A tela mostra o modo ativo durante toda a simulação.

Os dois usam `codigoAtual`, o programa em vigor. Uma mudança no código ou no circuito com a simulação aberta gera um aviso, e a tela pede para reiniciar.

O ESP32 e o Pico não têm execução de firmware. A documentação do QEMU da Espressif não lista os periféricos de GPIO e I2C de que os projetos dependem. Para o RP2040 existe o rp2040js, ainda não integrado.

## Bancada

`packages/simulador/src/bancada.ts` monta o circuito a partir das redes do projeto e calcula tensões e correntes: um LED sem resistor, invertido ou sem GND se comporta como tal. Cada peça tem um modelo em `pecas.ts`. Uma peça sem modelo continua no circuito e aparece como "sem modelo". Hoje é o caso do NRF24L01.

Ficam de fora: capacitores, ruído, mau contato, aquecimento, erro do conversor analógico dos ESP32 e rede real. Wi-Fi e MQTT são simulados, e nada sai do computador.

## C++ aceito na simulação comportamental

Tipos inteiros com o tamanho da placa, `float`, `String`, vetores, `struct` de dados, `enum`, ponteiros simples, referências, `#define`, `#if`, interrupções, vários arquivos e as bibliotecas usadas pelo catálogo.

Não são aceitos: classes próprias, `template`, lambda, `new`/`delete`, métodos em `struct`, sobrecarga de funções e bibliotecas de fora do catálogo. A tela mostra a linha e o motivo. Nesses casos, use a execução do firmware ou a placa.

## Compilação

O servidor usa o arduino-cli do `PATH` ou a cópia que vem no Arduino IDE 2. Instale os pacotes das placas pelo Arduino IDE:

- **ESP32**: `esp32`, da Espressif.
- **Uno e Nano**: `Arduino AVR Boards`.
- **Pico**: `Raspberry Pi Pico/RP2040`, de Earle F. Philhower, com o endereço adicional `https://github.com/earlephilhower/arduino-pico/releases/download/global/package_rp2040_index.json`.

As bibliotecas instaladas pelo Lab IoT ficam em `dados/firmware`. As do Arduino IDE são usadas e nunca alteradas. A instalação de bibliotecas precisa de internet.

Um pedido é compilado por vez, e os demais esperam. A primeira compilação de um ESP32 leva vários minutos.

O servidor recusa `#include` com caminho, `.incbin`, `##`, `asm` além de instruções simples e arquivos que mudem as opções do compilador, porque um programa poderia ler arquivos do servidor.

## Gravação

| Forma | Quando usar |
|---|---|
| Pela USB do servidor (arduino-cli) | O navegador está no mesmo computador que o servidor |
| Pelo navegador (Web Serial) | A placa está no computador do aluno. Requer Chrome ou Edge e endereço `https` ou `localhost` |
| Baixando o arquivo | Pico (UF2) ou outro gravador |

Em `http://IP-DO-SERVIDOR`, o navegador não libera a USB. Para gravar nos computadores dos alunos, coloque um proxy HTTPS na frente do servidor ou instale o Lab IoT em cada um. Não é preciso aplicativo auxiliar no Windows.

**Nenhuma gravação foi testada em placa real.** O protocolo do Uno e do Nano foi testado com uma placa simulada. O dos ESP32 é o da biblioteca `esptool-js`, da Espressif.

## Conferir os dois modos

```
node scripts/conferir-firmware.ts PASTA-DE-TRABALHO [projeto...]
```

Compila os projetos prontos e, nos de Uno e Nano, compara a serial do firmware com a da simulação comportamental. Requer o arduino-cli e as bibliotecas instaladas em `PASTA-DE-TRABALHO/arduino/libraries` ou no Arduino IDE.

## Montagem em 3D

A aba Simulação mostra a montagem em 3D com o estado calculado: LEDs, displays, servos, motores e relés. Os pulsos nos fios têm três cores:

- laranja: nível alto saindo da placa, mais espaçado quando há PWM;
- azul: nível alto chegando à placa;
- roxo: conversa de dados com a peça, por I2C, SPI ou biblioteca.

O ritmo é lento para o olho acompanhar. Os pulsos não representam corrente nem cada bit. Se o sistema pede menos movimento, eles não aparecem.

## Controle pelo celular

Em placas com Wi-Fi, marque **Servir uma página de controle pela placa** em Código, Funcionamento. A placa cria a própria rede e serve uma página com botões para os atuadores que não têm regra. Peças com regra continuam obedecendo só à regra. Veículos andam só enquanto a seta está pressionada, e param em menos de 1 s se o celular sair do alcance.

Na etapa Simulação, o celular ao lado da montagem abre a página enviada pelo programa. Ele aceita `fetch`, links, formulários e um `XMLHttpRequest` básico. Programas escritos à mão também funcionam, desde que usem `WebServer.h` com funções nomeadas: funções anônimas (`[]() { ... }`), arquivos em SPIFFS ou LittleFS, WebSocket e `ESPAsyncWebServer` não são simulados.

Em projetos com HC-05, o celular mostra um terminal Bluetooth com as letras usadas nas regras. Nas setas, apertar envia a letra da direção, e soltar envia a letra de parar. Em um aplicativo de terminal comum, você envia as duas.

A **Pista** aparece quando o projeto tem uma ponte H L298N com dois motores e comando pelo celular. A velocidade de cada roda vem da tensão no motor. Não há peso, inércia nem derrapagem, e os sensores do projeto não enxergam a pista.

Antes de gravar, troque a senha da rede em `segredos.h`. Ela precisa ter 8 caracteres ou mais.
