import { ajustarMaterial, formatarPreco, lerPreco, linkPesquisa, listarMateriais, materiaisParaCsv, nomeArquivo, resumirMateriais, type LinhaMaterial } from '@openlab/core';
import { Download, ExternalLink, Plus, Printer, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useCatalogo } from '../dados/contexto.tsx';
import { novoId } from '../dados/ids.ts';
import type { PropsAba } from '../dados/useProjeto.ts';

export function Materiais({ conteudo: c, alterar }: PropsAba) {
  const catalogo = useCatalogo();
  const linhas = listarMateriais(c, catalogo);
  const resumo = resumirMateriais(linhas);
  const [descricao, setDescricao] = useState('');
  const [especificacao, setEspecificacao] = useState('');

  function baixarCsv() {
    const url = URL.createObjectURL(new Blob([materiaisParaCsv(linhas)], { type: 'text/csv;charset=utf-8' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `${nomeArquivo(c.nome)}-materiais.csv` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
  function incluir(e: FormEvent) {
    e.preventDefault();
    if (!descricao.trim()) return;
    const extra = { id: novoId(), descricao: descricao.trim(), especificacao: especificacao.trim(), quantidade: 1, precoCentavos: null, disponivel: false };
    alterar((x) => ({ ...x, materiais: { ...x.materiais, extras: [...x.materiais.extras, extra] } }));
    setDescricao(''); setEspecificacao('');
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2>Lista de materiais</h2><p className="hidden print:block">{c.nome}{[c.autor, c.turma].filter(Boolean).map((t) => `, ${t}`)}</p></div>
        <div className="flex gap-2 print:hidden">
          <button type="button" className="botao" disabled={!linhas.length} onClick={baixarCsv}><Download size={18} aria-hidden />Baixar CSV</button>
          <button type="button" className="botao" disabled={!linhas.length} onClick={() => window.print()}><Printer size={18} aria-hidden />Imprimir</button>
        </div>
      </div>
      {linhas.length === 0 ? <p className="mt-3 text-grafite">A lista é montada com a placa e as peças do projeto. Escolha-as em "Peças" ou inclua um item abaixo.</p> : <>
        <div className="relative mt-3 overflow-x-auto">
          <table className="w-full min-w-4xl text-left print:min-w-0 print:text-xs" aria-label="Lista de materiais">
            <thead className="border-b border-linha text-sm text-grafite"><tr>{['Já tenho', 'Referência', 'Item', 'No projeto', 'Quantidade', 'Preço unitário (R$)', 'Total (R$)', 'Links'].map((t) => <th key={t} className={`py-1.5 pr-3 font-semibold ${t === 'Links' ? 'print:hidden' : ''}`}>{t}</th>)}</tr></thead>
            <tbody className="divide-y divide-linha">
              {linhas.map((l) => (
                <tr key={l.id} className={l.disponivel ? 'text-grafite' : ''}>
                  <td className="py-1 pr-3"><label className="grid size-10 cursor-pointer place-items-center print:size-5"><input type="checkbox" className="size-5 accent-mascara" aria-label={`Já tenho ${l.descricao} ${l.especificacao}`} checked={l.disponivel} onChange={(e) => alterar((x) => ajustarMaterial(x, l, { disponivel: e.target.checked }))} /></label></td>
                  <td className="serigrafia max-w-36 py-1 pr-3">{l.extra ? <span className="text-grafite">Incluído</span> : l.refs.join(', ')}</td>
                  <td className="py-1 pr-3"><span className="font-medium">{l.descricao}</span>{l.especificacao && <span className="block text-sm text-grafite print:text-xs">{l.especificacao}</span>}</td>
                  <td className="py-1 pr-3 tabular-nums">{l.extra ? '' : l.usadas}</td>
                  <td className="py-1 pr-3">
                    <input type="number" min={0} max={9999} aria-label={`Quantidade de ${l.descricao} ${l.especificacao}`} className="campo w-20 px-2 print:border-0" value={l.quantidade}
                      onChange={(e) => { const n = e.target.valueAsNumber; if (Number.isInteger(n) && n >= 0 && n <= 9999) alterar((x) => ajustarMaterial(x, l, { quantidade: n }), `qtd${l.id}`); }} />
                    {!l.extra && l.quantidade < l.usadas && <span className="block text-sm text-fio-positivo">menos que o projeto usa</span>}
                  </td>
                  <td className="py-1 pr-3"><CampoPreco key={l.precoCentavos} linha={l} aoMudar={(precoCentavos) => alterar((x) => ajustarMaterial(x, l, { precoCentavos }))} /></td>
                  <td className="py-1 pr-3 tabular-nums">{l.precoCentavos === null ? '' : formatarPreco(l.precoCentavos * l.quantidade)}</td>
                  <td className="py-1 text-sm whitespace-nowrap print:hidden">
                    {l.datasheet && <a className="link mr-3 inline-flex items-center gap-1" href={l.datasheet} target="_blank" rel="noreferrer">Datasheet<ExternalLink size={13} aria-hidden /></a>}
                    <a className="link inline-flex items-center gap-1" href={linkPesquisa(l)} target="_blank" rel="noreferrer" aria-label={`Pesquisar compra de ${l.descricao}`}>Pesquisar<ExternalLink size={13} aria-hidden /></a>
                    {l.extra && <button type="button" className="botao-icone align-middle" title="Remover" aria-label={`Remover ${l.descricao}`} onClick={() => alterar((x) => ({ ...x, materiais: { ...x.materiais, extras: x.materiais.extras.filter((e) => e.id !== l.id) } }))}><Trash2 size={18} /></button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4 text-lg font-semibold" data-total>Falta comprar: R$ {formatarPreco(resumo.totalCentavos)}</p>
        <p className="text-grafite">{resumo.aComprar === 0 ? 'Todos os itens já estão disponíveis.' : resumo.semPreco > 0 ? `${resumo.semPreco} de ${resumo.aComprar} itens a comprar ainda sem preço. Informe os valores que você pesquisou.` : 'Soma dos itens que não estão marcados como "Já tenho".'}</p>
      </>}
      <form onSubmit={incluir} className="mt-6 flex flex-wrap items-end gap-2 print:hidden">
        <label className="min-w-52 flex-1 font-medium">Incluir outro item<input className="campo mt-1 font-normal" maxLength={200} placeholder="Ex.: Caixa plástica" value={descricao} onChange={(e) => setDescricao(e.target.value)} /></label>
        <label className="min-w-52 flex-1 font-medium">Especificação<input className="campo mt-1 font-normal" maxLength={200} placeholder="Ex.: 10 × 7 × 4 cm" value={especificacao} onChange={(e) => setEspecificacao(e.target.value)} /></label>
        <button className="botao" disabled={!descricao.trim() || c.materiais.extras.length >= 200}><Plus size={18} aria-hidden />Incluir</button>
      </form>
    </div>
  );
}

function CampoPreco({ linha, aoMudar }: { linha: LinhaMaterial; aoMudar: (v: number | null) => void }) {
  const [texto, setTexto] = useState(linha.precoCentavos === null ? '' : formatarPreco(linha.precoCentavos));
  const lido = lerPreco(texto);
  return <>
    <input inputMode="decimal" aria-label={`Preço de ${linha.descricao} ${linha.especificacao}`} aria-invalid={lido === undefined} className="campo w-28 px-2 aria-[invalid=true]:border-fio-positivo print:border-0" placeholder="0,00" value={texto}
      onChange={(e) => setTexto(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
      onBlur={() => { if (lido !== undefined && lido !== linha.precoCentavos) aoMudar(lido); }} />
    {lido === undefined && <span className="block text-sm text-fio-positivo">use o formato 12,50</span>}
  </>;
}
