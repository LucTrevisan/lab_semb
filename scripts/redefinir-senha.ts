// Cria uma senha provisória quando o administrador esquece a dele. Uso, no computador do servidor: npm run senha -- <usuário>
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { RepositorioContas, senhaSorteada } from '../apps/server/src/contas.ts';
import { RepositorioProjetos } from '../apps/server/src/repositorio.ts';

const login = process.argv[2]?.toLowerCase(), banco = process.env.OPENLAB_BANCO ?? resolve(import.meta.dirname, '../dados/openlab.sqlite');
if (!login) { console.error('Informe o usuário: npm run senha -- maria'); process.exit(1); }
if (!existsSync(banco)) { console.error(`Banco não encontrado: ${banco}`); process.exit(1); }
const repositorio = new RepositorioProjetos(banco), contas = new RepositorioContas(repositorio.db), u = contas.porLogin(login);
if (!u) { console.error(`O usuário "${login}" não existe.`); process.exitCode = 1; }
else { const senha = senhaSorteada(); await contas.definirSenha(u.id, senha, true); contas.ativar(u.id, true); console.log(`Senha provisória de ${u.nome}: ${senha}\nO sistema pede uma nova na próxima entrada.`); }
repositorio.fechar();
