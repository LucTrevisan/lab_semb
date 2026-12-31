# Conduzir uma atividade

Guia para o professor. Nada aqui usa internet ou serviço externo.

## Preparar o servidor

1. No computador que será o servidor, execute `npm run build` e depois `npm run laboratorio`. A janela mostra os endereços para os alunos, como `https://192.168.0.10:8443`.
2. No firewall, permita as portas 8443 e 8080 na rede privada.
3. No próprio servidor, abra http://localhost:8080, entre em **Turmas** e crie a conta de professor. Ela passa a ser dona dos projetos que já existiam, e o acesso sem senha termina. Para criar de outro computador, use o código mostrado na janela.
4. Em cada computador dos alunos, abra `http://IP-DO-SERVIDOR:8080/openlab.crt` e instale o certificado em "Autoridades de Certificação Raiz Confiáveis". Sem isso o navegador mostra um aviso de segurança. O certificado só vale para endereços da rede local. A chave fica em `dados/https`: não a copie para outros lugares.

O HTTPS protege as senhas e é exigido pelo navegador para gravar placas por USB a partir do computador do aluno.

## Turma e alunos

Em **Turmas**, crie a turma e cole a lista de nomes, um por linha. O lab_IoT cria os usuários e as senhas provisórias, que podem ser impressas. Cada aluno escolhe a própria senha no primeiro acesso. Se alguém esquecer, use **Nova senha**.

Se o professor administrador esquecer a senha, execute no servidor `npm run senha -- USUARIO`.

## Atividade

1. Na turma, use **Nova atividade**. Comece em branco, de um projeto pronto, de um projeto seu ou da biblioteca.
2. Revise os textos e a rubrica. Eles são sugestões montadas por modelos de texto a partir do projeto, sem IA.
3. Escolha se os alunos começam com um projeto vazio ou com uma cópia do projeto de apoio. O projeto de apoio só é mostrado aos alunos nesse segundo caso.
4. Defina individual ou em equipe, o prazo e publique. Em equipe, sorteie ou monte os grupos na página da atividade.

Durante a aula, a página da atividade mostra a situação de cada aluno, os erros do circuito e do código e os erros mais comuns da turma. **Ver projeto** abre o trabalho sem poder alterá-lo.

Cada entrega é uma cópia do projeto naquele momento. O aluno pode entregar de novo, e todas ficam guardadas.

## Avaliação

Em **Avaliar**, escolha um nível por critério. A nota vai de 0 a 10: média dos níveis (0, 4, 7 e 10) com o peso de cada critério. O rascunho não aparece para o aluno. **Comparar versões** mostra as diferenças entre entregas, o ponto de partida e o projeto de apoio.

A rubrica usada fica guardada com a avaliação: mudar a atividade depois não altera notas já dadas. **Exportar resultados** gera um CSV para planilha, somente com as avaliações enviadas.

## Documentos

Na etapa **Documentação** de um projeto há plano de atividade, roteiro de montagem, atividade para os alunos, avaliação e relatório técnico. Todos podem ser baixados em PDF e DOCX, e alguns em PPTX e CSV. Um texto editado deixa de acompanhar as mudanças do projeto; **Voltar ao texto gerado** desfaz isso.

## Quem vê o quê

| | Professor dono da turma | Aluno | Outros professores |
|---|---|---|---|
| Projetos próprios | Edita | Edita | Edita |
| Projeto de atividade | Vê | Edita o seu ou o da equipe | Não vê |
| Projeto compartilhado com a turma | Edita, se for seu | Vê e copia | Não vê |
| Avaliação | Edita | Vê a sua, depois de enviada | Não vê |
| Biblioteca | Usa e inclui | Não vê | Usa e inclui |

Os dados dos alunos (nome, usuário, projetos e notas) ficam só no servidor, em `dados`. Faça cópias dessa pasta e trate-a como informação pessoal.
