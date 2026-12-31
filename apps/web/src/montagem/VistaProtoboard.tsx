import { areaUtil, COLUNAS, faixasResistor, furoExiste, LINHAS, nomeFuro, PLACA, xy, type FioMontado, type Montagem, type PecaMontada, type Placa } from '@openlab/core';
import { memo, useMemo, useRef, useState } from 'react';
import { HEX_FIO } from '../diagrama/cores.ts';
import { Quadro, type QuadroRef } from '../diagrama/Quadro.tsx';
import { COR_FAIXA, COR_LED, FiguraComponente } from '../partes/FiguraComponente.tsx';

/** Pixels por passo de 2,54 mm. */
const S = 16;
const REDONDAS = new Set(['buzzer', 'led', 'led-rgb', 'capacitor-eletrolitico']);

export interface PropsFisica {
  montagem: Montagem;
  pecaId: string | null;
  /** Redes em destaque. */
  redes: Set<number>;
  /** Passo da montagem: só o que já foi montado aparece. null mostra tudo. */
  visiveis: { pecas: Set<string>; fios: Set<string> } | null;
  aoSelecionarPeca: (id: string | null) => void;
  aoSelecionarFio: (f: FioMontado) => void;
}

export function VistaProtoboard({ montagem: m, pecaId, redes, visiveis, aoSelecionarPeca, aoSelecionarFio, aoMover }: PropsFisica & { aoMover: (id: string, dc: number, dy: number) => void }) {
  const quadro = useRef<QuadroRef>(null);
  const [arrasto, setArrasto] = useState<{ id: string; x0: number; y0: number; dx: number; dy: number } | null>(null);
  const alvo = useRef<{ peca?: string; fio?: string } | null>(null);
  const limites = useMemo(() => {
    const a = areaUtil(m);
    return { x: a.x * S, y: (a.y - 1) * S, w: a.w * S, h: (a.h + 2) * S };
  }, [m]);
  const fios = [...m.fios].sort((a, b) => Number(redes.has(a.rede)) - Number(redes.has(b.rede)));
  const desloca = (id: string) => (arrasto?.id === id ? `translate(${Math.round(arrasto.dx) * S} ${Math.round(arrasto.dy) * S})` : undefined);

  return (
    <Quadro ref={quadro} rotulo="Montagem na protoboard" limites={limites} chave={`${m.protoboards}/${m.placa?.id}/${m.pecas.length}`}
      aoPressionar={(e) => {
        const el = e.target as Element;
        const peca = el.closest('[data-peca]')?.getAttribute('data-peca') ?? undefined, fio = el.closest('[data-fio]')?.getAttribute('data-fio') ?? undefined;
        if (!peca && !fio) return false;
        alvo.current = { peca, fio };
        const p = m.pecas.find((x) => x.id === peca);
        if (p?.item && p.tipo === 'encaixada') { const q = quadro.current!.paraMundo(e.clientX, e.clientY); setArrasto({ id: p.id, x0: q.x, y0: q.y, dx: 0, dy: 0 }); }
        return true;
      }}
      aoMover={(e) => { if (arrasto) { const q = quadro.current!.paraMundo(e.clientX, e.clientY); setArrasto({ ...arrasto, dx: (q.x - arrasto.x0) / S, dy: (q.y - arrasto.y0) / S }); } }}
      aoSoltar={() => {
        const [dc, dy] = arrasto ? [Math.round(arrasto.dx), Math.round(arrasto.dy)] : [0, 0];
        if (arrasto && (dc || dy)) aoMover(arrasto.id, dc, dy);
        else if (alvo.current?.peca) aoSelecionarPeca(alvo.current.peca);
        else if (alvo.current?.fio) aoSelecionarFio(m.fios.find((f) => f.id === alvo.current!.fio)!);
        setArrasto(null); alvo.current = null;
      }}
      aoCancelar={() => { setArrasto(null); alvo.current = null; }}
      aoClicarFundo={() => aoSelecionarPeca(null)}>
      <Base protoboards={m.protoboards} />
      {[...m.tiras].filter(([, r]) => redes.has(r)).map(([t]) => <Tira key={t} tira={t} />)}
      {m.pecas.filter((p) => !visiveis || visiveis.pecas.has(p.id)).map((p) => (
        <g key={p.id} data-peca={p.id} className="cursor-pointer" transform={desloca(p.id)} opacity={arrasto?.id === p.id ? 0.7 : 1}>
          <Peca p={p} placa={m.placa} selecionada={p.id === pecaId} />
        </g>
      ))}
      {fios.filter((f) => !visiveis || visiveis.fios.has(f.id)).map((f) => <Fio key={f.id} f={f} destaque={redes.has(f.rede)} apagado={redes.size > 0 && !redes.has(f.rede)} />)}
      {/* Os nomes ficam por cima dos fios. */}
      <g pointerEvents="none">{m.pecas.filter((p) => p.item && (!visiveis || visiveis.pecas.has(p.id))).map((p) => <text key={p.id} transform={desloca(p.id)} x={(p.corpo.x + p.corpo.w / 2) * S} y={p.pinosPara === 'cima' ? (p.corpo.y + p.corpo.h) * S + 14 : p.corpo.y * S - 4} textAnchor="middle" className="serigrafia fill-tinta text-[13px]" stroke="#fff" strokeWidth="3.5" paintOrder="stroke">{p.ref}</text>)}</g>
    </Quadro>
  );
}

const Base = memo(function Base({ protoboards }: { protoboards: number }) {
  return <>{Array.from({ length: protoboards }, (_, k) => {
    const x0 = xy({ l: 'a', c: k * COLUNAS + 1 }).x * S;
    let furos = '';
    for (let c = 1; c <= COLUNAS; c++) for (const l of LINHAS) { const f = { l, c: k * COLUNAS + c }; if (furoExiste(f, protoboards)) { const p = xy(f); furos += `M${p.x * S - 2.5} ${p.y * S - 2.5}h5v5h-5z`; } }
    const linha = (y: number, cor: string) => <path d={`M${x0 + S} ${y * S}h${61 * S}`} stroke={cor} strokeWidth="1.6" />;
    return (
      <g key={k} data-protoboard={k + 1}>
        <rect x={x0 - 1.4 * S} y={-1.3 * S} width={64.8 * S} height={21.6 * S} rx="6" fill="#eef1ef" stroke="#aeb9bd" />
        <rect x={x0 - 1.4 * S} y={9 * S} width={64.8 * S} height={S} fill="#dce2e0" />
        {linha(-0.65, '#c62f26')}{linha(1.65, '#2f5fc0')}{linha(17.35, '#c62f26')}{linha(19.65, '#2f5fc0')}
        <path d={furos} fill="#39434a" />
        <g className="fill-grafite text-[8px]" textAnchor="middle">
          {Array.from({ length: COLUNAS }, (_, i) => i + 1).filter((c) => c === 1 || c % 5 === 0).map((c) => <g key={c}><text x={x0 + (c - 1) * S} y={3.2 * S}>{c}</text><text x={x0 + (c - 1) * S} y={16.3 * S}>{c}</text></g>)}
          {[...'abcdefghij'].map((l) => <text key={l} x={x0 - 0.9 * S} y={xy({ l, c: 1 }).y * S + 3}>{l}</text>)}
          {['T+', 'T-', 'B+', 'B-'].map((l) => <text key={l} x={x0 - 0.2 * S} y={xy({ l, c: 1 }).y * S + 4} className="text-[12px] font-bold">{l[1] === '+' ? '+' : '−'}</text>)}
        </g>
      </g>
    );
  })}</>;
});

function Tira({ tira }: { tira: string }) {
  const trilha = /^([TB][+-])(\d+)$/.exec(tira);
  const caixa = trilha ? (() => { const p = xy({ l: trilha[1]!, c: Number(trilha[2]) * COLUNAS + 3 }); return { x: p.x - 0.4, y: p.y - 0.4, width: 58.8, height: 0.8 }; })()
    : (() => { const p = xy({ l: tira.endsWith('s') ? 'a' : 'f', c: Number.parseInt(tira, 10) }); return { x: p.x - 0.4, y: p.y - 0.4, width: 0.8, height: 4.8 }; })();
  return <rect x={caixa.x * S} y={caixa.y * S} width={caixa.width * S} height={caixa.height * S} rx="4" fill="#f2b705" opacity=".5" />;
}

function Fio({ f, destaque, apagado }: { f: FioMontado; destaque: boolean; apagado: boolean }) {
  const [a, b] = [f.de, f.para], d = Math.hypot(b.x - a.x, b.y - a.y), k = Math.min(2.2, d * 0.12) / (d || 1);
  // Um leve arco separa fios que correm na mesma linha ou coluna.
  const [cx, cy] = [(a.x + b.x) / 2 + (b.y - a.y) * k, (a.y + b.y) / 2 - (b.x - a.x) * k];
  const caminho = `M${a.x * S} ${a.y * S}Q${cx * S} ${cy * S} ${b.x * S} ${b.y * S}`;
  const ponta = (e: FioMontado['de']) => (e.furo ? nomeFuro(e.furo) : e.ponta!.pino);
  return (
    <g data-fio={f.id} className="cursor-pointer" opacity={apagado ? 0.25 : 1} fill="none" strokeLinecap="round">
      <title>{`Fio ${f.cor}: ${ponta(a)} até ${ponta(b)}`}</title>
      <path d={caminho} stroke="transparent" strokeWidth="14" />
      <path d={caminho} stroke={destaque ? '#17262e' : '#ffffff'} strokeWidth={destaque ? 8 : 6.5} />
      <path d={caminho} stroke={HEX_FIO[f.cor]} strokeWidth="4.5" />
      {[a, b].map((e, i) => <circle key={i} cx={e.x * S} cy={e.y * S} r="3.6" fill="#c9d2d6" stroke={HEX_FIO[f.cor]} strokeWidth="1.8" />)}
    </g>
  );
}

function Peca({ p, placa, selecionada }: { p: PecaMontada; placa: Placa | null; selecionada: boolean }) {
  const { x, y, w, h } = { x: p.corpo.x * S, y: p.corpo.y * S, w: p.corpo.w * S, h: p.corpo.h * S };
  const borda = { stroke: selecionada ? '#f2b705' : '#39434a', strokeWidth: selecionada ? 4 : 1 };
  const pino = (px: number, py: number, k: string | number) => <rect key={k} x={px * S - 2.5} y={py * S - 2.5} width="5" height="5" fill="#d9b65c" stroke="#5b4a1c" strokeWidth=".6" />;
  if (p.id === PLACA && placa) {
    const deitada = p.tipo === 'encaixada';
    return (
      <g>
        <title>{placa.nome}</title>
        <rect x={x} y={y} width={w} height={h} rx="5" fill={placa.cor} {...borda} />
        {deitada ? <rect x={x - 4} y={y + h / 2 - 1.7 * S} width={2.6 * S} height={3.4 * S} rx="3" fill="#b9c2c7" stroke="#6d797f" />
          : <rect x={x + w / 2 - 1.7 * S} y={placa.ladoUsb === 'topo' ? y - 4 : y + h - 2.6 * S + 4} width={3.4 * S} height={2.6 * S} rx="3" fill="#b9c2c7" stroke="#6d797f" />}
        <rect x={x + w / 2 - 1.5 * S} y={y + h / 2 - 1.2 * S} width={3 * S} height={2.4 * S} rx="2" fill="#16191b" />
        {p.pernas.map((q) => {
          const info = placa.pinos.find((k) => k.id === q.pino)!, cima = q.y * S < y + h / 2, esq = q.x * S < x + w / 2;
          return (
            <g key={q.pino}>{pino(q.x, q.y, q.pino)}
              {deitada ? <text transform={`translate(${q.x * S + 3} ${q.y * S + (cima ? 7 : -7)}) rotate(-90)`} textAnchor={cima ? 'end' : 'start'} className="serigrafia fill-white text-[8px]">{info.rotulo}</text>
                : <text x={q.x * S + (esq ? 7 : -7)} y={q.y * S + 3} textAnchor={esq ? 'start' : 'end'} className="serigrafia fill-white text-[9px]">{info.rotulo}</text>}
            </g>
          );
        })}
      </g>
    );
  }
  const c = p.componente!, parametros = p.item!.parametros;
  if (p.tipo === 'fora') {
    return (
      <g>
        <title>{`${p.ref}, ${c.nome}`}</title>
        <rect x={x} y={y} width={w} height={h} rx="5" fill="#fbfcfc" {...borda} />
        <FiguraComponente componente={c} parametros={parametros} caixa={{ x: x + 2, y: y + 2, width: w - 4, height: h - 4 }} />
        {p.pernas.map((q) => { const embaixo = q.y > p.corpo.y + p.corpo.h / 2; return <g key={q.pino}>{pino(q.x, q.y, q.pino)}<text transform={`translate(${q.x * S + 3} ${q.y * S + (embaixo ? -6 : 6)}) rotate(-90)`} textAnchor={embaixo ? 'start' : 'end'} className="serigrafia fill-tinta text-[8px]" stroke="#fff" strokeWidth="2.5" paintOrder="stroke">{q.pino}</text></g>; })}
      </g>
    );
  }
  const cor = c.forma === 'led' ? COR_LED[parametros.cor ?? ''] ?? c.cor : c.cor;
  const furos = p.pernas.filter((q) => q.furo), deitado = w >= h;
  const faixas = c.forma === 'resistor' ? faixasResistor(parametros.valor ?? c.parametros[0]?.padrao ?? '') : null;
  return (
    <g>
      <title>{`${p.ref}, ${c.nome}`}</title>
      {c.fisico!.encaixe === 'flexivel' && furos.length === 2 && <path d={`M${furos[0]!.x * S} ${furos[0]!.y * S}L${furos[1]!.x * S} ${furos[1]!.y * S}`} stroke="#8d989e" strokeWidth="2.5" />}
      {REDONDAS.has(c.forma) ? <ellipse cx={x + w / 2} cy={y + h / 2} rx={w / 2} ry={h / 2} fill={cor} fillOpacity=".82" {...borda} /> : <rect x={x} y={y} width={w} height={h} rx={c.fisico!.encaixe === 'flexivel' ? 6 : 3} fill={cor} {...borda} />}
      {faixas?.map((f, i) => { const t = [0.16, 0.34, 0.52, 0.8][i]!; return deitado ? <rect key={i} x={x + w * t} y={y} width={w * 0.09} height={h} fill={COR_FAIXA[f]} /> : <rect key={i} x={x} y={y + h * t} width={w} height={h * 0.09} fill={COR_FAIXA[f]} />; })}
      {c.forma === 'diodo' && (() => { const k = p.pernas.find((q) => q.pino === 'K')!, a = p.pernas.find((q) => q.pino === 'A')!; return deitado ? <rect x={k.x > a.x ? x + w * 0.78 : x + w * 0.1} y={y} width={w * 0.12} height={h} fill="#fff" /> : <rect x={x} y={k.y > a.y ? y + h * 0.78 : y + h * 0.1} width={w} height={h * 0.12} fill="#fff" />; })()}
      {c.forma === 'botao' && <circle cx={x + w / 2} cy={y + h / 2} r={S * 0.7} fill="#3a4247" />}
      {p.pernas.map((q, i) => pino(q.x, q.y, i))}
      {c.fisico!.encaixe !== 'flexivel' && furos.map((q, i) => <text key={i} transform={`translate(${q.x * S + 3} ${y + h + 4}) rotate(-90)`} textAnchor="end" className="serigrafia fill-tinta text-[8px]" stroke="#fff" strokeWidth="2.5" paintOrder="stroke">{q.pino}</text>)}
    </g>
  );
}
