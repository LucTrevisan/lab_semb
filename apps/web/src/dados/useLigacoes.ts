import { calcularRedes, conectar, detalharLigacoes, editarLigacao, impedimento, nomePonta, removerLigacao, type ConteudoProjeto, type Ponta } from '@openlab/core';
import { useMemo, useState } from 'react';
import type { Selecao } from '../diagrama/Diagrama.tsx';
import { fixarPosicoes, posicionar } from '../diagrama/geometria.ts';
import { useAvisar, useCatalogo } from './contexto.tsx';
import { novoId } from './ids.ts';
import type { PropsAba } from './useProjeto.ts';

/** Circuito em edição: o que está selecionado e as mudanças de ligação, com aviso e desfazer. */
export function useLigacoes({ conteudo: c, alterar, desfazer }: PropsAba, inicial: Selecao = null) {
  const catalogo = useCatalogo(), avisar = useAvisar();
  const [selecao, setSelecao] = useState<Selecao>(inicial);
  const elementos = useMemo(() => posicionar(c, catalogo), [c, catalogo]);
  const redes = useMemo(() => calcularRedes(c, catalogo), [c, catalogo]);
  const ligacoes = useMemo(() => detalharLigacoes(c, redes), [c, redes]);
  const editar = (mudar: (x: ConteudoProjeto) => ConteudoProjeto) => alterar((x) => mudar(fixarPosicoes(x, catalogo)));

  /** Devolve o motivo, se a ligação não puder ser feita. */
  function ligar(de: Ponta, para: Ponta): string | null {
    const motivo = impedimento(c, catalogo, de, para);
    if (motivo) return motivo;
    const id = novoId();
    editar((x) => conectar(x, id, de, para));
    setSelecao({ tipo: 'ligacao', id });
    return null;
  }
  function religar(id: string, qual: 'de' | 'para', nova: Ponta) {
    const l = c.ligacoes.find((x) => x.id === id);
    if (!l) return;
    const pontas = { de: l.de, para: l.para, [qual]: nova };
    const motivo = impedimento(c, catalogo, pontas.de, pontas.para, id);
    if (motivo) { avisar({ texto: motivo, erro: true }); return; }
    editar((x) => editarLigacao(x, id, { [qual]: nova }));
    avisar({ texto: `Fio levado de ${nomePonta(c, catalogo, l[qual])} para ${nomePonta(c, catalogo, nova)}`, acao: { rotulo: 'Desfazer', executar: desfazer } });
  }
  function apagarLigacao(id: string) {
    editar((x) => removerLigacao(x, id));
    setSelecao(null);
    avisar({ texto: 'Ligação removida', acao: { rotulo: 'Desfazer', executar: desfazer } });
  }
  return { selecao, setSelecao, elementos, redes, ligacoes, editar, ligar, religar, apagarLigacao };
}
