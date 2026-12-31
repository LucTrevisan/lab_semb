import { KeyRound } from 'lucide-react';
import { useState } from 'react';
import { mensagem } from '../dados/api.ts';
import { useAvisar } from '../dados/contexto.tsx';
import { escola, useCarga, type Credencial } from '../dados/escola.ts';
import { useSessao } from '../dados/sessao.tsx';
import { Estado, Tabela } from '../partes/Basicos.tsx';
import { Erro, FormSenha, useEnvio } from './Entrar.tsx';
import { NaoEncontrada } from './Sobre.tsx';

export function Conta() {
  const { usuario } = useSessao(), avisar = useAvisar();
  if (!usuario) return <NaoEncontrada />;
  return (
    <div className="max-w-4xl">
      <title>Minha conta - lab_IoT</title>
      <h1>{usuario.nome}</h1>
      <p className="mt-1 text-grafite">Usuário {usuario.login}, {usuario.papel === 'aluno' ? 'aluno' : usuario.admin ? 'professor e administrador deste servidor' : 'professor'}.</p>
      <section className="painel mt-6"><h2>Trocar a senha</h2><FormSenha botao="Trocar senha" aoTrocar={() => avisar({ texto: 'Senha trocada. As outras sessões foram encerradas.' })} /></section>
      {usuario.admin && <Professores eu={usuario.id} />}
    </div>
  );
}

function Professores({ eu }: { eu: string }) {
  const { dado, erro, recarregar } = useCarga('professores', escola.professores), avisar = useAvisar();
  const [nome, setNome] = useState(''), [login, setLogin] = useState(''), [cred, setCred] = useState<Credencial | null>(null);
  const envio = useEnvio();
  const fazer = async (f: () => Promise<unknown>) => { try { await f(); } catch (e) { avisar({ texto: mensagem(e), erro: true }); } await recarregar(); };
  return (
    <section className="painel mt-5" aria-label="Professores">
      <h2>Professores</h2>
      {!dado ? <Estado erro={erro} recarregar={() => void recarregar()} /> : (
        <Tabela rotulo="Contas de professor" colunas={['Nome', 'Usuário', 'Situação', '']} largura="min-w-lg">
          {dado.map((p) => <tr key={p.id}><td className="font-medium">{p.nome}</td><td>{p.login}</td><td>{p.ativo ? 'Ativa' : 'Desativada'}</td><td className="text-right whitespace-nowrap">{p.id !== eu && <>
            <button type="button" className="link min-h-10 px-2" onClick={() => void fazer(async () => setCred(await escola.novaSenha(p.id)))}>Nova senha</button>
            <button type="button" className="link min-h-10 px-2" onClick={() => void fazer(() => escola.editarConta(p.id, p.nome, !p.ativo))}>{p.ativo ? 'Desativar' : 'Reativar'}</button></>}</td></tr>)}
        </Tabela>
      )}
      {cred && <p role="status" className="mt-4 aviso"><KeyRound size={18} aria-hidden className="mr-2 inline" />Senha provisória de {cred.nome} (usuário {cred.login}): <strong className="select-all">{cred.senha}</strong>. Anote agora: ela não aparece de novo.</p>}
      <form className="mt-5 flex flex-wrap items-end gap-2" onSubmit={envio.enviar(async () => { const p = await escola.novoProfessor(nome, login); setCred(p); setNome(''); setLogin(''); await recarregar(); })}>
        <label className="min-w-48 flex-1 font-medium">Nome<input className="campo mt-1 font-normal" required maxLength={120} value={nome} onChange={(e) => setNome(e.target.value)} /></label>
        <label className="min-w-40 flex-1 font-medium">Usuário<input className="campo mt-1 font-normal" required maxLength={40} autoCapitalize="none" value={login} onChange={(e) => setLogin(e.target.value)} /></label>
        <button className="botao" disabled={envio.ocupado}>Adicionar professor</button>
      </form>
      <div className="mt-2"><Erro>{envio.erro}</Erro></div>
    </section>
  );
}
