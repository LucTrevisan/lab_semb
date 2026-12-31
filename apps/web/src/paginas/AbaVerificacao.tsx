import { AVISO_VERIFICACAO, REGRAS, registrarRevisao, verificar, type Achado, type Nivel, type RegraVerificacao, type Verificacao } from '@openlab/core';
import { Check, Info, OctagonAlert, Printer, TriangleAlert } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { mensagem } from '../dados/api.ts';
import { useAvisar, useCatalogo } from '../dados/contexto.tsx';
import type { PropsAba } from '../dados/useProjeto.ts';

const NIVEIS: Record<Nivel, { nome: string; Icone: typeof Info; cor: string; explica: string }> = {
  erro: { nome: 'Erro', Icone: OctagonAlert, cor: 'text-fio-positivo', explica: 'O projeto não pode ser validado.' },
  alerta: { nome: 'Alerta', Icone: TriangleAlert, cor: 'text-[#8a5a00]', explica: 'Precisa ser revisado por uma pessoa.' },
  info: { nome: 'Informação', Icone: Info, cor: 'text-mascara', explica: 'Orientação técnica.' },
};
const SITUACAO: Record<Verificacao['situacao'], { titulo: string; texto: string }> = {
  'sem-circuito': { titulo: 'Ainda não há circuito para verificar', texto: 'Escolha a placa e ligue as peças. A verificação é refeita a cada mudança.' },
  'com-erros': { titulo: 'O circuito tem erros', texto: 'Não energize. Corrija os erros abaixo para poder registrar a revisão.' },
  'aguardando-revisao': { titulo: 'Nenhum erro encontrado. Falta a revisão humana', texto: 'As regras automáticas não apontaram erros. O projeto só é considerado revisado depois que uma pessoa conferir o circuito.' },
  revisado: { titulo: 'Circuito revisado', texto: 'A revisão vale para o circuito atual. Se uma ligação ou peça mudar, ela perde a validade.' },
};
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export function AbaVerificacao({ conteudo: c, alterar }: PropsAba) {
  const catalogo = useCatalogo();
  const v = useMemo(() => verificar(c, catalogo), [c, catalogo]);
  const [filtro, setFiltro] = useState<RegraVerificacao | null>(null);
  const s = SITUACAO[v.situacao];
  const visiveis = v.achados.filter((a) => !filtro || a.regra === filtro);

  return (
    <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_19rem]">
      <div className="min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div role="status" data-situacao={v.situacao} className="max-w-prose">
            <h2 className="text-xl">{s.titulo}</h2>
            <p className="mt-1">{s.texto}</p>
            {v.situacao !== 'sem-circuito' && <p className="mt-1 text-grafite">{plural(v.erros, 'erro', 'erros')}, {plural(v.alertas, 'alerta', 'alertas')}, {plural(v.infos, 'informação', 'informações')}.</p>}
          </div>
          {v.situacao !== 'sem-circuito' && <button type="button" className="botao print:hidden" onClick={() => window.print()}><Printer size={18} aria-hidden />Imprimir relatório</button>}
        </div>
        <p className="mt-4 max-w-prose aviso"><strong className="block">Atenção</strong>{AVISO_VERIFICACAO}</p>
        {v.situacao === 'sem-circuito' && <p className="mt-4"><Link className="link" to="../ligacoes" relative="path">Ir para Ligações</Link></p>}

        {v.naoVerificado.length > 0 && <section className="mt-6" aria-label="Fora da verificação"><h2>Fora da verificação</h2><p>Sem estes dados, o projeto não pode ser validado.</p><ul className="mt-1 list-disc pl-5">{v.naoVerificado.map((t) => <li key={t}>{t}</li>)}</ul></section>}
        {filtro && <p className="mt-5 print:hidden">Mostrando só a regra {REGRAS[filtro]}. <button type="button" className="link min-h-10" onClick={() => setFiltro(null)}>Mostrar todas</button></p>}
        {(['erro', 'alerta', 'info'] as const).map((nivel) => {
          const lista = visiveis.filter((a) => a.nivel === nivel);
          const n = NIVEIS[nivel];
          return lista.length > 0 && (
            <section key={nivel} className="mt-6" aria-label={nivel === 'erro' ? 'Erros' : nivel === 'alerta' ? 'Alertas' : 'Informações'}>
              <h2 className={`flex items-center gap-2 ${n.cor}`}><n.Icone size={20} aria-hidden />{nivel === 'erro' ? 'Erros' : nivel === 'alerta' ? 'Alertas' : 'Informações'} ({lista.length})</h2>
              <p className="text-sm text-grafite">{n.explica}</p>
              <ul className="mt-2 divide-y divide-linha border-y border-linha">{lista.map((a) => <Item key={a.chave} a={a} />)}</ul>
            </section>
          );
        })}
      </div>

      {v.situacao !== 'sem-circuito' && (
        <aside className="space-y-7">
          <section aria-label="Revisão humana">
            <h2>Revisão humana</h2>
            {v.situacao === 'revisado' && c.revisao
              ? <><p className="mt-1">Revisado por {c.revisao.responsavel} em {new Date(c.revisao.data).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}.</p>{c.revisao.observacao && <p className="mt-1 whitespace-pre-wrap">{c.revisao.observacao}</p>}
                <button type="button" className="botao mt-3 print:hidden" onClick={() => alterar((x) => ({ ...x, revisao: null }))}>Anular revisão</button></>
              : <>{c.revisao && <p className="mt-1">A revisão de {c.revisao.responsavel} não vale mais: o circuito mudou depois dela.</p>}
                {v.situacao === 'com-erros' ? <p className="mt-1 text-grafite">Disponível quando não houver erros.</p> : <FormRevisao alertas={v.alertas} aoRegistrar={(quem, obs) => alterar((x) => registrarRevisao(x, catalogo, quem, obs, new Date().toISOString()))} />}</>}
          </section>
          <section aria-label="Regras verificadas">
            <h2>Regras verificadas</h2>
            <ul className="mt-1">
              {(Object.keys(REGRAS) as RegraVerificacao[]).map((r) => {
                const lista = v.achados.filter((a) => a.regra === r && a.nivel !== 'info'), pior = lista.some((a) => a.nivel === 'erro') ? 'erro' : lista.length ? 'alerta' : null;
                const { Icone, cor } = pior ? NIVEIS[pior] : { Icone: Check, cor: 'text-grafite' };
                return (
                  <li key={r} className="flex min-h-9 items-center gap-2">
                    <Icone size={17} aria-hidden className={`shrink-0 ${cor}`} />
                    {lista.length ? <button type="button" className="link text-left" aria-pressed={filtro === r} onClick={() => setFiltro(filtro === r ? null : r)}>{REGRAS[r]} ({lista.length})</button> : <span>{REGRAS[r]}<span className="sr-only">: nada encontrado</span></span>}
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-sm text-grafite">A marca indica que a regra não encontrou problema, e não que o circuito está certo.</p>
          </section>
        </aside>
      )}
    </div>
  );
}

function Item({ a }: { a: Achado }) {
  return (
    <li className="py-4 break-inside-avoid" data-regra={a.regra} data-nivel={a.nivel}>
      <p className="max-w-prose font-semibold">{a.descricao}</p>
      <dl className="mt-1.5 grid max-w-prose gap-x-4 gap-y-1 sm:grid-cols-[9.5rem_1fr]">
        {([['Peças envolvidas', a.componentes.join(', ')], ['O que pode acontecer', a.consequencia], ['Por quê', a.motivo], ['Como corrigir', a.correcao]] as const).map(([t, d]) => <div key={t} className="contents"><dt className="text-grafite">{t}</dt><dd className="mb-1 sm:mb-0">{d}</dd></div>)}
      </dl>
      {a.ligacoes[0] && <Link className="link mt-1 inline-flex min-h-10 items-center print:hidden" to={`../ligacoes?ligacao=${encodeURIComponent(a.ligacoes[0])}`} relative="path">Ver nas ligações</Link>}
    </li>
  );
}

function FormRevisao({ alertas, aoRegistrar }: { alertas: number; aoRegistrar: (quem: string, obs: string) => void }) {
  const avisar = useAvisar();
  const itens = ['Conferi pinos, tensões e correntes nos datasheets', 'Comparei as ligações com o circuito que será energizado', ...(alertas ? [`Li e avaliei ${alertas === 1 ? 'o alerta' : `os ${alertas} alertas`}`] : [])];
  const [feitos, setFeitos] = useState<number[]>([]);
  const [quem, setQuem] = useState('');
  const [obs, setObs] = useState('');
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    try { aoRegistrar(quem, obs); avisar({ texto: 'Revisão registrada' }); } catch (x) { avisar({ texto: mensagem(x), erro: true }); }
  };
  return (
    <form onSubmit={enviar} className="mt-2 space-y-2 print:hidden">
      {itens.map((t, i) => <label key={t} className="flex gap-2 py-1"><input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-mascara" checked={feitos.includes(i)} onChange={(e) => setFeitos(e.target.checked ? [...feitos, i] : feitos.filter((x) => x !== i))} />{t}</label>)}
      <label className="block font-medium">Quem revisou<input className="campo mt-1 font-normal" required maxLength={120} value={quem} onChange={(e) => setQuem(e.target.value)} /></label>
      <label className="block font-medium">Observações<textarea className="campo mt-1 min-h-20 py-2 font-normal" maxLength={2000} value={obs} onChange={(e) => setObs(e.target.value)} /></label>
      <button className="botao botao-principal" disabled={feitos.length < itens.length || !quem.trim()}>Registrar revisão</button>
      <p className="text-sm text-grafite">O nome é informado por quem preenche. O sistema não confirma a identidade.</p>
    </form>
  );
}
