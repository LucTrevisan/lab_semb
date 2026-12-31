import { CircuitBoard, CircleHelp, Cpu, FolderOpen, Info, LayoutDashboard, LogOut, Moon, Sun, UserRound, Users } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { DEMO } from '../dados/edicao.ts';
import { useSessao } from '../dados/sessao.tsx';
import { mudarTema, useTema } from '../dados/tema.ts';
import { Ajuda } from './Ajuda.tsx';
import { Logo } from './Logo.tsx';

const MENU = [
  { para: '/', rotulo: 'Painel', Icone: LayoutDashboard },
  { para: '/projetos', rotulo: 'Projetos', Icone: FolderOpen },
  { para: '/turmas', rotulo: 'Turmas', Icone: Users },
  { para: '/placas', rotulo: 'Placas', Icone: CircuitBoard },
  { para: '/componentes', rotulo: 'Componentes', Icone: Cpu },
  { para: '/sobre', rotulo: 'Sobre', Icone: Info },
];
/** Telas que pertencem a um item do menu, mesmo com outro endereço. */
const DE_TURMAS = /^\/(atividades|trabalhos|entregas|biblioteca)\//;
const ITEM = 'flex min-h-11 shrink-0 items-center gap-2.5 rounded px-3 font-medium text-grafite transition-colors hover:bg-manta hover:text-mascara aria-[current=page]:bg-realce aria-[current=page]:text-mascara md:w-full md:flex-col md:gap-1 md:px-1 md:py-2 md:text-[13px] xl:flex-row xl:gap-3 xl:px-3 xl:text-[0.9375rem]';

export function Moldura() {
  const { usuario, sair } = useSessao(), { pathname } = useLocation(), ajuda = useRef<HTMLDialogElement>(null), escuro = useTema() === 'escuro';
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === '?' && !e.ctrlKey && !e.metaKey && !(e.target as Element).closest('input, textarea, select, dialog, [contenteditable]')) { e.preventDefault(); ajuda.current?.showModal(); } };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, []);
  return (
    <div className="min-h-dvh print:block! md:grid md:grid-cols-[6.5rem_minmax(0,1fr)] xl:grid-cols-[13.5rem_minmax(0,1fr)]">
      <a href="#conteudo" className="absolute -top-20 left-2 z-50 rounded bg-acao px-3 py-2 text-white focus:top-2">Ir para o conteúdo</a>
      <header className="flex flex-col border-b border-linha bg-folha print:hidden md:sticky md:top-0 md:h-dvh md:overflow-y-auto md:border-r md:border-b-0">
        <Link to="/" aria-label="Lab IoT, ir para o início" className="mx-3 mt-3 w-max shrink-0 rounded md:mx-auto md:mt-4 xl:mx-4">
          <Logo className="h-11 w-auto md:hidden xl:block xl:h-[3.25rem]" />
          <Logo marca className="hidden size-14 md:block xl:hidden" />
        </Link>
        <nav aria-label="Principal" className="flex flex-1 overflow-x-auto p-2 md:mt-3 md:flex-col md:gap-1 md:overflow-visible xl:p-3">
          {MENU.map(({ para, rotulo, Icone }) => (
            <Link key={para} to={para} className={ITEM} aria-current={pathname === para || (para !== '/' && pathname.startsWith(`${para}/`)) || (para === '/turmas' && DE_TURMAS.test(`${pathname}/`)) ? 'page' : undefined}>
              <Icone size={20} aria-hidden />{rotulo}
            </Link>
          ))}
          <button type="button" className={`${ITEM} md:mt-auto`} title={escuro ? 'Mudar para o tema claro' : 'Mudar para o tema escuro'} onClick={() => mudarTema(escuro ? 'claro' : 'escuro')}>{escuro ? <Sun size={20} aria-hidden /> : <Moon size={20} aria-hidden />}{escuro ? 'Tema claro' : 'Tema escuro'}</button>
          <button type="button" className={ITEM} title="Ajuda desta tela (?)" onClick={() => ajuda.current?.showModal()}><CircleHelp size={20} aria-hidden />Ajuda</button>
          {usuario && <>
            <NavLink to="/conta" title={usuario.nome} className={ITEM}><UserRound size={20} aria-hidden /><span className="max-w-32 truncate md:max-w-full">{usuario.nome.split(' ')[0]}</span></NavLink>
            <button type="button" className={ITEM} onClick={() => void sair()}><LogOut size={20} aria-hidden />Sair</button>
          </>}
        </nav>
      </header>
      <main id="conteudo" className="min-w-0 p-4 pb-24 md:p-7 md:pb-24 print:p-0">{DEMO && <p className="aviso mb-5 py-2 print:hidden">Demonstração: os projetos ficam só neste navegador. Exporte o que quiser guardar. <Link className="link" to="/sobre">O que muda na versão instalada</Link></p>}<Outlet /></main>
      <Ajuda ref={ajuda} caminho={pathname} />
    </div>
  );
}
