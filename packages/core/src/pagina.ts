import type { Componente } from './catalogo.ts';

/** Atuador comandado pela página que a placa serve ao celular. */
export interface AlvoPagina { v: string; ref: string; nome: string; comandos: NonNullable<Componente['codigo']>['comandos'] }

/** Atuador que anda: precisa do comando segurado e de parada automática. */
export const ehTracao = (comandos: { id: string }[]) => ['frente', 're', 'esquerda', 'direita', 'parar'].every((id) => comandos.some((k) => k.id === id));

const html = (s: string) => s.replace(/[\r\n]+/g, ' ').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const ESTILO = `:root{color-scheme:dark}*{box-sizing:border-box}
body{margin:0 auto;max-width:26rem;padding:18px 16px 40px;background:#0f1d33;color:#eef3f8;font:16px/1.4 system-ui,sans-serif;-webkit-user-select:none;user-select:none}
h1{font-size:1.3rem;margin:0 0 2px}h2{font-size:1rem;margin:0 0 10px}p{margin:0;color:#aebfd2}#aviso{min-height:1.4em}
section{margin-top:16px;padding-top:14px;border-top:1px solid #2c4468}
button{min-height:52px;padding:0 18px;border:1px solid #41608c;border-radius:8px;background:#1b3254;color:inherit;font:inherit;font-weight:600;touch-action:none}
button:active,button.firme{background:#2f7de0;border-color:#8fc0ff}
.cruz{display:grid;grid-template-columns:repeat(3,76px);grid-auto-rows:76px;gap:8px;justify-content:center}
.cruz button{padding:0}.cruz svg{width:30px;height:30px;fill:currentColor;pointer-events:none}
.frente{grid-area:1/2}.esquerda{grid-area:2/1}.parar{grid-area:2/2}.direita{grid-area:2/3}.re{grid-area:3/2}
.linha{display:flex;flex-wrap:wrap;gap:8px}label{display:block;margin:14px 0 0}input{width:100%;height:36px;accent-color:#4d9bff}
dl{display:grid;grid-template-columns:1fr auto;gap:8px 16px;margin:0}dd{margin:0;font-weight:600;font-variant-numeric:tabular-nums}`;

const SETA: Record<string, string> = { frente: 'M12 4 21 18H3z', re: 'M12 20 3 6h18z', esquerda: 'M4 12 18 3v18z', direita: 'M20 12 6 21V3z', parar: 'M5 5h14v14H5z' };

const PROGRAMA = `const aviso=document.getElementById('aviso');
let fila=[],ocupado=false;
// Um pedido de cada vez: a placa atende um cliente por vez. Vale o comando mais novo de cada peca.
async function enviar(peca,acao,valor){
  fila=fila.filter(x=>x.peca!==peca).concat({peca,acao,valor});
  if(ocupado)return;
  ocupado=true;
  while(fila.length){
    const x=fila.shift();
    try{const r=await fetch('/comando?'+new URLSearchParams(x));aviso.textContent=r.ok?'':'A placa recusou o comando.'}
    catch(e){aviso.textContent='A placa não respondeu.'}
  }
  ocupado=false;
}
const valorDe=s=>{const i=s.querySelector('input');return i?i.value:''};
for(const s of document.querySelectorAll('section[data-peca]')){
  const peca=s.dataset.peca,faixa=s.querySelector('input'),mostra=s.querySelector('output');
  if(faixa)faixa.oninput=()=>{mostra.textContent=faixa.value;if(faixa.dataset.acao)enviar(peca,faixa.dataset.acao,faixa.value)};
  for(const b of s.querySelectorAll('button')){
    const acao=b.dataset.acao;
    if(!b.closest('.cruz')){b.onclick=()=>enviar(peca,acao,b.dataset.valor||valorDe(s));continue}
    let t=0;
    // Enquanto o botao esta firme, o comando se repete. Sem repeticao, a placa para sozinha.
    const soltar=()=>{if(!t)return;clearInterval(t);t=0;b.classList.remove('firme');enviar(peca,'parar','')};
    const apertar=()=>{if(t)return;b.classList.add('firme');enviar(peca,acao,valorDe(s));t=setInterval(()=>enviar(peca,acao,valorDe(s)),250)};
    b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);apertar()};
    b.onpointerup=b.onpointercancel=b.onlostpointercapture=soltar;
    b.onkeydown=e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();apertar()}};
    b.onkeyup=b.onblur=soltar;b.oncontextmenu=e=>e.preventDefault();
  }
}
const lista=document.querySelector('dl');
if(lista)setInterval(async()=>{
  if(ocupado)return;
  try{const r=await(await fetch('/leituras')).json();lista.replaceChildren(...Object.entries(r).flatMap(([k,v])=>[['dt',k],['dd',v]].map(([e,t])=>Object.assign(document.createElement(e),{textContent:t}))))}catch(e){}
},1000);`;

/** Página completa, sem nada de fora: o celular fica ligado só à rede da placa. */
export function paginaDeControle(titulo: string, alvos: AlvoPagina[], comLeituras: boolean): string {
  const botao = (acao: string, nome: string, valor = '') => `<button data-acao="${acao}"${valor ? ` data-valor="${html(valor)}"` : ''}>${html(nome)}</button>`;
  const faixa = (nome: string, a: { min: number; max: number; padrao: string }, acao = '') => `<label>${html(nome)}: <output>${html(a.padrao)}</output><input type="range" min="${a.min}" max="${a.max}" value="${html(a.padrao)}"${acao ? ` data-acao="${acao}"` : ''}></label>`;
  const secoes = alvos.map((p) => {
    const numero = p.comandos.find((k) => k.argumento?.tipo === 'numero'), arg = numero?.argumento?.tipo === 'numero' ? numero.argumento : null;
    const corpo = ehTracao(p.comandos)
      ? [`<div class="cruz">${p.comandos.filter((k) => SETA[k.id]).map((k) => `<button class="${k.id}" data-acao="${k.id}" aria-label="${html(k.nome)}"><svg viewBox="0 0 24 24"><path d="${SETA[k.id]}"/></svg></button>`).join('')}</div>`, ...(arg ? [faixa(arg.nome, arg)] : [])]
      : [`<div class="linha">${p.comandos.flatMap((k) => (k.argumento?.tipo === 'opcao' ? Object.keys(k.argumento.opcoes).map((o) => botao(k.id, o, o)) : k.argumento ? [] : [botao(k.id, k.nome)])).join('')}</div>`, ...(arg && numero ? [faixa(arg.nome, arg, numero.id)] : [])];
    return [`<section data-peca="${p.v}">`, `<h2>${html(`${p.nome} (${p.ref})`)}</h2>`, ...corpo, '</section>'];
  });
  return ['<!doctype html>', '<html lang="pt-BR">', '<head>', '<meta charset="utf-8">', '<meta name="viewport" content="width=device-width,initial-scale=1">', `<title>${html(titulo)}</title>`, `<style>${ESTILO}</style>`, '</head>', '<body>',
    `<h1>${html(titulo)}</h1>`, '<p id="aviso" role="status"></p>', ...secoes.flat(), ...(comLeituras ? ['<section>', '<h2>Leituras</h2>', '<dl></dl>', '</section>'] : []), `<script>`, PROGRAMA, '</script>', '</body>', '</html>'].join('\n');
}
