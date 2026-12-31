import { bibliotecasDoCodigo, codigoAtual, PLACA, type ConteudoProjeto } from '@openlab/core';
import { Pause, Play, RotateCcw, Smartphone, Square } from 'lucide-react';
import { lazy, Suspense, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ladosDoCarrinho } from '../carro/movimento.ts';
import { useCompilacao } from '../dados/compilacao.ts';
import { useAvisar, useCatalogo } from '../dados/contexto.tsx';
import { useFirmware } from '../dados/firmware.ts';
import type { PropsAba } from '../dados/useProjeto.ts';
import { motivoSemCompilador, PainelCompilacao } from '../partes/PainelCompilacao.tsx';
import { Segmentos } from '../partes/Quadro3D.tsx';
import { CelularBluetooth, CelularWeb } from '../simulacao/Celular.tsx';
import type { Modo } from '../simulacao/mensagens.ts';
import { MonitorSerial } from '../simulacao/MonitorSerial.tsx';
import { Peca } from '../simulacao/Pecas.tsx';
import { Sinais } from '../simulacao/Sinais.tsx';
import { useSimulacao } from '../simulacao/useSimulacao.ts';

const Pista = lazy(() => import('../simulacao/Pista.tsx'));
const Bancada3D = lazy(() => import('../simulacao/Bancada3D.tsx'));
const VELOCIDADES = [0.01, 0.1, 0.5, 1, 2, 5, 10];
const vezes = (n: number) => `${n.toLocaleString('pt-BR', { maximumFractionDigits: n < 0.1 ? 3 : n < 10 ? 2 : 0 })}×`;
const relogio = (us: number) => { const s = us / 1e6; return `${Math.floor(s / 60)}:${(s % 60).toLocaleString('pt-BR', { minimumIntegerDigits: 2, minimumFractionDigits: 1, maximumFractionDigits: 1 })}`; };
const MODOS: Record<Modo, { nome: string; explica: string; rodando: string }> = {
  comportamental: {
    nome: 'Simulação comportamental', explica: 'O Lab IoT interpreta o texto do seu programa e usa modelos próprios no lugar das bibliotecas. Funciona em todas as placas, sem compilar.',
    rodando: 'Simulação comportamental: o texto do programa está sendo interpretado. Não é o firmware em execução.',
  },
  firmware: {
    nome: 'Execução do firmware', explica: 'O programa é compilado e o arquivo gravável roda, instrução por instrução, em um ATmega328P emulado. As peças em volta são modelos.',
    rodando: 'Execução do firmware: o programa compilado está rodando em um ATmega328P emulado. As peças em volta são modelos.',
  },
};
/** Tudo o que muda a simulação. O nome e os textos do projeto ficam de fora. */
const chaveDe = (c: ConteudoProjeto, arquivos: unknown) => JSON.stringify([c.placaId, c.itens, c.ligacoes, arquivos]);

export function AbaSimulacao({ conteudo, alterar, desfazer }: PropsAba) {
  const catalogo = useCatalogo();
  const s = useSimulacao(), { estado, consultar } = useFirmware();
  const { arquivos } = useMemo(() => codigoAtual(conteudo, catalogo), [conteudo, catalogo]);
  const compilacao = useCompilacao(conteudo.placaId, arquivos);
  const placa = catalogo.placas.find((p) => p.id === conteudo.placaId);
  const [modo, setModo] = useState<Modo>('comportamental');
  const [velocidade, setVelocidade] = useState(1);
  const [janela, setJanela] = useState(2_000_000);
  const [ver3d, setVer3d] = useState(true), [cenario, setCenario] = useState<'pista' | 'montagem'>('pista'), avisar = useAvisar();
  const usado = useRef({ chave: '', modo });
  const chave = useMemo(() => chaveDe(conteudo, arquivos), [conteudo, arquivos]);

  if (!placa) return <><h2 className="text-xl">Escolha a placa para simular</h2><p className="mt-1">A simulação usa a placa, as ligações e o código do projeto.</p><p className="mt-3"><Link className="link" to="../componentes" relative="path">Ir para Componentes</Link></p></>;

  // O celular aparece quando o programa serve uma página ou quando há um módulo Bluetooth.
  const serve = arquivos.some((a) => /^[ \t]*#include\s*<WebServer\.h>/m.test(a.texto)), bluetooth = conteudo.itens.find((i) => i.componenteId === 'hc-05');
  const comCelular = serve || !!bluetooth, naPista = comCelular && ladosDoCarrinho(conteudo, catalogo) !== null;
  const podeServir = !comCelular && !conteudo.codigo.manual && !conteudo.logica.pagina && placa.semFio.some((x) => x.startsWith('Wi-Fi'))
    && conteudo.itens.some((i) => catalogo.componentes.find((x) => x.id === i.componenteId)?.codigo?.comandos.length && !conteudo.logica.regras.some((r) => r.acao.item === i.id));
  const recebido = s.retrato?.pecas.find((p) => p.itemId === bluetooth?.id)?.estado;

  const temAvr = placa.fqbn.startsWith('arduino:avr:');
  const semFirmware = temAvr ? motivoSemCompilador(estado, placa.id) : `O Lab IoT executa firmware só do Arduino Uno e do Nano. Para a ${placa.nome}, use a simulação comportamental.`;
  const ativa = s.situacao === 'rodando' || s.situacao === 'pausada' || s.situacao === 'abrindo';
  const mudou = s.situacao !== 'parada' && usado.current.chave !== chave;
  const modoAtivo = MODOS[usado.current.modo];

  async function iniciar() {
    s.parar();
    let hex: string | null = null;
    if (modo === 'firmware') {
      const r = await compilacao.compilar();
      if (!r?.ok || r.binario?.formato !== 'hex') return;
      hex = r.binario.dados;
    }
    usado.current = { chave, modo };
    s.iniciar(conteudo, catalogo, arquivos, hex, velocidade, janela);
  }
  function trocarModo(m: Modo) { if (m === modo) return; s.parar(); setModo(m); }

  const nomeDe = (id: string) => catalogo.componentes.find((c) => c.id === conteudo.itens.find((i) => i.id === id)?.componenteId)?.nome ?? '';
  const daPlaca = s.grupos.find((g) => g.itemId === PLACA);
  const pecas = conteudo.itens.map((i) => ({ item: i, retrato: s.retrato?.pecas.find((p) => p.itemId === i.id), controles: s.grupos.find((g) => g.itemId === i.id)?.controles ?? [] })).filter((p) => p.controles.length || p.retrato?.estado);

  return (
    <div className="space-y-6">
      <fieldset disabled={compilacao.tarefa !== null}>
        <legend className="sr-only">Modo da simulação</legend>
        <div className="grid gap-3 md:grid-cols-2">
          {(Object.keys(MODOS) as Modo[]).map((m) => {
            const motivo = m === 'firmware' ? semFirmware : null;
            return (
              <label key={m} className={`flex gap-3 rounded border p-4 ${modo === m ? 'border-mascara bg-caixa ring-1 ring-mascara' : 'border-linha'} ${motivo ? '' : 'cursor-pointer'}`}>
                <input type="radio" name="modo" className="mt-1 size-4 accent-mascara" checked={modo === m} disabled={!!motivo} onChange={() => trocarModo(m)} />
                <span><strong className="font-medium">{MODOS[m].nome}</strong><span className="block">{MODOS[m].explica}</span>{motivo && <span className="mt-1 block text-grafite">{motivo}</span>}</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="flex flex-wrap items-center gap-3">
        {s.situacao === 'rodando' ? <button type="button" className="botao" onClick={() => s.rodar(false)}><Pause size={18} aria-hidden />Pausar</button>
          : s.situacao === 'pausada' ? <button type="button" className="botao botao-principal" disabled={mudou} onClick={() => s.rodar(true)}><Play size={18} aria-hidden />Continuar</button>
          : <button type="button" className="botao botao-principal" disabled={s.situacao === 'abrindo' || compilacao.tarefa !== null} onClick={() => void iniciar()}><Play size={18} aria-hidden />{modo === 'firmware' && !compilacao.resultado?.ok ? 'Compilar e iniciar' : 'Iniciar'}</button>}
        {ativa && <><button type="button" className="botao" onClick={() => void iniciar()}><RotateCcw size={18} aria-hidden />Reiniciar</button><button type="button" className="botao" onClick={s.parar}><Square size={18} aria-hidden />Parar</button></>}
        <label className="flex items-center gap-2">Velocidade<select aria-label="Velocidade" className="campo w-auto" value={velocidade} onChange={(e) => { const n = Number(e.target.value); setVelocidade(n); s.enviar({ tipo: 'velocidade', velocidade: n }); }}>{VELOCIDADES.map((n) => <option key={n} value={n}>{vezes(n)}</option>)}</select></label>
        {ativa && s.retrato && <span className="serigrafia" data-tempo={Math.round(s.retrato.us)}>Tempo simulado {relogio(s.retrato.us)}</span>}
        {s.situacao === 'rodando' && s.ritmo < velocidade * 0.85 && <span role="note">Este computador alcança {vezes(s.ritmo)}. O tempo simulado continua exato.</span>}
      </div>

      {modo === 'firmware' && (compilacao.tarefa || compilacao.erro || !compilacao.resultado?.ok) && <PainelCompilacao c={compilacao} estado={estado} placaId={placa.id} bibliotecas={bibliotecasDoCodigo(arquivos).filter((b) => b.conhecida).map((b) => b.nome)} aoInstalar={consultar} />}
      {ativa && <p data-modo={usado.current.modo} className="rounded bg-acao px-4 py-2 font-medium text-white">{modoAtivo.rodando}</p>}
      {mudou && <div role="alert" className="flex flex-wrap items-center gap-3 rounded border border-erro bg-caixa p-3"><span className="min-w-56 flex-1">O projeto mudou depois do início. O que aparece abaixo é da versão anterior.</span><button type="button" className="botao" onClick={() => void iniciar()}>Reiniciar com a versão atual</button></div>}
      {s.erro && <div role="alert" className="rounded border border-erro bg-caixa p-3"><strong className="text-erro">{s.retrato ? 'O programa parou.' : 'O programa não iniciou.'}</strong> {s.erro.linha ? `${s.erro.arquivo ? `${s.erro.arquivo}, ` : ''}linha ${s.erro.linha}: ` : ''}{s.erro.mensagem} <Link className="link" to="../codigo" relative="path">Abrir o código</Link></div>}
      {s.retrato && s.retrato.avisos.length > 0 && <section aria-label="Avisos da simulação" className="aviso"><h2>Avisos da simulação</h2><ul className="mt-1 list-disc pl-5">{s.retrato.avisos.map((a) => <li key={a}>{a}</li>)}</ul></section>}
      {s.semModelo.length > 0 && ativa && <p>Sem modelo de simulação: {s.semModelo.join(', ')}. Estas peças ficam no circuito, mas não reagem.</p>}

      {podeServir && <div className="flex flex-wrap items-center gap-3 rounded border border-linha bg-caixa p-3">
        <span className="min-w-56 flex-1">Esta placa tem Wi-Fi. Ela pode servir uma página para comandar pelo celular as peças que não têm regra.</span>
        <button type="button" className="botao" onClick={() => { s.parar(); alterar((x) => ({ ...x, logica: { ...x.logica, pagina: { rede: 'LabIoT' } } })); avisar({ texto: 'Página de controle incluída no código', acao: { rotulo: 'Desfazer', executar: desfazer } }); }}><Smartphone size={18} aria-hidden />Controlar pelo celular</button>
      </div>}
      <div className={comCelular ? 'grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]' : ''}>
      <section aria-label="Montagem em 3D" className="min-w-0">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">{naPista ? <Segmentos rotulo="Cenário em 3D" opcoes={{ pista: 'Pista', montagem: 'Montagem' }} atual={cenario} aoMudar={setCenario} /> : <h2>Montagem</h2>}<button type="button" className="botao" aria-expanded={ver3d} onClick={() => setVer3d(!ver3d)}>{ver3d ? 'Ocultar o 3D' : 'Mostrar o 3D'}</button></div>
        {ver3d && <Suspense fallback={<p role="status" className="grid h-[30rem] place-items-center rounded border border-linha bg-manta">Montando em 3D…</p>}>{naPista && cenario === 'pista' ? <Pista conteudo={conteudo} retrato={mudou ? null : s.retrato} situacao={s.situacao} /> : <Bancada3D conteudo={conteudo} retrato={mudou ? null : s.retrato} grupos={s.grupos} situacao={s.situacao} />}</Suspense>}
      </section>
      {serve ? <CelularWeb web={s.web} situacao={s.situacao} pedir={s.pedirWeb} /> : bluetooth && <CelularBluetooth conteudo={conteudo} itemId={bluetooth.id} ativo={ativa} recebido={recebido?.tipo === 'texto' ? recebido.texto : ''} enviar={(t) => s.definir(bluetooth.id, 'enviar', t)} />}
      </div>

      {!s.retrato && !s.erro && <p className="text-grafite">{conteudo.itens.length === 0 ? 'O projeto ainda não tem peças. A simulação mostra só a placa e a serial.' : 'Ao iniciar, aparecem aqui as peças do projeto, com os valores dos sensores para você alterar.'}</p>}
      {s.retrato && <>
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_26rem]">
          <section aria-label="Peças">
            <h2>Peças</h2>
            {pecas.length === 0 && !daPlaca && <p className="mt-1">Nenhuma peça com estado ou ajuste para mostrar.</p>}
            <ul className="mt-2 grid gap-3 md:grid-cols-2">
              {pecas.map(({ item, retrato, controles }) => <Peca key={item.id} titulo={item.ref} nome={nomeDe(item.id)} retrato={retrato} controles={controles} definir={(id, valor) => s.definir(item.id, id, valor)} />)}
              {daPlaca && <Peca titulo="Placa" nome={placa.nome} retrato={undefined} controles={daPlaca.controles} definir={(id, valor) => s.definir(PLACA, id, valor)} />}
            </ul>
          </section>
          <div className="space-y-6">
            <MonitorSerial texto={s.serial} vazio="O programa ainda não enviou mensagens." aoLimpar={s.limparSerial} aoEnviar={ativa ? (t) => s.enviar({ tipo: 'serial', texto: t }) : null} />
            {s.publicacoes.length > 0 && <section aria-label="Publicações MQTT"><h2>Publicações MQTT</h2><p className="text-sm text-grafite">Rede simulada: nada sai deste computador.</p><ul className="mt-1 max-h-48 divide-y divide-linha overflow-y-auto border-y border-linha">{s.publicacoes.slice(-50).reverse().map((p, i) => <li key={`${p.us}-${i}`} className="py-1 break-words"><strong className="font-medium">{p.topico}</strong> {p.mensagem} <span className="text-sm text-grafite">{relogio(p.us)}</span></li>)}</ul></section>}
          </div>
        </div>
        <Sinais retrato={s.retrato} tensao={placa.tensaoLogica} janelaUs={janela} aoMudarJanela={(us) => { setJanela(us); s.enviar({ tipo: 'janela', us }); }} />
      </>}
      <details><summary className="min-h-9 font-medium">O que a simulação não mostra</summary><p className="mt-1 max-w-prose">Capacitores, ruído, mau contato, aquecimento e o erro do conversor analógico dos ESP32 não são simulados. Na simulação comportamental, as bibliotecas falam direto com os modelos das peças: a troca de dados em I2C, SPI e serial não aparece nos sinais. Um projeto que funciona aqui ainda precisa ser conferido em Verificação e testado na bancada.</p></details>
    </div>
  );
}
