# Incluir placas e componentes

1. Copie um arquivo parecido em `catalogo/placas` ou `catalogo/componentes`.
2. Troque o `id` e dê o mesmo nome ao arquivo: `id` "bme280" fica em `bme280.json`. Use letras minúsculas, números e hífens.
3. Preencha os dados pelo datasheet do fabricante.
4. Reinicie o servidor e abra "Sobre". Arquivos recusados aparecem ali com o motivo. Os demais continuam funcionando.
5. Execute `npm test` e, com internet, `npm run links`.

Não altere o `id` de um item em uso: os projetos existentes apontam para ele.

## Placas

- `pinos` segue a ordem física, de cima para baixo, com a placa vista de frente. `lado` é `esq` ou `dir`, e `ladoUsb` diz onde fica o conector.
- `tipo`: `gpio`, `alimentacao`, `gnd`, `controle` ou `nc`. Pinos `gpio` exigem `direcao`: `es` (entrada e saída) ou `entrada`.
- `avisos` com nível `alerta` são restrições que podem impedir o funcionamento, como pinos de inicialização. Use `info` para observações.
- `equivale` indica outro pino da placa com a mesma trilha, como SDA e A4 no Uno.
- `limiteMa`, nos pinos de alimentação, é o consumo que os circuitos podem ter nele. `correnteGpio` traz os limites por pino e da soma.
- `entreFileiras` é a distância entre as fileiras de pinos, em passos de 2,54 mm. Use `null` se a placa não encaixa em uma protoboard e informe a distância real, em milímetros, em `fileirasMm`: a placa de circuito usa essa medida.
- `prefixoGpio` é a forma de escrever o número do pino: `GPIO`, `GP` ou `D`.
- `remapeavel` lista as funções que podem ir para praticamente qualquer GPIO. Se os pinos possíveis são fixos, deixe a função fora da lista.

## Componentes

- `prefixo` forma o designador: `R` gera R1, R2 e assim por diante.
- O `tipo` de cada pino define o sinal e a cor das ligações. Use `potencia` nos terminais de motores, relés e cargas.
- `parametros` são escolhas feitas em cada peça, como a resistência.
- `forma` escolhe o desenho. Para módulos em geral, use `modulo` e defina a `cor`.
- `datasheet` pode ser `null` em peças genéricas.

- `termos` são as palavras que identificam a peça em um texto. `termosGenericos`, como "temperatura", só valem se nada mais específico for citado.

- `fisico` informa como a peça entra na protoboard e as medidas aproximadas do corpo, usadas também no 3D. Em `fileira`, os pinos seguem a ordem de `pinos`. Para a peça ter foto na biblioteca, rode `npm run figuras -- ID` (requer Chrome) e `npm run build`. Sem a foto, aparece o desenho da `forma`.
- `conduz` lista os pinos entre os quais passa corrente: `sempre` (shunt), `comutado` (botão, relé, transistor) ou `ponte` (saída de driver).
- `diodos` e `enderecoI2c` alimentam o cálculo de corrente dos LEDs e a busca de endereços repetidos.

Dados elétricos dos pinos, usados pela verificação e pela ligação automática:

| Campo do pino | Uso |
|---|---|
| `fornece` | O pino é uma fonte. Informe a tensão máxima |
| `nivel` | Tensão que o módulo põe no pino em nível alto. `vcc` é a da própria alimentação |
| `aberta` | Só puxa para o GND, como I2C e DHT |
| `maximoV` | Maior tensão aceita na entrada |
| `altoMinimo` | Fração da alimentação reconhecida como nível alto |

## Código do componente

O campo `codigo` é opcional. Sem ele, a peça pode ser usada, mas o programa e a ligação automática não a incluem. Copie de uma peça parecida.

| Campo | Uso |
|---|---|
| `pinos` | `id` no código, `de` (pinos do componente que levam ao GPIO) e `uso`. Se o segundo pino de `de` for o ligado, a lógica é invertida |
| `inclui`, `globais`, `funcoes`, `setup`, `ler` | Linhas de cada parte do programa |
| `leituras`, `ok` | Valores medidos e a expressão que confirma a leitura |
| `comandos`, `repouso` | O que as regras podem acionar e o estado sem nenhuma regra atendida |
| `montagem`, `serie`, `pullup`, `acionamento` | O que a ligação automática inclui |
| `variantes` | Trechos diferentes para `esp32`, `avr` ou `rp2040` |

Marcadores aceitos nas linhas:

| Marcador | Vira |
|---|---|
| `[[v]]`, `[[ref]]` | Designador em minúsculas (`u1`) ou como está (`U1`) |
| `[[PINO.X]]` | Constante do pino. Se ele não estiver ligado, a linha é retirada |
| `[[LIGADO.X]]`, `[[DESLIGADO.X]]`, `[[MODO.X]]` | Nível ou modo, conforme a ligação |
| `[[FATOR.X]]`, `[[SENTIDO.X]]`, `[[ADC_MAX]]`, `[[VREF]]` | Conversão da leitura analógica |
| `[[param.id]]`, `[[mapa.id]]` | Opção da peça ou valor associado a ela em `mapas` |
| `[[ARG]]`, `[[TEXTO]]`, `[[LINHA]]` | Argumento do comando e conteúdo da tela |
| `//~ texto` | Comentário didático, que o usuário pode ocultar |
| `{?parametro=valor} linha` | Linha usada só com essa opção |

Execute `npm test` depois de alterar. Para compilar, use `node scripts/exportar-sketches.ts pasta` e o arduino-cli.

## Projetos prontos

Ficam em `catalogo/modelos`. Os 13 projetos do escopo são descritos em `scripts/gerar-modelos.ts` e regravados com `npm run modelos`.

Todos os campos estão em `packages/core/src/catalogo.ts`.
