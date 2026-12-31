import type { FastifyRequest } from 'fastify';
import { z } from 'zod';

/** Atrás de um proxy, todo pedido parece local: com x-forwarded-for, ele é tratado como de outro computador. */
export const nesteComputador = (req: FastifyRequest) => !req.headers['x-forwarded-for'] && /^(127\.|::1$|::ffff:127\.)/.test(req.socket.remoteAddress ?? '');

export class ErroHttp extends Error {
  readonly statusCode: number;
  readonly codigo: string;
  constructor(statusCode: number, codigo: string, mensagem: string) {
    super(mensagem);
    this.statusCode = statusCode;
    this.codigo = codigo;
  }
}

export function validar<T>(esquema: z.ZodType<T>, valor: unknown): T {
  const r = esquema.safeParse(valor);
  if (!r.success) throw new ErroHttp(400, 'dados-invalidos', z.prettifyError(r.error));
  return r.data;
}
