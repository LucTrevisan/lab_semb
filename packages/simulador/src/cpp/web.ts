import type { PedidoWeb, RespostaWeb } from '../tipos.ts';

const LIMITE_US = 8_000_000;
/** Ligação entre o celular simulado e o servidor do programa. Nada sai do computador. */
export class RedeWeb {
  ponto: { rede: string; senha: string; ip: string } | null = null;
  aberto = false; usado = false;
  private fila: { p: PedidoWeb; us: number }[] = []; private prontas: RespostaWeb[] = [];
  pedir(p: PedidoWeb, us: number) { this.usado = true; if (this.fila.length >= 8) this.responder({ id: p.id, falha: 'A placa está ocupada.' }); else this.fila.push({ p, us }); }
  proximo(): PedidoWeb | null { return this.fila.shift()?.p ?? null; }
  responder(r: RespostaWeb) { this.prontas.push(r); }
  tomar(us: number): RespostaWeb[] {
    while (this.fila[0] && us - this.fila[0].us > LIMITE_US) this.responder({ id: this.fila.shift()!.p.id, falha: 'A placa não atendeu a tempo. Confira se handleClient() é chamada a cada volta do loop().' });
    const r = this.prontas; this.prontas = []; return r;
  }
}
