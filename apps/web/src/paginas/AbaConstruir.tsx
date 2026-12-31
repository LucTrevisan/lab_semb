import { adicionarItem, listarMateriais, mesmaPonta, montarProtoboard, NOMES_SINAL, nomePinoPlaca, passosMontagem, PLACA, removerItem, verificar, type ItemProjeto, type Ligacao, type Ponta } from '@openlab/core';
import { ChevronDown, CircleCheck, Code, OctagonAlert, Play, Trash2, Usb } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ladosDoCarrinho } from '../carro/movimento.ts';
import { VistaCarro } from '../carro/VistaCarro.tsx';
import { useAvisar, useCatalogo } from '../dados/contexto.tsx';
import { novoId } from '../dados/ids.ts';
import { useLigacoes } from '../dados/useLigacoes.ts';
import type { PropsAba } from '../dados/useProjeto.ts';
import { HEX_FIO } from '../diagrama/cores.ts';
import { Diagrama } from '../diagrama/Diagrama.tsx';
import { opcoesDePinos } from '../diagrama/geometria.ts';
import { MontagemFisica } from '../montagem/MontagemFisica.tsx';
import { FiguraReal, FotoPlaca } from '../partes/FiguraReal.tsx';
import { Segmentos } from '../partes/Quadro3D.tsx';
import { Vistas } from '../partes/Vistas.tsx';
import { useGabinete, VistaGabinete } from './AbaGabinete.tsx';
import { AdicionarPeca, TabelaLigacoes } from './AbaLigacoes.tsx';
import { AbaVerificacao } from './AbaVerificacao.tsx';
import { Assistente } from './Assistente.tsx';
import { Materiais } from './Materiais.tsx';

type Modo = 'dispositivo' | 'protoboard' | 'diagrama';
const MODOS: Record<Modo, string> = { dispositivo: 'Dispositivo', protoboard: 'Protoboard', diagrama: 'Diagrama' };
const GUIAS = { pecas: 'Peças e pinos', texto: 'Pedir por texto' };
const conta = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** O projeto inteiro em uma tela: peças e pinos na lateral, montagem ao lado. Edita o mesmo circuito das outras etapas. */
export function AbaConstruir(props: PropsAba) {
  const { conteudo: c, alterar, desfazer } = props, catalogo = useCatalogo(), avisar = useAvisar(), navegar = useNavigate(), [params] = useSearchParams();
  const circuito = useLigacoes(props), { selecao, setSelecao, ligacoes, editar } = circuito;
  const [guia, setGuia] = useState<keyof typeof GUIAS>(c.placaId || c.itens.length ? 'pecas' : 'texto'), [aberta, setAberta] = useState<string | null>(null);
  const carrinho = useMemo(() => ladosDoCarrinho(c, catalogo) !== null, [c, catalogo]);
  const [escolhido, setModo] = useState<Modo | null>(null), modo = escolhido ?? (carrinho ? 'dispositivo' : 'protoboard'), [passo, setPasso] = useState<number | null>(null);
  const v = useMemo(() => verificar(c, catalogo), [c, catalogo]);
  const passos = useMemo(() => { const r = montarProtoboard(c, catalogo); return r.ok ? passosMontagem(r.montagem) : []; }, [c, catalogo]);
  const placa = catalogo.placas.find((p) => p.id === c.placaId), vazio = !placa && !c.itens.length;
  const secoes = { ver: 'Ver', materiais: `Materiais (${listarMateriais(c, catalogo).length})`, ligacoes: `Ligações (${c.ligacoes.length})`, passos: `Passos (${passos.length})`, verificacao: v.erros ? `Verificação (${conta(v.erros, 'erro', 'erros')})` : 'Verificação' };
  const pedida = params.get('vista') ?? '', secao = pedida in secoes ? (pedida as keyof typeof secoes) : 'ver';

  const elemento = selecao?.tipo === 'elemento' ? selecao.id : null;
  // Tocar em uma peça na montagem abre a ficha dela na lateral.
  useEffect(() => { if (elemento) { setAberta(elemento); setGuia('pecas'); } }, [elemento]);
  const selecionar = (id: string | null) => setSelecao(id ? { tipo: 'elemento', id } : null);
  const alternar = (id: string) => { const abrir = aberta !== id; setAberta(abrir ? id : null); selecionar(abrir ? id : null); };
  const remover = (item: ItemProjeto) => { editar((x) => removerItem(x, item.id)); setSelecao(null); setAberta(null); avisar({ texto: `${item.ref} e suas ligações foram removidos`, acao: { rotulo: 'Desfazer', executar: desfazer } }); };

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[20rem_minmax(0,1fr)]">
      <aside aria-label="Montagem do projeto" className="min-w-0 lg:sticky lg:top-4">
        <div role="tablist" aria-label="Como montar" className="grid grid-cols-2 gap-1 rounded border border-linha bg-manta p-1">
          {(Object.keys(GUIAS) as (keyof typeof GUIAS)[]).map((g) => (
            <button key={g} id={`guia-${g}`} type="button" role="tab" aria-selected={guia === g} aria-controls="painel-guia" tabIndex={guia === g ? 0 : -1} onClick={() => setGuia(g)}
              onKeyDown={(e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { const outra = g === 'pecas' ? 'texto' : 'pecas'; setGuia(outra); document.getElementById(`guia-${outra}`)?.focus(); } }}
              className="min-h-9 rounded-sm px-2 font-medium text-grafite transition-colors hover:text-mascara aria-selected:bg-folha aria-selected:text-mascara aria-selected:shadow-sm">{GUIAS[g]}</button>
          ))}
        </div>
        <Link to="?vista=verificacao" replace className={`mt-3 flex min-h-10 items-center gap-2 rounded border px-3 font-medium ${v.erros ? 'border-erro text-erro' : 'border-linha hover:border-mascara'}`}>
          {v.erros ? <OctagonAlert size={18} aria-hidden /> : <CircleCheck size={18} className={v.situacao === 'sem-circuito' ? 'text-grafite' : 'text-ok'} aria-hidden />}
          {v.situacao === 'sem-circuito' ? 'Sem circuito para verificar' : v.erros ? conta(v.erros, 'erro no circuito', 'erros no circuito') : `Sem erros${v.alertas ? `, ${conta(v.alertas, 'alerta', 'alertas')}` : ''}`}
        </Link>
        <div id="painel-guia" role="tabpanel" aria-labelledby={`guia-${guia}`} className="mt-3">
          {guia === 'texto' ? <Assistente {...props} /> : <>
            <ul className="space-y-2 lg:max-h-[calc(100dvh-15rem)] lg:overflow-y-auto lg:pr-1" aria-label="Peças do projeto">
              {placa ? <Ficha id={PLACA} titulo={placa.nome} figura={<FotoPlaca placa={placa} className="h-11 w-14 shrink-0" />} {...{ c: props.conteudo, circuito }} aberta={aberta === PLACA} aoAlternar={() => alternar(PLACA)} />
                : <li className="rounded border border-linha bg-caixa p-3">Escolha a placa na etapa <Link className="link" to="../componentes" relative="path">Componentes</Link> ou peça uma montagem por texto.</li>}
              {c.itens.map((i) => { const comp = catalogo.componentes.find((x) => x.id === i.componenteId); return <Ficha key={i.id} id={i.id} referencia={i.ref} titulo={comp?.nome ?? i.componenteId} figura={comp && <FiguraReal componente={comp} parametros={i.parametros} className="h-11 w-14 shrink-0" />} {...{ c, circuito }} aberta={aberta === i.id} aoAlternar={() => alternar(i.id)} aoRemover={() => remover(i)} />; })}
            </ul>
            <div className="mt-3"><AdicionarPeca aoAdicionar={(id) => { const comp = catalogo.componentes.find((x) => x.id === id)!, novo = novoId(); editar((x) => adicionarItem(x, comp, novo)); setAberta(novo); }} /></div>
          </>}
        </div>
      </aside>

      <div className="min-w-0">
        {c.ideia.descricao && <p className="max-w-prose">{c.ideia.descricao}</p>}
        <p className="mt-1 text-grafite">{[placa?.nome ?? 'Sem placa', conta(c.itens.length, 'peça', 'peças'), conta(c.ligacoes.length, 'ligação', 'ligações')].join(', ')}</p>
        <div className="my-4 flex flex-wrap items-center justify-between gap-3">
          <Vistas opcoes={secoes} atual={secao} rotulo="Partes da construção" />
          {secao === 'ver' && !vazio && <Segmentos rotulo="Vista da montagem" opcoes={MODOS} atual={modo} aoMudar={(m) => { setPasso(null); setModo(m); }} />}
        </div>
        {secao === 'materiais' ? <Materiais {...props} /> : secao === 'verificacao' ? <AbaVerificacao {...props} />
          : vazio ? <p className="rounded border border-linha bg-caixa p-5">O projeto ainda não tem peças. Comece pela lateral: descreva o que quer montar ou adicione a primeira peça.</p>
          : secao === 'ligacoes' ? <TabelaLigacoes conteudo={c} ligacoes={ligacoes} idSelecionado={selecao?.tipo === 'ligacao' ? selecao.id : undefined} aoSelecionar={(id) => navegar(`../ligacoes?ligacao=${encodeURIComponent(id)}`, { relative: 'path' })} aoRemover={circuito.apagarLigacao} />
          : secao === 'passos' ? (
            <ol className="max-w-3xl divide-y divide-linha border-y border-linha" aria-label="Passos da montagem">
              {passos.map((p, i) => <li key={i} className="flex gap-3 py-3"><span className="serigrafia grid size-7 shrink-0 place-items-center rounded-full bg-linha">{i + 1}</span><div className="flex-1"><p className="font-medium">{p.titulo}</p><ul className="text-grafite">{p.detalhes.map((d) => <li key={d}>{d}</li>)}</ul></div><button type="button" className="botao self-start" aria-label={`Ver o passo ${i + 1} em 3D`} onClick={() => { setPasso(i); setModo('protoboard'); navegar('?vista=ver', { replace: true }); }}>Ver em 3D</button></li>)}
            </ol>
          ) : modo === 'protoboard' ? <MontagemFisica key={passo ?? 'livre'} {...{ conteudo: c, alterar, desfazer, selecao }} modo="3d" compacta passoInicial={passo} aoSelecionar={setSelecao} />
          : modo === 'diagrama' ? <>
              <Diagrama estilo="montagem" elementos={circuito.elementos} ligacoes={ligacoes} selecao={selecao} chave={`construir/${c.placaId}`} aoSelecionar={setSelecao}
                aoMover={(id, x, y) => editar((p) => ({ ...p, posicoes: { ...p.posicoes, [id]: { ...p.posicoes[id]!, x, y } } }))}
                aoConectar={(de, para) => { const m = circuito.ligar(de, para); if (m) avisar({ texto: m, erro: true }); }} aoReligar={circuito.religar} />
              <p className="mt-2 text-sm text-grafite">Para ligar, arraste de um pino até outro. Toque em uma peça para abrir a ficha dela na lateral.</p>
            </>
          : carrinho ? <VistaCarro conteudo={c} pecaId={elemento} aoSelecionar={selecionar} /> : <Dispositivo {...props} />}
        {!vazio && <div className="mt-6 flex flex-wrap gap-2 border-t border-linha pt-4">
          <Link className="botao botao-principal" to="../simulacao" relative="path"><Play size={18} aria-hidden />Experimentar na simulação</Link>
          <Link className="botao" to="../codigo" relative="path"><Code size={18} aria-hidden />Ver o código</Link>
          <Link className="botao" to="../codigo?vista=gravar" relative="path"><Usb size={18} aria-hidden />Gravar na placa</Link>
        </div>}
      </div>
    </div>
  );
}

/** O dispositivo pronto: a placa de circuito dentro do gabinete. */
function Dispositivo({ conteudo: c }: PropsAba) {
  const { r, calculando, placa } = useGabinete(c);
  if (!r) return <p role="status" className="grid h-[30rem] place-items-center rounded border border-linha bg-manta">Montando o dispositivo…</p>;
  if (!r.ok) return <p className="rounded border border-linha bg-caixa p-5">{r.motivo}</p>;
  return <div data-dispositivo={calculando ? 'calculando' : 'pronto'}><VistaGabinete r={r} c={c} placa={placa} /></div>;
}

interface PropsFicha { id: string; referencia?: string; titulo: string; figura: React.ReactNode; c: PropsAba['conteudo']; circuito: ReturnType<typeof useLigacoes>; aberta: boolean; aoAlternar: () => void; aoRemover?: () => void }
/** Peça com um seletor por pino. Escolher outro pino leva o fio; "sem ligação" retira. */
function Ficha({ id, referencia, titulo, figura, c, circuito, aberta, aoAlternar, aoRemover }: PropsFicha) {
  const li = useRef<HTMLLIElement>(null), [livres, setLivres] = useState(false);
  useEffect(() => { if (aberta) li.current?.scrollIntoView({ block: 'nearest' }); }, [aberta]);
  const pinos = opcoesDePinos(c, useCatalogo(), id), com = (pino: string) => circuito.ligacoes.filter((l) => [l.ligacao.de, l.ligacao.para].some((p) => mesmaPonta(p, { item: id, pino })));
  const ligados = pinos.filter((p) => com(p.id).length), mostrar = id === PLACA && !livres ? ligados : pinos;
  return (
    <li ref={li} className={`rounded border ${aberta ? 'border-mascara' : 'border-linha'} bg-caixa`}>
      <button type="button" aria-expanded={aberta} onClick={aoAlternar} className="flex w-full items-center gap-3 p-2 text-left">
        {figura}
        <span className="min-w-0 flex-1"><span className="block font-medium">{referencia && <span className="serigrafia mr-1.5">{referencia}</span>}{titulo}</span><span className="block text-sm text-grafite">{pinos.length ? `${ligados.length} de ${conta(pinos.length, 'pino ligado', 'pinos ligados')}` : 'sem pinos'}</span></span>
        <ChevronDown size={18} aria-hidden className={`shrink-0 text-grafite transition-transform ${aberta ? 'rotate-180' : ''}`} />
      </button>
      {aberta && <div className="border-t border-linha p-2">
        <ul className="space-y-1.5">{mostrar.map((p) => { const l = com(p.id), eu: Ponta = { item: id, pino: p.id }; return (
          <li key={p.id} className="grid grid-cols-[6.25rem_minmax(0,1fr)] items-start gap-2">
            <span className="flex min-h-10 items-center gap-2 text-sm"><span className="size-2.5 shrink-0 rounded-full ring-1 ring-grafite/50" title={l[0] ? NOMES_SINAL[l[0].sinal] : undefined} style={l[0] ? { background: HEX_FIO[l[0].cor] } : undefined} aria-hidden /><span className="min-w-0 break-words">{p.nome}</span></span>
            <span className="space-y-1.5">{l.length ? l.map((x) => <Destino key={x.ligacao.id} {...{ c, eu, circuito }} nome={p.nome} ligacao={x.ligacao} />) : <Destino {...{ c, eu, circuito }} nome={p.nome} />}</span>
          </li>); })}</ul>
        {id === PLACA && ligados.length === 0 && !livres && <p className="text-sm text-grafite">Nenhum pino ligado.</p>}
        <div className="mt-2 flex flex-wrap gap-2">
          {id === PLACA && <button type="button" className="link min-h-9" onClick={() => setLivres(!livres)}>{livres ? 'Mostrar só os pinos ligados' : 'Mostrar também os pinos livres'}</button>}
          {aoRemover && <button type="button" className="botao" onClick={aoRemover}><Trash2 size={16} aria-hidden />Remover peça</button>}
        </div>
      </div>}
    </li>
  );
}

function Destino({ c, eu, nome, ligacao, circuito }: { c: PropsAba['conteudo']; eu: Ponta; nome: string; ligacao?: Ligacao; circuito: ReturnType<typeof useLigacoes> }) {
  const catalogo = useCatalogo(), avisar = useAvisar(), chave = (p: Ponta) => `${p.item} ${p.pino}`;
  const lado = ligacao && (mesmaPonta(ligacao.de, eu) ? 'para' : 'de'), outra = ligacao && lado ? ligacao[lado] : null, placa = catalogo.placas.find((p) => p.id === c.placaId);
  function mudar(valor: string) {
    if (!valor) { if (ligacao) circuito.apagarLigacao(ligacao.id); return; }
    const k = valor.indexOf(' '), nova: Ponta = { item: valor.slice(0, k), pino: valor.slice(k + 1) };
    if (ligacao && lado) { circuito.religar(ligacao.id, lado, nova); return; }
    const motivo = circuito.ligar(eu, nova); if (motivo) avisar({ texto: motivo, erro: true });
  }
  return (
    <select aria-label={`${nome} ligado a`} className={`campo px-2 text-sm ${outra ? '' : 'text-grafite'}`} value={outra ? chave(outra) : ''} onChange={(e) => mudar(e.target.value)}>
      <option value="">{outra ? 'Retirar a ligação' : 'Sem ligação'}</option>
      {eu.item !== PLACA && placa && <optgroup label={placa.nome}>{placa.pinos.filter((p) => p.tipo !== 'nc').map((p) => <option key={p.id} value={`${PLACA} ${p.id}`}>{nomePinoPlaca(placa, p)}</option>)}</optgroup>}
      {c.itens.filter((i) => i.id !== eu.item).map((i) => { const pinos = opcoesDePinos(c, catalogo, i.id); return pinos.length > 0 && <optgroup key={i.id} label={`${i.ref}, ${catalogo.componentes.find((x) => x.id === i.componenteId)?.nome ?? ''}`}>{pinos.map((p) => <option key={p.id} value={`${i.id} ${p.id}`}>{i.ref} {p.nome}</option>)}</optgroup>; })}
    </select>
  );
}
