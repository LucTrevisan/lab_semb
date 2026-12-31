import { paraArquivo, type Componente, type ConteudoProjeto, type ModeloProjeto, type Placa, type Projeto, type Proposta, type ResumoProjeto } from '@openlab/core';
import { chamar } from './edicao.ts';
import { ErroConflito } from './gravador.ts';

export interface Catalogo {
  placas: Placa[]; componentes: Componente[]; modelos: ModeloProjeto[]; problemas: { arquivo: string; motivo: string }[];
}

export type EstadoIa = { ativa: false } | { ativa: true; nome: string; modelo: string; destino: string; local: boolean; problema: string | null };

/** Gravação iniciada ao sair do editor. As leituras esperam por ela para não mostrar dados antigos. */
let gravacaoDeSaida: Promise<unknown> = Promise.resolve();
export function aguardarAntesDeLer(p: Promise<unknown>): void { gravacaoDeSaida = p.catch(() => {}); }

/** Evento da janela: o servidor respondeu que é preciso entrar. */
export const AO_PERDER_SESSAO = 'openlab-sem-sessao';
export async function pedir<T>(metodo: string, url: string, corpo?: unknown, sinal?: AbortSignal): Promise<T> {
  let r: Response;
  try {
    r = await chamar(url, {
      method: metodo, signal: sinal,
      ...(corpo === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) }),
    });
  } catch {
    throw new Error('Sem resposta do servidor. Verifique se o lab_IoT está em execução e se há conexão com a rede.');
  }
  if (r.status === 204) return undefined as T;
  const dados = await r.json().catch(() => null) as { codigo?: string; mensagem?: string } | null;
  if (dados?.codigo === 'sem-sessao') window.dispatchEvent(new Event(AO_PERDER_SESSAO));
  if (r.status === 409) throw new ErroConflito(dados?.mensagem);
  if (!r.ok) throw new Error(dados?.mensagem ?? `O servidor respondeu com o erro ${r.status}.`);
  return dados as T;
}

const url = (id: string) => `/api/projetos/${encodeURIComponent(id)}`;
export const api = {
  catalogo: () => pedir<Catalogo>('GET', '/api/catalogo'),
  ia: () => pedir<EstadoIa>('GET', '/api/ia'),
  proporComIa: (pedido: string, conteudo: ConteudoProjeto, sinal: AbortSignal) => pedir<Proposta>('POST', '/api/ia/proposta', { pedido, conteudo }, sinal),
  explicarComIa: (trecho: string, codigo: string) => pedir<{ texto: string }>('POST', '/api/ia/explicar', { trecho, codigo }),
  listar: async (lixeira: boolean) => { await gravacaoDeSaida; return pedir<ResumoProjeto[]>('GET', `/api/projetos${lixeira ? '?lixeira=1' : ''}`); },
  obter: async (id: string) => { await gravacaoDeSaida; return pedir<Projeto>('GET', url(id)); },
  criar: (nome: string) => pedir<Projeto>('POST', '/api/projetos', { nome }),
  criarDeModelo: (modeloId: string) => pedir<Projeto>('POST', '/api/projetos', { modeloId }),
  importar: (arquivo: unknown) => pedir<Projeto>('POST', '/api/projetos/importar', arquivo),
  criarCopia: (conteudo: ConteudoProjeto) => pedir<Projeto>('POST', '/api/projetos/importar', paraArquivo(conteudo)),
  gravar: (id: string, revisao: number, conteudo: ConteudoProjeto) => pedir<Projeto>('PUT', url(id), { revisao, conteudo }),
  duplicar: (id: string) => pedir<Projeto>('POST', `${url(id)}/duplicar`),
  excluir: (id: string) => pedir<void>('DELETE', url(id)),
  excluirDefinitivamente: (id: string) => pedir<void>('DELETE', `${url(id)}?definitivo=1`),
  restaurar: (id: string) => pedir<Projeto>('POST', `${url(id)}/restaurar`),
  urlExportar: (id: string) => `${url(id)}/exportar`,
};

export const mensagem = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function contem(texto: string, busca: string): boolean {
  const n = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const t = n(texto);
  return n(busca).split(/\s+/).every((p) => t.includes(p));
}
