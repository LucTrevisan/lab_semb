import { aplicarProposta, interpretarTexto, type ConteudoProjeto, type Proposta } from '@openlab/core';
import { WandSparkles } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { api, mensagem } from '../dados/api.ts';
import { DEMO } from '../dados/edicao.ts';
import { useAvisar, useCatalogo, useIa } from '../dados/contexto.tsx';
import { novoId } from '../dados/ids.ts';
import type { PropsAba } from '../dados/useProjeto.ts';

/** Transforma um pedido escrito em alterações que o usuário confere antes de aplicar. */
export function Assistente({ conteudo, alterar, desfazer }: PropsAba) {
  const catalogo = useCatalogo();
  const ia = useIa();
  const avisar = useAvisar();
  const navegar = useNavigate(), { pathname } = useLocation();
  const { id } = useParams();
  const [pedido, setPedido] = useState('');
  const [modo, setModo] = useState<'ia' | 'texto'>('texto');
  const [estado, setEstado] = useState<'parado' | 'pensando'>('parado');
  const [erro, setErro] = useState('');
  const [proposta, setProposta] = useState<{ p: Proposta; pedido: string } | null>(null);
  const cancelar = useRef<AbortController | null>(null);
  const pronta = ia?.ativa === true && !ia.problema;
  useEffect(() => { if (pronta) setModo('ia'); }, [pronta]);
  useEffect(() => () => cancelar.current?.abort(), []);
  // Recalculada se o projeto mudar enquanto a proposta está aberta.
  const previa = useMemo(() => proposta && aplicarProposta(conteudo, proposta.p.operacoes, catalogo, novoId), [proposta, conteudo, catalogo]);

  async function propor() {
    const texto = pedido.trim() || conteudo.ideia.descricao.trim();
    if (!texto) { setErro('Escreva o que o dispositivo deve fazer.'); return; }
    setErro(''); setProposta(null);
    if (modo === 'texto') { setProposta({ p: interpretarTexto(texto, conteudo, catalogo), pedido: texto }); return; }
    const c = cancelar.current = new AbortController();
    setEstado('pensando');
    try { setProposta({ p: await api.proporComIa(texto, conteudo, c.signal), pedido: texto }); }
    catch (e) { if (!c.signal.aborted) setErro(mensagem(e)); }
    finally { if (cancelar.current === c) setEstado('parado'); }
  }
  function aplicar() {
    const { p, pedido: texto } = proposta!;
    alterar((c: ConteudoProjeto) => {
      const r = aplicarProposta(c, p.operacoes, catalogo, novoId).conteudo;
      return r.ideia.descricao ? r : { ...r, ideia: { ...r.ideia, descricao: texto } };
    });
    setProposta(null); setPedido('');
    avisar({ texto: 'Alterações aplicadas ao projeto', acao: { rotulo: 'Desfazer', executar: desfazer } });
  }

  return (
    <section aria-labelledby="titulo-assistente" className="border-t border-linha pt-5">
      <h2 id="titulo-assistente">Montar ou mudar por texto</h2>
      <p className="max-w-prose text-grafite">Cite a placa e os componentes. Você confere as alterações antes de aplicar.</p>
      <div className="mt-3 grid max-w-4xl gap-3">
        <textarea aria-label="Pedido" className="campo min-h-24 py-2" maxLength={10000} value={pedido} onChange={(e) => setPedido(e.target.value)}
          placeholder={conteudo.ideia.descricao ? 'Em branco, vale a descrição acima. Ex.: Inclua um buzzer' : 'Ex.: Irrigação com ESP32-C3, sensor de umidade do solo, display OLED e módulo relé'} />
        <div className="flex flex-wrap items-center gap-3">
          {ia?.ativa && (
            <select aria-label="Forma de leitura" className="campo w-auto max-w-full" value={modo} onChange={(e) => setModo(e.target.value as 'ia' | 'texto')}>
              <option value="ia" disabled={!pronta}>Com IA ({ia.modelo})</option><option value="texto">Sem IA: reconhece as peças citadas</option>
            </select>
          )}
          {estado === 'pensando'
            ? <><span role="status">A IA está preparando a proposta. Pode levar alguns minutos.</span><button type="button" className="botao" onClick={() => { cancelar.current?.abort(); setEstado('parado'); }}>Cancelar</button></>
            : <button type="button" className="botao botao-principal" onClick={() => void propor()}><WandSparkles size={18} aria-hidden />Ver proposta</button>}
        </div>
        {modo === 'ia' && ia?.ativa && !ia.local && <p className="text-grafite">O pedido e os dados técnicos do projeto serão enviados a {ia.destino}. Autor e turma não são enviados.</p>}
        {ia?.ativa && ia.problema && <p>IA indisponível: {ia.problema}</p>}
        {ia && !ia.ativa && <p className="text-grafite">{DEMO ? 'A IA fica na versão instalada.' : 'Este servidor está sem IA.'} As peças citadas são reconhecidas pelo nome, e o funcionamento é definido na etapa Código.</p>}
        {erro && <p role="alert" className="text-fio-positivo">{erro}</p>}
      </div>

      {proposta && previa && (
        <div role="region" aria-label="Proposta" className="mt-5 max-w-4xl space-y-4 rounded-md border border-mascara bg-white p-5">
          <p className="whitespace-pre-wrap">{proposta.p.explicacao}</p>
          {previa.aceitas.length > 0 && <div><h3>O que muda</h3><ul className="mt-1 divide-y divide-linha">{previa.aceitas.map((a, i) => <li key={i} className="py-1.5"><strong className="font-medium">{a.texto}</strong>{a.motivo && <span className="block text-grafite">{a.motivo}</span>}</li>)}</ul></div>}
          {previa.recusadas.length + proposta.p.descartadas.length > 0 && <div><h3>O que foi recusado</h3><ul className="mt-1 list-disc pl-5">{previa.recusadas.map((a, i) => <li key={i}>{a.texto}: {a.motivo}</li>)}{proposta.p.descartadas.map((d) => <li key={d}>Fora do formato: <code className="break-all">{d}</code></li>)}</ul></div>}
          {previa.avisos.length + proposta.p.limitacoes.length > 0 && <div><h3>Atenção</h3><ul className="mt-1 list-disc pl-5">{[...previa.avisos, ...proposta.p.limitacoes].map((a, i) => <li key={i}>{a}</li>)}</ul></div>}
          <div className="flex flex-wrap gap-2">
            {previa.aceitas.length > 0 && <>
              <button type="button" className="botao botao-principal" onClick={aplicar}>Aplicar ao projeto</button>
              <button type="button" className="botao" onClick={() => { aplicar(); navegar(`/${pathname.split('/')[1]}/${id}/ligacoes`); }}>Aplicar e ver as ligações</button>
            </>}
            <button type="button" className="botao" onClick={() => setProposta(null)}>{previa.aceitas.length ? 'Descartar' : 'Fechar'}</button>
          </div>
        </div>
      )}
    </section>
  );
}
