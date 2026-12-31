import { NIVEIS_RUBRICA, type Criterio, type Rubrica } from '@openlab/core';
import { Plus, Trash2 } from 'lucide-react';
import { novoId } from '../dados/ids.ts';

export function EditorRubrica({ rubrica, aoMudar }: { rubrica: Rubrica; aoMudar: (r: Rubrica, grupo?: string) => void }) {
  const mudar = (id: string, parte: Partial<Criterio>, grupo: string) => aoMudar(rubrica.map((c) => (c.id === id ? { ...c, ...parte } : c)), `rubrica-${id}-${grupo}`);
  return (
    <div className="space-y-4">
      {rubrica.map((c, n) => (
        <fieldset key={c.id} className="rounded border border-linha bg-caixa p-3">
          <legend className="sr-only">Critério {n + 1}</legend>
          <div className="flex items-end gap-2">
            <label className="min-w-0 flex-1 text-sm font-medium">Critério<input className="campo mt-1 font-normal" required maxLength={120} value={c.nome} onChange={(e) => mudar(c.id, { nome: e.target.value }, 'nome')} /></label>
            <label className="w-20 text-sm font-medium">Peso<input type="number" min={1} max={100} required className="campo mt-1 font-normal" value={c.peso} onChange={(e) => { const p = Math.round(Number(e.target.value)); if (p >= 1 && p <= 100) mudar(c.id, { peso: p }, 'peso'); }} /></label>
            <button type="button" className="botao-icone" title="Remover critério" aria-label={`Remover ${c.nome || `critério ${n + 1}`}`} disabled={rubrica.length === 1} onClick={() => aoMudar(rubrica.filter((x) => x.id !== c.id))}><Trash2 size={18} /></button>
          </div>
          <div className="mt-2 grid gap-2 sm:grid-cols-2 2xl:grid-cols-4">
            {NIVEIS_RUBRICA.map((n, i) => <label key={n.nome} className="text-sm font-medium">{n.nome} ({(n.fator * 10).toLocaleString('pt-BR')})<textarea className="campo mt-1 min-h-20 py-2 font-normal" maxLength={500} value={c.niveis[i]} onChange={(e) => mudar(c.id, { niveis: c.niveis.map((x, k) => (k === i ? e.target.value : x)) as Criterio['niveis'] }, `n${i}`)} /></label>)}
          </div>
        </fieldset>
      ))}
      <button type="button" className="botao" disabled={rubrica.length >= 20} onClick={() => aoMudar([...rubrica, { id: novoId(), nome: 'Novo critério', peso: 10, niveis: ['', '', '', ''] }])}><Plus size={18} aria-hidden />Adicionar critério</button>
    </div>
  );
}
