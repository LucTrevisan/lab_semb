import { ARQUIVO_PRINCIPAL } from '@openlab/core';
import { Hammer, X } from 'lucide-react';
import type { Compilacao } from '../dados/compilacao.ts';
import { DEMO } from '../dados/edicao.ts';
import { bibliotecasQueFaltam, type EstadoFirmware } from '../dados/firmware.ts';

const kb = (n: number) => `${(n / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} KB`;
const NOME_TAREFA = { compilar: 'Compilando…', gravar: 'Compilando e gravando…', instalar: 'Instalando bibliotecas…' };

export function motivoSemCompilador(estado: EstadoFirmware | null, placaId: string | null): string | null {
  if (!placaId) return 'Escolha a placa do projeto em Componentes.';
  if (!estado) return 'Consultando o compilador…';
  if (!estado.ativo) return DEMO ? 'Compilar fica na versão instalada. Aqui, baixe a pasta em Programa e compile no Arduino IDE.' : 'Este servidor não tem o arduino-cli. Instale o Arduino IDE ou o arduino-cli no computador do servidor e reinicie o lab_IoT, ou baixe a pasta e compile no Arduino IDE.';
  if (estado.problema) return `O compilador do servidor falhou: ${estado.problema}`;
  if (!estado.placas.includes(placaId)) return 'O servidor não tem o pacote desta placa. Instale-o no computador do servidor pelo Gerenciador de Placas do Arduino IDE.';
  return null;
}

/** Compilação de verdade, no servidor, com os erros ligados às linhas do programa. */
export function PainelCompilacao({ c, estado, placaId, bibliotecas, irPara, aoInstalar }: { c: Compilacao; estado: EstadoFirmware | null; placaId: string | null; bibliotecas: string[]; irPara?: (arquivo: string, linha: number) => void; aoInstalar: () => void }) {
  const motivo = motivoSemCompilador(estado, placaId), r = c.resultado;
  const faltam = estado?.ativo && !motivo ? bibliotecasQueFaltam(bibliotecas, estado.bibliotecas) : [];
  const erros = r?.erros.filter((e) => e.nivel === 'erro') ?? [], alertas = r?.erros.filter((e) => e.nivel === 'alerta') ?? [];
  const linha = (e: (typeof erros)[number]) => `${e.arquivo === ARQUIVO_PRINCIPAL ? '' : `${e.arquivo}, `}linha ${e.linha}`;
  return (
    <section aria-label="Compilação">
      <h2>Compilação</h2>
      {motivo ? <p className="mt-1">{motivo}</p> : <>
        {faltam.length > 0 && !c.tarefa && (
          <div className="mt-2 aviso">
            <p>Falta no servidor: {faltam.join(', ')}.</p>
            <button type="button" className="botao mt-2" onClick={() => void c.instalar(faltam).then((ok) => { if (ok) aoInstalar(); })}>Baixar e instalar</button>
          </div>
        )}
        {c.tarefa
          ? <div className="mt-2 flex items-center gap-2" role="status"><span className="flex-1">{NOME_TAREFA[c.tarefa]}</span><button type="button" className="botao" onClick={c.cancelar}><X size={18} aria-hidden />Cancelar</button></div>
          : <button type="button" className="botao mt-2" disabled={r?.ok} onClick={() => void c.compilar()}><Hammer size={18} aria-hidden />{r?.ok ? 'Compilado' : 'Compilar'}</button>}
        {!c.tarefa && !r && !c.erro && <p className="mt-2 text-sm text-grafite">A primeira compilação de uma placa ESP32 pode levar vários minutos.</p>}
        {c.erro && <p role="alert" className="mt-2 whitespace-pre-wrap text-fio-positivo">{c.erro}</p>}
        {r && !c.tarefa && <div role="status" data-compilacao={r.ok ? 'ok' : 'erro'} className="mt-2">
          {r.ok ? <p><strong>O programa compilou.</strong>{r.tamanho && ` Ocupa ${kb(r.tamanho.programa)} de ${kb(r.tamanho.programaMax)} (${Math.round((r.tamanho.programa / r.tamanho.programaMax) * 100)} %)${r.tamanho.memoria !== null && r.tamanho.memoriaMax ? ` e ${kb(r.tamanho.memoria)} de ${kb(r.tamanho.memoriaMax)} da memória de trabalho` : ''}.`}</p>
            : <p><strong className="text-fio-positivo">O programa não compilou.</strong>{!erros.length && ' Veja a saída do compilador.'}</p>}
          <ul className="mt-1 space-y-2">{[...erros, ...alertas].slice(0, 20).map((e, i) => {
            const corpo = <><strong className={e.nivel === 'erro' ? 'text-fio-positivo' : ''}>{e.nivel === 'erro' ? 'Erro' : 'Alerta'}{e.linha > 0 && `, ${linha(e)}`}.</strong> <span lang={e.linha > 0 ? 'en' : undefined}>{e.texto}</span></>;
            return <li key={i} className="break-words">{irPara && e.linha > 0 ? <button type="button" className="text-left hover:underline" onClick={() => irPara(e.arquivo, e.linha)}>{corpo}</button> : corpo}</li>;
          })}</ul>
          {erros.some((e) => e.linha > 0) && <p className="mt-1 text-sm text-grafite">As mensagens são do compilador, em inglês.</p>}
        </div>}
      </>}
      {c.saida && <details className="mt-2" open={c.tarefa !== null && c.tarefa !== 'compilar'}><summary className="min-h-9 font-medium">Saída do arduino-cli</summary><pre lang="en" className="max-h-56 overflow-auto rounded border border-linha bg-white p-2 text-xs whitespace-pre-wrap">{c.saida}</pre></details>}
    </section>
  );
}
