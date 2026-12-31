import type { Controle, EstadoPeca, RetratoPeca } from '@openlab/simulador';
import { useEffect, useRef, useState, type FormEvent } from 'react';

const v = (n: number, casas = 1) => (Math.abs(n) < 0.5 * 10 ** -casas ? 0 : n).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
const ALIMENTACAO = { sem: 'Sem alimentação', baixa: 'Alimentação baixa demais', alta: 'Tensão acima do limite' } as const;

/** O brilho percebido não é proporcional à corrente: sem a raiz, um LED fraco pareceria apagado. */
const visivel = (b: number) => Math.sqrt(Math.max(0, Math.min(1, b)));
function Lampada({ cor, brilho, menor }: { cor: string; brilho: number; menor?: boolean }) {
  const b = visivel(brilho);
  return <svg viewBox="0 0 40 40" className={menor ? 'size-6' : 'size-12'} aria-hidden>{b > 0.03 && <circle cx="20" cy="20" r="19" fill={cor} opacity={b * 0.3} />}<circle cx="20" cy="20" r="12" fill="#fff" stroke="var(--color-grafite)" strokeWidth="1.5" /><circle cx="20" cy="20" r="11.2" fill={cor} opacity={0.12 + b * 0.88} /></svg>;
}
function Oled({ pixels, ligado }: { pixels: Uint8Array; ligado: boolean }) {
  const tela = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = tela.current!.getContext('2d')!, img = c.createImageData(128, 64);
    for (let y = 0; y < 64; y++) for (let x = 0; x < 128; x++) {
      const aceso = ligado && (pixels[x + (y >> 3) * 128]! >> (y & 7)) & 1, i = (y * 128 + x) * 4;
      img.data[i] = aceso ? 234 : 11; img.data[i + 1] = aceso ? 246 : 19; img.data[i + 2] = aceso ? 255 : 26; img.data[i + 3] = 255;
    }
    c.putImageData(img, 0, 0);
  }, [pixels, ligado]);
  return <canvas ref={tela} width={128} height={64} role="img" aria-label={ligado ? 'Tela do display OLED' : 'Display OLED apagado'} className="w-full max-w-64 border-4 border-[#0b131a] [image-rendering:pixelated]" />;
}
function Lcd({ linhas, luz, ligado }: { linhas: string[]; luz: boolean; ligado: boolean }) {
  return (
    <div role="img" aria-label={ligado ? `Display LCD: ${linhas.map((l) => l.trim()).join(' / ')}` : 'Display LCD apagado'} className={`w-max max-w-full overflow-x-auto rounded border-4 border-marinho p-2 ${luz && ligado ? 'bg-[#bfd730] text-marinho' : 'bg-[#6d7a2c] text-marinho/80'}`}>
      {linhas.map((l, i) => <div key={i} className="flex gap-px font-mono text-base leading-6">{[...(ligado ? l : ''.padEnd(16))].map((ch, k) => <span key={k} className="grid h-6 w-3.5 place-items-center bg-black/8">{ch === ' ' ? '\u00a0' : ch}</span>)}</div>)}
    </div>
  );
}
/** Giro proporcional à tensão média. Parado, o traço fica parado. */
function Motor({ volts, velocidade, nome }: { volts: number; velocidade?: number; nome?: string }) {
  const giro = velocidade ?? (Math.abs(volts) < 1 ? 0 : volts / 6), rapidez = Math.min(1, Math.abs(giro));
  return (
    <span className="flex items-center gap-3"><svg viewBox="0 0 40 40" className="papel size-12" aria-hidden><circle cx="20" cy="20" r="17" fill="#fff" stroke="var(--color-grafite)" strokeWidth="2" />
      <g className={rapidez > 0.02 ? 'origin-center animate-spin' : ''} style={rapidez > 0.02 ? { animationDuration: `${0.5 / rapidez}s`, animationDirection: giro < 0 ? 'reverse' : 'normal' } : undefined}><path d="M20 5V35" stroke="var(--color-mascara)" strokeWidth="4" /><circle cx="20" cy="8" r="3" fill="var(--color-mascara)" /></g></svg>
      <span>{nome && <span className="block font-medium">{nome}</span>}{rapidez > 0.02 ? (giro > 0 ? 'Girando para a frente' : 'Girando para trás') : 'Parado'}, {v(volts)} V</span></span>
  );
}

export function EstadoVisivel({ e }: { e: EstadoPeca }) {
  switch (e.tipo) {
    case 'luz': return <span className="flex items-center gap-3"><Lampada cor={e.cor} brilho={e.brilho} /><span>{e.brilho > 0.01 ? `Aceso, ${v(e.mA)} mA` : 'Apagado'}</span></span>;
    case 'rgb': { const m = Math.max(e.r, e.g, e.b), k = (c: number) => Math.round(255 * (m ? c / m : 1)); return <span className="flex items-center gap-3"><Lampada cor={`rgb(${k(e.r)} ${k(e.g)} ${k(e.b)})`} brilho={m} /><span>{m > 0.01 ? `Vermelho ${Math.round(e.r * 100)} %, verde ${Math.round(e.g * 100)} %, azul ${Math.round(e.b * 100)} %` : 'Apagado'}</span></span>; }
    case 'fita': { const acesos = e.leds.filter((l) => l.some(Boolean)).length; return <div><div className="flex flex-wrap">{e.leds.map((l, i) => { const m = Math.max(...l); return <Lampada key={i} menor cor={m ? `rgb(${l.map((c) => Math.round((c / m) * 255)).join(' ')})` : '#888'} brilho={m / 255} />; })}</div><p>{acesos} de {e.leds.length} LEDs acesos</p></div>; }
    case 'motor': return <Motor volts={e.volts} velocidade={e.velocidade} />;
    case 'motores': return <div className="space-y-2">{e.motores.map((m) => <Motor key={m.nome} {...m} />)}</div>;
    case 'servo': return <span className="flex items-center gap-3"><svg viewBox="0 0 40 24" className="papel h-10 w-16" aria-hidden><path d="M3 21A17 17 0 0 1 37 21Z" fill="#fff" stroke="var(--color-grafite)" strokeWidth="1.5" />{e.angulo !== null && <path d={`M20 21L${20 - 15 * Math.cos((e.angulo * Math.PI) / 180)} ${21 - 15 * Math.sin((e.angulo * Math.PI) / 180)}`} stroke="var(--color-mascara)" strokeWidth="3" strokeLinecap="round" />}</svg><span>{e.angulo === null ? 'Sem sinal de posição' : `${e.angulo}°`}</span></span>;
    case 'rele': return <span className="flex items-center gap-3"><svg viewBox="0 0 48 24" className="h-8 w-16" aria-hidden><path d="M2 16H16M32 16H46" stroke="var(--color-tinta)" strokeWidth="2.5" /><path d={e.ligado ? 'M16 16H32' : 'M16 16L31 6'} stroke="var(--color-tinta)" strokeWidth="2.5" strokeLinecap="round" /><circle cx="16" cy="16" r="2.5" /><circle cx="32" cy="16" r="2.5" /></svg><span>{e.ligado ? 'Acionado: COM ligado a NO' : 'Em repouso: COM ligado a NC'}</span></span>;
    case 'som': return <span>{e.tocando ? `Tocando${e.hz ? `, ${Math.round(e.hz)} Hz` : ''}` : 'Em silêncio'}</span>;
    case 'lcd': return <Lcd {...e} />;
    case 'oled': return <Oled {...e} />;
    case 'texto': return <div><p className="text-grafite">{e.rotulo}</p><pre className="max-h-32 min-h-9 overflow-auto rounded border border-linha bg-caixa p-2 text-sm whitespace-pre-wrap">{e.texto.replaceAll('\r', '')}</pre></div>;
    case 'medida': return <span>{e.rotulo}: {v(e.valor, 2)} {e.unidade}</span>;
  }
}

type Definir = (id: string, valor: number | string) => void;
export function CampoControle({ c, definir }: { c: Controle; definir: Definir }) {
  const nota = c.nota && <p className="text-sm text-grafite">{c.nota}</p>;
  if (c.tipo === 'aperto') return <Aperto c={c} definir={definir} />;
  if (c.tipo === 'chave') return <div><label className="flex min-h-10 items-center gap-2"><input type="checkbox" className="size-5 accent-mascara" checked={Number(c.valor) === 1} onChange={(e) => definir(c.id, e.target.checked ? 1 : 0)} />{c.nome}</label>{nota}</div>;
  if (c.tipo === 'texto') return <Texto c={c} definir={definir} />;
  const min = c.min ?? 0, max = c.max ?? 100, n = Number(c.valor), passo = c.passo ?? 1;
  const casas = passo < 1 ? Math.min(3, Math.ceil(-Math.log10(passo))) : 0;
  // Na escala logarítmica, o cursor anda em proporções iguais: de 1 a 10 ocupa o mesmo espaço que de 10 a 100.
  const lo = Math.log10(Math.max(min, 0.1)), hi = Math.log10(Math.max(max, 1));
  const prender = (x: number) => Math.min(max, Math.max(min, Math.round(x / passo) * passo));
  return (
    <div>
      <div className="flex items-center justify-between gap-2"><span id={`${c.id}-r`}>{c.nome}</span>
        <span className="flex items-center gap-1"><input type="number" className="campo w-24 text-right" aria-label={`${c.nome}${c.unidade ? `, em ${c.unidade}` : ''}`} min={min} max={max} step={passo} value={Number(n.toFixed(casas))} onChange={(e) => { if (e.target.value !== '') definir(c.id, prender(Number(e.target.value))); }} /><span className="min-w-6">{c.unidade}</span></span></div>
      <input type="range" className="h-8 w-full accent-mascara" aria-label={`${c.nome}, cursor`} aria-valuetext={`${n.toFixed(casas).replace('.', ',')} ${c.unidade ?? ''}`} {...(c.log
        ? { min: 0, max: 1000, step: 1, value: ((Math.log10(Math.max(n, 0.1)) - lo) / (hi - lo)) * 1000, onChange: (e) => definir(c.id, e.target.value === '0' ? min : prender(10 ** (lo + (Number(e.target.value) / 1000) * (hi - lo)))) }
        : { min, max, step: passo, value: n, onChange: (e) => definir(c.id, Number(e.target.value)) })} />
      {nota}
    </div>
  );
}
/** Pressiona enquanto o botão da tela estiver apertado. "Manter" serve para testar um toque longo sem segurar. */
function Aperto({ c, definir }: { c: Controle; definir: Definir }) {
  const apertado = Number(c.valor) === 1, [manter, setManter] = useState(false);
  const soltar = () => { if (!manter && apertado) definir(c.id, 0); };
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" aria-pressed={apertado} className="botao select-none aria-pressed:border-mascara aria-pressed:bg-acao aria-pressed:text-white" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); definir(c.id, 1); }} onPointerUp={soltar} onPointerCancel={soltar}
        onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); definir(c.id, 1); } }} onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') soltar(); }} onBlur={soltar}>{c.nome}</button>
      <label className="flex min-h-10 items-center gap-2"><input type="checkbox" className="size-5 accent-mascara" checked={manter} onChange={(e) => { setManter(e.target.checked); definir(c.id, e.target.checked ? 1 : 0); }} />Manter</label>
    </div>
  );
}
function Texto({ c, definir }: { c: Controle; definir: Definir }) {
  const envio = c.id === 'enviar', [texto, setTexto] = useState(String(c.valor));
  function enviar(e: FormEvent) { e.preventDefault(); if (!texto) return; definir(c.id, texto); if (envio) setTexto(''); }
  return <form onSubmit={enviar}><label className="block">{c.nome}<span className="mt-1 flex gap-2"><input className="campo" maxLength={200} value={texto} onChange={(e) => setTexto(e.target.value)} /><button className="botao">{envio ? 'Enviar' : 'Usar'}</button></span></label>{c.nota && <p className="text-sm text-grafite">{c.nota}</p>}</form>;
}

export function Peca({ titulo, nome, retrato, controles, definir }: { titulo: string; nome: string; retrato: RetratoPeca | undefined; controles: Controle[]; definir: Definir }) {
  const a = retrato?.alimentacao;
  return (
    <li className="space-y-3 rounded border border-linha bg-caixa p-4" data-peca={titulo}>
      <h3><span className="serigrafia mr-2 rounded bg-manta px-1.5 py-0.5">{titulo}</span>{nome}</h3>
      {a && a !== 'ok' && <p className="font-medium text-erro">{ALIMENTACAO[a]}</p>}
      {retrato?.estado && <div data-estado-peca>{<EstadoVisivel e={retrato.estado} />}</div>}
      {controles.map((c) => <CampoControle key={c.id} c={c} definir={definir} />)}
    </li>
  );
}
