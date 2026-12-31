import type { Componente, PinoPlaca } from './catalogo.ts';
import { calcularRedes, chavePonta, PLACA, type BaseCatalogo, type Ponta, type Rede } from './ligacoes.ts';
import type { ConteudoProjeto } from './projeto.ts';
import { ohms } from './resistor.ts';

/** Terminal comandado e terminal de comando dos transistores usados como chave. */
const CHAVE: Record<string, string> = { C: 'B', D: 'G' };

export interface CaminhoGpio { gpio: PinoPlaca; porTransistor: boolean; fator: number }

/** Segue as ligações de um pino até o GPIO da placa, atravessando resistores em série e transistores. */
export class Tracado {
  private redePorPonta = new Map<string, Rede>();
  private c: ConteudoProjeto;
  private pinosPlaca: PinoPlaca[];
  private componentePorItem: Map<string, Componente>;

  constructor(c: ConteudoProjeto, cat: BaseCatalogo, redes: Rede[] = calcularRedes(c, cat)) {
    this.c = c;
    for (const r of redes) for (const p of r.pontas) this.redePorPonta.set(chavePonta(p), r);
    this.pinosPlaca = cat.placas.find((p) => p.id === c.placaId)?.pinos ?? [];
    this.componentePorItem = new Map(c.itens.flatMap((i) => { const x = cat.componentes.find((k) => k.id === i.componenteId); return x ? [[i.id, x]] : []; }));
  }

  rede(p: Ponta): Rede | undefined { return this.redePorPonta.get(chavePonta(p)); }
  private gpioDaRede(r: Rede): PinoPlaca | undefined {
    for (const p of r.pontas) {
      if (p.item !== PLACA) continue;
      const pino = this.pinosPlaca.find((x) => x.id === p.pino);
      const real = pino?.equivale ? this.pinosPlaca.find((x) => x.id === pino.equivale) : pino;
      if (real?.tipo === 'gpio') return real;
    }
    return undefined;
  }

  ateGpio(origem: Ponta): CaminhoGpio | null {
    const inicio = this.rede(origem);
    if (!inicio) return null;
    const vistas = new Set([inicio]);
    const fila = [{ rede: inicio, porTransistor: false }];
    while (fila.length) {
      const { rede, porTransistor } = fila.shift()!;
      const gpio = this.gpioDaRede(rede);
      if (gpio) return { gpio, porTransistor, fator: this.fatorDivisor(inicio, rede) };
      if (rede.sinal === 'gnd' || rede.sinal === 'alimentacao') continue;
      for (const p of rede.pontas) {
        const comp = this.componentePorItem.get(p.item);
        const [outro, chave] = comp?.forma === 'resistor' ? [comp.pinos.find((x) => x.id !== p.pino)?.id, false]
          : comp?.categoria === 'semicondutor' && comp.pinos.length === 3 ? [CHAVE[p.pino], true] : [undefined, false];
        const proxima = outro && this.rede({ item: p.item, pino: outro });
        if (proxima && !vistas.has(proxima)) { vistas.add(proxima); fila.push({ rede: proxima, porTransistor: porTransistor || chave }); }
      }
    }
    return null;
  }

  /** Quanto multiplicar a tensão no GPIO para obter a da saída do módulo, quando há divisor resistivo. */
  private fatorDivisor(saida: Rede, meio: Rede): number {
    if (saida === meio) return 1;
    let serie = 0, terra = 0;
    for (const p of meio.pontas) {
      const comp = this.componentePorItem.get(p.item);
      if (comp?.forma !== 'resistor') continue;
      const outra = this.rede({ item: p.item, pino: comp.pinos.find((x) => x.id !== p.pino)!.id });
      const valor = ohms(this.c.itens.find((i) => i.id === p.item)?.parametros.valor ?? '') ?? 0;
      if (outra === saida) serie = valor;
      else if (outra?.sinal === 'gnd') terra = valor;
    }
    return serie && terra ? (serie + terra) / terra : 1;
  }
}
