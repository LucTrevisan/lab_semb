import type { ResumoProjeto } from '@openlab/core';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api, mensagem } from '../dados/api.ts';
import { useAvisar, useCatalogo } from '../dados/contexto.tsx';
import { CarrosselProjetos } from '../partes/CarrosselProjetos.tsx';
import { NovoProjeto } from '../partes/NovoProjeto.tsx';

const data = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
export const formatarData = (iso: string) => data.format(new Date(iso));

export function Painel() {
  const { placas } = useCatalogo();
  const [recentes, setRecentes] = useState<ResumoProjeto[] | null>(null);
  const [erro, setErro] = useState('');
  const navegar = useNavigate();
  const avisar = useAvisar();
  useEffect(() => { api.listar(false).then((l) => setRecentes(l.slice(0, 6)), (e) => setErro(mensagem(e))); }, []);

  return (
    <div className="max-w-6xl">
      <title>Painel - lab_IoT</title>
      <h1>O que vamos montar hoje?</h1>
      <div className="mt-6">
        <section className="painel">
          <NovoProjeto />
          <h2 className="mt-8">Projetos recentes</h2>
          {erro && <p role="alert" className="mt-2">{erro}</p>}
          {recentes?.length === 0 && <p className="mt-2 text-grafite">Nenhum projeto ainda. Dê um nome acima ou abra um projeto pronto.</p>}
          <ul className="mt-2 divide-y divide-linha">
            {recentes?.map((p) => (
              <li key={p.id}>
                <Link to={`/projetos/${p.id}`} className="flex flex-wrap items-baseline justify-between gap-x-4 rounded px-2 py-2.5 hover:bg-manta">
                  <span className="font-medium">{p.nome}</span>
                  <span className="text-sm text-grafite">{placas.find((x) => x.id === p.placaId)?.nome ?? 'Sem placa'}, alterado em {formatarData(p.atualizadoEm)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <CarrosselProjetos aoCriar={(id) => api.criarDeModelo(id).then((p) => navegar(`/projetos/${p.id}`), (e) => avisar({ texto: mensagem(e), erro: true }))} />
    </div>
  );
}
