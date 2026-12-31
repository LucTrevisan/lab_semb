import { publico } from '../dados/edicao.ts';
import { useState, type FormEvent, type ReactNode } from 'react';
import { mensagem } from '../dados/api.ts';
import { escola, type Usuario } from '../dados/escola.ts';

export function useEnvio() {
  const [erro, setErro] = useState(''), [ocupado, setOcupado] = useState(false);
  const enviar = (f: () => Promise<void>) => async (e?: FormEvent) => { e?.preventDefault(); setErro(''); setOcupado(true); try { await f(); } catch (x) { setErro(mensagem(x)); } finally { setOcupado(false); } };
  return { erro, setErro, ocupado, enviar };
}
export const Erro = ({ children }: { children: string }) => (children ? <p role="alert" className="whitespace-pre-wrap text-fio-positivo">{children}</p> : null);
function Tela({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-manta p-4">
      <title>{`${titulo} - lab_IoT`}</title>
      <div className="w-full max-w-md rounded-md border border-linha bg-folha p-6"><img src={publico('logo.png')} alt="lab_IoT" width={297} height={93} className="mb-5 h-14 w-auto" /><h1>{titulo}</h1>{children}</div>
    </main>
  );
}

export function Entrar({ aoEntrar, curto = false }: { aoEntrar: (u: Usuario) => void; curto?: boolean }) {
  const [login, setLogin] = useState(''), [senha, setSenha] = useState('');
  const { erro, ocupado, enviar } = useEnvio();
  const form = (
    <form className="mt-4 space-y-4" onSubmit={enviar(async () => aoEntrar(await escola.entrar(login, senha)))}>
      <label className="block font-medium">Usuário<input className="campo mt-1 font-normal" autoComplete="username" autoCapitalize="none" spellCheck={false} required value={login} onChange={(e) => setLogin(e.target.value)} /></label>
      <label className="block font-medium">Senha<input type="password" className="campo mt-1 font-normal" autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} /></label>
      <Erro>{erro}</Erro>
      <button className="botao botao-principal w-full" disabled={ocupado}>Entrar</button>
      <p className="text-sm text-grafite">Esqueceu a senha? Peça uma nova ao professor.</p>
    </form>
  );
  return curto ? <><h2>Entre de novo para continuar</h2><p className="mt-1">A sua sessão terminou. O que está na tela foi mantido.</p>{form}</> : <Tela titulo="Entrar">{form}</Tela>;
}

export function FormSenha({ provisoria, botao, aoTrocar }: { provisoria?: boolean; botao: string; aoTrocar: (u: Usuario) => void }) {
  const [atual, setAtual] = useState(''), [nova, setNova] = useState(''), [repetida, setRepetida] = useState('');
  const { erro, ocupado, enviar } = useEnvio();
  return (
    <form className="mt-4 max-w-md space-y-4" onSubmit={enviar(async () => { if (nova !== repetida) throw new Error('As duas senhas novas são diferentes.'); aoTrocar(await escola.trocarSenha(atual, nova)); setAtual(''); setNova(''); setRepetida(''); })}>
      <label className="block font-medium">{provisoria ? 'Senha que você recebeu' : 'Senha atual'}<input type="password" className="campo mt-1 font-normal" autoComplete="current-password" required value={atual} onChange={(e) => setAtual(e.target.value)} /></label>
      <label className="block font-medium">Nova senha<input type="password" className="campo mt-1 font-normal" autoComplete="new-password" minLength={8} required value={nova} onChange={(e) => setNova(e.target.value)} /></label>
      <p className="-mt-3 text-sm text-grafite">Pelo menos 8 caracteres.</p>
      <label className="block font-medium">Repita a nova senha<input type="password" className="campo mt-1 font-normal" autoComplete="new-password" minLength={8} required value={repetida} onChange={(e) => setRepetida(e.target.value)} /></label>
      <Erro>{erro}</Erro>
      <button className="botao botao-principal" disabled={ocupado}>{botao}</button>
    </form>
  );
}
export function CriarSenha({ aoTrocar }: { aoTrocar: (u: Usuario) => void }) { return <Tela titulo="Crie a sua senha"><p className="mt-2">A senha que você recebeu serve só para a primeira entrada.</p><FormSenha provisoria botao="Criar senha" aoTrocar={aoTrocar} /></Tela>; }

/** Primeira conta do servidor. Aparece na página Turmas. */
export function PrimeiraConta({ precisaCodigo, aoCriar }: { precisaCodigo: boolean; aoCriar: () => void }) {
  const [d, setD] = useState({ nome: '', login: '', senha: '', codigo: '' });
  const { erro, ocupado, enviar } = useEnvio();
  const campo = (k: keyof typeof d, rotulo: string, extra: object = {}) => <label className="block font-medium">{rotulo}<input className="campo mt-1 font-normal" required value={d[k]} onChange={(e) => setD({ ...d, [k]: e.target.value })} {...extra} /></label>;
  return (
    <form className="mt-4 max-w-md space-y-4" onSubmit={enviar(async () => { await escola.primeira(d); aoCriar(); })}>
      {campo('nome', 'Seu nome', { maxLength: 120, autoComplete: 'name' })}
      {campo('login', 'Usuário', { maxLength: 40, autoComplete: 'username', autoCapitalize: 'none', spellCheck: false, placeholder: 'Ex.: maria.souza' })}
      {campo('senha', 'Senha', { type: 'password', minLength: 8, autoComplete: 'new-password' })}
      <p className="-mt-3 text-sm text-grafite">Pelo menos 8 caracteres. Só pode ser recuperada no computador do servidor.</p>
      {precisaCodigo && campo('codigo', 'Código que aparece na janela do servidor', { inputMode: 'numeric' })}
      <Erro>{erro}</Erro>
      <button className="botao botao-principal" disabled={ocupado}>Criar conta de professor</button>
    </form>
  );
}
