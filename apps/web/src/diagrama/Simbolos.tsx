import type { ReactNode } from 'react';
import type { Elemento } from './geometria.ts';

const T = '#17262e';

/** Símbolos de dois terminais em uma área de 100 × 40, com os pinos em (0,20) e (100,20). O pino 1 fica à esquerda. */
function simbolo(forma: string): ReactNode {
  const fios = (a: number, b: number) => <path d={`M0 20H${a}M${b} 20H100`} />;
  switch (forma) {
    case 'resistor': return <>{fios(25, 75)}<rect x="25" y="12" width="50" height="16" fill="#fff" /></>;
    case 'ldr': return <>{fios(25, 75)}<rect x="25" y="12" width="50" height="16" fill="#fff" /><path d="M30-4 40 8M40 8l-1.500-5.500M40 8l-5-2.500M44-4 54 8M54 8l-1.500-5.500M54 8l-5-2.500" /></>;
    case 'led': case 'diodo': return <>{fios(38, 62)}<path d="M38 8V32L62 20Z" fill="#fff" /><path d="M62 8V32" />{forma === 'led' && <path d="M52 6 60-4M60-4l-5 1.500M60-4l-.5 5M60 9 68-1M68-1l-5 1.500M68-1l-.5 5" />}</>;
    case 'capacitor-ceramico': return <>{fios(46, 54)}<path d="M46 6V34M54 6V34" strokeWidth="2.500" /></>;
    case 'capacitor-eletrolitico': return <>{fios(46, 54)}<path d="M46 6V34" strokeWidth="2.500" /><path d="M58 6Q50 20 58 34" strokeWidth="2.500" fill="none" /><path d="M32 8H40M36 4V12" /></>;
    case 'botao': return <>{fios(34, 66)}<circle cx="36" cy="20" r="2.500" fill="#fff" /><circle cx="64" cy="20" r="2.500" fill="#fff" /><path d="M33 11H67M50 11V2M43 2H57" /></>;
    case 'motor': return <>{fios(32, 68)}<circle cx="50" cy="20" r="18" fill="#fff" /><text x="50" y="26" textAnchor="middle" fontSize="16" fill={T} stroke="none">M</text></>;
    case 'bateria': return <>{fios(44, 56)}<path d="M44 4V36" /><path d="M56 12V28" strokeWidth="4" /><path d="M30 8H38M34 4V12" /></>;
    case 'fonte': return <>{fios(32, 68)}<circle cx="50" cy="20" r="18" fill="#fff" /><path d="M37 20H45M41 16V24M55 20H63" /></>;
    case 'buzzer': return <>{fios(32, 68)}<path d="M32 30V22a18 18 0 0 1 36 0V30Z" fill="#fff" /><path d="M20 12H28M24 8V16" /></>;
    default: return <>{fios(25, 75)}<rect x="25" y="8" width="50" height="24" fill="#fff" /></>;
  }
}

export function SimboloDois({ el }: { el: Extract<Elemento, { componente: unknown }> }) {
  return (
    <g transform={`translate(${el.x} ${el.y})`} stroke={T} strokeWidth="1.600" fill="none" strokeLinejoin="round">
      <rect y="-6" width="100" height="52" fill="transparent" stroke="none" />
      <g transform={el.lado === 'dir' ? 'translate(100 0) scale(-1 1)' : undefined}>{simbolo(el.componente.forma)}</g>
    </g>
  );
}

/** Símbolo de GND ou de alimentação preso a um pino, no lugar de um fio. */
export function SimboloRede({ x, y, lado, sinal, nome }: { x: number; y: number; lado: 'esq' | 'dir'; sinal: 'gnd' | 'alimentacao'; nome: string }) {
  const s = lado === 'dir' ? 1 : -1;
  return (
    <g transform={`translate(${x} ${y})`} stroke={sinal === 'gnd' ? '#16191b' : '#c62f26'} strokeWidth="1.600" fill="none">
      <path d={`M0 0H${14 * s}`} />
      {sinal === 'gnd'
        ? <path d={`M${14 * s}-7V7M${18 * s}-4.500V4.500M${22 * s}-2V2`} />
        : <><path d={`M${14 * s}-6V6`} strokeWidth="2.500" /><text x={18 * s} y="4" textAnchor={s > 0 ? 'start' : 'end'} fontSize="12" fill="#c62f26" stroke="none" className="serigrafia">{nome}</text></>}
    </g>
  );
}
