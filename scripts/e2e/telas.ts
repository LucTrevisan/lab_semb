import assert from 'node:assert/strict';
import { base, catalogo, contexto, finalizar, foto, modelo, page, passo, repositorio, vigiar } from './base.ts';

await passo('telas cabem em notebook, tablet e celular', async () => {
  const projeto = repositorio.criar(modelo).id, carrinho = repositorio.criar(catalogo.modelos.find((m) => m.id === 'carrinho-wifi')!.conteudo).id;
  const telas: Record<string, string> = {
    painel: '/', projetos: '/projetos', placas: '/placas', uno: '/placas/arduino-uno', pico: '/placas/raspberry-pi-pico-w', s3: '/placas/esp32-s3-devkitc-1',
    devkit: '/placas/esp32-devkit', nano: '/placas/arduino-nano', componentes: '/componentes', dht22: '/componentes/dht22', sobre: '/sobre',
    'editor-ideia': `/projetos/${projeto}/ideia`, 'editor-construir': `/projetos/${projeto}/construir`, 'carrinho-construir': `/projetos/${carrinho}/construir`, 'carrinho-simulacao': `/projetos/${carrinho}/simulacao`, 'editor-componentes': `/projetos/${projeto}/componentes`,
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
      await p.getByText(/^Abrindo (o código|a construção|o 3D|a simulação|a placa|o gabinete)…$/).waitFor({ state: 'detached' });
      if (nome === 'editor-3d') await p.waitForFunction('window.cenaOpenLab?.medir().malhas > 0');
      if (nome === 'editor-pcb') await p.locator('[data-pcb=pronta]').waitFor({ timeout: 20_000 });
      if (nome === 'editor-gabinete') { await p.locator('[data-gabinete=pronto]').waitFor({ timeout: 20_000 }); await p.waitForFunction('window.gabineteOpenLab?.medir().malhas > 5'); }
      if (nome === 'editor-construir') await p.waitForFunction('window.cenaOpenLab?.medir().malhas > 0');
      if (nome === 'carrinho-construir') await p.waitForFunction('window.carroOpenLab?.medir().malhas > 0');
      if (nome.endsWith('-simulacao')) { await p.getByRole('button', { name: 'Iniciar' }).click(); await p.locator('[data-tempo]').waitFor(); await p.waitForTimeout(1500); }
      if (nome === 'carrinho-simulacao') await p.frameLocator('iframe[title="Página servida pela placa"]').getByRole('button', { name: 'Avançar' }).waitFor();
      if (nome === 'carrinho-construir') await p.waitForTimeout(800);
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

await passo('tema claro e escuro: troca, fica guardado e o texto continua legível', async () => {
  const p = vigiar(await contexto.newPage()), tema = () => p.evaluate('document.documentElement.dataset.tema');
  await p.setViewportSize({ width: 1366, height: 768 });
  await p.goto(base); assert.equal(await tema(), 'claro');
  await p.getByRole('button', { name: 'Tema escuro' }).click(); assert.equal(await tema(), 'escuro');
  await p.reload(); assert.equal(await tema(), 'escuro');
  await p.getByRole('button', { name: 'Tema claro' }).waitFor();
  const carrinho = repositorio.criar(catalogo.modelos.find((m) => m.id === 'carrinho-wifi')!.conteudo).id;
  const id = repositorio.criar(modelo).id, com = `/projetos/${repositorio.criar({ ...modelo, ligacoes: modelo.ligacoes.slice(3) }).id}`;
  const rotas = ['/', '/projetos', '/turmas', '/placas', '/placas/arduino-uno', '/componentes', '/componentes/dht22', '/sobre', `${com}/verificacao`, `${com}/ligacoes`,
    `/projetos/${carrinho}/construir`, `/projetos/${carrinho}/simulacao`, ...['ideia', 'construir', 'componentes', 'componentes?vista=materiais', 'ligacoes', 'ligacoes?vista=3d', 'codigo', 'codigo?vista=funcionamento', 'codigo?vista=gravar', 'simulacao', 'verificacao', 'pcb', 'gabinete', 'documentacao'].map((r) => `/projetos/${id}/${r}`)];
  const ruins: string[] = [];
  for (const claro of [false, true]) {
    if (claro) { await p.goto(base); await p.getByRole('button', { name: 'Tema claro' }).click(); }
    for (const rota of rotas) {
      await p.goto(base + rota); await p.locator('h1').first().waitFor({ state: 'attached' }); if (rota.startsWith('/projetos/')) await p.locator('[data-estado=salvo]').waitFor();
      await p.getByText(/^Abrindo (o código|a construção|o 3D|a simulação|a placa|o gabinete)…$/).waitFor({ state: 'detached' });
      if (rota.endsWith('/simulacao')) { await p.getByRole('button', { name: 'Iniciar' }).click(); await p.locator('[data-tempo]').waitFor(); }
      await p.waitForTimeout(700);
      // Contraste de cada texto com o fundo pintado atrás dele. Desenhos em SVG e botões desativados ficam de fora.
      const r = await p.evaluate(`(() => {
        const tela = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
        const cor = (c) => { tela.clearRect(0, 0, 1, 1); tela.fillStyle = c; tela.fillRect(0, 0, 1, 1); const d = tela.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
        const sobre = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3]));
        const luz = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
        const fora = new Set(), w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (w.nextNode()) {
          const t = w.currentNode.data.trim(), e = w.currentNode.parentElement;
          if (!t || e.closest('svg, script, style, option, :disabled, [aria-hidden=true], .sr-only') || !e.checkVisibility({ opacityProperty: true })) continue;
          const camadas = []; let opaco = true, x = e;
          for (; x; x = x.parentElement) { const s = getComputedStyle(x); if (s.backgroundImage !== 'none' || Number(s.opacity) < 1) { opaco = false; break; } const c = cor(s.backgroundColor); if (c[3]) camadas.push(c); if (c[3] === 1) break; }
          if (!opaco) continue;
          const fundo = camadas.reduceRight((b, a) => sobre(a, b), [255, 255, 255]), texto = sobre(cor(getComputedStyle(e).color), fundo);
          const [a, b] = [luz(texto), luz(fundo)].sort((m, n) => n - m), k = (a + 0.05) / (b + 0.05);
          if (k < 4.5) fora.add(t.slice(0, 30) + ' ' + k.toFixed(1));
        }
        return [...fora].slice(0, 6);
      })()`) as string[];
      if (r.length) ruins.push(`${claro ? 'claro' : 'escuro'} ${rota.replace(id, 'x')}: ${r.join('; ')}`);
      if (!claro) await foto(`escuro${rota.replace(id, 'x').replace(com, '/erros').replaceAll(/[^a-z0-9]+/g, '-')}`, p);
    }
  }
  await p.close();
  assert.deepEqual(ruins, []);
});

await finalizar();
