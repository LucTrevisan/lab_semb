# Lab IoT

Plataforma educacional livre para projetar dispositivos de eletrônica, IoT e robótica. Gratuita, sem assinatura e sem limite de projetos. Funciona em rede local, sem internet.

**Situação: as sete fases do [plano](docs/PLANO.md) estão concluídas.** Funcionam o cadastro de projetos, as bibliotecas de placas e componentes, o editor de ligações com esquemático e diagrama de blocos, a lista de materiais, o código Arduino, a montagem por texto, as vistas de protoboard e 3D com passo a passo, a verificação elétrica, a simulação, a compilação, a gravação por USB, a placa de circuito com KiCad e Gerber, o gabinete para impressão 3D, os documentos em PDF, DOCX e PPTX e as turmas, com atividades, entregas e rubricas. Nada foi testado em bancada ainda: veja os riscos no plano.

## Instalar

Requer [Node.js 24](https://nodejs.org) ou mais recente. A internet só é necessária durante a instalação.

```
npm ci
npm run build
npm start
```

Abra http://localhost:8080.

### Instalar no servidor da escola, com Docker

```
git clone https://github.com/LucTrevisan/lab_semb.git
cd lab_semb
cp .env.example .env
```

Ajuste o `.env`, principalmente `OPENLAB_ENDERECOS` com o IP do servidor, e execute:

```
docker compose up -d --build
docker compose logs openlab
```

O registro mostra o código para criar a primeira conta de professor. Abra `https://IP-DO-SERVIDOR:8443`, entre em **Turmas** e crie a conta logo: até lá, qualquer pessoa da rede vê os projetos. Depois instale o certificado nos computadores dos alunos ([conduzir uma atividade](docs/ENSINO.md)).

- **Portas:** 8443 para uso e 8080 para baixar o certificado.
- **Atualizar:** faça a cópia de segurança, depois `git pull` e `docker compose up -d --build`. Os dados continuam no volume.
- **Cópia de segurança:** `docker compose stop`, `docker compose cp openlab:/app/dados ./copia-dados` e `docker compose start`.
- **Senha esquecida:** `docker compose exec openlab node scripts/redefinir-senha.ts USUARIO`.
- **Não inclui** o arduino-cli nem o KiCad: compilar, executar firmware e gerar Gerbers ficam desligados.

Se o `hostname` do `docker-compose.yml` mudar, o certificado precisa ser instalado de novo.

### Usar na rede do laboratório

```
npm run laboratorio
```

Abre o servidor para a rede com HTTPS e mostra o endereço dos alunos. Permita as portas 8443 e 8080 no firewall. Depois crie a conta de professor em **Turmas**: enquanto não houver contas, quem acessar o endereço pode ver, alterar e excluir todos os projetos. O passo a passo, com a instalação do certificado, está em [conduzir uma atividade](docs/ENSINO.md).

Quem usa o Lab IoT sozinho não precisa de conta.

| Variável | Padrão | Uso |
|---|---|---|
| `HOST` | `127.0.0.1` | Endereço em que o servidor escuta |
| `PORT` | `8080` | Porta sem HTTPS |
| `HTTPS` | desligado | `1` liga o HTTPS. O `npm run laboratorio` já liga |
| `PORT_HTTPS` | `8443` | Porta com HTTPS |
| `OPENLAB_HTTPS` | `dados/https` | Certificados criados pelo servidor |
| `OPENLAB_ENDERECOS` | IPs do computador | IPs privados ou nomes terminados em `.local` a mais para o certificado, separados por vírgula |
| `OPENLAB_BANCO` | `dados/openlab.sqlite` | Projetos, contas, turmas e entregas |
| `OPENLAB_CATALOGO` | `catalogo` | Pasta de placas e componentes |
| `OPENLAB_ARDUINO_CLI` | procura sozinho | Caminho do arduino-cli, ou `desligado` |
| `OPENLAB_FIRMWARE` | `dados/firmware` | Bibliotecas e arquivos de compilação |
| `OPENLAB_KICAD_CLI` | procura sozinho | Caminho do kicad-cli |
| `OPENLAB_KICAD` | `dados/kicad` | Configuração e arquivos temporários do KiCad |

### Compilar e gravar (opcional)

Instale o [Arduino IDE 2](https://www.arduino.cc/en/software) ou o arduino-cli no computador do servidor, com o pacote de cada placa. O Lab IoT o encontra ao iniciar. Sem ele, a simulação comportamental e o restante continuam funcionando. A imagem Docker não inclui o arduino-cli. Detalhes em [simulação, compilação e gravação](docs/SIMULACAO.md).

### Fabricar placas (opcional)

Instale o [KiCad](https://www.kicad.org/download/) 8 ou mais novo no computador do servidor para conferir a placa e gerar os Gerbers pela tela. Sem ele, o projeto do KiCad pode ser baixado e aberto em outro computador. O gabinete e o STL não dependem de programas externos. A imagem Docker não inclui o KiCad. Detalhes em [fabricação](docs/FABRICACAO.md).

### IA (opcional)

Tudo funciona sem IA. Com ela, é possível descrever o dispositivo ou pedir mudanças em linguagem livre e conferir a proposta antes de aplicar.

```
# Modelo local, com o Ollama instalado
$env:OPENLAB_IA="ollama"; $env:OPENLAB_IA_MODELO="NOME_DO_MODELO"; npm start
```

| Variável | Uso |
|---|---|
| `OPENLAB_IA` | `ollama` ou `openai` (qualquer API no formato `/chat/completions`). Vazia, a IA fica desligada |
| `OPENLAB_IA_MODELO` | Nome do modelo |
| `OPENLAB_IA_URL` | Endereço. No Ollama, o padrão é `http://127.0.0.1:11434`. Na API, inclua o caminho, como `https://servidor/v1` |
| `OPENLAB_IA_CHAVE` | Chave da API, se houver. Fica só no servidor |

Com uma API externa, o pedido, os dados técnicos do projeto e os trechos de código a explicar saem da escola. Autor e turma não são enviados, mas não escreva dados pessoais no pedido. O custo da API é de quem a contratar.

### Cópia de segurança

Pare o servidor e copie a pasta `dados`. Quando uma versão nova muda o formato do banco, o servidor guarda antes uma cópia ao lado dele, com final `.antes-da-versao-N`. Cada projeto também pode ser exportado pela interface.

## Demonstração no GitHub Pages

`npm run build:demo` gera em `apps/web/dist-demo` um site estático, sem servidor. Os projetos ficam no navegador do visitante. Não há turmas, compilação, KiCad nem IA, e a página Sobre explica isso. O endereço da subpasta fica em `apps/web/.env.demo`.

A publicação é feita por `.github/workflows/pages.yml` a cada envio para `main`. Antes da primeira vez, em **Settings > Pages > Source**, escolha **GitHub Actions**.

## Desenvolver

| Comando | O que faz |
|---|---|
| `npm run dev` | API e interface com recarga automática, em http://localhost:5173 |
| `npm test` | Testes do modelo, das ligações, da protoboard, da verificação elétrica, do simulador, da compilação, da placa de circuito, do gabinete, dos documentos, das turmas, do HTTPS, da API e da gravação automática |
| `npm run e2e` | Testes no navegador. Requer Chrome e `npm run build` |
| `npm run e2e:demo` | Testes da demonstração. Requer Chrome e `npm run build:demo` |
| `npm run typecheck` | Verificação de tipos |
| `npm run laboratorio` | Abre para a rede local, com HTTPS |
| `npm run senha -- USUARIO` | Cria uma senha provisória |
| `npm run modelos` | Regrava os projetos prontos |
| `npm run kicad` | Confere as placas dos projetos prontos no KiCad |
| `npm run gabinetes` | Confere os gabinetes dos projetos prontos |
| `npm run figuras` | Refaz as fotos da biblioteca e dos projetos prontos a partir dos modelos 3D. Requer Chrome |
| `npm run links` | Confere os links de datasheet. Requer internet |
| `npm run licencas` | Atualiza e valida as licenças de terceiros |

Leia [conduzir uma atividade](docs/ENSINO.md), a [arquitetura](docs/ARQUITETURA.md), a [API](docs/API.md), a [verificação elétrica](docs/VERIFICACAO.md), a [simulação](docs/SIMULACAO.md), a [fabricação](docs/FABRICACAO.md) e [como incluir placas e componentes](docs/CATALOGO.md).

## Segurança elétrica

Os dados do catálogo são material de apoio. A verificação automática encontra problemas comuns, mas não garante que o circuito é seguro. Confira o datasheet da peça que está na bancada e peça a revisão do professor antes de energizar qualquer circuito.

## Licença

[AGPL-3.0](LICENSE). Bibliotecas usadas: [licenças de terceiros](docs/LICENCAS-TERCEIROS.md).
