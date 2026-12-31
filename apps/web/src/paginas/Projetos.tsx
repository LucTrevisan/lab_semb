import { nomeArquivo, paraArquivo, type ResumoProjeto } from '@openlab/core';
import { Copy, Download, RotateCcw, Trash2, Upload } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api, contem, mensagem } from '../dados/api.ts';
import { baixar } from '../dados/arquivos.ts';
import { DEMO } from '../dados/edicao.ts';
import { useAvisar, useCatalogo } from '../dados/contexto.tsx';
import { NovoProjeto } from '../partes/NovoProjeto.tsx';
import { formatarData } from './Painel.tsx';

export function Projetos() {
  const { placas } = useCatalogo();
  const [lixeira, setLixeira] = useState(false);
  const [lista, setLista] = useState<ResumoProjeto[] | null>(null);
  const [erro, setErro] = useState('');
  const [busca, setBusca] = useState('');
  const [aExcluir, setAExcluir] = useState<ResumoProjeto | null>(null);
  const dialogo = useRef<HTMLDialogElement>(null);
  const pedido = useRef(0);
  const avisar = useAvisar();
  const navegar = useNavigate();

  const carregar = useCallback(async () => {
    const n = ++pedido.current;
    try {
      const l = await api.listar(lixeira);
      if (n === pedido.current) { setLista(l); setErro(''); }
    } catch (e) { if (n === pedido.current) setErro(mensagem(e)); }
  }, [lixeira]);
  useEffect(() => { setLista(null); void carregar(); }, [carregar]);

  const executar = async (acao: () => Promise<unknown>, texto: string, desfazer?: () => Promise<unknown>) => {
    try {
      await acao();
      avisar({ texto, ...(desfazer && { acao: { rotulo: 'Desfazer', executar: () => void executar(desfazer, 'Projeto restaurado') } }) });
    } catch (e) { avisar({ texto: mensagem(e), erro: true }); }
    await carregar();
  };

  async function importar(arquivo: File) {
    let dados: unknown;
    try { dados = JSON.parse(await arquivo.text()); }
    catch { avisar({ texto: `"${arquivo.name}" não é um projeto do lab_IoT. Escolha um arquivo .openlab.json.`, erro: true }); return; }
    try { navegar(`/projetos/${(await api.importar(dados)).id}`); }
    catch (e) { avisar({ texto: `"${arquivo.name}" não pôde ser importado.\n${mensagem(e)}`, erro: true }); }
  }

  const visiveis = lista?.filter((p) => contem(`${p.nome} ${p.autor} ${p.turma} ${placas.find((x) => x.id === p.placaId)?.nome ?? ''}`, busca));

  return (
    <div className="max-w-6xl">
      <title>Projetos - lab_IoT</title>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>{lixeira ? 'Lixeira' : 'Projetos'}</h1>
        <div className="flex flex-wrap gap-2">
          {!lixeira && (
            <label className="botao cursor-pointer focus-within:ring-2"><Upload size={18} aria-hidden />Importar projeto
              <input type="file" accept=".json,application/json" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importar(f); }} />
            </label>
          )}
          <button type="button" className="botao" onClick={() => setLixeira(!lixeira)}>{lixeira ? 'Voltar aos projetos' : <><Trash2 size={18} aria-hidden />Abrir lixeira</>}</button>
        </div>
      </div>
      <div className="painel mt-6">
        {!lixeira && <NovoProjeto />}
        <label className={`block max-w-md font-medium ${lixeira ? '' : 'mt-6'}`}>Buscar
          <input type="search" className="campo mt-1 font-normal" placeholder="Nome, autor, turma ou placa" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </label>
        {erro && <p role="alert" className="mt-5">{erro} <button type="button" className="link" onClick={() => void carregar()}>Tentar de novo</button></p>}
        {visiveis?.length === 0 && <p className="mt-5 text-grafite">{busca ? 'Nenhum projeto corresponde à busca.' : lixeira ? 'A lixeira está vazia.' : 'Nenhum projeto ainda. Crie o primeiro acima.'}</p>}
        {!!visiveis?.length && (
          <div className="relative mt-5 overflow-x-auto">
            <table className="w-full min-w-3xl text-left">
              <thead className="border-b border-linha text-sm text-grafite"><tr>{['Projeto', 'Autor e turma', 'Placa', 'Peças', lixeira ? 'Excluído em' : 'Alterado em', ''].map((t) => <th key={t} className="py-2 pr-4 font-semibold">{t || <span className="sr-only">Ações</span>}</th>)}</tr></thead>
              <tbody className="divide-y divide-linha [&_tr:hover]:bg-manta">
                {visiveis.map((p) => (
                  <tr key={p.id}>
                    <td className="max-w-80 py-1 pr-4 font-medium">{lixeira ? p.nome : <Link className="link inline-block py-2" to={`/projetos/${p.id}`}>{p.nome}</Link>}{p.trabalho && <span className="block text-sm font-normal text-grafite">Atividade: {p.trabalho.titulo}</span>}</td>
                    <td className="py-1 pr-4">{[p.autor, p.turma].filter(Boolean).join(', ') || <span className="text-grafite">Não informado</span>}</td>
                    <td className="py-1 pr-4">{p.placaId ? placas.find((x) => x.id === p.placaId)?.nome ?? p.placaId : <span className="text-grafite">Não escolhida</span>}</td>
                    <td className="py-1 pr-4 tabular-nums">{p.totalItens}</td>
                    <td className="py-1 pr-4 whitespace-nowrap tabular-nums">{formatarData(p.excluidoEm ?? p.atualizadoEm)}</td>
                    <td className="py-1 text-right whitespace-nowrap">
                      {lixeira ? <>
                        <button type="button" className="botao-icone" title="Restaurar" aria-label={`Restaurar ${p.nome}`} onClick={() => void executar(() => api.restaurar(p.id), 'Projeto restaurado')}><RotateCcw size={18} /></button>
                        <button type="button" className="botao-icone" title="Excluir definitivamente" aria-label={`Excluir definitivamente ${p.nome}`} onClick={() => { setAExcluir(p); dialogo.current?.showModal(); }}><Trash2 size={18} /></button>
                      </> : <>
                        <button type="button" className="botao-icone" title="Duplicar" aria-label={`Duplicar ${p.nome}`} onClick={() => void executar(() => api.duplicar(p.id), 'Projeto duplicado')}><Copy size={18} /></button>
                        {DEMO ? <button type="button" className="botao-icone" title="Exportar" aria-label={`Exportar ${p.nome}`} onClick={() => void api.obter(p.id).then(({ conteudo: c }) => baixar(`${nomeArquivo(c.nome)}.openlab.json`, JSON.stringify(paraArquivo(c), null, 2), 'application/json'), (e) => avisar({ texto: mensagem(e), erro: true }))}><Download size={18} /></button>
                          : <a className="botao-icone" title="Exportar" aria-label={`Exportar ${p.nome}`} href={api.urlExportar(p.id)} download><Download size={18} /></a>}
                        <button type="button" disabled={!!p.trabalho} className="botao-icone disabled:opacity-30" title={p.trabalho ? 'Projetos de atividades não podem ser excluídos' : 'Mover para a lixeira'} aria-label={`Mover ${p.nome} para a lixeira`} onClick={() => void executar(() => api.excluir(p.id), 'Projeto movido para a lixeira', () => api.restaurar(p.id))}><Trash2 size={18} /></button>
                      </>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <dialog ref={dialogo} aria-labelledby="titulo-exclusao" className="m-auto max-w-md rounded-md bg-folha p-6 text-tinta backdrop:bg-tinta/60">
        <h2 id="titulo-exclusao">Excluir "{aExcluir?.nome}" definitivamente?</h2>
        <p className="mt-2 mb-5">O projeto não poderá ser recuperado.</p>
        <form method="dialog" className="flex justify-end gap-2">
          <button className="botao">Cancelar</button>
          <button className="botao botao-perigo" onClick={() => { if (aExcluir) void executar(() => api.excluirDefinitivamente(aExcluir.id), 'Projeto excluído definitivamente'); }}>Excluir definitivamente</button>
        </form>
      </dialog>
    </div>
  );
}
