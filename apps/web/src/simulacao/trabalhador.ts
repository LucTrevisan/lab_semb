import { ErroPrograma, MotorAvr, MotorComportamental, type Motor } from '@openlab/simulador';
import type { Pedido, Resposta } from './mensagens.ts';

// A simulação roda fora da página, para que um programa pesado não trave a tela.
const PASSO_MS = 33, ORCAMENTO_MS = 26;
let motor: Motor | null = null, rodando = false, velocidade = 1, alvo = 0, antes = 0, ritmo = 1;
const responder = (r: Resposta) => { (self as unknown as { postMessage(m: Resposta): void }).postMessage(r); };

function quadro() {
  const m = motor;
  if (!m) return;
  const k = m instanceof MotorComportamental ? m : null;
  responder({ tipo: 'quadro', retrato: m.bancada.retrato(), serial: m.lerSerial(), publicacoes: k?.exec.publicacoes ?? [], web: k?.estadoWeb() ?? null, respostas: k?.respostasWeb() ?? [], ritmo });
  if (m.erro) { rodando = false; responder({ tipo: 'erro', erro: m.erro }); }
}
function volta() {
  const m = motor;
  if (!m || !rodando) return;
  const agora = performance.now(), real = Math.min(200, agora - antes), inicioUs = m.agora();
  antes = agora;
  // Se o computador não acompanha, o tempo simulado fica mais lento em vez de acumular atraso.
  alvo = Math.min(alvo + real * 1000 * velocidade, inicioUs + 200_000 * velocidade);
  if (alvo > inicioUs) m.executar(alvo, () => performance.now() - agora > ORCAMENTO_MS);
  if (alvo - m.agora() > 100_000 * velocidade) alvo = m.agora();
  if (real > 0) ritmo = ritmo * 0.85 + ((m.agora() - inicioUs) / 1000 / real) * 0.15;
  quadro();
  if (rodando) setTimeout(volta, Math.max(0, PASSO_MS - (performance.now() - agora)));
}
self.onmessage = (e: MessageEvent<Pedido>) => {
  const p = e.data;
  if (p.tipo === 'iniciar') {
    try {
      motor = p.hex === null ? new MotorComportamental(p.conteudo, p.catalogo, p.arquivos) : new MotorAvr(p.conteudo, p.catalogo, p.hex);
      velocidade = ritmo = p.velocidade;
      motor.bancada.definirJanela(p.janelaUs);
      responder({ tipo: 'pronto', controles: motor.bancada.controles(), semModelo: motor.bancada.semModelo });
      rodando = true; alvo = 0; antes = performance.now();
      volta();
    } catch (x) { responder({ tipo: 'erro', erro: x instanceof ErroPrograma ? { mensagem: x.message, arquivo: x.arquivo, linha: x.linha } : { mensagem: (x as Error).message } }); }
    return;
  }
  if (!motor) return;
  if (p.tipo === 'rodar') { if (p.rodando !== rodando) { rodando = p.rodando; antes = performance.now(); if (rodando) volta(); } }
  else if (p.tipo === 'velocidade') { velocidade = ritmo = p.velocidade; alvo = motor.agora(); }
  else if (p.tipo === 'janela') motor.bancada.definirJanela(p.us);
  else if (p.tipo === 'controle') { motor.bancada.definirControle(p.itemId, p.id, p.valor); if (!rodando) quadro(); }
  else if (p.tipo === 'web') { if (motor instanceof MotorComportamental) motor.pedirWeb(p.pedido); }
  else motor.enviarSerial(p.texto);
};
