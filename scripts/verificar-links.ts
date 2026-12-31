// Confere se os links de datasheet e documentação do catálogo respondem. Requer internet.
import { join } from 'node:path';
import { carregarCatalogo } from '../apps/server/src/catalogo.ts';

const c = carregarCatalogo(join(import.meta.dirname, '../catalogo'));
const urls = new Set([...c.placas.flatMap((p) => [p.datasheet.url, p.documentacao.url]), ...c.componentes.flatMap((x) => x.datasheet?.url ?? [])]);
const resultados = await Promise.all([...urls].map(async (url) => {
  try {
    const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(20_000) });
    await r.body?.cancel();
    return { url, estado: `${r.status} ${r.headers.get('content-type') ?? ''}`, ok: r.ok };
  } catch (e) {
    return { url, estado: e instanceof Error ? e.message : String(e), ok: false };
  }
}));
for (const r of resultados.filter((x) => !x.ok)) console.log(`FALHA ${r.estado}  ${r.url}`);
for (const r of resultados.filter((x) => x.ok)) console.log(`ok ${r.estado}  ${r.url}`);
process.exitCode = resultados.every((r) => r.ok) ? 0 : 1;
