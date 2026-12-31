import { centroDaIlha, lugarDaRef, PLACA, serigrafia, VIA_D, VIA_FURO, type Pcb, type PecaPcb, type Rotas } from '@openlab/core';
import { useRef, useState } from 'react';
import { Quadro, type QuadroRef } from '../diagrama/Quadro.tsx';

/** Pixels por milímetro. */
const S = 6, PASSO = 1.27;
export const COR_CAMADA = { F: '#8fe3b4', B: '#4fa3cf' } as const;
/** Trilha que está sendo percorrida. */
const COBRE = '#ffc861', VERNIZ = '#11573a', OURO = '#e2b65c', FURO = '#0c1c17', TINTA = '#f4f7f5';
export interface Camadas { frente: boolean; verso: boolean; serigrafia: boolean; pendentes: boolean }
interface Props { pcb: Pcb; rotas: Rotas | null; camadas: Camadas; porBaixo: boolean; pecaId: string | null; rede: number | null; /** Redes mostradas até agora, enquanto o cobre é percorrido. */ percurso: number | null; aoSelecionar: (peca: string | null, rede: number | null) => void; aoMover: (id: string, x: number, y: number) => void }

export function VistaPcb({ pcb, rotas, camadas, porBaixo, pecaId, rede, percurso, aoSelecionar, aoMover }: Props) {
  const quadro = useRef<QuadroRef>(null);
  const [arrasto, setArrasto] = useState<{ id: string; x0: number; y0: number; dx: number; dy: number } | null>(null);
  const alvo = useRef<{ peca: string | null; rede: number | null } | null>(null);
  const L = pcb.largura, sentido = porBaixo ? -1 : 1;
  const dona = new Map(pcb.redes.flatMap((r, n) => r.ilhas.map((q) => [`${q.peca}:${q.ilha}`, n] as const)));
  const apagada = (n: number | undefined) => percurso !== null ? n === undefined || n > percurso : rede !== null && n !== rede;
  const trilhas = (c: 'F' | 'B') => rotas?.trilhas.filter((t) => t.camada === c && (percurso === null || t.rede <= percurso)).map((t, i) => <polyline key={`${c}${i}${t.rede === percurso}`} data-trilha={t.rede} pathLength={t.rede === percurso ? 1 : undefined} className={t.rede === percurso ? 'percorrer' : undefined} points={t.pontos.map(([x, y]) => `${x},${y}`).join(' ')} fill="none" stroke={t.rede === percurso ? COBRE : COR_CAMADA[c]} strokeWidth={t.largura} strokeLinecap="round" strokeLinejoin="round" opacity={apagada(t.rede) ? 0.16 : c === 'B' && !porBaixo && camadas.frente ? 0.7 : 0.95} />);
  const desvio = (id: string) => (arrasto?.id === id ? `translate(${Math.round(arrasto.dx / PASSO) * PASSO} ${Math.round(arrasto.dy / PASSO) * PASSO})` : undefined);

  return (
    <Quadro ref={quadro} rotulo="Placa de circuito" limites={{ x: 0, y: 0, w: L * S, h: pcb.altura * S }} chave={`${L}/${pcb.altura}/${porBaixo}`}
      aoPressionar={(e) => {
        const el = e.target as Element, peca = el.closest('[data-peca]')?.getAttribute('data-peca') ?? null, n = el.closest('[data-rede]')?.getAttribute('data-rede') ?? el.closest('[data-trilha]')?.getAttribute('data-trilha');
        if (!peca && !n) return false;
        alvo.current = { peca, rede: n === null || n === undefined ? null : Number(n) };
        if (peca) { const q = quadro.current!.paraMundo(e.clientX, e.clientY); setArrasto({ id: peca, x0: q.x, y0: q.y, dx: 0, dy: 0 }); }
        return true;
      }}
      aoMover={(e) => { if (arrasto) { const q = quadro.current!.paraMundo(e.clientX, e.clientY); setArrasto({ ...arrasto, dx: (sentido * (q.x - arrasto.x0)) / S, dy: (q.y - arrasto.y0) / S }); } }}
      aoSoltar={() => {
        const p = arrasto && pcb.pecas.find((x) => x.id === arrasto.id), [dx, dy] = arrasto ? [Math.round(arrasto.dx / PASSO) * PASSO, Math.round(arrasto.dy / PASSO) * PASSO] : [0, 0];
        if (p && (dx || dy)) { aoSelecionar(p.id, null); aoMover(p.id, p.x + dx, p.y + dy); } else if (alvo.current) aoSelecionar(alvo.current.peca, alvo.current.rede);
        setArrasto(null); alvo.current = null;
      }}
      aoCancelar={() => { setArrasto(null); alvo.current = null; }} aoClicarFundo={() => aoSelecionar(null, null)}>
      <g transform={porBaixo ? `scale(${-S} ${S}) translate(${-L} 0)` : `scale(${S})`}>
        <rect width={L} height={pcb.altura} rx="1.1" fill={VERNIZ} stroke="#0b3a27" strokeWidth="0.3" />
        {pcb.furos.map((f, i) => <circle key={i} cx={f.x} cy={f.y} r={f.d / 2 + 0.3} fill="#dfe6e8" stroke={OURO} strokeWidth="0.6" />)}
        {porBaixo ? <>{camadas.frente && trilhas('F')}{camadas.verso && trilhas('B')}</> : <>{camadas.verso && trilhas('B')}{camadas.frente && trilhas('F')}</>}
        {rotas?.vias.map((v, i) => <g key={i} opacity={apagada(v.rede) ? 0.18 : 1}><circle cx={v.x} cy={v.y} r={VIA_D / 2} fill={OURO} /><circle cx={v.x} cy={v.y} r={VIA_FURO / 2} fill={FURO} /></g>)}
        {pcb.pecas.map((p, i) => <Peca key={p.id} p={p} deslocamento={desvio(p.id)} selecionada={p.id === pecaId} serigrafiaVisivel={camadas.serigrafia} porBaixo={porBaixo} redeDe={(k) => dona.get(`${i}:${k}`)} apagada={apagada} />)}
        {camadas.pendentes && percurso === null && rotas?.pendentes.map((q, i) => { const [a, b] = [centroDaIlha(pcb.pecas[q.de.peca]!, q.de.ilha), centroDaIlha(pcb.pecas[q.para.peca]!, q.para.ilha)]; return <line key={i} data-pendente x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#ff8a7d" strokeWidth="0.4" strokeDasharray="1 0.8" pointerEvents="none" />; })}
      </g>
    </Quadro>
  );
}

function Peca({ p, deslocamento, selecionada, serigrafiaVisivel, porBaixo, redeDe, apagada }: { p: PecaPcb; deslocamento: string | undefined; selecionada: boolean; serigrafiaVisivel: boolean; porBaixo: boolean; redeDe: (ilha: number) => number | undefined; apagada: (n: number | undefined) => boolean }) {
  const f = p.pegada, controladora = p.id === PLACA, [rx, ry] = lugarDaRef(f, controladora);
  // Texto legível em qualquer giro e também na vista de baixo.
  const texto = (t: string, x: number, y: number, giro: number, tamanho: number, k: string) => { const g = (p.giro + giro) % 360, legivel = g === 180 ? 0 : g === 270 ? 90 : g; return <text key={k} transform={`translate(${x} ${y}) rotate(${p.giro}) ${porBaixo ? 'scale(-1 1) ' : ''}rotate(${porBaixo ? legivel : -legivel})`} fontSize={tamanho} textAnchor="middle" dominantBaseline="central" className="serigrafia" fill={TINTA}>{t}</text>; };
  return (
    <g data-peca={p.id} className="cursor-move" transform={deslocamento} opacity={deslocamento ? 0.7 : 1}>
      <g transform={`translate(${p.x} ${p.y}) rotate(${-p.giro})`}>
        {f.areas.map((a, i) => <rect key={i} x={a.x} y={a.y} width={a.w} height={a.h} fill={selecionada ? '#f2b705' : '#fff'} fillOpacity={selecionada ? 0.22 : 0.01} stroke={selecionada ? '#f2b705' : 'none'} strokeWidth="0.25" />)}
        {serigrafiaVisivel && <g pointerEvents="none" stroke={TINTA} strokeWidth="0.2">{serigrafia(f, controladora).map(([x1, y1, x2, y2], i) => <line key={i} {...{ x1, y1, x2, y2 }} />)}</g>}
        {f.ilhas.map((k, i) => { const n = redeDe(i); return (
          <g key={i} data-rede={n} opacity={apagada(n) ? 0.3 : 1}>
            <title>{`${p.ref}.${k.pino}`}</title>
            {k.quadrada ? <rect x={k.x - k.diametro / 2} y={k.y - k.diametro / 2} width={k.diametro} height={k.diametro} fill={OURO} fillOpacity={n === undefined ? 0.45 : 1} /> : <circle cx={k.x} cy={k.y} r={k.diametro / 2} fill={OURO} fillOpacity={n === undefined ? 0.45 : 1} />}
            <circle cx={k.x} cy={k.y} r={k.furo / 2} fill={FURO} />
          </g>); })}
        {serigrafiaVisivel && <g pointerEvents="none">{texto(p.ref, rx, ry, 0, 1.7, 'ref')}{f.legendas.map((l, i) => texto(l.texto, l.x, l.y, 90, 1.25, `l${i}`))}</g>}
      </g>
    </g>
  );
}
