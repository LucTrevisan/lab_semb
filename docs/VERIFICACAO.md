# Verificação elétrica

Código em `packages/core/src/verificacao.ts`. A função `verificar` recebe o projeto e o catálogo e devolve os achados. Ela é refeita a cada mudança do circuito e não depende de IA.

**A verificação não garante que o circuito é seguro.** Ela aponta problemas conhecidos com os dados resumidos do catálogo. Conferir os datasheets e a montagem continua sendo tarefa de uma pessoa.

## Como o circuito é analisado

1. As ligações viram nós elétricos, somando as trilhas internas da placa e os shunts dos sensores de corrente.
2. As fontes (pinos da placa, fonte de 5 V, bateria, regulador) definem a tensão dos nós.
3. Resistores, LDRs, potenciômetros, botões, relés e transistores formam uma rede resistiva. O sistema calcula o pior caso, variando LDRs, potenciômetros e chaves entre os extremos.
4. As regras usam essas tensões e correntes, e não o nome das peças. Um divisor bem calculado é aceito, e um montado ao contrário é recusado.

## Regras

| Regra | O que aponta |
|---|---|
| Alimentação correta | Pino sem alimentação, polaridade invertida, tensão fora da faixa, fontes diferentes unidas, LED ou eletrolítico invertido |
| Tensão compatível com os GPIOs | Sinal acima do que a placa ou o módulo suporta, nível alto insuficiente |
| Curto-circuito | Alimentação no GND, curto ao fechar uma chave, diodo invertido, GPIO direto na alimentação ou no GND |
| Conexões conflitantes | Saídas unidas, GPIOs unidos, um pino para duas peças |
| GND comum | Fonte ou módulo sem a mesma referência da placa |
| LED com resistor limitador | LED sem resistência no caminho |
| Corrente dentro dos limites | LED, GPIO, soma dos GPIOs, pino de alimentação, fonte e transistor acima do limite |
| Pinos compatíveis com a função | ADC, PWM, I2C ou SPI em pino que não tem a função |
| Conflitos de interfaces | Endereço I2C repetido, barramento dividido, seleção SPI repetida, TX com TX |
| Pinos de inicialização | Uso de pino que interfere na partida, MOSFET sem resistor no comando |
| Uso de entradas e saídas | Saída em pino só de entrada, entrada solta, ligação incompleta |
| Alimentação de motores e módulos | Motor no GPIO ou no 5 V da placa, falta de diodo, canal do driver acima do limite |

Cada regra tem ao menos um teste com um circuito correto e outro com o defeito, em `packages/core/test/verificacao.test.ts`.

## Níveis e revisão

- **Erro:** o projeto não pode ser validado.
- **Alerta:** precisa ser avaliado por uma pessoa.
- **Informação:** orientação técnica.

Sem erros, o projeto fica "aguardando revisão". Ele só passa a "revisado" quando alguém registra a revisão, que guarda uma assinatura do circuito e os alertas lidos. Se uma peça, valor ou ligação mudar, ou se surgir um alerta novo, a revisão perde a validade. O nome do revisor não é autenticado: não há login nesta fase.

Uma peça que não está no catálogo impede a validação, porque não há dados para verificá-la.

## O que não é verificado

- Temperatura, potência dos resistores, ruído, comprimento de fio e mau contato.
- Capacidade de corrente de baterias: o catálogo não a informa.
- Consumo real: as contas usam o valor máximo do catálogo ou, na falta dele, o típico.
- Queda de tensão da bateria durante a descarga. A conta usa a tensão máxima.
- Limite dos contatos de relé e do shunt dos sensores de corrente.
- O que o programa faz: um GPIO é considerado capaz de assumir qualquer nível.

## Montagem na protoboard

`packages/core/src/protoboard.ts` escolhe os furos e os fios. `conferirMontagem` refaz o caminho furo a furo e compara com as ligações do projeto. Se houver diferença, a montagem não é mostrada. As vistas de protoboard, 3D e passo a passo usam o mesmo resultado.

As medidas das peças são aproximadas e variam entre fabricantes. Confira a ordem dos pinos do módulo que está na bancada: em alguns, como o OLED, GND e VCC aparecem trocados.
