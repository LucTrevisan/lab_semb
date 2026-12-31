import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CriarSenha, Entrar } from '../paginas/Entrar.tsx';
import { AO_PERDER_SESSAO, mensagem } from './api.ts';
import { escola, type EstadoSessao, type Usuario } from './escola.ts';

interface Sessao extends EstadoSessao { professor: boolean; atualizar: () => Promise<void>; sair: () => Promise<void> }
const Ctx = createContext<Sessao | null>(null);
export function useSessao(): Sessao { const s = use(Ctx); if (!s) throw new Error('useSessao fora do provedor'); return s; }

/** Sem contas no servidor, tudo abre direto. Com contas, pede para entrar. */
export function ProvedorSessao({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<EstadoSessao | null>(null);
  const [erro, setErro] = useState('');
  const [perdida, setPerdida] = useState(false);
  const dialogo = useRef<HTMLDialogElement>(null);
  const atualizar = useCallback(async () => { try { setEstado(await escola.sessao()); setErro(''); } catch (e) { setErro(mensagem(e)); } }, []);
  useEffect(() => { void atualizar(); }, [atualizar]);
  useEffect(() => { const f = () => setPerdida(true); window.addEventListener(AO_PERDER_SESSAO, f); return () => window.removeEventListener(AO_PERDER_SESSAO, f); }, []);
  const temUsuario = !!estado?.usuario;
  useEffect(() => { if (perdida && temUsuario) dialogo.current?.showModal(); }, [perdida, temUsuario]);
  const valor = useMemo<Sessao | null>(() => estado && { ...estado, professor: estado.usuario?.papel === 'professor', atualizar, sair: async () => { await escola.sair(); window.location.assign(import.meta.env.BASE_URL); } }, [estado, atualizar]);

  if (erro) return <main className="mx-auto mt-24 max-w-md p-6"><h1>O lab_IoT não carregou</h1><p className="my-4">{erro}</p><button type="button" className="botao botao-principal" onClick={() => void atualizar()}>Tentar de novo</button></main>;
  if (!valor || !estado) return <p className="p-8">Carregando…</p>;
  // Alguém criou a primeira conta enquanto esta página estava aberta.
  if ((estado.contas || perdida) && !estado.usuario) return <Entrar aoEntrar={(u) => { setPerdida(false); setEstado({ contas: true, usuario: u, precisaCodigo: false }); }} />;
  if (estado.usuario?.trocarSenha) return <CriarSenha aoTrocar={(u) => setEstado({ ...estado, usuario: u })} />;
  return (
    <Ctx value={valor}>
      {children}
      {/* A página continua aberta por baixo, para não perder o que ainda não foi salvo. */}
      <dialog ref={dialogo} aria-label="Entrar de novo" onCancel={(e) => e.preventDefault()} className="m-auto w-full max-w-md rounded-md bg-folha p-6 text-tinta backdrop:bg-tinta/60">
        {perdida && <Entrar curto aoEntrar={(u: Usuario) => { if (u.id !== estado.usuario?.id) { window.location.assign(import.meta.env.BASE_URL); return; } setPerdida(false); dialogo.current?.close(); }} />}
      </dialog>
    </Ctx>
  );
}
