import { NOMES_FUNCAO, TIPOS_FUNCAO, type PinoPlaca, type Placa, type TipoFuncao } from '@openlab/core';
import { TriangleAlert } from 'lucide-react';
import { useState } from 'react';

const COR_FUNCAO: Record<TipoFuncao, string> = {
  adc: 'bg-[#cfe9d6] text-[#0f4524]', dac: 'bg-[#c5ebe8] text-[#0b4744]', pwm: 'bg-[#e3d8f3] text-[#432471]',
  i2c: 'bg-[#cfe0f8] text-[#123e78]', spi: 'bg-[#fbdcc0] text-[#6b3205]', uart: 'bg-[#f7d3e0] text-[#711a3c]',
  touch: 'bg-[#eee6b8] text-[#4d4304]', usb: 'bg-[#d6dde0] text-[#2b3a42]', jtag: 'bg-[#d6dde0] text-[#2b3a42]',
};
const TIPO: Record<PinoPlaca['tipo'], string> = {
  gpio: 'Entrada/saída digital', alimentacao: 'Alimentação', gnd: 'Referência (GND)', controle: 'Controle', nc: 'Sem conexão',
};
const COR_PONTO: Record<PinoPlaca['tipo'], string> = {
  gpio: 'bg-[#e2b84a]', alimentacao: 'bg-fio-positivo', gnd: 'bg-fio-gnd', controle: 'bg-[#8b979e]', nc: 'bg-white',
};

type Filtro = TipoFuncao | 'alerta' | null;

export function Pinagem({ placa }: { placa: Placa }) {
  const [filtro, setFiltro] = useState<Filtro>(null);
  const [idPino, setIdPino] = useState<string | null>(null);
  const pino = placa.pinos.find((p) => p.id === idPino);
  const temAlerta = (p: PinoPlaca) => p.avisos.some((a) => a.nivel === 'alerta');
  const atende = (p: PinoPlaca) => !filtro || (filtro === 'alerta' ? temAlerta(p) : p.funcoes.some((f) => f.tipo === filtro));
  const filtros = TIPOS_FUNCAO.filter((t) => placa.pinos.some((p) => p.funcoes.some((f) => f.tipo === t)));

  const coluna = (lado: 'esq' | 'dir') => (
    <ul className={`flex flex-col py-7 ${placa.ladoUsb === 'topo' ? 'justify-end' : 'justify-start'}`} aria-label={lado === 'esq' ? 'Lado esquerdo' : 'Lado direito'}>
      {placa.pinos.filter((p) => p.lado === lado).map((p) => (
        <li key={p.id}>
          <button
            type="button" data-pino={p.id} aria-pressed={p.id === idPino} onClick={() => setIdPino(p.id === idPino ? null : p.id)}
            aria-label={`Pino ${p.rotulo}, ${TIPO[p.tipo]}${temAlerta(p) ? ', com restrição de uso' : ''}`}
            className={`flex h-7 w-full items-center gap-1 rounded-sm hover:bg-manta ${lado === 'esq' ? 'flex-row-reverse' : ''} ${p.id === idPino ? 'bg-multimetro/35' : ''} ${atende(p) ? '' : 'opacity-20'}`}
          >
            <span className={`h-0.5 w-4 shrink-0 ${p.tipo === 'gnd' ? 'bg-fio-gnd ring-1 ring-grafite/60' : p.tipo === 'alimentacao' ? 'bg-fio-positivo' : 'bg-[#8b979e]'}`} />
            {p.gpio !== undefined && <span className="serigrafia shrink-0 text-sm">{placa.prefixoGpio}{p.gpio}</span>}
            {p.tipo === 'alimentacao' && <span className="serigrafia shrink-0 text-sm text-erro">{p.tensao}</span>}
            {temAlerta(p) && <TriangleAlert size={15} className="shrink-0 text-alerta" aria-hidden />}
            {p.funcoes.map((f) => <span key={f.nome} className={`serigrafia shrink-0 rounded-sm px-1.5 text-[13px] leading-5 whitespace-nowrap ${COR_FUNCAO[f.tipo]}`}>{f.nome}</span>)}
          </button>
        </li>
      ))}
    </ul>
  );

  const serigrafia = (lado: 'esq' | 'dir') => (
    <div aria-hidden className={`flex flex-col py-7 ${placa.ladoUsb === 'topo' ? 'justify-end' : 'justify-start'}`}>
      {placa.pinos.filter((p) => p.lado === lado).map((p) => (
        <span key={p.id} className={`serigrafia flex h-7 items-center gap-1.5 text-[13px] text-white ${lado === 'dir' ? 'flex-row-reverse' : ''}`}>
          <span className={`size-3.5 rounded-full ring-2 ring-[#d8c58a] ${COR_PONTO[p.tipo]}`} />{p.rotulo}
        </span>
      ))}
    </div>
  );

  const usb = <span className={`absolute left-1/2 h-6 w-16 -translate-x-1/2 rounded-sm bg-[#b4bec3] ring-1 ring-[#7e8a90] ${placa.ladoUsb === 'topo' ? '-top-2' : '-bottom-2'}`} />;

  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Destacar pinos por função">
        {([null, ...filtros, 'alerta'] as Filtro[]).map((f) => (
          <button key={f ?? 'todos'} type="button" aria-pressed={filtro === f} onClick={() => setFiltro(f)}
            className="min-h-9 rounded border border-linha bg-caixa px-3 font-medium aria-pressed:border-mascara aria-pressed:bg-acao aria-pressed:text-white">
            {f === null ? 'Todos os pinos' : f === 'alerta' ? 'Com restrição' : NOMES_FUNCAO[f]}
          </button>
        ))}
      </div>
      <div className="grid gap-6 2xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="overflow-x-auto pb-2">
          <div className="mx-auto grid w-max grid-cols-[1fr_auto_1fr] py-3">
            {coluna('esq')}
            <div className="relative flex w-52 justify-between rounded-lg px-1.5" style={{ background: placa.cor }}>
              {usb}
              {serigrafia('esq')}
              <div aria-hidden className="absolute inset-0 m-auto grid h-24 w-20 place-items-center rounded-sm bg-black/55 p-1 text-center text-white ring-1 ring-white/20">
                <span className="serigrafia text-sm leading-tight">{placa.mcu.modelo.replace(/ \(.*/, '')}</span>
              </div>
              {serigrafia('dir')}
            </div>
            {coluna('dir')}
          </div>
        </div>
        <div aria-live="polite" className="rounded border border-linha bg-caixa p-4 2xl:self-start">
          {pino ? (
            <>
              <h3 className="text-lg">{pino.rotulo}{pino.gpio !== undefined && pino.rotulo !== placa.prefixoGpio + pino.gpio && ` (${placa.prefixoGpio}${pino.gpio})`}</h3>
              <p className="text-grafite">{pino.direcao === 'entrada' ? 'Somente entrada' : TIPO[pino.tipo]}{pino.tensao && `, ${pino.tensao}`}</p>
              {pino.funcoes.length > 0 && (
                <ul className="mt-3 flex flex-wrap gap-1.5">
                  {pino.funcoes.map((f) => <li key={f.nome} className={`serigrafia rounded-sm px-2 ${COR_FUNCAO[f.tipo]}`}>{NOMES_FUNCAO[f.tipo]}: {f.nome}</li>)}
                </ul>
              )}
              {pino.avisos.map((a) => (
                <p key={a.texto} className="mt-3 flex gap-2">
                  {a.nivel === 'alerta' && <TriangleAlert size={18} className="mt-0.5 shrink-0 text-alerta" aria-label="Atenção:" />}{a.texto}
                </p>
              ))}
            </>
          ) : <p>Selecione um pino para ver funções e restrições.</p>}
        </div>
      </div>
      {placa.remapeavel.length > 0 && (
        <p className="mt-4 max-w-prose text-grafite">
          As etiquetas mostram a posição padrão. Nesta placa, {new Intl.ListFormat('pt-BR').format(placa.remapeavel.map((t) => NOMES_FUNCAO[t]))} {placa.remapeavel.length > 1 ? 'podem' : 'pode'} ser atribuído{placa.remapeavel.length > 1 ? 's' : ''} por software a outros GPIOs de saída.
        </p>
      )}
    </div>
  );
}
