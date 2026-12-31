import type { ConteudoProjeto } from '@openlab/core';
import { chamar } from './edicao.ts';
import { useEffect, useState } from 'react';

export type EstadoKicad = { ativo: false } | { ativo: true; versao: string; problema: string | null };
export interface AchadoKicad { origem: 'esquema' | 'placa'; nivel: 'erro' | 'alerta'; tipo: string; texto: string; itens: string[] }

async function pedir(url: string, sinal?: AbortSignal, conteudo?: ConteudoProjeto): Promise<Response> {
  const r = await chamar(url, conteudo ? { method: 'POST', signal: sinal, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ conteudo }) } : { signal: sinal })
    .catch((e: Error) => { throw e.name === 'AbortError' ? e : new Error('Sem resposta do servidor. Verifique se o lab_IoT está em execução.'); });
  if (r.ok) return r;
  const d = await r.json().catch(() => null) as { mensagem?: string } | null;
  throw new Error(d?.mensagem ?? `O servidor respondeu com o erro ${r.status}.`);
}
export const kicad = {
  conferir: async (c: ConteudoProjeto, sinal: AbortSignal) => ((await (await pedir('/api/kicad/conferir', sinal, c)).json()) as { achados: AchadoKicad[] }).achados,
  fabricacao: async (c: ConteudoProjeto, sinal: AbortSignal) => (await pedir('/api/kicad/fabricacao', sinal, c)).blob(),
};
/** KiCad do servidor. null enquanto carrega; "falhou" se a consulta não teve resposta. */
export function useKicad(): EstadoKicad | 'falhou' | null {
  const [estado, setEstado] = useState<EstadoKicad | 'falhou' | null>(null);
  useEffect(() => { const c = new AbortController(); pedir('/api/kicad', c.signal).then((r) => r.json()).then((e) => setEstado(e as EstadoKicad), () => { if (!c.signal.aborted) setEstado('falhou'); }); return () => c.abort(); }, []);
  return estado;
}
