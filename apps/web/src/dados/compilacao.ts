import { assinar, type Arquivo } from '@openlab/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { mensagem } from './api.ts';
import { firmware, type ResultadoCompilacao } from './firmware.ts';

// Compilar demora. O resultado vale para qualquer etapa do projeto enquanto o programa e a placa não mudarem.
const prontas = new Map<string, ResultadoCompilacao>(), MAX_PRONTAS = 6;
const chaveDe = (placaId: string, arquivos: Arquivo[]) => `${placaId}:${assinar(arquivos)}`;
const guardar = (k: string, r: ResultadoCompilacao) => { prontas.delete(k); prontas.set(k, r); if (prontas.size > MAX_PRONTAS) prontas.delete(prontas.keys().next().value!); };

type Tarefa = 'compilar' | 'gravar' | 'instalar';

/** Tarefas do arduino-cli no servidor. "resultado" é sempre do programa atual: some quando o código muda. */
export function useCompilacao(placaId: string | null, arquivos: Arquivo[]) {
  const [tarefa, setTarefa] = useState<Tarefa | null>(null);
  const [saida, setSaida] = useState('');
  const [erro, setErro] = useState('');
  const [, atualizar] = useState(0);
  const controle = useRef<AbortController | null>(null);
  useEffect(() => () => controle.current?.abort(), []);
  const chave = placaId ? chaveDe(placaId, arquivos) : '';

  const executar = useCallback(async <T,>(qual: Tarefa, f: (sinal: AbortSignal, aoSair: (t: string) => void) => Promise<T>): Promise<T | null> => {
    controle.current?.abort();
    const c = controle.current = new AbortController();
    setTarefa(qual); setSaida(''); setErro('');
    try { return await f(c.signal, (t) => { if (controle.current === c) setSaida((s) => (s + t).slice(-40_000)); }); }
    catch (e) { if (!c.signal.aborted) setErro(mensagem(e)); return null; }
    finally { if (controle.current === c) { controle.current = null; setTarefa(null); } }
  }, []);

  const compilar = useCallback(async (): Promise<ResultadoCompilacao | null> => {
    if (!placaId) return null;
    const pronta = prontas.get(chave);
    if (pronta?.ok) return pronta;
    const r = await executar('compilar', (s, a) => firmware.compilar(placaId, arquivos, s, a));
    if (r) { guardar(chave, r); atualizar((n) => n + 1); }
    return r;
  }, [placaId, arquivos, chave, executar]);
  const gravar = useCallback(async (porta: string): Promise<ResultadoCompilacao | null> => {
    if (!placaId) return null;
    const r = await executar('gravar', (s, a) => firmware.gravar(placaId, arquivos, porta, s, a));
    if (r) { guardar(chave, r); atualizar((n) => n + 1); }
    return r;
  }, [placaId, arquivos, chave, executar]);
  const instalar = useCallback((nomes: string[]) => executar('instalar', (s, a) => firmware.instalar(nomes, s, a)), [executar]);
  return { tarefa, saida, erro, resultado: prontas.get(chave) ?? null, compilar, gravar, instalar, cancelar: useCallback(() => controle.current?.abort(), []) };
}
export type Compilacao = ReturnType<typeof useCompilacao>;
