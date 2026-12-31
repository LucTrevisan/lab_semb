import { nomeArquivo } from '@openlab/core';
import { Camera, Download, Maximize, RotateCcw, RotateCw, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { baixar } from '../dados/arquivos.ts';
import { useAvisar } from '../dados/contexto.tsx';
import { Cena } from './cena.ts';
import { Etiquetas, type PosicaoEtiquetas } from './Etiquetas.tsx';
import type { PropsFisica } from './VistaProtoboard.tsx';

const semMovimento = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function Vista3D({ montagem, nome, novos, pecaId, redes, visiveis, aoSelecionarPeca, aoSelecionarFio }: PropsFisica & { nome: string; novos: Set<string> }) {
  const canvas = useRef<HTMLCanvasElement>(null), quadro = useRef<HTMLDivElement>(null), nomes = useRef<PosicaoEtiquetas>(null);
  const [cena, setCena] = useState<Cena | null>(null);
  const [falha, setFalha] = useState(false);
  const [explosao, setExplosao] = useState(0);
  const [etiquetas, setEtiquetas] = useState(true);
  const [fios, setFios] = useState(true);
  const [interior, setInterior] = useState(false);
  const [girando, setGirando] = useState(false);
  const avisar = useAvisar();
  const tocar = useRef({ aoSelecionarPeca, aoSelecionarFio });
  tocar.current = { aoSelecionarPeca, aoSelecionarFio };

  useEffect(() => {
    let c: Cena;
    try {
      c = new Cena(canvas.current!, montagem, (alvo) => { if (alvo?.tipo === 'fio') tocar.current.aoSelecionarFio(montagem.fios.find((f) => f.id === alvo.id)!); else tocar.current.aoSelecionarPeca(alvo?.id ?? null); }, (marcas) => nomes.current?.atualizar(marcas));
    } catch (e) { console.warn('3D indisponível', e); setFalha(true); return; }
    setCena(c);
    (window as { cenaOpenLab?: Cena }).cenaOpenLab = c;
    return () => { setCena(null); c.fechar(); delete (window as { cenaOpenLab?: Cena }).cenaOpenLab; };
  }, [montagem]);
  useEffect(() => { cena?.aplicar({ explosao, fios, interior, visiveis: visiveis && { ...visiveis, novos }, pecaId, redes, animar: !semMovimento() }); }, [cena, explosao, etiquetas, fios, interior, visiveis, novos, pecaId, redes]);
  useEffect(() => { cena?.girarSozinho(girando); }, [cena, girando]);

  if (falha) return <p role="alert" className="rounded border border-linha bg-caixa p-5">Este navegador não conseguiu iniciar o 3D. Ative a aceleração por hardware ou use a <Link className="link" to="../ligacoes?vista=protoboard" relative="path">vista de protoboard</Link>, que mostra a mesma montagem.</p>;

  async function exportar() {
    try { baixar(`${nomeArquivo(nome)}.glb`, await cena!.exportarGlb(nomeArquivo(nome)), 'model/gltf-binary'); }
    catch (e) { console.warn(e); avisar({ texto: 'O modelo 3D não foi exportado.', erro: true }); }
  }
  async function fotografar() {
    try { baixar(`${nomeArquivo(nome)}.png`, await cena!.fotografar(), 'image/png'); }
    catch (e) { console.warn(e); avisar({ texto: 'A imagem não foi gerada.', erro: true }); }
  }
  const telaCheia = () => { if (document.fullscreenElement) void document.exitFullscreen(); else quadro.current?.requestFullscreen().catch(() => avisar({ texto: 'O navegador não permitiu a tela cheia.', erro: true })); };
  const chave = (rotulo: string, valor: boolean, mudar: (v: boolean) => void) => <label className="flex min-h-10 items-center gap-2"><input type="checkbox" className="size-5 accent-mascara" checked={valor} onChange={(e) => mudar(e.target.checked)} />{rotulo}</label>;
  return (
    <div>
      <div ref={quadro} className="relative h-[34rem] overflow-hidden rounded border border-linha bg-manta">
        <canvas ref={canvas} tabIndex={0} className="size-full touch-none outline-none focus-visible:ring-2 focus-visible:ring-mascara" aria-label="Montagem em 3D. Use as setas para girar e os botões abaixo para as outras ações." />
        <Etiquetas ref={nomes} montagem={montagem} pecaId={pecaId} visivel={etiquetas} aoSelecionar={aoSelecionarPeca} />
        <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex rounded border border-linha bg-folha">
          <button type="button" className="botao-icone" title="Girar para a esquerda" aria-label="Girar para a esquerda" onClick={() => cena?.girar(-30)}><RotateCcw size={18} /></button>
          <button type="button" className="botao-icone" title="Girar para a direita" aria-label="Girar para a direita" onClick={() => cena?.girar(30)}><RotateCw size={18} /></button>
          <button type="button" className="botao-icone" title="Afastar" aria-label="Afastar" onClick={() => cena?.aproximar(1.25)}><ZoomOut size={18} /></button>
          <button type="button" className="botao-icone" title="Aproximar" aria-label="Aproximar" onClick={() => cena?.aproximar(0.8)}><ZoomIn size={18} /></button>
          <button type="button" className="botao-icone" title="Tela cheia" aria-label="Tela cheia" onClick={telaCheia}><Maximize size={18} /></button>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
        <span className="flex gap-2">
          <button type="button" className="botao" onClick={() => cena?.olhar('livre')}>Ver em perspectiva</button>
          <button type="button" className="botao" onClick={() => cena?.olhar('cima')}>Ver de cima</button>
        </span>
        <label className="flex min-h-10 items-center gap-2">Separar peças<input type="range" min="0" max="1" step="0.05" value={explosao} onChange={(e) => setExplosao(Number(e.target.value))} className="w-36 accent-mascara" /></label>
        {chave('Girar sozinho', girando, setGirando)}{chave('Etiquetas', etiquetas, setEtiquetas)}{chave('Fios', fios, setFios)}{chave('Ver por dentro', interior, setInterior)}
        <button type="button" className="botao" disabled={!cena} onClick={() => void fotografar()}><Camera size={18} aria-hidden />Baixar imagem</button>
        <button type="button" className="botao" disabled={!cena} onClick={() => void exportar()}><Download size={18} aria-hidden />Baixar GLB</button>
      </div>
      <p className="mt-2 text-sm text-grafite">Arraste para girar, use dois dedos ou a roda para aproximar e o botão direito para deslocar. Toque em uma peça ou fio para identificar. {interior && 'As lâminas coloridas mostram quais furos estão ligados por dentro da protoboard.'}</p>
    </div>
  );
}
