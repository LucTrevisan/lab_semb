# API REST

Base: `/api`. Corpo e respostas em JSON. Erros têm o formato `{ "codigo": "...", "mensagem": "..." }`.

| Método e rota | Função |
|---|---|
| `GET /saude` | Estado do servidor e número de problemas no catálogo |
| `GET /catalogo` | Placas, componentes, projetos prontos e arquivos com problema |
| `GET /projetos` | Lista resumida. Com `?lixeira=1`, lista os excluídos |
| `POST /projetos` | Cria com `{ "nome" }` ou `{ "modeloId" }` |
| `POST /projetos/importar` | Cria a partir de um arquivo exportado |
| `GET /projetos/:id` | Projeto completo |
| `PUT /projetos/:id` | Grava `{ "revisao", "conteudo" }` |
| `POST /projetos/:id/duplicar` | Cria uma cópia |
| `GET /projetos/:id/exportar` | Baixa o arquivo `.openlab.json` |
| `DELETE /projetos/:id` | Move para a lixeira. Com `?definitivo=1`, apaga um projeto que já está nela |
| `POST /projetos/:id/restaurar` | Retira da lixeira |
| `GET /ia` | Informa se há IA, qual modelo, para onde vai o texto e se está disponível. Não devolve a chave |
| `POST /ia/proposta` | Recebe `{ "pedido", "conteudo" }` e devolve uma lista de operações. Não grava nada |
| `POST /ia/explicar` | Recebe `{ "trecho", "codigo" }` e devolve `{ "texto" }` |
| `GET /firmware` | Informa se há compilador, a versão, as bibliotecas e as placas com pacote instalado |
| `POST /firmware/compilar` | Recebe `{ "placaId", "arquivos" }` |
| `POST /firmware/bibliotecas` | Instala `{ "nomes" }`. Aceita só bibliotecas do catálogo |
| `GET /firmware/portas` | Portas seriais do servidor. Só no próprio computador |
| `GET /kicad` | Informa se há KiCad e a versão |
| `POST /kicad/conferir` | Recebe `{ "conteudo" }` e devolve os achados do ERC e do DRC |
| `POST /kicad/fabricacao` | Recebe `{ "conteudo" }` e devolve um ZIP com Gerbers e furação. Responde 409 se falta a revisão ou se a placa tem erros |
| `POST /firmware/gravar` | Recebe `{ "placaId", "arquivos", "porta" }`. Só no próprio computador |

## Contas e turmas

Sem contas criadas, as rotas acima respondem a qualquer um e as de turma respondem `409` com código `sem-contas`. Depois da primeira conta, tudo exige sessão, em um cookie: sem ela, `401` com código `sem-sessao`; com senha provisória, `403` com código `trocar-senha`. O que o usuário não pode ver responde `404`.

| Método e rota | Função |
|---|---|
| `GET /sessao` | Usuário atual e se há contas |
| `POST /sessao`, `DELETE /sessao` | Entra com `{ "login", "senha" }`; sai |
| `POST /sessao/senha` | Troca a própria senha |
| `POST /contas/primeira` | Cria o professor administrador. De outro computador, exige `codigo` |
| `GET`, `POST /contas/professores` | Lista e cria professores. Só administrador |
| `PUT`, `DELETE /contas/:id` | Altera ou exclui uma conta |
| `POST /contas/:id/senha` | Gera uma senha provisória |
| `GET`, `POST /turmas` | Lista e cria turmas |
| `GET`, `PUT`, `DELETE /turmas/:id` | Lê, altera ou exclui |
| `POST /turmas/:id/alunos`, `DELETE /turmas/:id/alunos/:aluno` | Inclui alunos e devolve as senhas provisórias; tira da turma |
| `PUT`, `DELETE /turmas/:id/projetos/:projeto` | Compartilha um projeto; desfaz |
| `GET /compartilhados` | Projetos compartilhados com o usuário |
| `POST /turmas/:id/atividades` | Cria com `{ "conteudo", "publicacao" }` |
| `GET`, `PUT`, `DELETE /atividades/:id` | Para o professor, inclui os trabalhos da turma; para o aluno, só o dele |
| `PUT /atividades/:id/equipes` | Define as equipes |
| `POST /atividades/:id/comecar` | Cria ou devolve o projeto do aluno ou da equipe |
| `GET /trabalhos/:id` | Trabalho, com as entregas |
| `POST /trabalhos/:id/entregas` | Entrega uma cópia do projeto |
| `GET /entregas/:id` | Conteúdo entregue |
| `PUT /entregas/:id/avaliacao` | Grava `{ "notas", "comentario", "publicada" }` |
| `GET`, `POST /biblioteca`; `GET`, `DELETE /biblioteca/:id` | Atividades reutilizáveis. Só professores |

Os formatos de atividade e rubrica estão em `packages/core/src/atividade.ts` e `documentacao.ts`.

As rotas de IA respondem `503` se ela estiver desligada, `429` com três pedidos em andamento e `502` se o serviço falhar.

## Tarefas do compilador

Compilar, instalar e gravar respondem em `application/x-ndjson`, um objeto por linha: `{ "tipo": "fila", "antes" }`, `{ "tipo": "saida", "texto" }` e, por último, `{ "tipo": "fim", "resultado" }` ou `{ "tipo": "erro", "mensagem" }`. Um programa com erros termina em `fim`, com `resultado.ok` falso e a lista em `resultado.erros`. Fechar a conexão cancela a tarefa. Sem arduino-cli, a resposta é `503`; com a fila cheia, `429`; pedido de porta USB vindo de outro computador, `403`.

## Gravação

Envie em `revisao` o número recebido na última leitura. Se o projeto mudou desde então, a resposta é `409` e nada é gravado. Leia o projeto de novo antes de repetir.

## Formato do projeto

Definido em `packages/core/src/projeto.ts`. O arquivo exportado contém `formato`, `versaoEsquema` e `conteudo`. A versão atual é a 6; arquivos das versões 1 a 5 também são aceitos.

| Campo de `conteudo` | Uso |
|---|---|
| `ligacoes` | Pares de pontas `{ "item", "pino" }`. `item` é o id da peça ou `placa`. `sinal` e `cor` são `null` quando automáticos |
| `posicoes` | Posição de cada elemento no diagrama |
| `materiais` | Quantidades, preços em centavos e itens incluídos à mão |
| `logica` | Intervalo de leitura, regras, MQTT e página de controle (`pagina.rede`, ou `null`) |
| `codigo` | Comentários didáticos, código editado à mão (`manual`) e versões guardadas |
| `encaixes` | Furos escolhidos na protoboard, por id de peça: `{ "l", "c" }`, linha e coluna. Quem não consta é encaixado automaticamente |
| `documentacao` | Textos editados, rubrica (`null` para a sugerida) e resultado do teste de cada requisito |
| `revisao` | Revisão humana do circuito, ou `null`. Vale só enquanto `assinatura` corresponder ao circuito |

O código gerado não é gravado: `codigoAtual`, em `packages/core/src/codigo.ts`, calcula o programa em vigor. Se o usuário editou, vale o texto de `manual`. Todo módulo que precise do código deve usar essa função.

A verificação também não é gravada nem calculada pela API: use `verificar`, em `packages/core/src/verificacao.ts`. A API aceita um projeto com erros elétricos, para que ele possa ser salvo pela metade.

Quem envia um projeto sem esses campos grava-os vazios: devolva sempre o conteúdo completo que recebeu.

Dados inválidos recebem `400`, com a lista de campos incorretos em `mensagem`.
