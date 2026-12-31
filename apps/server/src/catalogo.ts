import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { Componente, ModeloProjeto, pendenciasDeCatalogo, Placa } from '@openlab/core';
import { z } from 'zod';

export interface Catalogo {
  placas: Placa[];
  componentes: Componente[];
  modelos: ModeloProjeto[];
  /** Arquivos recusados, com o motivo. Um arquivo ruim não derruba o servidor. */
  problemas: { arquivo: string; motivo: string }[];
}

export function carregarCatalogo(raiz: string): Catalogo {
  const problemas: Catalogo['problemas'] = [];

  function ler<T extends { id: string; nome?: string }>(pasta: string, esquema: z.ZodType<T>): T[] {
    const itens: T[] = [];
    for (const nome of readdirSync(join(raiz, pasta)).filter((n) => n.endsWith('.json')).sort()) {
      const arquivo = `${pasta}/${nome}`;
      try {
        const r = esquema.safeParse(JSON.parse(readFileSync(join(raiz, pasta, nome), 'utf8')));
        if (!r.success) problemas.push({ arquivo, motivo: z.prettifyError(r.error) });
        else if (r.data.id !== basename(nome, '.json')) problemas.push({ arquivo, motivo: `o id "${r.data.id}" deve ser igual ao nome do arquivo` });
        else itens.push(r.data);
      } catch (e) {
        problemas.push({ arquivo, motivo: e instanceof Error ? e.message : String(e) });
      }
    }
    return itens.sort((a, b) => (a.nome ?? a.id).localeCompare(b.nome ?? b.id, 'pt-BR', { numeric: true }));
  }

  const placas = ler('placas', Placa);
  const componentes = ler('componentes', Componente);
  const modelos = ler('modelos', ModeloProjeto);
  for (const m of modelos)
    for (const p of pendenciasDeCatalogo(m.conteudo, placas, componentes))
      problemas.push({ arquivo: `modelos/${m.id}.json`, motivo: p.texto });
  return { placas, componentes, modelos, problemas };
}
