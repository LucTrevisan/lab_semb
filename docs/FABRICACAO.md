# Fabricação: placa de circuito e gabinete

## Placa de circuito

A placa sai das redes do projeto. O lab_IoT não cria nem remove ligações: cada rede da placa tem exatamente os pinos da rede do editor, e um teste compara as duas em todos os projetos prontos.

1. A verificação elétrica não pode ter erros.
2. As peças são posicionadas e as trilhas, traçadas automaticamente. Arraste ou gire uma peça, e as trilhas são refeitas.
3. Uma conferência separada do traçado mede folgas, ligações, bordas, furos e sobreposição de peças. O que ficou sem trilha aparece em vermelho.
4. O projeto do KiCad pode ser baixado: esquema, placa e bibliotecas próprias, no formato do KiCad 8.
5. Com o KiCad no servidor, os botões da tela executam o ERC e o DRC dele. Os Gerbers exigem circuito revisado por uma pessoa e nenhum erro nas conferências.

### Como as peças vão para a placa

| Peça | Na placa |
|---|---|
| Controladora | Dois soquetes fêmea. No Uno, a placa encaixa por cima dele, como um shield |
| Resistor, LED, botão, sensor com pinos em linha | Furos para solda |
| Motor, bateria, relé, sonda e outras que ficam fora | Barra de pinos ou borne de parafuso, só com os pinos usados |
| OLED, LCD e ultrassom | Por fios, para ficarem na tampa. O OLED e o ultrassom podem ser passados para a placa |

Antes de fabricar, meça a distância entre as fileiras da controladora e confira a ordem dos pinos dos módulos: os dois mudam conforme o fabricante.

### Uma ou duas faces

Com duas faces, todos os projetos prontos fecham sozinhos. Com uma, para corrosão ou fresagem na escola, 9 dos 14 ficam com trechos sem trilha no traçado automático: mova as peças ou complete no KiCad com fios de ponte.

### KiCad no servidor

Instale o [KiCad](https://www.kicad.org/download/) 8 ou mais novo no computador do servidor e reinicie o lab_IoT. Se ele não for encontrado, informe o caminho do `kicad-cli` em `OPENLAB_KICAD_CLI`. O servidor gera os arquivos a partir do projeto e não aceita arquivos do KiCad enviados. As configurações ficam em `dados/kicad`, sem mexer nas do usuário.

## Gabinete

A caixa é calculada em volta da placa de circuito ou da protoboard, com base, tampa, postes para parafusos, aberturas para o USB e os fios, janelas para as peças da tampa, ventilação e identificação gravada.

- O sólido é calculado no navegador pelo Manifold. O STL sai fechado e em milímetros.
- Os arquivos `.scad` descrevem a mesma peça para edição no [OpenSCAD](https://openscad.org).
- A base já sai com o fundo na mesa e a tampa, virada. A tela informa se cabem nas impressoras Bambu Lab e em mesas de 220 mm.
- As peças presas na tampa ficam em molduras e precisam de cola quente ou fita dupla face.

As medidas das peças são as do catálogo. Meça as suas antes de imprimir, principalmente o visor, o sensor de presença e o ultrassom.

## Conferir em massa

| Comando | O que faz |
|---|---|
| `npm run kicad` | Passa todos os projetos prontos pelo ERC, pelo DRC e pela exportação de Gerber |
| `npm run gabinetes` | Gera todos os gabinetes e procura colisões, partes soltas e STL aberto. Com `OPENLAB_OPENSCAD`, compara o volume com o do OpenSCAD, o que demora |

As duas verificações não substituem a bancada: nenhuma placa foi fabricada e nenhum gabinete foi impresso até agora.
