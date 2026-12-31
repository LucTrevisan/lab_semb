import { defineConfig } from 'vitest/config';

// Alguns testes percorrem todas as placas e todos os projetos prontos e passam de 5 s em um computador ocupado.
export default defineConfig({ test: { testTimeout: 30_000 } });
