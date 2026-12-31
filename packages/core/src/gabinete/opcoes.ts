import { z } from 'zod';

export const FACES = { tampa: 'Tampa', frente: 'Frente', tras: 'Trás', esquerda: 'Esquerda', direita: 'Direita' } as const;
export type Face = keyof typeof FACES;
export type Local = 'dentro' | 'tampa' | 'fora';
export const AberturaExtra = z.strictObject({
  id: z.string().min(1).max(64), face: z.enum(['tampa', 'frente', 'tras', 'esquerda', 'direita']), forma: z.enum(['retangulo', 'circulo']),
  /** Centro, medido do canto inferior esquerdo da face, vista de fora. */
  x: z.number().min(0).max(400), y: z.number().min(0).max(400), largura: z.number().min(1).max(200), altura: z.number().min(1).max(200),
});
export type AberturaExtra = z.infer<typeof AberturaExtra>;
export const OpcoesGabinete = z.strictObject({
  conteudo: z.enum(['pcb', 'protoboard']),
  paredeMm: z.number().min(1.2).max(6), margemMm: z.number().min(1).max(30), cantoMm: z.number().min(0).max(12),
  /** Folga entre a tampa e a base. Depende da impressora. */
  folgaMm: z.number().min(0.05).max(1),
  /** Altura interna. null: a menor que comporta tudo. */
  alturaMm: z.number().min(10).max(200).nullable(),
  ventilacao: z.boolean(), abas: z.boolean(),
  identificar: z.boolean(),
  /** null: o nome do projeto. */
  texto: z.string().max(40).nullable(),
  /** Onde fica cada peça ligada por fios. */
  locais: z.record(z.string().max(64), z.enum(['dentro', 'tampa', 'fora'])),
  /** Centro das peças da tampa, vista de cima, a partir do canto de trás à esquerda do vão interno. */
  naTampa: z.record(z.string().max(64), z.strictObject({ x: z.number().min(0).max(700), y: z.number().min(0).max(700) })),
  aberturas: z.array(AberturaExtra).max(30),
});
export type OpcoesGabinete = z.infer<typeof OpcoesGabinete>;
export const GABINETE_PADRAO: OpcoesGabinete = { conteudo: 'pcb', paredeMm: 2, margemMm: 2, cantoMm: 3, folgaMm: 0.25, alturaMm: null, ventilacao: true, abas: false, identificar: true, texto: null, locais: {}, naTampa: {}, aberturas: [] };
