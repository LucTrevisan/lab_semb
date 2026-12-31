import { useSyncExternalStore } from 'react';

export type Tema = 'claro' | 'escuro';
const CHAVE = 'openlab-tema', ouvintes = new Set<() => void>();
const atual = (): Tema => (document.documentElement.dataset.tema === 'escuro' ? 'escuro' : 'claro');

function aplicar(t: Tema) {
  document.documentElement.dataset.tema = t;
  document.querySelector<HTMLMetaElement>('meta[name=theme-color]')!.content = t === 'escuro' ? '#17233a' : '#ffffff';
  ouvintes.forEach((f) => f());
}
/** O primeiro valor vem de public/tema.js: a escolha guardada ou, sem ela, o tema do sistema. */
export function mudarTema(t: Tema) {
  try { localStorage.setItem(CHAVE, t); } catch { /* sem armazenamento, vale até fechar a página */ }
  aplicar(t);
}
// Outra aba do mesmo navegador mudou o tema.
window.addEventListener('storage', (e) => { if (e.key === CHAVE && (e.newValue === 'claro' || e.newValue === 'escuro')) aplicar(e.newValue); });

const ouvir = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; };
export const useTema = () => useSyncExternalStore(ouvir, atual);
