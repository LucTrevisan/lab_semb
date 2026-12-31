import { z } from 'zod';
import { ligarAutomaticamente } from './autoligar.ts';
import type { Componente } from './catalogo.ts';
import { conectar, impedimento, mesmaPonta, PLACA, removerLigacao, trocarPlaca, type BaseCatalogo, type Ponta } from './ligacoes.ts';
import { descreverRegra, OPERADORES, problemaDaRegra } from './logica.ts';
import { adicionarItem, alterarParametro, ConteudoProjeto, removerItem } from './projeto.ts';

const motivo = z.string().max(500).default('');
const ref = z.string().max(20);

/** Alteração pedida em texto. As peças são citadas pelo designador (U1) e os pinos como "U1.DATA" ou "Placa.GPIO4". */
export const Operacao = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('nome'), nome: z.string().min(1).max(120) }),
  z.object({ tipo: z.literal('requisito'), texto: z.string().min(1).max(500) }),
  z.object({ tipo: z.literal('placa'), placaId: z.string(), motivo }),
  z.object({ tipo: z.literal('adicionar'), ref, componenteId: z.string(), parametros: z.record(z.string(), z.string()).default({}), motivo }),
  z.object({ tipo: z.literal('remover'), ref, motivo }),
  z.object({ tipo: z.literal('parametro'), ref, parametro: z.string(), valor: z.string(), motivo }),
  z.object({ tipo: z.literal('ligar'), de: z.string(), para: z.string(), motivo }),
  z.object({ tipo: z.literal('desligar'), de: z.string(), para: z.string(), motivo }),
  z.object({
    tipo: z.literal('regra'),
    condicoes: z.array(z.object({ ref, leitura: z.string(), op: z.enum(OPERADORES), valor: z.number().default(0) })).min(1).max(4),
    acao: z.object({ ref, comando: z.string(), argumento: z.string().default('') }), motivo,
  }),
  z.object({ tipo: z.literal('limparRegras'), ref, motivo }),
]);
export type Operacao = z.infer<typeof Operacao>;

export interface Proposta {
  origem: 'texto' | 'ia';
  explicacao: string;
  limitacoes: string[];
  operacoes: Operacao[];
  /** Itens que não seguem o formato e foram descartados. */
  descartadas: string[];
}
export interface PropostaAplicada {
  conteudo: ConteudoProjeto;
  aceitas: { texto: string; motivo: string }[];
  recusadas: { texto: string; motivo: string }[];
  avisos: string[];
}

/** Aplica as operações sobre uma cópia. O que não existe no catálogo ou fere uma regra é recusado com o motivo. */
export function aplicarProposta(inicial: ConteudoProjeto, operacoes: Operacao[], cat: BaseCatalogo, novoId: () => string): PropostaAplicada {
  let c = inicial;
  const aceitas: PropostaAplicada['aceitas'] = [], recusadas: PropostaAplicada['recusadas'] = [], avisos: string[] = [];
  /** Designador citado na proposta para o id real, pois o número pode mudar. */
  const apelidos = new Map(c.itens.map((i) => [i.ref.toUpperCase(), i.id]));
  const item = (r: string) => c.itens.find((i) => i.id === apelidos.get(r.toUpperCase()));
  const comp = (id?: string) => cat.componentes.find((x) => x.id === id);
  const ponta = (t: string): Ponta | null => {
    const i = t.indexOf('.');
    if (i < 0) return null;
    const [dono, pino] = [t.slice(0, i).trim(), t.slice(i + 1).trim()];
    if (dono.toLowerCase() === 'placa') {
      const p = cat.placas.find((x) => x.id === c.placaId)?.pinos.find((x) => x.id === pino || x.rotulo === pino || `${cat.placas.find((k) => k.id === c.placaId)!.prefixoGpio}${x.gpio}` === pino);
      return p ? { item: PLACA, pino: p.id } : null;
    }
    const it = item(dono);
    const p = comp(it?.componenteId)?.pinos.find((x) => x.id.toUpperCase() === pino.toUpperCase());
    return it && p ? { item: it.id, pino: p.id } : null;
  };

  // A ordem natural evita que uma ligação ou regra cite uma peça que ainda não entrou.
  const ordem = ['nome', 'requisito', 'placa', 'remover', 'adicionar', 'parametro', 'desligar', 'ligar', 'limparRegras', 'regra'];
  for (const op of [...operacoes].sort((a, b) => ordem.indexOf(a.tipo) - ordem.indexOf(b.tipo))) {
    const porque = 'motivo' in op ? op.motivo : '';
    const aceitar = (texto: string) => { aceitas.push({ texto, motivo: porque }); };
    const recusar = (texto: string, m: string) => { recusadas.push({ texto, motivo: m }); };
    switch (op.tipo) {
      case 'nome': c = { ...c, nome: op.nome.trim() || c.nome }; aceitar(`Nome: ${c.nome}`); break;
      case 'requisito':
        if (c.ideia.requisitos.length >= 200 || c.ideia.requisitos.some((r) => r.texto === op.texto)) break;
        c = { ...c, ideia: { ...c.ideia, requisitos: [...c.ideia.requisitos, { id: novoId(), texto: op.texto }] } };
        aceitar(`Requisito: ${op.texto}`); break;
      case 'placa': {
        const placa = cat.placas.find((p) => p.id === op.placaId);
        if (!placa) { recusar(`Usar a placa ${op.placaId}`, 'Essa placa não existe no catálogo.'); break; }
        if (placa.id === c.placaId) break;
        const tinha = c.ligacoes.some((l) => l.de.item === PLACA || l.para.item === PLACA);
        c = trocarPlaca(c, placa.id);
        if (tinha) {
          // Os pinos mudam: refaz todas as ligações e os componentes de apoio que faziam parte delas.
          const apoio = inicial.itens.filter((i) => ['resistor', 'transistor-2n2222', 'mosfet-irlz44n', 'diodo-1n4007'].includes(i.componenteId) && inicial.ligacoes.some((l) => l.de.item === i.id || l.para.item === i.id));
          for (const i of apoio) c = removerItem(c, i.id);
          c = { ...c, ligacoes: [], posicoes: {} };
          avisos.push('A troca de placa refaz todas as ligações e os resistores de apoio.');
        }
        aceitar(`Placa: ${placa.nome}`); break;
      }
      case 'remover': {
        const i = item(op.ref);
        if (!i) { recusar(`Remover ${op.ref}`, 'Essa peça não está no projeto.'); break; }
        c = removerItem(c, i.id); aceitar(`Remover ${i.ref} (${comp(i.componenteId)?.nome ?? i.componenteId})`); break;
      }
      case 'adicionar': {
        const k = comp(op.componenteId);
        if (!k) { recusar(`Adicionar ${op.componenteId}`, 'Esse componente não existe no catálogo.'); break; }
        if (c.itens.length >= 450) { recusar(`Adicionar ${k.nome}`, 'O projeto atingiu o limite de peças.'); break; }
        const id = novoId();
        c = adicionarItem(c, k, id);
        if (op.ref && !item(op.ref)) apelidos.set(op.ref.toUpperCase(), id);
        const novo = c.itens.find((i) => i.id === id)!;
        if (!apelidos.has(novo.ref)) apelidos.set(novo.ref, id);
        for (const [parametro, valor] of Object.entries(op.parametros)) {
          if (k.parametros.find((p) => p.id === parametro)?.opcoes.includes(valor)) c = alterarParametro(c, id, parametro, valor);
          else recusar(`${novo.ref}: ${parametro} = ${valor}`, 'Opção inexistente. Foi mantido o valor padrão.');
        }
        aceitar(`Adicionar ${novo.ref} (${k.nome})`); break;
      }
      case 'parametro': {
        const i = item(op.ref), p = comp(i?.componenteId)?.parametros.find((x) => x.id === op.parametro);
        if (!i || !p?.opcoes.includes(op.valor)) { recusar(`${op.ref}: ${op.parametro} = ${op.valor}`, p ? `Opções aceitas: ${p.opcoes.join(', ')}.` : 'Peça ou parâmetro inexistente.'); break; }
        c = alterarParametro(c, i.id, p.id, op.valor); aceitar(`${i.ref}: ${p.nome} = ${op.valor}`); break;
      }
      case 'ligar': case 'desligar': {
        const a = ponta(op.de), b = ponta(op.para), texto = `${op.tipo === 'ligar' ? 'Ligar' : 'Desligar'} ${op.de} e ${op.para}`;
        if (!a || !b) { recusar(texto, 'Pino inexistente.'); break; }
        if (op.tipo === 'ligar') {
          const m = impedimento(c, cat, a, b);
          if (m) recusar(texto, m); else { c = conectar(c, novoId(), a, b); aceitar(texto); }
        } else {
          const l = c.ligacoes.find((x) => (mesmaPonta(x.de, a) && mesmaPonta(x.para, b)) || (mesmaPonta(x.de, b) && mesmaPonta(x.para, a)));
          if (!l) recusar(texto, 'Essa ligação não existe.'); else { c = removerLigacao(c, l.id); aceitar(texto); }
        }
        break;
      }
      case 'limparRegras': {
        const i = item(op.ref);
        if (!i) { recusar(`Apagar regras de ${op.ref}`, 'Essa peça não está no projeto.'); break; }
        c = { ...c, logica: { ...c.logica, regras: c.logica.regras.filter((r) => r.acao.item !== i.id) } };
        aceitar(`Apagar as regras de ${i.ref}`); break;
      }
      case 'regra': {
        const faltou = [...op.condicoes.map((k) => k.ref), op.acao.ref].find((r) => !item(r));
        if (faltou) { recusar(`Regra para ${op.acao.ref}`, `${faltou} não está no projeto.`); break; }
        const regra = {
          id: novoId(), condicoes: op.condicoes.map(({ ref: r, ...k }) => ({ ...k, item: item(r)!.id })),
          acao: { item: item(op.acao.ref)!.id, comando: op.acao.comando, argumento: op.acao.argumento },
        };
        const texto = descreverRegra(c, cat.componentes, regra), m = problemaDaRegra(c, cat.componentes, regra);
        if (m) { recusar(`Regra: ${texto}`, m); break; }
        c = { ...c, logica: { ...c.logica, regras: [...c.logica.regras, regra] } };
        aceitar(`Regra: ${texto}`); break;
      }
    }
  }
  if (c.placaId && operacoes.some((o) => ['placa', 'adicionar', 'desligar', 'remover'].includes(o.tipo))) {
    const antes = c.itens.length, r = ligarAutomaticamente(c, cat, novoId);
    c = r.conteudo;
    avisos.push(...r.avisos);
    if (r.ligadas.length) aceitas.push({ texto: `Ligar ${r.ligadas.join(', ')} à placa`, motivo: c.itens.length > antes ? `Inclui ${c.itens.length - antes} componentes de apoio, como resistores.` : '' });
  }
  const valido = ConteudoProjeto.safeParse(c);
  if (!valido.success) return { conteudo: inicial, aceitas: [], recusadas: [{ texto: 'Proposta inteira', motivo: z.prettifyError(valido.error) }], avisos: [] };
  return { conteudo: valido.data, aceitas, recusadas, avisos };
}

const normalizar = (s: string) => ` ${s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
const NUMEROS: Record<string, number> = { dois: 2, duas: 2, tres: 3, quatro: 4, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6 };

/** Reconhece placa e peças citadas no texto, sem IA. Não interpreta o funcionamento desejado. */
export function interpretarTexto(textoLivre: string, c: ConteudoProjeto, cat: BaseCatalogo): Proposta {
  const texto = normalizar(textoLivre);
  const operacoes: Operacao[] = [], limitacoes: string[] = [];
  let resto = texto;
  /** Procura do termo mais longo para o mais curto e consome o trecho, para "ESP32-C3" não contar como "ESP32". */
  const procurar = <T>(alvos: { alvo: T; termos: string[] }[]) => {
    const achados: { alvo: T; termo: string; quantidade: number }[] = [];
    const lista = alvos.flatMap(({ alvo, termos }) => termos.map((t) => ({ alvo, termo: normalizar(t) }))).sort((a, b) => b.termo.length - a.termo.length);
    for (const { alvo, termo } of lista) {
      // Aceita o plural simples da última palavra.
      const re = new RegExp(`(?: (\\w+))?${termo.trimEnd()}(?:s|es)? `, 'g');
      let m: RegExpExecArray | null;
      let quantidade = 0;
      while ((m = re.exec(resto))) { quantidade = Math.max(quantidade, NUMEROS[m[1] ?? ''] ?? 1); re.lastIndex--; }
      if (!quantidade) continue;
      resto = resto.replaceAll(re, (t, n?: string) => ` ${n ?? ''} ${'#'.repeat(Math.max(1, t.length - 4))} `);
      const existente = achados.find((a) => a.alvo === alvo);
      if (existente) existente.quantidade = Math.max(existente.quantidade, quantidade); else achados.push({ alvo, termo: termo.trim(), quantidade });
    }
    return achados;
  };

  const placas = procurar(cat.placas.map((p) => ({ alvo: p, termos: [p.nome, ...p.termos] })));
  const especificos = procurar(cat.componentes.map((x) => ({ alvo: x, termos: [x.nome, ...x.termos] })));
  const cobre = (k: Componente, termo: string) => especificos.some(({ alvo }) => (alvo.categoria === k.categoria && ['display', 'alimentacao'].includes(k.categoria)) || alvo.codigo?.leituras.some((l) => termo.includes(normalizar(l.nome).trim())));
  const genericos = procurar(cat.componentes.map((x) => ({ alvo: x, termos: x.termosGenericos }))).filter((a) => !cobre(a.alvo, a.termo) && !especificos.some((e) => e.alvo === a.alvo));

  if (placas[0] && placas[0].alvo.id !== c.placaId) operacoes.push({ tipo: 'placa', placaId: placas[0].alvo.id, motivo: 'Citada no texto.' });
  else if (!placas[0] && !c.placaId && especificos.length + genericos.length) {
    const wifi = /( wi fi | wifi | iot | internet | mqtt | nuvem | celular | bluetooth )/.test(texto);
    operacoes.push({ tipo: 'placa', placaId: wifi ? 'esp32-devkit' : 'arduino-uno', motivo: wifi ? 'O texto pede comunicação sem fio e não cita a placa.' : 'O texto não cita a placa. Esta é a mais simples para começar.' });
  }
  for (const { alvo, quantidade, termo } of [...especificos, ...genericos]) {
    const jaTem = c.itens.filter((i) => i.componenteId === alvo.id).length;
    const generico = genericos.some((g) => g.alvo === alvo);
    for (let n = jaTem; n < quantidade; n++) operacoes.push({ tipo: 'adicionar', ref: '', componenteId: alvo.id, parametros: {}, motivo: generico ? `O texto fala em "${termo}". Troque se usar outro modelo.` : 'Citado no texto.' });
  }
  if (operacoes.length) limitacoes.push('A leitura sem IA reconhece só peças do catálogo. Defina o que o dispositivo faz na etapa Código, em Funcionamento.');
  return {
    origem: 'texto', operacoes, limitacoes, descartadas: [],
    explicacao: operacoes.length ? 'Peças reconhecidas no texto, com ligações calculadas pela pinagem da placa.' : 'Nenhuma peça nova do catálogo foi reconhecida no texto. Cite os componentes pelo nome, como "DHT22", "relé" ou "display OLED".',
  };
}
