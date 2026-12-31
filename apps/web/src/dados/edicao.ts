/** Edição de demonstração: site estático, sem servidor. Definida ao gerar, em .env.demo. */
export const DEMO = import.meta.env.VITE_DEMO === '1';
/** Endereço do código-fonte, quando a edição é publicada. */
export const FONTE: string | undefined = import.meta.env.VITE_FONTE;
/** Endereço de um arquivo da pasta public, mesmo quando o site não fica na raiz do domínio. */
export const publico = (caminho: string) => import.meta.env.BASE_URL + caminho;

/** Todo pedido à API passa por aqui. Na demonstração, quem responde é o próprio navegador. */
export const chamar = (url: string, init?: RequestInit): Promise<Response> => (DEMO ? import('../demo/servidor.ts').then((m) => m.responder(url, init)) : fetch(url, init));
