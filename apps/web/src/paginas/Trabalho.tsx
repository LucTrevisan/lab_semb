import { calcularNota, codigoAtual, compararProjetos, formatarNota, NIVEIS_RUBRICA, projetoInicial, type ConteudoProjeto, type Notas, type Rubrica } from '@openlab/core';
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { api, mensagem } from '../dados/api.ts';
import { useAvisar, useCatalogo } from '../dados/contexto.tsx';
import { escola, useCarga, type Atividade, type Entrega, type Trabalho } from '../dados/escola.ts';
import { Estado, Tabela } from '../partes/Basicos.tsx';
import { Comparacao } from '../partes/Comparacao.tsx';
import { formatarData } from './Painel.tsx';
import { Voltar } from './Placas.tsx';

/** Com "aoEscolher", os níveis viram botões de escolha. */
export function QuadroRubrica({ rubrica, notas, aoEscolher }: { rubrica: Rubrica; notas?: Notas; aoEscolher?: (id: string, nivel: number) => void }) {
  return (
    <div className="mt-2 space-y-4">
      {rubrica.map((c) => (
        <fieldset key={c.id}>
          <legend className="font-semibold">{c.nome} <span className="font-normal text-grafite">peso {c.peso}</span></legend>
          {!aoEscolher && notas ? <p>{NIVEIS_RUBRICA[notas[c.id] ?? -1]?.nome ?? 'Sem nível'}. {c.niveis[notas[c.id] ?? -1]}</p> :
            <div className="mt-1 grid gap-1.5 sm:grid-cols-2">{NIVEIS_RUBRICA.map((n, i) => aoEscolher
              ? <label key={n.nome} className="flex cursor-pointer gap-2 rounded border border-linha bg-white p-2 hover:border-grafite has-checked:border-tinta has-checked:bg-multimetro/20"><input type="radio" name={`nivel-${c.id}`} className="mt-0.5 size-4 shrink-0 accent-mascara" checked={notas?.[c.id] === i} onChange={() => aoEscolher(c.id, i)} /><span><strong className="font-medium">{n.nome}</strong><span className="block text-sm">{c.niveis[i]}</span></span></label>
              : <p key={n.nome} className="text-sm"><strong className="font-medium">{n.nome}.</strong> {c.niveis[i]}</p>)}</div>}
        </fieldset>
      ))}
    </div>
  );
}

export function PaginaTrabalho() {
  const { id = '' } = useParams(), { dado, erro, recarregar } = useCarga(id, () => escola.trabalho(id));
  if (!dado) return <><Voltar para="/turmas">Turmas</Voltar><Estado erro={erro} recarregar={() => void recarregar()} /></>;
  const { trabalho: w, atividade: a } = dado, nome = a.publicacao.modo === 'equipe' ? w.nome : w.membros[0]?.nome ?? w.nome;
  return (
    <div className="max-w-6xl">
      <title>{`${nome} - lab_IoT`}</title>
      <Voltar para={`/atividades/${a.id}`}>{a.conteudo.titulo}</Voltar>
      <h1>{nome}</h1>
      {a.publicacao.modo === 'equipe' && <p className="text-grafite">{w.membros.map((m) => m.nome).join(', ')}</p>}
      <section className="painel mt-6" aria-label="Entregas">
        <h2>Entregas</h2>
        {w.entregas.length ? <Tabela rotulo="Entregas" colunas={['Entrega', 'Enviada em', 'Por', 'Comentário', 'Nota', '']}>{w.entregas.map((e) => <tr key={e.id}><td>{e.numero}</td><td className="whitespace-nowrap">{formatarData(e.entregueEm)}{e.atrasada && ', atrasada'}</td><td>{e.entreguePor}</td><td className="max-w-md whitespace-pre-wrap">{e.comentario}</td><td className="font-semibold">{e.avaliacao ? `${formatarNota(calcularNota(e.avaliacao.rubrica, e.avaliacao.notas))}${e.avaliacao.publicada ? '' : ' (rascunho)'}` : ''}</td><td className="text-right whitespace-nowrap"><Link className="link inline-block py-2" to={`/entregas/${e.id}/verificacao`} aria-label={`Abrir a entrega ${e.numero}`}>Abrir entrega</Link></td></tr>)}</Tabela> : <p className="mt-1 text-grafite">Nenhuma entrega ainda.</p>}
        {w.projetoId && <p className="mt-3"><Link className="link" to={`/projetos/${w.projetoId}`}>Ver o projeto como está agora</Link></p>}
      </section>
      {w.entregas[0] && <Avaliar key={w.entregas[0].id} {...{ a }} e={w.entregas[0]} recarregar={recarregar} />}
      <Versoes {...{ w, a }} />
    </div>
  );
}

function Avaliar({ e, a, recarregar }: { e: Entrega; a: Atividade; recarregar: () => Promise<void> }) {
  const [notas, setNotas] = useState<Notas>(e.avaliacao?.notas ?? {}), [comentario, setComentario] = useState(e.avaliacao?.comentario ?? ''), [ocupado, setOcupado] = useState(false), avisar = useAvisar();
  const { rubrica } = a.conteudo, nota = calcularNota(rubrica, notas);
  const salvar = async (publicada: boolean) => { setOcupado(true); try { await escola.avaliar(e.id, { notas, comentario, publicada }); avisar({ texto: publicada ? 'Avaliação enviada. O aluno já pode ver.' : 'Rascunho salvo. O aluno não vê.' }); await recarregar(); } catch (x) { avisar({ texto: mensagem(x), erro: true }); } finally { setOcupado(false); } };
  return (
    <section className="painel mt-5" aria-label="Avaliação">
      <div className="flex flex-wrap items-baseline justify-between gap-3"><h2>Avaliar a entrega {e.numero}</h2><p role="status" data-nota className="text-xl font-semibold">{nota === null ? 'Falta escolher níveis' : `Nota ${formatarNota(nota)}`}</p></div>
      <QuadroRubrica rubrica={rubrica} notas={notas} aoEscolher={(id, n) => setNotas({ ...notas, [id]: n })} />
      <label className="mt-4 block max-w-3xl font-medium">Comentário para o aluno<textarea className="campo mt-1 min-h-24 py-2 font-normal" maxLength={5000} value={comentario} onChange={(x) => setComentario(x.target.value)} /></label>
      <div className="mt-3 flex flex-wrap gap-2"><button type="button" className="botao botao-principal" disabled={ocupado || nota === null} onClick={() => void salvar(true)}>{e.avaliacao?.publicada ? 'Enviar avaliação corrigida' : 'Enviar avaliação'}</button>{!e.avaliacao?.publicada && <button type="button" className="botao" disabled={ocupado} onClick={() => void salvar(false)}>Salvar rascunho</button>}</div>
    </section>
  );
}

const MARCA = { mais: ['+', 'Incluído'], menos: ['−', 'Retirado'], mudou: ['≠', 'Alterado'] } as const;
function Versoes({ w, a }: { w: Trabalho; a: Atividade }) {
  const catalogo = useCatalogo();
  const opcoes = [...(w.projetoId ? [{ id: 'atual', nome: 'Projeto como está agora' }] : []), ...w.entregas.map((e) => ({ id: e.id, nome: `Entrega ${e.numero}, ${formatarData(e.entregueEm)}` })), { id: 'inicio', nome: 'Ponto de partida da atividade' }, ...(a.conteudo.referencia && a.conteudo.inicio === 'vazio' ? [{ id: 'referencia', nome: 'Projeto de apoio do professor' }] : [])];
  const [de, setDe] = useState(w.entregas[1]?.id ?? 'inicio'), [para, setPara] = useState(w.entregas[0]?.id ?? 'atual'), [aberto, setAberto] = useState(false);
  const ler = async (id: string): Promise<ConteudoProjeto> => id === 'atual' ? (await api.obter(w.projetoId!)).conteudo : id === 'inicio' ? projetoInicial(a.conteudo, '', '') : id === 'referencia' ? a.conteudo.referencia! : (await escola.entrega(id)).conteudo;
  const { dado, erro, recarregar } = useCarga(`${aberto} ${de} ${para}`, async () => (aberto ? Promise.all([ler(de), ler(para)]) : null));
  const mudancas = useMemo(() => (dado ? compararProjetos(dado[0], dado[1], catalogo) : []), [dado, catalogo]);
  const codigo = (c: ConteudoProjeto) => (c.placaId ? codigoAtual(c, catalogo).arquivos : []);
  const escolha = (rotulo: string, v: string, mudar: (x: string) => void) => <label className="min-w-60 flex-1 font-medium">{rotulo}<select className="campo mt-1 font-normal" value={v} onChange={(e) => mudar(e.target.value)}>{opcoes.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}</select></label>;
  return (
    <section className="painel mt-5" aria-label="Comparar versões">
      <h2>Comparar versões</h2>
      <div className="mt-2 flex flex-wrap items-end gap-3">{escolha('Antes', de, setDe)}{escolha('Depois', para, setPara)}<button type="button" className="botao" onClick={() => { if (aberto) void recarregar(); else setAberto(true); }}>Comparar</button></div>
      {aberto && (erro ? <Estado erro={erro} recarregar={() => void recarregar()} /> : !dado ? <p className="mt-3">Comparando…</p> : <>
        <h3 className="mt-5">Circuito, regras e requisitos</h3>
        {mudancas.length ? <ul className="mt-1 max-h-96 overflow-y-auto" aria-label="Diferenças">{mudancas.map((m, i) => <li key={i} className="flex gap-2 py-0.5"><span aria-hidden className="w-4 text-center font-semibold">{MARCA[m.tipo][0]}</span><span className="sr-only">{MARCA[m.tipo][1]}: </span>{m.texto}</li>)}</ul> : <p className="mt-1">Sem diferenças.</p>}
        <h3 className="mt-5">Código</h3>
        <Comparacao antes={codigo(dado[0])} depois={codigo(dado[1])} legenda="Em verde, o que entrou. Em vermelho, o que saiu." />
      </>)}
    </section>
  );
}
