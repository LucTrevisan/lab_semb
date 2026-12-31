import { timingSafeEqual } from 'node:crypto';
import { calcularNota, ConteudoAtividade, NIVEIS_RUBRICA, Publicacao, resumirTrabalho, type ResumoTrabalho } from '@openlab/core';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Catalogo } from './catalogo.ts';
import { cifrarSenha, LimiteTentativas, RepositorioContas, senhaSorteada, type Usuario } from './contas.ts';
import { RepositorioEscola, type Atividade, type Entrega, type Trabalho } from './escola.ts';
import { ErroHttp, nesteComputador, validar } from './http.ts';
import type { RepositorioProjetos } from './repositorio.ts';

declare module 'fastify' { interface FastifyRequest { usuario: Usuario | null } }

const COOKIE = 'openlab_sessao';
const Nome = z.string().trim().min(1, 'informe o nome').max(120);
const Login = z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9._-]{1,38}[a-z0-9]$/, 'o usuário deve ter de 3 a 40 letras minúsculas sem acento, números, ponto, hífen ou _');
const Senha = z.string().min(8, 'a senha deve ter pelo menos 8 caracteres').max(200);
const Primeira = z.strictObject({ nome: Nome, login: Login, senha: Senha, codigo: z.string().max(100).default('') });
const Entrada = z.strictObject({ login: z.string().max(200), senha: z.string().max(200) });
const NovaSenha = z.strictObject({ atual: z.string().max(200), nova: Senha });
const DadosTurma = z.strictObject({ nome: Nome, periodo: z.string().trim().max(60), arquivada: z.boolean().default(false) });
const NovosAlunos = z.strictObject({ alunos: z.array(z.strictObject({ nome: Nome, login: Login.nullable().default(null) })).min(1).max(100) });
const DadosAtividade = z.strictObject({ conteudo: ConteudoAtividade, publicacao: Publicacao });
const Equipes = z.strictObject({ equipes: z.array(z.strictObject({ id: z.string().max(64).nullable(), nome: Nome, membros: z.array(z.string().max(64)).max(20) })).max(60) });
const DadosAvaliacao = z.strictObject({ notas: z.record(z.string().max(64), z.number().int().min(0).max(NIVEIS_RUBRICA.length - 1)), comentario: z.string().max(5000), publicada: z.boolean() });

type Id = { Params: { id: string } };
const recusar = (status: number, codigo: string, mensagem: string): never => { throw new ErroHttp(status, codigo, mensagem); };
const naoAchou = (o: string) => recusar(404, 'nao-encontrado', `${o} não encontrada.`);
const publico = ({ id, login, nome, papel, admin, ativo, trocarSenha }: Usuario) => ({ id, login, nome, papel, admin, ativo, trocarSenha });

function tokenDe(req: FastifyRequest): string | null {
  for (const parte of (req.headers.cookie ?? '').split(';')) { const [k, v] = parte.trim().split('='); if (k === COOKIE && v) return v; }
  return null;
}
function gravarCookie(req: FastifyRequest, res: FastifyReply, token: string | null) {
  const seguro = 'encrypted' in req.raw.socket && req.raw.socket.encrypted;
  res.header('set-cookie', `${COOKIE}=${token ?? ''}; Path=/; HttpOnly; SameSite=Strict${seguro ? '; Secure' : ''}${token ? '' : '; Max-Age=0'}`);
}
const loginDoNome = (nome: string) => {
  const p = nome.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9 ]/g, '').split(' ').filter(Boolean);
  const b = (p.length > 1 ? `${p[0]}.${p.at(-1)}` : p[0] ?? '').slice(0, 34);
  return b.length >= 3 ? b : `aluno.${b || '1'}`;
};

export interface Escola { contas: RepositorioContas; escola: RepositorioEscola }

/** Contas, turmas e entregas. Sem nenhuma conta criada, o lab_IoT funciona aberto, como em um computador pessoal. */
export function rotasEscola(app: FastifyInstance, projetos: RepositorioProjetos, catalogo: Catalogo, codigoInstalacao: string | null): Escola {
  const contas = new RepositorioContas(projetos.db), escola = new RepositorioEscola(projetos);
  const porPessoa = new LimiteTentativas(8, 5 * 60_000), porConta = new LimiteTentativas(60, 5 * 60_000);
  const LIVRES = new Set(['/api/saude', '/api/sessao', '/api/contas/primeira']);

  app.decorateRequest('usuario', null);
  app.addHook('onRequest', async (req) => {
    const caminho = req.routeOptions.url ?? '';
    if (!caminho.startsWith('/api/')) return;
    // Navegadores modernos informam a origem: outro site não pode usar a sessão de quem está conectado.
    const origem = req.headers['sec-fetch-site'];
    if (req.method !== 'GET' && (origem === 'cross-site' || origem === 'same-site')) recusar(403, 'outra-origem', 'Pedido recusado: ele partiu de outro site.');
    const token = tokenDe(req);
    req.usuario = token ? contas.daSessao(token) : null;
    if (LIVRES.has(caminho) || !contas.existem()) return;
    if (!req.usuario) return recusar(401, 'sem-sessao', 'Entre com o seu usuário para continuar.');
    if (req.usuario.trocarSenha && caminho !== '/api/sessao/senha') recusar(403, 'trocar-senha', 'Crie a sua senha para continuar.');
  });

  const quem = (req: FastifyRequest): Usuario => req.usuario ?? recusar(409, 'sem-contas', 'Crie a conta do professor para usar turmas.');
  const professor = (req: FastifyRequest): Usuario => { const u = quem(req); return u.papel === 'professor' ? u : recusar(403, 'so-professor', 'Só professores podem fazer isso.'); };
  const administrador = (req: FastifyRequest): Usuario => { const u = professor(req); return u.admin ? u : recusar(403, 'so-administrador', 'Só o administrador do servidor pode fazer isso.'); };
  /** Quem não tem acesso recebe a mesma resposta de quem procura algo que não existe. */
  const minhaTurma = (req: FastifyRequest, id: string) => { const u = professor(req), t = escola.turma(id); return t && t.professorId === u.id ? t : naoAchou('Turma'); };
  const minhaAtividade = (req: FastifyRequest, id: string): Atividade => { const u = professor(req), a = escola.atividade(id); return a && a.professorId === u.id ? a : naoAchou('Atividade'); };
  const atividadeDoAluno = (u: Usuario, id: string): Atividade => {
    const a = escola.atividade(id);
    return a && a.publicacao.publicada && escola.matriculado(a.turmaId, u.id) && !escola.turma(a.turmaId)!.arquivada ? a : naoAchou('Atividade');
  };
  const meuTrabalho = (req: FastifyRequest, id: string): { u: Usuario; w: Trabalho; a: Atividade; professor: boolean } => {
    const u = quem(req), w = escola.trabalho(id), a = w && escola.atividade(w.atividadeId);
    if (!w || !a) return naoAchou('Entrega');
    if (a.professorId === u.id) return { u, w, a, professor: true };
    return w.membros.some((m) => m.id === u.id) ? { u, w, a: atividadeDoAluno(u, a.id), professor: false } : naoAchou('Entrega');
  };
  const paraAluno = (e: Entrega): Entrega => ({ ...e, avaliacao: e.avaliacao?.publicada ? e.avaliacao : null });
  /** O projeto de apoio pode ser a solução: não sai do servidor para o aluno. */
  const semSolucao = (a: Atividade): Atividade => ({ ...a, conteudo: { ...a.conteudo, referencia: null } });

  const guardados = new Map<string, { revisao: number; resumo: ResumoTrabalho }>();
  const andamento = (w: Trabalho) => {
    const p = w.projetoId ? projetos.obter(w.projetoId) : null;
    if (!p) return { resumo: null, atualizadoEm: null };
    let g = guardados.get(p.id);
    if (g?.revisao !== p.revisao) { if (guardados.size > 2000) guardados.clear(); guardados.set(p.id, g = { revisao: p.revisao, resumo: resumirTrabalho(p.conteudo, catalogo) }); }
    return { resumo: g.resumo, atualizadoEm: p.atualizadoEm };
  };

  // Sessão
  app.get('/api/sessao', (req) => ({ contas: contas.existem(), usuario: req.usuario && publico(req.usuario), precisaCodigo: !contas.existem() && !nesteComputador(req) }));
  app.post('/api/contas/primeira', async (req, res) => {
    const d = validar(Primeira, req.body);
    if (contas.existem()) recusar(403, 'ja-existe', 'Este servidor já tem uma conta de administrador.');
    if (!nesteComputador(req)) {
      const chave = `codigo ${req.ip}`, a = Buffer.from(d.codigo.trim()), b = Buffer.from(codigoInstalacao ?? '');
      if (porPessoa.bloqueado(chave)) recusar(429, 'muitas-tentativas', 'Muitas tentativas. Espere cinco minutos.');
      if (!b.length || a.length !== b.length || !timingSafeEqual(a, b)) { porPessoa.falhou(chave); recusar(403, 'codigo-invalido', 'Crie a primeira conta no computador do servidor ou informe o código que aparece na janela do servidor.'); }
    }
    const u = await contas.primeira(d) ?? recusar(403, 'ja-existe', 'Este servidor já tem uma conta de administrador.');
    gravarCookie(req, res, contas.abrirSessao(u.id));
    return res.status(201).send(publico(u));
  });
  app.post('/api/sessao', async (req, res) => {
    const d = validar(Entrada, req.body), login = d.login.trim().toLowerCase(), chave = `${req.ip} ${login}`;
    if (porPessoa.bloqueado(chave) || porConta.bloqueado(login)) recusar(429, 'muitas-tentativas', 'Muitas tentativas com senha errada. Espere cinco minutos.');
    const u = await contas.senhaConfere(login, d.senha);
    if (!u) { porPessoa.falhou(chave); porConta.falhou(login); return recusar(401, 'senha-incorreta', 'Usuário ou senha incorretos.'); }
    porPessoa.acertou(chave);
    gravarCookie(req, res, contas.abrirSessao(u.id));
    return publico(u);
  });
  app.delete('/api/sessao', (req, res) => { const t = tokenDe(req); if (t) contas.fecharSessao(t); gravarCookie(req, res, null); return res.status(204).send(); });
  app.post('/api/sessao/senha', async (req, res) => {
    const u = quem(req), d = validar(NovaSenha, req.body), chave = `${req.ip} ${u.login}`;
    if (porPessoa.bloqueado(chave)) recusar(429, 'muitas-tentativas', 'Muitas tentativas com senha errada. Espere cinco minutos.');
    if (!await contas.senhaConfere(u.login, d.atual)) { porPessoa.falhou(chave); recusar(403, 'senha-incorreta', 'A senha atual está incorreta.'); }
    if (d.nova === d.atual) recusar(400, 'senha-igual', 'Escolha uma senha diferente da atual.');
    await contas.definirSenha(u.id, d.nova, false);
    gravarCookie(req, res, contas.abrirSessao(u.id));
    return publico(contas.obter(u.id)!);
  });

  // Contas
  app.get('/api/contas/professores', (req) => { administrador(req); return contas.professores().map(publico); });
  app.post('/api/contas/professores', async (req, res) => {
    administrador(req);
    const d = validar(z.strictObject({ nome: Nome, login: Login }), req.body), senha = senhaSorteada(), cifrada = await cifrarSenha(senha);
    if (contas.porLogin(d.login)) recusar(400, 'usuario-em-uso', `O usuário "${d.login}" já existe.`);
    return res.status(201).send({ ...publico(contas.inserir({ ...d, papel: 'professor', trocarSenha: true }, cifrada)), senha });
  });
  /** O administrador cuida dos professores; cada professor, dos alunos das suas turmas. */
  const contaAoAlcance = (req: FastifyRequest, id: string): Usuario => {
    const u = professor(req), alvo = contas.obter(id);
    return alvo && (alvo.papel === 'aluno' ? u.admin || escola.professorDoAluno(u.id, id) : u.admin && alvo.id !== u.id) ? alvo : naoAchou('Conta');
  };
  app.post<Id>('/api/contas/:id/senha', async (req) => { const a = contaAoAlcance(req, req.params.id), senha = senhaSorteada(); await contas.definirSenha(a.id, senha, true); return { login: a.login, nome: a.nome, senha }; });
  app.put<Id>('/api/contas/:id', (req) => {
    const a = contaAoAlcance(req, req.params.id), d = validar(z.strictObject({ nome: Nome, ativo: z.boolean() }), req.body);
    contas.renomear(a.id, d.nome); contas.ativar(a.id, d.ativo);
    return publico(contas.obter(a.id)!);
  });
  app.delete<Id>('/api/contas/:id', (req, res) => {
    const a = contaAoAlcance(req, req.params.id);
    if (a.papel !== 'aluno') recusar(400, 'conta-de-professor', 'Contas de professor podem ser desativadas, mas não excluídas, porque têm turmas e notas.');
    escola.excluirAluno(a.id);
    return res.status(204).send();
  });

  // Turmas
  app.get('/api/turmas', (req) => {
    const u = quem(req), turmas = escola.turmasDe(u);
    if (u.papel === 'professor') return { turmas, atividades: [] };
    const atividades = turmas.flatMap((t) => escola.atividades(t.id)).filter((a) => a.publicacao.publicada).map((a) => {
      const w = escola.trabalhoDoAluno(a.id, u.id);
      return { id: a.id, turma: a.turma, titulo: a.conteudo.titulo, prazo: a.publicacao.prazo, modo: a.publicacao.modo, comecou: !!w?.projetoId, entregas: w?.entregas.length ?? 0, avaliada: !!w?.entregas[0]?.avaliacao?.publicada };
    });
    return { turmas, atividades };
  });
  app.post('/api/turmas', (req, res) => { const u = professor(req), d = validar(DadosTurma, req.body); return res.status(201).send(escola.criarTurma(u.id, d.nome, d.periodo)); });
  app.get<Id>('/api/turmas/:id', (req) => {
    const t = minhaTurma(req, req.params.id);
    const atividades = escola.atividades(t.id).map((a) => { const w = escola.trabalhos(a.id); return { id: a.id, titulo: a.conteudo.titulo, publicacao: a.publicacao, trabalhos: w.length, entregues: w.filter((x) => x.entregas.length).length, avaliados: w.filter((x) => x.entregas[0]?.avaliacao?.publicada).length }; });
    return { turma: t, alunos: escola.alunos(t.id), atividades, compartilhados: escola.compartilhados(t.id) };
  });
  app.put<Id>('/api/turmas/:id', (req) => { const t = minhaTurma(req, req.params.id); escola.editarTurma(t.id, validar(DadosTurma, req.body)); return escola.turma(t.id); });
  app.delete<Id>('/api/turmas/:id', (req, res) => { const t = minhaTurma(req, req.params.id); if (!escola.excluirTurma(t.id)) recusar(400, 'turma-com-atividades', 'Esta turma tem atividades. Exclua as atividades ou arquive a turma.'); return res.status(204).send(); });
  app.get('/api/compartilhados', (req) => { const u = quem(req); return escola.turmasDe(u).filter((t) => !t.arquivada).map((t) => ({ turma: t.nome, projetos: escola.compartilhados(t.id) })).filter((x) => x.projetos.length); });

  app.post<Id>('/api/turmas/:id/alunos', async (req, res) => {
    const t = minhaTurma(req, req.params.id), { alunos } = validar(NovosAlunos, req.body);
    // Quem já tem conta em outra turma é só matriculado, e a senha dele não muda.
    for (const a of alunos) if (a.login && contas.porLogin(a.login)?.papel === 'professor') recusar(400, 'usuario-em-uso', `O usuário "${a.login}" é de um professor.`);
    const prontos = await Promise.all(alunos.map(async (a) => { if (a.login && contas.porLogin(a.login)) return { ...a, senha: null, cifrada: '' }; const senha = senhaSorteada(); return { ...a, senha, cifrada: await cifrarSenha(senha) }; }));
    const criados = prontos.map((a) => {
      const existente = a.login ? contas.porLogin(a.login) : null;
      if (existente) { escola.matricular(t.id, existente.id); return { nome: existente.nome, login: existente.login, senha: null }; }
      let login = a.login ?? loginDoNome(a.nome);
      for (let n = 2; contas.porLogin(login); n++) login = `${loginDoNome(a.nome)}${n}`;
      const u = contas.inserir({ login, nome: a.nome, papel: 'aluno', trocarSenha: true }, a.cifrada);
      escola.matricular(t.id, u.id);
      return { nome: u.nome, login, senha: a.senha };
    });
    return res.status(201).send(criados);
  });
  app.delete<{ Params: { id: string; aluno: string } }>('/api/turmas/:id/alunos/:aluno', (req, res) => { const t = minhaTurma(req, req.params.id); if (!escola.desmatricular(t.id, req.params.aluno)) naoAchou('Matrícula'); return res.status(204).send(); });

  app.put<{ Params: { id: string; projeto: string } }>('/api/turmas/:id/projetos/:projeto', (req, res) => {
    const t = minhaTurma(req, req.params.id);
    if (escola.acesso(req.usuario!, req.params.projeto) !== 'dono') recusar(404, 'nao-encontrado', 'Projeto não encontrado.');
    escola.compartilhar(t.id, req.params.projeto);
    return res.status(204).send();
  });
  app.delete<{ Params: { id: string; projeto: string } }>('/api/turmas/:id/projetos/:projeto', (req, res) => { const t = minhaTurma(req, req.params.id); escola.descompartilhar(t.id, req.params.projeto); return res.status(204).send(); });

  // Atividades
  app.post<Id>('/api/turmas/:id/atividades', (req, res) => { const t = minhaTurma(req, req.params.id), d = validar(DadosAtividade, req.body); return res.status(201).send(escola.criarAtividade(t.id, d.conteudo, d.publicacao)); });
  app.get<Id>('/api/atividades/:id', (req) => {
    const u = quem(req);
    if (u.papel === 'professor') {
      const a = minhaAtividade(req, req.params.id);
      return { atividade: a, alunos: escola.alunos(a.turmaId), trabalhos: escola.trabalhos(a.id).map((w) => ({ ...w, ...andamento(w) })) };
    }
    const a = atividadeDoAluno(u, req.params.id), w = escola.trabalhoDoAluno(a.id, u.id);
    return { atividade: semSolucao(a), trabalho: w && { ...w, entregas: w.entregas.map(paraAluno) } };
  });
  app.put<Id>('/api/atividades/:id', (req) => {
    const a = minhaAtividade(req, req.params.id), d = validar(DadosAtividade, req.body);
    if (d.publicacao.modo !== a.publicacao.modo && escola.trabalhos(a.id).length) recusar(400, 'atividade-em-andamento', 'Já há alunos ou equipes nesta atividade. O modo individual ou em equipe não pode mais mudar.');
    escola.editarAtividade(a.id, d.conteudo, d.publicacao);
    return escola.atividade(a.id);
  });
  app.delete<Id>('/api/atividades/:id', (req, res) => { escola.excluirAtividade(minhaAtividade(req, req.params.id).id); return res.status(204).send(); });
  app.put<Id>('/api/atividades/:id/equipes', (req, res) => {
    const a = minhaAtividade(req, req.params.id), { equipes } = validar(Equipes, req.body);
    if (a.publicacao.modo !== 'equipe') recusar(400, 'atividade-individual', 'Esta atividade é individual.');
    const membros = equipes.flatMap((e) => e.membros), daTurma = new Set(escola.alunos(a.turmaId).map((x) => x.id));
    if (new Set(membros).size !== membros.length) recusar(400, 'aluno-repetido', 'Um aluno está em mais de uma equipe.');
    // Quem saiu da turma continua na equipe em que já estava.
    for (const w of escola.trabalhos(a.id)) for (const m of w.membros) daTurma.add(m.id);
    if (membros.some((m) => !daTurma.has(m))) recusar(400, 'aluno-de-fora', 'Há um aluno que não é desta turma.');
    const motivo = escola.definirEquipes(a.id, equipes);
    if (motivo) recusar(400, 'equipe-em-andamento', motivo);
    return res.status(204).send();
  });
  app.post<Id>('/api/atividades/:id/comecar', (req) => {
    const u = quem(req), projetoId = escola.comecar(atividadeDoAluno(u, req.params.id), u);
    return projetoId ? { projetoId } : recusar(400, 'sem-equipe', 'O professor ainda não colocou você em uma equipe.');
  });

  // Entregas
  app.get<Id>('/api/trabalhos/:id', (req) => {
    const { w, a, professor: prof } = meuTrabalho(req, req.params.id);
    return { trabalho: { ...w, ...andamento(w), entregas: prof ? w.entregas : w.entregas.map(paraAluno) }, atividade: prof ? a : semSolucao(a), professor: prof };
  });
  app.post<Id>('/api/trabalhos/:id/entregas', (req, res) => {
    const { u, w, a, professor: prof } = meuTrabalho(req, req.params.id), { comentario } = validar(z.strictObject({ comentario: z.string().max(2000).default('') }), req.body);
    if (prof) recusar(403, 'so-aluno', 'A entrega é feita pelos alunos.');
    const p = w.projetoId ? projetos.obter(w.projetoId) : null;
    if (!p) return recusar(400, 'sem-projeto', 'Comece a atividade antes de entregar.');
    const atrasada = !!a.publicacao.prazo && Date.now() > Date.parse(a.publicacao.prazo);
    if (atrasada && !a.publicacao.aceitaAtraso) recusar(400, 'prazo-encerrado', 'O prazo terminou, e esta atividade não aceita entregas atrasadas.');
    return res.status(201).send(escola.entregar(w, u, p.conteudo, comentario.trim(), atrasada));
  });
  app.get<Id>('/api/entregas/:id', (req) => {
    const e = escola.entrega(req.params.id) ?? naoAchou('Entrega'), { w, a, professor: prof } = meuTrabalho(req, e.entrega.trabalhoId);
    return { entrega: prof ? e.entrega : paraAluno(e.entrega), conteudo: e.conteudo, trabalho: { id: w.id, atividadeId: a.id, titulo: a.conteudo.titulo, nome: w.nome } };
  });
  app.put<Id>('/api/entregas/:id/avaliacao', (req) => {
    const { entrega: e } = escola.entrega(req.params.id) ?? naoAchou('Entrega'), { a, professor: prof } = meuTrabalho(req, e.trabalhoId);
    if (!prof) recusar(403, 'so-professor', 'Só professores podem fazer isso.');
    const d = validar(DadosAvaliacao, req.body), { rubrica } = a.conteudo;
    const notas = Object.fromEntries(rubrica.flatMap((c) => (d.notas[c.id] === undefined ? [] : [[c.id, d.notas[c.id]!]])));
    if (d.publicada && calcularNota(rubrica, notas) === null) recusar(400, 'avaliacao-incompleta', 'Escolha um nível para cada critério antes de enviar a avaliação.');
    // A rubrica é copiada: mudar a atividade depois não altera uma nota já dada.
    escola.avaliar(e.id, { rubrica, notas, comentario: d.comentario, publicada: d.publicada, atualizadaEm: new Date().toISOString() });
    return escola.entrega(e.id)!.entrega;
  });

  // Biblioteca didática
  app.get('/api/biblioteca', (req) => { professor(req); return escola.biblioteca(); });
  app.get<Id>('/api/biblioteca/:id', (req) => { professor(req); return (escola.daBiblioteca(req.params.id) ?? naoAchou('Atividade')).conteudo; });
  app.post('/api/biblioteca', (req, res) => { const u = professor(req); return res.status(201).send({ id: escola.guardarNaBiblioteca(u.id, validar(ConteudoAtividade, req.body)) }); });
  app.delete<Id>('/api/biblioteca/:id', (req, res) => {
    const u = professor(req), b = escola.daBiblioteca(req.params.id) ?? naoAchou('Atividade');
    if (b.autorId !== u.id && !u.admin) recusar(403, 'so-autor', 'Só quem guardou a atividade ou o administrador pode retirá-la.');
    escola.tirarDaBiblioteca(req.params.id);
    return res.status(204).send();
  });
  return { contas, escola };
}
