// Abre o Lab IoT para a rede do laboratório, com HTTPS. Requer "npm run build" antes.
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

if (!existsSync(resolve(import.meta.dirname, '../apps/web/dist/index.html'))) { console.error('Execute "npm run build" antes.'); process.exit(1); }
process.env.HOST ??= '0.0.0.0';
process.env.HTTPS ??= '1';
await import('../apps/server/src/index.ts');
