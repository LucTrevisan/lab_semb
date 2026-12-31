import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { centroDaIlha, conteudoVazio, ehEscudo, lugarDaRef, montarProtoboard, noLugar, PLACA, serigrafia, SOQUETE_MM, VIA_D, type BaseCatalogo, type ItemProjeto, type Pcb, type PecaPcb, type Rotas } from '@openlab/core';
import type { Ancora } from './componentes.ts';
import { Molde, type Acervo, type Tinta } from './estudio.ts';
import { construirPeca } from './peca3d.ts';
import { barraMacho, borneParafuso, mat, MM, solda } from './pecinhas.ts';
import { construirPlaca } from './placas.ts';

// Placa de circuito montada, com os mesmos modelos da protoboard. Unidade: um passo de 2,54 mm. A face de cima fica em y = 0.

export const ESP_PLACA = 1.6 * MM;
export interface Parte { id: string; ref: string; nome: string; no: TransformNode; topo: number }
export interface PlacaPronta { raiz: TransformNode; partes: Parte[]; /** Ponta de cada pino dos conectores para fios: "peça pino". */ conectores: Map<string, Ancora>; descartar: () => void }

/** Corta o que passa por baixo, como os terminais depois da solda. */
export function apararAbaixo(no: TransformNode, min: number) {
  for (const m of no.getChildMeshes(true) as Mesh[]) { const p = m.getVerticesData('position'); if (!p) continue; for (let i = 1; i < p.length; i += 3) if (p[i]! < min) p[i] = min; m.setVerticesData('position', p); m.refreshBoundingInfo(); }
}
/** Modelo de um item do projeto, sozinho, com os pinos no sistema dele. */
export function modeloDoItem(acervo: Acervo, cat: BaseCatalogo, item: ItemProjeto): { no: TransformNode; topo: number; pinos: { pino: string; x: number; z: number }[]; ancoras: Map<string, Ancora>; /** Centro do corpo. */ centro: { x: number; z: number } } | null {
  const r = montarProtoboard({ ...conteudoVazio('peça'), itens: [item] }, cat), p = r.ok ? r.montagem.pecas[0] : undefined;
  if (!r.ok || !p) return null;
  const b = new Molde(acervo), { topo, ancoras } = construirPeca(b, r.montagem, p, 0), no = b.concluir(p.ref);
  return { no, topo, ancoras, centro: { x: p.corpo.x + p.corpo.w / 2, z: -(p.corpo.y + p.corpo.h / 2) }, pinos: p.pernas.map((q) => ({ pino: q.pino, x: q.x, z: -q.y })) };
}

let serie = 0;
export function montarPlaca3d(acervo: Acervo, cat: BaseCatalogo, pcb: Pcb, rotas: Rotas | null, titulo: string): PlacaPronta {
  const [L, A] = [pcb.largura * MM, pcb.altura * MM], X = (x: number) => x * MM - L / 2, Z = (y: number) => A / 2 - y * MM, vez = ++serie;
  const raiz = new TransformNode('placa de circuito', acervo.scene), partes: Parte[] = [], conectores = new Map<string, Ancora>();

  // Face pintada: cobre sob o verniz, ilhas douradas e serigrafia. Vista por baixo, a face é virada em torno do eixo x.
  const pintar = (baixo: boolean) => (t: Tinta) => {
    const s = baixo ? -1 : 1, em = (x: number, y: number): [number, number] => [X(x), s * Z(y)], branco = '#f4f7f5';
    t.fundo('#11573a', 0.3);
    for (const r of rotas?.trilhas ?? []) if ((r.camada === 'B') === baixo) t.trilha(r.pontos.map(([x, y]) => em(x, y)), r.largura * MM, '#3fa873');
    for (const v of rotas?.vias ?? []) t.ilha(...em(v.x, v.y), (VIA_D / 2) * MM, 0.12);
    for (const p of pcb.pecas) {
      const girar = (x: number, y: number) => { const g = (p.giro * Math.PI) / 180; return em(p.x + x * Math.cos(g) + y * Math.sin(g), p.y - x * Math.sin(g) + y * Math.cos(g)); };
      p.pegada.ilhas.forEach((k, i) => { const [x, z] = em(...centroDaIlha(p, i)); if (k.quadrada) t.ret(x, z, k.diametro * MM, k.diametro * MM, '#e2b65c', 1, 0.3); t.ilha(x, z, (k.diametro / 2) * MM, (k.furo / 2) * MM); });
      if (baixo) continue;
      const controladora = p.id === PLACA;
      for (const [x1, y1, x2, y2] of serigrafia(p.pegada, controladora)) t.trilha([girar(x1, y1), girar(x2, y2)], 0.07, branco);
      const reto = (g: number) => { const v = ((g % 360) + 360) % 360; return v > 90 && v <= 270 ? v - 180 : v; };
      const [rx, ry] = lugarDaRef(p.pegada, controladora); t.texto(...girar(rx, ry), p.ref, 0.58, { graus: reto(p.giro) });
      for (const l of p.pegada.legendas) t.texto(...girar(l.x, l.y), l.texto, 0.42, { graus: reto(p.giro + 90) });
    }
    for (const f of pcb.furos) t.furo(...em(f.x, f.y), (f.d / 2) * MM);
    // O nome do projeto vai na borda que estiver livre. Sem espaço, não é impresso.
    const nome = titulo.length > 42 ? `${titulo.slice(0, 41)}…` : titulo, alto = Math.min(0.55, (L - 6) / Math.max(8, nome.length) / 0.8), larg = nome.length * alto * 0.8;
    const livre = [-A / 2 + 0.7, A / 2 - 0.7].find((z) => !pcb.pecas.some((p) => p.pegada.areas.some((a) => { const r = noLugar(a, p); return Math.abs(Z(r.y + r.h / 2) - z) < (r.h * MM + alto) / 2 && Math.abs(X(r.x + r.w / 2)) < (r.w * MM + larg) / 2; })));
    if (!baixo && livre !== undefined) t.texto(0, livre, nome, alto);
  };
  const chapa = new Molde(acervo), faces = [`pcb ${vez} cima`, `pcb ${vez} baixo`].map((k, i) => acervo.pintado(k, L, A, 90, pintar(i === 1)));
  chapa.corpo(acervo.material('borda', '#5b7d4d'), 0, 0, L, A, 0.45, [[-ESP_PLACA, 0], [0, 0]], { topo: false });
  chapa.face(faces[0]!, 0, 0, 0, L, A, 0.45); chapa.em(0, -ESP_PLACA, 0, 0, () => chapa.face(faces[1]!, 0, 0, 0, L, A, 0.45), 180);
  // Solda dos terminais, por baixo.
  for (const p of pcb.pecas) p.pegada.ilhas.forEach((_, i) => { const [x, y] = centroDaIlha(p, i); chapa.em(X(x), -ESP_PLACA, Z(y), 0, () => solda(chapa, [0, 0, 0], 0.27), 180); });
  chapa.concluir('chapa').parent = raiz;

  const guardar = (p: PecaPcb, dentro: TransformNode[], topo: number, nome: string) => { const no = new TransformNode(`parte ${p.ref}`, acervo.scene); no.parent = raiz; for (const d of dentro) d.parent = no; partes.push({ id: p.id, ref: p.ref, nome, no, topo }); return no; };
  for (const p of pcb.pecas) {
    const centros = p.pegada.ilhas.map((k, i) => { const [x, y] = centroDaIlha(p, i); return { pino: k.pino, x: X(x), z: Z(y), grande: k.diametro > 2 }; }), giro = -p.giro;
    if (p.id === PLACA) {
      // O modelo da controladora tem o USB em -x.
      const escudo = ehEscudo(pcb.placa), topoUsb = pcb.placa.ladoUsb === 'topo', b = new Molde(acervo), y = escudo ? -(1.6 + 11) * MM : (SOQUETE_MM + 1.6) * MM;
      const local = p.pegada.ilhas.map((k) => ({ id: k.pino, x: (topoUsb ? k.y : -k.y) * MM, z: (topoUsb ? k.x : -k.x) * MM }));
      const topo = construirPlaca(b, pcb.placa, local, y, true), no = b.concluir(pcb.placa.nome);
      if (!escudo) apararAbaixo(no, 0.3);
      no.rotation.y = ((giro + (topoUsb ? 90 : -90)) * Math.PI) / 180; no.position.set(X(p.x), 0, Z(p.y));
      guardar(p, [no], escudo ? 0.6 : topo, pcb.placa.nome);
      // Soquetes, ou a barra longa que entra no Uno.
      const s = new Molde(acervo); if (escudo) barraMacho(s, centros, 0, y + 1.4, 0.35); else for (const c of centros) { s.bloco(mat.preto(s), c.x, 0, c.z, 0.98, y - 1.58, 0.98, { chanfro: 0.03 }); }
      const base = s.concluir('soquetes'); base.parent = raiz;
      continue;
    }
    if (p.conexao === 'fios') {
      const b = new Molde(acervo), sinal = centros.filter((c) => !c.grande), borne = centros.filter((c) => c.grande);
      if (sinal.length) barraMacho(b, sinal, 0, -1.1, 3.2);
      if (borne.length) { const [cx, cz] = [borne.reduce((t, c) => t + c.x, 0) / borne.length, borne.reduce((t, c) => t + c.z, 0) / borne.length]; b.em(cx, 0, cz, giro, () => borneParafuso(b, borne.map((_, i) => (i - (borne.length - 1) / 2) * 2), 0, 0, '#2f8f55', -1, 1.98)); }
      for (const c of sinal) conectores.set(`${p.id} ${c.pino}`, { p: [c.x, 1, c.z], dir: [0, 1, 0], tipo: 'pino' });
      const g = (giro * Math.PI) / 180; for (const c of borne) conectores.set(`${p.id} ${c.pino}`, { p: [c.x - Math.sin(g) * 1.5, 0.8, c.z - Math.cos(g) * 1.5], dir: [-Math.sin(g), 0, -Math.cos(g)], tipo: 'borne' });
      guardar(p, [b.concluir(`conector ${p.ref}`)], 3.2, `Conector para ${p.componente!.nome}`);
      continue;
    }
    const m = modeloDoItem(acervo, cat, p.item!);
    if (!m) continue;
    // Encaixa os pinos do modelo nas ilhas: mesmo centro e o giro que melhor alinha os pares.
    const usados = new Map<string, number>(), pares = m.pinos.flatMap((q) => { const n = usados.get(q.pino) ?? 0, alvos = centros.filter((c) => c.pino === q.pino); usados.set(q.pino, n + 1); return alvos[n] ? [[q, alvos[n]!] as const] : []; });
    const media = (f: (k: (typeof pares)[number]) => number) => pares.reduce((t, k) => t + f(k), 0) / Math.max(1, pares.length), [ax, az, bx, bz] = [media(([a]) => a.x), media(([a]) => a.z), media(([, b]) => b.x), media(([, b]) => b.z)];
    let [sen, cos] = [0, 0]; for (const [a, b] of pares) { const [px, pz, qx, qz] = [a.x - ax, a.z - az, b.x - bx, b.z - bz]; sen += pz * qx - px * qz; cos += px * qx + pz * qz; }
    apararAbaixo(m.no, -ESP_PLACA - 0.35);
    const eixo = new TransformNode(`eixo ${p.ref}`, acervo.scene); m.no.parent = eixo; m.no.position.set(-ax, 0, -az); eixo.rotation.y = Math.atan2(sen, cos); eixo.position.set(bx, 0, bz);
    guardar(p, [eixo], m.topo, p.componente!.nome);
  }
  return { raiz, partes, conectores, descartar: () => { raiz.dispose(false, false); for (const f of faces) f.dispose(false, true); } };
}
