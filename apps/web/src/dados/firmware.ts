import type { Arquivo } from '@openlab/core';
import { chamar } from './edicao.ts';
import { useCallback, useEffect, useState } from 'react';

export interface ErroCompilador { nivel: 'erro' | 'alerta'; arquivo: string; linha: number; coluna: number; texto: string }
export type Binario = { formato: 'hex' | 'uf2'; dados: string } | { formato: 'esp'; modoFlash: string; frequencia: string; tamanho: string; partes: { endereco: number; dados: string }[] };
export interface ResultadoCompilacao {
  ok: boolean; erros: ErroCompilador[]; binario: Binario | null; faltando: string[];
  tamanho: { programa: number; programaMax: number; memoria: number | null; memoriaMax: number | null } | null;
}
export type EstadoFirmware = { ativo: false; local: boolean } | { ativo: true; local: boolean; versao: string; bibliotecas: string[]; placas: string[]; problema: string | null };
export interface PortaSerial { porta: string; nome: string; placa: string | null }

type Evento = { tipo: 'saida'; texto: string } | { tipo: 'fila'; antes: number } | { tipo: 'fim'; resultado: unknown } | { tipo: 'erro'; mensagem: string };

async function erroDe(r: Response): Promise<Error> { const d = await r.json().catch(() => null) as { mensagem?: string } | null; return new Error(d?.mensagem ?? `O servidor respondeu com o erro ${r.status}.`); }
const SEM_SERVIDOR = 'Sem resposta do servidor. Verifique se o Lab IoT está em execução.';

/** Pedido demorado: o servidor manda uma linha JSON por evento. */
async function acompanhar<T>(url: string, corpo: object, sinal: AbortSignal, aoSair: (texto: string) => void): Promise<T> {
  const r = await chamar(url, { method: 'POST', signal: sinal, headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) }).catch((e: Error) => { throw e.name === 'AbortError' ? e : new Error(SEM_SERVIDOR); });
  if (!r.ok || !r.body) throw await erroDe(r);
  const leitor = r.body.pipeThrough(new TextDecoderStream()).getReader();
  let resto = '';
  for (;;) {
    const { done, value } = await leitor.read();
    const linhas = (resto + (value ?? '')).split('\n');
    resto = linhas.pop()!;
    for (const l of linhas) {
      if (!l) continue;
      const e = JSON.parse(l) as Evento;
      if (e.tipo === 'fim') return e.resultado as T;
      if (e.tipo === 'erro') throw new Error(e.mensagem);
      aoSair(e.tipo === 'fila' ? `Na fila do compilador, com ${e.antes} à frente.\n` : e.texto);
    }
    if (done) throw new Error('A ligação com o servidor caiu no meio da tarefa.');
  }
}
async function ler<T>(url: string): Promise<T> { const r = await chamar(url).catch(() => { throw new Error(SEM_SERVIDOR); }); if (!r.ok) throw await erroDe(r); return r.json() as Promise<T>; }

export const firmware = {
  estado: () => ler<EstadoFirmware>('/api/firmware'),
  portas: () => ler<PortaSerial[]>('/api/firmware/portas'),
  compilar: (placaId: string, arquivos: Arquivo[], sinal: AbortSignal, aoSair: (t: string) => void) => acompanhar<ResultadoCompilacao>('/api/firmware/compilar', { placaId, arquivos }, sinal, aoSair),
  gravar: (placaId: string, arquivos: Arquivo[], porta: string, sinal: AbortSignal, aoSair: (t: string) => void) => acompanhar<ResultadoCompilacao>('/api/firmware/gravar', { placaId, arquivos, porta }, sinal, aoSair),
  instalar: (nomes: string[], sinal: AbortSignal, aoSair: (t: string) => void) => acompanhar<{ nomes: string[] }>('/api/firmware/bibliotecas', { nomes }, sinal, aoSair),
};

/** Compilador do servidor, consultado ao abrir a tela. null enquanto carrega ou se a consulta falhar. */
export function useFirmware() {
  const [estado, setEstado] = useState<EstadoFirmware | null>(null);
  const consultar = useCallback(() => firmware.estado().then(setEstado, () => setEstado(null)), []);
  useEffect(() => { let ativo = true; firmware.estado().then((e) => { if (ativo) setEstado(e); }, () => {}); return () => { ativo = false; }; }, []);
  return { estado, consultar };
}
const chave = (n: string) => n.toLowerCase().replace(/[^a-z0-9]/g, '');
/** Bibliotecas do programa que o compilador do servidor ainda não tem. */
export function bibliotecasQueFaltam(nomes: string[], instaladas: string[]): string[] {
  // Estas vêm com o Arduino IDE ou com o pacote da placa.
  const tem = new Set([...instaladas, 'Servo', 'SPI', 'Wire', 'EEPROM', 'WiFi', 'SoftwareSerial'].map(chave));
  return nomes.filter((n) => !tem.has(chave(n)));
}
