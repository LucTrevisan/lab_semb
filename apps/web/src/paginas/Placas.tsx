import type { Placa } from '@openlab/core';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { useCatalogo } from '../dados/contexto.tsx';
import { FotoPlaca } from '../partes/FiguraReal.tsx';
import { Peca3D } from '../partes/Peca3D.tsx';
import { Pinagem } from '../partes/Pinagem.tsx';
import { NaoEncontrada } from './Sobre.tsx';

const volts = (v: number) => `${v.toLocaleString('pt-BR')} V`;
const mm = (p: Placa) => `${p.dimensoesMm.largura.toLocaleString('pt-BR')} × ${p.dimensoesMm.comprimento.toLocaleString('pt-BR')} mm`;

export function Placas() {
  const { placas } = useCatalogo();
  return (
    <div className="max-w-6xl">
      <title>Placas - Lab IoT</title>
      <h1>Placas</h1>
      <div className="painel mt-6 overflow-x-auto">
        <table className="w-full min-w-3xl text-left">
          <thead className="border-b border-linha text-sm text-grafite"><tr>{['Placa', 'Lógica', 'GPIOs', 'ADC', 'Sem fio', 'Tamanho aproximado'].map((t) => <th key={t} className="py-2 pr-4 font-semibold">{t}</th>)}</tr></thead>
          <tbody className="divide-y divide-linha">
            {placas.map((p) => (
              <tr key={p.id} className="align-top">
                <td className="py-3 pr-4"><div className="flex gap-4"><FotoPlaca placa={p} className="h-18 w-24 shrink-0" /><div><Link to={`/placas/${p.id}`} className="link text-base">{p.nome}</Link><p className="max-w-md text-sm text-grafite">{p.resumo}</p></div></div></td>
                <td className="py-3 pr-4 whitespace-nowrap">{volts(p.tensaoLogica)}</td>
                <td className="py-3 pr-4 tabular-nums">{p.pinos.filter((x) => x.tipo === 'gpio').length}</td>
                <td className="py-3 pr-4 tabular-nums">{p.pinos.filter((x) => x.funcoes.some((f) => f.tipo === 'adc')).length}</td>
                <td className="py-3 pr-4">{p.semFio.length ? p.semFio.map((s) => <span key={s} className="block">{s}</span>) : 'Não tem'}</td>
                <td className="py-3 whitespace-nowrap tabular-nums">{mm(p)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function Dado({ termo, children }: { termo: string; children: ReactNode }) {
  return <div className="border-t border-linha py-2"><dt className="text-sm text-grafite">{termo}</dt><dd>{children}</dd></div>;
}
export function LinkExterno({ titulo, url }: { titulo: string; url: string }) {
  return <a className="link inline-flex items-center gap-1.5" href={url} target="_blank" rel="noreferrer">{titulo}<ExternalLink size={15} aria-label="(abre em outra aba, requer internet)" /></a>;
}
export const Voltar = ({ para, children }: { para: string; children: ReactNode }) =>
  <Link to={para} className="mb-3 inline-flex min-h-9 items-center gap-1.5 font-medium text-mascara hover:underline"><ArrowLeft size={18} aria-hidden />{children}</Link>;

export function DetalhePlaca() {
  const { id } = useParams();
  const p = useCatalogo().placas.find((x) => x.id === id);
  if (!p) return <NaoEncontrada />;
  return (
    <div className="max-w-[100rem]">
      <title>{`${p.nome} - Lab IoT`}</title>
      <Voltar para="/placas">Placas</Voltar>
      <h1>{p.nome}</h1>
      <p className="mt-2 max-w-prose">{p.resumo}</p>
      <section className="painel mt-6"><Peca3D key={p.id} id={p.id} nome={p.nome} reserva={<FotoPlaca placa={p} className="mx-auto h-full" />} /></section>
      <section className="painel mt-5"><h2 className="mb-3">Pinagem</h2><Pinagem key={p.id} placa={p} /></section>
      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <section className="painel">
          <h2 className="mb-3">Especificações</h2>
          <dl>
            <Dado termo="Microcontrolador">{p.mcu.modelo}</Dado>
            <Dado termo="Processador">{p.mcu.nucleo}, {p.mcu.clockMHz} MHz</Dado>
            <Dado termo="Memória">Flash {p.mcu.flash}, RAM {p.mcu.ram}</Dado>
            <Dado termo="Sem fio">{p.semFio.join(', ') || 'Não tem'}</Dado>
            <Dado termo="USB">{p.usb}</Dado>
            <Dado termo="Tamanho aproximado">{mm(p)}</Dado>
          </dl>
          <p className="mt-2 flex flex-col items-start gap-2"><LinkExterno {...p.datasheet} /><LinkExterno {...p.documentacao} /></p>
        </section>
        <section className="painel">
          <h2 className="mb-3">Alimentação e limites</h2>
          <dl>
            <Dado termo="Tensão lógica">{volts(p.tensaoLogica)}. {p.toleraEntrada5V ? 'Aceita entradas de 5 V.' : 'Não aceita 5 V nas entradas.'}</Dado>
            <Dado termo="Corrente máxima por GPIO">{p.correnteGpio.maximaMa} mA. {p.correnteGpio.nota}</Dado>
            {p.alimentacao.map((a) => <Dado key={a.pino} termo={`${a.pino}, ${a.faixa}`}>{a.nota}</Dado>)}
          </dl>
        </section>
        <section className="painel">
          <h2 className="mb-3">Antes de usar</h2>
          <ul className="list-disc space-y-2 pl-5">{p.limitacoes.map((l) => <li key={l}>{l}</li>)}</ul>
        </section>
      </div>
    </div>
  );
}
