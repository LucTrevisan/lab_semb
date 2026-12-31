import { conferirPcb, montarPcb, rotear, type BaseCatalogo, type ConteudoProjeto, type ProblemaPcb, type ResultadoPcb, type Rotas } from '@openlab/core';

export type RespostaPcb = { etapa: 'pecas'; resultado: ResultadoPcb } | { etapa: 'trilhas'; rotas: Rotas; problemas: ProblemaPcb[] };
// O traçado pode levar alguns segundos: aqui ele não trava a página.
self.onmessage = (e: MessageEvent<{ conteudo: ConteudoProjeto; catalogo: BaseCatalogo }>) => {
  const responder = (r: RespostaPcb) => { (self as unknown as { postMessage(m: RespostaPcb): void }).postMessage(r); };
  const resultado = montarPcb(e.data.conteudo, e.data.catalogo);
  responder({ etapa: 'pecas', resultado });
  if (!resultado.ok) return;
  const rotas = rotear(resultado.pcb);
  responder({ etapa: 'trilhas', rotas, problemas: conferirPcb(resultado.pcb, rotas) });
};
