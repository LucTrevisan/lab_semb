import assert from 'node:assert/strict';
import { base, contexto, finalizar, foto, modelo, page, passo, repositorio, vigiar } from './base.ts';

await passo('telas cabem em notebook, tablet e celular', async () => {
  const projeto = repositorio.criar(modelo).id;
  const telas: Record<string, string> = {
    painel: '/', projetos: '/projetos', placas: '/placas', uno: '/placas/arduino-uno', pico: '/placas/raspberry-pi-pico-w', s3: '/placas/esp32-s3-devkitc-1',
    devkit: '/placas/esp32-devkit', nano: '/placas/arduino-nano', componentes: '/componentes', dht22: '/componentes/dht22', sobre: '/sobre',
    'editor-ideia': `/projetos/${projeto}/ideia`, 'editor-componentes': `/projetos/${projeto}/componentes`,
    'editor-materiais': `/projetos/${projeto}/componentes?vista=materiais`, 'editor-montagem': `/projetos/${projeto}/ligacoes`,
    'editor-esquematico': `/projetos/${projeto}/ligacoes?vista=esquematico`, 'editor-blocos': `/projetos/${projeto}/ligacoes?vista=blocos`,
    'editor-protoboard': `/projetos/${projeto}/ligacoes?vista=protoboard`, 'editor-3d': `/projetos/${projeto}/ligacoes?vista=3d`, 'editor-verificacao': `/projetos/${projeto}/verificacao`,
    'editor-codigo': `/projetos/${projeto}/codigo`, 'editor-funcionamento': `/projetos/${projeto}/codigo?vista=funcionamento`, 'editor-versoes': `/projetos/${projeto}/codigo?vista=versoes`,
    'editor-gravar': `/projetos/${projeto}/codigo?vista=gravar`, 'editor-simulacao': `/projetos/${projeto}/simulacao`, 'editor-pcb': `/projetos/${projeto}/pcb`, 'editor-gabinete': `/projetos/${projeto}/gabinete`,
  };
  const largas: string[] = [];
  await Promise.all(([[1366, 768], [820, 1180], [390, 844]] as const).map(async ([width, height]) => {
    const p = vigiar(await contexto.newPage());
    await p.setViewportSize({ width, height });
    for (const [nome, rota] of Object.entries(telas)) {
      await p.goto(base + rota);
      await p.locator('h1').first().waitFor({ state: 'attached' });
      if (rota.includes('/projetos/')) await p.locator('[data-estado=salvo]').waitFor();
      await p.getByText(/^Abrindo (o código|o 3D|a simulação|a placa|o gabinete)…$/).waitFor({ state: 'detached' });
      if (nome === 'editor-3d') await p.waitForFunction('window.cenaOpenLab?.medir().malhas > 0');
      if (nome === 'editor-pcb') await p.locator('[data-pcb=pronta]').waitFor({ timeout: 20_000 });
      if (nome === 'editor-gabinete') { await p.locator('[data-gabinete=pronto]').waitFor({ timeout: 20_000 }); await p.waitForFunction('window.gabineteOpenLab?.medir().malhas > 5'); }
      if (nome === 'editor-simulacao') { await p.getByRole('button', { name: 'Iniciar' }).click(); await p.locator('[data-tempo]').waitFor(); await p.waitForTimeout(1500); }
      await p.evaluate('document.fonts.ready');
      if (await p.evaluate('document.documentElement.scrollWidth > innerWidth')) largas.push(`${nome} em ${width}px`);
      // Controle que passa da borda do painel, fora das faixas que rolam de propósito.
      const fora = await p.evaluate(`[...document.querySelectorAll(':is(.painel, .painel-impressao) :is(button, select, input, a)')].filter((e) => {
        const q = e.closest('.painel, .painel-impressao').getBoundingClientRect(), r = e.getBoundingClientRect();
        if (!r.width || r.right <= q.right + 1) return false;
        for (let x = e.parentElement; x && !x.matches('.painel, .painel-impressao'); x = x.parentElement) if (getComputedStyle(x).overflowX !== 'visible') return false;
        return true;
      }).map((e) => e.textContent || e.ariaLabel || e.tagName).join(', ')`);
      if (fora) largas.push(`${nome} em ${width}px: ${fora}`);
      await foto(`${width}-${nome}`, p);
    }
    await p.close();
  }));
  assert.deepEqual(largas, []);
});

await passo('etapas mostram o que está feito ou com erro, e a ajuda acompanha a tela', async () => {
  const etapas = page.getByRole('navigation', { name: 'Etapas do projeto' }), p = repositorio.criar({ ...modelo, itens: [{ id: 'l', ref: 'LED1', componenteId: 'led', parametros: {} }], ligacoes: [{ id: 'a', de: { item: 'placa', pino: 'GPIO2' }, para: { item: 'l', pino: 'A' }, sinal: null, cor: null }, { id: 'b', de: { item: 'l', pino: 'K' }, para: { item: 'placa', pino: 'GND1' }, sinal: null, cor: null }], logica: { ...modelo.logica, regras: [] }, encaixes: {}, posicoes: {} });
  await page.goto(`${base}/projetos/${p.id}/componentes`);
  await etapas.getByRole('link', { name: /Componentes.*feita/ }).waitFor();
  await etapas.getByRole('link', { name: /Verificação.*tem erros/ }).waitFor();
  await page.getByRole('link', { name: 'Próxima etapa: Ligações' }).click();
  await page.waitForURL(/ligacoes$/);
  await page.locator('body').press('?');
  const ajuda = page.getByRole('dialog', { name: 'Ajuda: Ligações' });
  await ajuda.getByText('Remover a ligação selecionada').waitFor();
  await foto('ajuda');
  await ajuda.press('Escape'); await ajuda.waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: 'Ajuda' }).click(); await ajuda.getByRole('button', { name: 'Fechar' }).click(); await ajuda.waitFor({ state: 'hidden' });
});

await finalizar();
