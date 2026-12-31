const FLASH = 32 * 1024;

/** Lê um arquivo Intel HEX e confere a soma de cada linha. */
export function lerHex(texto: string, tamanho = FLASH): Uint8Array {
  const memoria = new Uint8Array(tamanho).fill(0xff);
  let base = 0, fim = false;
  texto.split(/\r?\n/).forEach((l, i) => {
    if (!l.trim() || fim) return;
    const erro = (m: string) => new Error(`Arquivo HEX, linha ${i + 1}: ${m}.`);
    if (!/^:([0-9a-f]{2}){5,}$/i.test(l)) throw erro('formato inválido');
    const b = l.slice(1).match(/../g)!.map((x) => parseInt(x, 16));
    if (b.length !== b[0]! + 5 || b.reduce((a, x) => a + x, 0) & 255) throw erro('soma de verificação incorreta');
    const [n, alto, baixo, tipo] = b as [number, number, number, number];
    if (tipo === 0) { const e = base + alto * 256 + baixo; if (e + n > tamanho) throw erro('programa maior que a memória'); memoria.set(b.slice(4, 4 + n), e); }
    else if (tipo === 1) fim = true;
    else if (tipo === 2) base = (b[4]! * 256 + b[5]!) * 16;
    else if (tipo === 4) base = (b[4]! * 256 + b[5]!) * 65536;
  });
  if (!fim) throw new Error('Arquivo HEX incompleto.');
  return memoria;
}
