import { cabeNaMesa, FACES, itensPorFios, localPadrao, MESAS, nomeSketch, zipar, type AberturaExtra, type ConteudoProjeto, type Local, type OpcoesGabinete } from '@openlab/core';
import { Download, OctagonAlert, Play, Plus, Trash2, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { baixar } from '../dados/arquivos.ts';
import { useCatalogo } from '../dados/contexto.tsx';
import { novoId } from '../dados/ids.ts';
import type { PropsAba } from '../dados/useProjeto.ts';
import { CenaGabinete, COR_BASE, COR_TAMPA, type Modo } from '../gabinete/cena.ts';
import { PlantaTampa } from '../gabinete/PlantaTampa.tsx';
import type { RespostaGabinete } from '../gabinete/trabalhador.ts';
import { CampoNumero } from '../partes/CampoNumero.tsx';
import { Marcar, Quadro3D, Segmentos, semMovimento } from '../partes/Quadro3D.tsx';
import { usePcb, type PlacaCalculada } from '../pcb/usePcb.ts';

const LOCAIS: Record<Local, string> = { dentro: 'dentro da caixa', tampa: 'na tampa', fora: 'fora, com passagem para os fios' };
const mm = (v: number) => (Math.round(v * 10) / 10).toLocaleString('pt-BR');

/** Gabinete calculado a partir do projeto, fora da página para não travar a tela. */
export function useGabinete(c: ConteudoProjeto) {
  const { placas, componentes } = useCatalogo(), op = c.gabinete;
  const { placa } = usePcb(c, op.conteudo === 'pcb');
  const [r, setR] = useState<RespostaGabinete | null>(null), [calculando, setCalculando] = useState(true);
  useEffect(() => {
    setCalculando(true);
    const w = new Worker(new URL('../gabinete/trabalhador.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<RespostaGabinete>) => { setR(e.data); setCalculando(false); };
    w.onerror = (e) => { console.error(e.message); setR({ ok: false, motivo: 'Não foi possível calcular o gabinete. Recarregue a página e tente de novo.' }); setCalculando(false); };
    w.postMessage({ conteudo: { ...c }, catalogo: { placas, componentes } });
    return () => w.terminate();
    // A placa de circuito, as peças e o nome mudam o gabinete; o resto do projeto, não.
  }, [c.itens, c.ligacoes, c.placaId, c.pcb, c.gabinete, c.encaixes, c.nome, placas, componentes]);
  return { r, calculando, placa: op.conteudo === 'pcb' ? placa : null };
}

export function AbaGabinete({ conteudo: c, alterar }: PropsAba) {
  const catalogo = useCatalogo(), op = c.gabinete;
  const { r, calculando, placa } = useGabinete(c);

  const mudar = (parte: Partial<OpcoesGabinete>, grupo?: string) => alterar((x) => ({ ...x, gabinete: { ...x.gabinete, ...parte } }), grupo);
  const abertura = (id: string, parte: Partial<AberturaExtra>) => mudar({ aberturas: op.aberturas.map((a) => (a.id === id ? { ...a, ...parte } : a)) });
  const porFios = itensPorFios(c, catalogo), g = r?.ok ? r.gabinete : null, erros = g?.avisos.filter((a) => a.nivel === 'erro').length ?? 0;
  const marcar = (rotulo: string, k: 'ventilacao' | 'abas' | 'identificar') => <label className="flex min-h-10 items-center gap-2"><input type="checkbox" className="size-5 accent-mascara" checked={op[k]} onChange={(e) => mudar({ [k]: e.target.checked })} />{rotulo}</label>;

  return (
    <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_21rem]">
      <div className="min-w-0">
        {r?.ok ? <VistaGabinete r={r} c={c} placa={placa} /> : r && !calculando ? <p role="alert">{r.motivo}</p> : <p role="status">Montando o gabinete…</p>}
        {g && <>
          <p role="status" data-gabinete={calculando ? 'calculando' : 'pronto'} className="mt-2">{calculando ? 'Refazendo o gabinete…' : `Por fora: ${mm(g.externo.x)} × ${mm(g.externo.y)} × ${mm(g.externo.z)} mm. Por dentro: ${mm(g.interno.x)} × ${mm(g.interno.y)} × ${mm(g.interno.z)} mm.`}</p>
          {g.avisos.length > 0 && <ul aria-label="Avisos do gabinete" data-erros={erros} className="mt-3 divide-y divide-linha border-y border-linha">{g.avisos.map((a) => <li key={a.texto} className="flex items-center gap-2 py-2">{a.nivel === 'erro' ? <OctagonAlert size={18} className="shrink-0 text-erro" aria-label="Erro" /> : <TriangleAlert size={18} className="shrink-0 text-alerta" aria-label="Alerta" />}{a.texto}</li>)}</ul>}
          <section aria-label="Tampa" className="mt-6">
            <h2>Tampa vista de cima</h2>
            <p className="text-grafite">{g.pecasTampa.length ? 'Arraste as peças amarelas para mudar o lugar delas na tampa.' : 'Nenhuma peça está presa na tampa.'}</p>
            <PlantaTampa g={g} parede={op.paredeMm} aoMover={(id, x, y) => mudar({ naTampa: { ...op.naTampa, [id]: { x, y } } })} />
            {Object.keys(op.naTampa).length > 0 && <button type="button" className="botao mt-2" onClick={() => mudar({ naTampa: {} })}>Voltar às posições automáticas</button>}
          </section>
        </>}
      </div>

      <aside className="space-y-7">
        {r?.ok && <Impressao r={r} nome={nomeSketch(c.nome)} bloqueado={calculando || erros > 0} erros={erros} folga={op.folgaMm} />}
        <section aria-label="Caixa">
          <h2>Caixa</h2>
          <label className="mt-2 block font-medium">Montagem dentro da caixa
            <select className="campo mt-1 font-normal" value={op.conteudo} onChange={(e) => mudar({ conteudo: e.target.value as 'pcb' | 'protoboard', naTampa: {} })}><option value="pcb">placa de circuito (PCB)</option><option value="protoboard">protoboard</option></select>
          </label>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <CampoNumero rotulo="Parede" valor={op.paredeMm} min={1.2} max={6} aoMudar={(n) => mudar({ paredeMm: n! })} />
            <CampoNumero rotulo="Margem interna" valor={op.margemMm} min={1} max={30} aoMudar={(n) => mudar({ margemMm: n! })} />
            <CampoNumero rotulo="Altura interna" valor={op.alturaMm} min={10} max={200} vazio={g ? mm(g.interno.z) : 'automática'} aoMudar={(n) => mudar({ alturaMm: n })} />
            <CampoNumero rotulo="Raio dos cantos" valor={op.cantoMm} min={0} max={12} aoMudar={(n) => mudar({ cantoMm: n! })} />
            <CampoNumero rotulo="Folga da tampa" valor={op.folgaMm} min={0.05} max={1} aoMudar={(n) => mudar({ folgaMm: n! })} />
          </div>
          <div className="mt-2">{marcar('Ventilação', 'ventilacao')}{marcar('Abas para fixar na parede', 'abas')}{marcar('Identificação gravada na tampa', 'identificar')}</div>
          {op.identificar && <label className="mt-1 block font-medium">Texto<input className="campo mt-1 font-normal" maxLength={40} placeholder={c.nome} value={op.texto ?? ''} onChange={(e) => mudar({ texto: e.target.value || null }, 'texto-gabinete')} /></label>}
        </section>
        {porFios.length > 0 && <section aria-label="Lugar das peças"><h2>Lugar das peças</h2>
          <ul className="mt-2 space-y-2">{porFios.map(({ item, componente, local }) => <li key={item.id}><label className="block"><span className="serigrafia mr-1">{item.ref}</span> {componente.nome}
            <select className="campo mt-1" value={local} onChange={(e) => { const novo = e.target.value as Local, { [item.id]: _, ...locais } = op.locais; mudar({ locais: novo === localPadrao(componente) && componente.fisico!.encaixe === 'fora' ? locais : { ...locais, [item.id]: novo } }); }}>{Object.entries(LOCAIS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label></li>)}</ul>
        </section>}
        <section aria-label="Outras aberturas">
          <h2>Outras aberturas</h2>
          <p className="text-sm text-grafite">Medidas do centro, a partir do canto inferior esquerdo da face vista de fora. USB e fios já têm abertura.</p>
          <ul className="mt-2 space-y-4">{op.aberturas.map((a, i) => <li key={a.id} className="border-b border-linha pb-4">
            <div className="flex gap-2">
              <select aria-label={`Face da abertura ${i + 1}`} className="campo" value={a.face} onChange={(e) => abertura(a.id, { face: e.target.value as AberturaExtra['face'] })}>{Object.entries(FACES).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
              <select aria-label={`Forma da abertura ${i + 1}`} className="campo" value={a.forma} onChange={(e) => abertura(a.id, { forma: e.target.value as AberturaExtra['forma'] })}><option value="circulo">Círculo</option><option value="retangulo">Retângulo</option></select>
              <button type="button" className="botao-icone shrink-0" title="Remover" aria-label={`Remover abertura ${i + 1}`} onClick={() => mudar({ aberturas: op.aberturas.filter((x) => x.id !== a.id) })}><Trash2 size={18} /></button>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-3">
              <CampoNumero rotulo="Da esquerda" valor={a.x} min={0} max={400} aoMudar={(n) => abertura(a.id, { x: n! })} /><CampoNumero rotulo="De baixo" valor={a.y} min={0} max={400} aoMudar={(n) => abertura(a.id, { y: n! })} />
              <CampoNumero rotulo={a.forma === 'circulo' ? 'Diâmetro' : 'Largura'} valor={a.largura} min={1} max={200} aoMudar={(n) => abertura(a.id, { largura: n! })} />{a.forma === 'retangulo' && <CampoNumero rotulo="Altura" valor={a.altura} min={1} max={200} aoMudar={(n) => abertura(a.id, { altura: n! })} />}
            </div></li>)}</ul>
          <button type="button" className="botao mt-3" disabled={!g || op.aberturas.length >= 30} onClick={() => mudar({ aberturas: [...op.aberturas, { id: novoId(), face: 'frente', forma: 'circulo', x: Math.round(g!.externo.x / 2), y: Math.round(g!.externo.z / 2), largura: 8, altura: 8 }] })}><Plus size={18} aria-hidden />Adicionar abertura</button>
        </section>
      </aside>
    </div>
  );
}

function Impressao({ r, nome, bloqueado, erros, folga }: { r: RespostaGabinete & { ok: true }; nome: string; bloqueado: boolean; erros: number; folga: number }) {
  const { base, tampa, gabinete: g } = r, [x, y, z] = [Math.max(base.malha.tamanho[0], tampa.malha.tamanho[0]), Math.max(base.malha.tamanho[1], tampa.malha.tamanho[1]), base.malha.tamanho[2]];
  const volume = (base.malha.volumeMm3 + tampa.malha.volumeMm3) / 1000, txt = new TextEncoder();
  const instrucoes = [`Gabinete: ${nome}`, '', 'gabinete-base.stl e gabinete-tampa.stl já estão na posição de impressão: a base com o fundo na mesa e a tampa virada, com a face de fora na mesa.', '',
    'Ajustes sugeridos para PLA ou PETG em bico de 0,4 mm (Bambu Studio, OrcaSlicer, PrusaSlicer ou Cura):', '- camada de 0,2 mm', '- 3 paredes', '- 15% de preenchimento', '- sem suportes, se não houver abertura lateral com mais de 30 mm', '- no Bambu Studio, importe os dois STL e use "Organizar" se couberem na mesma mesa', '',
    `Parafusos: ${g.parafusos} M3 autoatarraxantes, com ponta para plástico. Os furos têm 2,6 mm.`, 'As peças presas na tampa ficam em molduras. Fixe com cola quente ou fita dupla face.', `Folga da tampa: ${String(folga).replace('.', ',')} mm. Se ficar apertada ou solta, mude o valor e gere de novo.`, 'Os arquivos .scad abrem no OpenSCAD para edição.', ''].join('\r\n');
  const tudo = () => baixar(`${nome}-gabinete.zip`, zipar([{ nome: 'gabinete-base.stl', dados: base.stl }, { nome: 'gabinete-tampa.stl', dados: tampa.stl }, { nome: 'gabinete-base.scad', dados: txt.encode(base.scad) }, { nome: 'gabinete-tampa.scad', dados: txt.encode(tampa.scad) }, { nome: 'LEIA-ME.txt', dados: txt.encode(instrucoes) }]), 'application/zip');
  return (
    <section aria-label="Impressão 3D">
      <h2>Impressão 3D</h2>
      <div className="mt-2 flex flex-col gap-2">
        <button type="button" className="botao botao-principal" disabled={bloqueado} onClick={tudo}><Download size={18} aria-hidden />Baixar tudo para impressão</button>
        <button type="button" className="botao" disabled={bloqueado} onClick={() => baixar(`${nome}-base.stl`, base.stl, 'model/stl')}><Download size={18} aria-hidden />STL da base</button>
        <button type="button" className="botao" disabled={bloqueado} onClick={() => baixar(`${nome}-tampa.stl`, tampa.stl, 'model/stl')}><Download size={18} aria-hidden />STL da tampa</button>
      </div>
      {erros > 0 && <p className="mt-2">Resolva os erros do gabinete para baixar os arquivos.</p>}
      <ul className="mt-3">{MESAS.map((m) => <li key={m.nome}>{m.nome}: {cabeNaMesa(x, y, z, m) ? 'cabe' : <strong>não cabe</strong>}</li>)}</ul>
      <p className="mt-2 text-sm text-grafite">Até {Math.ceil(volume * 1.24)} g de PLA, se for maciço. Usa {g.parafusos} parafusos M3 para plástico. O pacote traz também os arquivos do OpenSCAD e os ajustes sugeridos para o fatiador.</p>
    </section>
  );
}

const MODOS: Record<Modo, string> = { fechado: 'Fechado', aberto: 'Tampa erguida', lado: 'Tampa ao lado', dentro: 'Por dentro', raiox: 'Raio X', desmontado: 'Desmontado' };
export function VistaGabinete({ r, c, placa }: { r: RespostaGabinete & { ok: true }; c: ConteudoProjeto; placa: PlacaCalculada | null }) {
  const catalogo = useCatalogo(), [cena, setCena] = useState<CenaGabinete | null>(null), [modo, setModo] = useState<Modo>('aberto'), [pecas, setPecas] = useState(true), [etiquetas, setEtiquetas] = useState(true), [girando, setGirando] = useState(false);
  // Só refaz a cena quando o gabinete ou a placa muda, com o projeto que deu origem a eles.
  const projeto = useRef(c); projeto.current = c;
  useEffect(() => { cena?.aplicar({ modo, pecas, etiquetas, animar: !semMovimento() }); }, [cena, modo, pecas, etiquetas]);
  useEffect(() => { cena?.mostrar(r.gabinete, r.base.malha, r.tampa.malha, { c: projeto.current, cat: catalogo, placa }); }, [cena, r, placa, catalogo]);
  useEffect(() => { cena?.girarSozinho(girando); }, [cena, girando]);
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <Segmentos rotulo="Vista do gabinete" opcoes={MODOS} atual={modo} aoMudar={setModo} />
        <button type="button" className="botao" disabled={!cena} onClick={() => { setPecas(true); setModo('fechado'); setTimeout(() => cena?.montar()); }}><Play size={18} aria-hidden />Animar montagem</button>
      </div>
      <Quadro3D<CenaGabinete> criar={(k) => new CenaGabinete(k)} aoAbrir={setCena} rotulo="Gabinete em 3D" arquivo={`${nomeSketch(c.nome)}-gabinete`} global="gabineteOpenLab" falhou="Os arquivos para impressão podem ser baixados mesmo assim." altura="h-[34rem]" />
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
        <span className="flex gap-2"><button type="button" className="botao" onClick={() => cena?.olhar()}>Centralizar</button><button type="button" className="botao" onClick={() => cena?.olhar(true)}>Ver de cima</button></span>
        <Marcar rotulo="Peças" valor={pecas} aoMudar={setPecas} /><Marcar rotulo="Etiquetas" valor={etiquetas} aoMudar={setEtiquetas} /><Marcar rotulo="Girar sozinho" valor={girando} aoMudar={setGirando} />
        <span className="flex flex-wrap gap-x-4 text-sm">{([['Base', COR_BASE], ['Tampa', COR_TAMPA]] as const).map(([n, cor]) => <span key={n} className="flex items-center gap-1.5"><span className="size-3.5 rounded-sm border border-borda-campo" style={{ background: cor }} aria-hidden />{n}</span>)}<span className="text-grafite">As cores são só da tela: a peça sai na cor do filamento.</span></span>
      </div>
    </div>
  );
}
