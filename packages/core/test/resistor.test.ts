import { expect, it } from 'vitest';
import { faixasResistor } from '../src/index.ts';

it.each([
  ['220 Ω', 'vermelho vermelho marrom ouro'], ['100 Ω', 'marrom preto marrom ouro'], ['4,7 kΩ', 'amarelo violeta vermelho ouro'],
  ['1 kΩ', 'marrom preto vermelho ouro'], ['10 kΩ', 'marrom preto laranja ouro'], ['1 MΩ', 'marrom preto verde ouro'], ['4,7 Ω', 'amarelo violeta ouro ouro'],
])('%s', (valor, faixas) => expect(faixasResistor(valor)?.join(' ')).toBe(faixas));

it('recusa texto que não é resistência', () => expect(faixasResistor('abc')).toBeNull());
