// Roda antes de a página aparecer, para não piscar no tema errado. A escolha fica em src/dados/tema.ts.
(function () {
  var t = null;
  try { t = localStorage.getItem('openlab-tema'); } catch (e) { /* armazenamento bloqueado */ }
  if (t !== 'claro' && t !== 'escuro') t = matchMedia('(prefers-color-scheme: dark)').matches ? 'escuro' : 'claro';
  document.documentElement.dataset.tema = t;
  document.querySelector('meta[name=theme-color]').content = t === 'escuro' ? '#17233a' : '#ffffff';
})();
