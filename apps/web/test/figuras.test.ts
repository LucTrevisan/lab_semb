import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { carregarCatalogo } from '../../server/src/catalogo.ts';
import figuras from '../src/dados/figuras.json';

it('todas as placas, peças e projetos prontos têm figura, e a lista corresponde aos arquivos', () => {
  const raiz = join(import.meta.dirname, '../../..'), cat = carregarCatalogo(join(raiz, 'catalogo'));
  const esperadas = [...cat.placas.map((p) => p.id), ...cat.componentes.map((c) => c.id), ...cat.modelos.map((m) => `projeto-${m.id}`)].sort();
  expect(figuras).toEqual(esperadas);
  expect(readdirSync(join(raiz, 'apps/web/public/figuras')).map((f) => f.replace('.webp', '')).sort()).toEqual(esperadas);
});
