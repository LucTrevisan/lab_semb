import { Uniao } from '../ligacoes.ts';
import { crescer, seTocam } from './pegadas.ts';
import { areasDe, BORDA, centroDaIlha, noLugar, type Pcb } from './posicao.ts';
import { distancia, entreSegmentos, VIA_D, VIA_FURO, type Rotas } from './rotas.ts';

export interface ProblemaPcb { nivel: 'erro' | 'alerta'; texto: string; x: number; y: number; pecas: string[] }

/** Confere a placa pela geometria final, sem usar nada do roteador. Complementa o DRC do KiCad, que é a referência. */
export function conferirPcb(pcb: Pcb, rotas: Rotas): ProblemaPcb[] {
  const erros: ProblemaPcb[] = [], erro = (texto: string, x: number, y: number, pecas: string[] = [], nivel: 'erro' | 'alerta' = 'erro') => { erros.push({ nivel, texto, x, y, pecas }); };
  const dona = new Map(pcb.redes.flatMap((r, n) => r.ilhas.map((q) => [`${q.peca}:${q.ilha}`, n] as const)));
  interface Cobre { rede: number; camada: 'F' | 'B' | null; a: [number, number]; b: [number, number]; r: number; quadrada: boolean; nome: string; peca: string | null; furo: number }
  const cobre: Cobre[] = [
    ...pcb.pecas.flatMap((p, i) => p.pegada.ilhas.map((k, n): Cobre => { const c = centroDaIlha(p, n); return { rede: dona.get(`${i}:${n}`) ?? -1 - i * 1000 - n, camada: null, a: c, b: c, r: k.diametro / 2, quadrada: k.quadrada, nome: `${p.ref}.${k.pino}`, peca: p.id, furo: k.furo }; })),
    ...rotas.trilhas.flatMap((t) => t.pontos.slice(1).map((b, i): Cobre => ({ rede: t.rede, camada: t.camada, a: t.pontos[i]!, b, r: t.largura / 2, quadrada: false, nome: `trilha ${pcb.redes[t.rede]!.nome}`, peca: null, furo: 0 }))),
    ...rotas.vias.map((v): Cobre => ({ rede: v.rede, camada: null, a: [v.x, v.y], b: [v.x, v.y], r: VIA_D / 2, quadrada: false, nome: `via ${pcb.redes[v.rede]!.nome}`, peca: null, furo: VIA_FURO })),
  ];
  /** Distância entre bordas. A ilha quadrada é tratada como quatro lados. */
  const entre = (p: Cobre, q: Cobre): number => {
    if (q.quadrada && !p.quadrada) return entre(q, p);
    if (!p.quadrada) return entreSegmentos(p.a, p.b, q.a, q.b) - p.r - q.r;
    const [x, y] = p.a, k = p.r, cantos: [number, number][] = [[x - k, y - k], [x + k, y - k], [x + k, y + k], [x - k, y + k]];
    if (q.quadrada) return Math.hypot(Math.max(0, Math.abs(q.a[0] - x) - k - q.r), Math.max(0, Math.abs(q.a[1] - y) - k - q.r));
    if (Math.abs(q.a[0] - x) < k && Math.abs(q.a[1] - y) < k) return -q.r;
    return Math.min(...cantos.map((c, i) => entreSegmentos(c, cantos[(i + 1) % 4]!, q.a, q.b))) - q.r;
  };
  const u = new Uniao(), vistos = new Set<string>();
  for (let i = 0; i < cobre.length; i++) for (let j = i + 1; j < cobre.length; j++) {
    const p = cobre[i]!, q = cobre[j]!;
    if (p.camada && q.camada && p.camada !== q.camada) continue;
    const longe = p.r + q.r + 1.5;
    if (Math.min(p.a[0], p.b[0]) - Math.max(q.a[0], q.b[0]) > longe || Math.min(q.a[0], q.b[0]) - Math.max(p.a[0], p.b[0]) > longe || Math.min(p.a[1], p.b[1]) - Math.max(q.a[1], q.b[1]) > longe || Math.min(q.a[1], q.b[1]) - Math.max(p.a[1], p.b[1]) > longe) continue;
    if (p.furo && q.furo && Math.hypot(p.a[0] - q.a[0], p.a[1] - q.a[1]) - (p.furo + q.furo) / 2 < 0.25) erro(`Furos próximos demais: ${p.nome} e ${q.nome}.`, ...p.a);
    const d = entre(p, q);
    if (p.rede === q.rede) { if (d <= 0) u.unir(String(i), String(j)); continue; }
    if (d < pcb.folga - 0.002) { const chave = [p.nome, q.nome].sort().join('|'); if (!vistos.has(chave)) { vistos.add(chave); erro(d <= 0 ? `Curto entre ${p.nome} e ${q.nome}.` : `${p.nome} e ${q.nome} estão a ${d.toFixed(2).replace('.', ',')} mm, abaixo da folga.`, ...p.a, [p, q].flatMap((k) => (k.peca ? [k.peca] : []))); } }
  }
  for (const p of cobre) {
    const m = BORDA + p.r - 0.002;
    if ([p.a, p.b].some(([x, y]) => x < m || y < m || x > pcb.largura - m || y > pcb.altura - m)) erro(`${p.nome} está fora da placa ou perto demais da borda.`, ...p.a, p.peca ? [p.peca] : []);
    for (const f of pcb.furos) if (distancia(f.x, f.y, p.a, p.b) < f.d / 2 + p.r + 0.25) erro(`${p.nome} está sobre um furo de fixação.`, ...p.a, p.peca ? [p.peca] : []);
  }
  pcb.pecas.forEach((p, i) => pcb.pecas.slice(i + 1).forEach((q) => {
    if (areasDe(p).some((a) => areasDe(q).some((b) => seTocam(a, b)))) erro(`${p.ref} e ${q.ref} ocupam o mesmo espaço.`, (p.x + q.x) / 2, (p.y + q.y) / 2, [p.id, q.id]);
  }));
  for (const p of pcb.pecas) for (const f of pcb.furos) if (areasDe(p).some((a) => seTocam(a, crescer({ x: f.x, y: f.y, w: 0, h: 0 }, 3)))) erro(`${p.ref} cobre um furo de fixação.`, f.x, f.y, [p.id], 'alerta');
  for (const p of pcb.pecas) { const r = noLugar(p.pegada.corpo, p); if (p.conexao === 'placa' && p.item && (r.x < 0 || r.y < 0 || r.x + r.w > pcb.largura || r.y + r.h > pcb.altura)) erro(`${p.ref} passa da borda da placa.`, p.x, p.y, [p.id], 'alerta'); }

  // Corrente que uma trilha externa de 35 µm suporta esquentando 10 °C (IPC-2221).
  const amperes = (largura: number) => 0.048 * 10 ** 0.44 * (largura * 54.25) ** 0.725;
  for (const r of pcb.redes) if (r.sinal === 'potencia') {
    const carga = r.ilhas.map((q) => pcb.pecas[q.peca]!).filter((p) => ['motor', 'fita-led'].includes(p.componente?.forma ?? '')).sort((a, b) => (b.componente!.corrente?.maximaMa ?? 0) - (a.componente!.corrente?.maximaMa ?? 0))[0], ma = carga?.componente!.corrente?.maximaMa ?? 0;
    if (carga && ma / 1000 > amperes(pcb.trilhaLarga)) erro(`${carga.ref} pode consumir ${(ma / 1000).toFixed(1).replace('.', ',')} A, e a trilha de ${String(pcb.trilhaLarga).replace('.', ',')} mm suporta ${amperes(pcb.trilhaLarga).toFixed(1).replace('.', ',')} A. Aumente a largura das trilhas de alimentação.`, carga.x, carga.y, [carga.id], 'alerta');
  }

  let base = 0;
  const indice = new Map<string, number>();
  pcb.pecas.forEach((p, i) => p.pegada.ilhas.forEach((_, n) => { indice.set(`${i}:${n}`, base++); }));
  pcb.redes.forEach((r) => {
    const grupos = new Map<string, number>();
    for (const q of r.ilhas) { const raiz = u.raiz(String(indice.get(`${q.peca}:${q.ilha}`)!)); if (!grupos.has(raiz)) grupos.set(raiz, indice.get(`${q.peca}:${q.ilha}`)!); }
    if (grupos.size > 1) { const [, ...soltos] = [...grupos.values()].map((i) => cobre[i]!); for (const s of soltos) erro(`Falta ligar ${s.nome} à rede ${r.nome}.`, ...s.a, s.peca ? [s.peca] : []); }
  });
  return erros;
}
