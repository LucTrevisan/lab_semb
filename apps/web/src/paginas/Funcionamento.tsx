import { descreverRegra, NOME_OPERADOR, operadoresDe, problemaDaRegra, type Componente, type Condicao, type ItemProjeto, type Logica, type Operador, type Regra } from '@openlab/core';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useCatalogo } from '../dados/contexto.tsx';
import { novoId } from '../dados/ids.ts';
import type { PropsAba } from '../dados/useProjeto.ts';

type Codigo = NonNullable<Componente['codigo']>;
interface Peca { item: ItemProjeto; comp: Componente; cod: Codigo }
const LIMITE_INICIAL: Record<string, number> = { temperatura: 30, umidade: 40, distancia: 20, luz: 30 };

export function Funcionamento({ conteudo, alterar }: PropsAba) {
  const { componentes, placas } = useCatalogo();
  const { logica } = conteudo;
  const pecas = conteudo.itens.flatMap((item): Peca[] => { const comp = componentes.find((c) => c.id === item.componenteId); return comp?.codigo ? [{ item, comp, cod: comp.codigo }] : []; });
  const sensores = pecas.filter((p) => p.cod.leituras.length), atuadores = pecas.filter((p) => p.cod.comandos.length);
  const mudar = (f: (l: Logica) => Logica, grupo?: string) => alterar((c) => ({ ...c, logica: f(c.logica) }), grupo);
  const placa = placas.find((p) => p.id === conteudo.placaId);
  const wifi = placa?.semFio.some((s) => s.startsWith('Wi-Fi')) ?? false;

  const condicaoInicial = (p: Peca): Condicao => { const l = p.cod.leituras[0]!; return { item: p.item.id, leitura: l.id, op: operadoresDe(l.tipo, false)[0]!, valor: l.tipo === 'caractere' ? 65 : LIMITE_INICIAL[l.id] ?? 0 }; };
  const acaoInicial = (p: Peca): Regra['acao'] => { const k = p.cod.comandos[0]!; return { item: p.item.id, comando: k.id, argumento: k.argumento?.padrao ?? '' }; };
  const trocar = (id: string, f: (r: Regra) => Regra, grupo?: string) => mudar((l) => ({ ...l, regras: l.regras.map((r) => (r.id === id ? f(r) : r)) }), grupo);
  const mover = (i: number, d: -1 | 1) => mudar((l) => { const regras = [...l.regras]; [regras[i], regras[i + d]] = [regras[i + d]!, regras[i]!]; return { ...l, regras }; });

  return (
    <div className="max-w-5xl space-y-8">
      <section aria-label="Regras">
        <h2>Regras</h2>
        <p className="max-w-prose text-grafite">Para cada atuador vale a primeira regra atendida, de cima para baixo. Se nenhuma for atendida, ele desliga. O servo volta a 0°.</p>
        {sensores.length === 0 || atuadores.length === 0
          ? <p className="mt-3">Uma regra precisa de um sensor ou botão e de um atuador, como LED ou relé. {sensores.length === 0 ? 'Falta algo para medir.' : 'Falta algo para acionar.'} <Link className="link" to="../componentes" relative="path">Adicionar componentes</Link></p>
          : <>
            <ol className="mt-3 divide-y divide-linha border-y border-linha">
              {logica.regras.map((r, i) => {
                const problema = problemaDaRegra(conteudo, componentes, r);
                const alvo = atuadores.find((p) => p.item.id === r.acao.item);
                const comando = alvo?.cod.comandos.find((k) => k.id === r.acao.comando);
                return (
                  <li key={r.id} aria-label={`Regra ${i + 1}: ${descreverRegra(conteudo, componentes, r)}`} className="flex gap-3 py-3">
                    <div className="flex-1 space-y-2">
                      {r.condicoes.map((k, j) => (
                        <CampoCondicao key={j} prefixo={j ? 'e' : 'Se'} rotulo={`regra ${i + 1}, condição ${j + 1}`} {...{ sensores }} condicao={k}
                          inicial={condicaoInicial} aoMudar={(nova, grupo) => trocar(r.id, (x) => ({ ...x, condicoes: x.condicoes.map((y, n) => (n === j ? nova : y)) }), grupo ? `${r.id}-${j}` : undefined)}
                          aoRemover={r.condicoes.length > 1 ? () => trocar(r.id, (x) => ({ ...x, condicoes: x.condicoes.filter((_, n) => n !== j) })) : undefined} />
                      ))}
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="w-10 font-medium">então</span>
                        <select aria-label={`Atuador da regra ${i + 1}`} className="campo w-auto" value={r.acao.item} onChange={(e) => trocar(r.id, (x) => ({ ...x, acao: acaoInicial(atuadores.find((p) => p.item.id === e.target.value)!) }))}>
                          {!alvo && <option value={r.acao.item}>?</option>}{atuadores.map((p) => <option key={p.item.id} value={p.item.id}>{p.item.ref}, {p.comp.nome}</option>)}
                        </select>
                        <select aria-label={`Comando da regra ${i + 1}`} className="campo w-auto" value={r.acao.comando} onChange={(e) => trocar(r.id, (x) => ({ ...x, acao: { ...x.acao, comando: e.target.value, argumento: alvo?.cod.comandos.find((k) => k.id === e.target.value)?.argumento?.padrao ?? '' } }))}>
                          {alvo?.cod.comandos.map((k) => <option key={k.id} value={k.id}>{k.nome.toLowerCase()}</option>)}
                        </select>
                        {comando?.argumento?.tipo === 'opcao' && <select aria-label={`${comando.argumento.nome} da regra ${i + 1}`} className="campo w-auto" value={r.acao.argumento} onChange={(e) => trocar(r.id, (x) => ({ ...x, acao: { ...x.acao, argumento: e.target.value } }))}>{Object.keys(comando.argumento.opcoes).map((o) => <option key={o}>{o}</option>)}</select>}
                        {comando?.argumento?.tipo === 'numero' && <label className="flex items-center gap-1">{comando.argumento.nome}<CampoNumero className="w-24" rotulo={`${comando.argumento.nome} da regra ${i + 1}`} valor={Number(r.acao.argumento)} min={comando.argumento.min} max={comando.argumento.max} aoMudar={(v) => trocar(r.id, (x) => ({ ...x, acao: { ...x.acao, argumento: String(v) } }), `${r.id}-arg`)} />{comando.argumento.unidade}</label>}
                        {r.condicoes.length < 4 && <button type="button" className="botao" aria-label={`Incluir condição na regra ${i + 1}`} onClick={() => trocar(r.id, (x) => ({ ...x, condicoes: [...x.condicoes, condicaoInicial(sensores[0]!)] }))}><Plus size={16} aria-hidden />Condição</button>}
                      </div>
                      {problema && <p role="alert" className="text-erro">{problema} Corrija ou remova a regra.</p>}
                    </div>
                    <div className="flex flex-col sm:flex-row">
                      <button type="button" className="botao-icone disabled:opacity-40" title="Subir" aria-label={`Subir regra ${i + 1}`} disabled={i === 0} onClick={() => mover(i, -1)}><ArrowUp size={18} /></button>
                      <button type="button" className="botao-icone disabled:opacity-40" title="Descer" aria-label={`Descer regra ${i + 1}`} disabled={i === logica.regras.length - 1} onClick={() => mover(i, 1)}><ArrowDown size={18} /></button>
                      <button type="button" className="botao-icone" title="Remover" aria-label={`Remover regra ${i + 1}`} onClick={() => mudar((l) => ({ ...l, regras: l.regras.filter((x) => x.id !== r.id) }))}><Trash2 size={18} /></button>
                    </div>
                  </li>
                );
              })}
            </ol>
            <button type="button" className="botao botao-principal mt-3" disabled={logica.regras.length >= 100} onClick={() => mudar((l) => ({ ...l, regras: [...l.regras, { id: novoId(), condicoes: [condicaoInicial(sensores[0]!)], acao: acaoInicial(atuadores[0]!) }] }))}><Plus size={18} aria-hidden />Nova regra</button>
          </>}
      </section>

      <section aria-label="Leituras">
        <h2>Leituras</h2>
        <label className="mt-2 flex flex-wrap items-center gap-2">Ler os sensores a cada <CampoNumero className="w-28" rotulo="Intervalo entre leituras" valor={logica.intervaloMs / 1000} min={0.05} max={3600} aoMudar={(v) => mudar((l) => ({ ...l, intervaloMs: Math.round(v * 1000) }), 'intervalo')} /> segundos</label>
        <p className="mt-1 max-w-prose text-grafite">Os valores saem no monitor serial e no display, se houver um. Botões e sensores de presença ou de linha são lidos continuamente.</p>
      </section>

      <section aria-label="Controle pelo celular">
        <h2>Controle pelo celular</h2>
        <label className="mt-2 flex min-h-10 w-max max-w-full items-center gap-2"><input type="checkbox" className="size-5 accent-mascara" disabled={!wifi && !logica.pagina} checked={logica.pagina !== null} onChange={(e) => mudar((l) => ({ ...l, pagina: e.target.checked ? { rede: 'LabIoT' } : null }))} />Servir uma página de controle pela placa</label>
        {!wifi && <p className="text-grafite">{placa ? `${placa.nome} não tem Wi-Fi.` : 'Escolha uma placa com Wi-Fi.'}</p>}
        {logica.pagina && <>
          <div className="mt-2 max-w-sm"><CampoTexto nome="Nome da rede criada pela placa" exemplo="LabIoT" valor={logica.pagina.rede} regra={/^[A-Za-z0-9][A-Za-z0-9 _-]{0,31}$/} erro="Use letras sem acento, números, espaço, _ e -" aoMudar={(rede) => mudar((l) => ({ ...l, pagina: { rede } }), 'pagina')} /></div>
          <p className="mt-2 max-w-prose text-grafite">A página comanda os atuadores que não têm regra e mostra as leituras. A senha da rede fica em segredos.h. Veja funcionando na etapa <Link className="link" to="../simulacao" relative="path">Simulação</Link>.</p>
        </>}
      </section>

      <section aria-label="MQTT">
        <h2>Envio por MQTT</h2>
        <label className="mt-2 flex min-h-10 w-max max-w-full items-center gap-2"><input type="checkbox" className="size-5 accent-mascara" disabled={!wifi && !logica.mqtt} checked={logica.mqtt !== null} onChange={(e) => mudar((l) => ({ ...l, mqtt: e.target.checked ? { servidor: '', porta: 1883, topico: 'openlab/projeto' } : null }))} />Publicar as leituras em um servidor MQTT</label>
        {!wifi && <p className="text-grafite">{placa ? `${placa.nome} não tem Wi-Fi.` : 'Escolha uma placa com Wi-Fi.'}</p>}
        {logica.mqtt && <>
          <div className="mt-2 grid max-w-3xl gap-3 sm:grid-cols-[2fr_1fr_2fr]">
            <CampoTexto nome="Servidor" exemplo="192.168.0.10" valor={logica.mqtt.servidor} regra={/^[A-Za-z0-9.:-]{0,200}$/} erro="Use só o endereço, sem http://" aoMudar={(servidor) => mudar((l) => ({ ...l, mqtt: l.mqtt && { ...l.mqtt, servidor } }), 'mqtt-s')} />
            <label className="font-medium">Porta<CampoNumero className="mt-1 w-full font-normal" rotulo="Porta" valor={logica.mqtt.porta} min={1} max={65535} inteiro aoMudar={(porta) => mudar((l) => ({ ...l, mqtt: l.mqtt && { ...l.mqtt, porta } }), 'mqtt-p')} /></label>
            <CampoTexto nome="Tópico" exemplo="openlab/sala1" valor={logica.mqtt.topico} regra={/^[A-Za-z0-9_/-]{1,100}$/} erro="Use letras sem acento, números, _, - e /" aoMudar={(topico) => mudar((l) => ({ ...l, mqtt: l.mqtt && { ...l.mqtt, topico } }), 'mqtt-t')} />
          </div>
          <p className="mt-2 max-w-prose text-grafite">Preencha a rede e a senha do Wi-Fi em segredos.h depois de baixar o código, para que não fiquem gravadas no projeto.</p>
        </>}
      </section>
    </div>
  );
}

function CampoCondicao({ prefixo, rotulo, sensores, condicao: k, inicial, aoMudar, aoRemover }: {
  prefixo: string; rotulo: string; sensores: Peca[]; condicao: Condicao; inicial: (p: Peca) => Condicao; aoMudar: (k: Condicao, grupo?: boolean) => void; aoRemover?: () => void;
}) {
  const p = sensores.find((x) => x.item.id === k.item);
  const l = p?.cod.leituras.find((x) => x.id === k.leitura);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-10 font-medium">{prefixo}</span>
      <select aria-label={`Leitura da ${rotulo}`} className="campo w-auto" value={`${k.item} ${k.leitura}`} onChange={(e) => {
        const [item, leitura] = e.target.value.split(' ') as [string, string];
        const alvo = sensores.find((x) => x.item.id === item)!;
        aoMudar(inicial({ ...alvo, cod: { ...alvo.cod, leituras: alvo.cod.leituras.filter((x) => x.id === leitura) } }));
      }}>
        {!l && <option value={`${k.item} ${k.leitura}`}>?</option>}
        {sensores.flatMap((x) => x.cod.leituras.map((y) => <option key={x.item.id + y.id} value={`${x.item.id} ${y.id}`}>{y.nome} ({x.item.ref})</option>))}
      </select>
      {l && <select aria-label={`Comparação da ${rotulo}`} className="campo w-auto" value={k.op} onChange={(e) => aoMudar({ ...k, op: e.target.value as Operador })}>{operadoresDe(l.tipo, !!p?.cod.ok).map((o) => <option key={o} value={o}>{NOME_OPERADOR[o]}</option>)}</select>}
      {(k.op === 'maior' || k.op === 'menor') && <><CampoNumero className="w-28" rotulo={`Valor da ${rotulo}`} valor={k.valor} min={-1e9} max={1e9} aoMudar={(valor) => aoMudar({ ...k, valor }, true)} />{l?.unidade}</>}
      {k.op === 'igual' && <input aria-label={`Caractere da ${rotulo}`} className="campo w-14 text-center" value={String.fromCharCode(k.valor)} onFocus={(e) => e.target.select()} onChange={(e) => { const c = e.target.value.trim().at(-1); if (c && /[!-~]/.test(c)) aoMudar({ ...k, valor: c.charCodeAt(0) }); }} />}
      {aoRemover && <button type="button" className="botao-icone" title="Remover condição" aria-label={`Remover ${rotulo}`} onClick={aoRemover}><Trash2 size={18} /></button>}
    </div>
  );
}

/** Aceita vírgula ou ponto. Só grava valores dentro do limite; ao sair com um valor inválido, volta ao anterior. */
function CampoNumero({ valor, min, max, inteiro, rotulo, className = '', aoMudar }: { valor: number; min: number; max: number; inteiro?: boolean; rotulo: string; className?: string; aoMudar: (v: number) => void }) {
  const escrever = (v: number) => String(v).replace('.', ',');
  const ler = (t: string) => { const v = Number(t.trim().replace(',', '.')); return t.trim() && Number.isFinite(v) && v >= min && v <= max && (!inteiro || Number.isInteger(v)) ? v : null; };
  const [texto, setTexto] = useState(escrever(valor));
  useEffect(() => { setTexto((t) => (ler(t) === valor ? t : escrever(valor))); }, [valor]);
  return <input aria-label={rotulo} inputMode="decimal" className={`campo ${className}`} value={texto} aria-invalid={ler(texto) === null}
    title={min > -1e9 ? `De ${escrever(min)} a ${escrever(max)}` : undefined}
    onChange={(e) => { setTexto(e.target.value); const v = ler(e.target.value); if (v !== null) aoMudar(v); }} onBlur={() => setTexto(escrever(valor))} />;
}

function CampoTexto({ nome, exemplo, valor, regra, erro, aoMudar }: { nome: string; exemplo: string; valor: string; regra: RegExp; erro: string; aoMudar: (v: string) => void }) {
  const [texto, setTexto] = useState(valor);
  useEffect(() => { setTexto(valor); }, [valor]);
  const invalido = !regra.test(texto);
  return <label className="font-medium">{nome}<input className="campo mt-1 font-normal" placeholder={exemplo} value={texto} aria-invalid={invalido} onChange={(e) => { setTexto(e.target.value); if (regra.test(e.target.value)) aoMudar(e.target.value); }} />{invalido && <span role="alert" className="font-normal text-erro">{erro}</span>}</label>;
}
