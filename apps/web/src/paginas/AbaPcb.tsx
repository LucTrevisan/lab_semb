import { conexaoPadrao, ehEscudo, fileirasDe, fixarPcb, moverNaPcb, nomeSketch, PLACA, projetoKicad, verificar, zipar, type ConteudoProjeto, type Giro, type OpcoesPcb, type Pcb } from '@openlab/core';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, Download, OctagonAlert, Play, RotateCcw, RotateCw, Square, TriangleAlert } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { mensagem } from '../dados/api.ts';
import { baixar } from '../dados/arquivos.ts';
import { useAvisar, useCatalogo } from '../dados/contexto.tsx';
import { DEMO } from '../dados/edicao.ts';
import { kicad, useKicad, type AchadoKicad } from '../dados/kicad.ts';
import type { PropsAba } from '../dados/useProjeto.ts';
import { CampoNumero } from '../partes/CampoNumero.tsx';
import { Segmentos } from '../partes/Quadro3D.tsx';
import { usePcb, type PlacaCalculada } from '../pcb/usePcb.ts';
import { COR_CAMADA, VistaPcb, type Camadas } from '../pcb/VistaPcb.tsx';

const VistaPcb3D = lazy(() => import('../pcb/VistaPcb3D.tsx'));
const VISTAS = { '3d': '3D', duas: 'Duas faces', cima: 'Cobre de cima', baixo: 'Cobre de baixo' };
type VistaPlaca = keyof typeof VISTAS;
const SINAL: Record<string, string> = { alimentacao: 'alimentação', gnd: 'GND', digital: 'digital', analogico: 'analógico', comunicacao: 'comunicação', potencia: 'potência' };
const mm = (v: number) => (Math.round(v * 100) / 100).toLocaleString('pt-BR');

const pontosDaRede = (pcb: Pcb, n: number) => [...new Set(pcb.redes[n]!.ilhas.map((q) => `${pcb.pecas[q.peca]!.ref}.${pcb.pecas[q.peca]!.pegada.ilhas[q.ilha]!.pino}`))];
const listar = (l: string[]) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} e ${l.at(-1)}`);

export function AbaPcb({ conteudo: c, alterar }: PropsAba) {
  const catalogo = useCatalogo(), v = useMemo(() => verificar(c, catalogo), [c, catalogo]);
  const valido = v.situacao === 'aguardando-revisao' || v.situacao === 'revisado';
  const { placa, motivo, calculando } = usePcb(c, valido);
  const [pecaId, setPeca] = useState<string | null>(null), [rede, setRede] = useState<number | null>(null), [vista, setVista] = useState<VistaPlaca>('duas'), [percurso, setPercurso] = useState<number | null>(null);
  const [camadas, setCamadas] = useState<Pick<Camadas, 'serigrafia' | 'pendentes'>>({ serigrafia: true, pendentes: true });
  useEffect(() => { setRede(null); }, [c.ligacoes, c.itens]);
  // Percorre as redes, uma por vez. Uma placa refeita interrompe o percurso.
  const redes = placa?.pcb.redes.length ?? 0;
  useEffect(() => { setPercurso(null); }, [placa]);
  useEffect(() => {
    if (percurso === null) return;
    const t = setTimeout(() => setPercurso(percurso + 1 < redes ? percurso + 1 : null), Math.min(1500, Math.max(700, 14_000 / redes)));
    return () => clearTimeout(t);
  }, [percurso, redes]);

  if (v.situacao === 'sem-circuito') return <p>Faça as ligações primeiro. A placa de circuito é derivada delas. <Link className="link" to="../ligacoes" relative="path">Ir para Ligações</Link></p>;
  if (!valido) return <div role="alert" className="max-w-prose"><h2>A placa depende de um circuito sem erros</h2><p className="mt-1">A verificação encontrou {v.erros === 1 ? '1 erro' : `${v.erros} erros`}. Corrija antes de projetar a placa, para não fabricar um circuito que não funciona.</p><p className="mt-3"><Link className="link" to="../verificacao" relative="path">Ver os erros em Verificação</Link></p></div>;
  if (!placa) return motivo ? <p role="alert">{motivo}</p> : <p role="status">Montando a placa…</p>;

  const { pcb, rotas, problemas } = placa, mudar = (parte: Partial<OpcoesPcb>, grupo?: string) => alterar((x) => ({ ...x, pcb: { ...x.pcb, ...parte } }), grupo);
  const peca = pcb.pecas.find((p) => p.id === pecaId), manual = Object.keys(c.pcb.posicoes).length > 0;
  const mover = (id: string, x: number, y: number, giro?: Giro) => alterar((z) => moverNaPcb(z, pcb, id, x, y, giro ?? pcb.pecas.find((p) => p.id === id)!.giro), `pcb-${id}`);
  const chave = (rotulo: string, k: keyof typeof camadas) => <label className="flex min-h-10 items-center gap-2"><input type="checkbox" className="size-5 accent-mascara" checked={camadas[k]} onChange={(e) => setCamadas({ ...camadas, [k]: e.target.checked })} />{rotulo}</label>;
  const porBaixo = vista === 'baixo';
  const erros = problemas.filter((p) => p.nivel === 'erro').length;

  return (
    <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_21rem]">
      <div className="min-w-0">
        <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-1">
          <Segmentos rotulo="Vista da placa" opcoes={VISTAS} atual={vista} aoMudar={(x) => { setVista(x); setPercurso(null); }} />
          {percurso === null ? <button type="button" className="botao" disabled={!rotas?.trilhas.length} onClick={() => { if (vista === '3d') setVista('duas'); setRede(null); setPercurso(0); }}><Play size={18} aria-hidden />Percorrer o cobre</button>
            : <button type="button" className="botao" onClick={() => setPercurso(null)}><Square size={18} aria-hidden />Parar</button>}
          {vista !== '3d' && <>{chave('Serigrafia', 'serigrafia')}{rotas !== null && rotas.pendentes.length > 0 && chave('Ligações sem trilha', 'pendentes')}</>}
        </div>
        {vista === '3d' ? <Suspense fallback={<p role="status" className="grid h-[34rem] place-items-center rounded border border-linha bg-manta">Montando a placa em 3D…</p>}><VistaPcb3D pcb={pcb} rotas={rotas} titulo={c.nome} arquivo={nomeSketch(c.nome)} /></Suspense>
          : <VistaPcb {...{ pcb, rotas, porBaixo, pecaId, rede, percurso }} camadas={{ ...camadas, frente: vista !== 'baixo', verso: vista !== 'cima' }} aoSelecionar={(p, r) => { setPeca(p); setRede(r); }} aoMover={(id, x, y) => mover(id, x, y)} />}
        {percurso !== null && pcb.redes[percurso] && <p data-percurso={percurso} className="mt-2 rounded bg-marinho px-4 py-2 text-white"><strong>{percurso + 1} de {redes}: {pcb.redes[percurso].nome}</strong> ({SINAL[pcb.redes[percurso].sinal]}) liga {listar(pontosDaRede(pcb, percurso))}.</p>}
        {vista === 'duas' && percurso === null && <p className="mt-2 flex flex-wrap gap-x-5 text-sm">{([['cobre de cima', COR_CAMADA.F], ['cobre de baixo', COR_CAMADA.B]] as const).slice(pcb.camadas === 2 ? 0 : 1).map(([n, cor]) => <span key={n} className="flex items-center gap-2"><span className="h-3 w-6 rounded-sm bg-[#11573a] p-1" aria-hidden><span className="block h-1 rounded" style={{ background: cor }} /></span>{n}</span>)}</p>}
        <p role="status" data-pcb={calculando ? 'calculando' : 'pronta'} className="mt-2">
          {calculando ? 'Traçando as trilhas…' : `Placa de ${mm(pcb.largura)} × ${mm(pcb.altura)} mm, ${pcb.redes.length} redes, ${rotas!.vias.length} ${rotas!.vias.length === 1 ? 'furo' : 'furos'} de passagem entre as faces.`}
        </p>
        {vista !== '3d' && <p className="text-sm text-grafite">Arraste uma peça para mudar o lugar dela. Toque em um terminal ou trilha para destacar a rede. As trilhas são refeitas a cada mudança, sempre a partir das ligações do projeto.</p>}

        {peca && (
          <section aria-label="Peça selecionada" className="mt-4 rounded border border-linha bg-caixa p-4">
            <h2>{peca.ref} <span className="font-normal">{peca.componente?.nome ?? pcb.placa.nome}</span></h2>
            {rede !== null && pcb.redes[rede] && <p className="mt-1">Rede {pcb.redes[rede].nome} ({SINAL[pcb.redes[rede].sinal]}): {pontosDaRede(pcb, rede).join(', ')}</p>}
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {([['Mover para a esquerda', ArrowLeft, -1, 0], ['Mover para a direita', ArrowRight, 1, 0], ['Mover para cima', ArrowUp, 0, -1], ['Mover para baixo', ArrowDown, 0, 1]] as const).map(([nome, Icone, dx, dy]) => <button key={nome} type="button" className="botao-icone border border-linha" title={nome} aria-label={nome} onClick={() => mover(peca.id, peca.x + dx * 1.27 * (porBaixo ? -1 : 1), peca.y + dy * 1.27)}><Icone size={18} /></button>)}
              <button type="button" className="botao" onClick={() => mover(peca.id, peca.x, peca.y, ((peca.giro + 90) % 360) as Giro)}><RotateCcw size={18} aria-hidden />Girar</button>
              {peca.componente && peca.componente.fisico!.encaixe !== 'fora' && (
                <label className="flex items-center gap-2">Montagem
                  <select className="campo w-auto" value={peca.conexao} onChange={(e) => { const k = peca.componente!, novo = e.target.value as 'placa' | 'fios'; alterar((x) => { const { [peca.id]: _, ...conexoes } = x.pcb.conexoes, { [peca.id]: _p, ...posicoes } = x.pcb.posicoes; return { ...x, pcb: { ...x.pcb, posicoes, conexoes: novo === conexaoPadrao(k) ? conexoes : { ...conexoes, [peca.id]: novo } } }; }); }}>
                    <option value="placa">soldada na placa</option><option value="fios">por fios, com conector</option>
                  </select>
                </label>
              )}
            </div>
            {peca.componente?.fisico?.encaixe === 'fora' && <p className="mt-2 text-grafite">Esta peça não cabe na placa. Ela é ligada por fios a este conector.</p>}
            {peca.id === PLACA && <p className="mt-2 text-grafite">{ehEscudo(pcb.placa) ? 'A placa de circuito encaixa por cima da controladora, com barras de pinos longas.' : 'A controladora encaixa em soquetes e pode ser retirada.'}</p>}
          </section>
        )}
        <Problemas placa={placa} erros={erros} calculando={calculando} aoMostrar={(id) => { setPeca(id); setRede(null); }} />
      </div>

      <aside className="space-y-7">
        <Fabricacao c={c} placa={placa} pronta={!calculando && rotas !== null && erros === 0} revisado={v.situacao === 'revisado'} calculando={calculando} />
        <section aria-label="Medidas da placa">
          <h2>Medidas</h2>
          <div className="mt-2 grid grid-cols-2 gap-3">
            <CampoNumero rotulo="Largura" valor={c.pcb.largura} min={20} max={300} vazio={`${mm(pcb.largura)}`} aoMudar={(largura) => mudar({ largura })} />
            <CampoNumero rotulo="Altura" valor={c.pcb.altura} min={20} max={300} vazio={`${mm(pcb.altura)}`} aoMudar={(altura) => mudar({ altura })} />
            <CampoNumero rotulo="Trilha de sinal" valor={c.pcb.trilhaMm} min={0.2} max={2} aoMudar={(t) => mudar({ trilhaMm: t! })} />
            <CampoNumero rotulo="Trilha de energia" valor={c.pcb.trilhaLargaMm} min={0.3} max={4} aoMudar={(t) => mudar({ trilhaLargaMm: t! })} />
            <CampoNumero rotulo="Folga" valor={c.pcb.folgaMm} min={0.15} max={1} aoMudar={(t) => mudar({ folgaMm: t! })} />
            {!ehEscudo(pcb.placa) && <CampoNumero rotulo="Entre fileiras" valor={c.pcb.fileirasMm} min={7} max={60} vazio={mm(fileirasDe(pcb.placa))} aoMudar={(t) => mudar({ fileirasMm: t })} />}
          </div>
          <label className="mt-3 block font-medium">Faces com cobre
            <select className="campo mt-1 font-normal" value={c.pcb.camadas} onChange={(e) => mudar({ camadas: Number(e.target.value) as 1 | 2 })}><option value={2}>duas, para fábrica</option><option value={1}>só a de baixo, para fazer na escola</option></select>
          </label>
          <label className="mt-2 flex min-h-10 items-center gap-2"><input type="checkbox" className="size-5 accent-mascara" checked={c.pcb.furosFixacao} onChange={(e) => mudar({ furosFixacao: e.target.checked })} />Furos de fixação M3</label>
          <p className="mt-1 text-sm text-grafite">Largura e altura vazias são calculadas. {!ehEscudo(pcb.placa) && 'Meça na sua controladora a distância entre as fileiras de pinos: ela muda conforme o fabricante.'}</p>
          {manual ? <button type="button" className="botao mt-3" onClick={() => mudar({ posicoes: {}, largura: null, altura: null })}><RotateCw size={18} aria-hidden />Posicionar tudo de novo</button> : <button type="button" className="botao mt-3" onClick={() => alterar((x) => fixarPcb(x, pcb))}>Fixar as posições atuais</button>}
        </section>
        {pcb.ausentes.length > 0 && <section aria-label="Fora da placa"><h2>Fora da placa</h2><ul className="mt-1">{pcb.ausentes.map((a) => <li key={a.ref}>{a.ref}: {a.motivo}</li>)}</ul></section>}
      </aside>
    </div>
  );
}

function Problemas({ placa, erros, calculando, aoMostrar }: { placa: PlacaCalculada; erros: number; calculando: boolean; aoMostrar: (id: string) => void }) {
  if (calculando) return null;
  const { problemas, rotas } = placa;
  return (
    <section aria-label="Conferência da placa" data-erros={erros} className="mt-5">
      <h2 className="flex items-center gap-2">{erros ? <OctagonAlert size={20} className="text-erro" aria-hidden /> : <Check size={20} className="text-ok" aria-hidden />}{erros ? `Conferência da placa: ${erros} ${erros === 1 ? 'problema' : 'problemas'}` : 'Todas as ligações têm trilha, com as folgas pedidas'}</h2>
      {rotas!.pendentes.length > 0 && <p className="mt-1 max-w-prose">O traçado automático não achou caminho para tudo. Afaste as peças, aumente a placa, {placa.pcb.camadas === 1 ? 'use duas faces ou complete no KiCad, com fios de ponte.' : 'reduza a largura das trilhas ou complete no KiCad.'}</p>}
      {problemas.length > 0 && <ul className="mt-2 divide-y divide-linha border-y border-linha">{problemas.map((p, i) => <li key={i} className="flex items-center gap-2 py-1.5">{p.nivel === 'erro' ? <OctagonAlert size={18} className="shrink-0 text-erro" aria-label="Erro" /> : <TriangleAlert size={18} className="shrink-0 text-alerta" aria-label="Alerta" />}<span className="flex-1">{p.texto}</span>{p.pecas[0] && <button type="button" className="link min-h-10" onClick={() => aoMostrar(p.pecas[0]!)}>Mostrar</button>}</li>)}</ul>}
    </section>
  );
}

function Fabricacao({ c, placa, pronta, revisado, calculando }: { c: ConteudoProjeto; placa: PlacaCalculada; pronta: boolean; revisado: boolean; calculando: boolean }) {
  const estado = useKicad(), avisar = useAvisar();
  const [tarefa, setTarefa] = useState<'conferir' | 'gerber' | null>(null), [achados, setAchados] = useState<AchadoKicad[] | null>(null), [erro, setErro] = useState('');
  const pedido = useRef<AbortController | null>(null);
  // O resultado vale só para a placa conferida.
  useEffect(() => { setAchados(null); setErro(''); setTarefa(null); return () => pedido.current?.abort(); }, [c.itens, c.ligacoes, c.placaId, c.pcb]);
  async function executar(qual: 'conferir' | 'gerber') {
    const a = pedido.current = new AbortController();
    setTarefa(qual); setErro('');
    try {
      if (qual === 'conferir') { const r = await kicad.conferir(c, a.signal); if (!a.signal.aborted) setAchados(r); }
      else { const zip = await kicad.fabricacao(c, a.signal); if (!a.signal.aborted) { baixar(`${nomeSketch(c.nome)}-gerber.zip`, zip, 'application/zip'); avisar({ texto: 'Arquivos de fabricação baixados. O ERC e o DRC do KiCad não apontaram erros.' }); } }
    } catch (e) { if (!a.signal.aborted) setErro(mensagem(e)); }
    if (!a.signal.aborted) setTarefa(null);
  }
  function projeto() { const { nome, arquivos } = projetoKicad(c, placa.pcb, placa.rotas!); baixar(`${nome}-kicad.zip`, zipar(arquivos.map((x) => ({ ...x, nome: `${nome}/${x.nome}` }))), 'application/zip'); }
  const ligado = estado !== null && estado !== 'falhou' && estado.ativo && !estado.problema, erros = achados?.filter((a) => a.nivel === 'erro').length ?? 0;
  let aviso: ReactNode = null;
  if (estado === 'falhou') aviso = 'O servidor não respondeu sobre o KiCad. Recarregue a página.';
  else if (estado && !estado.ativo) aviso = DEMO ? 'A conferência e os Gerbers ficam na versão instalada, com o KiCad. Aqui, baixe o projeto e gere os Gerbers no KiCad do seu computador.' : 'O KiCad não está instalado no servidor. Sem ele, baixe o projeto e gere os Gerbers no KiCad do seu computador.';
  else if (estado?.ativo && estado.problema) aviso = estado.problema;
  return (
    <section aria-label="Fabricação">
      <h2>Fabricação</h2>
      <div className="mt-2 flex flex-col items-stretch gap-2">
        <button type="button" className="botao" disabled={calculando || !placa.rotas} onClick={projeto}><Download size={18} aria-hidden />Baixar projeto do KiCad</button>
        {ligado && <button type="button" className="botao" disabled={calculando || tarefa !== null} onClick={() => void executar('conferir')}>{tarefa === 'conferir' ? 'Conferindo…' : 'Conferir no KiCad (ERC e DRC)'}</button>}
        {ligado && <button type="button" className="botao botao-principal" disabled={!pronta || !revisado || tarefa !== null} onClick={() => void executar('gerber')}><Download size={18} aria-hidden />{tarefa === 'gerber' ? 'Gerando…' : 'Baixar Gerbers e furação'}</button>}
      </div>
      {aviso && <p className="mt-2">{aviso}</p>}
      {ligado && !revisado && <p className="mt-2">Para gerar os arquivos de fabricação, registre a revisão do circuito em <Link className="link" to="../verificacao" relative="path">Verificação</Link>.</p>}
      {ligado && revisado && !pronta && !calculando && <p className="mt-2">Resolva os problemas da placa para gerar os arquivos de fabricação.</p>}
      {erro && <p role="alert" className="mt-2 text-erro">{erro}</p>}
      {achados && <div role="status" className="mt-3"><p className="font-medium">{achados.length === 0 ? 'ERC e DRC do KiCad sem erros nem avisos.' : `O KiCad apontou ${erros} ${erros === 1 ? 'erro' : 'erros'} e ${achados.length - erros} ${achados.length - erros === 1 ? 'aviso' : 'avisos'}.`}</p>
        {achados.length > 0 && <ul className="mt-1 max-h-72 divide-y divide-linha overflow-y-auto border-y border-linha">{achados.map((a, i) => <li key={i} className="py-1.5"><strong>{a.nivel === 'erro' ? 'Erro' : 'Aviso'} {a.origem === 'esquema' ? 'no esquema' : 'na placa'}:</strong> {a.texto}<span className="block text-sm break-words text-grafite" lang="en">{a.itens.join('; ')}</span></li>)}</ul>}</div>}
      <p className="mt-2 text-sm text-grafite">Placa gerada automaticamente. Confira as medidas dos seus módulos antes de encomendar.</p>
    </section>
  );
}
