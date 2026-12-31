# Plano de desenvolvimento

Cada fase termina com testes automatizados e com a lista do que funciona e do que falta.

Situação: fases 1 a 7 concluídas.

| Fase | Entrega | Critério de conclusão |
|---|---|---|
| 1. Estrutura | Navegação, projetos, biblioteca de placas e componentes | O projeto de validação é criado, editado, exportado e importado sem perda |
| 2. Projeto eletrônico | Editor de ligações, esquemático, blocos, BOM em CSV | Toda ligação do projeto de validação é editável e aparece nas vistas |
| 3. IA e código | Gerador determinístico de código, adaptadores de IA, edição por linguagem natural | O código do projeto de validação é gerado sem IA; com IA, a proposta passa nas regras |
| 4. Visualização e verificação | 3D, protoboard, Fry Check | Cada regra tem teste com circuito correto e circuito defeituoso |
| 5. Simulação e firmware | Simulação comportamental, execução real, compilação, gravação USB | A interface distingue os dois modos; o código compila no arduino-cli |
| 6. Fabricação | KiCad, PCB, Gerber, gabinete, STL | ERC e DRC executados pelo kicad-cli sobre o arquivo gerado |
| 7. Ensino | Contas, turmas, entregas, rubricas, PDF, DOCX, PPTX | Um professor conduz uma atividade completa em rede local |

Os 13 projetos prontos e o projeto de validação já têm ligações, regras e código. Nenhum foi montado em bancada: teste cada um antes de usar em aula.

O 3D mostra a montagem na protoboard, também durante a simulação. A placa de circuito e o gabinete têm vistas próprias em 3D, com as peças e uma animação de montagem.

## Dependências a instalar

- Fase 3: Ollama ou uma API compatível, opcional.
- Fase 5: arduino-cli com os núcleos `esp32`, `arduino:avr` e `rp2040`.
- Fase 6: KiCad no servidor, para ERC, DRC e Gerber. O OpenSCAD é opcional, para editar o gabinete.

## Limitações do ensino

- Não há mensagens entre professor e aluno além dos comentários de entrega e de avaliação.
- Em equipe, duas pessoas podem abrir o mesmo projeto, mas não editam juntas: quem grava depois é avisado e escolhe entre guardar uma cópia e abrir a versão atual.
- Uma turma pertence a um professor.
- A imagem Docker foi conferida só pelos seus passos, em uma cópia limpa no Windows. Ainda não foi construída com Docker.
- O certificado precisa ser instalado em cada computador.
- O uso com uma turma inteira ao mesmo tempo ainda não foi medido.

## Riscos

- **Execução de firmware do ESP32 e do Pico.** Confirmado na fase 5: só o Uno e o Nano executam o firmware. As demais placas usam a simulação comportamental, identificada como tal ([detalhes](SIMULACAO.md)).
- **Gravação sem teste em placa real.** Precisa ser conferida em bancada com um Uno, um Nano e um ESP32.
- **Roteamento de PCB.** Os projetos prontos fecham em duas faces. Em uma face, ou em placas apertadas, podem sobrar trechos, mostrados como pendentes.
- **Fabricação sem teste físico.** Nenhuma placa foi fabricada e nenhum gabinete foi impresso. Comece por um projeto pequeno e confira as medidas.
