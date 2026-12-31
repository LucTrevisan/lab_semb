import { CATEGORIAS, type Categoria, type Componente } from '@openlab/core';
import { Link, useParams, useSearchParams } from 'react-router';
import { contem } from '../dados/api.ts';
import { useCatalogo } from '../dados/contexto.tsx';
import { FiguraReal } from '../partes/FiguraReal.tsx';
import { Peca3D } from '../partes/Peca3D.tsx';
import { Dado, LinkExterno, Voltar } from './Placas.tsx';
import { NaoEncontrada } from './Sobre.tsx';

const n = (v: number) => v.toLocaleString('pt-BR');
export const faixaTensao = (c: Componente) => !c.tensao ? 'Não se aplica' : c.tensao.min === c.tensao.max ? `${n(c.tensao.min)} V` : c.tensao.min === 0 ? `Até ${n(c.tensao.max)} V` : `${n(c.tensao.min)} a ${n(c.tensao.max)} V`;
export const filtrar = (lista: Componente[], busca: string, categoria: string) =>
  lista.filter((c) => (!categoria || c.categoria === categoria) && contem(`${c.nome} ${c.descricao} ${CATEGORIAS[c.categoria]}`, busca));

const TIPO_PINO: Record<Componente['pinos'][number]['tipo'], string> = {
  alimentacao: 'Alimentação', gnd: 'GND', digital: 'Digital', analogico: 'Analógico', i2c: 'I2C', spi: 'SPI', uart: 'UART', potencia: 'Potência', passivo: 'Terminal', nc: 'Sem conexão',
};

export function Componentes() {
  const { componentes } = useCatalogo();
  const [params, setParams] = useSearchParams();
  const busca = params.get('busca') ?? '', categoria = params.get('categoria') ?? '';
  const mudar = (chave: string, valor: string) => setParams((p) => { if (valor) p.set(chave, valor); else p.delete(chave); return p; }, { replace: true });
  const visiveis = filtrar(componentes, busca, categoria);
  return (
    <div className="max-w-6xl">
      <title>Componentes - lab_IoT</title>
      <h1>Componentes</h1>
      <div className="mt-6 flex flex-wrap gap-3">
        <label className="min-w-64 flex-1 font-medium">Buscar<input type="search" className="campo mt-1 font-normal" placeholder="Ex.: temperatura" value={busca} onChange={(e) => mudar('busca', e.target.value)} /></label>
        <label className="font-medium">Categoria
          <select className="campo mt-1 font-normal" value={categoria} onChange={(e) => mudar('categoria', e.target.value)}>
            <option value="">Todas</option>{Object.entries(CATEGORIAS).map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
          </select>
        </label>
      </div>
      {visiveis.length === 0 && <p className="mt-6">Nenhum componente corresponde à busca. Tente outro termo ou outra categoria.</p>}
      {(Object.keys(CATEGORIAS) as Categoria[]).map((cat) => {
        const itens = visiveis.filter((c) => c.categoria === cat);
        return itens.length > 0 && (
          <section key={cat} className="mt-7">
            <h2 className="mb-3">{CATEGORIAS[cat]}</h2>
            <ul className="grid gap-x-6 rounded-md border border-linha bg-folha px-3 py-2 sm:grid-cols-2 xl:grid-cols-3">
              {itens.map((c) => (
                <li key={c.id}><Link to={`/componentes/${c.id}`} className="flex items-center gap-3 rounded p-2 hover:bg-manta">
                  <FiguraReal componente={c} className="h-18 w-24 shrink-0" />
                  <span><span className="block font-medium">{c.nome}</span>{c.tensao && <span className="text-sm text-grafite">{faixaTensao(c)}</span>}</span>
                </Link></li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

export function DetalheComponente() {
  const { id } = useParams();
  const c = useCatalogo().componentes.find((x) => x.id === id);
  if (!c) return <NaoEncontrada />;
  const i = c.corrente;
  return (
    <div className="max-w-6xl">
      <title>{`${c.nome} - lab_IoT`}</title>
      <Voltar para="/componentes">Componentes</Voltar>
      <h1>{c.nome}</h1>
      <p className="mt-2 max-w-prose">{c.descricao}</p>
      <div className="mt-6 grid gap-5 lg:grid-cols-[2fr_3fr]">
        <section className="painel">
          <Peca3D key={c.id} id={c.id} nome={c.nome} reserva={<FiguraReal componente={c} className="mx-auto h-full" />} />
          <dl>
            <Dado termo="Categoria">{CATEGORIAS[c.categoria]}</Dado>
            <Dado termo="Tensão">{faixaTensao(c)}{c.tensao?.nota && `. ${c.tensao.nota}`}</Dado>
            <Dado termo="Corrente">{i ? [i.tipicaMa !== undefined && `${n(i.tipicaMa)} mA típica`, i.maximaMa !== undefined && `${n(i.maximaMa)} mA máxima`].filter(Boolean).join(', ') + (i.nota ? `. ${i.nota}` : '') : 'Depende do circuito'}</Dado>
            {c.parametros.map((p) => <Dado key={p.id} termo={p.nome}>{p.opcoes.join(', ')}</Dado>)}
            {c.bibliotecas.length > 0 && <Dado termo="Bibliotecas Arduino">{c.bibliotecas.join(', ')}</Dado>}
            <Dado termo="Datasheet">{c.datasheet ? <LinkExterno {...c.datasheet} /> : 'Peça genérica. Consulte o datasheet do fabricante da sua unidade.'}</Dado>
          </dl>
        </section>
        <div className="space-y-5">
          {c.pinos.length > 0 && (
            <section className="painel"><h2 className="mb-3">Pinagem</h2>
              <table className="w-full text-left"><thead className="border-b border-linha text-sm text-grafite"><tr>{['Pino', 'Tipo', 'Função'].map((t) => <th key={t} className="py-1.5 pr-4 font-semibold">{t}</th>)}</tr></thead>
                <tbody className="divide-y divide-linha">{c.pinos.map((p) => <tr key={p.id}><td className="py-1.5 pr-4 font-semibold whitespace-nowrap">{p.nome}</td><td className="py-1.5 pr-4 whitespace-nowrap">{TIPO_PINO[p.tipo]}</td><td className="py-1.5">{p.descricao}</td></tr>)}</tbody>
              </table>
            </section>
          )}
          {c.cuidados.length > 0 && <section className="painel"><h2 className="mb-3">Cuidados</h2><ul className="list-disc space-y-1.5 pl-5">{c.cuidados.map((t) => <li key={t}>{t}</li>)}</ul></section>}
          <section className="painel"><h2 className="mb-3">Exemplos de uso</h2><ul className="list-disc space-y-1.5 pl-5">{c.exemplos.map((t) => <li key={t}>{t}</li>)}</ul></section>
        </div>
      </div>
    </div>
  );
}
