import { Link } from 'react-router';
import { DEMO, FONTE } from '../dados/edicao.ts';
import { useCatalogo } from '../dados/contexto.tsx';

export function Sobre() {
  const { placas, componentes, problemas } = useCatalogo();
  return (
    <div className="max-w-3xl">
      <title>Sobre - lab_IoT</title>
      <h1>Sobre o lab_IoT</h1>
      <div className="painel mt-6 space-y-3">
        <p>Plataforma educacional livre para projeto de eletrônica, IoT e robótica. Versão 0.7.0, com as sete fases previstas: projetos, placas, componentes, ligações, lista de materiais, código Arduino, montagem por texto, protoboard, 3D, verificação elétrica, simulação, compilação, gravação por USB, placa de circuito, gabinete, documentos didáticos, turmas e avaliação.</p>
        <p>É gratuita e tem licença AGPL-3.0. Você pode usar, estudar, modificar e distribuir. {FONTE ? <>O <a className="link" href={FONTE}>código-fonte</a> e o texto da licença estão no GitHub.</> : 'O código-fonte e o texto da licença ficam na pasta de instalação.'} Quem oferecer uma versão modificada em rede deve disponibilizar o código dela aos usuários.</p>
        {DEMO ? <p>Esta é a edição de demonstração. Os projetos ficam somente neste navegador e nenhum dado de uso é enviado. Limpar os dados do site apaga os projetos: exporte o que quiser guardar.</p>
          : <p>Os projetos ficam somente neste servidor, e nenhum dado de uso é enviado. Se o responsável configurar uma IA externa, a tela avisa antes de cada envio.</p>}
        <p>As informações técnicas são material de apoio. Confira o datasheet e peça a revisão do professor antes de energizar um circuito.</p>
      </div>
      {DEMO && <SoInstalada />}
      <section className="painel mt-5">
        <h2 className="mb-2">Catálogo desta {DEMO ? 'edição' : 'instalação'}</h2>
        <p>{placas.length} placas e {componentes.length} componentes carregados.{!DEMO && ' Para incluir outros, adicione arquivos na pasta "catalogo" e reinicie o servidor.'}</p>
        {problemas.length > 0 && <>
          <h3 className="mt-4">Arquivos com problema</h3>
          <ul className="mt-2 space-y-2">{problemas.map((p) => <li key={p.arquivo + p.motivo}><strong>{p.arquivo}</strong><pre className="overflow-x-auto text-sm">{p.motivo}</pre></li>)}</ul>
        </>}
      </section>
    </div>
  );
}

function SoInstalada() {
  return (
    <section className="painel mt-5">
      <h2 className="mb-2">Só na versão instalada</h2>
      <ul className="list-disc space-y-1 pl-6">
        <li>Turmas, atividades, entregas e notas</li>
        <li>Compilar, gravar a placa pela USB e executar o firmware na simulação</li>
        <li>Conferência no KiCad e arquivos Gerber</li>
        <li>Montagem e explicações com IA</li>
      </ul>
      {FONTE && <p className="mt-3">Ela é gratuita e funciona na rede da escola, sem internet. <a className="link" href={`${FONTE}#instalar`}>Como instalar</a></p>}
    </section>
  );
}
/** Ocupa o lugar das telas que dependem de contas. */
export function TurmasNaDemo() {
  return <div className="max-w-3xl"><title>Turmas - lab_IoT</title><h1>Turmas</h1><p className="mt-3 max-w-prose">Nesta demonstração não há contas. Na versão instalada, o professor cria turmas, publica atividades, acompanha os alunos e avalia com rubricas. Aqui você já pode montar os documentos da aula, na etapa Documentação de cada projeto.</p><SoInstalada /></div>;
}

export function NaoEncontrada() {
  return <div><title>Página não encontrada - lab_IoT</title><h1>Página não encontrada</h1><p className="mt-3">O endereço não existe ou o item saiu do catálogo. <Link className="link" to="/">Ir para o painel</Link></p></div>;
}
