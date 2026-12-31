import { descreverRegra, nomePonta, Operacao, type ConteudoProjeto, type Proposta } from '@openlab/core';
import { z } from 'zod';
import type { Catalogo } from './catalogo.ts';

export interface Mensagem { papel: 'system' | 'user' | 'assistant'; texto: string }
/** Para incluir outro provedor, implemente esta interface e registre-o em criarIa. */
export interface AdaptadorIa {
  nome: string;
  modelo: string;
  /** Computador que recebe o texto dos pedidos. */
  destino: string;
  /** false quando o texto sai deste computador. */
  local: boolean;
  conversar(mensagens: Mensagem[], esquema: object | null, sinal: AbortSignal): Promise<string>;
  /** Motivo de não estar disponível, ou null. */
  verificar(sinal: AbortSignal): Promise<string | null>;
}
export class ErroIa extends Error {}

export interface ConfigIa { adaptador?: string; url?: string; modelo?: string; chave?: string }
export const configDoAmbiente = (env: NodeJS.ProcessEnv): ConfigIa => ({ adaptador: env.OPENLAB_IA, url: env.OPENLAB_IA_URL, modelo: env.OPENLAB_IA_MODELO, chave: env.OPENLAB_IA_CHAVE });

async function pedir(url: string, corpo: object | null, chave: string | undefined, sinal: AbortSignal): Promise<unknown> {
  let r: Response;
  try {
    r = await fetch(url, {
      method: corpo ? 'POST' : 'GET', signal: sinal, redirect: 'error',
      headers: { ...(corpo ? { 'content-type': 'application/json' } : {}), ...(chave ? { authorization: `Bearer ${chave}` } : {}) },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    });
    if (r.ok) return await r.json();
  } catch (e) {
    if (sinal.aborted) throw new ErroIa('O modelo demorou demais para responder.');
    throw new ErroIa(e instanceof SyntaxError ? 'O serviço de IA respondeu em um formato inesperado.' : 'O serviço de IA não respondeu. Verifique se ele está em execução.');
  }
  await r.body?.cancel();
  // O corpo do erro não é repassado: pode conter dados da conta.
  throw new ErroIa(r.status === 401 || r.status === 403 ? 'O serviço de IA recusou a chave.' : r.status === 404 ? 'O serviço de IA não encontrou o modelo ou o endereço.'
    : r.status === 429 ? 'O serviço de IA atingiu o limite de uso. Tente mais tarde.' : `O serviço de IA respondeu com o erro ${r.status}.`);
}

/** null: IA desligada. */
export function criarIa({ adaptador, url, modelo, chave }: ConfigIa): AdaptadorIa | null {
  if (!adaptador) return null;
  if (adaptador !== 'ollama' && adaptador !== 'openai') throw new Error(`OPENLAB_IA deve ser "ollama" ou "openai", e não "${adaptador}".`);
  if (!modelo) throw new Error('Defina OPENLAB_IA_MODELO com o nome do modelo.');
  if (!url && adaptador === 'openai') throw new Error('Defina OPENLAB_IA_URL com o endereço da API.');
  const base = (url || 'http://127.0.0.1:11434').replace(/\/+$/, '');
  if (!/^https?:$/.test(URL.canParse(base) ? new URL(base).protocol : '')) throw new Error('OPENLAB_IA_URL deve começar com http:// ou https://.');
  const { hostname, host } = new URL(base);
  const comum = { modelo, destino: host, local: ['localhost', '127.0.0.1', '[::1]'].includes(hostname) };
  const conteudo = <T>(esquema: z.ZodType<T>, valor: unknown): T => {
    const r = esquema.safeParse(valor);
    if (!r.success) throw new ErroIa('O serviço de IA respondeu em um formato inesperado.');
    return r.data;
  };

  if (adaptador === 'ollama') return {
    ...comum, nome: 'Ollama',
    async conversar(mensagens, esquema, sinal) {
      const r = await pedir(`${base}/api/chat`, {
        model: modelo, stream: false, messages: mensagens.map((m) => ({ role: m.papel, content: m.texto })),
        options: { temperature: 0, num_ctx: 16384 }, ...(esquema ? { format: esquema } : {}),
      }, chave, sinal);
      return conteudo(z.object({ message: z.object({ content: z.string() }) }), r).message.content;
    },
    async verificar(sinal) {
      const { models } = conteudo(z.object({ models: z.array(z.object({ name: z.string() })) }), await pedir(`${base}/api/tags`, null, chave, sinal));
      return models.some((m) => m.name === modelo || m.name === `${modelo}:latest`) ? null : `O modelo "${modelo}" não está instalado no Ollama. Execute: ollama pull ${modelo}`;
    },
  };
  return {
    ...comum, nome: 'API externa',
    // Só os campos comuns a todas as APIs compatíveis. O formato é pedido no texto e conferido na volta.
    async conversar(mensagens, _esquema, sinal) {
      const r = await pedir(`${base}/chat/completions`, { model: modelo, messages: mensagens.map((m) => ({ role: m.papel, content: m.texto })) }, chave, sinal);
      return conteudo(z.object({ choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1) }), r).choices[0]!.message.content;
    },
    async verificar() { return null; },
  };
}

const Resposta = z.object({ explicacao: z.string(), limitacoes: z.array(z.string()), operacoes: z.array(Operacao) });
const RespostaBruta = z.object({ explicacao: z.string().catch(''), limitacoes: z.array(z.string()).catch([]), operacoes: z.array(z.unknown()) });
const ESQUEMA = z.toJSONSchema(Resposta, { io: 'input' });

function descreverCatalogo({ placas, componentes }: Catalogo): string {
  const lista = (x: string[]) => (x.length ? x.join('; ') : '-');
  return [
    'PLACAS (placaId | nome | sem fio | lógica)',
    ...placas.map((p) => `${p.id} | ${p.nome} | ${p.semFio.join(', ') || 'não'} | ${p.tensaoLogica} V`),
    '', 'COMPONENTES (componenteId | nome | pinos | parâmetros | leituras | comandos)',
    ...componentes.map((c) => [
      c.id, c.nome, c.pinos.map((p) => p.id).join(' '),
      lista(c.parametros.map((p) => `${p.id}: ${p.opcoes.join(' / ')}`)),
      lista((c.codigo?.leituras ?? []).map((l) => `${l.id} (${l.tipo}${l.unidade ? `, ${l.unidade}` : ''}${c.codigo?.ok ? ', pode falhar' : ''})`)),
      lista((c.codigo?.comandos ?? []).map((k) => `${k.id}${k.argumento ? ` [${k.argumento.tipo === 'opcao' ? Object.keys(k.argumento.opcoes).join(' / ') : `${k.argumento.min} a ${k.argumento.max}`}]` : ''}`)),
    ].join(' | ')),
  ].join('\n');
}

/** Dados técnicos do projeto. Autor e turma ficam de fora. */
function descreverProjeto(c: ConteudoProjeto, cat: Catalogo): string {
  return [
    `Nome: ${c.nome}`, `Descrição: ${c.ideia.descricao || '-'}`, `Requisitos: ${c.ideia.requisitos.map((r) => r.texto).join('; ') || '-'}`,
    `Placa: ${c.placaId ?? 'nenhuma'}`, `Peças: ${c.itens.map((i) => `${i.ref}=${i.componenteId}`).join(', ') || 'nenhuma'}`,
    `Ligações: ${c.ligacoes.map((l) => `${nomePonta(c, cat, l.de)} - ${nomePonta(c, cat, l.para)}`).join(', ') || 'nenhuma'}`,
    `Regras: ${c.logica.regras.map((r) => descreverRegra(c, cat.componentes, r)).join('; ') || 'nenhuma'}`,
  ].join('\n');
}

const instrucoes = (cat: Catalogo) => `Você projeta dispositivos eletrônicos didáticos em português do Brasil. Responda somente com um objeto JSON:
{"explicacao": "o que será feito e por quê", "limitacoes": ["o que o projeto não faz ou precisa ser conferido"], "operacoes": [...]}

Operações aceitas. "motivo" justifica a escolha em uma frase.
{"tipo":"nome","nome":"..."}
{"tipo":"requisito","texto":"função que pode ser testada"}
{"tipo":"placa","placaId":"...","motivo":"..."}
{"tipo":"adicionar","ref":"U1","componenteId":"...","parametros":{},"motivo":"..."}
{"tipo":"remover","ref":"U1","motivo":"..."}
{"tipo":"parametro","ref":"LED1","parametro":"cor","valor":"Verde","motivo":"..."}
{"tipo":"ligar","de":"Placa.GPIO4","para":"U1.DATA","motivo":"..."}
{"tipo":"desligar","de":"Placa.GPIO4","para":"U1.DATA","motivo":"..."}
{"tipo":"regra","condicoes":[{"ref":"U1","leitura":"umidade","op":"menor","valor":35}],"acao":{"ref":"K1","comando":"ligar","argumento":""},"motivo":"..."}
{"tipo":"limparRegras","ref":"K1","motivo":"..."}

Regras:
- Use somente placas, componentes, leituras, comandos e opções da lista. Se algo pedido não existir, diga em "limitacoes" e não invente.
- NÃO use "ligar" para peças novas: o sistema escolhe os pinos e inclui resistores, transistores e alimentação. Também não adicione resistores, transistores ou protoboard.
- Dê uma "ref" única a cada peça nova e use a mesma nas regras.
- "op": maior ou menor (número), sim ou nao (sim-nao), igual (caractere, com "valor" igual ao código ASCII), falha (leituras que podem falhar).
- Para cada atuador vale a primeira regra atendida. Sem nenhuma, ele desliga: não crie regra para desligar.
- Motores e bombas precisam de l298n ou rele-5v-1ch. A regra aciona o relé ou a ponte H. Inclua fonte-5v ou bateria-18650 para a carga.
- Mantenha a placa e as peças atuais, salvo se o pedido exigir a troca. Para mudar o comportamento de um atuador, use limparRegras e crie as novas.

${descreverCatalogo(cat)}`;

function lerResposta(texto: string): Omit<Proposta, 'origem'> | null {
  let bruto: unknown;
  try { bruto = JSON.parse(texto.slice(texto.indexOf('{'), texto.lastIndexOf('}') + 1)); } catch { return null; }
  const r = RespostaBruta.safeParse(bruto);
  if (!r.success) return null;
  const operacoes: Operacao[] = [], descartadas: string[] = [];
  for (const o of r.data.operacoes.slice(0, 200)) {
    // Modelos costumam escrever o caractere em vez do código dele.
    for (const k of (o as { condicoes?: { op?: string; valor?: unknown }[] } | null)?.condicoes ?? [])
      if (k?.op === 'igual' && typeof k.valor === 'string' && k.valor.length === 1) k.valor = k.valor.charCodeAt(0);
    const v = Operacao.safeParse(o);
    if (v.success) operacoes.push(v.data); else descartadas.push(JSON.stringify(o).slice(0, 200));
  }
  return { explicacao: r.data.explicacao.slice(0, 4000), limitacoes: r.data.limitacoes.slice(0, 20).map((x) => x.slice(0, 500)), operacoes, descartadas };
}

export async function proporComIa(ia: AdaptadorIa, pedido: string, c: ConteudoProjeto, cat: Catalogo, sinal: AbortSignal): Promise<Proposta> {
  const mensagens: Mensagem[] = [
    { papel: 'system', texto: instrucoes(cat) },
    { papel: 'user', texto: `PROJETO ATUAL\n${descreverProjeto(c, cat)}\n\nPEDIDO\n${pedido}` },
  ];
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    const texto = await ia.conversar(mensagens, ESQUEMA, sinal);
    const lida = lerResposta(texto);
    if (lida) return { origem: 'ia', ...lida };
    mensagens.push({ papel: 'assistant', texto: texto.slice(0, 4000) }, { papel: 'user', texto: 'A resposta não é um JSON válido no formato pedido. Responda de novo, somente com o objeto JSON.' });
  }
  throw new ErroIa('O modelo não respondeu no formato esperado. Tente reformular o pedido ou use um modelo maior.');
}

export async function explicarComIa(ia: AdaptadorIa, trecho: string, codigo: string, sinal: AbortSignal): Promise<string> {
  const texto = await ia.conversar([
    { papel: 'system', texto: 'Você explica código Arduino para alunos de curso técnico, em português do Brasil. Explique somente o trecho pedido, em até 120 palavras, em texto simples, sem Markdown. Se houver erro no trecho, aponte-o.' },
    { papel: 'user', texto: `PROGRAMA\n${codigo}\n\nTRECHO\n${trecho}` },
  ], null, sinal);
  return texto.trim().slice(0, 4000);
}
