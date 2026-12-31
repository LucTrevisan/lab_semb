import { formatarNota, nomeArquivo, paraCsv } from '@openlab/core';
import { Download, Printer, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api, mensagem } from '../dados/api.ts';
import { baixar } from '../dados/arquivos.ts';
import { useAvisar } from '../dados/contexto.tsx';
import { escola, useCarga, type Aluno, type AtividadeDoAluno, type Credencial, type DetalheTurma } from '../dados/escola.ts';
import { useSessao } from '../dados/sessao.tsx';
import { Confirmar, Estado, Tabela } from '../partes/Basicos.tsx';
import { Erro, PrimeiraConta, useEnvio } from './Entrar.tsx';
import { formatarData } from './Painel.tsx';
import { Voltar } from './Placas.tsx';

export { formatarNota };
export const textoPrazo = (p: string | null) => (p ? `${new Date(p) < new Date() ? 'Prazo encerrado em' : 'Prazo:'} ${formatarData(p)}` : 'Sem prazo');

export function Turmas() {
  const { contas, professor, precisaCodigo } = useSessao();
  return (
    <div className="max-w-6xl">
      <title>Turmas - Lab IoT</title>
      <h1>Turmas</h1>
      {!contas ? (
        <section className="painel mt-6">
          <h2>Crie a conta do professor para começar</h2>
          <p className="mt-2 max-w-prose">Com contas, você cadastra turmas, cria atividades, recebe entregas e avalia. Tudo fica neste servidor.</p>
          <p className="mt-2 max-w-prose"><strong>A partir daí, o Lab IoT pede usuário e senha para todos.</strong> Os projetos que já existem passam para a sua conta.</p>
          <PrimeiraConta precisaCodigo={precisaCodigo} aoCriar={() => window.location.reload()} />
        </section>
      ) : professor ? <DoProfessor /> : <DoAluno />}
    </div>
  );
}

function DoProfessor() {
  const { dado, erro, recarregar } = useCarga('turmas', escola.turmas);
  const [nome, setNome] = useState(''), [periodo, setPeriodo] = useState(''), navegar = useNavigate(), envio = useEnvio();
  const lista = (arquivada: boolean) => dado?.turmas.filter((t) => t.arquivada === arquivada) ?? [];
  const linhas = (arquivada: boolean) => lista(arquivada).map((t) => <tr key={t.id}><td className="font-medium"><Link className="link inline-block py-2" to={`/turmas/${t.id}`}>{t.nome}</Link></td><td>{t.periodo}</td><td className="tabular-nums">{t.alunos}</td><td className="tabular-nums">{t.atividades}</td></tr>);
  const colunas = ['Turma', 'Período', 'Alunos', 'Atividades'];
  return (
    <div className="painel mt-6">
      <form className="flex flex-wrap items-end gap-2" onSubmit={envio.enviar(async () => { navegar(`/turmas/${(await escola.criarTurma(nome, periodo)).id}`); })}>
        <label className="min-w-56 flex-1 font-medium">Nome da turma<input className="campo mt-1 font-normal" required maxLength={120} placeholder="Ex.: Técnico em Eletrônica, módulo 2" value={nome} onChange={(e) => setNome(e.target.value)} /></label>
        <label className="w-36 font-medium">Período<input className="campo mt-1 font-normal" maxLength={60} placeholder="Ex.: 2027/1" value={periodo} onChange={(e) => setPeriodo(e.target.value)} /></label>
        <button className="botao botao-principal" disabled={envio.ocupado}>Criar turma</button>
      </form>
      <Erro>{envio.erro}</Erro>
      <div className="mt-6">{!dado ? <Estado erro={erro} recarregar={() => void recarregar()} /> : lista(false).length ? <Tabela rotulo="Turmas" colunas={colunas} largura="min-w-md">{linhas(false)}</Tabela> : <p className="text-grafite">Nenhuma turma ativa. Crie a primeira acima.</p>}</div>
      {lista(true).length > 0 && <details className="mt-6"><summary className="min-h-10 font-medium">Turmas arquivadas ({lista(true).length})</summary><Tabela rotulo="Turmas arquivadas" colunas={colunas} largura="min-w-md">{linhas(true)}</Tabela></details>}
      <p className="mt-6"><Link className="link" to="/biblioteca">Abrir a biblioteca de atividades</Link></p>
    </div>
  );
}

const situacaoAluno = (a: AtividadeDoAluno) => (a.avaliada ? 'Avaliada' : a.entregas ? 'Entregue' : a.comecou ? 'Em andamento' : 'Não começou');
function DoAluno() {
  const { dado, erro, recarregar } = useCarga('turmas', escola.turmas), comp = useCarga('compartilhados', escola.compartilhados);
  const navegar = useNavigate(), avisar = useAvisar();
  if (!dado) return <div className="painel mt-6"><Estado erro={erro} recarregar={() => void recarregar()} /></div>;
  return <>
    <p className="mt-1 text-grafite">{dado.turmas.length ? dado.turmas.map((t) => `${t.nome}, com ${t.professor}`).join('; ') : 'Você ainda não está em uma turma. Fale com o professor.'}</p>
    <section className="painel mt-6">
      <h2>Atividades</h2>
      {dado.atividades.length ? <Tabela rotulo="Atividades" colunas={['Atividade', 'Turma', 'Prazo', 'Situação']}>
        {dado.atividades.map((a) => <tr key={a.id}><td className="font-medium"><Link className="link inline-block py-2" to={`/atividades/${a.id}`}>{a.titulo}</Link></td><td>{a.turma}</td><td>{textoPrazo(a.prazo)}</td><td>{situacaoAluno(a)}</td></tr>)}
      </Tabela> : <p className="mt-2 text-grafite">Nenhuma atividade publicada.</p>}
    </section>
    {!!comp.dado?.length && <section className="painel mt-5"><h2>Projetos compartilhados pelo professor</h2>
      <ul className="mt-2 divide-y divide-linha">{comp.dado.flatMap((t) => t.projetos.map((p) => <li key={`${t.turma}${p.id}`} className="flex flex-wrap items-center gap-3 py-1"><Link className="link flex-1 py-2" to={`/projetos/${p.id}`}>{p.nome}</Link><span className="text-grafite">{t.turma}</span><button type="button" className="botao" onClick={() => void api.duplicar(p.id).then((n) => navegar(`/projetos/${n.id}`), (e) => avisar({ texto: mensagem(e), erro: true }))}>Fazer uma cópia</button></li>))}</ul>
    </section>}
  </>;
}

/** Uma linha por aluno: "Nome" ou "Nome; usuário". Aceita colar de uma planilha. */
export function lerLista(texto: string): { nome: string; login: string | null }[] {
  return texto.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const [nome = '', login = ''] = l.split(/[;\t]/).map((x) => x.trim()); return { nome, login: login ? login.toLowerCase() : null }; });
}

export function PaginaTurma() {
  const { id = '' } = useParams(), { dado, erro, recarregar } = useCarga(id, () => escola.turma(id));
  const navegar = useNavigate(), avisar = useAvisar();
  const [editando, setEditando] = useState(false), [excluir, setExcluir] = useState(false);
  if (!dado) return <><Voltar para="/turmas">Turmas</Voltar><Estado erro={erro} recarregar={() => void recarregar()} /></>;
  const { turma: t, atividades } = dado;
  const fazer = async (f: () => Promise<unknown>, texto = '') => { try { await f(); if (texto) avisar({ texto }); } catch (e) { avisar({ texto: mensagem(e), erro: true }); } await recarregar(); };
  return (
    <div className="max-w-6xl">
      <title>{`${t.nome} - Lab IoT`}</title>
      <Voltar para="/turmas">Turmas</Voltar>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1>{t.nome}</h1><p className="text-grafite">{[t.periodo, t.arquivada && 'Arquivada: os alunos não veem esta turma'].filter(Boolean).join('. ')}</p></div>
        <button type="button" className="botao" aria-expanded={editando} onClick={() => setEditando(!editando)}>Editar turma</button>
      </div>
      {editando && <FormTurma key={t.nome + t.periodo} t={t} aoSalvar={(d) => fazer(() => escola.editarTurma(t.id, d), 'Turma alterada').then(() => setEditando(false))} aoExcluir={() => setExcluir(true)} />}
      <section className="painel mt-6" aria-label="Atividades">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2>Atividades</h2><span className="flex flex-wrap gap-2"><Link className="botao" to="/biblioteca">Usar da biblioteca</Link><Link className="botao botao-principal" to={`/turmas/${t.id}/nova-atividade`}>Nova atividade</Link></span></div>
        {atividades.length ? <Tabela rotulo="Atividades da turma" colunas={['Atividade', 'Forma', 'Prazo', 'Entregas', 'Avaliadas']}>
          {atividades.map((a) => <tr key={a.id}><td className="font-medium"><Link className="link inline-block py-2" to={`/atividades/${a.id}`}>{a.titulo}</Link>{!a.publicacao.publicada && <span className="ml-2 rounded bg-linha px-2 text-sm font-normal">Rascunho</span>}</td><td>{a.publicacao.modo === 'equipe' ? 'Em equipe' : 'Individual'}</td><td>{textoPrazo(a.publicacao.prazo)}</td><td className="tabular-nums">{a.entregues} de {a.publicacao.modo === 'equipe' ? a.trabalhos : Math.max(t.alunos, a.trabalhos)}</td><td className="tabular-nums">{a.avaliados}</td></tr>)}
        </Tabela> : <p className="mt-2 text-grafite">Nenhuma atividade. Crie uma do zero, de um projeto ou da biblioteca.</p>}
      </section>
      <Alunos dado={dado} recarregar={recarregar} fazer={fazer} />
      <Compartilhados dado={dado} fazer={fazer} />
      <Confirmar aberto={excluir} titulo={`Excluir a turma ${t.nome}?`} texto="As contas dos alunos continuam existindo. Só turmas sem atividades podem ser excluídas." botao="Excluir turma" aoFechar={() => setExcluir(false)}
        aoConfirmar={() => void escola.excluirTurma(t.id).then(() => navegar('/turmas'), (e) => avisar({ texto: mensagem(e), erro: true }))} />
    </div>
  );
}

function FormTurma({ t, aoSalvar, aoExcluir }: { t: DetalheTurma['turma']; aoSalvar: (d: { nome: string; periodo: string; arquivada: boolean }) => Promise<void>; aoExcluir: () => void }) {
  const [d, setD] = useState({ nome: t.nome, periodo: t.periodo, arquivada: t.arquivada });
  return (
    <form className="painel mt-4 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void aoSalvar(d); }}>
      <label className="min-w-56 flex-1 font-medium">Nome da turma<input className="campo mt-1 font-normal" required maxLength={120} value={d.nome} onChange={(e) => setD({ ...d, nome: e.target.value })} /></label>
      <label className="w-36 font-medium">Período<input className="campo mt-1 font-normal" maxLength={60} value={d.periodo} onChange={(e) => setD({ ...d, periodo: e.target.value })} /></label>
      <label className="flex min-h-10 items-center gap-2"><input type="checkbox" className="size-5 accent-mascara" checked={d.arquivada} onChange={(e) => setD({ ...d, arquivada: e.target.checked })} />Arquivada</label>
      <button className="botao botao-principal">Salvar turma</button><button type="button" className="botao" onClick={aoExcluir}><Trash2 size={18} aria-hidden />Excluir</button>
    </form>
  );
}

type Fazer = (f: () => Promise<unknown>, texto?: string) => Promise<void>;
function Alunos({ dado: { turma: t, alunos }, recarregar, fazer }: { dado: DetalheTurma; recarregar: () => Promise<void>; fazer: Fazer }) {
  const [texto, setTexto] = useState(''), [creds, setCreds] = useState<Credencial[]>([]), [excluir, setExcluir] = useState<Aluno | null>(null), envio = useEnvio();
  const senha = (c: Credencial) => c.senha ?? 'Já tinha conta: a senha não mudou';
  return (
    <section className="painel mt-5" aria-label="Alunos">
      <h2>Alunos ({alunos.length})</h2>
      {alunos.length > 0 && <Tabela rotulo="Alunos da turma" colunas={['Nome', 'Usuário', 'Situação', '']} largura="min-w-xl">
        {alunos.map((a) => <tr key={a.id}><td className="font-medium">{a.nome}</td><td>{a.login}</td><td>{!a.ativo ? 'Desativado' : a.entrou ? 'Já entrou' : 'Ainda não entrou'}</td><td className="text-right whitespace-nowrap">
          <button type="button" className="link min-h-10 px-2" aria-label={`Nova senha para ${a.nome}`} onClick={() => void fazer(async () => setCreds([await escola.novaSenha(a.id)]))}>Nova senha</button>
          <button type="button" className="link min-h-10 px-2" aria-label={`Tirar ${a.nome} da turma`} onClick={() => void fazer(() => escola.tirarAluno(t.id, a.id), `${a.nome} saiu da turma. A conta continua existindo.`)}>Tirar da turma</button>
          <button type="button" className="botao-icone align-middle" title="Excluir conta" aria-label={`Excluir a conta de ${a.nome}`} onClick={() => setExcluir(a)}><Trash2 size={18} /></button></td></tr>)}
      </Tabela>}
      {creds.length > 0 && (
        <div role="status" className="painel-impressao mt-4 aviso">
          <h3>Senhas provisórias</h3>
          <p className="mb-2">Entregue a cada aluno a sua linha. Elas não aparecem de novo depois que você sair desta página.</p>
          <Tabela rotulo="Senhas provisórias" colunas={['Nome', 'Usuário', 'Senha']} largura="min-w-sm">{creds.map((c) => <tr key={c.login}><td>{c.nome}</td><td>{c.login}</td><td className="font-semibold">{senha(c)}</td></tr>)}</Tabela>
          <span className="mt-3 flex flex-wrap gap-2 print:hidden"><button type="button" className="botao" onClick={() => window.print()}><Printer size={18} aria-hidden />Imprimir</button><button type="button" className="botao" onClick={() => baixar(`senhas-${nomeArquivo(t.nome)}.csv`, paraCsv(['Nome', 'Usuário', 'Senha'], creds.map((c) => [c.nome, c.login, senha(c)])), 'text/csv')}><Download size={18} aria-hidden />Baixar CSV</button></span>
        </div>
      )}
      <form className="mt-5 max-w-2xl print:hidden" onSubmit={envio.enviar(async () => { const l = lerLista(texto); if (!l.length) throw new Error('Escreva pelo menos um nome.'); setCreds(await escola.incluirAlunos(t.id, l)); setTexto(''); await recarregar(); })}>
        <label className="font-medium">Incluir alunos<textarea className="campo mt-1 min-h-28 py-2 font-normal" placeholder={'Ana Lima\nBeto Sá'} value={texto} onChange={(e) => setTexto(e.target.value)} /></label>
        <p className="mt-1 text-sm text-grafite">Um nome por linha. O usuário e a senha são criados automaticamente. Para matricular quem já tem conta, escreva "Nome; usuário".</p>
        <Erro>{envio.erro}</Erro>
        <button className="botao mt-2" disabled={envio.ocupado || !texto.trim()}>Incluir alunos</button>
      </form>
      <Confirmar aberto={!!excluir} titulo={`Excluir a conta de ${excluir?.nome}?`} texto="Os projetos, as entregas individuais e as notas desse aluno serão apagados e não poderão ser recuperados. Trabalhos em equipe ficam com os colegas." botao="Excluir conta" aoFechar={() => setExcluir(null)} aoConfirmar={() => { const a = excluir!; void fazer(() => escola.excluirConta(a.id), `Conta de ${a.nome} excluída`); }} />
    </section>
  );
}

function Compartilhados({ dado: { turma: t, compartilhados }, fazer }: { dado: DetalheTurma; fazer: Fazer }) {
  const meus = useCarga('meus-projetos', () => api.listar(false)), [id, setId] = useState('');
  const livres = meus.dado?.filter((p) => !compartilhados.some((c) => c.id === p.id)) ?? [];
  return (
    <section className="painel mt-5" aria-label="Projetos compartilhados">
      <h2>Projetos compartilhados</h2>
      <p className="text-grafite">A turma pode abrir e copiar. Só você pode mudar.</p>
      <ul className="mt-2 divide-y divide-linha">{compartilhados.map((p) => <li key={p.id} className="flex items-center gap-3"><Link className="link flex-1 py-2" to={`/projetos/${p.id}`}>{p.nome}</Link><button type="button" className="link min-h-10" aria-label={`Parar de compartilhar ${p.nome}`} onClick={() => void fazer(() => escola.descompartilhar(t.id, p.id), 'O projeto não está mais compartilhado')}>Parar de compartilhar</button></li>)}</ul>
      <form className="mt-3 flex max-w-xl flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void fazer(() => escola.compartilhar(t.id, id), 'Projeto compartilhado').then(() => setId('')); }}>
        <select aria-label="Projeto para compartilhar" className="campo min-w-0 flex-1" value={id} onChange={(e) => setId(e.target.value)}><option value="">Escolha um projeto seu</option>{livres.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select>
        <button className="botao" disabled={!id}>Compartilhar</button>
      </form>
    </section>
  );
}
