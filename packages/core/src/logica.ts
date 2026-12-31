import { z } from 'zod';
import type { Componente } from './catalogo.ts';
import type { ConteudoProjeto } from './projeto.ts';

export const OPERADORES = ['maior', 'menor', 'igual', 'sim', 'nao', 'falha'] as const;
export type Operador = (typeof OPERADORES)[number];

export const Condicao = z.strictObject({
  item: z.string().min(1).max(64), leitura: z.string().max(40), op: z.enum(OPERADORES),
  /** Limite da comparação. Para caracteres, é o código do caractere. */
  valor: z.number().min(-1e9).max(1e9).default(0),
});
export const Acao = z.strictObject({ item: z.string().min(1).max(64), comando: z.string().min(1).max(40), argumento: z.string().max(40).default('') });
export const Regra = z.strictObject({ id: z.string().min(1).max(64), condicoes: z.array(Condicao).min(1).max(4), acao: Acao });
export type Condicao = z.infer<typeof Condicao>;
export type Acao = z.infer<typeof Acao>;
export type Regra = z.infer<typeof Regra>;

/** Funcionamento do dispositivo. Para cada atuador vale a primeira regra atendida; se nenhuma for, ele fica em repouso. */
export const Logica = z.strictObject({
  intervaloMs: z.number().int().min(50).max(3_600_000),
  regras: z.array(Regra).max(100),
  mqtt: z.strictObject({
    servidor: z.string().max(200).regex(/^[A-Za-z0-9.:-]*$/, 'endereço inválido'),
    porta: z.number().int().min(1).max(65535),
    topico: z.string().min(1).max(100).regex(/^[A-Za-z0-9_/-]+$/, 'use letras, números, _, - e /'),
  }).nullable(),
  /** Página de controle que a própria placa serve, em uma rede Wi-Fi criada por ela. */
  pagina: z.strictObject({ rede: z.string().max(32).regex(/^[A-Za-z0-9][A-Za-z0-9 _-]*$/, 'use letras sem acento, números, espaço, _ e -') }).nullable().default(null),
});
export type Logica = z.infer<typeof Logica>;
export const LOGICA_PADRAO: Logica = { intervaloMs: 2000, regras: [], mqtt: null, pagina: null };

export const NOME_OPERADOR: Record<Operador, string> = {
  maior: 'maior que', menor: 'menor que', igual: 'igual a', sim: 'é sim', nao: 'é não', falha: 'falhou',
};

export function operadoresDe(tipo: 'numero' | 'sim-nao' | 'caractere', podeFalhar: boolean): Operador[] {
  const base: Operador[] = tipo === 'numero' ? ['maior', 'menor'] : tipo === 'sim-nao' ? ['sim', 'nao'] : ['igual'];
  return podeFalhar ? [...base, 'falha'] : base;
}

/** Motivo pelo qual a regra não pode ser usada com as peças atuais, ou null. */
export function problemaDaRegra(c: ConteudoProjeto, componentes: Componente[], r: Pick<Regra, 'condicoes' | 'acao'>): string | null {
  const achar = (id: string) => {
    const item = c.itens.find((i) => i.id === id);
    return { ref: item?.ref ?? id, codigo: componentes.find((x) => x.id === item?.componenteId)?.codigo };
  };
  for (const k of r.condicoes) {
    const { ref, codigo } = achar(k.item);
    const leitura = codigo?.leituras.find((l) => l.id === k.leitura);
    if (!leitura) return `${ref} não tem a leitura "${k.leitura}".`;
    if (!operadoresDe(leitura.tipo, !!codigo?.ok).includes(k.op)) return `A comparação "${NOME_OPERADOR[k.op]}" não serve para ${leitura.nome} de ${ref}.`;
  }
  const { ref, codigo } = achar(r.acao.item);
  const comando = codigo?.comandos.find((x) => x.id === r.acao.comando);
  if (!comando) return `${ref} não tem o comando "${r.acao.comando}".`;
  return problemaDoArgumento(comando.argumento, r.acao.argumento, ref);
}

type Argumento = NonNullable<Componente['codigo']>['comandos'][number]['argumento'];
function problemaDoArgumento(a: Argumento, valor: string, ref: string): string | null {
  if (!a) return null;
  if (a.tipo === 'opcao') return valor in a.opcoes ? null : `${ref} não aceita "${valor}". Use ${Object.keys(a.opcoes).join(', ')}.`;
  const n = Number(valor);
  return valor.trim() !== '' && Number.isFinite(n) && n >= a.min && n <= a.max ? null : `Em ${ref}, ${a.nome} deve ficar entre ${a.min} e ${a.max}.`;
}

export function descreverRegra(c: ConteudoProjeto, componentes: Componente[], r: Pick<Regra, 'condicoes' | 'acao'>): string {
  const de = (id: string) => { const i = c.itens.find((x) => x.id === id); return { ref: i?.ref ?? '?', codigo: componentes.find((x) => x.id === i?.componenteId)?.codigo }; };
  const condicoes = r.condicoes.map((k) => {
    const { ref, codigo } = de(k.item);
    const l = codigo?.leituras.find((x) => x.id === k.leitura);
    const valor = k.op === 'maior' || k.op === 'menor' ? ` ${k.valor.toLocaleString('pt-BR')}${l?.unidade ? ` ${l.unidade}` : ''}` : k.op === 'igual' ? ` "${String.fromCharCode(k.valor)}"` : '';
    return k.op === 'falha' ? `a leitura de ${ref} falhou` : `${l?.nome ?? k.leitura} (${ref}) ${NOME_OPERADOR[k.op]}${valor}`;
  });
  const { ref, codigo } = de(r.acao.item);
  const cmd = codigo?.comandos.find((x) => x.id === r.acao.comando);
  return `se ${condicoes.join(' e ')}, ${(cmd?.nome ?? r.acao.comando).toLowerCase()} ${ref}${cmd?.argumento ? ` (${r.acao.argumento}${cmd.argumento.tipo === 'numero' && cmd.argumento.unidade ? ` ${cmd.argumento.unidade}` : ''})` : ''}`;
}
