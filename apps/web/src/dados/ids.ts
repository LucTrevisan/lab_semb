// crypto.randomUUID só existe em HTTPS ou localhost, e a rede da escola costuma usar HTTP.
export const novoId = () => Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => b.toString(16).padStart(2, '0')).join('');
