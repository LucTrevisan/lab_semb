import { faixasResistor, type Componente, type CorFaixa, type Forma } from '@openlab/core';
import type { ReactNode } from 'react';

// Desenhos próprios em uma área de 120 × 90. Servem para reconhecer a peça, sem escala.
const METAL = '#a9b4ba', ESCURO = '#23282c';
const perna = (x: number, y = 58, y2 = 86) => <line key={x} x1={x} x2={x} y1={y} y2={y2} stroke={METAL} strokeWidth="2.5" />;
const pernas = (n: number, passo = 9, y = 62) => Array.from({ length: n }, (_, i) => perna(60 + (i - (n - 1) / 2) * passo, y));
const placa = (cor: string, x = 14, y = 12, w = 92, h = 54) => (
  <>
    <rect x={x} y={y} width={w} height={h} rx="3" fill={cor} />
    {[[x + 6, y + 6], [x + w - 6, y + 6]].map(([cx, cy]) => <circle key={cx} cx={cx} cy={cy} r="2.6" fill="#fbfcfc" />)}
  </>
);

export const COR_FAIXA: Record<CorFaixa, string> = {
  preto: '#16191b', marrom: '#6b4423', vermelho: '#c62f26', laranja: '#e8842a', amarelo: '#f0d022', verde: '#2f8f4a', azul: '#2f5fc0',
  violeta: '#7b46a8', cinza: '#7f8a90', branco: '#ffffff', ouro: '#b08a1e', prata: '#b9c2c7',
};
export const COR_LED: Record<string, string> = { Vermelho: '#d8342c', Verde: '#2f9e55', Amarelo: '#e6b800', Azul: '#2f6fd0', Branco: '#e9eef0' };

const DESENHOS: Record<Forma, (cor: string, pinos: number, parametros: Record<string, string>) => ReactNode> = {
  modulo: (c, n) => <>{pernas(Math.min(n, 10), 8.5)}{placa(c)}<rect x="44" y="24" width="32" height="24" rx="1.5" fill={ESCURO} /><circle cx="49" cy="29" r="1.6" fill="#8b979e" /><rect x="24" y="32" width="9" height="5" fill="#c9a26a" /><rect x="87" y="32" width="9" height="5" fill="#c9a26a" /></>,
  dht: (c) => <>{pernas(4)}<rect x="34" y="6" width="52" height="58" rx="3" fill={c} stroke="#8fa0a8" />{[0, 1, 2, 3, 4].map((l) => [0, 1, 2, 3].map((k) => <rect key={`${l}${k}`} x={40 + k * 10.5} y={13 + l * 9} width="8" height="5" rx="1" fill={ESCURO} opacity=".72" />))}</>,
  ultrassom: (c) => <>{pernas(4)}{placa(c, 6, 14, 108, 50)}{[33, 87].map((x) => <g key={x}><circle cx={x} cy="39" r="20" fill={METAL} /><circle cx={x} cy="39" r="15" fill={ESCURO} /><circle cx={x} cy="39" r="4" fill="#5e6a71" /></g>)}</>,
  pir: (c) => <>{pernas(3)}{placa(c)}<circle cx="60" cy="38" r="24" fill="#f4f6f7" stroke="#b9c4c9" />{[16, 8].map((r) => <circle key={r} cx="60" cy="38" r={r} fill="none" stroke="#b9c4c9" />)}<path d="M60 14V62M36 38H84" stroke="#b9c4c9" /></>,
  ldr: (c) => <>{perna(48, 40)}{perna(72, 40)}<circle cx="60" cy="34" r="25" fill="#e8d3b4" stroke="#9d7f58" /><path d="M42 24H76V30H44V36H76V42H44V48H74" fill="none" stroke={c} strokeWidth="3" /></>,
  to92: (c) => <>{pernas(3, 14, 48)}<path d="M34 52V28a26 22 0 0 1 52 0V52Z" fill={c} /><path d="M42 34H78M42 41H68" stroke="#9aa5ab" strokeWidth="2" /></>,
  to220: (c) => <>{pernas(3, 14, 60)}<rect x="36" y="4" width="48" height="24" fill={METAL} /><circle cx="60" cy="14" r="6" fill="#fbfcfc" /><rect x="34" y="26" width="52" height="38" rx="2" fill={c} /><path d="M44 42H76M44 49H66" stroke="#9aa5ab" strokeWidth="2" /></>,
  led: (padrao, _n, p) => { const c = COR_LED[p.cor ?? ''] ?? padrao; return <>{perna(52, 52, 88)}{perna(68, 52, 80)}<path d="M40 50V28a20 20 0 0 1 40 0V50Z" fill={c} /><rect x="35" y="48" width="50" height="8" rx="2" fill={c} /><path d="M48 28a12 12 0 0 1 9-11" fill="none" stroke="#fff" strokeWidth="3" opacity=".7" /></>; },
  'led-rgb': (c) => <>{pernas(4, 11, 52)}<path d="M38 50V28a22 22 0 0 1 44 0V50Z" fill={c} stroke="#9fb0b8" /><rect x="33" y="48" width="54" height="8" rx="2" fill={c} stroke="#9fb0b8" />{[['#d8342c', 49], ['#2f9e55', 60], ['#2f6fd0', 71]].map(([f, x]) => <circle key={x} cx={x} cy="34" r="5" fill={String(f)} />)}</>,
  buzzer: (c) => <>{perna(48, 60)}{perna(72, 60)}<circle cx="60" cy="36" r="30" fill={c} /><circle cx="60" cy="36" r="6" fill="#6d797f" /><path d="M80 18h8M84 14v8" stroke="#e8edef" strokeWidth="2" /></>,
  servo: (c) => <><rect x="16" y="44" width="80" height="7" fill={c} /><rect x="28" y="28" width="56" height="50" rx="2" fill={c} /><circle cx="42" cy="22" r="10" fill={c} /><rect x="8" y="11" width="68" height="8" rx="4" fill="#f4f6f7" stroke="#aab6bc" />{[['#a0522d', 62], ['#c62f26', 67], ['#e8842a', 72]].map(([f, y]) => <path key={y} d={`M84 ${y}h30`} stroke={String(f)} strokeWidth="3" />)}</>,
  motor: (c) => <><rect x="10" y="30" width="58" height="32" rx="4" fill={c} stroke="#8fa0a8" strokeWidth=".8" /><rect x="68" y="33" width="30" height="26" rx="3" fill={METAL} /><circle cx="26" cy="46" r="7" fill="#fbfcfc" stroke="#7c888e" /><path d="M98 40h16" stroke="#c62f26" strokeWidth="3" /><path d="M98 52h16" stroke="#16191b" strokeWidth="3" /></>,
  rele: (c) => <>{pernas(3)}{placa('#1d5a8a')}<rect x="40" y="20" width="44" height="38" rx="2" fill={c} stroke="#0e2f52" /><path d="M48 32h28M48 39h20" stroke="#dbe7f2" strokeWidth="2" /><rect x="88" y="20" width="14" height="38" fill="#2f9e55" />{[27, 39, 51].map((y) => <circle key={y} cx="95" cy={y} r="3.6" fill={METAL} />)}</>,
  oled: (c) => <>{[42, 54, 66, 78].map((x) => perna(x, 0, 14))}{placa(c, 18, 10, 84, 74)}<rect x="23" y="26" width="74" height="46" fill="#0d1113" /><text x="29" y="46" fill="#9fdcff" fontSize="13" className="serigrafia">24,6 °C</text><text x="29" y="63" fill="#9fdcff" fontSize="13" className="serigrafia">58 %</text></>,
  lcd: (c) => <>{placa('#256241', 4, 16, 112, 56)}<rect x="12" y="27" width="96" height="34" rx="2" fill={ESCURO} /><rect x="17" y="32" width="86" height="24" fill={c} /><text x="21" y="42" fill="#0f2417" fontSize="10" className="serigrafia">CONTAGEM</text><text x="21" y="53" fill="#0f2417" fontSize="10" className="serigrafia">0128</text></>,
  botao: (c) => <>{[36, 84].map((x) => perna(x, 60, 80))}<rect x="30" y="14" width="60" height="52" rx="3" fill="#c3ccd1" /><circle cx="60" cy="40" r="17" fill={c} /><circle cx="60" cy="38" r="13" fill="#3a4247" /></>,
  potenciometro: (c) => <>{pernas(3, 14, 60)}<circle cx="60" cy="36" r="29" fill={c} /><circle cx="60" cy="36" r="16" fill="#e6ebed" /><path d="M60 36 70 25" stroke={ESCURO} strokeWidth="3.5" /></>,
  resistor: (c, _n, p) => <><path d="M4 45h112" stroke={METAL} strokeWidth="3" /><rect x="28" y="33" width="64" height="24" rx="9" fill={c} />{faixasResistor(p.valor ?? '')?.map((f, i) => <rect key={i} x={[38, 48, 58, 78][i]} y="33" width="5" height="24" fill={COR_FAIXA[f]} />)}</>,
  'capacitor-eletrolitico': (c) => <>{perna(52, 60, 88)}{perna(68, 60, 80)}<rect x="38" y="6" width="44" height="58" rx="5" fill={c} /><rect x="67" y="6" width="9" height="58" fill="#c9d6e3" /><path d="M69 22h5M69 36h5M69 50h5" stroke={c} strokeWidth="2" /></>,
  'capacitor-ceramico': (c) => <>{perna(48, 44)}{perna(72, 44)}<ellipse cx="60" cy="34" rx="27" ry="23" fill={c} /><text x="60" y="39" textAnchor="middle" fontSize="14" fill="#4d3209" className="serigrafia">104</text></>,
  diodo: (c) => <><path d="M4 45h112" stroke={METAL} strokeWidth="3" /><rect x="32" y="33" width="56" height="24" rx="3" fill={c} /><rect x="76" y="33" width="7" height="24" fill="#d5dde1" /></>,
  bateria: (c) => <><rect x="10" y="28" width="94" height="34" rx="4" fill={c} /><rect x="104" y="37" width="6" height="16" rx="1.5" fill={METAL} /><path d="M90 45h9M94.500 40.500v9M16 45h8" stroke="#fff" strokeWidth="2.500" /></>,
  fonte: (c) => <><rect x="22" y="20" width="52" height="50" rx="5" fill={c} /><path d="M22 36H8M22 54H8" stroke={METAL} strokeWidth="6" /><path d="M74 45c22 0 10 30 36 28" fill="none" stroke={c} strokeWidth="4" /><text x="48" y="50" textAnchor="middle" fontSize="15" fill="#fff" className="serigrafia">5 V</text></>,
  protoboard: (c) => <><rect x="6" y="14" width="108" height="62" rx="3" fill={c} stroke="#b9c4c9" /><path d="M11 20h98M11 70h98" stroke="#c62f26" /><rect x="6" y="43" width="108" height="4" fill="#d5dcdf" />{[25, 31, 37, 52, 58, 64].map((y) => <path key={y} d={`M12 ${y}h98`} stroke="#6b777d" strokeWidth="2.200" strokeDasharray="2.200 3.800" />)}</>,
  jumper: () => <>{[['#c62f26', 24], ['#16191b', 38], ['#e0a500', 52], ['#2f6fd0', 66]].map(([f, y]) => <g key={y}><path d={`M22 ${y}C46 ${Number(y) - 16} 74 ${Number(y) + 16} 98 ${y}`} fill="none" stroke={String(f)} strokeWidth="3.500" /><path d={`M4 ${y}h8M108 ${y}h8`} stroke={METAL} strokeWidth="2.500" /><path d={`M11 ${y}h13M96 ${y}h13`} stroke={ESCURO} strokeWidth="6" /></g>)}</>,
  sonda: (c) => <><path d="M46 4h28v50L60 88 46 54Z" fill={c} /><path d="M53 34v22M60 34v28M67 34v22" stroke="#4e5a61" strokeWidth="3" /><rect x="51" y="10" width="18" height="12" fill="#e6ebed" /></>,
  'fita-led': (c) => <><rect x="2" y="30" width="116" height="30" fill={c} stroke="#b9c4c9" />{['#d8342c', '#e0a500', '#2f9e55', '#2f6fd0'].map((f, i) => <g key={f}><rect x={11 + i * 27} y="36" width="18" height="18" rx="1" fill="#fff" stroke="#8fa0a8" /><circle cx={20 + i * 27} cy="45" r="6" fill={f} /></g>)}</>,
};

export function FiguraComponente({ componente, parametros, className, caixa }: { componente: Componente; parametros?: Record<string, string>; className?: string; caixa?: { x: number; y: number; width: number; height: number } }) {
  const valores = { ...Object.fromEntries(componente.parametros.map((p) => [p.id, p.padrao])), ...parametros };
  return (
    <svg viewBox="0 0 120 90" {...caixa} className={className} role="img" aria-label={`Ilustração: ${componente.nome}`}>
      {DESENHOS[componente.forma](componente.cor, componente.pinos.length, valores)}
    </svg>
  );
}
