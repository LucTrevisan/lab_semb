import type { Ref } from 'react';

interface Topico { titulo: string; passos: string[] }
const ETAPAS: Record<string, Topico> = {
  ideia: { titulo: 'Ideia', passos: ['Descreva o que o dispositivo deve fazer.', 'Escreva um requisito para cada função que será testada.', 'Se quiser começar mais rápido, peça uma montagem pelo texto e confira a proposta antes de aplicar.'] },
  construir: { titulo: 'Construir', passos: ['Na lateral, abra uma peça e escolha a que pino cada pino dela se liga.', 'Em Pedir por texto, descreva a montagem e confira a proposta.', 'Dispositivo, Protoboard e Diagrama mostram o mesmo circuito. Tocar em uma peça abre a ficha dela.'] },
  componentes: { titulo: 'Componentes', passos: ['Escolha a placa controladora.', 'Adicione as peças pela biblioteca. Cada peça física aparece uma vez, com a própria referência, como R1 e R2.', 'Em Lista de materiais, confira quantidades e preços.'] },
  ligacoes: { titulo: 'Ligações', passos: ['Arraste de um pino até o outro, ou toque nos dois.', 'Para mudar um fio de pino, selecione o fio e arraste a ponta dele.', 'Protoboard e 3D mostram a mesma montagem, com o passo a passo.'] },
  simulacao: { titulo: 'Simulação', passos: ['Escolha o modo e use Iniciar.', 'Mude os valores dos sensores e veja a reação das peças e as mensagens.', 'Se o projeto é comandado pelo celular, use o celular ao lado da montagem.', 'A simulação não substitui o teste na bancada.'] },
  codigo: { titulo: 'Código', passos: ['Em Funcionamento, defina as regras. O programa é escrito a partir delas e das ligações.', 'Você pode editar o programa. Sua edição não é sobrescrita: se as ligações mudarem, a tela avisa.', 'Em Versões, guarde e recupere cópias.'] },
  verificacao: { titulo: 'Verificação', passos: ['Corrija os erros em vermelho antes de energizar.', 'Cada item explica o que pode acontecer e como corrigir.', 'Sem erros, uma pessoa responsável registra a revisão.'] },
  pcb: { titulo: 'PCB', passos: ['A placa é traçada a partir das ligações. O circuito precisa estar sem erros.', 'Arraste e gire as peças para melhorar o traçado.', 'Baixe o projeto para abrir no KiCad.'] },
  gabinete: { titulo: 'Gabinete', passos: ['Ajuste as medidas e as aberturas.', 'Confira as peças na vista em 3D.', 'Baixe os arquivos STL para imprimir. Confira as medidas dos seus módulos antes.'] },
  documentacao: { titulo: 'Documentação', passos: ['Escolha o documento. Ele é montado a partir do projeto.', 'Use Editar para ajustar um texto. Voltar ao texto gerado desfaz a edição.', 'No Relatório técnico, registre o teste de cada requisito.'] },
};
const TELAS: [RegExp, Topico][] = [
  [/^\/projetos$/, { titulo: 'Projetos', passos: ['Crie um projeto pelo nome ou importe um arquivo .openlab.json.', 'Os botões de cada linha duplicam, exportam e movem para a lixeira.', 'Um projeto na lixeira pode ser restaurado.'] }],
  [/^\/(turmas|atividades|trabalhos|biblioteca|conta)/, { titulo: 'Turmas', passos: ['O professor cria a turma, inclui os alunos e publica atividades.', 'O aluno abre a atividade, monta o projeto e entrega. Pode entregar de novo.', 'A nota aparece para o aluno quando o professor envia a avaliação.'] }],
  [/^\/placas/, { titulo: 'Placas', passos: ['Abra uma placa para ver a pinagem, os limites e os cuidados.', 'Os dados são resumidos: confira o datasheet da sua placa.'] }],
  [/^\/componentes/, { titulo: 'Componentes', passos: ['Busque pelo nome ou pela função, como "temperatura".', 'Cada ficha mostra pinos, tensão e cuidados.'] }],
];
const INICIO: Topico = { titulo: 'Primeiros passos', passos: ['Dê um nome a um projeto novo ou use um projeto pronto.', 'Siga as etapas da esquerda para a direita: projetar, testar e produzir. Você pode voltar a qualquer uma.', 'Tudo é salvo automaticamente.'] };

/** Ajuda da tela aberta e atalhos do teclado. */
export function Ajuda({ ref, caminho }: { ref: Ref<HTMLDialogElement>; caminho: string }) {
  const editor = /^\/(?:projetos|entregas)\/[^/]+(?:\/(\w+))?/.exec(caminho), t = editor ? ETAPAS[editor[1] ?? 'ideia'] ?? INICIO : TELAS.find(([r]) => r.test(caminho))?.[1] ?? INICIO;
  const atalhos = [...(editor ? [['Ctrl + Z', 'Desfazer'], ['Ctrl + Y', 'Refazer']] : []), ...(editor?.[1] === 'ligacoes' ? [['Delete', 'Remover a ligação selecionada'], ['Esc', 'Cancelar a ligação em andamento']] : []), ['?', 'Abrir esta ajuda'], ['Esc', 'Fechar janelas']];
  return (
    <dialog ref={ref} aria-labelledby="titulo-ajuda" onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }} className="m-auto w-full max-w-lg rounded-md bg-folha text-tinta backdrop:bg-veu">
      <div className="p-6">
        <h2 id="titulo-ajuda" className="text-xl">Ajuda: {t.titulo}</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5">{t.passos.map((p) => <li key={p}>{p}</li>)}</ul>
        <h3 className="mt-5">Atalhos do teclado</h3>
        <dl className="mt-2 grid grid-cols-[max-content_1fr] items-center gap-x-4 gap-y-2">{atalhos.map(([k, n], i) => <div key={i} className="contents"><dt><kbd className="rounded-sm border border-linha bg-manta px-2 py-0.5 font-sans text-sm font-medium">{k}</kbd></dt><dd>{n}</dd></div>)}</dl>
        <form method="dialog" className="mt-6 flex justify-end"><button className="botao botao-principal">Fechar</button></form>
      </div>
    </dialog>
  );
}
