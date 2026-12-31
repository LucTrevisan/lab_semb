import {
  DOCUMENTOS, gerarDocumento, nomeArquivo, paraCsv, rubricaDe, SITUACOES_TESTE, TEXTOS, textosGerados,
  type BlocoDocumento, type ChaveTexto, type ConteudoProjeto, type Documento, type IdDocumento, type IdImagem, type SituacaoTeste,
} from '@openlab/core';
import { Download, Pencil } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { mensagem } from '../dados/api.ts';
import { baixar } from '../dados/arquivos.ts';
import { useAvisar, useCatalogo } from '../dados/contexto.tsx';
import type { PropsAba } from '../dados/useProjeto.ts';
import { SEM_IMAGEM, type Imagens } from '../documentos/tipos.ts';
import { EditorRubrica } from '../partes/EditorRubrica.tsx';
import { Vistas } from '../partes/Vistas.tsx';

const VISTAS = Object.fromEntries(Object.entries(DOCUMENTOS).map(([id, d]) => [id, d.nome])) as Record<IdDocumento, string>;
const FORMATOS = {
  pdf: { nome: 'PDF', tipo: 'application/pdf' }, docx: { nome: 'DOCX', tipo: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }, pptx: { nome: 'PPTX', tipo: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' },
} as const;
/** Tabela que faz sentido em uma planilha. */
const TABELA_CSV: Partial<Record<IdDocumento, string>> = { plano: 'Materiais necessários', roteiro: 'Ligações', avaliacao: 'Critérios de avaliação', relatorio: 'Testes' };
const imagensDe = (d: Documento) => d.secoes.flatMap((s) => s.blocos.flatMap((b) => (b.t === 'imagem' ? [b.id] : [])));

export function AbaDocumentacao({ conteudo: c, alterar }: PropsAba) {
  const catalogo = useCatalogo(), avisar = useAvisar();
  const v = useSearchParams()[0].get('vista') ?? '', id: IdDocumento = v in VISTAS ? (v as IdDocumento) : 'plano';
  const doc = useMemo(() => gerarDocumento(id, c, catalogo), [id, c, catalogo]);
  const chaveImagens = [...new Set(imagensDe(doc))].join();
  const { imagens, pronto } = useImagens(c, chaveImagens);
  const [gerando, setGerando] = useState<string | null>(null), [editando, setEditando] = useState<string | null>(null);
  useEffect(() => setEditando(null), [id]);

  async function exportar(formato: keyof typeof FORMATOS) {
    setGerando(formato);
    try {
      const { gerarImagens } = await import('../documentos/imagens.tsx'), ids = chaveImagens ? chaveImagens.split(',') as IdImagem[] : [];
      const im = pronto ? imagens : await gerarImagens(c, catalogo, ids);
      const dados = formato === 'pdf' ? await (await import('../documentos/pdf.ts')).gerarPdf(doc, im) : formato === 'docx' ? (await import('../documentos/docx.ts')).gerarDocx(doc, im) : (await import('../documentos/pptx.ts')).gerarPptx(doc, im);
      baixar(`${id}-${nomeArquivo(c.nome)}.${formato}`, dados, FORMATOS[formato].tipo);
      if (ids.some((x) => !im[x])) avisar({ texto: 'O arquivo foi gerado, mas uma imagem ficou de fora. Verifique se a aceleração por hardware do navegador está ligada.', erro: true });
    } catch (e) { console.warn(e); avisar({ texto: `O arquivo não foi gerado. ${mensagem(e)}`, erro: true }); }
    finally { setGerando(null); }
  }
  const tabela = doc.secoes.find((s) => s.titulo === TABELA_CSV[id])?.blocos.find((b) => b.t === 'tabela');
  const mudarTexto = (k: ChaveTexto, texto: string | null) => alterar((x) => { const { [k]: _, ...resto } = x.documentacao.textos; return { ...x, documentacao: { ...x.documentacao, textos: texto === null ? resto : { ...resto, [k]: texto } } }; });

  return (
    <div>
      <Vistas opcoes={VISTAS} atual={id} rotulo="Documento" />
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-prose text-grafite">{DOCUMENTOS[id].para} Montado a partir do projeto. Revise os textos antes de usar.</p>
        <span className="flex flex-wrap gap-2">
          {(['pdf', 'docx', ...(DOCUMENTOS[id].slides ? ['pptx' as const] : [])] as const).map((f) => <button key={f} type="button" className={`botao ${f === 'pdf' ? 'botao-principal' : ''}`} disabled={!!gerando} onClick={() => void exportar(f)}><Download size={18} aria-hidden />{gerando === f ? 'Gerando…' : `Baixar ${FORMATOS[f].nome}`}</button>)}
          {tabela?.t === 'tabela' && <button type="button" className="botao" title={`Tabela: ${TABELA_CSV[id]}`} onClick={() => baixar(`${id}-${nomeArquivo(c.nome)}.csv`, paraCsv(tabela.colunas, tabela.linhas), 'text/csv')}><Download size={18} aria-hidden />Baixar CSV</button>}
        </span>
      </div>
      <article className="papel mt-5 max-w-4xl rounded border border-linha bg-caixa p-5 sm:p-8" aria-label={VISTAS[id]} data-documento={id} data-imagens={pronto ? 'prontas' : 'gerando'}>
        <p className="text-grafite">{doc.titulo}</p><h2 className="text-2xl">{doc.projeto}</h2>
        {doc.dados.length > 0 && <p className="mt-1 text-grafite">{doc.dados.map(([k, x]) => `${k}: ${x}`).join('. ')}</p>}
        {doc.secoes.map((s) => {
          const k = s.chave, testes = id === 'relatorio' && s.titulo === 'Testes' && c.ideia.requisitos.length > 0, rubrica = s.titulo === 'Critérios de avaliação';
          return (
            <section key={s.titulo} className="mt-7" aria-label={s.titulo}>
              <div className="flex items-center justify-between gap-3"><h3 className="text-lg">{s.titulo}</h3>
                {k === 'requisitos' ? <Link className="link print:hidden" to="../ideia" relative="path">Editar na etapa Ideia</Link> : (k || rubrica) && editando !== s.titulo && <button type="button" className="link inline-flex min-h-10 items-center gap-1.5" aria-label={`Editar ${s.titulo}`} onClick={() => setEditando(s.titulo)}><Pencil size={16} aria-hidden />Editar</button>}</div>
              {k && editando === s.titulo ? <EditarTexto k={k} c={c} aoFechar={() => setEditando(null)} aoSalvar={(t) => { mudarTexto(k, t); setEditando(null); }} />
                : rubrica && editando === s.titulo ? <div className="mt-2"><EditorRubrica rubrica={rubricaDe(c)} aoMudar={(r, grupo) => alterar((x) => ({ ...x, documentacao: { ...x.documentacao, rubrica: r } }), grupo)} />
                    <span className="mt-3 flex flex-wrap gap-2"><button type="button" className="botao" onClick={() => setEditando(null)}>Concluir</button><button type="button" className="botao" onClick={() => { alterar((x) => ({ ...x, documentacao: { ...x.documentacao, rubrica: null } })); setEditando(null); }}>Voltar à rubrica sugerida</button></span></div>
                  : testes ? <Testes {...{ c, alterar }} /> : <div className="mt-2 space-y-3">{s.blocos.map((b, i) => <Bloco key={i} b={b} imagens={imagens} pronto={pronto} />)}</div>}
            </section>
          );
        })}
      </article>
    </div>
  );
}

function useImagens(c: ConteudoProjeto, ids: string) {
  const catalogo = useCatalogo(), [r, setR] = useState<{ chave: unknown; imagens: Imagens }>({ chave: null, imagens: {} });
  // Só o circuito muda as imagens: escrever um texto não as refaz.
  const chave = useMemo(() => ({}), [ids, c.placaId, c.itens, c.ligacoes, c.posicoes, c.encaixes]); // eslint-disable-line
  useEffect(() => {
    if (!ids) return;
    let ativo = true;
    const t = setTimeout(() => void import('../documentos/imagens.tsx').then((m) => m.gerarImagens(c, catalogo, ids.split(',') as IdImagem[])).catch(() => ({})).then((imagens) => { if (ativo) setR({ chave, imagens }); }), 60);
    return () => { ativo = false; clearTimeout(t); };
  }, [chave]); // eslint-disable-line
  return { imagens: r.chave === chave ? r.imagens : {}, pronto: !ids || r.chave === chave };
}

function EditarTexto({ k, c, aoSalvar, aoFechar }: { k: ChaveTexto; c: ConteudoProjeto; aoSalvar: (t: string | null) => void; aoFechar: () => void }) {
  const catalogo = useCatalogo(), gerado = useMemo(() => textosGerados(c, catalogo)[k], [c, catalogo, k]), proprio = c.documentacao.textos[k];
  const [t, setT] = useState(proprio ?? gerado);
  return (
    <form className="mt-2" onSubmit={(e) => { e.preventDefault(); aoSalvar(t.trim() === gerado.trim() ? null : t); }}>
      <textarea autoFocus aria-label={TEXTOS[k].nome} className="campo min-h-44 py-2" maxLength={20_000} value={t} onChange={(e) => setT(e.target.value)} />
      <p className="text-sm text-grafite">{TEXTOS[k].tipo === 'lista' ? 'Um item por linha. ' : ''}Depois de editado, este texto não muda mais quando o projeto muda.</p>
      <span className="mt-2 flex flex-wrap gap-2"><button className="botao botao-principal">Salvar texto</button><button type="button" className="botao" onClick={aoFechar}>Cancelar</button>{proprio !== undefined && <button type="button" className="botao" onClick={() => aoSalvar(null)}>Voltar ao texto gerado</button>}</span>
    </form>
  );
}

function Testes({ c, alterar }: Pick<PropsAba, 'alterar'> & { c: ConteudoProjeto }) {
  const mudar = (id: string, parte: { situacao?: SituacaoTeste | null; observacao?: string }, grupo?: string) => alterar((x) => ({ ...x, documentacao: { ...x.documentacao, testes: { ...x.documentacao.testes, [id]: { situacao: null, observacao: '', ...x.documentacao.testes[id], ...parte } } } }), grupo);
  return <>
    <p className="text-grafite">Teste cada requisito no protótipo e registre o que aconteceu.</p>
    <ul className="mt-2 divide-y divide-linha">{c.ideia.requisitos.map((r, i) => { const t = c.documentacao.testes[r.id]; return (
      <li key={r.id} className="grid gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_11rem]"><span>{r.texto}</span>
        <select aria-label={`Resultado do requisito ${i + 1}`} className="campo" value={t?.situacao ?? ''} onChange={(e) => mudar(r.id, { situacao: (e.target.value || null) as SituacaoTeste | null })}><option value="">Não testado</option>{Object.entries(SITUACOES_TESTE).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
        <input aria-label={`Observação do requisito ${i + 1}`} className="campo sm:col-span-2" maxLength={1000} placeholder="O que aconteceu no teste" value={t?.observacao ?? ''} onChange={(e) => mudar(r.id, { observacao: e.target.value }, `teste-${r.id}`)} /></li>); })}</ul>
  </>;
}

function Bloco({ b, imagens, pronto }: { b: BlocoDocumento; imagens: Imagens; pronto: boolean }) {
  switch (b.t) {
    case 'p': return <p className="max-w-prose whitespace-pre-wrap">{b.texto}</p>;
    case 'sub': return <h4 className="font-semibold">{b.texto}</h4>;
    case 'aviso': return <p className="max-w-prose aviso">{b.texto}</p>;
    case 'lista': { const itens = b.itens.map((i, n) => <li key={n}>{i}</li>), cl = 'max-w-prose space-y-1 pl-6'; return b.ordenada ? <ol className={`list-decimal ${cl}`}>{itens}</ol> : <ul className={`list-disc ${cl}`}>{itens}</ul>; }
    case 'tabela': return <div className="relative overflow-x-auto"><table className="w-full min-w-xl table-fixed text-left text-sm"><colgroup>{b.larguras.map((l, i) => <col key={i} style={{ width: `${l}%` }} />)}</colgroup><thead><tr className="border-b border-grafite">{b.colunas.map((x) => <th key={x} className="py-1.5 pr-3 align-bottom font-semibold">{x}</th>)}</tr></thead><tbody className="divide-y divide-linha">{b.linhas.map((l, i) => <tr key={i}>{l.map((x, k) => <td key={k} className="h-9 py-1.5 pr-3 align-top break-words">{x}</td>)}</tr>)}</tbody></table></div>;
    case 'codigo': return <div><h4 className="font-semibold">{b.arquivo}</h4><pre className="mt-1 max-h-96 overflow-auto rounded border border-linha bg-folha p-3 text-xs">{b.texto}</pre></div>;
    case 'imagem': return <Foto imagem={imagens[b.id]} legenda={b.legenda} pronto={pronto} />;
  }
}
function Foto({ imagem: i, legenda, pronto }: { imagem: Imagens[IdImagem]; legenda: string; pronto: boolean }) {
  const [url, setUrl] = useState('');
  useEffect(() => { if (!i) { setUrl(''); return; } const u = URL.createObjectURL(new Blob([i.dados], { type: `image/${i.tipo}` })); setUrl(u); return () => URL.revokeObjectURL(u); }, [i]);
  return <figure>{url ? <img src={url} alt={legenda} className="mx-auto max-h-[28rem] max-w-full" /> : <p className="rounded border border-linha p-6 text-center text-grafite">{pronto ? SEM_IMAGEM : 'Desenhando a imagem…'}</p>}<figcaption className="mt-1 text-center text-sm text-grafite">{legenda}</figcaption></figure>;
}
