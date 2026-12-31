/** Tempo simulado, em microssegundos, e agenda de eventos. Cada motor de execução fornece o seu. */
export interface Relogio { agora(): number; agendar(us: number, f: () => void): void }

export interface Controle {
  id: string; nome: string;
  tipo: 'numero' | 'chave' | 'aperto' | 'texto';
  valor: number | string;
  min?: number; max?: number; passo?: number; unidade?: string;
  /** Escala logarítmica, para grandezas como a luz. */
  log?: boolean;
  nota?: string;
}

export type EstadoPeca =
  | { tipo: 'luz'; cor: string; brilho: number; mA: number }
  | { tipo: 'rgb'; r: number; g: number; b: number }
  | { tipo: 'fita'; leds: [number, number, number][] }
  | { tipo: 'motor'; velocidade: number; volts: number }
  | { tipo: 'motores'; motores: { nome: string; volts: number }[] }
  | { tipo: 'servo'; angulo: number | null }
  | { tipo: 'rele'; ligado: boolean }
  | { tipo: 'som'; tocando: boolean; hz: number }
  | { tipo: 'lcd'; linhas: string[]; luz: boolean; ligado: boolean }
  | { tipo: 'oled'; ligado: boolean; pixels: Uint8Array }
  | { tipo: 'texto'; rotulo: string; texto: string }
  | { tipo: 'medida'; rotulo: string; valor: number; unidade: string };

export interface RetratoPeca {
  itemId: string; ref: string;
  /** null: a peça não depende de alimentação própria. */
  alimentacao: 'ok' | 'sem' | 'baixa' | 'alta' | null;
  estado: EstadoPeca | null;
  /** Quantas vezes o programa conversou com a peça, por I2C, SPI ou biblioteca, desde o início. */
  acessos: number;
}
export interface RetratoPino {
  gpio: number; nome: string; usadoPor: string;
  modo: 'entrada' | 'pull-up' | 'pull-down' | 'saida'; pwm: number | null; nivel: boolean; volts: number;
}
/** Trecho de um sinal: menor, maior e média da tensão em cada intervalo de "passoUs". */
export interface Tracos { passoUs: number; inicioUs: number; sinais: { gpio: number; min: number[]; max: number[]; med: number[] }[] }

/** Pedido do celular simulado à placa. "caminho" inclui o que vem depois do "?". */
export interface PedidoWeb { id: number; metodo: 'GET' | 'POST'; caminho: string; corpo: string }
export type RespostaWeb = { id: number; status: number; tipo: string; corpo: string; cabecalhos: Record<string, string> } | { id: number; falha: string };
/** Página servida pela placa. rede: a que a própria placa cria, ou null se ela entrou em outra. */
export interface EstadoWeb { ip: string; rede: string | null; senha: string }

export interface Publicacao { topico: string; mensagem: string; us: number }
export interface Retrato {
  us: number;
  pecas: RetratoPeca[]; pinos: RetratoPino[]; tracos: Tracos;
  /** Problemas vistos durante a simulação, sem repetição. */
  avisos: string[];
}

/** Escravo I2C, byte a byte. */
export interface EscravoI2c {
  endereco(): number;
  iniciar(leitura: boolean): void;
  escrever(b: number): boolean;
  ler(): number;
  parar(): void;
}
export type TipoDispositivo = 'dht' | 'ds18b20' | 'fita' | 'rfid' | 'uart' | 'oled' | 'lcd' | 'bmp280' | 'ina219';
/** Acesso direto ao modelo de uma peça, usado pelas bibliotecas da simulação comportamental no lugar do sinal elétrico. */
export interface Dispositivo {
  tipo: TipoDispositivo;
  /** Pinos da peça que precisam estar no mesmo nó do GPIO informado. */
  pinos: Record<string, number>;
  vivo(): boolean;
  // biome-ignore lint: cada tipo tem o próprio conjunto de métodos, conferido por quem usa.
  api: unknown;
}
