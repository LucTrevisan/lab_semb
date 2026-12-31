import { cpp } from '@codemirror/lang-cpp';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { setDiagnostics, type Diagnostic } from '@codemirror/lint';
import { EditorState, Transaction } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { tags } from '@lezer/highlight';
import type { AchadoCodigo } from '@openlab/core';
import { basicSetup } from 'codemirror';
import { useEffect, useRef } from 'react';

const cores = HighlightStyle.define([
  { tag: [tags.keyword, tags.controlKeyword, tags.typeName, tags.standard(tags.typeName)], color: 'var(--cod-palavra)', fontWeight: '600' },
  { tag: [tags.string, tags.character], color: 'var(--cod-texto)' },
  { tag: [tags.comment, tags.lineComment, tags.blockComment], color: 'var(--color-grafite)', fontStyle: 'italic' },
  { tag: [tags.number, tags.bool], color: 'var(--cod-numero)' },
  { tag: [tags.processingInstruction, tags.meta], color: 'var(--cod-diretiva)' },
]);
const tema = EditorView.theme({
  '&': { height: '100%', fontSize: '0.875rem', backgroundColor: 'var(--color-caixa)', color: 'var(--color-tinta)' },
  '.cm-scroller': { fontFamily: 'ui-monospace, Consolas, "Cascadia Mono", monospace', lineHeight: '1.55' },
  '.cm-gutters': { backgroundColor: 'var(--color-manta)', color: 'var(--color-grafite)', borderRight: '1px solid var(--color-linha)' },
  '&.cm-focused': { outline: '3px solid var(--color-mascara)' },
  '.cm-content': { caretColor: 'var(--color-tinta)' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--color-tinta)' },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'var(--cod-linha)' },
  '.cm-selectionBackground, &.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground': { background: 'var(--cod-selecao)' },
  '.cm-tooltip, .cm-panels, .cm-foldPlaceholder': { backgroundColor: 'var(--color-folha)', color: 'var(--color-tinta)', borderColor: 'var(--color-linha)' },
  '.cm-selectionMatch': { backgroundColor: 'var(--cod-selecao)' },
});

interface Props {
  nome: string; texto: string; achados: AchadoCodigo[];
  aoMudar: (t: string) => void; aoSelecionar: (t: string) => void;
  /** Muda a cada pedido, para levar à mesma linha mais de uma vez. */
  irPara: { linha: number } | null;
}

export function EditorCodigo({ nome, texto, achados, aoMudar, aoSelecionar, irPara }: Props) {
  const caixa = useRef<HTMLDivElement>(null);
  const vista = useRef<EditorView | null>(null);
  const eventos = useRef({ aoMudar, aoSelecionar });
  eventos.current = { aoMudar, aoSelecionar };
  /** true enquanto o texto chega de fora, para não contar como edição do usuário. */
  const externo = useRef(false);

  useEffect(() => {
    const v = new EditorView({
      parent: caixa.current!,
      state: EditorState.create({
        doc: texto,
        extensions: [basicSetup, cpp(), syntaxHighlighting(cores), tema, EditorState.tabSize.of(2),
          EditorView.contentAttributes.of({ 'aria-label': `Código de ${nome}` }),
          EditorView.updateListener.of((u) => {
            if (u.docChanged && !externo.current) eventos.current.aoMudar(u.state.doc.toString());
            if (u.selectionSet || u.docChanged) { const s = u.state.selection.main; eventos.current.aoSelecionar(u.state.sliceDoc(s.from, s.to)); }
          })],
      }),
    });
    vista.current = v;
    return () => { v.destroy(); vista.current = null; };
    // Cada arquivo tem o próprio histórico de desfazer. O texto é sincronizado abaixo.
  }, [nome]);

  useEffect(() => {
    const v = vista.current!;
    if (v.state.doc.toString() === texto) return;
    externo.current = true;
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: texto }, annotations: Transaction.addToHistory.of(false) });
    externo.current = false;
  }, [texto, nome]);

  useEffect(() => {
    const v = vista.current!;
    const marcas = achados.filter((a) => a.linha <= v.state.doc.lines).map((a): Diagnostic => {
      const l = v.state.doc.line(a.linha);
      return { from: l.from, to: l.to, severity: a.nivel === 'erro' ? 'error' : 'warning', message: a.texto };
    });
    v.dispatch(setDiagnostics(v.state, marcas));
  }, [achados, texto, nome]);

  useEffect(() => {
    const v = vista.current;
    if (!irPara || !v) return;
    const l = v.state.doc.line(Math.min(irPara.linha, v.state.doc.lines));
    v.dispatch({ selection: { anchor: l.from, head: l.to }, effects: EditorView.scrollIntoView(l.from, { y: 'center' }) });
    v.focus();
  }, [irPara]);

  return <div ref={caixa} className="h-[36rem] min-w-0 border border-linha" />;
}
