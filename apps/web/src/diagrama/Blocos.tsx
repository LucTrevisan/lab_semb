import { diagramaBlocos, PLACA, type BaseCatalogo, type Bloco, type ConteudoProjeto, type Rede } from '@openlab/core';
import { FiguraComponente } from '../partes/FiguraComponente.tsx';
import type { Selecao } from './Diagrama.tsx';
import { limites, type Caixa } from './geometria.ts';
import { Quadro } from './Quadro.tsx';

const W = 190, H = 76, VAO = 26, COLUNA = 330;
const FUNDO: Record<Bloco['grupo'], string> = { entrada: '#cfe9d6', saida: '#fbdcc0', comunicacao: '#cfe0f8', alimentacao: '#f8d3d0' };
const NOME: Record<Bloco['grupo'], string> = { entrada: 'Entradas', saida: 'Saídas', comunicacao: 'Comunicação', alimentacao: 'Alimentação' };

interface Props { conteudo: ConteudoProjeto; catalogo: BaseCatalogo; redes: Rede[]; selecao: Selecao; aoSelecionar: (s: Selecao) => void }

export function Blocos({ conteudo, catalogo, redes, selecao, aoSelecionar }: Props) {
  const { blocos, elos } = diagramaBlocos(conteudo, catalogo, redes);
  const placa = catalogo.placas.find((p) => p.id === conteudo.placaId);
  const caixas = new Map<string, Caixa>();
  const titulos: { texto: string; x: number; y: number }[] = [];
  if (placa) caixas.set(PLACA, { x: -W / 2, y: -55, w: W, h: 110 });

  const coluna = (lista: Bloco[], x: number, titulo: string) => {
    const total = lista.length * H + (lista.length - 1) * VAO;
    lista.forEach((b, i) => caixas.set(b.item.id, { x: x - W / 2, y: -total / 2 + i * (H + VAO), w: W, h: H }));
    if (lista.length) titulos.push({ texto: titulo, x, y: -total / 2 - 16 });
    return total / 2;
  };
  const grupo = (g: Bloco['grupo']) => blocos.filter((b) => b.grupo === g);
  const saidas = grupo('saida');
  const alturas = [55, coluna(grupo('entrada'), -COLUNA, NOME.entrada), coluna(saidas.filter((b) => b.distancia < 2), COLUNA, NOME.saida), coluna(saidas.filter((b) => b.distancia >= 2), COLUNA * 2, 'Cargas acionadas')];
  const linha = (lista: Bloco[], y: number, titulo: string) => {
    lista.forEach((b, i) => caixas.set(b.item.id, { x: (i - (lista.length - 1) / 2) * (W + 40) - W / 2, y, w: W, h: H }));
    if (lista.length) titulos.push({ texto: titulo, x: 0, y: y - 12 });
  };
  const meia = Math.max(...alturas) + 90;
  linha(grupo('alimentacao'), -meia - H, NOME.alimentacao);
  linha(grupo('comunicacao'), meia, NOME.comunicacao);

  if (!blocos.length) return <p className="rounded border border-linha bg-white p-5">Adicione sensores, atuadores ou módulos para ver o diagrama de blocos.</p>;
  const todos = limites([...caixas.values()]);
  return (
    <Quadro rotulo="Diagrama de blocos" limites={{ ...todos, y: todos.y - 30, h: todos.h + 30 }} chave="blocos" aoClicarFundo={() => aoSelecionar(null)}
      aoPressionar={(e) => {
        const id = (e.target as Element).closest<SVGElement>('[data-elemento]')?.dataset.elemento;
        if (id) aoSelecionar({ tipo: 'elemento', id });
        return !!id;
      }}>
      {elos.map((e) => {
        const a = caixas.get(e.a), b = caixas.get(e.b);
        if (!a || !b) return null;
        const horizontal = Math.abs(a.x - b.x) > W;
        const p = (c: Caixa, o: Caixa) => horizontal ? { x: c.x + (o.x > c.x ? c.w : 0), y: c.y + c.h / 2 } : { x: c.x + c.w / 2, y: c.y + (o.y > c.y ? c.h : 0) };
        const [i, f] = [p(a, b), p(b, a)];
        const [mx, my] = [(i.x + f.x) / 2, (i.y + f.y) / 2];
        const alimenta = e.rotulo === 'Alimentação';
        return (
          <g key={`${e.a} ${e.b}`}>
            <path d={horizontal ? `M${i.x} ${i.y}C${mx} ${i.y} ${mx} ${f.y} ${f.x} ${f.y}` : `M${i.x} ${i.y}C${i.x} ${my} ${f.x} ${my} ${f.x} ${f.y}`} fill="none" stroke={alimenta ? '#c62f26' : '#4b5d67'} strokeWidth="2.500" />
            <text x={mx} y={my + 4} textAnchor="middle" fontSize="13" className="serigrafia" fill="#17262e" stroke="#fff" strokeWidth="5" paintOrder="stroke">{e.rotulo}</text>
          </g>
        );
      })}
      {titulos.map((t) => <text key={t.texto} x={t.x} y={t.y} textAnchor="middle" fontSize="14" fontWeight="600" fill="#4b5d67">{t.texto}</text>)}
      {placa && (() => { const c = caixas.get(PLACA)!; return (
        <g data-elemento={PLACA} className="cursor-pointer">
          <rect {...caixa(c)} rx="8" fill="#14294b" stroke={selecao?.id === PLACA ? '#f2b705' : 'none'} strokeWidth="5" />
          <text x="0" y="-4" textAnchor="middle" fontSize="15" fontWeight="600" fill="#fff">{placa.nome.replace(/ \(.*/, '')}</text>
          <text x="0" y="18" textAnchor="middle" fontSize="13" fill="#fff">Controlador</text>
        </g>); })()}
      {blocos.map((b) => { const c = caixas.get(b.item.id)!; const ligado = elos.some((e) => e.a === b.item.id || e.b === b.item.id); return (
        <g key={b.item.id} data-elemento={b.item.id} className="cursor-pointer">
          <rect {...caixa(c)} rx="6" fill={FUNDO[b.grupo]} stroke={selecao?.id === b.item.id ? '#f2b705' : '#4b5d67'} strokeWidth={selecao?.id === b.item.id ? 5 : 1.2} strokeDasharray={ligado ? undefined : '6 5'} />
          <FiguraComponente componente={b.componente} parametros={b.item.parametros} caixa={{ x: c.x + 4, y: c.y + 14, width: 60, height: 48 }} />
          <foreignObject x={c.x + 66} y={c.y + 4} width={W - 70} height={H - 8}>
            <div className="flex h-full flex-col justify-center text-[13px] leading-tight text-tinta"><strong>{b.item.ref}</strong><span>{b.componente.nome}</span>{!ligado && <em className="not-italic text-fio-positivo">sem ligação</em>}</div>
          </foreignObject>
        </g>); })}
    </Quadro>
  );
}
const caixa = (c: Caixa) => ({ x: c.x, y: c.y, width: c.w, height: c.h });
