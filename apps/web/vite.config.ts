import { copyFileSync } from 'node:fs';
import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';

const saidaDemo = resolve(import.meta.dirname, 'dist-demo');
/** A demonstração leva o catálogo já validado e uma página 404, que o GitHub Pages usa para os endereços internos. */
const demonstracao = (): Plugin => ({
  name: 'openlab-demo',
  async generateBundle() {
    const { carregarCatalogo } = await import('../server/src/catalogo.ts');
    const catalogo = carregarCatalogo(resolve(import.meta.dirname, '../../catalogo'));
    if (catalogo.problemas.length) this.error(`Catálogo com problemas: ${catalogo.problemas.map((p) => p.arquivo).join(', ')}`);
    this.emitFile({ type: 'asset', fileName: 'catalogo.json', source: JSON.stringify(catalogo) });
    this.emitFile({ type: 'asset', fileName: '.nojekyll', source: '' });
  },
  closeBundle() { copyFileSync(resolve(saidaDemo, 'index.html'), resolve(saidaDemo, '404.html')); },
});

export default defineConfig(({ mode }) => {
  const demo = mode === 'demo', env = loadEnv(mode, import.meta.dirname, '');
  return {
    plugins: [react(), tailwindcss(), ...(demo ? [demonstracao()] : [])],
    ...(demo && { base: env.OPENLAB_BASE, build: { outDir: saidaDemo } }),
    server: { proxy: { '/api': 'http://127.0.0.1:8080' } },
  };
});
