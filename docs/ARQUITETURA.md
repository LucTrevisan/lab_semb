# Lab IoT: arquitetura

Plataforma educacional livre (AGPL-3.0) de eletrônica, IoT e robótica, para instalação local em laboratórios do SENAI.

## Princípios

1. **Um único modelo de projeto.** Ligações, código, simulação, verificação, PCB, gabinete e documentos são derivados do mesmo documento `Projeto` (`packages/core`). Nenhum módulo mantém cópia própria dos dados técnicos.
2. **Catálogo é dado, não código.** Cada placa ou componente é um arquivo JSON em `catalogo/`. Para adicionar um, basta criar o arquivo e reiniciar o servidor.
3. **Funciona sem internet.** Fontes, ícones e bibliotecas são servidos localmente. IA e ferramentas externas são opcionais.
4. **Honestidade técnica.** O que ainda não existe aparece como indisponível. Simulação comportamental nunca é apresentada como execução de firmware.
5. **Ferramentas pesadas ficam atrás de adaptadores.** Se `kicad-cli`, `arduino-cli`, OpenSCAD ou Ollama não estiverem instalados, só a função correspondente fica indisponível.

## Visão geral

```
Navegador (React)
  ├─ Placas, componentes, projetos, editor
  ├─ Protoboard e 3D (Babylon.js)
  ├─ Simulação em Web Worker
  └─ Web Serial para monitor e gravação
        │ REST /api
Servidor (Node.js + Fastify)
  ├─ Projetos, contas, turmas e entregas ── SQLite
  ├─ Catálogo ── catalogo/*.json
  ├─ Adaptadores de IA: Ollama ou API compatível (opcional)
  ├─ Adaptador do arduino-cli (opcional)
  └─ Adaptador do kicad-cli (opcional)
        ▲
packages/core: esquemas, regras e geradores, sem dependência de tela ou rede
packages/simulador: circuito, modelos das peças, interpretador e emulador AVR
```

## Pastas

```
packages/core/      Modelo do projeto, catálogo, redes, materiais, gerador de código, ligação automática, protoboard e verificação elétrica
packages/simulador/ Bancada elétrica, interpretador do programa e execução do firmware
apps/server/        API REST, persistência, leitura do catálogo
apps/web/           Interface
catalogo/placas/        Uma placa por arquivo
catalogo/componentes/   Um componente por arquivo
catalogo/modelos/       Projetos prontos para duplicar
scripts/            Licenças, verificação de links, teste de ponta a ponta
docs/               Arquitetura, API, catálogo, plano
dados/              Banco SQLite (criado na primeira execução)
```

## Tecnologias

| Uso | Escolha | Licença | Motivo |
|---|---|---|---|
| Interface | React, TypeScript, Vite, Tailwind | MIT / Apache-2.0 | Pedido no escopo |
| API | Node.js 24, Fastify | MIT | Executa TypeScript sem etapa de compilação |
| Validação | Zod | MIT | O mesmo esquema vale no navegador, na API e na importação |
| Banco | SQLite (`node:sqlite`) | Domínio público | Embutido no Node: nada a compilar ou instalar |
| 3D | Babylon.js | Apache-2.0 | GLB e câmeras prontos. Carregado só ao abrir a vista |
| Editor de código | CodeMirror 6 | MIT | Leve e funciona em tablet |
| Execução do firmware AVR | avr8js | MIT | Executa o programa compilado no navegador |
| Sólidos do gabinete | manifold-3d | Apache-2.0 | Gera superfícies fechadas no navegador |
| Letras do gabinete | opentype.js e Archivo | MIT e OFL-1.1 | Transforma o texto em contornos |
| Placa de circuito | KiCad (programa à parte) | GPL-3.0 | Faz ERC, DRC e Gerber. É executado, e não incorporado |
| Compilação | arduino-cli | GPL-3.0 | Chamado como processo separado. Não é distribuído com o Lab IoT |
| Gravação de ESP32 pelo navegador | esptool-js | Apache-2.0 | Mantido pela Espressif |
| PDF | pdf-lib | MIT | Gera o arquivo no navegador |
| DOCX e PPTX | Escritos pelo próprio projeto | AGPL-3.0 | As bibliotecas avaliadas traziam vulnerabilidades graves |
| PCB (fase 6) | kicad-cli, Freerouting | GPL-3.0 | ERC, DRC e Gerber feitos pelo próprio KiCad |
| Gabinete (fase 6) | OpenSCAD | GPL-2.0 | Geometria paramétrica e STL |
| IA | Ollama e adaptador HTTP | MIT | Opcional e sem fornecedor fixo |

## Decisões

**Aplicação única em vez de microsserviços.** Um processo Node serve API e interface, o que permite instalar em um PC de laboratório sem Docker. Microsserviços exigiriam operação que a escola não precisa manter. Python só entra se um adaptador precisar dele. O próprio servidor atende em HTTPS.

**SQLite em vez de PostgreSQL.** Atende uma escola e o backup é copiar um arquivo. O acesso está isolado em `apps/server/src/repositorio.ts`, caso seja preciso trocar.

**Cada peça física é uma instância.** Três resistores são R1, R2 e R3, porque cada um terá as próprias ligações. As quantidades da lista de materiais são calculadas.

**Sinais e redes são calculados.** O projeto guarda só quais pinos estão ligados. `calcularRedes` agrupa os pinos no mesmo potencial, considerando as trilhas internas da placa, e deduz o tipo de sinal e a cor. O usuário pode ajustar sinal e cor de um fio. As próximas fases (código, verificação, KiCad) partem dessas redes.

**Montagem e esquemático são o mesmo diagrama.** Compartilham posições e gestos e só mudam o desenho, então nunca divergem. O diagrama de blocos é gerado das redes.

**Protoboard e 3D mostram a mesma montagem.** O núcleo calcula furos e fios a partir das redes, e uma conferência independente compara o resultado com as ligações. O projeto guarda só os furos que o usuário escolheu.

**Os modelos 3D são gerados por código.** Em `apps/web/src/montagem`, `estudio.ts` traz luz, materiais e formas, `pecinhas.ts` as partes comuns (chips, conectores, solda), e `placas.ts` e `componentes.ts` o desenho de cada peça. Texturas e reflexos são calculados na hora, sem imagens de terceiros. Uma peça nova usa o desenho da sua `forma`, e um módulo ou uma placa sem desenho próprio aparece com um genérico, sem arquivo adicional. As figuras da biblioteca e do carrossel são fotos desses modelos, feitas por `npm run figuras`. A montagem pode ser baixada em GLB.

**PCB, gabinete e simulação usam os mesmos modelos 3D.** `placa3d.ts` monta a placa de circuito com as peças do catálogo, e as abas PCB e Gabinete a compartilham. `vivo.ts` anima a montagem na aba Simulação.

**Os fios em 3D contornam as peças.** `rota.ts` guarda o espaço ocupado em cubos pequenos e escolhe, entre curvas candidatas, a de menor custo sem contato. `npm run e2e` confere por raio, em todos os projetos prontos, que nenhum fio atravessa uma peça.

**Os pulsos nos fios vêm da simulação.** `fluxos.ts` usa o nível, o PWM e o sentido de cada GPIO. A conversa de dados aparece só quando o simulador conta um novo acesso à peça (`acessos`).

**O tema claro ou escuro é aplicado antes da primeira pintura.** `public/tema.js` lê a escolha guardada no navegador ou a preferência do sistema. As cores ficam em `estilo.css`. Desenhos técnicos e documentos continuam em papel branco nos dois temas.

**A verificação calcula, não reconhece padrões.** Ela resolve a rede resistiva no pior caso. Regras, limites e o que fica de fora estão em [VERIFICACAO.md](VERIFICACAO.md).

**Construir é outra vista do mesmo circuito.** `AbaConstruir.tsx` não guarda nada próprio: usa `useLigacoes`, o mesmo da etapa Ligações, e reaproveita a protoboard, o diagrama, os materiais e a verificação. Projetos com ponte H e dois motores ganham o carrinho montado (`carro/cena.ts`).

**O celular da simulação abre a página que o programa serve.** O pedido vai da página para a tela por `postMessage`, dela para o Web Worker, e chega ao `WebServer` interpretado. A página fica em um quadro com `sandbox="allow-scripts"` e uma política que bloqueia qualquer rede: o HTML do estudante não alcança a sessão nem a internet.

**A simulação interpreta o programa.** Não há comportamento gravado por projeto: o texto em vigor é traduzido e executado sobre o circuito calculado, então toda edição tem efeito. O que não é suportado vira erro com a linha. Limites em [SIMULACAO.md](SIMULACAO.md).

**O compilador é do servidor e a USB pode ser do navegador.** Assim, um computador com o Arduino IDE atende o laboratório. As portas do servidor só respondem a pedidos do próprio computador.

**Preços não são estimados pelo sistema.** O usuário informa o que pesquisou, e o total mostra quantos itens ainda estão sem preço.

**O formato do projeto evolui sem perda.** Campos novos têm valor padrão, e projetos ou arquivos de versões anteriores são completados na leitura.

**O código é gerado sem IA.** `gerarCodigo` parte das redes: segue cada pino do componente até o GPIO, atravessando resistores e transistores, e preenche os modelos de código do catálogo. O que o dispositivo faz fica em regras ("se a umidade for menor que 35 %, ligar K1"). O mesmo projeto sempre gera o mesmo código.

**A edição manual nunca é sobrescrita nem ignorada.** Ao editar, o texto do usuário passa a valer em todo o sistema. Se as ligações ou regras mudarem depois, a tela avisa e mostra a diferença.

**A IA propõe e as regras validam.** O modelo devolve uma lista de operações, e não um projeto pronto. `aplicarProposta` recusa o que não existe no catálogo ou fere uma regra, e o usuário confere antes de aplicar. Os pinos, resistores e transistores são escolhidos por `ligarAutomaticamente`, e não pela IA. A leitura de texto sem IA usa o mesmo caminho.

**A IA é configurada no servidor.** A chave fica em variável de ambiente e nunca chega ao navegador. Autor e turma não são enviados ao modelo.

**Revisão otimista.** Toda gravação informa a revisão de origem. Se outra janela gravou antes, a API responde 409 e nada é sobrescrito.

**Documentos são blocos.** `gerarDocumento` devolve títulos, parágrafos, listas, tabelas e imagens. A tela, o PDF, o DOCX e o PPTX desenham os mesmos blocos, então não divergem. O projeto guarda só os textos que o usuário editou.

**Uma entrega é uma cópia.** O que o professor avalia não muda se o aluno continuar trabalhando. A rubrica é copiada para a avaliação pelo mesmo motivo.

**A demonstração troca só o servidor.** Todo pedido da interface passa por `chamar`, em `apps/web/src/dados/edicao.ts`. Na edição estática, quem responde é `apps/web/src/demo/servidor.ts`, com IndexedDB e as mesmas regras de revisão e lixeira. A edição instalada não contém esse código.

**Interface guiada pelas heurísticas de Nielsen.** O editor mostra se o trabalho está salvo e quais etapas estão feitas ou com erro, oferece desfazer e lixeira, e abre a ajuda da tela atual com a tecla `?`. As cores ficam em `apps/web/src/estilo.css`: azul para ações, amarelo só para avisos e seleção. O estado nunca depende só da cor.

**O nome antigo continua nos identificadores.** A plataforma se chamava Open Lab. As variáveis `OPENLAB_*`, os pacotes `@openlab/*`, o cookie e a extensão `.openlab.json` não mudaram, para que instalações e arquivos exportados continuem funcionando.

**Exclusão com lixeira.** O trabalho do aluno pode ser recuperado até a exclusão definitiva.

## Segurança

O servidor escuta apenas em `127.0.0.1` por padrão. Sem contas, quem acessa pode ver e alterar todos os projetos. A primeira conta, de professor administrador, fecha o acesso; fora do próprio computador, criá-la exige o código mostrado na janela do servidor.

- Senhas são guardadas com scrypt. As provisórias precisam ser trocadas no primeiro acesso, e tentativas repetidas são limitadas.
- A sessão fica em um cookie `HttpOnly`, `SameSite=Strict` e, em HTTPS, `Secure`. Expira após 12 horas sem uso.
- `rotasEscola.ts` confere o acesso em toda rota. Um projeto sem permissão responde 404, para não revelar que existe.
- O projeto de apoio e a avaliação em rascunho são retirados da resposta ao aluno, e não apenas escondidos na tela.
- `https.ts` cria uma autoridade certificadora própria, limitada a endereços da rede local. Quem tiver a chave em `dados/https` pode se passar pelo servidor.
- Alunos não podem instalar bibliotecas do Arduino.

O compilador recebe código de qualquer usuário. O servidor recusa construções que leriam arquivos dele e não passa as variáveis `OPENLAB_*` ao arduino-cli, mas isso não substitui o isolamento: em rede aberta, use `OPENLAB_ARDUINO_CLI=desligado`. Um proxy na frente do servidor precisa enviar `X-Forwarded-For`, para que as portas USB não fiquem disponíveis a outros computadores.
