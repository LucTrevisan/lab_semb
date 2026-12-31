import {
  adicionarItem, calcularRedes, CATEGORIAS, conectar, CORES_FIO, detalharLigacoes, editarLigacao, impedimento, mesmaPonta, nomePonta, NOMES_SINAL,
  PLACA, removerItem, removerLigacao, SINAIS, type Categoria, type ConteudoProjeto, type CorFio, type LigacaoDetalhada, type Ponta, type Sinal,
} from '@openlab/core';
import { FlipHorizontal2, LayoutGrid, Trash2, TriangleAlert } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useAvisar, useCatalogo } from '../dados/contexto.tsx';
import { novoId } from '../dados/ids.ts';
import type { PropsAba } from '../dados/useProjeto.ts';
import { Blocos } from '../diagrama/Blocos.tsx';
import { HEX_FIO } from '../diagrama/cores.ts';
import { Diagrama, type Selecao } from '../diagrama/Diagrama.tsx';
import { fixarPosicoes, opcoesDePinos, organizar, posicionar } from '../diagrama/geometria.ts';
import { MontagemFisica } from '../montagem/MontagemFisica.tsx';
import { Vistas } from '../partes/Vistas.tsx';

const VISTAS = { montagem: 'Montagem', protoboard: 'Protoboard', '3d': '3D', esquematico: 'Esquemático', blocos: 'Blocos' };
type Vista = keyof typeof VISTAS;
const NOME_COR: Record<CorFio, string> = { vermelho: 'Vermelho', preto: 'Preto', verde: 'Verde', roxo: 'Roxo', azul: 'Azul', laranja: 'Laranja', amarelo: 'Amarelo', branco: 'Branco', cinza: 'Cinza', marrom: 'Marrom' };

export function AbaLigacoes({ conteudo: c, alterar, desfazer }: PropsAba) {
  const catalogo = useCatalogo();
  const avisar = useAvisar();
  const [params] = useSearchParams();
  const pedida = params.get('vista') ?? '';
  const vista: Vista = pedida in VISTAS ? (pedida as Vista) : 'montagem';
  const [selecao, setSelecao] = useState<Selecao>(() => { const id = params.get('ligacao'); return id ? { tipo: 'ligacao', id } : null; });
  const fisica = vista === 'protoboard' || vista === '3d';
  const [arranjo, setArranjo] = useState(0);

  const elementos = useMemo(() => posicionar(c, catalogo), [c, catalogo]);
  const redes = useMemo(() => calcularRedes(c, catalogo), [c, catalogo]);
  const ligacoes = useMemo(() => detalharLigacoes(c, redes), [c, redes]);
  const ligacao = selecao?.tipo === 'ligacao' ? ligacoes.find((l) => l.ligacao.id === selecao.id) : undefined;
  const elemento = selecao?.tipo === 'elemento' ? elementos.find((e) => e.id === selecao.id) : undefined;
  const problemas = redes.filter((r) => r.problema);
  const editar = (mudar: (x: ConteudoProjeto) => ConteudoProjeto) => alterar((x) => mudar(fixarPosicoes(x, catalogo)));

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
  const apagarLigacao = (id: string) => {
    editar((x) => removerLigacao(x, id));
    setSelecao(null);
    avisar({ texto: 'Ligação removida', acao: { rotulo: 'Desfazer', executar: desfazer } });
  };

  const idSelecionado = ligacao?.ligacao.id;
  useEffect(() => {
    if (!idSelecionado) return;
    const tecla = (e: KeyboardEvent) => {
      if ((e.key === 'Delete' || e.key === 'Backspace') && !(e.target as Element).closest('input, select, textarea, dialog')) { e.preventDefault(); apagarLigacao(idSelecionado); }
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  });

  const lateral = (
    <>
              {ligacao && (
                <section aria-label="Ligação selecionada">
                  <h2>Ligação selecionada</h2>
                  <FormLigacao key={ligacao.ligacao.id + JSON.stringify([ligacao.ligacao.de, ligacao.ligacao.para])} conteudo={c} inicial={ligacao.ligacao} botao="Alterar pinos"
                    aoSalvar={(de, para) => { const m = impedimento(c, catalogo, de, para, ligacao.ligacao.id); if (!m) editar((x) => editarLigacao(x, ligacao.ligacao.id, { de, para })); return m; }} />
                  <Aparencia d={ligacao} aoMudar={(parte) => editar((x) => editarLigacao(x, ligacao.ligacao.id, parte))} />
                  <button type="button" className="botao mt-3" onClick={() => apagarLigacao(ligacao.ligacao.id)}><Trash2 size={18} aria-hidden />Remover ligação</button>
                </section>
              )}
              {elemento && !fisica && (
                <section aria-label="Peça selecionada">
                  <h2>{elemento.tipo === 'placa' ? elemento.placa.nome : `${elemento.ref}, ${elemento.componente.nome}`}</h2>
                  <ul className="mt-2 space-y-1 text-sm">
                    {ligacoes.filter((l) => l.ligacao.de.item === elemento.id || l.ligacao.para.item === elemento.id).map((l) => (
                      <li key={l.ligacao.id}><button type="button" className="link text-left" onClick={() => setSelecao({ tipo: 'ligacao', id: l.ligacao.id })}>{nomePonta(c, catalogo, l.ligacao.de)} com {nomePonta(c, catalogo, l.ligacao.para)}</button></li>
                    ))}
                  </ul>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {elemento.tipo === 'placa' ? <Link className="link" to={`/placas/${elemento.placa.id}`}>Ver pinagem</Link> : <>
                      {vista !== 'blocos' && <button type="button" className="botao" onClick={() => editar((x) => ({ ...x, posicoes: { ...x.posicoes, [elemento.id]: { ...x.posicoes[elemento.id]!, lado: elemento.lado === 'esq' ? 'dir' : 'esq' } } }))}><FlipHorizontal2 size={18} aria-hidden />Espelhar</button>}
                      <button type="button" className="botao" onClick={() => { editar((x) => removerItem(x, elemento.id)); setSelecao(null); avisar({ texto: `${elemento.ref} e suas ligações foram removidos`, acao: { rotulo: 'Desfazer', executar: desfazer } }); }}><Trash2 size={18} aria-hidden />Remover peça</button>
                    </>}
                  </div>
                </section>
              )}
              <section aria-label="Nova ligação"><h2>Nova ligação</h2><FormLigacao key={`nova${c.ligacoes.length}`} conteudo={c} botao="Ligar pinos" aoSalvar={ligar} /></section>
    </>
  );

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <Vistas opcoes={VISTAS} atual={vista} rotulo="Vista do circuito" />
        {vista !== 'blocos' && !fisica && <div className="flex min-w-0 flex-wrap gap-2">
          <AdicionarPeca aoAdicionar={(id) => { const comp = catalogo.componentes.find((x) => x.id === id)!; const novo = novoId(); editar((x) => adicionarItem(x, comp, novo)); if (comp.pinos.length) setSelecao({ tipo: 'elemento', id: novo }); else avisar({ texto: `${comp.nome}: incluído na lista de peças. Não aparece no diagrama porque não tem pinos.` }); }} />
          <button type="button" className="botao" disabled={!elementos.length} onClick={() => { alterar((x) => ({ ...x, posicoes: organizar(x, catalogo) })); setArranjo((n) => n + 1); }}><LayoutGrid size={18} aria-hidden />Organizar</button>
        </div>}
      </div>
      {problemas.length > 0 && (
        <ul role="alert" className="mb-3 space-y-1 rounded border border-fio-positivo bg-white p-3">
          {problemas.map((r) => <li key={r.ligacoes[0]} className="flex gap-2"><TriangleAlert size={18} className="mt-0.5 shrink-0 text-fio-positivo" aria-hidden /><span>{r.problema} <span className="text-grafite">Pinos: {r.pontas.map((p) => nomePonta(c, catalogo, p)).join(', ')}.</span></span></li>)}
        </ul>
      )}
      {elementos.length === 0
        ? <p className="rounded border border-linha bg-white p-5">Escolha a placa e as peças na etapa <Link className="link" to="../componentes" relative="path">Componentes</Link> para começar a ligar.</p>
        : fisica ? <MontagemFisica {...{ conteudo: c, alterar, desfazer, selecao }} modo={vista} aoSelecionar={setSelecao}>{lateral}</MontagemFisica> : (
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_16rem] 2xl:grid-cols-[minmax(0,1fr)_20rem]">
            <div className="min-w-0">
              {vista === 'blocos'
                ? <Blocos conteudo={c} catalogo={catalogo} redes={redes} selecao={selecao} aoSelecionar={setSelecao} />
                : <Diagrama estilo={vista} elementos={elementos} ligacoes={ligacoes} selecao={selecao} chave={`${vista}/${arranjo}/${c.placaId}`} aoSelecionar={setSelecao}
                    aoMover={(id, x, y) => editar((p) => ({ ...p, posicoes: { ...p.posicoes, [id]: { ...p.posicoes[id]!, x, y } } }))}
                    aoConectar={(de, para) => { const motivo = ligar(de, para); if (motivo) avisar({ texto: motivo, erro: true }); }} aoReligar={religar} />}
              <p className="mt-2 text-sm text-grafite">
                {vista === 'blocos' ? 'Gerado a partir das ligações. Resistores, capacitores e semicondutores ficam ocultos. Alimentação aparece quando há uma fonte no projeto.'
                  : <>Para ligar, arraste de um pino até outro ou toque em um e depois no outro. Para trocar de pino, toque no fio e arraste uma das alças brancas até o novo pino. Arraste as peças para mover e o fundo para deslocar.{vista === 'esquematico' && ' GND e alimentação aparecem como símbolos, sem fio.'}</>}
              </p>
            </div>
            <aside className="space-y-6">{lateral}</aside>
          </div>
        )}
      <Tabela conteudo={c} ligacoes={ligacoes} idSelecionado={idSelecionado} aoSelecionar={(id) => setSelecao({ tipo: 'ligacao', id })} aoRemover={apagarLigacao} />
    </div>
  );
}

function AdicionarPeca({ aoAdicionar }: { aoAdicionar: (id: string) => void }) {
  const { componentes } = useCatalogo();
  const [id, setId] = useState('');
  return (
    <form className="flex min-w-0 max-w-full gap-2" onSubmit={(e) => { e.preventDefault(); if (id) aoAdicionar(id); }}>
      <select aria-label="Peça para adicionar" className="campo w-52 min-w-0" value={id} onChange={(e) => setId(e.target.value)}>
        <option value="">Escolha uma peça</option>
        {(Object.keys(CATEGORIAS) as Categoria[]).map((cat) => <optgroup key={cat} label={CATEGORIAS[cat]}>{componentes.filter((x) => x.categoria === cat).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</optgroup>)}
      </select>
      <button className="botao shrink-0" disabled={!id}>Adicionar peça</button>
    </form>
  );
}

function FormLigacao({ conteudo, inicial, botao, aoSalvar }: { conteudo: ConteudoProjeto; inicial?: { de: Ponta; para: Ponta }; botao: string; aoSalvar: (de: Ponta, para: Ponta) => string | null }) {
  const catalogo = useCatalogo();
  const vazia: Ponta = { item: '', pino: '' };
  const [de, setDe] = useState(inicial?.de ?? vazia);
  const [para, setPara] = useState(inicial?.para ?? vazia);
  const [erro, setErro] = useState('');
  const donos = [...(conteudo.placaId ? [{ id: PLACA, nome: 'Placa' }] : []), ...conteudo.itens.map((i) => ({ id: i.id, nome: `${i.ref}, ${catalogo.componentes.find((x) => x.id === i.componenteId)?.nome ?? i.componenteId}` }))]
    .filter((d) => opcoesDePinos(conteudo, catalogo, d.id).length > 0);
  const campo = (rotulo: string, valor: Ponta, mudar: (p: Ponta) => void) => (
    <fieldset className="mt-2 grid grid-cols-[3fr_2fr] gap-2">
      <legend className="text-sm font-medium">{rotulo}</legend>
      <select aria-label={`${rotulo}: peça`} className="campo min-w-0 px-2" value={valor.item} onChange={(e) => { mudar({ item: e.target.value, pino: '' }); setErro(''); }}><option value="">Peça</option>{donos.map((d) => <option key={d.id} value={d.id}>{d.nome}</option>)}</select>
      <select aria-label={`${rotulo}: pino`} className="campo min-w-0 px-2" value={valor.pino} disabled={!valor.item} onChange={(e) => { mudar({ ...valor, pino: e.target.value }); setErro(''); }}><option value="">Pino</option>{opcoesDePinos(conteudo, catalogo, valor.item).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select>
    </fieldset>
  );
  const igual = inicial && mesmaPonta(inicial.de, de) && mesmaPonta(inicial.para, para);
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); setErro(aoSalvar(de, para) ?? ''); }}>
      {campo('Origem', de, setDe)}{campo('Destino', para, setPara)}
      {erro && <p role="alert" className="mt-2 text-fio-positivo">{erro}</p>}
      <button className="botao mt-3" disabled={!de.pino || !para.pino || igual}>{botao}</button>
    </form>
  );
}

function Aparencia({ d, aoMudar }: { d: LigacaoDetalhada; aoMudar: (p: { sinal?: Sinal | null; cor?: CorFio | null }) => void }) {
  return (
    <div className="mt-3 grid grid-cols-2 gap-2">
      <label className="text-sm font-medium">Tipo de sinal
        <select className="campo mt-1 px-2 font-normal" value={d.ligacao.sinal ?? ''} onChange={(e) => aoMudar({ sinal: (e.target.value || null) as Sinal | null })}><option value="">Automático ({NOMES_SINAL[d.rede.sinal]})</option>{SINAIS.map((s) => <option key={s} value={s}>{NOMES_SINAL[s]}</option>)}</select>
      </label>
      <label className="text-sm font-medium">Cor do fio
        <select className="campo mt-1 px-2 font-normal" value={d.ligacao.cor ?? ''} onChange={(e) => aoMudar({ cor: (e.target.value || null) as CorFio | null })}><option value="">Conforme o sinal</option>{CORES_FIO.map((x) => <option key={x} value={x}>{NOME_COR[x]}</option>)}</select>
      </label>
    </div>
  );
}

function Tabela({ conteudo, ligacoes, idSelecionado, aoSelecionar, aoRemover }: { conteudo: ConteudoProjeto; ligacoes: LigacaoDetalhada[]; idSelecionado?: string; aoSelecionar: (id: string) => void; aoRemover: (id: string) => void }) {
  const catalogo = useCatalogo();
  const partes = (p: Ponta): [string, string] => {
    const ref = p.item === PLACA ? 'Placa' : conteudo.itens.find((i) => i.id === p.item)?.ref ?? p.item;
    return [ref, nomePonta(conteudo, catalogo, p).slice(ref.length + 1)];
  };
  return (
    <section className="mt-7">
      <h2>Ligações ({ligacoes.length})</h2>
      {ligacoes.length === 0 ? <p className="mt-2 text-grafite">Nenhuma ligação ainda.</p> : (
        <div className="relative mt-2 overflow-x-auto">
          <table className="w-full min-w-xl text-left" aria-label="Ligações do projeto">
            <thead className="border-b border-linha text-sm text-grafite"><tr>{['Origem', 'Pino', 'Destino', 'Pino', 'Sinal', 'Fio', ''].map((t, i) => <th key={i} className="py-1.5 pr-4 font-semibold">{t || <span className="sr-only">Ações</span>}</th>)}</tr></thead>
            <tbody className="divide-y divide-linha">
              {ligacoes.map((d) => {
                const [de, para] = [partes(d.ligacao.de), partes(d.ligacao.para)];
                const nome = `${de.join('.')} com ${para.join('.')}`;
                return (
                  <tr key={d.ligacao.id} className={d.ligacao.id === idSelecionado ? 'bg-multimetro/25' : ''}>
                    <td className="py-0.5 pr-3 pl-1 font-semibold">{de[0]}</td><td className="py-0.5 pr-3">{de[1]}</td>
                    <td className="py-0.5 pr-3 font-semibold">{para[0]}</td><td className="py-0.5 pr-3">{para[1]}</td>
                    <td className="py-0.5 pr-3">{NOMES_SINAL[d.sinal]}</td>
                    <td className="py-0.5 pr-3 whitespace-nowrap"><span className="mr-2 inline-block h-2 w-7 rounded-full ring-1 ring-grafite/50" style={{ background: HEX_FIO[d.cor] }} />{NOME_COR[d.cor]}</td>
                    <td className="py-0.5 text-right whitespace-nowrap">
                      <button type="button" className="link min-h-10 px-2" aria-label={`Editar ${nome}`} onClick={() => aoSelecionar(d.ligacao.id)}>Editar</button>
                      <button type="button" className="botao-icone align-middle" title="Remover" aria-label={`Remover ${nome}`} onClick={() => aoRemover(d.ligacao.id)}><Trash2 size={18} /></button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
