import assert from 'node:assert/strict';

// Percorre todos os projetos prontos em 3D e confere, por raio contra os modelos, que nenhum fio atravessa uma peça.
const { base, catalogo, finalizar, page, passo, repositorio } = await import('./base.ts');
const ids = catalogo.modelos.map((m) => [m.id, repositorio.criar(m.conteudo).id] as const);

await passo('montagem: os fios contornam as peças em todos os projetos prontos', async () => {
  const achados: string[] = [];
  for (const [nome, id] of ids) {
    await page.goto(`${base}/projetos/${id}/ligacoes?vista=3d`);
    await page.waitForFunction('window.cenaOpenLab', null, { timeout: 20_000 });
    achados.push(...((await page.evaluate('cenaOpenLab.cruzamentos()')) as string[]).map((x) => `${nome}: ${x}`));
  }
  assert.deepEqual(achados, []);
});
await finalizar();
