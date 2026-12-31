import type { Categoria, Componente } from './catalogo.ts';
import { codigoAtual, type CodigoAtual } from './codigo.ts';
import { linhasDe, NIVEIS_RUBRICA, SITUACOES_TESTE, TEXTOS, type ChaveTexto, type Rubrica } from './documentacao.ts';
import { calcularRedes, detalharLigacoes, nomePonta, NOMES_SINAL, type BaseCatalogo } from './ligacoes.ts';
import { descreverRegra } from './logica.ts';
import { listarMateriais } from './materiais.ts';
import type { ConteudoProjeto } from './projeto.ts';
import { montarProtoboard, passosMontagem } from './protoboard.ts';
import { AVISO_VERIFICACAO, verificar } from './verificacao.ts';

export type IdImagem = '3d' | 'protoboard' | 'esquematico';
export type BlocoDocumento =
  | { t: 'p'; texto: string } | { t: 'aviso'; texto: string } | { t: 'sub'; texto: string }
  | { t: 'lista'; itens: string[]; ordenada?: boolean }
  | { t: 'tabela'; colunas: string[]; linhas: string[][]; larguras: number[] }
  | { t: 'codigo'; arquivo: string; texto: string }
  | { t: 'imagem'; id: IdImagem; legenda: string };
export interface Secao { titulo: string; /** Texto que pode ser reescrito. */ chave?: ChaveTexto; blocos: BlocoDocumento[] }
export interface Documento { id: IdDocumento; titulo: string; projeto: string; dados: [string, string][]; secoes: Secao[] }

export const DOCUMENTOS = {
  plano: { nome: 'Plano de atividade', para: 'Para o professor planejar a aula.', slides: true },
  roteiro: { nome: 'Roteiro de montagem', para: 'Passo a passo para montar e testar o protótipo.', slides: true },
  atividade: { nome: 'Atividade para os alunos', para: 'O desafio, sem a solução.', slides: true },
  avaliacao: { nome: 'Avaliação', para: 'Rubrica com critérios, pesos e níveis.', slides: false },
  relatorio: { nome: 'Relatório técnico', para: 'O que foi feito, testado e concluído.', slides: true },
} as const;
export type IdDocumento = keyof typeof DOCUMENTOS;

const minusculo = (s: string) => (s ? s[0]!.toLowerCase() + s.slice(1) : s);
const maiusculo = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);
const juntar = (x: string[]) => (x.length < 2 ? x.join('') : `${x.slice(0, -1).join(', ')} e ${x.at(-1)}`);

function analisar(c: ConteudoProjeto, cat: BaseCatalogo) {
  const placa = cat.placas.find((p) => p.id === c.placaId) ?? null;
  const pecas = [...new Set(c.itens.map((i) => i.componenteId))].flatMap((id) => cat.componentes.find((x) => x.id === id) ?? []);
  const de = (...k: Categoria[]) => pecas.filter((p: Componente) => k.includes(p.categoria)).map((p) => p.nome);
  return { placa, pecas, sensores: de('sensor', 'entrada'), saidas: de('atuador', 'display'), motor: pecas.some((p) => /motor|servo|bomba|ponte h|relé/i.test(p.nome)), bateria: pecas.some((p) => p.categoria === 'alimentacao') };
}

/** Rubrica inicial com os critérios do curso: circuito, funcionamento, programação, organização, documentação e equipe. */
export function rubricaPadrao(c: ConteudoProjeto): Rubrica {
  const n = c.ideia.requisitos.length, metade = n > 1 ? `Pelo menos metade dos ${n} requisitos funciona.` : 'Funciona só em parte.';
  return [
    { id: 'circuito', nome: 'Circuito elétrico', peso: 25, niveis: ['Há curto, polaridade trocada ou ligação que danifica peças.', 'Liga, mas há ligações erradas ou sem proteção.', 'Ligações corretas, sem erros na verificação e com GND comum.', 'Correto e justificado com dados do datasheet.'] },
    { id: 'funcionamento', nome: 'Funcionamento do protótipo', peso: 25, niveis: ['Não funciona.', metade, 'Todos os requisitos funcionam no teste.', 'Funciona também em situações de falha, como sensor desligado.'] },
    { id: 'programacao', nome: 'Programação', peso: 20, niveis: ['O programa não compila.', 'Compila, mas a lógica está incompleta.', 'Compila, atende à lógica pedida e o aluno explica o que faz.', 'Organizado em funções, comentado e melhorado pelo aluno.'] },
    { id: 'organizacao', nome: 'Organização e segurança', peso: 10, niveis: ['Bancada desorganizada ou uso inseguro.', 'Precisou de lembretes sobre organização ou segurança.', 'Bancada organizada, fios identificados e conferência antes de energizar.', 'Ajuda a manter a segurança do grupo e do laboratório.'] },
    { id: 'documentacao', nome: 'Documentação', peso: 10, niveis: ['Não entregou.', 'Faltam partes do relatório.', 'Relatório completo, com testes registrados.', 'Completo, com análise dos resultados e propostas de melhoria.'] },
    { id: 'equipe', nome: 'Trabalho em equipe', peso: 10, niveis: ['Não participou.', 'Participou pouco ou sem dividir tarefas.', 'Dividiu tarefas e cumpriu a sua parte.', 'Apoiou os colegas e ajudou a resolver problemas.'] },
  ];
}
export const rubricaDe = (c: ConteudoProjeto): Rubrica => c.documentacao.rubrica ?? rubricaPadrao(c);

/** Textos montados por regras fixas a partir dos dados do projeto. O que só a pessoa pode saber fica vazio. */
export function textosGerados(c: ConteudoProjeto, cat: BaseCatalogo): Record<ChaveTexto, string> {
  const a = analisar(c, cat), req = c.ideia.requisitos.map((r) => r.texto), descricao = c.ideia.descricao.trim();
  const placa = a.placa?.nome ?? 'placa controladora';
  const minutos = Math.ceil((40 + c.itens.length * 4 + c.ligacoes.length * 2.5 + c.logica.regras.length * 8 + req.length * 6) / 50) * 50;
  const regras = c.logica.regras.map((r) => maiusculo(descreverRegra(c, cat.componentes, r)));
  const testados = c.ideia.requisitos.flatMap((r) => c.documentacao.testes[r.id]?.situacao ?? []), quantos = (s: string) => testados.filter((x) => x === s).length;
  const linhas = (x: (string | false | null | undefined)[]) => x.filter(Boolean).join('\n');
  return {
    objetivos: linhas([
      `Interpretar o esquema elétrico e montar o circuito com ${placa}`, a.sensores.length > 0 && `Ler e interpretar os dados de ${juntar(a.sensores.slice(0, 4))}`,
      a.saidas.length > 0 && `Acionar ${juntar(a.saidas.slice(0, 4))} pelo programa`, regras.length > 0 && 'Relacionar condições e ações em um programa com estruturas de decisão', 'Testar o protótipo e registrar os resultados',
    ]),
    competencias: linhas([
      'Montar circuitos eletrônicos em protoboard a partir de diagramas', 'Programar microcontroladores em linguagem C++ para Arduino', 'Usar o multímetro para conferir continuidade e tensão',
      a.motor && 'Acionar cargas com alimentação separada e GND comum', c.logica.mqtt && 'Integrar dispositivos em rede com o protocolo MQTT', c.logica.pagina && 'Servir uma página web pela placa e tratar pedidos HTTP', 'Consultar datasheets e documentação técnica', 'Trabalhar em equipe, com organização e segurança',
    ]),
    tempo: `${minutos} minutos, o equivalente a ${minutos / 50} ${minutos === 50 ? 'aula' : 'aulas'} de 50 minutos. Estimativa calculada pelo número de peças, ligações e requisitos. Ajuste para a sua turma.`,
    procedimentos: linhas(['Apresentar o problema e levantar o que os alunos já sabem', 'Ler os requisitos e discutir como cada um será testado', 'Conferir os materiais e identificar as peças', 'Analisar o esquema elétrico e montar o circuito sem alimentação', 'Conferir as ligações com o multímetro e pedir a revisão do professor', 'Compilar e gravar o programa', 'Testar cada requisito e registrar o resultado', 'Apresentar o protótipo e discutir melhorias']),
    seguranca: linhas([
      'Monte e altere o circuito sempre sem alimentação', 'Confira a polaridade de LEDs, capacitores e módulos', 'Antes de energizar, confirme com o multímetro que não há curto entre + e −', 'Desligue ao notar cheiro, calor ou fumaça',
      a.motor && 'Não alimente motores, servos ou relés pelos pinos da placa', a.bateria && 'Não deixe terminais de bateria ou fonte encostarem entre si', a.placa && a.placa.tensaoLogica < 5 && !a.placa.toleraEntrada5V && `Não aplique 5 V nos pinos de sinal: ${placa} trabalha em ${a.placa.tensaoLogica.toLocaleString('pt-BR')} V`,
      'Não ligue este projeto à rede elétrica sem um profissional qualificado',
    ]),
    testes: linhas(['Com a alimentação desligada, compare cada ligação com a tabela', 'Meça a continuidade entre + e −: não pode haver curto', 'Ligue o USB e meça a tensão entre a alimentação e o GND', 'Grave o programa e abra o monitor serial', ...req.map((r) => `Teste: ${minusculo(r)}`)]),
    contextualizacao: descricao,
    situacao: `Sua equipe foi chamada para projetar e montar um protótipo de "${c.nome}". O protótipo precisa funcionar na bancada, ser documentado e poder ser repetido por outra equipe.`,
    desafio: `Projete, monte, programe e teste um dispositivo que atenda aos requisitos abaixo${a.placa ? `, usando ${placa} como controlador` : ''}.`,
    requisitos: req.join('\n'),
    restricoes: linhas([a.placa && `Usar ${placa}`, 'Usar somente os materiais disponíveis no laboratório', 'Montar em protoboard, sem solda', 'Energizar só depois da revisão do professor']),
    entregaveis: linhas(['Projeto no Lab IoT, com ligações sem erros na verificação', 'Código que compila e atende aos requisitos', 'Protótipo montado e funcionando', 'Relatório técnico com o resultado dos testes']),
    introducao: descricao,
    funcionamento: regras.length ? `O programa lê as entradas a cada ${(c.logica.intervaloMs / 1000).toLocaleString('pt-BR')} s e segue estas regras:\n${regras.map((r) => `${r}.`).join('\n')}${c.logica.mqtt ? '\nOs dados também são enviados por MQTT.' : ''}${c.logica.pagina ? '\nA placa cria uma rede Wi-Fi e serve uma página de controle para o celular.' : ''}` : '',
    resultados: testados.length ? `Dos ${req.length} requisitos, ${testados.length} ${testados.length === 1 ? 'foi testado' : 'foram testados'}: ${quantos('sim')} ${quantos('sim') === 1 ? 'atende' : 'atendem'}, ${quantos('parcial')} em parte e ${quantos('nao')} não ${quantos('nao') === 1 ? 'atende' : 'atendem'}.` : '',
    conclusao: '',
  };
}

const FALTA: Partial<Record<ChaveTexto, string>> = {
  contextualizacao: 'Falta descrever a ideia do projeto na etapa Ideia.', introducao: 'Falta descrever a ideia do projeto na etapa Ideia.', requisitos: 'Falta escrever os requisitos na etapa Ideia.',
  funcionamento: 'A preencher: explique como o dispositivo funciona.', resultados: 'A preencher depois dos testes.', conclusao: 'A preencher pela equipe: o que foi aprendido, o que não funcionou e o que pode melhorar.',
};
export const textoVazio = (k: ChaveTexto) => FALTA[k] ?? 'A preencher.';
export function blocosDoTexto(k: ChaveTexto, texto: string, ordenada = false): BlocoDocumento[] {
  const l = linhasDe(texto);
  if (!l.length) return [{ t: 'p', texto: textoVazio(k) }];
  return TEXTOS[k].tipo === 'lista' ? [{ t: 'lista', itens: l, ...(ordenada && { ordenada }) }] : l.map((x) => ({ t: 'p', texto: x }));
}
export const tabelaRubrica = (r: Rubrica): BlocoDocumento => ({ t: 'tabela', colunas: ['Critério', 'Peso', ...NIVEIS_RUBRICA.map((n) => `${n.nome} (${(n.fator * 10).toLocaleString('pt-BR')})`)], linhas: r.map((c) => [c.nome, String(c.peso), ...c.niveis]), larguras: [18, 7, 18, 19, 19, 19] });

export function gerarDocumento(id: IdDocumento, c: ConteudoProjeto, cat: BaseCatalogo): Documento {
  const gerados = textosGerados(c, cat), textos = { ...gerados, ...c.documentacao.textos };
  const texto = (k: ChaveTexto, ordenada?: boolean): Secao => ({ titulo: TEXTOS[k].nome, chave: k, blocos: blocosDoTexto(k, textos[k], ordenada) });
  const materiais = (): Secao => { const l = listarMateriais(c, cat).filter((x) => x.quantidade > 0); return { titulo: id === 'relatorio' ? 'Componentes' : 'Materiais necessários', blocos: l.length ? [{ t: 'tabela', colunas: ['Qtd.', 'Material', 'Especificação', 'Referências'], linhas: l.map((x) => [String(x.quantidade), x.descricao, x.especificacao, x.refs.join(', ')]), larguras: [8, 38, 32, 22] }] : [{ t: 'p', texto: 'Nenhuma peça escolhida.' }] }; };
  const temCircuito = !!c.placaId && c.ligacoes.length > 0, m = temCircuito ? montarProtoboard(c, cat) : null;
  const esquema: BlocoDocumento[] = temCircuito ? [{ t: 'imagem', id: 'esquematico', legenda: 'Esquema elétrico' }] : [{ t: 'p', texto: 'O projeto ainda não tem ligações.' }];
  const ligacoes = (): Secao => ({ titulo: 'Ligações', blocos: temCircuito ? [{ t: 'tabela', colunas: ['De', 'Para', 'Sinal', 'Fio'], linhas: detalharLigacoes(c, calcularRedes(c, cat)).map((d) => [nomePonta(c, cat, d.ligacao.de), nomePonta(c, cat, d.ligacao.para), NOMES_SINAL[d.sinal], maiusculo(d.cor)]), larguras: [30, 30, 22, 18] }] : esquema });
  const rubrica: Secao = { titulo: 'Critérios de avaliação', blocos: [tabelaRubrica(rubricaDe(c)), { t: 'p', texto: 'Nota de 0 a 10: média dos níveis, considerando o peso de cada critério.' }] };
  const v = verificar(c, cat);

  const secoes = (): Secao[] => {
    switch (id) {
      case 'plano': return [texto('objetivos'), texto('competencias'), materiais(), texto('tempo'), texto('procedimentos', true), rubrica];
      case 'atividade': return [texto('contextualizacao'), texto('situacao'), texto('desafio'), texto('requisitos', true), texto('restricoes'), texto('entregaveis')];
      case 'avaliacao': return [rubrica, { titulo: 'Registro da avaliação', blocos: [{ t: 'tabela', colunas: ['Aluno ou equipe', ...rubricaDe(c).map((x) => x.nome), 'Nota'], linhas: Array.from({ length: 8 }, () => ['', ...rubricaDe(c).map(() => ''), '']), larguras: [22, ...rubricaDe(c).map(() => 68 / rubricaDe(c).length), 10] }] }];
      case 'roteiro': return [
        texto('seguranca'), materiais(),
        { titulo: 'Imagens e diagramas', blocos: m?.ok ? [{ t: 'imagem', id: '3d', legenda: 'Montagem completa' }, { t: 'imagem', id: 'protoboard', legenda: 'Ligações na protoboard' }, ...esquema] : [...esquema, ...(m ? [{ t: 'p' as const, texto: m.motivo }] : [])] },
        { titulo: 'Etapas de montagem', blocos: m?.ok ? passosMontagem(m.montagem).flatMap((p, i): BlocoDocumento[] => [{ t: 'sub', texto: `${i + 1}. ${p.titulo}` }, { t: 'lista', itens: p.detalhes }]) : [{ t: 'p', texto: 'As etapas aparecem quando a placa e as ligações estão definidas.' }] },
        ligacoes(), texto('testes', true),
        { titulo: 'Verificação automática', blocos: [{ t: 'p', texto: v.situacao === 'sem-circuito' ? 'Ainda não há circuito para verificar.' : `${v.erros} ${v.erros === 1 ? 'erro' : 'erros'} e ${v.alertas} ${v.alertas === 1 ? 'alerta' : 'alertas'}. ${v.situacao === 'revisado' ? `Circuito revisado por ${c.revisao!.responsavel}.` : 'O circuito ainda não foi revisado por uma pessoa.'}` }, ...v.achados.filter((x) => x.nivel === 'erro').map((x): BlocoDocumento => ({ t: 'aviso', texto: `${x.descricao} ${x.correcao}` })), { t: 'aviso', texto: AVISO_VERIFICACAO }] },
      ];
      case 'relatorio': {
        const atual: CodigoAtual | null = c.placaId ? codigoAtual(c, cat) : null;
        return [
          texto('introducao'), texto('objetivos'), materiais(),
          { titulo: 'Esquema elétrico', blocos: esquema }, ligacoes(), texto('funcionamento'),
          { titulo: 'Código-fonte', blocos: atual?.arquivos.length ? atual.arquivos.map((x) => ({ t: 'codigo', arquivo: x.nome, texto: x.texto })) : [{ t: 'p', texto: 'Escolha a placa para gerar o código.' }] },
          { titulo: 'Testes', blocos: c.ideia.requisitos.length ? [{ t: 'tabela', colunas: ['Requisito', 'Resultado', 'Observação'], linhas: c.ideia.requisitos.map((r) => { const t = c.documentacao.testes[r.id]; return [r.texto, t?.situacao ? SITUACOES_TESTE[t.situacao] : 'Não testado', t?.observacao ?? '']; }), larguras: [48, 18, 34] }] : [{ t: 'p', texto: textoVazio('requisitos') }] },
          texto('resultados'), texto('conclusao'),
        ];
      }
    }
  };
  const dados: [string, string][] = [];
  if (id !== 'atividade' && id !== 'plano' && id !== 'avaliacao' && c.autor) dados.push(['Autor ou equipe', c.autor]);
  if (c.turma) dados.push(['Turma', c.turma]);
  const placa = cat.placas.find((p) => p.id === c.placaId);
  if (placa) dados.push(['Placa', placa.nome]);
  return { id, titulo: DOCUMENTOS[id].nome, projeto: c.nome, dados, secoes: secoes() };
}
