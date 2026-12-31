import type { Bancada } from './bancada.ts';

/** Um jeito de executar o programa do projeto sobre a bancada. O tempo é sempre o simulado, em microssegundos. */
export interface Motor {
  readonly bancada: Bancada;
  readonly modo: 'comportamental' | 'firmware';
  /** Executa até "us" ou até a função pedir para parar, conferida de tempos em tempos. Devolve falso se o programa terminou por erro. */
  executar(ateUs: number, parar: () => boolean): void;
  agora(): number;
  enviarSerial(texto: string): void;
  /** Bytes enviados pela serial desde a última chamada, como texto em UTF-8. */
  lerSerial(): string;
  /** Erro que encerrou a execução. */
  erro: { mensagem: string; arquivo?: string; linha?: number } | null;
}

/** Junta os bytes da serial e só entrega caracteres completos. */
export class SaidaSerial {
  private bytes: number[] = [];
  private decodificador = new TextDecoder('utf-8');
  por(b: number) { this.bytes.push(b & 255); }
  tomar(): string { const t = this.decodificador.decode(Uint8Array.from(this.bytes), { stream: true }); this.bytes = []; return t; }
}
