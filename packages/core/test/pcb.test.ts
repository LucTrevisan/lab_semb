import { describe, expect, it } from 'vitest';
import { calcularRedes, centroDaIlha, conferirPcb, ConteudoProjeto, distancia, montarPcb, moverNaPcb, pegadaDaPlaca, projetoKicad, removerItem, rotear, type Pcb, type Rotas } from '../src/index.ts';
import { cat, montar } from './montar.ts';

const LED = () => montar('arduino-nano', 'r:resistor:valor=220 Ω|l:led', 'placa.GPIO9 r.1|r.2 l.A|l.K placa.GND1');
function placaDe(c: ConteudoProjeto): Pcb { const r = montarPcb(c, cat); if (!r.ok) throw new Error(r.motivo); return r.pcb; }
const textos = (p: Pcb, r: Rotas) => conferirPcb(p, r).filter((x) => x.nivel === 'erro').map((x) => x.texto);

describe('placa de circuito', () => {
  // As 14 placas com o KiCad são conferidas por scripts/conferir-kicad.ts.
  it.each(cat.modelos.map((m) => m.id))('%s: as redes são exatamente as do projeto, e todas têm trilha', (id) => {
    const c = cat.modelos.find((m) => m.id === id)!.conteudo, pcb = placaDe(c), rotas = rotear(pcb);
    const noProjeto = calcularRedes(c, cat).map((r) => r.pontas.map((p) => `${p.item}.${p.pino}`).sort().join()).sort();
    const naPlaca = pcb.redes.map((r) => [...new Set(r.ilhas.map((q) => `${pcb.pecas[q.peca]!.id}.${pcb.pecas[q.peca]!.pegada.ilhas[q.ilha]!.pino}`))].sort().join()).sort();
    expect(naPlaca).toEqual(noProjeto);
    expect(new Set(pcb.redes.map((r) => r.nome)).size).toBe(pcb.redes.length);
    expect(rotas.pendentes).toEqual([]);
    expect(textos(pcb, rotas)).toEqual([]);
  }, 20_000);

  it('dá sempre o mesmo resultado', () => { const a = placaDe(LED()), b = placaDe(LED()); expect(b).toEqual(a); expect(rotear(b)).toEqual(rotear(a)); });

  it('a conferência encontra trilha faltando, curto, borda e peças sobrepostas', () => {
    const pcb = placaDe(LED()), rotas = rotear(pcb);
    expect(textos(pcb, rotas)).toEqual([]);
    expect(textos(pcb, { ...rotas, trilhas: rotas.trilhas.filter((t) => t.rede !== 0) }).some((t) => t.startsWith('Falta ligar'))).toBe(true);
    const a = pcb.redes[0]!, b = pcb.redes[1]!, ponto = (q: { peca: number; ilha: number }) => centroDaIlha(pcb.pecas[q.peca]!, q.ilha);
    const curto = { ...rotas, trilhas: [...rotas.trilhas, { rede: 0, camada: 'B' as const, largura: 0.4, pontos: [ponto(a.ilhas[0]!), ponto(b.ilhas[0]!)] }] };
    expect(textos(pcb, curto).some((t) => t.startsWith('Curto entre'))).toBe(true);
    expect(textos(pcb, { ...rotas, trilhas: [...rotas.trilhas, { rede: 0, camada: 'F', largura: 0.4, pontos: [ponto(a.ilhas[0]!), [0.1, 0.1]] }] }).some((t) => t.includes('borda'))).toBe(true);
    const [x, y] = [pcb.pecas[1]!, pcb.pecas[2]!];
    expect(textos({ ...pcb, pecas: [pcb.pecas[0]!, x, { ...y, x: x.x, y: x.y }] }, rotas).some((t) => t.includes('mesmo espaço'))).toBe(true);
  });

  it('com uma face, usa só o cobre de baixo, sem vias', () => {
    const c = LED(), pcb = placaDe({ ...c, pcb: { ...c.pcb, camadas: 1 } }), rotas = rotear(pcb);
    expect(rotas.vias).toEqual([]);
    expect(new Set(rotas.trilhas.map((t) => t.camada))).toEqual(new Set(['B']));
    expect(textos(pcb, rotas)).toEqual([]);
  });

  it('mover uma peça mantém as outras no lugar; remover limpa o que era dela', () => {
    const c = LED(), pcb = placaDe(c), r = pcb.pecas.find((p) => p.ref.startsWith('R'))!, n = moverNaPcb(c, pcb, r.id, r.x + 12.7, r.y, 90), depois = placaDe(n);
    expect(depois.pecas.filter((p) => p.id !== r.id).map((p) => [p.id, p.x, p.y])).toEqual(pcb.pecas.filter((p) => p.id !== r.id).map((p) => [p.id, expect.closeTo(p.x, 2), expect.closeTo(p.y, 2)]));
    expect(depois.pecas.find((p) => p.id === r.id)!.giro).toBe(90);
    expect(removerItem(n, r.id).pcb.posicoes).not.toHaveProperty(r.id);
  });

  it('segue as medidas do Uno R3: 48,26 mm entre fileiras e vão de 4,06 mm entre D7 e D8', () => {
    const f = pegadaDaPlaca(cat.placas.find((p) => p.id === 'arduino-uno')!, null), k = (id: string) => f.ilhas.find((i) => i.pino === id)!;
    expect(k('GPIO0').x - k('GPIO14').x).toBeCloseTo(48.26); expect(k('GPIO7').y - k('GPIO8').y).toBeCloseTo(4.06); expect(k('GPIO14').y - k('VIN').y).toBeCloseTo(5.08); expect(k('GPIO0').y).toBeCloseTo(k('GPIO19').y);
  });

  it('gera os arquivos do KiCad com parênteses fechados e nomes escapados', () => {
    const c = { ...LED(), nome: 'Teste "aspas" \\ (parênteses' }, pcb = placaDe(c), { nome, arquivos } = projetoKicad(c, pcb, rotear(pcb));
    expect(nome).toMatch(/^[\w-]+$/);
    for (const a of arquivos.filter((x) => !/\.(kicad_pro|txt)$/.test(x.nome))) {
      const t = new TextDecoder().decode(a.dados).replace(/"(?:\\.|[^"\\])*"/g, ''); let n = 0;
      for (const ch of t) { if (ch === '(') n++; else if (ch === ')') n--; expect(n).toBeGreaterThanOrEqual(0); }
      expect(n, a.nome).toBe(0);
    }
    expect(() => JSON.parse(new TextDecoder().decode(arquivos.find((x) => x.nome.endsWith('.kicad_pro'))!.dados))).not.toThrow();
  });

  it('sem ligações não há placa', () => expect(montarPcb(montar('arduino-nano', 'l:led', ''), cat).ok).toBe(false));
  it('mede a distância até um trecho', () => { expect(distancia(0, 3, [-1, 0], [1, 0])).toBe(3); expect(distancia(5, 0, [-1, 0], [1, 0])).toBe(4); });
});
