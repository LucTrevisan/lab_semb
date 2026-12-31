/** Porta serial já aberta, vista pelo gravador. "ler" devolve null se os bytes não chegarem a tempo. */
export interface Linha {
  escrever(b: Uint8Array): Promise<void>; ler(n: number, ms: number): Promise<Uint8Array | null>;
  limpar(): void; reiniciar(): Promise<void>;
}
export class ErroStk extends Error {
  semResposta: boolean;
  constructor(m: string, semResposta = false) { super(m); this.semResposta = semResposta; }
}
const OK = 0x10, EM_SINCRONIA = 0x14, FIM = 0x20, PAGINA = 128, ATMEGA328P = '1e950f';
/** Os últimos 512 bytes são do próprio carregador de inicialização. */
const LIMITE = 32256;

/** Grava e confere a memória do ATmega328P pelo protocolo STK500v1, o do carregador do Uno e do Nano. */
export async function gravarStk500(l: Linha, flash: Uint8Array, a: { texto(t: string): void; progresso(f: number): void }): Promise<void> {
  let fim = flash.length;
  while (fim > 0 && flash[fim - 1] === 0xff) fim--;
  if (!fim) throw new ErroStk('O programa compilado está vazio.');
  if (fim > LIMITE) throw new ErroStk('O programa não cabe na memória da placa.');
  async function comando(bytes: number[], resposta = 0, ms = 1000): Promise<Uint8Array> {
    await l.escrever(Uint8Array.from([...bytes, FIM]));
    const r = await l.ler(resposta + 2, ms);
    if (!r) throw new ErroStk('A placa parou de responder durante a gravação. Confira o cabo e grave de novo.');
    if (r[0] !== EM_SINCRONIA || r.at(-1) !== OK) throw new ErroStk('A placa respondeu fora do protocolo durante a gravação. Grave de novo.');
    return r.slice(1, -1);
  }
  let pronta = false;
  for (let volta = 0; volta < 3 && !pronta; volta++) {
    await l.reiniciar();
    for (let i = 0; i < 5 && !pronta; i++) {
      l.limpar();
      await l.escrever(Uint8Array.of(0x30, FIM));
      const r = await l.ler(2, 200);
      pronta = r?.[0] === EM_SINCRONIA && r[1] === OK;
    }
  }
  if (!pronta) throw new ErroStk('A placa não respondeu. Confira o cabo USB, a porta escolhida e se nada está ligado nos pinos 0 e 1.', true);
  // Respostas atrasadas das tentativas de sincronia confundiriam os comandos seguintes.
  while (await l.ler(1, 50)) { /* descarta */ }
  const id = [...await comando([0x75], 3)].map((b) => b.toString(16).padStart(2, '0')).join('');
  if (id !== ATMEGA328P) throw new ErroStk(`O microcontrolador ligado não é um ATmega328P (identificação ${id}). Nada foi gravado.`);
  await comando([0x50]);
  const paginas = Math.ceil(fim / PAGINA), parte = (i: number) => flash.slice(i * PAGINA, (i + 1) * PAGINA);
  const endereco = (i: number) => { const w = (i * PAGINA) >> 1; return comando([0x55, w & 255, w >> 8]); };
  a.texto(`Gravando ${fim} bytes…\n`);
  for (let i = 0; i < paginas; i++) { await endereco(i); await comando([0x64, 0, PAGINA, 0x46, ...parte(i)]); a.progresso((i + 1) / paginas / 2); }
  a.texto('Conferindo…\n');
  for (let i = 0; i < paginas; i++) {
    await endereco(i);
    const lido = await comando([0x74, 0, PAGINA, 0x46], PAGINA), certo = parte(i);
    if (lido.some((b, k) => b !== certo[k])) throw new ErroStk(`A conferência falhou no endereço ${i * PAGINA}. Grave de novo.`);
    a.progresso(0.5 + (i + 1) / paginas / 2);
  }
  await comando([0x51]);
  a.texto('Gravação conferida.\n');
}
