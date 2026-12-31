import type { Componente } from './catalogo.ts';

/** Atuador comandado pela página que a placa serve ao celular. */
export interface AlvoPagina { v: string; ref: string; nome: string; comandos: NonNullable<Componente['codigo']>['comandos'] }

/** Atuador que anda: precisa do comando segurado e de parada automática. */
export const ehTracao = (comandos: { id: string }[]) => ['frente', 're', 'esquerda', 'direita', 'parar'].every((id) => comandos.some((k) => k.id === id));

const html = (s: string) => s.replace(/[\r\n]+/g, ' ').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const ESTILO = `:root{color-scheme:dark}*{box-sizing:border-box}
body{margin:0 auto;max-width:26rem;min-height:100vh;min-height:100dvh;padding:20px 16px;background:#0b1017;color:#f2f6fa;font:16px/1.4 system-ui,sans-serif;-webkit-user-select:none;user-select:none}
body.volante{display:flex;flex-direction:column;justify-content:center;text-align:center}
h1{font-size:1.2rem;line-height:1.25;margin:0;text-align:center;text-wrap:balance}h2{font-size:1rem;margin:0 0 12px}p{margin:4px 0 0;color:#93a7bd;font-size:.9rem;text-align:center}#aviso{min-height:1.4em;color:#ffc46b}
section{margin-top:18px;padding-top:16px;border-top:1px solid #243041}.volante section{border:0;padding:0}
button{min-height:52px;padding:0 18px;border:1px solid #2b394d;border-radius:12px;background:#19222f;color:inherit;font:inherit;font-weight:600;touch-action:none}
button:active,button.firme{background:#25b7e0;border-color:#25b7e0;color:#06121a}button:focus-visible{outline:2px solid #f2f6fa;outline-offset:2px}
.cruz{display:grid;grid-template-columns:repeat(3,76px);grid-auto-rows:76px;gap:10px;justify-content:center}
.cruz button{padding:0;border-radius:18px}.cruz svg{width:28px;height:28px;fill:currentColor;vertical-align:middle;pointer-events:none}
.frente{grid-area:1/2}.esquerda{grid-area:2/1}.parar{grid-area:2/2}.direita{grid-area:2/3}.re{grid-area:3/2}
.linha{display:flex;flex-wrap:wrap;gap:8px}label{display:block;margin:20px auto 0;max-width:260px;text-align:center;font-size:.9rem;color:#93a7bd}output{color:#f2f6fa;font-weight:700}input{accent-color:#25b7e0}input[type=range]{display:block;width:100%;height:40px;margin:0}
.trava{display:flex;align-items:center;justify-content:center;gap:10px;min-height:44px;margin-top:8px;color:inherit}.trava input{width:22px;height:22px;margin:0}
dl{display:grid;grid-template-columns:1fr auto;gap:8px 16px;margin:0}dd{margin:0;font-weight:600;font-variant-numeric:tabular-nums}`;

/** Desenho de cada comando de direção, em um quadro de 24 por 24. */
export const SETA: Record<string, string> = { frente: 'M12 4 21 18H3z', re: 'M12 20 3 6h18z', esquerda: 'M4 12 18 3v18z', direita: 'M20 12 6 21V3z', parar: 'M5 5h14v14H5z' };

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
const valorDe=s=>{const i=s.querySelector('[type=range]');return i?i.value:''};
for(const s of document.querySelectorAll('section[data-peca]')){
  const peca=s.dataset.peca,faixa=s.querySelector('[type=range]'),mostra=s.querySelector('output'),trava=s.querySelector('[type=checkbox]');
  const parar=()=>{let havia=false;for(const x of s.querySelectorAll('.firme')){x.fim();havia=true}if(havia)enviar(peca,'parar','')};
  // Desmarcar a trava ou sair da pagina para o veiculo.
  if(trava){trava.onchange=()=>{if(!trava.checked)parar()};document.addEventListener('visibilitychange',()=>{if(document.hidden)parar()})}
  if(faixa)faixa.oninput=()=>{mostra.textContent=faixa.value;if(faixa.dataset.acao)enviar(peca,faixa.dataset.acao,faixa.value)};
  for(const b of s.querySelectorAll('button')){
    const acao=b.dataset.acao;
    if(!b.closest('.cruz')){b.onclick=()=>enviar(peca,acao,b.dataset.valor||valorDe(s));continue}
    b.fim=()=>{b.classList.remove('firme');clearInterval(b.t);b.t=0};
    // Com a trava marcada, soltar nao para: so o quadrado, outra seta ou a perda da conexao.
    const soltar=()=>{if(!b.t||(trava.checked&&acao!=='parar'))return;b.fim();enviar(peca,'parar','')};
    // Enquanto o comando vale, ele se repete. Sem repeticao, a placa para sozinha.
    const apertar=()=>{if(b.t)return;for(const x of s.querySelectorAll('.firme'))x.fim();b.classList.add('firme');enviar(peca,acao,valorDe(s));b.t=setInterval(()=>enviar(peca,acao,valorDe(s)),250)};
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
  const faixa = (nome: string, a: { min: number; max: number; padrao: string }, acao = '') => `<label>${html(nome)} <output>${html(a.padrao)}</output><input type="range" min="${a.min}" max="${a.max}" value="${html(a.padrao)}"${acao ? ` data-acao="${acao}"` : ''}></label>`;
  // Só um veículo e nada mais: a tela vira um volante, centralizada e sem o nome da ponte H.
  const volante = alvos.length === 1 && ehTracao(alvos[0]!.comandos) && !comLeituras, aviso = '<p id="aviso" role="status"></p>';
  const secoes = alvos.map((p) => {
    const numero = p.comandos.find((k) => k.argumento?.tipo === 'numero'), arg = numero?.argumento?.tipo === 'numero' ? numero.argumento : null;
    const corpo = ehTracao(p.comandos)
      ? [`<div class="cruz">${p.comandos.filter((k) => SETA[k.id]).map((k) => `<button class="${k.id}" data-acao="${k.id}" aria-label="${html(k.nome)}"><svg viewBox="0 0 24 24"><path d="${SETA[k.id]}"/></svg></button>`).join('')}</div>`, ...(arg ? [faixa(arg.nome, arg)] : []), '<label class="trava"><input type="checkbox">Continuar andando ao soltar</label>']
      : [`<div class="linha">${p.comandos.flatMap((k) => (k.argumento?.tipo === 'opcao' ? Object.keys(k.argumento.opcoes).map((o) => botao(k.id, o, o)) : k.argumento ? [] : [botao(k.id, k.nome)])).join('')}</div>`, ...(arg && numero ? [faixa(arg.nome, arg, numero.id)] : [])];
    return [`<section data-peca="${p.v}">`, ...(volante ? [] : [`<h2>${html(`${p.nome} (${p.ref})`)}</h2>`]), ...corpo, '</section>'];
  });
  return ['<!doctype html>', '<html lang="pt-BR">', '<head>', '<meta charset="utf-8">', '<meta name="viewport" content="width=device-width,initial-scale=1">', `<title>${html(titulo)}</title>`, `<style>${ESTILO}</style>`, '</head>', volante ? '<body class="volante">' : '<body>',
    `<h1>${html(titulo)}</h1>`, ...(alvos.some((p) => ehTracao(p.comandos)) ? ['<p>Segure uma seta para andar</p>'] : []), ...(volante ? [] : [aviso]), ...secoes.flat(), ...(volante ? [aviso] : []), ...(comLeituras ? ['<section>', '<h2>Leituras</h2>', '<dl></dl>', '</section>'] : []), `<script>`, PROGRAMA, '</script>', '</body>', '</html>'].join('\n');
}
