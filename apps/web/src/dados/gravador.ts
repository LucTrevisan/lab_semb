import type { ConteudoProjeto, Projeto } from '@openlab/core';

export type EstadoGravacao = 'salvo' | 'pendente' | 'salvando' | 'erro' | 'conflito';
type Enviar = (revisao: number, conteudo: ConteudoProjeto) => Promise<Pick<Projeto, 'revisao'>>;

export class ErroConflito extends Error {}

/** Grava alterações em sequência, uma por vez, sempre a partir da última revisão confirmada. */
export class Gravador {
  private revisao: number;
  private enviar: Enviar;
  private aoMudar: (estado: EstadoGravacao, erro?: string) => void;
  private espera: number;
  private pendente: ConteudoProjeto | null = null;
  private relogio: ReturnType<typeof setTimeout> | undefined;
  private envio: Promise<void> | null = null;
  private emConflito = false;

  constructor(revisao: number, enviar: Enviar, aoMudar: (estado: EstadoGravacao, erro?: string) => void, espera = 700) {
    this.revisao = revisao;
    this.enviar = enviar;
    this.aoMudar = aoMudar;
    this.espera = espera;
  }

  get temPendencia(): boolean { return this.pendente !== null || this.envio !== null; }

  alterar(conteudo: ConteudoProjeto): void {
    this.pendente = conteudo;
    if (this.emConflito) return;
    this.aoMudar('pendente');
    clearTimeout(this.relogio);
    this.relogio = setTimeout(() => void this.gravarAgora(), this.espera);
  }

  /** Resolve quando não há mais nada a enviar ou quando um envio falha. */
  gravarAgora(): Promise<void> {
    clearTimeout(this.relogio);
    this.envio ??= this.esvaziar().finally(() => { this.envio = null; });
    return this.envio;
  }

  private async esvaziar(): Promise<void> {
    while (this.pendente && !this.emConflito) {
      const conteudo = this.pendente;
      this.pendente = null;
      this.aoMudar('salvando');
      try {
        this.revisao = (await this.enviar(this.revisao, conteudo)).revisao;
      } catch (e) {
        this.pendente ??= conteudo;
        this.emConflito = e instanceof ErroConflito;
        this.aoMudar(this.emConflito ? 'conflito' : 'erro', e instanceof Error ? e.message : String(e));
        return;
      }
    }
    if (!this.emConflito) this.aoMudar('salvo');
  }
}
