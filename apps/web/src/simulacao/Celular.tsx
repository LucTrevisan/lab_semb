import { SETA, type ConteudoProjeto } from '@openlab/core';
import type { EstadoWeb, RespostaWeb } from '@openlab/simulador';
import { RotateCw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useCatalogo } from '../dados/contexto.tsx';
import type { Situacao } from './useSimulacao.ts';

type Pedir = (caminho: string, metodo?: 'GET' | 'POST', corpo?: string) => Promise<RespostaWeb>;

function Aparelho({ barra, children }: { barra: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-80 rounded-[1.75rem] border border-linha bg-[#0b1320] p-2.5 shadow-sm">
      <div className="flex h-[33rem] flex-col overflow-hidden rounded-[1.2rem] bg-[#0b1017] text-[#f2f6fa]">
        <div className="flex min-h-10 items-center gap-2 bg-[#e6ebef] px-3 text-sm text-[#14294b]">{barra}</div>
        {children}
      </div>
    </div>
  );
}
const Vazio = ({ children }: { children: ReactNode }) => <p className="m-auto max-w-60 px-3 text-center text-[#93a7bd]">{children}</p>;

/** Roda dentro da página da placa, no lugar da rede: cada pedido vai para o simulador. */
const PONTE = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; font-src data:; media-src data:"><script>(()=>{
const espera=new Map();let n=0;
const local=u=>{const x=new URL(String(u&&u.url||u),'http://placa.local/');if(x.host!=='placa.local'&&!/^192\\.168\\./.test(x.hostname))throw new TypeError('O celular está ligado só à placa');return x.pathname+x.search};
const pedir=(u,metodo,corpo)=>new Promise(ok=>{const id=++n;espera.set(id,ok);parent.postMessage({celular:'pedir',id,caminho:local(u),metodo,corpo},'*')});
const abrir=(u,metodo,corpo)=>parent.postMessage({celular:'abrir',caminho:local(u),metodo:metodo||'GET',corpo:corpo||''},'*');
let preso=null;
addEventListener('pointerdown',e=>{preso=e.target;parent.postMessage({celular:'apertou'},'*')},true);
addEventListener('pointerup',()=>{preso=null},true);
addEventListener('message',e=>{if(e.source!==parent||!e.data.soltar||!preso)return;const b=preso;preso=null;
for(const t of ['pointerup','mouseup','pointerleave','mouseleave'])b.dispatchEvent(new (t[0]==='p'?PointerEvent:MouseEvent)(t,{bubbles:!t.endsWith('leave')}))});
addEventListener('message',e=>{const f=e.source===parent&&espera.get(e.data.id);if(f){espera.delete(e.data.id);f(e.data)}});
const corpoDe=c=>c==null?'':String(c);
window.fetch=async(u,o={})=>{const r=await pedir(u,(o.method||'GET').toUpperCase()==='GET'?'GET':'POST',corpoDe(o.body));if(r.falha)throw new TypeError(r.falha);return new Response(r.status===204||r.status===304?null:r.corpo,{status:r.status,headers:{'content-type':r.tipo}})};
window.XMLHttpRequest=class{open(m,u){this.m=m.toUpperCase();this.u=u;this.readyState=1}setRequestHeader(){}abort(){}send(c){pedir(this.u,this.m==='GET'?'GET':'POST',corpoDe(c)).then(r=>{this.readyState=4;this.status=r.falha?0:r.status;this.responseText=this.response=r.corpo||'';this.onreadystatechange&&this.onreadystatechange();r.falha?this.onerror&&this.onerror():this.onload&&this.onload()})}};
addEventListener('click',e=>{const a=e.target.closest&&e.target.closest('a[href]');if(!a||e.defaultPrevented||a.getAttribute('href')[0]==='#')return;e.preventDefault();abrir(a.getAttribute('href'))});
addEventListener('submit',e=>{if(e.defaultPrevented)return;e.preventDefault();const f=e.target,d=new URLSearchParams(new FormData(f,e.submitter)).toString(),u=f.getAttribute('action')||'/';f.method==='post'?abrir(u,'POST',d):abrir(u+'?'+d)});
})()</script>`;
const comPonte = (html: string) => (/<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (h) => h + PONTE) : /<!doctype[^>]*>/i.test(html) ? html.replace(/<!doctype[^>]*>/i, (h) => h + PONTE) : PONTE + html);
const texto = (s: string) => s.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`);

/** Celular ligado ao servidor do programa simulado. Mostra a página que a placa enviou, em um quadro isolado. */
export function CelularWeb({ web, situacao, pedir }: { web: EstadoWeb | null; situacao: Situacao; pedir: Pedir }) {
  const quadro = useRef<HTMLIFrameElement>(null), [tela, setTela] = useState<{ html: string; vez: number } | null>(null), [falha, setFalha] = useState(''), [caminho, setCaminho] = useState('/');
  const pronto = web !== null, vez = useRef(0);
  const abrir = useCallback(async (c: string, metodo: 'GET' | 'POST' = 'GET', corpo = '') => {
    const esta = ++vez.current; setFalha('');
    let r = await pedir(c, metodo, corpo);
    // Depois de um comando por formulário, muitos programas mandam o navegador de volta.
    for (let i = 0; i < 5 && !('falha' in r) && r.status >= 300 && r.status < 400 && r.cabecalhos.location; i++) { c = r.cabecalhos.location.replace(/^https?:\/\/[^/]+/, '') || '/'; r = await pedir(c); }
    if (esta !== vez.current) return;
    if ('falha' in r) { setFalha(r.falha); setTela(null); return; }
    setCaminho(c); setTela({ html: comPonte(/html/i.test(r.tipo) ? r.corpo : `<pre style="color:#eef3f8;white-space:pre-wrap">${texto(r.corpo)}</pre>`), vez: esta });
  }, [pedir]);
  useEffect(() => { if (pronto) void abrir('/'); else { vez.current++; setTela(null); setFalha(''); setCaminho('/'); } }, [pronto, abrir]);
  useEffect(() => {
    // Se o mouse sai do celular com um botão apertado, o navegador avisa só esta página. O aviso é repassado para o botão ser solto.
    let apertado = false;
    const soltar = () => { if (apertado) { apertado = false; quadro.current?.contentWindow?.postMessage({ soltar: true }, '*'); } };
    const fora = ['pointermove', 'pointerup'] as const;
    const ouvir = (e: MessageEvent) => {
      const alvo = quadro.current?.contentWindow;
      if (alvo && e.source === alvo && (e.data as { celular?: string } | null)?.celular === 'apertou') { apertado = true; return; }
      const d = e.data as { celular?: string; id: number; caminho: string; metodo: string; corpo: string } | null;
      if (!alvo || e.source !== alvo || !d?.celular || typeof d.caminho !== 'string') return;
      const metodo = d.metodo === 'POST' ? 'POST' : 'GET', corpo = String(d.corpo ?? '');
      if (d.celular === 'abrir') void abrir(d.caminho, metodo, corpo);
      else void pedir(d.caminho, metodo, corpo).then((r) => alvo.postMessage({ ...r, id: d.id }, '*'));
    };
    window.addEventListener('message', ouvir); for (const t of fora) window.addEventListener(t, soltar);
    return () => { window.removeEventListener('message', ouvir); for (const t of fora) window.removeEventListener(t, soltar); };
  }, [abrir, pedir]);

  return (
    <section aria-label="Celular">
      <h2>Celular</h2>
      <p className="mb-3 text-sm text-grafite">A página é a que o programa da placa envia. Nada sai deste computador.</p>
      <Aparelho barra={<><span className="min-w-0 flex-1 truncate" data-endereco>{web ? `${web.ip}${caminho === '/' ? '' : caminho}` : 'sem conexão'}</span><button type="button" className="grid size-8 place-items-center rounded hover:bg-black/10 disabled:opacity-40" title="Recarregar" aria-label="Recarregar a página do celular" disabled={!web} onClick={() => void abrir(caminho)}><RotateCw size={16} /></button></>}>
        {tela ? <iframe key={tela.vez} ref={quadro} title="Página servida pela placa" sandbox="allow-scripts" srcDoc={tela.html} className="min-h-0 w-full flex-1 border-0" />
          : <Vazio>{falha || (situacao === 'parada' || situacao === 'erro' ? 'Inicie a simulação para a placa abrir a página.' : web ? 'Abrindo a página…' : 'Esperando a placa abrir o servidor…')}</Vazio>}
      </Aparelho>
      <details className="mt-3"><summary className="min-h-9 cursor-pointer font-medium">Usar no celular de verdade</summary>
        <ol className="mt-1 list-decimal space-y-1 pl-5">
          <li>No arquivo segredos.h, preencha a senha e grave o programa na placa.</li>
          <li>{web?.rede ? <>No celular, conecte-se à rede <strong>{web.rede}</strong>, criada pela placa.</> : 'Conecte o celular à mesma rede da placa.'} Ele pode avisar que ela não tem internet: escolha continuar conectado.</li>
          <li>Abra <strong>http://{web?.ip ?? '192.168.4.1'}</strong> no navegador. O endereço também aparece no monitor serial.</li>
        </ol>
      </details>
    </section>
  );
}

const LUGAR = { frente: '1 / 2', esquerda: '2 / 1', parar: '2 / 2', direita: '2 / 3', re: '3 / 2' }, ROTULO = { frente: 'Avançar', re: 'Recuar', esquerda: 'Virar à esquerda', direita: 'Virar à direita', parar: 'Parar' };
/** Aplicativo de terminal Bluetooth. Os botões vêm das letras que as regras do projeto reconhecem. */
export function CelularBluetooth({ conteudo: c, itemId, recebido, ativo, enviar }: { conteudo: ConteudoProjeto; itemId: string; recebido: string; ativo: boolean; enviar: (texto: string) => void }) {
  const { componentes } = useCatalogo(), [linha, setLinha] = useState('');
  const acoes = new Map<string, string[]>(), direcao = new Map<string, string>(), alvos = new Set<string>();
  for (const r of c.logica.regras) for (const k of r.condicoes) if (k.item === itemId && k.op === 'igual') {
    const alvo = c.itens.find((i) => i.id === r.acao.item), nome = componentes.find((x) => x.id === alvo?.componenteId)?.codigo?.comandos.find((x) => x.id === r.acao.comando)?.nome ?? r.acao.comando, letra = String.fromCharCode(k.valor);
    if (SETA[r.acao.comando]) { direcao.set(r.acao.comando, letra); alvos.add(r.acao.item); }
    acoes.set(letra, [...(acoes.get(letra) ?? []), `${nome}${alvo ? ` ${alvo.ref}` : ''}`]);
  }
  // Sem regra atendida, o atuador fica em repouso: qualquer outra letra serve para parar.
  const parar = ['P', '0', 'X'].find((l) => !acoes.has(l));
  // Com as quatro direções da mesma peça, as letras viram um volante. As outras letras continuam em lista.
  const volante = alvos.size === 1 && ['frente', 're', 'esquerda', 'direita'].every((x) => direcao.has(x));
  if (volante && parar && !direcao.has('parar')) direcao.set('parar', parar);
  const lista = [...acoes].filter(([l]) => !volante || ![...direcao.values()].includes(l)), BOTAO = 'border border-[#2b394d] bg-[#19222f] hover:border-[#25b7e0] active:bg-[#25b7e0] active:text-[#06121a]';
  // Apertar envia a letra da direção; soltar ou sair de cima do botão envia a de parar.
  const firme = useRef(false), letraParar = direcao.get('parar');
  const apertar = (letra: string) => { if (firme.current) return; firme.current = true; enviar(letra); };
  const soltar = () => { if (!firme.current) return; firme.current = false; if (letraParar) enviar(letraParar); };
  const mandar = (e: FormEvent) => { e.preventDefault(); if (linha) { enviar(linha); setLinha(''); } };
  return (
    <section aria-label="Celular">
      <h2>Celular</h2>
      <p className="mb-3 text-sm text-grafite">Terminal Bluetooth emparelhado com o HC-05. Os botões enviam as letras usadas nas regras.</p>
      <Aparelho barra={<span className="min-w-0 flex-1 truncate">HC-05 {ativo ? 'conectado' : 'sem conexão'}</span>}>
        {!ativo ? <Vazio>Inicie a simulação para conectar.</Vazio> : <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
          <div className="grid gap-2">
            {volante && <div className="text-center">
              <h3 className="text-lg leading-snug font-bold text-balance text-inherit">{c.nome}</h3>
              <p className="mt-1 mb-3 text-sm text-[#93a7bd]">{letraParar ? 'Segure uma seta para andar' : 'As regras do projeto não têm uma letra para parar'}</p>
              <div className="grid auto-rows-[4rem] grid-cols-[repeat(3,4rem)] justify-center gap-2">
                {(['frente', 'esquerda', 'parar', 'direita', 're'] as const).map((x) => direcao.has(x) && <button key={x} type="button" aria-label={`${direcao.get(x)} ${ROTULO[x]}`} onPointerDown={(e) => { if (e.button) return; if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId); apertar(direcao.get(x)!); }}
                  onPointerUp={soltar} onPointerCancel={soltar} onPointerLeave={soltar} onBlur={soltar} onContextMenu={(e) => e.preventDefault()} onKeyUp={soltar} onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); apertar(direcao.get(x)!); } }}
                  className={`relative touch-none select-none grid place-items-center rounded-2xl ${BOTAO}`} style={{ gridArea: LUGAR[x] }}>
                  <svg viewBox="0 0 24 24" className="size-6 fill-current" aria-hidden><path d={SETA[x]} /></svg><span className="serigrafia absolute right-2 bottom-1 text-xs" aria-hidden>{direcao.get(x)}</span>
                </button>)}
              </div>
            </div>}
            {lista.map(([l, nomes]) => <button key={l} type="button" className={`flex min-h-12 items-center gap-3 rounded-xl px-3 text-left ${BOTAO}`} onClick={() => enviar(l)}><strong className="serigrafia w-5 text-lg">{l}</strong>{nomes.join(', ')}</button>)}
            {!volante && acoes.size > 0 && parar && <button type="button" className={`flex min-h-12 items-center gap-3 rounded-xl px-3 text-left ${BOTAO}`} onClick={() => enviar(parar)}><strong className="serigrafia w-5 text-lg">{parar}</strong>Parar</button>}
          </div>
          <pre aria-label="Recebido no celular" className="min-h-0 flex-1 overflow-y-auto rounded bg-black/30 p-2 text-sm whitespace-pre-wrap">{recebido}</pre>
          <form className="flex gap-2" onSubmit={mandar}><input aria-label="Texto para enviar por Bluetooth" className="min-h-10 min-w-0 flex-1 rounded-xl border border-[#4a5d78] bg-[#0b1017] px-3" value={linha} maxLength={80} onChange={(e) => setLinha(e.target.value)} /><button className="rounded-xl bg-[#25b7e0] px-3 font-semibold text-[#06121a]">Enviar</button></form>
        </div>}
      </Aparelho>
    </section>
  );
}
