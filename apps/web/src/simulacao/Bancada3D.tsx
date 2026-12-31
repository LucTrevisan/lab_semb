import { montarProtoboard, nomeSketch, PLACA, type ConteudoProjeto, type Montagem } from '@openlab/core';
import type { EstadoPeca, Retrato } from '@openlab/simulador';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useCatalogo } from '../dados/contexto.tsx';
import { Cena, type Aparencia, type Marca } from '../montagem/cena.ts';
import { COR_FLUXO, fluxosDe, type Fluxo } from '../montagem/fluxos.ts';
import { Marcar, Quadro3D, semMovimento } from '../partes/Quadro3D.tsx';
import type { GrupoControles } from './mensagens.ts';
import type { Situacao } from './useSimulacao.ts';

const n = (x: number, casas = 1) => (Math.abs(x) < 0.5 * 10 ** -casas ? 0 : x).toLocaleString('pt-BR', { maximumFractionDigits: casas });
const minutos = (us: number) => `${Math.floor(us / 6e7)}:${String(Math.floor(us / 1e6) % 60).padStart(2, '0')}`;
const LEGENDA: [Fluxo['tipo'], string][] = [['sai', 'nível alto saindo da placa'], ['entra', 'nível alto chegando à placa'], ['dados', 'conversa de dados com a peça']];
/** Tempo em que uma conversa continua visível no fio, em ms. */
const DURA = 700;

function aparencia(e: EstadoPeca): Aparencia | null {
  switch (e.tipo) {
    case 'luz': { const v = [1, 3, 5].map((i) => Number.parseInt(e.cor.slice(i, i + 2), 16) / 255) as [number, number, number]; return { tipo: 'luz', luzes: [{ cor: v.every(Number.isFinite) ? v : [1, 1, 1], brilho: e.brilho }] }; }
    case 'rgb': { const m = Math.max(e.r, e.g, e.b, 1e-6); return { tipo: 'luz', luzes: [{ cor: [e.r / m, e.g / m, e.b / m], brilho: Math.max(e.r, e.g, e.b) }] }; }
    case 'fita': return { tipo: 'luz', luzes: e.leds.map((l) => { const m = Math.max(...l, 1); return { cor: [l[0] / m, l[1] / m, l[2] / m], brilho: Math.max(...l) / 255 }; }) };
    case 'rele': return { tipo: 'luz', luzes: [{ cor: [1, 0.2, 0.15], brilho: e.ligado ? 0.25 : 0 }] };
    case 'motor': return { tipo: 'giro', voltas: e.velocidade * 1.6 };
    case 'servo': return e.angulo === null ? null : { tipo: 'angulo', graus: e.angulo };
    case 'som': return { tipo: 'som', tocando: e.tocando };
    case 'oled': case 'lcd': return e;
    default: return null;
  }
}
function valor(e: EstadoPeca | null | undefined, g: GrupoControles | undefined): string {
  switch (e?.tipo) {
    case 'luz': return e.brilho > 0.01 ? `aceso, ${n(e.mA)} mA` : 'apagado';
    case 'rgb': return Math.max(e.r, e.g, e.b) > 0.01 ? `R ${n(e.r * 100, 0)}% G ${n(e.g * 100, 0)}% B ${n(e.b * 100, 0)}%` : 'apagado';
    case 'fita': return `${e.leds.filter((l) => l.some(Boolean)).length} de ${e.leds.length} acesos`;
    case 'motor': return `${n(e.volts)} V`;
    case 'motores': return e.motores.map((m) => `${n(m.volts)} V`).join(' / ');
    case 'servo': return e.angulo === null ? 'sem sinal' : `${n(e.angulo, 0)}°`;
    case 'rele': return e.ligado ? 'acionado' : 'em repouso';
    case 'som': return e.tocando ? `${n(e.hz, 0)} Hz` : 'em silêncio';
    case 'medida': return `${n(e.valor, 2)} ${e.unidade}`;
  }
  return (g?.controles ?? []).filter((c) => c.tipo === 'numero').slice(0, 2).map((c) => `${n(Number(c.valor))}${c.unidade ? ` ${c.unidade}` : ''}`).join(', ');
}

interface Props { conteudo: ConteudoProjeto; retrato: Retrato | null; grupos: GrupoControles[]; situacao: Situacao }
export default function Bancada3D({ conteudo, ...resto }: Props) {
  const catalogo = useCatalogo(), { itens, ligacoes, placaId, encaixes } = conteudo, atual = useRef(conteudo); atual.current = conteudo;
  // biome-ignore lint: só estas partes do projeto mudam a montagem.
  const r = useMemo(() => montarProtoboard(atual.current, catalogo), [itens, ligacoes, placaId, encaixes, catalogo]);
  if (!r.ok) return <p className="rounded border border-linha bg-caixa p-4">{r.motivo} A simulação funciona sem o 3D.</p>;
  if (!r.montagem.pecas.length) return <p className="rounded border border-linha bg-caixa p-4">O projeto ainda não tem peças para montar.</p>;
  return <Montada montagem={r.montagem} arquivo={`${nomeSketch(conteudo.nome)}-simulacao`} {...resto} />;
}

function Montada({ montagem, arquivo, retrato, grupos, situacao }: Omit<Props, 'conteudo'> & { montagem: Montagem; arquivo: string }) {
  const [cena, setCena] = useState<Cena | null>(null), [sinais, setSinais] = useState(true), [valores, setValores] = useState(true), [interior, setInterior] = useState(false), [separadas, setSeparadas] = useState(false);
  const camada = useRef<HTMLDivElement>(null), conversas = useRef(new Map<string, { acessos: number; ate: number }>());
  const correndo = situacao === 'rodando';

  useEffect(() => { cena?.aplicar({ explosao: separadas ? 1 : 0, fios: true, interior, visiveis: null, pecaId: null, redes: new Set(), animar: !semMovimento() }); }, [cena, interior, separadas]);
  useEffect(() => {
    if (!cena) return;
    if (!retrato) { conversas.current.clear(); cena.simular(null, new Map(), false); return; }
    const agora = performance.now(), ativas = new Set<string>();
    for (const p of retrato.pecas) { const k = conversas.current.get(p.itemId), novo = p.acessos > (k?.acessos ?? 0); const ate = novo ? agora + DURA : k?.ate ?? 0; conversas.current.set(p.itemId, { acessos: p.acessos, ate }); if (ate > agora) ativas.add(p.itemId); }
    const pecas = new Map(retrato.pecas.flatMap((p) => { const a = p.estado && aparencia(p.estado); return a ? [[p.itemId, a] as const] : []; }));
    cena.simular(sinais && !semMovimento() ? fluxosDe(montagem, retrato, ativas) : null, pecas, correndo);
  }, [cena, retrato, sinais, correndo, montagem]);

  /** As etiquetas acompanham as peças a cada quadro, direto nos elementos. */
  const posicionar = (marcas: Marca[]) => {
    const el = camada.current; if (!el) return;
    const por = new Map(marcas.map((m) => [m.id, m])), postas: { x: number; y: number; w: number }[] = [];
    for (const b of [...el.querySelectorAll<HTMLElement>('[data-valor]')].sort((a, c) => (por.get(a.dataset.valor!)?.y ?? 0) - (por.get(c.dataset.valor!)?.y ?? 0))) {
      const m = por.get(b.dataset.valor!), w = b.offsetWidth; if (!m || m.x < 0 || m.x > el.clientWidth || m.y < 0 || m.y > el.clientHeight) { b.style.visibility = 'hidden'; continue; }
      const x = Math.max(4, Math.min(el.clientWidth - w - 4, m.x - w / 2)); let y = Math.max(40, m.y - 34);
      // Desce até não cobrir outra etiqueta.
      for (let i = 0; i < 12 && postas.some((q) => Math.abs(q.y - y) < 26 && x < q.x + q.w + 4 && q.x < x + w + 4); i++) y += 9;
      postas.push({ x, y, w }); b.style.visibility = ''; b.style.transform = `translate(${x}px, ${y}px)`;
    }
  };
  const aoMarcar = useRef(posicionar); aoMarcar.current = posicionar;

  return <>
    <Quadro3D<Cena> key={chaveDa(montagem)} criar={(c) => new Cena(c, montagem, () => {}, (m) => aoMarcar.current(m))} aoAbrir={setCena} rotulo="Montagem em 3D durante a simulação" arquivo={arquivo} global="bancadaOpenLab" falhou="A simulação funciona sem ele." altura="h-[30rem]">
      <div ref={camada} hidden={!valores || !retrato} className="pointer-events-none absolute inset-0 overflow-hidden">
        {montagem.pecas.filter((p) => p.id !== PLACA).map((p) => { const t = retrato ? valor(retrato.pecas.find((q) => q.itemId === p.id)?.estado, grupos.find((g) => g.itemId === p.id)) : ''; return t && <span key={p.id} data-valor={p.id} className="absolute top-0 left-0 rounded-sm bg-marinho px-1.5 py-0.5 text-xs whitespace-nowrap text-white"><strong className="serigrafia mr-1">{p.ref}</strong>{t}</span>; })}
      </div>
      {retrato && <p className="absolute top-2 left-2 flex items-center gap-2 rounded bg-marinho px-2.5 py-1 text-sm text-white"><span className={`size-2.5 rounded-full ${correndo ? 'bg-[#ff5a4f]' : 'bg-white/50'}`} aria-hidden />{correndo ? 'Rodando' : situacao === 'pausada' ? 'Pausada' : 'Parada'} {minutos(retrato.us)}</p>}
    </Quadro3D>
    <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1">
      <Marcar rotulo="Sinais nos fios" valor={sinais} aoMudar={setSinais} /><Marcar rotulo="Valores" valor={valores} aoMudar={setValores} /><Marcar rotulo="Ver por dentro" valor={interior} aoMudar={setInterior} /><Marcar rotulo="Separar peças" valor={separadas} aoMudar={setSeparadas} />
      <button type="button" className="botao" disabled={!cena} onClick={() => cena?.olhar('livre')}>Centralizar</button><button type="button" className="botao" disabled={!cena} onClick={() => cena?.olhar('cima')}>Ver de cima</button>
    </div>
    {sinais && <ul className="mt-1 flex flex-wrap gap-x-5 text-sm">{LEGENDA.map(([t, nome]) => <li key={t} className="flex items-center gap-2"><span className="size-3 rounded-full border border-borda-campo" style={{ background: COR_FLUXO[t] }} aria-hidden />{nome}</li>)}</ul>}
    <p className="mt-1 text-sm text-grafite">Os pulsos indicam o sentido do sinal, em ritmo lento para o olho acompanhar. Eles não representam corrente nem cada bit transmitido.{semMovimento() && ' O sistema pede menos movimento: os pulsos estão desligados.'}</p>
  </>;
}
const chaves = new WeakMap<Montagem, number>(); let serie = 0;
/** Uma montagem nova pede uma cena nova. */
function chaveDa(m: Montagem) { let k = chaves.get(m); if (k === undefined) { k = ++serie; chaves.set(m, k); } return k; }
