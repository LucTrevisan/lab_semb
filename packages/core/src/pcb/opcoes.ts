import { z } from 'zod';

export const OpcoesPcb = z.strictObject({
  /** null: calculada para caber tudo. */
  largura: z.number().min(20).max(300).nullable(), altura: z.number().min(20).max(300).nullable(),
  /** 1: só a face de baixo tem cobre, como nas placas feitas na escola. */
  camadas: z.union([z.literal(1), z.literal(2)]),
  trilhaMm: z.number().min(0.2).max(2), trilhaLargaMm: z.number().min(0.3).max(4), folgaMm: z.number().min(0.15).max(1),
  furosFixacao: z.boolean(),
  /** Distância entre as fileiras de pinos da controladora. null: a do catálogo. */
  fileirasMm: z.number().min(7).max(60).nullable(),
  /** Centro de cada peça. Vazio: posicionamento automático. */
  posicoes: z.record(z.string().max(64), z.strictObject({ x: z.number().min(-400).max(700), y: z.number().min(-400).max(700), giro: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]) })),
  conexoes: z.record(z.string().max(64), z.enum(['placa', 'fios'])),
});
export type OpcoesPcb = z.infer<typeof OpcoesPcb>;
export const PCB_PADRAO: OpcoesPcb = { largura: null, altura: null, camadas: 2, trilhaMm: 0.4, trilhaLargaMm: 1, folgaMm: 0.25, furosFixacao: true, fileirasMm: null, posicoes: {}, conexoes: {} };
