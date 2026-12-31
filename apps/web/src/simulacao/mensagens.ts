import type { Arquivo, BaseCatalogo, ConteudoProjeto } from '@openlab/core';
import type { Controle, EstadoWeb, PedidoWeb, Publicacao, RespostaWeb, Retrato } from '@openlab/simulador';

export type Modo = 'comportamental' | 'firmware';
export interface ErroSimulacao { mensagem: string; arquivo?: string; linha?: number }
export interface GrupoControles { itemId: string; ref: string; controles: Controle[] }
export type Pedido =
  | { tipo: 'iniciar'; conteudo: ConteudoProjeto; catalogo: BaseCatalogo; arquivos: Arquivo[]; /** Programa compilado. null: simulação comportamental. */ hex: string | null; velocidade: number; janelaUs: number }
  | { tipo: 'rodar'; rodando: boolean }
  | { tipo: 'velocidade'; velocidade: number }
  | { tipo: 'janela'; us: number }
  | { tipo: 'controle'; itemId: string; id: string; valor: number | string }
  | { tipo: 'web'; pedido: PedidoWeb }
  | { tipo: 'serial'; texto: string };
export type Resposta =
  | { tipo: 'pronto'; controles: GrupoControles[]; semModelo: string[] }
  | { tipo: 'quadro'; retrato: Retrato; serial: string; publicacoes: Publicacao[]; web: EstadoWeb | null; respostas: RespostaWeb[]; /** Segundos simulados por segundo real. */ ritmo: number }
  | { tipo: 'erro'; erro: ErroSimulacao };
