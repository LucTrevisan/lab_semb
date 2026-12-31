import { encaixesDe, montarProtoboard, moverPeca, nomeFuro, nomePonta, passosMontagem, PLACA, resolverPonta, type FioMontado, type Montagem } from '@openlab/core';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useAvisar, useCatalogo } from '../dados/contexto.tsx';
import type { PropsAba } from '../dados/useProjeto.ts';
import type { Selecao } from '../diagrama/Diagrama.tsx';
import { HEX_FIO } from '../diagrama/cores.ts';
import { VistaProtoboard } from './VistaProtoboard.tsx';

// A biblioteca 3D é grande: só é carregada quando a vista é aberta.
const Vista3D = lazy(() => import('./Vista3D.tsx').then((m) => ({ default: m.Vista3D })));

interface Props extends PropsAba { modo: 'protoboard' | '3d'; selecao: Selecao; aoSelecionar: (s: Selecao) => void; /** Uma coluna só, sem a lateral de edição. */ compacta?: boolean; passoInicial?: number | null; children?: ReactNode }

/** Vistas de protoboard e 3D. As duas mostram a mesma montagem, calculada a partir das ligações do projeto. */
export function MontagemFisica({ conteudo: c, alterar, desfazer, modo, selecao, aoSelecionar, compacta = false, passoInicial = null, children }: Props) {
  const catalogo = useCatalogo();
  const avisar = useAvisar();
  const resultado = useMemo(() => montarProtoboard(c, catalogo), [c.placaId, c.itens, c.ligacoes, c.encaixes, catalogo]); // eslint-disable-line
  const m = resultado.ok ? resultado.montagem : null;
  const passos = useMemo(() => (m ? passosMontagem(m) : []), [m]);
  const [fioId, setFioId] = useState<string | null>(null);
  const [passo, setPasso] = useState<number | null>(passoInicial);
  const [tocando, setTocando] = useState(false);

  const n = passo === null ? null : Math.min(passo, passos.length - 1);
  useEffect(() => {
    if (!tocando || n === null) return;
    if (n >= passos.length - 1) { setTocando(false); return; }
    const t = setTimeout(() => setPasso(n + 1), 1600);
    return () => clearTimeout(t);
  }, [tocando, n, passos.length]);

  const visiveis = useMemo(() => {
    if (n === null) return null;
    const ate = passos.slice(0, n + 1);
    return { pecas: new Set(ate.flatMap((p) => p.pecas)), fios: new Set(ate.flatMap((p) => p.fios)) };
  }, [n, passos]);
  const novos = useMemo(() => new Set(n === null ? [] : [...passos[n]!.pecas, ...passos[n]!.fios]), [n, passos]);

  const fio = m?.fios.find((f) => f.id === fioId) ?? null;
  const pecaId = selecao?.tipo === 'elemento' ? selecao.id : null;
  const redes = useMemo(() => {
    if (!m) return new Set<number>();
    if (selecao?.tipo === 'ligacao') return new Set(m.redes.flatMap((r, i) => (r.ligacoes.includes(selecao.id) ? [i] : [])));
    return new Set(fio ? [fio.rede] : []);
  }, [m, selecao, fio]);

  if (!m) return <p role="alert" className="rounded border border-linha bg-caixa p-5">{(resultado as { motivo: string }).motivo}</p>;

  const mover = (id: string, dc: number, dy: number) => {
    const r = moverPeca(c, catalogo, m, id, dc, dy);
    if ('motivo' in r) avisar({ texto: r.motivo, erro: true });
    else alterar((x) => ({ ...x, encaixes: r.conteudo.encaixes }));
  };
  const comuns = {
    montagem: m, pecaId, redes, visiveis,
    aoSelecionarPeca: (id: string | null) => { setFioId(null); aoSelecionar(id ? { tipo: 'elemento', id } : null); },
    aoSelecionarFio: (f: FioMontado) => { aoSelecionar(null); setFioId(f.id); },
  };
  const peca = m.pecas.find((p) => p.id === pecaId);
  const ir = (i: number | null) => { setTocando(false); setPasso(i); };

  return (
    <div className={compacta ? 'space-y-5' : 'grid gap-4 xl:grid-cols-[minmax(0,1fr)_16rem] 2xl:grid-cols-[minmax(0,1fr)_20rem]'}>
      <div className="min-w-0">
        {modo === 'protoboard'
          ? <><VistaProtoboard {...comuns} aoMover={mover} />
              <p className="mt-2 text-sm text-grafite">Os furos e os fios são calculados a partir das ligações. Arraste uma peça para outro lugar da protoboard ou toque nela para mover com os botões. Os fios se refazem.</p></>
          : <Suspense fallback={<p>Abrindo o 3D…</p>}><Vista3D {...comuns} nome={c.nome} novos={novos} /></Suspense>}

        <section aria-label="Passo a passo da montagem" className="mt-5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="mr-2">Passo a passo</h2>
            <button type="button" className="botao" onClick={() => { if (tocando) setTocando(false); else { if (n === null || n >= passos.length - 1) setPasso(0); setTocando(true); } }}>{tocando ? <><Pause size={18} aria-hidden />Pausar</> : <><Play size={18} aria-hidden />Animar montagem</>}</button>
            <button type="button" className="botao-icone disabled:opacity-40" aria-label="Passo anterior" title="Passo anterior" disabled={!n} onClick={() => ir(n! - 1)}><ChevronLeft size={20} /></button>
            <button type="button" className="botao-icone disabled:opacity-40" aria-label="Próximo passo" title="Próximo passo" disabled={n === passos.length - 1} onClick={() => ir(n === null ? 0 : n + 1)}><ChevronRight size={20} /></button>
            {n !== null && <button type="button" className="link min-h-10 px-2" onClick={() => ir(null)}>Mostrar tudo montado</button>}
          </div>
          {n !== null && (
            <div aria-live="polite" className="mt-2 rounded border border-linha bg-caixa p-3">
              <p className="font-semibold">Passo {n + 1} de {passos.length}: {passos[n]!.titulo}</p>
              <ul className="mt-1">{passos[n]!.detalhes.map((d) => <li key={d}>{d}</li>)}</ul>
            </div>
          )}
          <details className="mt-2"><summary className="link min-h-10 cursor-pointer py-2">Ver todos os passos</summary>
            <ol className="mt-1 list-decimal space-y-1.5 pl-6">{passos.map((p, i) => <li key={i} className={i === n ? 'bg-multimetro/25' : ''}><button type="button" className="link text-left" onClick={() => ir(i)}>{p.titulo}</button><ul className="text-sm text-grafite">{p.detalhes.map((d) => <li key={d}>{d}</li>)}</ul></li>)}</ol>
          </details>
        </section>
      </div>
      <aside className="space-y-6">
        {fio && <FioSelecionado m={m} fio={fio} c={c} aoSelecionar={aoSelecionar} />}
        {peca && !compacta && (
          <section aria-label="Encaixe da peça">
            <h2>{peca.id === PLACA ? m.placa!.nome : `${peca.ref}, ${peca.componente!.nome}`}</h2>
            <PinosDaPeca m={m} id={peca.id} c={c} />
            {modo === 'protoboard' && peca.item && peca.tipo === 'encaixada' && (
              <div className="mt-3 flex items-center gap-1" role="group" aria-label={`Mover ${peca.ref}`}>
                <span className="mr-1">Mover</span>
                {([['esquerda', -1, 0, ArrowLeft], ['direita', 1, 0, ArrowRight], ['cima', 0, -1, ArrowUp], ['baixo', 0, 1, ArrowDown]] as const).map(([nome, dx, dy, Icone]) => (
                  <button key={nome} type="button" className="botao-icone" title={`Mover para ${nome}`} aria-label={`Mover para ${nome}`} disabled={dy !== 0 && peca.componente!.fisico!.encaixe === 'ponte'} onClick={() => mover(peca.id, dx, dy)}><Icone size={18} /></button>
                ))}
              </div>
            )}
          </section>
        )}
        {Object.keys(c.encaixes).length > 0 && modo === 'protoboard' && (
          <button type="button" className="botao" onClick={() => { const antes = JSON.stringify(encaixesDe(m)); alterar((x) => ({ ...x, encaixes: {} })); if (antes) avisar({ texto: 'As peças voltaram ao encaixe automático', acao: { rotulo: 'Desfazer', executar: desfazer } }); }}>Voltar ao encaixe automático</button>
        )}
        {children}
      </aside>
    </div>
  );
}

function PinosDaPeca({ m, id, c }: { m: Montagem; id: string; c: PropsAba['conteudo'] }) {
  const catalogo = useCatalogo();
  const peca = m.pecas.find((p) => p.id === id)!;
  const pinos = [...new Set(peca.pernas.map((q) => q.pino))].flatMap((pino) => {
    const rede = m.redes.find((r) => r.pontas.some((p) => p.item === id && p.pino === pino));
    if (id === PLACA && !rede) return [];
    const furos = peca.pernas.filter((q) => q.pino === pino && q.furo).map((q) => nomeFuro(q.furo!));
    return [{ pino, nome: nomePonta(c, catalogo, { item: id, pino }).replace(/^[^.]+\./, ''), furos, com: rede?.pontas.filter((p) => !(p.item === id && p.pino === pino)).map((p) => nomePonta(c, catalogo, p)) ?? [], descricao: id === PLACA ? '' : (resolverPonta(c, catalogo, { item: id, pino })?.pino as { descricao?: string } | undefined)?.descricao ?? '' }];
  });
  return (
    <ul className="mt-2 max-h-80 space-y-1.5 overflow-y-auto text-sm">
      {pinos.map((p) => <li key={p.pino}><strong>{p.nome}</strong>{p.furos.length > 0 && ` em ${p.furos.join(' e ')}`}. {p.descricao && <span className="text-grafite">{p.descricao}. </span>}{p.com.length ? `Ligado a ${p.com.join(', ')}.` : 'Sem ligação.'}</li>)}
    </ul>
  );
}

function FioSelecionado({ m, fio, c, aoSelecionar }: { m: Montagem; fio: FioMontado; c: PropsAba['conteudo']; aoSelecionar: (s: Selecao) => void }) {
  const catalogo = useCatalogo();
  const rede = m.redes[fio.rede]!;
  const ponta = (e: FioMontado['de']) => (e.furo ? nomeFuro(e.furo) : nomePonta(c, catalogo, e.ponta!));
  return (
    <section aria-label="Fio selecionado">
      <h2>Fio selecionado</h2>
      <p className="mt-1"><span className="mr-2 inline-block h-2 w-7 rounded-full ring-1 ring-grafite/50" style={{ background: HEX_FIO[fio.cor] }} />{ponta(fio.de)} até {ponta(fio.para)}</p>
      <p className="mt-2 text-sm">Faz parte da rede {rede.nome}, que une {rede.pontas.map((p) => nomePonta(c, catalogo, p)).join(', ')}.</p>
      <p className="mt-2 text-sm font-medium">Editar uma ligação desta rede</p>
      <ul className="text-sm">{rede.ligacoes.map((id) => { const l = c.ligacoes.find((x) => x.id === id)!; return <li key={id}><button type="button" className="link min-h-8 text-left" onClick={() => aoSelecionar({ tipo: 'ligacao', id })}>{nomePonta(c, catalogo, l.de)} com {nomePonta(c, catalogo, l.para)}</button></li>; })}</ul>
    </section>
  );
}
