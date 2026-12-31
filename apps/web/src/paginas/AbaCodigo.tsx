import {
  analisarCodigo, Arquivo, ARQUIVO_PRINCIPAL, assinarCodigo, bibliotecasDoCodigo, codigoAtual, editarArquivos, explicarTrecho, nomeNoSketch, nomeSketch, zipDoSketch,
  type Arquivo as TipoArquivo, type CodigoAtual, type ConteudoProjeto,
} from '@openlab/core';
import { Copy, Download, FolderDown, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api, mensagem } from '../dados/api.ts';
import { baixar, copiar } from '../dados/arquivos.ts';
import { useCompilacao, type Compilacao } from '../dados/compilacao.ts';
import { useAvisar, useCatalogo, useIa } from '../dados/contexto.tsx';
import { useFirmware, type EstadoFirmware } from '../dados/firmware.ts';
import { novoId } from '../dados/ids.ts';
import type { PropsAba } from '../dados/useProjeto.ts';
import { Comparacao } from '../partes/Comparacao.tsx';
import { EditorCodigo } from '../partes/EditorCodigo.tsx';
import { PainelCompilacao } from '../partes/PainelCompilacao.tsx';
import { Vistas } from '../partes/Vistas.tsx';
import { Funcionamento } from './Funcionamento.tsx';
import { GravarPlaca } from './GravarPlaca.tsx';

const VISTAS = { programa: 'Programa', funcionamento: 'Funcionamento', gravar: 'Gravar na placa', versoes: 'Versões' };

export function AbaCodigo(props: PropsAba) {
  const v = useSearchParams()[0].get('vista');
  const vista = v && v in VISTAS ? v : 'programa';
  const catalogo = useCatalogo();
  const arquivos = useMemo(() => codigoAtual(props.conteudo, catalogo).arquivos, [props.conteudo, catalogo]);
  const c = useCompilacao(props.conteudo.placaId, arquivos), { estado, consultar } = useFirmware();
  return <>
    <div className="mb-5"><Vistas opcoes={VISTAS} atual={vista} rotulo="Vista do código" /></div>
    {vista === 'funcionamento' ? <Funcionamento {...props} /> : vista === 'versoes' ? <Versoes {...props} /> : vista === 'gravar' ? <GravarPlaca conteudo={props.conteudo} {...{ c, estado, consultar }} /> : <Programa {...props} {...{ c, estado, consultar }} />}
  </>;
}

function guardarVersao(c: ConteudoProjeto, arquivos: TipoArquivo[], nome: string): ConteudoProjeto {
  return { ...c, codigo: { ...c.codigo, versoes: [{ id: novoId(), nome, criadaEm: new Date().toISOString(), arquivos }, ...c.codigo.versoes] } };
}

function Programa({ conteudo, alterar, desfazer, c, estado, consultar }: PropsAba & { c: Compilacao; estado: EstadoFirmware | null; consultar: () => void }) {
  const catalogo = useCatalogo();
  const avisar = useAvisar();
  const atual = useMemo(() => codigoAtual(conteudo, catalogo), [conteudo, catalogo]);
  const achados = useMemo(() => analisarCodigo(atual), [atual]);
  const [aberto, setAberto] = useState(ARQUIVO_PRINCIPAL);
  const [selecao, setSelecao] = useState('');
  const [comparar, setComparar] = useState(false);
  const [irPara, setIrPara] = useState<{ linha: number } | null>(null);
  const arquivo = atual.arquivos.find((a) => a.nome === aberto) ?? atual.arquivos.find((a) => a.nome === ARQUIVO_PRINCIPAL)!;
  const doArquivo = useMemo(() => [...achados, ...(c.resultado?.erros ?? []).filter((e) => e.nivel === 'erro')].filter((a) => a.arquivo === arquivo.nome), [achados, c.resultado, arquivo.nome]);
  const sketch = nomeSketch(conteudo.nome);
  const bibliotecas = atual.origem === 'gerado' ? atual.gerado.bibliotecas.map((nome) => ({ nome, conhecida: true })) : bibliotecasDoCodigo(atual.arquivos);

  function editar(texto: string) {
    alterar((c) => editarArquivos(c, catalogo, (l) => l.map((a) => (a.nome === arquivo.nome ? { ...a, texto } : a))), `codigo-${arquivo.nome}`);
  }
  function voltarAoGerado() {
    alterar((c) => { const n = guardarVersao(c, codigoAtual(c, catalogo).arquivos, 'Minha edição, antes de voltar ao gerado'); return { ...n, codigo: { ...n.codigo, manual: null } }; });
    setComparar(false);
    avisar({ texto: 'Código gerado restaurado. Sua edição ficou em Versões.', acao: { rotulo: 'Desfazer', executar: desfazer } });
  }

  return (
    <div className="space-y-4">
      {atual.origem === 'manual' && (
        <div role={atual.desatualizado ? 'alert' : undefined} className={`rounded border bg-white p-3 ${atual.desatualizado ? 'border-fio-positivo' : 'border-linha'}`}>
          <p>{atual.desatualizado ? 'As ligações, as regras ou as opções mudaram depois da sua edição. O programa abaixo ainda não tem essas mudanças.' : 'Você editou este código. Ele não muda mais sozinho quando as ligações ou as regras mudam.'}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className="botao" aria-expanded={comparar} onClick={() => setComparar(!comparar)}>{comparar ? 'Fechar comparação' : 'Comparar com o gerado'}</button>
            <button type="button" className="botao" onClick={voltarAoGerado}>Voltar ao código gerado</button>
            {atual.desatualizado && <button type="button" className="botao" onClick={() => alterar((c) => (c.codigo.manual ? { ...c, codigo: { ...c.codigo, manual: { ...c.codigo.manual, assinatura: assinarCodigo(codigoAtual(c, catalogo).gerado.arquivos) } } } : c))}>Já ajustei o meu código</button>}
          </div>
          {comparar && <Comparacao antes={atual.gerado.arquivos} depois={atual.arquivos} legenda="Em verde, o que está só no seu código. Em vermelho, o que está só no gerado." />}
        </div>
      )}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Arquivos {...{ atual, alterar }} aberto={arquivo.nome} abrir={setAberto} />
            <span className="ml-auto flex flex-wrap gap-2">
              <button type="button" className="botao" onClick={() => void copiar(arquivo.texto).then((ok) => avisar(ok ? { texto: 'Código copiado' } : { texto: 'O navegador não permitiu copiar. Selecione o texto e use Ctrl+C.', erro: true }))}><Copy size={18} aria-hidden />Copiar</button>
              <button type="button" className="botao" onClick={() => baixar(nomeNoSketch(arquivo, sketch), arquivo.texto, 'text/plain')}><Download size={18} aria-hidden />Baixar {arquivo.nome.slice(arquivo.nome.lastIndexOf('.'))}</button>
              <button type="button" className="botao" title="Pasta pronta para abrir no Arduino IDE" onClick={() => baixar(`${sketch}.zip`, zipDoSketch(conteudo.nome, atual.arquivos), 'application/zip')}><FolderDown size={18} aria-hidden />Baixar pasta</button>
            </span>
          </div>
          <EditorCodigo nome={arquivo.nome} texto={arquivo.texto} achados={doArquivo} aoMudar={editar} aoSelecionar={setSelecao} irPara={irPara} />
          <label className="mt-2 flex min-h-10 w-max items-center gap-2"><input type="checkbox" className="size-5 accent-mascara" checked={conteudo.codigo.didatico} onChange={(e) => alterar((c) => ({ ...c, codigo: { ...c.codigo, didatico: e.target.checked } }))} />Comentários didáticos no código gerado</label>
        </div>
        <div className="space-y-6">
          <section aria-label="Verificação do código">
            <h2>Verificação</h2>
            {atual.gerado.problemas.length + achados.length === 0 && <p className="mt-1">Nenhum problema encontrado.</p>}
            <ul className="mt-1 space-y-2">
              {achados.map((a, i) => <li key={i}><button type="button" className="text-left hover:underline" onClick={() => { setAberto(a.arquivo); setIrPara({ linha: a.linha }); }}><strong className="text-fio-positivo">Erro, {a.arquivo === ARQUIVO_PRINCIPAL ? '' : `${a.arquivo}, `}linha {a.linha}.</strong> {a.texto}</button></li>)}
              {atual.gerado.problemas.map((p, i) => <li key={`g${i}`}><strong className={p.nivel === 'erro' ? 'text-fio-positivo' : ''}>{p.nivel === 'erro' ? 'Erro no projeto.' : 'Atenção.'}</strong> {p.texto}</li>)}
            </ul>
            <p className="mt-2 text-sm text-grafite">Confere pinos, chaves e funções obrigatórias. O compilador confere o resto.</p>
          </section>
          <PainelCompilacao c={c} estado={estado} placaId={conteudo.placaId} bibliotecas={bibliotecas.filter((b) => b.conhecida).map((b) => b.nome)} aoInstalar={consultar} irPara={(nome, linha) => { setAberto(nome); setIrPara({ linha }); }} />
          {c.resultado?.ok && <p><Link className="link" to="?vista=gravar">Gravar na placa</Link></p>}
          <section aria-label="Bibliotecas">
            <h2>Bibliotecas</h2>
            {bibliotecas.length === 0 ? <p className="mt-1">Nenhuma para instalar.</p> : <>
              <ul className="mt-1 list-disc pl-5">{bibliotecas.map((b) => <li key={b.nome}>{b.nome}{!b.conhecida && ' (não reconhecida)'}</li>)}</ul>
              <p className="mt-2 text-sm text-grafite">Para compilar no Arduino IDE, instale pelo Gerenciador de Bibliotecas dele.</p>
            </>}
          </section>
          <Explicacao trecho={selecao} codigo={arquivo.texto} />
        </div>
      </div>
    </div>
  );
}

function Arquivos({ atual, aberto, abrir, alterar }: { atual: CodigoAtual; aberto: string; abrir: (n: string) => void; alterar: PropsAba['alterar'] }) {
  const catalogo = useCatalogo();
  const [novo, setNovo] = useState<string | null>(null);
  const [erro, setErro] = useState('');
  function criar(e: FormEvent) {
    e.preventDefault();
    const r = Arquivo.shape.nome.safeParse(novo?.trim());
    if (!r.success) { setErro('Use letras, números, _ ou -, com final .h, .cpp ou .ino.'); return; }
    if (atual.arquivos.some((a) => a.nome.toLowerCase() === r.data.toLowerCase())) { setErro('Já existe um arquivo com esse nome.'); return; }
    alterar((c) => editarArquivos(c, catalogo, (l) => [...l, { nome: r.data, texto: r.data.endsWith('.h') ? '#pragma once\n\n' : '' }]));
    abrir(r.data); setNovo(null); setErro('');
  }
  return (
    <div role="group" aria-label="Arquivos" className="flex flex-wrap items-center gap-1">
      {atual.arquivos.map((a) => <button key={a.nome} type="button" aria-pressed={a.nome === aberto} onClick={() => abrir(a.nome)} className="min-h-10 rounded px-3 font-medium hover:bg-manta aria-pressed:bg-linha">{a.nome}</button>)}
      {aberto !== ARQUIVO_PRINCIPAL && <button type="button" className="botao-icone" title="Remover arquivo" aria-label={`Remover ${aberto}`} onClick={() => { alterar((c) => editarArquivos(c, catalogo, (l) => l.filter((a) => a.nome !== aberto))); abrir(ARQUIVO_PRINCIPAL); }}><Trash2 size={18} /></button>}
      {novo === null
        ? <button type="button" className="botao-icone" title="Novo arquivo" aria-label="Novo arquivo" disabled={atual.arquivos.length >= 12} onClick={() => setNovo('')}><Plus size={18} /></button>
        : <form onSubmit={criar} className="flex flex-wrap items-center gap-1"><input autoFocus aria-label="Nome do arquivo" className="campo w-40" placeholder="funcoes.h" value={novo} onChange={(e) => setNovo(e.target.value)} /><button className="botao">Criar</button><button type="button" className="botao" onClick={() => { setNovo(null); setErro(''); }}>Cancelar</button>{erro && <span role="alert" className="text-fio-positivo">{erro}</span>}</form>}
    </div>
  );
}

function Explicacao({ trecho, codigo }: { trecho: string; codigo: string }) {
  const ia = useIa();
  const [resposta, setResposta] = useState<{ trecho: string; texto?: string; erro?: string } | null>(null);
  const termos = useMemo(() => explicarTrecho(trecho), [trecho]);
  const daIa = resposta?.trecho === trecho ? resposta : null;
  async function perguntar() {
    setResposta({ trecho });
    try { const { texto } = await api.explicarComIa(trecho.slice(0, 5000), codigo.slice(0, 60_000)); setResposta((r) => (r?.trecho === trecho ? { trecho, texto } : r)); }
    catch (e) { setResposta((r) => (r?.trecho === trecho ? { trecho, erro: mensagem(e) } : r)); }
  }
  return (
    <section aria-label="Explicação do trecho">
      <h2>Entender um trecho</h2>
      {!trecho.trim() ? <p className="mt-1 text-grafite">Selecione uma parte do código para ver o que cada comando faz.</p> : <>
        {termos.length === 0 && <p className="mt-1">Nenhum comando conhecido nesse trecho. Selecione a linha inteira.</p>}
        <dl className="mt-1 max-h-80 space-y-2 overflow-y-auto">{termos.map((t) => <div key={t.termo}><dt className="font-medium">{t.termo}</dt><dd>{t.texto}</dd></div>)}</dl>
        {ia?.ativa && !ia.problema && !daIa && <button type="button" className="botao mt-3" onClick={() => void perguntar()}>Explicar com IA{ia.local ? '' : ` (envia o código a ${ia.destino})`}</button>}
        {daIa && <div className="mt-3 border-t border-linha pt-3" aria-live="polite">{daIa.erro ? <p className="text-fio-positivo">{daIa.erro}</p> : daIa.texto ? <><p className="whitespace-pre-wrap">{daIa.texto}</p><p className="mt-1 text-sm text-grafite">Resposta de IA. Confira antes de usar.</p></> : <p>Aguardando a IA…</p>}</div>}
      </>}
    </section>
  );
}

function Versoes({ conteudo, alterar, desfazer }: PropsAba) {
  const catalogo = useCatalogo();
  const avisar = useAvisar();
  const [nome, setNome] = useState('');
  const [comparada, setComparada] = useState('');
  const { versoes } = conteudo.codigo;
  const atual = useMemo(() => codigoAtual(conteudo, catalogo), [conteudo, catalogo]);
  function guardar(e: FormEvent) {
    e.preventDefault();
    if (!nome.trim()) return;
    alterar((c) => guardarVersao(c, codigoAtual(c, catalogo).arquivos, nome.trim()));
    setNome('');
  }
  function restaurar(arquivos: TipoArquivo[]) {
    alterar((c) => ({ ...c, codigo: { ...c.codigo, manual: { arquivos, assinatura: assinarCodigo(codigoAtual(c, catalogo).gerado.arquivos) } } }));
    avisar({ texto: 'Versão restaurada', acao: { rotulo: 'Desfazer', executar: desfazer } });
  }
  return (
    <div className="max-w-4xl">
      <form onSubmit={guardar} className="flex flex-wrap items-end gap-2">
        <label className="min-w-56 flex-1 font-medium">Nome da versão<input className="campo mt-1 font-normal" maxLength={120} value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Funcionando na bancada" /></label>
        <button className="botao botao-principal">Guardar versão atual</button>
      </form>
      {versoes.length === 0 && <p className="mt-5">Nenhuma versão guardada. Guarde uma antes de mudar um código que já funciona.</p>}
      <ul className="mt-4 divide-y divide-linha" aria-label="Versões do código">
        {versoes.map((v) => (
          <li key={v.id} className="py-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="min-w-48 flex-1"><strong className="font-medium">{v.nome}</strong><span className="block text-grafite">{new Date(v.criadaEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span></span>
              <button type="button" className="botao" aria-expanded={comparada === v.id} aria-label={`Comparar ${v.nome} com a atual`} onClick={() => setComparada(comparada === v.id ? '' : v.id)}>Comparar com a atual</button>
              <button type="button" className="botao" aria-label={`Restaurar ${v.nome}`} onClick={() => restaurar(v.arquivos)}>Restaurar</button>
              <button type="button" className="botao-icone" title="Excluir versão" aria-label={`Excluir ${v.nome}`} onClick={() => { alterar((c) => ({ ...c, codigo: { ...c.codigo, versoes: c.codigo.versoes.filter((x) => x.id !== v.id) } })); avisar({ texto: 'Versão excluída', acao: { rotulo: 'Desfazer', executar: desfazer } }); }}><Trash2 size={18} /></button>
            </div>
            {comparada === v.id && <Comparacao antes={v.arquivos} depois={atual.arquivos} legenda="Em verde, o que está só no código atual. Em vermelho, o que está só nesta versão." />}
          </li>
        ))}
      </ul>
      <p className="mt-4 text-grafite">As versões guardam só o código. <Link className="link" to="?vista=programa">Ver o programa atual</Link></p>
    </div>
  );
}
