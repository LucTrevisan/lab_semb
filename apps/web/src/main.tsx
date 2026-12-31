import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router';
import { ProvedorAvisos, ProvedorCatalogo } from './dados/contexto.tsx';
import { DEMO } from './dados/edicao.ts';
import { ProvedorSessao } from './dados/sessao.tsx';
import './estilo.css';
import { Moldura } from './partes/Moldura.tsx';
import { Biblioteca, EditarAtividade, NovaAtividade, PaginaAtividade } from './paginas/Atividades.tsx';
import { Conta } from './paginas/Conta.tsx';
import { Componentes, DetalheComponente } from './paginas/Componentes.tsx';
import { Editor } from './paginas/Editor.tsx';
import { Painel } from './paginas/Painel.tsx';
import { DetalhePlaca, Placas } from './paginas/Placas.tsx';
import { Projetos } from './paginas/Projetos.tsx';
import { PaginaTrabalho } from './paginas/Trabalho.tsx';
import { PaginaTurma, Turmas } from './paginas/Turmas.tsx';
import { NaoEncontrada, Sobre, TurmasNaDemo } from './paginas/Sobre.tsx';

createRoot(document.getElementById('raiz')!).render(
  <StrictMode>
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <ProvedorAvisos>
        <ProvedorSessao>
        <ProvedorCatalogo>
          <Routes>
            <Route element={<Moldura />}>
              <Route index element={<Painel />} />
              <Route path="projetos" element={<Projetos />} />
              <Route path="projetos/:id/:aba?" element={<Editor />} />
              {DEMO ? <Route path="turmas" element={<TurmasNaDemo />} /> : <>
                <Route path="turmas" element={<Turmas />} />
                <Route path="turmas/:id" element={<PaginaTurma />} />
                <Route path="turmas/:id/nova-atividade" element={<NovaAtividade />} />
                <Route path="atividades/:id" element={<PaginaAtividade />} />
                <Route path="atividades/:id/editar" element={<EditarAtividade />} />
                <Route path="trabalhos/:id" element={<PaginaTrabalho />} />
                <Route path="entregas/:id/:aba?" element={<Editor entrega />} />
                <Route path="biblioteca" element={<Biblioteca />} />
                <Route path="conta" element={<Conta />} />
              </>}
              <Route path="placas" element={<Placas />} />
              <Route path="placas/:id" element={<DetalhePlaca />} />
              <Route path="componentes" element={<Componentes />} />
              <Route path="componentes/:id" element={<DetalheComponente />} />
              <Route path="sobre" element={<Sobre />} />
              <Route path="*" element={<NaoEncontrada />} />
            </Route>
          </Routes>
        </ProvedorCatalogo>
        </ProvedorSessao>
      </ProvedorAvisos>
    </BrowserRouter>
  </StrictMode>,
);
