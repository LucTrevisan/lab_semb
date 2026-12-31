import { Camera, Maximize, RotateCcw, RotateCw, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { baixar } from '../dados/arquivos.ts';
import { useAvisar } from '../dados/contexto.tsx';

export interface Cena3D { girar(graus: number): void; aproximar(f: number): void; fotografar(): Promise<Blob>; fechar(): void }
export const semMovimento = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Área 3D com os controles comuns: girar, aproximar, tela cheia e imagem. */
export function Quadro3D<C extends Cena3D>({ criar, aoAbrir, rotulo, arquivo, global, falhou, altura = 'h-[32rem]', children }: { criar: (c: HTMLCanvasElement) => C; aoAbrir: (c: C | null) => void; rotulo: string; arquivo: string; /** Nome para os testes. */ global: string; falhou: string; altura?: string; children?: ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null), quadro = useRef<HTMLDivElement>(null), [cena, setCena] = useState<C | null>(null), [falha, setFalha] = useState(false), avisar = useAvisar();
  const abrir = useRef({ criar, aoAbrir }); abrir.current = { criar, aoAbrir };
  useEffect(() => {
    let c: C;
    try { c = abrir.current.criar(canvas.current!); } catch (e) { console.warn('3D indisponível', e); setFalha(true); return; }
    const w = window as unknown as Record<string, unknown>;
    setCena(c); abrir.current.aoAbrir(c); w[global] = c;
    return () => { setCena(null); abrir.current.aoAbrir(null); c.fechar(); delete w[global]; };
  }, [global]);
  if (falha) return <p role="alert" className="rounded border border-linha bg-caixa p-5">Este navegador não conseguiu iniciar o 3D. {falhou}</p>;
  const telaCheia = () => { if (document.fullscreenElement) void document.exitFullscreen(); else quadro.current?.requestFullscreen().catch(() => avisar({ texto: 'O navegador não permitiu a tela cheia.', erro: true })); };
  const foto = () => void cena?.fotografar().then((b) => baixar(`${arquivo}.png`, b, 'image/png')).catch((e) => { console.warn(e); avisar({ texto: 'A imagem não foi gerada.', erro: true }); });
  return (
    <div ref={quadro} className={`relative overflow-hidden rounded border border-linha bg-manta ${altura}`}>
      <canvas ref={canvas} tabIndex={0} className="size-full touch-none outline-none focus-visible:ring-2 focus-visible:ring-mascara" aria-label={`${rotulo}. Use as setas para girar.`} />
      {children}
      <div className="absolute right-2 bottom-2 flex rounded border border-linha bg-folha">
        {([['Girar para a esquerda', RotateCcw, () => cena?.girar(-30)], ['Girar para a direita', RotateCw, () => cena?.girar(30)], ['Afastar', ZoomOut, () => cena?.aproximar(1.25)], ['Aproximar', ZoomIn, () => cena?.aproximar(0.8)], ['Baixar imagem', Camera, foto], ['Tela cheia', Maximize, telaCheia]] as const).map(([n, Icone, f]) => <button key={n} type="button" className="botao-icone" title={n} aria-label={n} onClick={f}><Icone size={18} /></button>)}
      </div>
    </div>
  );
}

/** Escolha entre poucas opções, sem mudar o endereço. */
export function Segmentos<T extends string>({ opcoes, atual, rotulo, aoMudar }: { opcoes: Record<T, string>; atual: T | null; rotulo: string; aoMudar: (v: T) => void }) {
  return (
    <div role="group" aria-label={rotulo} className="flex w-max max-w-full gap-1 overflow-x-auto rounded border border-linha bg-manta p-1">
      {(Object.entries(opcoes) as [T, string][]).map(([id, nome]) => <button key={id} type="button" aria-pressed={id === atual} onClick={() => aoMudar(id)} className="flex min-h-9 shrink-0 items-center rounded-sm px-3.5 font-medium text-grafite transition-colors hover:text-mascara aria-pressed:bg-folha aria-pressed:text-mascara aria-pressed:shadow-sm">{nome}</button>)}
    </div>
  );
}
export const Marcar = ({ rotulo, valor, aoMudar }: { rotulo: string; valor: boolean; aoMudar: (v: boolean) => void }) => <label className="flex min-h-10 items-center gap-2"><input type="checkbox" className="size-5 accent-mascara" checked={valor} onChange={(e) => aoMudar(e.target.checked)} />{rotulo}</label>;
