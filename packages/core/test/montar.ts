import { resolve } from 'node:path';
import { carregarCatalogo } from '../../../apps/server/src/catalogo.ts';
import { adicionarItem, conectar, ConteudoProjeto, conteudoVazio, impedimento, type Ponta } from '../src/index.ts';

export const cat = carregarCatalogo(resolve(import.meta.dirname, '../../../catalogo'));
const p = (s: string): Ponta => { const [item, ...pino] = s.split('.'); return { item: item!, pino: pino.join('.') }; };

/** Peças "id:componente:parametro=valor" e ligações "a.pino b.pino", separadas por "|". */
export function montar(placaId: string, pecas: string, ligacoes: string): ConteudoProjeto {
  let c: ConteudoProjeto = { ...conteudoVazio('T'), placaId };
  for (const s of pecas.split('|').map((x) => x.trim()).filter(Boolean)) {
    const [id, tipo, ...params] = s.split(':');
    const comp = cat.componentes.find((x) => x.id === tipo);
    if (!comp) throw new Error(`componente ${tipo}`);
    c = adicionarItem(c, comp, id!);
    for (const q of params) {
      const [k, v] = q.split('=') as [string, string];
      if (!comp.parametros.find((x) => x.id === k)?.opcoes.includes(v)) throw new Error(`parâmetro ${q}`);
      c = { ...c, itens: c.itens.map((i) => (i.id === id ? { ...i, parametros: { ...i.parametros, [k]: v } } : i)) };
    }
  }
  ligacoes.split('|').map((x) => x.trim()).filter(Boolean).forEach((s, i) => {
    const [a, b] = s.split(' ');
    const motivo = impedimento(c, cat, p(a!), p(b!));
    if (motivo) throw new Error(`${s}: ${motivo}`);
    c = conectar(c, `l${i}`, p(a!), p(b!));
  });
  return ConteudoProjeto.parse(c);
}
