import { describe, expect, it } from 'vitest';
import {
  adicionarItem, alterarParametro, ArquivoProjeto, Componente, ConteudoProjeto, conteudoVazio, paraArquivo,
  pendenciasDeCatalogo, removerItem,
} from '../src/index.ts';

const resistor = Componente.parse({
  id: 'resistor', nome: 'Resistor', categoria: 'passivo', descricao: 'x', prefixo: 'R', forma: 'resistor', cor: '#ccaa88',
  pinos: [], tensao: null, corrente: null, exemplos: ['x'], datasheet: null,
  parametros: [{ id: 'valor', nome: 'Valor', opcoes: ['220 Ω', '10 kΩ'], padrao: '220 Ω' }],
});

describe('itens do projeto', () => {
  it('numera cada peça e reaproveita o designador liberado', () => {
    let p = conteudoVazio('Teste');
    for (const id of ['a', 'b', 'c']) p = adicionarItem(p, resistor, id);
    expect(p.itens.map((i) => i.ref)).toEqual(['R1', 'R2', 'R3']);
    p = adicionarItem(removerItem(p, 'b'), resistor, 'd');
    expect(p.itens.map((i) => i.ref)).toEqual(['R1', 'R3', 'R2']);
  });

  it('altera o parâmetro só da peça escolhida', () => {
    let p = adicionarItem(adicionarItem(conteudoVazio('T'), resistor, 'a'), resistor, 'b');
    p = alterarParametro(p, 'b', 'valor', '10 kΩ');
    expect(p.itens.map((i) => i.parametros.valor)).toEqual(['220 Ω', '10 kΩ']);
  });

  it('aponta placa e componentes ausentes do catálogo', () => {
    const p = { ...adicionarItem(conteudoVazio('T'), resistor, 'a'), placaId: 'outra' };
    expect(pendenciasDeCatalogo(p, [], [resistor])).toHaveLength(1);
    expect(pendenciasDeCatalogo(p, [], []).map((x) => x.itemRef)).toEqual([null, 'R1']);
  });
});

describe('validação', () => {
  it('recusa nome em branco e designador repetido', () => {
    expect(ConteudoProjeto.safeParse(conteudoVazio('  ')).success).toBe(false);
    const p = adicionarItem(conteudoVazio('T'), resistor, 'a');
    expect(ConteudoProjeto.safeParse({ ...p, itens: [p.itens[0], { ...p.itens[0], id: 'z' }] }).success).toBe(false);
  });

  it('exporta e importa sem perda', () => {
    const p = adicionarItem(conteudoVazio('T'), resistor, 'a');
    expect(ArquivoProjeto.parse(JSON.parse(JSON.stringify(paraArquivo(p)))).conteudo).toEqual(p);
  });

  it('recusa arquivo de versão desconhecida', () => {
    expect(ArquivoProjeto.safeParse({ ...paraArquivo(conteudoVazio('T')), versaoEsquema: 99 as never }).success).toBe(false);
  });
});
