import {
  ArquivoAtividade, atividadeDeProjeto, atividadeVazia, calcularNota, errosDaTurma, formatarNota, nomeArquivo, resultadosParaCsv, TEXTOS, TEXTOS_ATIVIDADE,
  type ConteudoAtividade, type Publicacao,
} from '@openlab/core';
import { BookmarkPlus, Download, Pencil, Shuffle, Trash2, Upload } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { api, contem, mensagem } from '../dados/api.ts';
import { baixar } from '../dados/arquivos.ts';
import { useAvisar, useCatalogo } from '../dados/contexto.tsx';
import { escola, useCarga, type Aluno, type Atividade, type Entrega, type Trabalho } from '../dados/escola.ts';
import { novoId } from '../dados/ids.ts';
import { useSessao } from '../dados/sessao.tsx';
import { Confirmar, Estado, Tabela } from '../partes/Basicos.tsx';
import { EditorRubrica } from '../partes/EditorRubrica.tsx';
import { TextosAtividade } from '../partes/TextosAtividade.tsx';
import { Erro, useEnvio } from './Entrar.tsx';
import { formatarData } from './Painel.tsx';
import { Voltar } from './Placas.tsx';
import { QuadroRubrica } from './Trabalho.tsx';
import { textoPrazo } from './Turmas.tsx';

export const notaDe = (e: Entrega | undefined) => (e?.avaliacao?.publicada ? calcularNota(e.avaliacao.rubrica, e.avaliacao.notas) : null);

export function PaginaAtividade() {
  const { id = '' } = useParams(), { dado, erro, recarregar } = useCarga(id, () => escola.atividade(id));
  // Acompanhamento: atualiza sozinho enquanto a página está à vista.
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) void recarregar(); }, 20_000); return () => clearInterval(t); }, [recarregar]);
  if (!dado) return <><Voltar para="/turmas">Turmas</Voltar><Estado erro={erro} recarregar={() => void recarregar()} /></>;
  const { atividade: a } = dado;
  return (
    <div className="max-w-6xl">
      <title>{`${a.conteudo.titulo} - Lab IoT`}</title>
      {dado.trabalhos ? <VisaoProfessor {...{ a, recarregar }} trabalhos={dado.trabalhos} alunos={dado.alunos ?? []} /> : <VisaoAluno {...{ a, recarregar }} w={dado.trabalho ?? null} />}
    </div>
  );
}

function VisaoAluno({ a, w, recarregar }: { a: Atividade; w: Trabalho | null; recarregar: () => Promise<void> }) {
  const navegar = useNavigate(), avisar = useAvisar(), envio = useEnvio();
  const [comentario, setComentario] = useState('');
  const encerrada = !!a.publicacao.prazo && new Date(a.publicacao.prazo) < new Date();
  const equipe = a.publicacao.modo === 'equipe';
  return <>
    <Voltar para="/turmas">Turmas</Voltar>
    <h1>{a.conteudo.titulo}</h1>
    <p className="mt-1 text-grafite">{a.turma}. {equipe ? 'Em equipe' : 'Individual'}. {textoPrazo(a.publicacao.prazo)}{encerrada && a.publicacao.aceitaAtraso ? ', mas ainda aceita entregas, marcadas como atrasadas' : ''}.</p>
    <div className="mt-6 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="painel [&>section:first-child]:mt-0"><TextosAtividade textos={a.conteudo.textos} chaves={TEXTOS_ATIVIDADE} /><section className="mt-6"><h2>Como você será avaliado</h2><QuadroRubrica rubrica={a.conteudo.rubrica} /></section></div>
      <aside className="space-y-5">
        <section className="painel" aria-label="Meu trabalho">
          <h2>{equipe && w ? w.nome : 'Meu trabalho'}</h2>
          {equipe && (w ? <p className="mt-1">{w.membros.map((m) => m.nome).join(', ')}</p> : <p className="mt-1">O professor ainda não colocou você em uma equipe.</p>)}
          {(w || !equipe) && <button type="button" className={`botao mt-3 ${w?.projetoId ? '' : 'botao-principal'}`} onClick={() => void escola.comecar(a.id).then((r) => navegar(`/projetos/${r.projetoId}`), (e) => avisar({ texto: mensagem(e), erro: true }))}>{w?.projetoId ? 'Abrir o projeto' : 'Começar'}</button>}
          {w?.projetoId && (encerrada && !a.publicacao.aceitaAtraso ? <p className="mt-3">O prazo terminou. Não é mais possível entregar.</p> : (
            <form className="mt-5 border-t border-linha pt-4" onSubmit={envio.enviar(async () => { const e = await escola.entregar(w.id, comentario); setComentario(''); avisar({ texto: `Entrega ${e.numero} enviada` }); await recarregar(); })}>
              <h3>Entregar</h3>
              <p className="text-grafite">O professor recebe uma cópia do projeto como ele está agora. Você pode entregar de novo.</p>
              <label className="mt-2 block font-medium">Comentário para o professor<textarea className="campo mt-1 min-h-20 py-2 font-normal" maxLength={2000} value={comentario} onChange={(e) => setComentario(e.target.value)} /></label>
              <Erro>{envio.erro}</Erro>
              <button className="botao botao-principal mt-3" disabled={envio.ocupado}>Entregar projeto</button>
            </form>
          ))}
        </section>
        {!!w?.entregas.length && <section className="painel" aria-label="Entregas"><h2>Entregas</h2><ul className="mt-1 divide-y divide-linha">{w.entregas.map((e) => <li key={e.id} className="py-3">
          <p><Link className="link" to={`/entregas/${e.id}`}>Entrega {e.numero}</Link>, {formatarData(e.entregueEm)}{e.atrasada && ', atrasada'}</p>
          {e.comentario && <p className="whitespace-pre-wrap text-grafite">{e.comentario}</p>}
          {e.avaliacao ? <div className="mt-2" data-avaliacao><p><strong>Nota {formatarNota(notaDe(e))}</strong></p>{e.avaliacao.comentario && <p className="whitespace-pre-wrap">{e.avaliacao.comentario}</p>}<details className="mt-1"><summary className="min-h-10 content-center">Ver critérios</summary><QuadroRubrica rubrica={e.avaliacao.rubrica} notas={e.avaliacao.notas} /></details></div> : <p className="text-sm text-grafite">Ainda não avaliada.</p>}
        </li>)}</ul></section>}
      </aside>
    </div>
  </>;
}

const CIRCUITO = { 'sem-circuito': 'Sem circuito', 'com-erros': 'Com erros', 'aguardando-revisao': 'Sem erros, falta revisar', revisado: 'Revisado' } as const;
const situacao = (w: Trabalho | null) => { const e = w?.entregas[0]; return !w?.projetoId ? 'Não começou' : !e ? 'Em andamento' : e.avaliacao?.publicada ? 'Avaliado' : e.avaliacao ? 'Avaliação em rascunho' : 'Entregue'; };

function VisaoProfessor({ a, trabalhos, alunos, recarregar }: { a: Atividade; trabalhos: Trabalho[]; alunos: Aluno[]; recarregar: () => Promise<void> }) {
  const navegar = useNavigate(), avisar = useAvisar(), [excluir, setExcluir] = useState(false), [busca, setBusca] = useState('');
  const equipe = a.publicacao.modo === 'equipe', comTrabalho = new Set(trabalhos.flatMap((w) => w.membros.map((m) => m.id))), sem = alunos.filter((x) => !comTrabalho.has(x.id));
  const linhas: { chave: string; nome: string; w: Trabalho | null }[] = [...trabalhos.map((w) => ({ chave: w.id, nome: equipe ? w.nome : w.membros[0]?.nome ?? w.nome, w })), ...(equipe ? [] : sem.map((x) => ({ chave: x.id, nome: x.nome, w: null })))].filter((l) => !busca || contem(`${l.nome} ${l.w?.membros.map((m) => m.nome).join(' ') ?? ''}`, busca)).sort((x, y) => x.nome.localeCompare(y.nome));
  const comuns = errosDaTurma(trabalhos.map((w) => w.resumo ?? null)), entregues = trabalhos.filter((w) => w.entregas.length).length, avaliados = trabalhos.filter((w) => w.entregas[0]?.avaliacao?.publicada).length;
  const tentar = async (f: () => Promise<unknown>, texto: string) => { try { await f(); avisar({ texto }); } catch (e) { avisar({ texto: mensagem(e), erro: true }); } };
  function exportar() {
    const pessoas = [...trabalhos.flatMap((w) => w.membros.map((m) => ({ m, w: w as Trabalho | null }))), ...sem.map((m) => ({ m, w: null }))].sort((x, y) => x.m.nome.localeCompare(y.m.nome));
    baixar(`resultados-${nomeArquivo(a.conteudo.titulo)}.csv`, resultadosParaCsv(a.conteudo.rubrica, pessoas.map(({ m, w }) => { const e = w?.entregas[0], av = e?.avaliacao?.publicada ? e.avaliacao : null; return { aluno: m.nome, login: m.login, equipe: equipe ? w?.nome ?? '' : '', situacao: situacao(w), entregueEm: e ? formatarData(e.entregueEm) : '', atrasada: !!e?.atrasada, rubrica: av?.rubrica ?? null, notas: av?.notas ?? null, comentario: av?.comentario ?? '', resumo: w?.resumo ?? null }; })), 'text/csv');
  }
  return <>
    <Voltar para={`/turmas/${a.turmaId}`}>{a.turma}</Voltar>
    <h1>{a.conteudo.titulo}</h1>
    <p className="mt-1 text-grafite">{equipe ? 'Em equipe' : 'Individual'}. {textoPrazo(a.publicacao.prazo)}. {a.publicacao.publicada ? 'Publicada.' : 'Rascunho: os alunos ainda não veem.'}</p>
    <div className="mt-4 flex flex-wrap gap-2">
      {!a.publicacao.publicada && <button type="button" className="botao botao-principal" onClick={() => void tentar(async () => { await escola.editarAtividade(a.id, { conteudo: a.conteudo, publicacao: { ...a.publicacao, publicada: true } }); await recarregar(); }, 'Atividade publicada')}>Publicar</button>}
      <Link className="botao" to={`/atividades/${a.id}/editar`}><Pencil size={18} aria-hidden />Editar</Link>
      <button type="button" className="botao" onClick={exportar}><Download size={18} aria-hidden />Exportar resultados (CSV)</button>
      <button type="button" className="botao" onClick={() => void tentar(() => escola.guardar(a.conteudo), 'Atividade guardada na biblioteca. Todos os professores deste servidor podem usar.')}><BookmarkPlus size={18} aria-hidden />Guardar na biblioteca</button>
      <button type="button" className="botao" onClick={() => setExcluir(true)}><Trash2 size={18} aria-hidden />Excluir</button>
    </div>
    <section className="painel mt-6" aria-label="Acompanhamento">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><h2>Acompanhamento</h2><p className="text-grafite">{entregues} de {linhas.length} com entrega, {avaliados} com avaliação enviada. Atualiza a cada 20 segundos.</p></div><label className="font-medium">Buscar<input type="search" className="campo mt-1 font-normal" value={busca} onChange={(e) => setBusca(e.target.value)} /></label></div>
      {linhas.length ? <Tabela rotulo="Acompanhamento da atividade" colunas={[equipe ? 'Equipe' : 'Aluno', 'Situação', 'Circuito', 'Erros', 'Requisitos testados', 'Última mudança', 'Nota', '']} largura="min-w-4xl">
        {linhas.map(({ chave, nome, w }) => <tr key={chave}>
          <td className="font-medium">{nome}{equipe && <span className="block text-sm font-normal text-grafite">{w?.membros.map((m) => m.nome).join(', ')}</span>}</td>
          <td>{situacao(w)}{w?.entregas[0]?.atrasada && ', atrasado'}</td>
          <td>{w?.resumo ? CIRCUITO[w.resumo.situacao] : ''}</td><td className="tabular-nums">{w?.resumo ? `${w.resumo.erros} no circuito, ${w.resumo.errosCodigo} no código` : ''}</td><td className="tabular-nums">{w?.resumo ? `${w.resumo.testados} de ${w.resumo.requisitos}` : ''}</td>
          <td className="whitespace-nowrap tabular-nums">{w?.atualizadoEm ? formatarData(w.atualizadoEm) : ''}</td><td className="font-semibold tabular-nums">{formatarNota(notaDe(w?.entregas[0]))}</td>
          <td className="text-right whitespace-nowrap">{w?.projetoId && <><Link className="link inline-block px-2 py-2" aria-label={`Ver o projeto de ${nome}`} to={`/projetos/${w.projetoId}`}>Ver projeto</Link><Link className="link inline-block px-2 py-2" aria-label={`Avaliar ${nome}`} to={`/trabalhos/${w.id}`}>{w.entregas.length ? 'Avaliar' : 'Entregas'}</Link></>}</td>
        </tr>)}
      </Tabela> : <p className="mt-2 text-grafite">{busca ? 'Ninguém corresponde à busca.' : equipe ? 'Forme as equipes abaixo.' : 'A turma ainda não tem alunos.'}</p>}
    </section>
    {comuns.length > 0 && <section className="painel mt-5" aria-label="Erros mais comuns"><h2>Erros mais comuns nos circuitos</h2><p className="text-grafite">Conta os projetos como estão agora, entregues ou não.</p><ul className="mt-2 max-w-xl divide-y divide-linha">{comuns.map((e) => <li key={e.regra} className="flex justify-between gap-4 py-2"><span>{e.regra}</span><span className="tabular-nums">{e.trabalhos} {e.trabalhos === 1 ? 'projeto' : 'projetos'}</span></li>)}</ul></section>}
    {equipe && <Equipes key={trabalhos.map((w) => w.id + w.membros.length).join()} {...{ a, trabalhos, alunos, recarregar }} />}
    <section className="painel mt-5"><h2>O que os alunos leem</h2><TextosAtividade textos={a.conteudo.textos} chaves={TEXTOS_ATIVIDADE} /></section>
    <Confirmar aberto={excluir} titulo="Excluir a atividade?" texto="As entregas e as notas serão apagadas e não poderão ser recuperadas. Os projetos continuam com os alunos. Se precisar das notas, exporte os resultados antes." botao="Excluir atividade" aoFechar={() => setExcluir(false)} aoConfirmar={() => void escola.excluirAtividade(a.id).then(() => navegar(`/turmas/${a.turmaId}`), (e) => avisar({ texto: mensagem(e), erro: true }))} />
  </>;
}

interface Eq { chave: string; id: string | null; nome: string; membros: string[] }
function Equipes({ a, trabalhos, alunos, recarregar }: { a: Atividade; trabalhos: Trabalho[]; alunos: Aluno[]; recarregar: () => Promise<void> }) {
  const [eq, setEq] = useState<Eq[]>(() => trabalhos.map((w) => ({ chave: w.id, id: w.id, nome: w.nome, membros: w.membros.map((m) => m.id) })));
  const [tamanho, setTamanho] = useState(3), envio = useEnvio(), avisar = useAvisar();
  const pessoas = new Map([...trabalhos.flatMap((w) => w.membros), ...alunos].map((p) => [p.id, p.nome])), iniciou = trabalhos.some((w) => w.projetoId);
  const mover = (aluno: string, para: string) => setEq(eq.map((e) => ({ ...e, membros: [...e.membros.filter((m) => m !== aluno), ...(e.chave === para ? [aluno] : [])] })));
  function sortear() {
    const l = [...alunos]; for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j]!, l[i]!]; }
    const n = Math.max(1, Math.round(l.length / tamanho));
    setEq(Array.from({ length: n }, (_, k) => ({ chave: novoId(), id: null, nome: `Equipe ${k + 1}`, membros: l.filter((_, i) => i % n === k).map((x) => x.id) })));
  }
  return (
    <section className="painel mt-5" aria-label="Equipes">
      <h2>Equipes</h2>
      {!iniciou && <div className="mt-2 flex flex-wrap items-end gap-2"><label className="w-44 font-medium">Alunos por equipe<input type="number" min={2} max={20} className="campo mt-1 font-normal" value={tamanho} onChange={(e) => setTamanho(Math.min(20, Math.max(2, Number(e.target.value) || 2)))} /></label><button type="button" className="botao" disabled={!alunos.length} onClick={sortear}><Shuffle size={18} aria-hidden />Sortear equipes</button></div>}
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Tabela rotulo="Aluno e equipe" colunas={['Aluno', 'Equipe']} largura="min-w-xs">{[...pessoas].map(([id, nome]) => <tr key={id}><td>{nome}</td><td><select aria-label={`Equipe de ${nome}`} className="campo" value={eq.find((e) => e.membros.includes(id))?.chave ?? ''} onChange={(e) => mover(id, e.target.value)}><option value="">Sem equipe</option>{eq.map((e) => <option key={e.chave} value={e.chave}>{e.nome}</option>)}</select></td></tr>)}</Tabela>
        <ul className="space-y-2">{eq.map((e, i) => <li key={e.chave} className="flex items-center gap-2"><input aria-label={`Nome da equipe ${i + 1}`} className="campo" maxLength={120} value={e.nome} onChange={(x) => setEq(eq.map((y) => (y.chave === e.chave ? { ...y, nome: x.target.value } : y)))} /><span className="w-24 shrink-0 text-grafite">{e.membros.length} {e.membros.length === 1 ? 'aluno' : 'alunos'}</span><button type="button" className="botao-icone shrink-0" title="Remover equipe" aria-label={`Remover ${e.nome}`} onClick={() => setEq(eq.filter((y) => y.chave !== e.chave))}><Trash2 size={18} /></button></li>)}
          <li><button type="button" className="botao" onClick={() => setEq([...eq, { chave: novoId(), id: null, nome: `Equipe ${eq.length + 1}`, membros: [] }])}>Adicionar equipe</button></li></ul>
      </div>
      <Erro>{envio.erro}</Erro>
      <button type="button" className="botao botao-principal mt-4" disabled={envio.ocupado} onClick={() => void envio.enviar(async () => { await escola.equipes(a.id, eq.map(({ id, nome, membros }) => ({ id, nome, membros }))); avisar({ texto: 'Equipes salvas' }); await recarregar(); })()}>Salvar equipes</button>
    </section>
  );
}

// Criação e edição
const paraCampo = (iso: string | null) => { if (!iso) return ''; const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };
const PADRAO: Publicacao = { modo: 'individual', prazo: null, aceitaAtraso: true, publicada: false };

export function NovaAtividade() {
  const { id = '' } = useParams(), [params] = useSearchParams(), catalogo = useCatalogo(), navegar = useNavigate(), avisar = useAvisar();
  const [c, setC] = useState<ConteudoAtividade | null>(null), meus = useCarga('projetos-atividade', () => api.listar(false)), [origem, setOrigem] = useState('');
  const abrir = async (o: string) => {
    const [tipo, k = ''] = o.split(':');
    try { setC(tipo === 'biblioteca' ? await escola.daBiblioteca(k) : tipo === 'modelo' ? atividadeDeProjeto(catalogo.modelos.find((m) => m.id === k)!.conteudo, catalogo) : tipo === 'projeto' ? atividadeDeProjeto((await api.obter(k)).conteudo, catalogo) : atividadeVazia('')); }
    catch (e) { avisar({ texto: mensagem(e), erro: true }); }
  };
  const pedida = params.get('de');
  useEffect(() => { if (pedida) void abrir(pedida); }, [pedida]); // eslint-disable-line
  return (
    <div className="max-w-5xl">
      <title>Nova atividade - Lab IoT</title>
      <Voltar para={`/turmas/${id}`}>Turma</Voltar><h1>Nova atividade</h1>
      {!c ? (pedida ? <p className="mt-4">Carregando…</p> :
        <form className="painel mt-6 max-w-2xl" onSubmit={(e) => { e.preventDefault(); void abrir(origem); }}>
          <label className="font-medium">Partir de<select className="campo mt-1 font-normal" value={origem} onChange={(e) => setOrigem(e.target.value)}><option value="">Uma atividade em branco</option>
            <optgroup label="Projetos prontos">{catalogo.modelos.map((m) => <option key={m.id} value={`modelo:${m.id}`}>{m.conteudo.nome}</option>)}</optgroup>
            {!!meus.dado?.length && <optgroup label="Meus projetos">{meus.dado.map((p) => <option key={p.id} value={`projeto:${p.id}`}>{p.nome}</option>)}</optgroup>}</select></label>
          <p className="mt-2 text-grafite">De um projeto, o Lab IoT escreve o desafio, os requisitos, as restrições e a rubrica. Você revisa antes de publicar.</p>
          <div className="mt-4 flex flex-wrap gap-2"><button className="botao botao-principal">Continuar</button><Link className="botao" to="/biblioteca">Escolher na biblioteca</Link></div>
        </form>
      ) : <FormAtividade inicial={c} publicacao={PADRAO} botao="Criar atividade" aoSalvar={async (conteudo, publicacao) => { const a = await escola.criarAtividade(id, { conteudo, publicacao }); navegar(`/atividades/${a.id}`, { replace: true }); }} />}
    </div>
  );
}
export function EditarAtividade() {
  const { id = '' } = useParams(), { dado, erro, recarregar } = useCarga(`editar-${id}`, () => escola.atividade(id)), navegar = useNavigate();
  return (
    <div className="max-w-5xl">
      <title>Editar atividade - Lab IoT</title>
      <Voltar para={`/atividades/${id}`}>Atividade</Voltar><h1>Editar atividade</h1>
      {!dado ? <Estado erro={erro} recarregar={() => void recarregar()} /> : <FormAtividade inicial={dado.atividade.conteudo} publicacao={dado.atividade.publicacao} travarModo={!!dado.trabalhos?.length} botao="Salvar atividade" aoSalvar={async (conteudo, publicacao) => { await escola.editarAtividade(id, { conteudo, publicacao }); navegar(`/atividades/${id}`); }} />}
    </div>
  );
}

function FormAtividade({ inicial, publicacao, travarModo = false, botao, aoSalvar }: { inicial: ConteudoAtividade; publicacao: Publicacao; travarModo?: boolean; botao: string; aoSalvar: (c: ConteudoAtividade, p: Publicacao) => Promise<void> }) {
  const [c, setC] = useState(inicial), [p, setP] = useState(publicacao), envio = useEnvio(), catalogo = useCatalogo(), avisar = useAvisar();
  const [apoio, setApoio] = useState(''), meus = useCarga('apoio', () => api.listar(false));
  const trocarApoio = async (v: string) => {
    setApoio(v);
    if (!v) return;
    if (v === 'nenhum') { setC({ ...c, referencia: null, inicio: 'vazio' }); return; }
    const [tipo, id = ''] = v.split(':');
    try { const r = tipo === 'modelo' ? catalogo.modelos.find((m) => m.id === id)!.conteudo : (await api.obter(id)).conteudo; setC((x) => ({ ...x, referencia: r })); } catch (e) { avisar({ texto: mensagem(e), erro: true }); }
  };
  return (
    <form className="mt-6 space-y-5" onSubmit={envio.enviar(() => aoSalvar(c, p)) as (e: FormEvent) => void}>
      <section className="painel space-y-4"><h2>Desafio</h2>
        <label className="block font-medium">Título<input className="campo mt-1 font-normal" required maxLength={160} value={c.titulo} onChange={(e) => setC({ ...c, titulo: e.target.value })} /></label>
        <div className="grid gap-4 lg:grid-cols-2">{TEXTOS_ATIVIDADE.map((k) => <label key={k} className="font-medium">{TEXTOS[k].nome}{TEXTOS[k].tipo === 'lista' && <span className="font-normal text-grafite"> (um por linha)</span>}<textarea className="campo mt-1 min-h-32 py-2 font-normal" maxLength={20_000} value={c.textos[k] ?? ''} onChange={(e) => setC({ ...c, textos: { ...c.textos, [k]: e.target.value } })} /></label>)}</div>
      </section>
      <section className="painel space-y-3"><h2>Projeto de apoio</h2>
        <p>{c.referencia ? <>Projeto atual: <strong>{c.referencia.nome}</strong>.</> : 'Nenhum. É opcional.'}</p>
        <label className="block max-w-xl font-medium">Trocar<select className="campo mt-1 font-normal" value={apoio} onChange={(e) => void trocarApoio(e.target.value)}><option value="">{c.referencia ? 'Manter o projeto atual' : 'Escolha um projeto'}</option>{(c.referencia || apoio === 'nenhum') && <option value="nenhum">Sem projeto de apoio</option>}<optgroup label="Projetos prontos">{catalogo.modelos.map((m) => <option key={m.id} value={`modelo:${m.id}`}>{m.conteudo.nome}</option>)}</optgroup>{!!meus.dado?.length && <optgroup label="Meus projetos">{meus.dado.map((x) => <option key={x.id} value={`projeto:${x.id}`}>{x.nome}</option>)}</optgroup>}</select></label>
        <fieldset disabled={!c.referencia} className="disabled:opacity-60"><legend className="font-medium">Os alunos começam com</legend>
          <label className="flex min-h-10 items-center gap-2"><input type="radio" name="inicio" className="size-5 accent-mascara" checked={c.inicio === 'vazio'} onChange={() => setC({ ...c, inicio: 'vazio' })} />Um projeto vazio, só com os requisitos. O projeto de apoio não aparece para eles.</label>
          <label className="flex min-h-10 items-center gap-2"><input type="radio" name="inicio" className="size-5 accent-mascara" checked={c.inicio === 'referencia'} onChange={() => setC({ ...c, inicio: 'referencia' })} />Uma cópia do projeto de apoio, para completar ou melhorar.</label></fieldset>
      </section>
      <section className="painel space-y-3"><h2>Entrega</h2>
        <div className="flex flex-wrap gap-4">
          <label className="w-48 font-medium">Forma<select className="campo mt-1 font-normal" disabled={travarModo} value={p.modo} onChange={(e) => setP({ ...p, modo: e.target.value as Publicacao['modo'] })}><option value="individual">Individual</option><option value="equipe">Em equipe</option></select></label>
          <label className="w-60 font-medium">Prazo<input type="datetime-local" className="campo mt-1 font-normal" value={paraCampo(p.prazo)} onChange={(e) => setP({ ...p, prazo: e.target.value ? new Date(e.target.value).toISOString() : null })} /></label>
        </div>
        {p.modo === 'equipe' && <p className="text-grafite">As equipes são formadas na página da atividade.</p>}
        <label className="flex min-h-10 items-center gap-2"><input type="checkbox" className="size-5 accent-mascara" checked={p.aceitaAtraso} onChange={(e) => setP({ ...p, aceitaAtraso: e.target.checked })} />Aceitar entregas depois do prazo, marcadas como atrasadas</label>
        <label className="flex min-h-10 items-center gap-2"><input type="checkbox" className="size-5 accent-mascara" checked={p.publicada} onChange={(e) => setP({ ...p, publicada: e.target.checked })} />Publicada: os alunos podem ver e começar</label>
      </section>
      <section className="painel"><h2>Rubrica de avaliação</h2><p className="mb-3 text-grafite">A nota vai de 0 a 10, pela média dos níveis com o peso de cada critério.</p><EditorRubrica rubrica={c.rubrica} aoMudar={(rubrica) => setC({ ...c, rubrica })} /></section>
      <div className="painel"><Erro>{envio.erro}</Erro><button className="botao botao-principal" disabled={envio.ocupado}>{botao}</button></div>
    </form>
  );
}

export function Biblioteca() {
  const { dado, erro, recarregar } = useCarga('biblioteca', escola.biblioteca), turmas = useCarga('turmas-bib', escola.turmas), { usuario } = useSessao();
  const navegar = useNavigate(), avisar = useAvisar(), [destino, setDestino] = useState(''), [excluir, setExcluir] = useState<string | null>(null), [busca, setBusca] = useState('');
  const fazer = async (f: () => Promise<unknown>, texto?: string) => { try { await f(); if (texto) avisar({ texto }); await recarregar(); } catch (e) { avisar({ texto: mensagem(e), erro: true }); } };
  async function importar(f: File) {
    let bruto: unknown;
    try { bruto = JSON.parse(await f.text()); } catch { bruto = null; }
    const r = ArquivoAtividade.safeParse(bruto);
    if (!r.success) { avisar({ texto: `"${f.name}" não é uma atividade do Lab IoT. Escolha um arquivo .atividade.json.`, erro: true }); return; }
    await fazer(() => escola.guardar(r.data.conteudo), 'Atividade importada para a biblioteca');
  }
  const ativas = turmas.dado?.turmas.filter((t) => !t.arquivada) ?? [], visiveis = dado?.filter((b) => contem(`${b.titulo} ${b.resumo} ${b.autor}`, busca)) ?? [];
  return (
    <div className="max-w-6xl">
      <title>Biblioteca - Lab IoT</title>
      <Voltar para="/turmas">Turmas</Voltar>
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h1>Biblioteca de atividades</h1><p className="text-grafite">Atividades prontas para reutilizar, comuns a todos os professores deste servidor.</p></div>
        <label className="botao cursor-pointer focus-within:ring-2"><Upload size={18} aria-hidden />Importar atividade<input type="file" accept=".json,application/json" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importar(f); }} /></label></div>
      <div className="painel mt-6">
        {!dado ? <Estado erro={erro} recarregar={() => void recarregar()} /> : !dado.length ? <p className="text-grafite">A biblioteca está vazia. Na página de uma atividade, use "Guardar na biblioteca", ou importe um arquivo de outra escola.</p> : <>
          <div className="flex flex-wrap gap-4"><label className="min-w-56 flex-1 font-medium">Buscar<input type="search" className="campo mt-1 font-normal" value={busca} onChange={(e) => setBusca(e.target.value)} /></label>
            <label className="min-w-56 flex-1 font-medium">Turma que vai receber<select className="campo mt-1 font-normal" value={destino} onChange={(e) => setDestino(e.target.value)}><option value="">Escolha a turma</option>{ativas.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}</select></label></div>
          <ul className="mt-4 divide-y divide-linha" aria-label="Atividades da biblioteca">{visiveis.map((b) => <li key={b.id} className="flex flex-wrap items-center gap-3 py-3"><div className="min-w-60 flex-1"><strong className="font-semibold">{b.titulo}</strong><p className="line-clamp-2 max-w-prose">{b.resumo}</p><p className="text-sm text-grafite">{b.autor}, {formatarData(b.criadaEm)}{b.temProjeto && ', com projeto de apoio'}</p></div>
            <button type="button" className="botao" disabled={!destino} aria-label={`Usar ${b.titulo} na turma`} onClick={() => navegar(`/turmas/${destino}/nova-atividade?de=biblioteca:${b.id}`)}>Usar na turma</button>
            <button type="button" className="botao-icone" title="Exportar" aria-label={`Exportar ${b.titulo}`} onClick={() => void fazer(async () => { const c = await escola.daBiblioteca(b.id); baixar(`${nomeArquivo(c.titulo)}.atividade.json`, JSON.stringify({ formato: 'openlab-atividade', versao: 1, conteudo: c }, null, 2), 'application/json'); })}><Download size={18} /></button>
            {(b.autorId === usuario?.id || usuario?.admin) && <button type="button" className="botao-icone" title="Tirar da biblioteca" aria-label={`Tirar ${b.titulo} da biblioteca`} onClick={() => setExcluir(b.id)}><Trash2 size={18} /></button>}</li>)}</ul>
        </>}
      </div>
      <Confirmar aberto={!!excluir} titulo="Tirar da biblioteca?" texto="As turmas que já usam esta atividade não mudam. Para guardar uma cópia, exporte antes." botao="Tirar da biblioteca" aoFechar={() => setExcluir(null)} aoConfirmar={() => { const id = excluir!; void fazer(() => escola.tirarDaBiblioteca(id), 'Atividade retirada da biblioteca'); }} />
    </div>
  );
}
