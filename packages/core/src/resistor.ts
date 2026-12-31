export type CorFaixa = 'preto' | 'marrom' | 'vermelho' | 'laranja' | 'amarelo' | 'verde' | 'azul' | 'violeta' | 'cinza' | 'branco' | 'ouro' | 'prata';
const DIGITOS: CorFaixa[] = ['preto', 'marrom', 'vermelho', 'laranja', 'amarelo', 'verde', 'azul', 'violeta', 'cinza', 'branco'];

/** Valor em ohms de um texto como "4,7 kΩ", ou null. */
export function ohms(valor: string): number | null {
  const m = /^(\d+(?:,\d+)?)\s*([kM]?)Ω$/.exec(valor.trim());
  return m ? Number(m[1]!.replace(',', '.')) * { '': 1, k: 1e3, M: 1e6 }[m[2] as '' | 'k' | 'M'] : null;
}

/** Faixas de um resistor de 4 faixas, com tolerância de 5 %. Aceita textos como "4,7 kΩ". */
export function faixasResistor(valor: string): [CorFaixa, CorFaixa, CorFaixa, CorFaixa] | null {
  const r = ohms(valor);
  if (r === null || r < 1) return null;
  const expoente = Math.floor(Math.log10(r) + 1e-9) - 1;
  const doisDigitos = Math.round(r / 10 ** expoente);
  const multiplicador = expoente === -1 ? 'ouro' : DIGITOS[expoente];
  const [a, b] = [DIGITOS[Math.floor(doisDigitos / 10)], DIGITOS[doisDigitos % 10]];
  return a && b && multiplicador ? [a, b, multiplicador, 'ouro'] : null;
}
