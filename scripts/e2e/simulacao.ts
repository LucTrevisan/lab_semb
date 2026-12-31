import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { AdaptadorFirmware } from '../../apps/server/src/firmware.ts';

// Compilador simulado: devolve um firmware real, compilado antes para o projeto "sensor-presenca". Confere o caminho até a tela, não o arduino-cli.
const hex = readFileSync(join(resolve(import.meta.dirname, '../..'), 'packages/simulador/test/fixtures/sensor-presenca.hex'), 'utf8');
let bibliotecas = ['OneWire'], gravacoes = 0;
const falso: AdaptadorFirmware = {
  estado: async () => ({ versao: '1.0', nucleos: [{ id: 'arduino:avr', versao: '1' }, { id: 'esp32:esp32', versao: '3' }], bibliotecas }),
  compilar: async (_f, a, _s, aoSair) => {
    aoSair('Compilando de mentira\n');
    const linha = a.find((x) => x.nome === 'principal.ino')!.texto.split('\n').findIndex((l) => l.includes('naoExiste')) + 1;
    return linha ? { ok: false, erros: [{ nivel: 'erro', arquivo: 'principal.ino', linha, coluna: 1, texto: "'naoExiste' was not declared in this scope" }], binario: null, tamanho: null, faltando: [] }
      : { ok: true, erros: [], binario: { formato: 'hex', dados: hex }, tamanho: { programa: 3692, programaMax: 30720, memoria: 230, memoriaMax: 2048 }, faltando: [] };
  },
  instalarBibliotecas: async (n) => { bibliotecas = [...bibliotecas, ...n]; },
  portas: async () => [{ porta: 'COM7', nome: 'USB', placa: 'Arduino Nano' }],
  gravar: async (f, a, _p, s, aoSair) => { gravacoes++; return falso.compilar(f, a, s, aoSair); },
};
Object.assign(globalThis, { firmwareDeTeste: falso });
const { base, catalogo, finalizar, foto, modelo, page, passo, repositorio, salvo } = await import('./base.ts');
const presenca = repositorio.criar(catalogo.modelos.find((m) => m.id === 'sensor-presenca')!.conteudo), esp = repositorio.criar(modelo);
const peca = (ref: string) => page.locator(`[data-peca="${ref}"]`);
const mensagens = page.getByLabel('Mensagens recebidas');
const botao = (name: string) => page.getByRole('button', { name, exact: true });
const tempo = async () => Number(await page.locator('[data-tempo]').getAttribute('data-tempo'));

await passo('simulação comportamental no ESP32-C3: display, sensor e serial', async () => {
  await page.goto(`${base}/projetos/${esp.id}/simulacao`);
  assert(await page.getByRole('radio', { name: /Execução do firmware/ }).isDisabled());
  await page.getByText('executa firmware só do Arduino Uno e do Nano').waitFor();
  await botao('Iniciar').click();
  await page.locator('[data-modo=comportamental]').getByText('Não é o firmware em execução').waitFor();
  await mensagens.getByText(/Temperatura/).first().waitFor();
  const temperatura = page.getByRole('spinbutton', { name: /Temperatura/ }).first();
  await temperatura.fill('41');
  await mensagens.getByText(/41[.,]0/).first().waitFor();
  await foto('simulacao-esp');
  assert.equal(await page.evaluate("[...document.querySelector('canvas[role=img]').getContext('2d').getImageData(0,0,128,64).data].some((v,i)=>i%4===0&&v>200)"), true, 'o OLED mostra algo');
});
await passo('montagem em 3D acompanha a simulação', async () => {
  await page.waitForFunction('window.bancadaOpenLab?.pulsos().dados > 0', null, { timeout: 20_000 });
  await page.waitForFunction('bancadaOpenLab.pulsos().telas.length === 1 && bancadaOpenLab.pulsos().luzes > 0');
  await page.locator('[data-valor]').getByText(/41 °C/).waitFor(); await page.getByText(/^Rodando 0:/).waitFor();
  await page.getByLabel('Sinais nos fios').uncheck(); await page.waitForFunction('(() => { const p = bancadaOpenLab.pulsos(); return p.sai + p.entra + p.dados === 0; })()'); await page.getByLabel('Sinais nos fios').check();
  await page.getByRole('button', { name: 'Ocultar o 3D' }).click(); await page.waitForFunction('!window.bancadaOpenLab'); await page.getByRole('button', { name: 'Mostrar o 3D' }).click(); await page.waitForFunction('window.bancadaOpenLab');
});

await passo('pausa, continua, muda a velocidade e a janela dos sinais', async () => {
  await botao('Pausar').click();
  await page.waitForTimeout(150);
  const parado = await tempo();
  await page.waitForTimeout(300);
  assert.equal(await tempo(), parado);
  await page.getByLabel('Velocidade', { exact: true }).selectOption('10');
  await botao('Continuar').click();
  await page.waitForTimeout(1500);
  const andou = await tempo() - parado;
  assert(andou > 3e6, `andou ${andou / 1e6} s em 1,5 s`);
  await page.getByLabel('Tempo mostrado').selectOption('10000000');
  await page.getByRole('region', { name: 'Sinais' }).locator('svg').first().hover();
  await page.getByText('Valores em tabela').click();
  await page.getByRole('cell', { name: /V$/ }).first().waitFor();
  await foto('simulacao-sinais');
});

await passo('avisa quando o projeto muda com a simulação aberta', async () => {
  await page.goto(`${base}/projetos/${esp.id}/codigo`);
  await page.locator('.cm-content').click();
  await page.keyboard.press('Control+Home');
  await page.keyboard.type('// outra\n');
  await salvo(page);
  await page.getByRole('navigation', { name: 'Etapas do projeto' }).getByRole('link', { name: /Simulação/ }).click();
  await botao('Iniciar').click();
  await page.locator('[data-tempo]').waitFor();
  await page.getByRole('button', { name: 'Desfazer', exact: true }).click();
  await page.getByText('O projeto mudou depois do início').waitFor();
  await botao('Reiniciar com a versão atual').click();
  await page.getByText('O projeto mudou depois do início').waitFor({ state: 'detached' });
});

await passo('erro no código aparece com a linha', async () => {
  await page.goto(`${base}/projetos/${esp.id}/codigo`);
  await page.locator('.cm-content').click();
  await page.keyboard.press('Control+Home');
  await page.keyboard.type('int x = naoExiste;\n');
  await salvo(page);
  await page.getByRole('navigation', { name: 'Etapas do projeto' }).getByRole('link', { name: /Simulação/ }).click();
  await botao('Iniciar').click();
  await page.getByRole('alert').getByText(/linha 1:.*naoExiste/).waitFor();
});

await passo('executa o firmware compilado no Nano e reage ao sensor', async () => {
  await page.goto(`${base}/projetos/${presenca.id}/simulacao`);
  await page.getByRole('radio', { name: /Execução do firmware/ }).check();
  await botao('Compilar e iniciar').click();
  await page.locator('[data-modo=firmware]').waitFor();
  await mensagens.getByText('Movimento (U1): nao').first().waitFor();
  await peca('K1').getByText('Em repouso').waitFor();
  await peca('U1').getByRole('checkbox').first().check();
  // O tempo do firmware é emulado: com o computador ocupado, passa mais devagar que o relógio.
  await mensagens.getByText('Movimento (U1): sim').first().waitFor({ timeout: 40_000 });
  await peca('K1').getByText('Acionado').waitFor();
  await foto('simulacao-firmware');
  await botao('Parar').click();
  await page.locator('[data-modo]').waitFor({ state: 'detached' });
});

await passo('compila, leva o erro à linha, instala biblioteca e grava pela USB', async () => {
  await page.goto(`${base}/projetos/${esp.id}/codigo`);
  const compilacao = page.getByRole('region', { name: 'Compilação' });
  await compilacao.getByRole('button', { name: 'Baixar e instalar' }).click();
  await compilacao.getByText('Falta no servidor').waitFor({ state: 'detached' });
  await compilacao.getByRole('button', { name: 'Compilar' }).click();
  await compilacao.getByRole('button', { name: /Erro, linha 1\..*naoExiste/ }).click();
  await foto('compilacao-erro');
  await page.goto(`${base}/projetos/${presenca.id}/codigo?vista=gravar`);
  const usb = page.getByRole('region', { name: 'Gravar pela USB deste computador' });
  await usb.getByLabel('Porta serial').getByText('COM7, Arduino Nano').waitFor({ state: 'attached' });
  await usb.getByRole('button', { name: 'Gravar na placa' }).click();
  await usb.getByText('Programa gravado em COM7.').waitFor();
  assert.equal(gravacoes, 1);
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Baixar .hex' }).click()]);
  assert.match(d.suggestedFilename(), /\.hex$/);
  await foto('gravar');
});

await finalizar();
