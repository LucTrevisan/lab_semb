import { describe, expect, it } from 'vitest';
import {
  atividadeDeProjeto, calcularNota, compararProjetos, ConteudoAtividade, conteudoVazio, DOCUMENTOS, gerarDocumento, paraCsv, projetoInicial, resultadosParaCsv, resumirTrabalho, rubricaPadrao, TEXTOS, textosGerados,
  type IdDocumento,
} from '../src/index.ts';
import { cat, montar } from './montar.ts';

const irrigacao = cat.modelos.find((m) => m.id === 'irrigacao-automatica')!.conteudo;
const ids = Object.keys(DOCUMENTOS) as IdDocumento[];
describe('documentos', () => {
  it('gera os cinco para todos os projetos prontos e para um projeto vazio, sem buracos no texto', () => {
    for (const c of [...cat.modelos.map((m) => m.conteudo), conteudoVazio('Vazio')]) for (const id of ids) {
      const d = gerarDocumento(id, c, cat), texto = JSON.stringify(d);
      expect(texto, `${c.nome} ${id}`).not.toMatch(/undefined|NaN|\[object|, ,/);
      for (const s of d.secoes) { expect(s.blocos.length, `${id} ${s.titulo}`).toBeGreaterThan(0); for (const b of s.blocos) if (b.t === 'tabela') for (const l of b.linhas) expect(l.length).toBe(b.colunas.length); }
    }
  });
  it('cobre as partes pedidas de cada documento', () => {
    const titulos = (id: IdDocumento) => gerarDocumento(id, irrigacao, cat).secoes.map((s) => s.titulo);
    expect(titulos('plano')).toEqual(['Objetivos de aprendizagem', 'Competências desenvolvidas', 'Materiais necessários', 'Tempo estimado', 'Procedimentos', 'Critérios de avaliação']);
    expect(titulos('atividade')).toEqual(['Contextualização', 'Situação de aprendizagem', 'Desafio técnico', 'Requisitos funcionais', 'Restrições', 'Entregáveis']);
    expect(titulos('relatorio')).toEqual(['Introdução', 'Objetivos de aprendizagem', 'Componentes', 'Esquema elétrico', 'Ligações', 'Funcionamento', 'Código-fonte', 'Testes', 'Resultados', 'Conclusão']);
    expect(titulos('roteiro')).toEqual(expect.arrayContaining(['Cuidados de segurança', 'Imagens e diagramas', 'Etapas de montagem', 'Ligações', 'Procedimentos de teste']));
  });
  it('usa o texto reescrito e não inventa resultados nem conclusão', () => {
    const c = { ...irrigacao, documentacao: { textos: { objetivos: 'Um só' }, rubrica: null, testes: { [irrigacao.ideia.requisitos[0]!.id]: { situacao: 'nao' as const, observacao: 'Sensor solto' } } } };
    const r = gerarDocumento('relatorio', c, cat), s = (t: string) => JSON.stringify(r.secoes.find((x) => x.titulo === t)!.blocos);
    expect(s('Objetivos de aprendizagem')).toContain('Um só'); expect(s('Testes')).toMatch(/Não atende.*Sensor solto.*Não testado/); expect(s('Resultados')).toContain('1 foi testado'); expect(s('Conclusão')).toContain('A preencher');
    expect(textosGerados(irrigacao, cat).resultados).toBe(''); expect(Object.keys(textosGerados(irrigacao, cat)).sort()).toEqual(Object.keys(TEXTOS).sort());
  });
});

describe('atividade e avaliação', () => {
  it('calcula a nota pelo peso e só com todos os critérios', () => {
    const r = rubricaPadrao(irrigacao);
    expect(r.reduce((s, c) => s + c.peso, 0)).toBe(100);
    expect(calcularNota(r, Object.fromEntries(r.map((c) => [c.id, 2])))).toBe(7);
    expect(calcularNota(r, { ...Object.fromEntries(r.map((c) => [c.id, 3])), circuito: 0 })).toBe(7.5);
    expect(calcularNota(r, { circuito: 3 })).toBeNull();
  });
  it('entrega ao aluno um projeto sem a solução, ou uma cópia sem a revisão do professor', () => {
    const a = ConteudoAtividade.parse(atividadeDeProjeto(irrigacao, cat)), vazio = projetoInicial(a, 'Ana', '1A');
    expect([vazio.placaId, vazio.itens.length, vazio.ideia.requisitos.length, vazio.autor]).toEqual([null, 0, 3, 'Ana']);
    const copia = projetoInicial({ ...a, inicio: 'referencia' }, 'Ana', '1A');
    expect(copia.itens).toEqual(irrigacao.itens); expect(copia.revisao).toBeNull(); expect(copia.ideia.requisitos.map((r) => r.id)).toEqual(['r1', 'r2', 'r3']);
    expect(ConteudoAtividade.safeParse({ ...a, referencia: null, inicio: 'referencia' }).success).toBe(false);
  });
  it('compara versões e resume os erros', () => {
    const a = montar('arduino-uno', 'l:led | r:resistor', 'placa.GPIO2 l.A | l.K placa.GND1');
    const b = montar('arduino-uno', 'l:led:cor=Azul', 'placa.GPIO3 l.A | l.K placa.GND1');
    expect(compararProjetos(a, a, cat)).toEqual([]);
    const m = compararProjetos(a, b, cat).map((x) => `${x.tipo} ${x.texto}`);
    expect(m.some((x) => /^mudou LED1, cor: .+ agora Azul$/.test(x))).toBe(true); expect(m).toContain('mais Ligação LED1.A com Placa.D3'); expect(m).toContain('menos Ligação LED1.A com Placa.D2'); expect(m.some((x) => x.startsWith('menos Peça R1'))).toBe(true);
    expect(resumirTrabalho(a, cat)).toMatchObject({ situacao: 'com-erros', regras: ['led'] });
  });
  it('exporta CSV sem fórmulas e com vírgula decimal', () => {
    expect(paraCsv(['a'], [['=1+1'], ['x;"y"'], [7.5]])).toBe('\uFEFFa\r\n\'=1+1\r\n"x;""y"""\r\n7,5\r\n');
    const r = rubricaPadrao(irrigacao), notas = Object.fromEntries(r.map((c) => [c.id, 2]));
    expect(resultadosParaCsv(r, [{ aluno: 'Ana', login: 'ana', equipe: '', situacao: 'Avaliado', entregueEm: '01/02/2027', atrasada: false, rubrica: r, notas, comentario: '', resumo: null }])).toContain(';7;');
  });
});
