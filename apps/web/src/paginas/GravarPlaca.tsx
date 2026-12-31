import { DEMO } from '../dados/edicao.ts';
import { bibliotecasDoCodigo, codigoAtual, nomeSketch, type ConteudoProjeto } from '@openlab/core';
import { Download, Plug, RefreshCw, Unplug, Usb } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { mensagem } from '../dados/api.ts';
import { baixar } from '../dados/arquivos.ts';
import type { Compilacao } from '../dados/compilacao.ts';
import { useCatalogo } from '../dados/contexto.tsx';
import { firmware, type EstadoFirmware, type PortaSerial } from '../dados/firmware.ts';
import { escolherPorta, gravarPeloNavegador, MonitorPorta, motivoSemWebSerial, type PortaWeb } from '../dados/webSerial.ts';
import { motivoSemCompilador, PainelCompilacao } from '../partes/PainelCompilacao.tsx';
import { MonitorSerial } from '../simulacao/MonitorSerial.tsx';

const TAXAS = [9600, 19200, 38400, 57600, 115200, 230400];
type Fim = { ok: boolean; texto: string };

export function GravarPlaca({ conteudo, c, estado, consultar }: { conteudo: ConteudoProjeto; c: Compilacao; estado: EstadoFirmware | null; consultar: () => void }) {
  const catalogo = useCatalogo();
  const atual = useMemo(() => codigoAtual(conteudo, catalogo), [conteudo, catalogo]);
  const placa = catalogo.placas.find((p) => p.id === conteudo.placaId) ?? null;
  const semCompilador = motivoSemCompilador(estado, conteudo.placaId), semSerial = motivoSemWebSerial();
  const binario = c.resultado?.ok ? c.resultado.binario : null, uf2 = binario?.formato === 'uf2';
  const [ocupada, setOcupada] = useState(false);
  const taxa = Number(/\bSerial\s*\.\s*begin\s*\(\s*(\d+)/.exec(atual.arquivos.map((a) => a.texto).join('\n'))?.[1] ?? 115200);

  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <div className="space-y-7">
        <p>{placa ? <>Placa do projeto: <strong>{placa.nome}</strong>. {DEMO ? 'Depois de gravar pelo Arduino IDE, acompanhe a placa no monitor serial.' : `Será gravado o programa atual${atual.origem === 'manual' ? ', com as suas edições' : ''}.`}</> : 'Escolha a placa do projeto em Componentes.'}</p>
        <PainelCompilacao c={c} estado={estado} placaId={conteudo.placaId} bibliotecas={bibliotecasDoCodigo(atual.arquivos).filter((b) => b.conhecida).map((b) => b.nome)} aoInstalar={consultar} />
        {placa && !semCompilador && estado?.ativo && <>
          {estado.local && <PelaUsb c={c} placaId={placa.id} trava={ocupada} />}
          {!uf2 && !placa.fqbn.startsWith('rp2040:') && <PeloNavegador {...{ c, placa, semSerial, ocupada, setOcupada }} />}
          {binario && <section aria-label="Arquivos"><h2>Arquivos do programa compilado</h2>
            {uf2 && <p className="mt-1">Segure BOOTSEL, ligue a placa na USB e copie o arquivo para a unidade que aparecer.</p>}
            <div className="mt-2 flex flex-wrap gap-2">{(binario.formato === 'esp' ? binario.partes.map((p) => ({ nome: `0x${p.endereco.toString(16)}.bin`, dados: p.dados, b64: true })) : [{ nome: binario.formato, dados: binario.dados, b64: binario.formato === 'uf2' }]).map((p) => (
              <button key={p.nome} type="button" className="botao" onClick={() => baixar(`${nomeSketch(conteudo.nome)}${p.nome.startsWith('0x') ? '-' : '.'}${p.nome}`, p.b64 ? Uint8Array.from(atob(p.dados), (x) => x.charCodeAt(0)) : p.dados, 'application/octet-stream')}><Download size={18} aria-hidden />{p.nome.startsWith('0x') ? `Baixar ${p.nome}` : `Baixar .${p.nome}`}</button>))}</div>
            {binario.formato === 'esp' && <p className="mt-1 text-sm text-grafite">O número de cada arquivo é o endereço em que ele é gravado.</p>}
          </section>}
        </>}
      </div>
      <MonitorDaPlaca semSerial={semSerial} taxaInicial={TAXAS.includes(taxa) ? taxa : 115200} trava={ocupada || c.tarefa === 'gravar'} />
    </div>
  );
}

function Final({ fim }: { fim: Fim | null }) { return fim && <p role={fim.ok ? 'status' : 'alert'} className={`mt-2 ${fim.ok ? 'font-medium' : 'text-fio-positivo'}`}>{fim.texto}</p>; }

function PelaUsb({ c, placaId, trava }: { c: Compilacao; placaId: string; trava: boolean }) {
  const [portas, setPortas] = useState<PortaSerial[] | null>(null);
  const [porta, setPorta] = useState('');
  const [erro, setErro] = useState('');
  const [fim, setFim] = useState<Fim | null>(null);
  const procurar = useCallback(async () => {
    setErro(''); setPortas(null);
    try { const l = await firmware.portas(); setPortas(l); setPorta((p) => (l.some((x) => x.porta === p) ? p : (l.find((x) => x.placa) ?? l[0])?.porta ?? '')); }
    catch (e) { setErro(mensagem(e)); setPortas([]); }
  }, []);
  useEffect(() => { void procurar(); }, [procurar]);
  async function gravar() {
    setFim(null);
    const r = await c.gravar(porta);
    if (r) setFim(r.ok ? { ok: true, texto: `Programa gravado em ${porta}.` } : { ok: false, texto: 'Nada foi gravado: o programa não compilou.' });
  }
  return (
    <section aria-label="Gravar pela USB deste computador">
      <h2>Gravar pela USB deste computador</h2>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {portas === null ? <span role="status">Procurando portas…</span> : portas.length === 0 ? <span>Nenhuma placa encontrada. Ligue o cabo USB e procure de novo.</span>
          : <select className="campo w-auto max-w-full" aria-label="Porta serial" value={porta} onChange={(e) => setPorta(e.target.value)}>{portas.map((p) => <option key={p.porta} value={p.porta}>{p.porta}{p.placa ? `, ${p.placa}` : p.nome && p.nome !== p.porta ? `, ${p.nome}` : ''}</option>)}</select>}
        <button type="button" className="botao-icone" title="Procurar portas" aria-label="Procurar portas" disabled={portas === null} onClick={() => void procurar()}><RefreshCw size={18} /></button>
        <button type="button" className="botao botao-principal" disabled={!porta || !!c.tarefa || trava || !placaId} onClick={() => void gravar()}><Usb size={18} aria-hidden />Gravar na placa</button>
      </div>
      {erro && <p role="alert" className="mt-2 text-fio-positivo">{erro}</p>}
      {!c.tarefa && <Final fim={c.erro ? null : fim} />}
    </section>
  );
}

function PeloNavegador({ c, placa, semSerial, ocupada, setOcupada }: { c: Compilacao; placa: NonNullable<ReturnType<typeof useCatalogo>['placas'][number]>; semSerial: string | null; ocupada: boolean; setOcupada: (v: boolean) => void }) {
  const [andamento, setAndamento] = useState(0);
  const [registro, setRegistro] = useState('');
  const [fim, setFim] = useState<Fim | null>(null);
  const binario = c.resultado?.ok ? c.resultado.binario : null;
  async function gravar() {
    if (!binario) return;
    setFim(null); setRegistro(''); setAndamento(0);
    let porta: PortaWeb | null;
    try { porta = await escolherPorta(); } catch (e) { setFim({ ok: false, texto: mensagem(e) }); return; }
    if (!porta) return;
    setOcupada(true);
    try { await gravarPeloNavegador(porta, placa, binario, { texto: (t) => setRegistro((s) => (s + t).slice(-20_000)), progresso: setAndamento }); setFim({ ok: true, texto: 'Programa gravado e conferido.' }); }
    catch (e) { setFim({ ok: false, texto: mensagem(e) }); }
    finally { setOcupada(false); }
  }
  return (
    <section aria-label="Gravar pelo navegador">
      <h2>Gravar pelo navegador</h2>
      {semSerial ? <p className="mt-1">{semSerial}</p> : <>
        <p className="mt-1">Serve para uma placa ligada neste computador, mesmo que o servidor do lab_IoT esteja em outro.{!binario && ' Compile o programa primeiro.'}</p>
        <button type="button" className="botao mt-2" disabled={!binario || ocupada || !!c.tarefa} onClick={() => void gravar()}><Plug size={18} aria-hidden />Escolher porta e gravar</button>
        {ocupada && <div className="mt-2"><progress className="h-3 w-full accent-mascara" max={1} value={andamento} aria-label="Progresso da gravação" /><p>{Math.round(andamento * 100)} %. Não retire o cabo.</p></div>}
        <Final fim={fim} />
        {registro && <details className="mt-2"><summary className="min-h-9 font-medium">Registro da gravação</summary><pre className="max-h-48 overflow-auto rounded border border-linha bg-white p-2 text-xs whitespace-pre-wrap">{registro}</pre></details>}
      </>}
    </section>
  );
}

function MonitorDaPlaca({ semSerial, taxaInicial, trava }: { semSerial: string | null; taxaInicial: number; trava: boolean }) {
  const [taxa, setTaxa] = useState(taxaInicial);
  const [texto, setTexto] = useState('');
  const [aberto, setAberto] = useState(false);
  const [erro, setErro] = useState('');
  const monitor = useRef<MonitorPorta | null>(null);
  const fechar = useCallback(async () => { const m = monitor.current; monitor.current = null; setAberto(false); await m?.fechar(); }, []);
  useEffect(() => () => { void monitor.current?.fechar(); }, []);
  if (semSerial) return <section aria-label="Monitor serial da placa"><h2>Monitor serial da placa</h2><p className="mt-1">{semSerial}</p></section>;
  async function abrir() {
    setErro('');
    try {
      const porta = await escolherPorta();
      if (!porta) return;
      const m = new MonitorPorta(porta);
      await m.abrir(taxa, (t) => setTexto((s) => (s + t).slice(-60_000)), () => { setErro('A placa foi desconectada.'); void fechar(); });
      monitor.current = m; setAberto(true);
    } catch (e) { setErro(mensagem(e)); }
  }
  return (
    <div>
      <MonitorSerial titulo="Monitor serial da placa" texto={texto} vazio={aberto ? 'Aguardando mensagens da placa.' : 'Conecte para ver as mensagens da placa real.'} aoLimpar={() => setTexto('')}
        aoEnviar={aberto ? (t) => void monitor.current?.enviar(t).catch((e) => setErro(mensagem(e))) : null}>
        <select className="campo w-auto" aria-label="Velocidade da serial" value={taxa} disabled={aberto} onChange={(e) => setTaxa(Number(e.target.value))}>{TAXAS.map((t) => <option key={t} value={t}>{t} bauds</option>)}</select>
        {aberto ? <button type="button" className="botao" onClick={() => void fechar()}><Unplug size={18} aria-hidden />Desconectar</button> : <button type="button" className="botao" disabled={trava} onClick={() => void abrir()}><Plug size={18} aria-hidden />Conectar</button>}
      </MonitorSerial>
      {erro && <p role="alert" className="mt-2 text-fio-positivo">{erro}</p>}
      {aberto && <p className="mt-2 text-sm text-grafite">Desconecte antes de gravar: só um programa por vez usa a porta.</p>}
    </div>
  );
}
