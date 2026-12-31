import {
  adicionarItem, alterarParametro, CATEGORIAS, PLACA, pendenciasDeCatalogo, paraArquivo, removerItem, resumirTrabalho, trocarPlaca, nomeArquivo, type ConteudoProjeto,
} from '@openlab/core';
import { ArrowLeft, ArrowRight, Check, CircleAlert, CircleCheck, Download, Eye, LoaderCircle, Plus, Redo2, Trash2, TriangleAlert, Undo2 } from 'lucide-react';
import { lazy, Suspense, useEffect, useState, type FormEvent } from 'react';
import { Link, NavLink, useNavigate, useParams, useSearchParams } from 'react-router';
import { api, mensagem } from '../dados/api.ts';
import { DEMO } from '../dados/edicao.ts';
import { baixar } from '../dados/arquivos.ts';
import { useAvisar, useCatalogo } from '../dados/contexto.tsx';
import type { EstadoGravacao } from '../dados/gravador.ts';
import { novoId } from '../dados/ids.ts';
import { useProjeto, type PropsAba } from '../dados/useProjeto.ts';
import { FiguraReal } from '../partes/FiguraReal.tsx';
import { Carregando } from '../partes/Basicos.tsx';
import { Vistas } from '../partes/Vistas.tsx';
import { AbaLigacoes } from './AbaLigacoes.tsx';
import { AbaVerificacao } from './AbaVerificacao.tsx';
import { Assistente } from './Assistente.tsx';
import { filtrar } from './Componentes.tsx';
import { Materiais } from './Materiais.tsx';
import { formatarData } from './Painel.tsx';
import { Voltar } from './Placas.tsx';
import { NaoEncontrada } from './Sobre.tsx';

// O editor de código e o simulador são grandes: só são carregados quando a etapa é aberta.
const AbaConstruir = lazy(() => import('./AbaConstruir.tsx').then((m) => ({ default: m.AbaConstruir })));
const AbaSimulacao = lazy(() => import('./AbaSimulacao.tsx').then((m) => ({ default: m.AbaSimulacao })));
const AbaPcb = lazy(() => import('./AbaPcb.tsx').then((m) => ({ default: m.AbaPcb })));
const AbaGabinete = lazy(() => import('./AbaGabinete.tsx').then((m) => ({ default: m.AbaGabinete })));
const AbaDocumentacao = lazy(() => import('./AbaDocumentacao.tsx').then((m) => ({ default: m.AbaDocumentacao })));
const AbaCodigo = lazy(() => import('./AbaCodigo.tsx').then((m) => ({ default: m.AbaCodigo })));

/** Em telas estreitas a faixa de etapas rola: a etapa aberta precisa aparecer. */
const mostrarAba = (li: HTMLElement | null) => { const faixa = li?.closest('nav'); if (li && faixa) faixa.scrollLeft = li.offsetLeft - faixa.offsetLeft - (faixa.clientWidth - li.offsetWidth) / 2; };
const ABAS: { id: string; nome: string }[] = [
  { id: 'ideia', nome: 'Ideia' }, { id: 'construir', nome: 'Construir' }, { id: 'componentes', nome: 'Componentes' }, { id: 'ligacoes', nome: 'Ligações' },
  { id: 'simulacao', nome: 'Simulação' }, { id: 'codigo', nome: 'Código' }, { id: 'verificacao', nome: 'Verificação' },
  { id: 'pcb', nome: 'PCB' }, { id: 'gabinete', nome: 'Gabinete' }, { id: 'documentacao', nome: 'Documentação' },
];
/** Projetar, testar e produzir: três grupos de etapas. Construir reúne as peças, as ligações e a montagem em uma tela. */
const COMECA_GRUPO = new Set(['simulacao', 'pcb']);
const TEXTO_ESTADO: Record<EstadoGravacao, string> = {
  salvo: 'Tudo salvo', pendente: 'Salvando…', salvando: 'Salvando…', erro: 'Não foi salvo', conflito: 'Não foi salvo',
};

export function Editor({ entrega = false }: { entrega?: boolean }) {
  const { id = '', aba = 'ideia' } = useParams();
  const base = `/${entrega ? 'entregas' : 'projetos'}/${id}`;
  const { conteudo, origem, gravacao, erroCarga, alterar, desfazer, refazer, podeDesfazer, podeRefazer, gravarAgora, recarregar } = useProjeto(id, entrega);
  const navegar = useNavigate();
  const avisar = useAvisar();

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      // Dentro de campos, vale o desfazer do próprio navegador.
      if (!(e.ctrlKey || e.metaKey) || (e.target as Element).closest('input, textarea, select, .cm-editor')) return;
      const t = e.key.toLowerCase();
      if (t === 'z' && !e.shiftKey) { e.preventDefault(); desfazer(); }
      else if (t === 'y' || (t === 'z' && e.shiftKey)) { e.preventDefault(); refazer(); }
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [desfazer, refazer]);

  const etapas = useEtapas(conteudo);
  if (!ABAS.some((a) => a.id === aba)) return <NaoEncontrada />;
  if (erroCarga) return <><Voltar para="/projetos">Projetos</Voltar><h1>O projeto não abriu</h1><p role="alert" className="my-3">{erroCarga}</p><button type="button" className="botao" onClick={recarregar}>Tentar de novo</button></>;
  if (!conteudo) return <Carregando>Carregando projeto…</Carregando>;

  const posicao = ABAS.findIndex((a) => a.id === aba), anterior = ABAS[posicao - 1], proxima = ABAS[posicao + 1];
  const soVer = origem.acesso === 'ver', { trabalho } = origem;
  async function exportar() {
    if (soVer || DEMO) { baixar(`${nomeArquivo(conteudo!.nome)}.openlab.json`, JSON.stringify(paraArquivo(conteudo!), null, 2), 'application/json'); return; }
    await gravarAgora();
    window.location.assign(api.urlExportar(id));
  }
  async function salvarCopia() {
    try {
      const copia = await api.criarCopia({ ...conteudo!, nome: `${conteudo!.nome.slice(0, 106)} ${soVer ? '(cópia)' : '(minha versão)'}` });
      navegar(`/projetos/${copia.id}/${aba}`);
      avisar({ texto: 'A cópia foi salva nos seus projetos' });
    } catch (e) { avisar({ texto: mensagem(e), erro: true }); }
  }

  return (
    <div className="max-w-7xl">
      <title>{`${conteudo.nome} - Lab IoT`}</title>
      <div className="print:hidden">
      {trabalho ? <Voltar para={entrega ? `/trabalhos/${trabalho.id}` : `/atividades/${trabalho.atividadeId}`}>{trabalho.titulo}</Voltar> : <Voltar para="/projetos">Projetos</Voltar>}
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="sr-only">{conteudo.nome}</h1>
        <CampoNome key={id} nome={conteudo.nome} aoMudar={(nome) => alterar((c) => ({ ...c, nome }), 'nome')} />
        <span role="status" data-estado={gravacao.estado} className={`inline-flex items-center gap-1.5 ${gravacao.estado === 'erro' || gravacao.estado === 'conflito' ? 'font-medium text-erro' : 'text-grafite'}`}>
          {soVer ? <Eye size={18} aria-hidden /> : gravacao.estado === 'salvo' ? <CircleCheck size={18} className="text-ok" aria-hidden /> : gravacao.estado === 'erro' || gravacao.estado === 'conflito' ? <CircleAlert size={18} aria-hidden /> : <LoaderCircle size={18} className="animate-spin" aria-hidden />}
          {soVer ? 'Só para ver' : TEXTO_ESTADO[gravacao.estado]}
        </span>
        <span className="flex">
          <button type="button" className="botao-icone disabled:opacity-40" title="Desfazer (Ctrl+Z)" aria-label="Desfazer" disabled={!podeDesfazer} onClick={desfazer}><Undo2 size={20} /></button>
          <button type="button" className="botao-icone disabled:opacity-40" title="Refazer (Ctrl+Y)" aria-label="Refazer" disabled={!podeRefazer} onClick={refazer}><Redo2 size={20} /></button>
        </span>
        <button type="button" className="botao" disabled={gravacao.estado === 'conflito'} onClick={() => void exportar()}><Download size={18} aria-hidden />Exportar</button>
        {origem.acesso === 'editar' && trabalho && <Link className="botao botao-principal" to={`/atividades/${trabalho.atividadeId}`} onClick={() => void gravarAgora()}>Entregar</Link>}
      </div>
      {soVer && (
        <div className="mt-4 flex flex-wrap items-center gap-3 aviso">
          <span className="min-w-64 flex-1">{origem.entrega ? `Entrega ${origem.entrega.numero} de ${origem.entrega.entreguePor}, ${formatarData(origem.entrega.entregueEm)}.` : 'Este projeto é de outra pessoa.'} Você pode simular e experimentar, mas as mudanças não são gravadas.</span>
          <button type="button" className="botao" onClick={() => void salvarCopia()}>Fazer uma cópia</button>
        </div>
      )}
      {gravacao.estado === 'erro' && (
        <div role="alert" className="mt-4 flex flex-wrap items-center gap-3 rounded-md border border-erro bg-caixa p-4">
          <span className="flex-1 whitespace-pre-wrap">{gravacao.erro} Mantenha esta página aberta para não perder a alteração.</span>
          <button type="button" className="botao" onClick={() => void gravarAgora()}>Salvar de novo</button>
        </div>
      )}
      {gravacao.estado === 'conflito' && (
        <div role="alert" className="mt-4 flex flex-wrap items-center gap-3 rounded-md border border-erro bg-caixa p-4">
          <span className="min-w-64 flex-1">Este projeto foi alterado em outra janela ou por outra pessoa. Suas últimas alterações não foram salvas nele.</span>
          <button type="button" className="botao botao-principal" onClick={() => void salvarCopia()}>Salvar a minha como cópia</button>
          <button type="button" className="botao" onClick={recarregar}>Descartar a minha e abrir a atual</button>
        </div>
      )}
      <nav aria-label="Etapas do projeto" className="relative mt-4 overflow-x-auto rounded-t-md border border-linha bg-folha">
        <ol className="flex w-max px-2">
          {ABAS.map((a, i) => (
            <li key={a.id} ref={a.id === aba ? mostrarAba : undefined} className={COMECA_GRUPO.has(a.id) ? 'ml-1 border-l border-linha pl-1' : undefined}>
              <NavLink to={`${base}/${a.id}`} aria-current={a.id === aba ? 'page' : undefined} className={`flex min-h-12 items-center gap-1.5 border-b-2 px-1.5 font-medium transition-colors 2xl:px-3 ${a.id === aba ? 'border-mascara text-mascara' : 'border-transparent text-grafite hover:text-mascara'}`}>
                <span className={`grid size-5.5 place-items-center rounded-full text-xs font-semibold ${etapas[a.id] === 'erro' ? 'bg-fio-positivo text-white' : etapas[a.id] === 'feita' ? 'bg-ok-fundo text-ok-forte' : a.id === aba ? 'bg-acao text-white' : 'bg-linha text-tinta'}`}>{etapas[a.id] === 'erro' ? <TriangleAlert size={13} aria-hidden /> : etapas[a.id] === 'feita' ? <Check size={14} aria-hidden /> : i + 1}</span>
                {a.nome}{etapas[a.id] && <span className="sr-only"> ({etapas[a.id] === 'erro' ? 'tem erros' : 'feita'})</span>}
              </NavLink>
            </li>
          ))}
        </ol>
      </nav>
      </div>
      <div className="painel-impressao rounded-b-md border border-t-0 border-linha bg-folha p-5 sm:p-6">
        {aba === 'construir' ? <Suspense fallback={<p>Abrindo a construção…</p>}><AbaConstruir {...{ conteudo, alterar, desfazer }} /></Suspense> : aba === 'documentacao' ? <Suspense fallback={<p>Abrindo a documentação…</p>}><AbaDocumentacao {...{ conteudo, alterar, desfazer }} /></Suspense> : aba === 'pcb' ? <Suspense fallback={<p>Abrindo a placa…</p>}><AbaPcb {...{ conteudo, alterar, desfazer }} /></Suspense> : aba === 'gabinete' ? <Suspense fallback={<p>Abrindo o gabinete…</p>}><AbaGabinete {...{ conteudo, alterar, desfazer }} /></Suspense> : aba === 'ideia' ? <AbaIdeia {...{ conteudo, alterar, desfazer }} /> : aba === 'ligacoes' ? <AbaLigacoes {...{ conteudo, alterar, desfazer }} /> : aba === 'simulacao' ? <Suspense fallback={<p>Abrindo a simulação…</p>}><AbaSimulacao {...{ conteudo, alterar, desfazer }} /></Suspense> : aba === 'codigo' ? <Suspense fallback={<p>Abrindo o código…</p>}><AbaCodigo {...{ conteudo, alterar, desfazer }} /></Suspense> : aba === 'verificacao' ? <AbaVerificacao {...{ conteudo, alterar, desfazer }} /> : <AbaComponentes {...{ conteudo, alterar, desfazer }} />}
      </div>
      <nav aria-label="Passar de etapa" className="mt-4 flex flex-wrap justify-between gap-2 print:hidden">
        {anterior ? <Link className="botao" to={`${base}/${anterior.id}`}><ArrowLeft size={18} aria-hidden />Voltar: {anterior.nome}</Link> : <span />}
        {proxima && <Link className="botao" to={`${base}/${proxima.id}`}>Próxima etapa: {proxima.nome}<ArrowRight size={18} aria-hidden /></Link>}
      </nav>
    </div>
  );
}

type Situacao = 'feita' | 'erro' | undefined;
/** O que já foi feito em cada etapa. Calcula depois de uma pausa, para não pesar enquanto a pessoa edita. */
function useEtapas(c: ConteudoProjeto | null): Record<string, Situacao> {
  const catalogo = useCatalogo(), [r, setR] = useState<Record<string, Situacao>>({});
  useEffect(() => {
    if (!c) return;
    const t = setTimeout(() => {
      const s = resumirTrabalho(c, catalogo), feita = (sim: boolean): Situacao => (sim ? 'feita' : undefined);
      setR({
        ideia: feita(!!c.ideia.descricao.trim() && s.requisitos > 0), construir: feita(!!c.placaId && s.pecas > 0 && s.ligacoes > 0), componentes: feita(!!c.placaId && s.pecas > 0), ligacoes: feita(s.ligacoes > 0),
        codigo: s.errosCodigo && (c.codigo.manual || c.logica.regras.length) ? 'erro' : feita(!!c.codigo.manual || c.logica.regras.length > 0),
        verificacao: s.situacao === 'com-erros' ? 'erro' : feita(s.situacao === 'revisado'),
        documentacao: feita(s.requisitos > 0 && s.testados === s.requisitos),
      });
    }, 500);
    return () => clearTimeout(t);
  }, [c, catalogo]);
  return r;
}

/** O nome não pode ficar vazio: se o campo for apagado, o último nome válido volta ao sair dele. */
function CampoNome({ nome, aoMudar }: { nome: string; aoMudar: (n: string) => void }) {
  const [texto, setTexto] = useState(nome);
  useEffect(() => { setTexto(nome); }, [nome]);
  return <input aria-label="Nome do projeto" maxLength={120} value={texto}
    className="min-w-0 flex-1 basis-72 -ml-2 rounded border border-transparent bg-transparent px-2 py-1 text-2xl font-semibold text-ellipsis  hover:border-linha focus:bg-caixa"
    onChange={(e) => { setTexto(e.target.value); if (e.target.value.trim()) aoMudar(e.target.value); }}
    onBlur={() => { if (!texto.trim()) setTexto(nome); }} />;
}

function AbaIdeia(props: PropsAba) {
  const { conteudo, alterar } = props;
  const [novo, setNovo] = useState('');
  const { ideia } = conteudo;
  const mudarIdeia = (parte: Partial<ConteudoProjeto['ideia']>, grupo?: string) => alterar((c) => ({ ...c, ideia: { ...c.ideia, ...parte } }), grupo);
  function adicionar(e: FormEvent) {
    e.preventDefault();
    if (!novo.trim()) return;
    alterar((c) => ({ ...c, ideia: { ...c.ideia, requisitos: [...c.ideia.requisitos, { id: novoId(), texto: novo.trim() }] } }));
    setNovo('');
  }
  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <div className="space-y-5">
        <label className="block font-medium">O que o dispositivo deve fazer?
          <textarea className="campo mt-1 min-h-52 py-2 font-normal" maxLength={10000} value={ideia.descricao} onChange={(e) => mudarIdeia({ descricao: e.target.value }, 'descricao')}
            placeholder="Ex.: Medir a umidade do solo e ligar a bomba quando a terra estiver seca." />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="font-medium">Autor ou equipe<input className="campo mt-1 font-normal" maxLength={120} value={conteudo.autor} onChange={(e) => alterar((c) => ({ ...c, autor: e.target.value }), 'autor')} /></label>
          <label className="font-medium">Turma<input className="campo mt-1 font-normal" maxLength={120} value={conteudo.turma} onChange={(e) => alterar((c) => ({ ...c, turma: e.target.value }), 'turma')} /></label>
        </div>
      </div>
      <section>
        <h2>Requisitos</h2>
        <p className="text-grafite">Escreva cada função que será testada no protótipo.</p>
        <ul className="mt-3 space-y-2">
          {ideia.requisitos.map((r, i) => (
            <li key={r.id} className="flex gap-1">
              <input aria-label={`Requisito ${i + 1}`} className="campo" maxLength={500} value={r.texto} onChange={(e) => mudarIdeia({ requisitos: ideia.requisitos.map((x) => (x.id === r.id ? { ...x, texto: e.target.value } : x)) }, r.id)} />
              <button type="button" className="botao-icone shrink-0" title="Remover" aria-label={`Remover requisito ${i + 1}`} onClick={() => mudarIdeia({ requisitos: ideia.requisitos.filter((x) => x.id !== r.id) })}><Trash2 size={18} /></button>
            </li>
          ))}
        </ul>
        <form onSubmit={adicionar} className="mt-3 flex gap-2">
          <input aria-label="Novo requisito" className="campo" maxLength={500} placeholder="Novo requisito" value={novo} onChange={(e) => setNovo(e.target.value)} />
          <button className="botao" disabled={ideia.requisitos.length >= 200}><Plus size={18} aria-hidden />Adicionar</button>
        </form>
      </section>
      <div className="lg:col-span-2"><Assistente {...props} /></div>
    </div>
  );
}

const VISTAS_COMPONENTES = { pecas: 'Peças', materiais: 'Lista de materiais' };

function AbaComponentes(props: PropsAba) {
  const materiais = useSearchParams()[0].get('vista') === 'materiais';
  return <>
    <div className="mb-5"><Vistas opcoes={VISTAS_COMPONENTES} atual={materiais ? 'materiais' : 'pecas'} rotulo="Vista dos componentes" /></div>
    {materiais ? <Materiais {...props} /> : <Pecas {...props} />}
  </>;
}

function Pecas({ conteudo, alterar, desfazer }: PropsAba) {
  const avisar = useAvisar();
  const { placas, componentes } = useCatalogo();
  const [busca, setBusca] = useState('');
  const [categoria, setCategoria] = useState('');
  const placa = placas.find((p) => p.id === conteudo.placaId);
  const pendencias = pendenciasDeCatalogo(conteudo, placas, componentes);
  const visiveis = filtrar(componentes, busca, categoria);
  function mudarPlaca(placaId: string | null) {
    const n = conteudo.ligacoes.filter((l) => l.de.item === PLACA || l.para.item === PLACA).length;
    alterar((c) => trocarPlaca(c, placaId));
    if (n) avisar({ texto: `Placa trocada. ${n === 1 ? 'A ligação com a placa anterior foi removida' : `As ${n} ligações com a placa anterior foram removidas`}, porque os pinos são diferentes.`, acao: { rotulo: 'Desfazer', executar: desfazer } });
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[3fr_2fr]">
      <div>
        <label className="block max-w-md font-medium">Placa controladora
          <select className="campo mt-1 font-normal" value={conteudo.placaId ?? ''} onChange={(e) => mudarPlaca(e.target.value || null)}>
            <option value="">Escolha a placa</option>
            {conteudo.placaId && !placa && <option value={conteudo.placaId}>{conteudo.placaId} (fora do catálogo)</option>}
            {placas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select>
        </label>
        {placa && <p className="mt-2 max-w-prose">{placa.resumo} <Link className="link" to={`/placas/${placa.id}`}>Ver pinagem</Link></p>}
        {pendencias.length > 0 && <ul role="alert" className="mt-4 rounded border border-erro bg-caixa p-3">{pendencias.map((p) => <li key={p.texto}>{p.texto}</li>)}</ul>}

        <h2 className="mt-7">Peças do projeto ({conteudo.itens.length})</h2>
        {conteudo.itens.length === 0 && <p className="mt-2 text-grafite">Nenhuma peça ainda. Adicione a partir da biblioteca.</p>}
        <ul className="mt-2 divide-y divide-linha" aria-label="Peças do projeto">
          {conteudo.itens.map((item) => {
            const c = componentes.find((x) => x.id === item.componenteId);
            return (
              <li key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5">
                <span className="serigrafia w-12 text-lg">{item.ref}</span>
                {c && <FiguraReal componente={c} parametros={item.parametros} className="h-12 w-16 shrink-0" />}
                <span className="min-w-40 flex-1">{c ? <Link className="hover:underline" to={`/componentes/${c.id}`}>{c.nome}</Link> : item.componenteId}</span>
                {c?.parametros.map((p) => {
                  const valor = item.parametros[p.id] ?? p.padrao;
                  return (
                    <select key={p.id} aria-label={`${p.nome} de ${item.ref}`} title={p.nome} className="campo w-auto" value={valor} onChange={(e) => alterar((x) => alterarParametro(x, item.id, p.id, e.target.value))}>
                      {!p.opcoes.includes(valor) && <option>{valor}</option>}{p.opcoes.map((o) => <option key={o}>{o}</option>)}
                    </select>
                  );
                })}
                <button type="button" className="botao-icone" title="Remover" aria-label={`Remover ${item.ref}`} onClick={() => { alterar((x) => removerItem(x, item.id)); if (conteudo.ligacoes.some((l) => l.de.item === item.id || l.para.item === item.id)) avisar({ texto: `${item.ref} e suas ligações foram removidos`, acao: { rotulo: 'Desfazer', executar: desfazer } }); }}><Trash2 size={18} /></button>
              </li>
            );
          })}
        </ul>
      </div>

      <section className="lg:border-l lg:border-linha lg:pl-8">
        <h2>Biblioteca</h2>
        <div className="mt-2 flex gap-2">
          <input type="search" aria-label="Buscar na biblioteca" placeholder="Buscar" className="campo" value={busca} onChange={(e) => setBusca(e.target.value)} />
          <select aria-label="Categoria" className="campo w-auto max-w-44" value={categoria} onChange={(e) => setCategoria(e.target.value)}>
            <option value="">Todas</option>{Object.entries(CATEGORIAS).map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
          </select>
        </div>
        {visiveis.length === 0 && <p className="mt-3">Nada encontrado. Tente outro termo.</p>}
        <ul className="mt-2 max-h-[34rem] divide-y divide-linha overflow-y-auto" aria-label="Biblioteca de componentes">
          {visiveis.map((c) => (
            <li key={c.id} className="flex items-center gap-3 py-1.5 pr-2">
              <FiguraReal componente={c} className="h-12 w-16 shrink-0" />
              <span className="flex-1">{c.nome}</span>
              <button type="button" className="botao" aria-label={`Adicionar ${c.nome}`} disabled={conteudo.itens.length >= 500} onClick={() => alterar((x) => adicionarItem(x, c, novoId()))}><Plus size={18} aria-hidden />Adicionar</button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
