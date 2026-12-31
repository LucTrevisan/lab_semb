import type { LigacaoDetalhada, Ponta } from '@openlab/core';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { FiguraComponente } from '../partes/FiguraComponente.tsx';
import { HEX_FIO } from './cores.ts';
import { acharPino, arredondar, fioCurvo, fioReto, limites, type Elemento, type PinoDesenho } from './geometria.ts';
import { Quadro, type QuadroRef } from './Quadro.tsx';
import { SimboloDois, SimboloRede } from './Simbolos.tsx';

export type Selecao = { tipo: 'ligacao' | 'elemento'; id: string } | null;
interface Props {
  estilo: 'montagem' | 'esquematico';
  elementos: Elemento[];
  ligacoes: LigacaoDetalhada[];
  selecao: Selecao;
  chave: string;
  aoSelecionar: (s: Selecao) => void;
  aoMover: (id: string, x: number, y: number) => void;
  aoConectar: (de: Ponta, para: Ponta) => void;
  /** Uma ponta do fio foi solta em outro pino. */
  aoReligar: (id: string, ponta: 'de' | 'para', nova: Ponta) => void;
}
type Gesto =
  | { tipo: 'mover'; id: string; dx: number; dy: number; x: number; y: number; moveu: boolean }
  | { tipo: 'fio'; de: Ponta; x: number; y: number; solto: boolean; /** Ponta de um fio existente que está sendo levada a outro pino. */ troca?: { id: string; ponta: 'de' | 'para' } };

const pontaDe = (alvo: Element | null): Ponta | null => {
  const el = alvo?.closest<SVGElement>('[data-pino]');
  return el ? { item: el.dataset.item!, pino: el.dataset.pino! } : null;
};
const COR_PINO: Record<string, string> = { alimentacao: '#c62f26', gnd: '#16191b', nc: '#ffffff' };

/** Vistas de montagem e de esquemático: mesmos elementos, posições e gestos, com desenho diferente. */
export function Diagrama({ estilo, elementos: originais, ligacoes, selecao, chave, aoSelecionar, aoMover, aoConectar, aoReligar }: Props) {
  const quadro = useRef<QuadroRef>(null);
  const [gesto, setGesto] = useState<Gesto | null>(null);
  const esquematico = estilo === 'esquematico';

  useEffect(() => {
    if (gesto?.tipo !== 'fio') return;
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') setGesto(null); };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [gesto?.tipo]);

  const elementos = gesto?.tipo !== 'mover' ? originais : originais.map((e) => {
    if (e.id !== gesto.id) return e;
    const [dx, dy] = [gesto.x - e.x, gesto.y - e.y];
    return { ...e, x: gesto.x, y: gesto.y, pinos: e.pinos.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })) };
  });

  const ehAtiva = (d: LigacaoDetalhada) => selecao?.tipo === 'ligacao' && selecao.id === d.ligacao.id;
  function pressionar(e: PointerEvent<SVGSVGElement>): boolean {
    const alvo = e.target as Element;
    const { x, y } = quadro.current!.paraMundo(e.clientX, e.clientY);
    const alca = alvo.closest<SVGElement>('[data-alca]')?.dataset.alca as 'de' | 'para' | undefined;
    const pega = alca && ligacoes.find(ehAtiva);
    if (pega) {
      setGesto({ tipo: 'fio', de: pega.ligacao[alca === 'de' ? 'para' : 'de'], x, y, solto: false, troca: { id: pega.ligacao.id, ponta: alca } });
      return true;
    }
    const ponta = pontaDe(alvo);
    if (ponta) {
      // Segundo toque de uma ligação iniciada por toque: a conclusão acontece ao soltar.
      if (gesto?.tipo !== 'fio') setGesto({ tipo: 'fio', de: ponta, x, y, solto: false });
      return true;
    }
    if (gesto?.tipo === 'fio') { setGesto(null); return false; }
    const ligacao = alvo.closest<SVGElement>('[data-ligacao]')?.dataset.ligacao;
    if (ligacao) { aoSelecionar({ tipo: 'ligacao', id: ligacao }); return true; }
    const id = alvo.closest<SVGElement>('[data-elemento]')?.dataset.elemento;
    const el = originais.find((o) => o.id === id);
    if (!el) return false;
    aoSelecionar({ tipo: 'elemento', id: el.id });
    setGesto({ tipo: 'mover', id: el.id, dx: x - el.x, dy: y - el.y, x: el.x, y: el.y, moveu: false });
    return true;
  }
  function mover(e: PointerEvent<SVGSVGElement>) {
    if (!gesto) return;
    const { x, y } = quadro.current!.paraMundo(e.clientX, e.clientY);
    if (gesto.tipo === 'fio') { setGesto({ ...gesto, x, y }); return; }
    const [nx, ny] = [arredondar(x - gesto.dx), arredondar(y - gesto.dy)];
    if (nx !== gesto.x || ny !== gesto.y) setGesto({ ...gesto, x: nx, y: ny, moveu: true });
  }
  function soltar(e: PointerEvent<SVGSVGElement>) {
    if (gesto?.tipo === 'mover') {
      setGesto(null);
      if (gesto.moveu) aoMover(gesto.id, gesto.x, gesto.y);
    } else if (gesto?.tipo === 'fio') {
      const ate = pontaDe(document.elementFromPoint(e.clientX, e.clientY));
      const mesmo = ate?.item === gesto.de.item && ate.pino === gesto.de.pino;
      if (gesto.troca) {
        setGesto(null);
        const antes = ligacoes.find((d) => d.ligacao.id === gesto.troca!.id)?.ligacao[gesto.troca.ponta];
        if (ate && antes && !(ate.item === antes.item && ate.pino === antes.pino)) aoReligar(gesto.troca.id, gesto.troca.ponta, ate);
      } else if (ate && !mesmo) { setGesto(null); aoConectar(gesto.de, ate); }
      else if (mesmo && !gesto.solto) setGesto({ ...gesto, solto: true });
      else setGesto(null);
    }
  }

  const deRede = (d: LigacaoDetalhada) => d.rede.sinal === 'gnd' || d.rede.sinal === 'alimentacao';
  const simbolosRede = new Map<string, { pino: PinoDesenho; d: LigacaoDetalhada }>();
  if (esquematico) for (const d of ligacoes.filter(deRede))
    for (const p of [d.ligacao.de, d.ligacao.para]) {
      const pino = acharPino(elementos, p);
      if (pino) simbolosRede.set(`${p.item}/${p.pino}`, { pino, d });
    }
  const origem = gesto?.tipo === 'fio' ? acharPino(elementos, gesto.de) : undefined;

  /** Pino sob o cursor enquanto um fio é puxado. */
  const destino = gesto?.tipo === 'fio' ? elementos.flatMap((e) => e.pinos).find((p) => !p.nc && p !== origem && Math.hypot(p.x - gesto.x, p.y - gesto.y) <= 10) : undefined;
  const fio = (d: LigacaoDetalhada, i: number) => {
    const a = acharPino(elementos, d.ligacao.de), b = acharPino(elementos, d.ligacao.para);
    if (!a || !b) return null;
    const ativa = ehAtiva(d);
    if (esquematico && deRede(d)) return ativa ? <path key={d.ligacao.id} d={fioCurvo(a, b)} fill="none" stroke="#a87f00" strokeWidth="2" strokeDasharray="6 5" /> : null;
    const traco = esquematico ? fioReto(a, b, i) : fioCurvo(a, b);
    const cor = esquematico && !ativa ? '#17262e' : HEX_FIO[d.cor];
    return (
      <g key={d.ligacao.id} data-ligacao={d.ligacao.id} fill="none" className="cursor-pointer" opacity={gesto?.tipo === 'fio' && gesto.troca?.id === d.ligacao.id ? 0.3 : 1}>
        <path d={traco} stroke="transparent" strokeWidth="14" />
        {ativa && <path d={traco} stroke="#f2b705" strokeWidth="9" />}
        {!esquematico && d.cor === 'branco' && <path d={traco} stroke="#7f8a90" strokeWidth="5" />}
        <path d={traco} stroke={cor} strokeWidth={esquematico ? 1.6 : 3} />
      </g>
    );
  };

  return (
    <Quadro ref={quadro} rotulo={esquematico ? 'Esquemático' : 'Diagrama de ligações'} limites={limites(elementos)} chave={chave}
      aoPressionar={pressionar} aoMover={mover} aoSoltar={soltar} aoCancelar={() => setGesto(null)} aoClicarFundo={() => aoSelecionar(null)}>
      {/* Os fios passam por trás das peças para não cobrir os nomes dos pinos. O selecionado vem à frente. */}
      {ligacoes.map((d, i) => ehAtiva(d) ? null : fio(d, i))}
      {elementos.map((el) => (
        <g key={el.id} data-elemento={el.id} className="cursor-move">
          {selecao?.tipo === 'elemento' && selecao.id === el.id && <rect x={el.x - 8} y={el.y - 8} width={el.w + 16} height={el.h + 16} rx="6" fill="#f2b705" fillOpacity=".18" stroke="#f2b705" strokeWidth="2" />}
          <Corpo el={el} esquematico={esquematico} />
        </g>
      ))}
      {ligacoes.map((d, i) => ehAtiva(d) ? fio(d, i) : null)}
      {[...simbolosRede].map(([k, { pino, d }]) => (
        <g key={k} data-ligacao={d.ligacao.id} className="cursor-pointer">
          <rect x={pino.x + (pino.lado === 'dir' ? 10 : -50)} y={pino.y - 9} width="40" height="18" fill="transparent" />
          <SimboloRede x={pino.x} y={pino.y} lado={pino.lado} sinal={d.rede.sinal as 'gnd' | 'alimentacao'} nome={d.rede.nome} />
        </g>
      ))}
      {elementos.flatMap((el) => el.pinos.map((p) => (
        <g key={`${el.id}/${p.id}`} data-item={p.nc ? undefined : el.id} data-pino={p.nc ? undefined : p.id} className={p.nc ? '' : 'cursor-crosshair'}>
          <title>{`${el.ref}, pino ${p.rotulo}`}</title>
          <circle cx={p.x} cy={p.y} r="10" fill="transparent" />
          <circle cx={p.x} cy={p.y} r={esquematico ? 2.8 : 4.5} fill={COR_PINO[p.tipo] ?? '#e2b84a'} stroke="#4b5d67" strokeWidth="1" />
          {(origem === p || destino === p) && <circle cx={p.x} cy={p.y} r="9" fill="none" stroke="#f2b705" strokeWidth="3" />}
        </g>
      )))}
      {/* As alças ficam sobre o fio, ao lado do pino, para que o pino continue livre para iniciar outra ligação. */}
      {gesto?.tipo !== 'fio' && ligacoes.filter(ehAtiva).flatMap((d) => (['de', 'para'] as const).map((ponta) => {
        const p = acharPino(elementos, d.ligacao[ponta]);
        return p && (
          <g key={ponta} data-alca={ponta} className="cursor-grab">
            <title>Arraste para outro pino</title>
            <circle cx={p.x + (p.lado === 'dir' ? 22 : -22)} cy={p.y} r="11" fill="transparent" />
            <circle cx={p.x + (p.lado === 'dir' ? 22 : -22)} cy={p.y} r="6.5" fill="#fff" stroke="#17262e" strokeWidth="2.5" />
          </g>
        );
      }))}
      {gesto?.tipo === 'fio' && origem && <path d={`M${origem.x} ${origem.y}L${gesto.x} ${gesto.y}`} stroke="#a87f00" strokeWidth="2.500" strokeDasharray="7 5" pointerEvents="none" />}
    </Quadro>
  );
}

function Corpo({ el, esquematico }: { el: Elemento; esquematico: boolean }) {
  const claro = !esquematico && el.tipo === 'placa';
  const rotulos = el.pinos.map((p) => (
    <text key={p.id} x={p.x + (p.lado === 'esq' ? 10 : -10)} y={p.y + 4} textAnchor={p.lado === 'esq' ? 'start' : 'end'} fontSize="13" className="serigrafia" fill={claro ? '#fff' : '#17262e'}>{p.rotulo}</text>
  ));
  if (el.tipo === 'dois') {
    const valor = el.componente.parametros.map((p) => el.item.parametros[p.id] ?? p.padrao).join(', ') || el.componente.nome;
    return (
      <>
        {esquematico ? <SimboloDois el={el} /> : <>
          <rect x={el.x} y={el.y - 6} width={el.w} height={el.h + 12} fill="transparent" />
          <path d={`M${el.x} ${el.y + 20}H${el.x + el.w}`} stroke="#a9b4ba" strokeWidth="3" />
          <FiguraComponente componente={el.componente} parametros={el.item.parametros} caixa={{ x: el.x + 18, y: el.y - 5, width: 64, height: 50 }} />
        </>}
        <text x={el.x + 50} y={el.y - 12} textAnchor="middle" fontSize="13" className="serigrafia" fill="#17262e">{el.ref}</text>
        <text x={el.x + 50} y={el.y + 56} textAnchor="middle" fontSize="12" className="serigrafia" fill="#4b5d67">{valor}</text>
      </>
    );
  }
  if (el.tipo === 'placa') return (
    <>
      <rect x={el.x} y={el.y} width={el.w} height={el.h} rx={esquematico ? 0 : 8} fill={esquematico ? '#fff' : el.placa.cor} stroke="#17262e" strokeWidth="1.600" />
      <text x={el.x + el.w / 2} y={el.y + 24} textAnchor="middle" fontSize="13" className="serigrafia" fill={claro ? '#fff' : '#17262e'}>{el.placa.nome}</text>
      {rotulos}
    </>
  );
  const xTexto = el.lado === 'esq' ? el.x + el.w - 10 : el.x + 10;
  return (
    <>
      <rect x={el.x} y={el.y} width={el.w} height={el.h} rx={esquematico ? 0 : 6} fill={esquematico ? '#fff' : '#eef2f4'} stroke={esquematico ? '#17262e' : '#9fb0b8'} strokeWidth="1.600" />
      <text x={el.x + 10} y={el.y + 17} fontSize="13" className="serigrafia" fill="#17262e">{el.ref}</text>
      <text x={el.x + 10} y={el.y + 32} fontSize="11.500" className="serigrafia" fill="#4b5d67">{el.componente.nome.length > 34 ? `${el.componente.nome.slice(0, 33)}…` : el.componente.nome}</text>
      {!esquematico && <FiguraComponente componente={el.componente} parametros={el.item.parametros} caixa={{ x: el.lado === 'esq' ? el.x + el.w - 98 : el.x + 8, y: el.y + 38, width: 90, height: 66 }} />}
      {esquematico && el.componente.parametros.map((p, i) => <text key={p.id} x={xTexto} y={el.y + 54 + i * 16} textAnchor={el.lado === 'esq' ? 'end' : 'start'} fontSize="12" className="serigrafia" fill="#4b5d67">{el.item.parametros[p.id] ?? p.padrao}</text>)}
      {rotulos}
    </>
  );
}
