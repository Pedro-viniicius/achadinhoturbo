// QA do "produto pausado" (docs/produto/planos/produto-pausado-descarta.md; CA1 a CA8), rodada 1. Casos de borda e
// regressões que os testes do dev (anuncios-inativos, anuncio-inativo-regras, anuncio-inativo-fila) não fecham: a mesma
// chave recusada em regras diferentes (em sequência e ao mesmo tempo), recusa na regra e na fila com o teto em 4, relógio
// que anda para trás, reinício entre o `marcar` e o `remover`, lote grande contra o teto, cliente do Etiqueta que
// devolve lixo, fonte antiga sem código MLB, item `descartado` que não é o da recusa, volta do anúncio depois dos 7 dias
// e o texto cru em inglês em qualquer lugar. Agendador e fila reais, WhatsApp simulado, Etiqueta falso. Sem rede.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb } from '../src/db.js';
import { createScheduler } from '../src/scheduler.js';
import { createLinkService, ErroLinkML } from '../src/links.js';
import { createWhatsApp } from '../src/whatsapp.js';
import { createCatalogoItens } from '../src/catalogo-itens.js';
import { createAmazon } from '../src/amazon.js';
import { paraCandidato } from '../src/catalogo.js';
import { createAnunciosInativos, TETO_REMOCOES_24H } from '../src/anuncios-inativos.js';
import * as mlReal from '../src/ml.js';

// ------------------------------------------------------------------------------------------- sem rede nenhuma
const fetchOriginal = globalThis.fetch;
let chamadasDeRede = 0;
test.before(() => { globalThis.fetch = async () => { chamadasDeRede++; throw new Error('rede proibida no teste'); }; });
test.after(() => {
  globalThis.fetch = fetchOriginal;
  assert.equal(chamadasDeRede, 0, 'nenhum pedido de rede');
});

const pastas = [];
after(() => { for (const p of pastas) fs.rmSync(p, { recursive: true, force: true }); });
const tmp = () => { const p = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-inativo-')); pastas.push(p); return p; };

const MIN = 60000;
const HORA = 60 * MIN;
const DIA = 24 * HORA;
const T0 = new Date(2026, 10, 11, 14, 0).getTime();
const idDe = (url) => /MLB-?(\d+)/.exec(String(url))?.[1] ?? null;
const n = (id) => Number(id) - 4000000000;
const mlb = (i) => `MLB${4000000000 + i}`;
const TITULOS = ['Panela Pressão Elétrica Mondial', 'Cadeira Gamer Reclinável Azul', 'Mochila Notebook Executiva Couro', 'Aspirador Robô Inteligente Wifi',
  'Smartwatch Esportivo Prova Água', 'Luminária Mesa Articulada Led', 'Toalha Banho Algodão Egípcio', 'Kit Ferramentas Maleta Completa',
  'Liquidificador Turbo Inox Preto'];
const titulo = (i) => TITULOS[i - 1];
const oferta = (i, extra = {}) => ({ id: i, loja: 'ml', titulo: titulo(i), preco: 100 + i, preco_antigo: 150 + i, desconto_pct: 30, categoria: 'Casa', item_id: mlb(i), link: 'https://meli.la/TerCeiro1', ...extra });
const FRASE = 'Descartada: o Mercado Livre recusou gerar o link (o anúncio está pausado ou inativo). Ela fica 7 dias fora da escolha de todas as regras.';
const REMOVIDA = (i) => `Saiu do catálogo do Etiqueta: ${mlb(i)} (o anúncio está pausado ou inativo no Mercado Livre).`;
const TEXTO_CRU = /must be active|status:\s*paused|paused|closed|inactive/i;
const pausado = () => new ErroLinkML('The article must be active, status: paused', { classe: 'recusa', causa: 'anuncio_inativo', detalhe: 'x' });

/** Dublê do serviço de links no modo da extensão, sempre on-line. `estado.link(p, i)` decide (lança = falha). */
function linksDuble() {
  const base = createLinkService({ getMode: () => 'fake' });
  const estado = { pedidos: [], link: (p, i) => `https://meli.la/Ok${i}x` };
  Object.assign(base, {
    modo: () => 'extension',
    status: () => ({ online: true, central: { estado: 'respondendo', testeLiberado: false } }),
    central: () => ({ estado: 'respondendo', testeLiberado: false }),
    async requestLink(p) { const i = n(idDe(p.url)); estado.pedidos.push(i); return estado.link(p, i); },
  });
  return { links: base, estado };
}

/** Agendador com catálogo falso (ofertas no formato do Etiqueta) e `ml` com resolveOffer falso para a fila. */
function montar({ ofertas = [], semCatalogo = false } = {}) {
  const dir = tmp(); const db = openDb(dir);
  const wa = createWhatsApp({ db, dir, dryRun: true }); wa.connect();
  const { links, estado: lk } = linksDuble();
  const amazon = createAmazon({ db, fetch: async () => { throw new Error('rede proibida (Amazon)'); }, esperar: async () => {}, lerConexao: () => ({ tag: 'achadinho-20' }) });
  const estado = { ofertas };
  const et = { pedidos: [], resposta: () => ({ resultado: 'removido' }), atraso: 0 };
  const fonte = {
    async candidatos(cfg, ctx) { return estado.ofertas.map(paraCandidato).filter((c) => c && !ctx.tratada(c, cfg.ordem)); },
    avancar() {},
    async removerAnuncio(chave) {
      et.pedidos.push(chave);
      if (et.atraso) await new Promise((r) => setTimeout(r, et.atraso));
      return et.resposta(chave);
    },
  };
  const ml = { ...mlReal, async resolveOffer(c) { return { key: mlReal.extractItemId(c.url) ?? c.key, url: c.url, title: c.title || 'Produto da Fila', price: c.price ?? 89.9, oldPrice: 149.9, discountPct: 40, sold: 10, freeShipping: true, image: null }; } };
  const catalogoItens = createCatalogoItens({ db, wa, links, amazon });
  const scheduler = createScheduler({ db, wa, links, ml, fast: true, amazon, catalogo: semCatalogo ? null : fonte, catalogoItens });
  for (const [jid, nome] of [['111@g.us', 'Achadinhos'], ['222@g.us', 'Tech']]) db.prepare('INSERT INTO groups (jid, name, size, updated_at) VALUES (?,?,?,?)').run(jid, nome, 10, Date.now());
  db.prepare('INSERT INTO tags (name, created_at) VALUES (?,?)').run('etiquetaA', Date.now());
  const logs = (id) => db.prepare('SELECT level, offer_title, message FROM log WHERE rule_id IS ? ORDER BY id').all(id).map((l) => ({ ...l }));
  const todosLogs = () => db.prepare('SELECT level, offer_title, message FROM log ORDER BY id').all().map((l) => ({ ...l }));
  const saiu = () => wa.simulated.map((m) => m.text.split('\n')[0].replace(/^\*|\*$/g, ''));
  const linha = (i) => { const l = db.prepare('SELECT * FROM anuncios_inativos WHERE chave = ?').get(typeof i === 'number' ? mlb(i) : i); return l ? { ...l } : null; };
  return { db, dir, wa, links, lk, scheduler, estado, et, catalogoItens, logs, todosLogs, saiu, linha };
}

const regraCatalogo = (db, { per = 1, dedupe = 7, ordem = 'relevancia', nome = 'Catálogo' } = {}) => Number(db.prepare(`INSERT INTO rules (name, enabled, tag_id, template_id,
  group_jids, source_type, source_config, sources, per_run, interval_min, window_start, window_end, dedupe_days, send_image, created_at)
  VALUES (?, 1, 1, 1, '["111@g.us"]', 'list', '{}', ?, ?, 60, '00:00', '23:59', ?, 0, ?)`)
  .run(nome, JSON.stringify([{ type: 'catalogo', tag_id: null, config: { ordem, lojas: ['ml'] } }]), per, dedupe, Date.now()).lastInsertRowid);
/** Regra da "Lista de links" (fonte antiga) com as linhas dadas (texto livre, uma por linha). */
const regraListaTexto = (db, linhas, { per = 1 } = {}) => Number(db.prepare(`INSERT INTO rules (name, enabled, tag_id, template_id, group_jids, source_type,
  source_config, per_run, interval_min, window_start, window_end, dedupe_days, send_image, created_at)
  VALUES ('Lista', 1, 1, 1, '["111@g.us"]', 'list', ?, ?, 60, '00:00', '23:59', 7, 0, ?)`)
  .run(JSON.stringify({ items: linhas.join('\n') }), per, Date.now()).lastInsertRowid);
const semErro = (logs) => assert.ok(logs.every((l) => l.level !== 'erro'), JSON.stringify(logs));
const semTextoCru = (logs) => { for (const l of logs) assert.doesNotMatch(String(l.message), /must be active|status:\s*paused/i, `texto cru: ${l.message}`); };

// ======================================================================================================= regras: a mesma chave

test('QA/CA4: a mesma chave em duas regras no mesmo tick (em sequência): a 2ª nem pede link e o Etiqueta é chamado uma vez só', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: T0 });
  const s = montar({ ofertas: [oferta(1), oferta(2), oferta(3)] });
  s.lk.link = (p, i) => { if (i === 1) throw pausado(); return `https://meli.la/Ok${i}x`; };
  const a = regraCatalogo(s.db, { per: 1, nome: 'A' });
  const b = regraCatalogo(s.db, { per: 1, ordem: 'atualizacao', nome: 'B' });
  await s.scheduler.runRule(a);
  const pedidosDeLinkAntes = s.lk.pedidos.filter((i) => i === 1).length;
  await s.scheduler.runRule(b);
  assert.equal(pedidosDeLinkAntes, 1);
  assert.equal(s.lk.pedidos.filter((i) => i === 1).length, 1, 'a regra B não pediu link da bloqueada');
  assert.deepEqual(s.et.pedidos, [mlb(1)]);
  assert.equal(s.logs(b).filter((l) => l.message === REMOVIDA(1)).length, 0, 'a B não repete a linha da removida');
  assert.equal(s.db.prepare('SELECT COUNT(*) AS n FROM anuncios_inativos').get().n, 1);
  assert.deepEqual(s.saiu(), [titulo(2), titulo(2)], 'cada regra tem a sua janela: a 2 sai nas duas, a 1 em nenhuma');
  semErro(s.todosLogs()); semTextoCru(s.todosLogs());
});

test('QA/CA4/CA7: a mesma chave recusada por duas regras AO MESMO TEMPO: no máximo uma remoção e um registro', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: T0 });
  const s = montar({ ofertas: [oferta(1)] });
  s.lk.link = (p, i) => { if (i === 1) throw pausado(); return `https://meli.la/Ok${i}x`; };
  s.et.atraso = 20; // o pedido da 1ª ainda está no ar quando a 2ª chega
  const a = regraCatalogo(s.db, { per: 1, nome: 'A' });
  const b = regraCatalogo(s.db, { per: 1, ordem: 'atualizacao', nome: 'B' });
  await Promise.all([s.scheduler.runRule(a), s.scheduler.runRule(b)]);
  assert.ok(s.et.pedidos.length <= 1, `o Etiqueta foi chamado ${s.et.pedidos.length}x para a mesma chave: ${s.et.pedidos}`);
  assert.equal(s.db.prepare('SELECT COUNT(*) AS n FROM anuncios_inativos').get().n, 1);
  const removidas = s.todosLogs().filter((l) => l.message === REMOVIDA(1));
  assert.equal(removidas.length, 1, 'uma só linha "Saiu do catálogo"');
  assert.equal(s.linha(1).remocao, 'removido');
  semErro(s.todosLogs());
});

test('QA/CA4: dois anúncios com o mesmo código na lista do catálogo (duplicata): um pedido de link, um do Etiqueta, uma vaga reposta', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: T0 });
  const s = montar({ ofertas: [oferta(1), oferta(1, { id: 11, titulo: 'Panela Pressão Elétrica Mondial Outra Cor' }), oferta(2)] });
  s.lk.link = (p, i) => { if (i === 1) throw pausado(); return `https://meli.la/Ok${i}x`; };
  const id = regraCatalogo(s.db, { per: 1 });
  const r = await s.scheduler.runRule(id);
  assert.equal(s.lk.pedidos.filter((i) => i === 1).length, 1, 'o código recusado é pedido uma vez só');
  assert.deepEqual(s.et.pedidos, [mlb(1)]);
  assert.deepEqual(s.saiu(), [titulo(2)]);
  assert.equal(r.offers, 1);
});

// ======================================================================================================= teto: regra e fila juntas

test('QA/CA7: teto em 4 com recusa na regra e na fila ao mesmo tempo: só uma remoção, a outra vira teto, um aviso, nenhum erro', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: T0 });
  const s = montar({ ofertas: [oferta(1), oferta(2)] });
  s.lk.link = (p, i) => { if (i === 1 || i === 7) throw pausado(); return `https://meli.la/Ok${i}x`; };
  // quatro remoções feitas há 1 h (de outros produtos)
  for (let i = 101; i <= 104; i++) {
    s.db.prepare("INSERT INTO anuncios_inativos (chave, titulo, origem, visto_em, ate, remocao, removido_em) VALUES (?, 'x', 'regra', ?, ?, 'removido', ?)")
      .run(mlb(i), T0 - HORA, T0 + 6 * DIA, T0 - HORA);
  }
  s.et.atraso = 15;
  const regra = regraCatalogo(s.db, { per: 1 });
  // a fila: Disparo manual de um anúncio que a Central recusa (código …007)
  const { id: idEnvio } = await s.scheduler.envios.criar({ tipo: 'oferta', url: `https://produto.mercadolivre.com.br/MLB-${4000000007}-x`, tag_id: 1, template_id: 1, group_jids: ['222@g.us'], quando: 'agora' });
  await Promise.all([s.scheduler.runRule(regra), s.scheduler.envios.runEnvio(idEnvio)]);
  const removidas = s.db.prepare("SELECT COUNT(*) AS n FROM anuncios_inativos WHERE remocao = 'removido' AND removido_em > ?").get(T0 - DIA).n;
  assert.equal(removidas, 5, 'nunca passa de 5 em 24 h (4 + 1)');
  assert.equal(s.et.pedidos.length, 1, `um único pedido ao Etiqueta: ${s.et.pedidos}`);
  const teto = s.db.prepare("SELECT COUNT(*) AS n FROM anuncios_inativos WHERE remocao = 'teto'").get().n;
  assert.equal(teto, 1);
  const avisos = s.todosLogs().filter((l) => l.message.startsWith('Catálogo do Etiqueta: já tirei 5 ofertas'));
  assert.equal(avisos.length, 1, 'o aviso do teto sai uma vez só, somando regra e fila');
  assert.equal(avisos[0].level, 'aviso');
  semErro(s.todosLogs()); semTextoCru(s.todosLogs());
  // a recusa das duas ficou bloqueada, com ou sem remoção
  assert.equal(s.scheduler.inativos.bloqueado(mlb(1)), true);
  assert.equal(s.scheduler.inativos.bloqueado(mlb(7)), true);
});

test('QA/CA7: recusa na regra com o teto já cheio: nada é pedido, a oferta vai a descartado e a vaga é reposta', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: T0 });
  const s = montar({ ofertas: [oferta(1), oferta(2)] });
  s.lk.link = (p, i) => { if (i === 1) throw pausado(); return `https://meli.la/Ok${i}x`; };
  for (let i = 101; i <= 105; i++) {
    s.db.prepare("INSERT INTO anuncios_inativos (chave, titulo, origem, visto_em, ate, remocao, removido_em) VALUES (?, 'x', 'fila', ?, ?, 'removido', ?)")
      .run(mlb(i), T0 - 2 * HORA, T0 + 5 * DIA, T0 - 2 * HORA);
  }
  const id = regraCatalogo(s.db, { per: 1 });
  await s.scheduler.runRule(id);
  assert.deepEqual(s.et.pedidos, []);
  assert.equal(s.linha(1).remocao, 'teto');
  assert.deepEqual(s.saiu(), [titulo(2)], 'a vaga foi reposta mesmo sem a remoção');
  assert.equal(s.logs(id).filter((l) => l.level === 'aviso' && l.message.startsWith('Catálogo do Etiqueta: já tirei 5')).length, 1);
  semErro(s.logs(id));
});

// ======================================================================================================= relógio e reinício

test('QA/CA7: relógio do sistema que volta 30 min depois de 5 remoções: o teto continua valendo (não abre vaga)', async () => {
  const db = openDb(tmp());
  const rel = { t: T0 };
  const pedidos = [];
  const inativos = createAnunciosInativos({ db, agora: () => rel.t, catalogo: { async removerAnuncio(c) { pedidos.push(c); return { resultado: 'removido' }; } } });
  for (let i = 1; i <= 5; i++) { inativos.marcar({ chave: mlb(i), titulo: 'p', origem: 'regra' }); }
  await inativos.remover([1, 2, 3, 4, 5].map(mlb));
  assert.equal(pedidos.length, 5);
  rel.t = T0 - 30 * MIN; // o relógio voltou (NTP, hora de verão mal tratada)
  inativos.marcar({ chave: mlb(6), titulo: 'p', origem: 'regra' });
  const r = await inativos.remover([mlb(6)]);
  assert.equal(pedidos.length, 5, 'sem pedido novo');
  assert.equal(r.teto, true);
  assert.equal(inativos.bloqueado(mlb(6)), true);
});

test('QA/CA4: relógio que volta: a chave removida há "menos de 24 h" (no futuro) não é pedida de novo e as bloqueadas seguem bloqueadas', async () => {
  const db = openDb(tmp());
  const rel = { t: T0 };
  const pedidos = [];
  const inativos = createAnunciosInativos({ db, agora: () => rel.t, catalogo: { async removerAnuncio(c) { pedidos.push(c); return { resultado: 'removido' }; } } });
  inativos.marcar({ chave: mlb(1), titulo: 'p', origem: 'regra' });
  await inativos.remover([mlb(1)]);
  rel.t = T0 - 3 * HORA;
  assert.equal(inativos.bloqueado(mlb(1)), true);
  inativos.marcar({ chave: mlb(1), titulo: 'p', origem: 'regra' });
  const r = await inativos.remover([mlb(1)]);
  assert.equal(pedidos.length, 1);
  assert.deepEqual(r.ausentes, [mlb(1)]);
});

test('QA/CA4/CA8: reinício entre o marcar e o remover: o bloqueio sobrevive, o registro diz "não pedido" e a próxima chamada pede', async () => {
  const dir = tmp();
  const rel = { t: T0 };
  let db = openDb(dir);
  let inativos = createAnunciosInativos({ db, agora: () => rel.t });
  assert.equal(inativos.marcar({ chave: mlb(1), titulo: 'Panela', origem: 'regra' }), true);
  db.close?.();
  // o processo reiniciou: banco aberto de novo, módulo novo, Etiqueta de volta
  db = openDb(dir);
  const pedidos = [];
  inativos = createAnunciosInativos({ db, agora: () => rel.t, catalogo: { async removerAnuncio(c) { pedidos.push(c); return { resultado: 'removido' }; } } });
  assert.equal(inativos.bloqueado(mlb(1)), true, 'o bloqueio sobreviveu');
  const antes = db.prepare('SELECT remocao, removido_em, titulo, origem FROM anuncios_inativos WHERE chave = ?').get(mlb(1));
  assert.deepEqual({ ...antes }, { remocao: null, removido_em: null, titulo: 'Panela', origem: 'regra' });
  const r = await inativos.remover([mlb(1)]);
  assert.deepEqual(r.removidas, [{ chave: mlb(1), titulo: 'Panela' }]);
  assert.deepEqual(pedidos, [mlb(1)]);
});

test('QA/CA4: a linha com falha ou teto é pedida de novo na próxima recusa; a "removida" só depois de 24 h', async () => {
  const db = openDb(tmp());
  const rel = { t: T0 };
  const et = { r: { resultado: 'falha', causa: 'fora_do_ar' }, pedidos: [] };
  const inativos = createAnunciosInativos({ db, agora: () => rel.t, catalogo: { async removerAnuncio(c) { et.pedidos.push(c); return et.r; } } });
  inativos.marcar({ chave: mlb(1), titulo: 'p', origem: 'regra' });
  assert.equal((await inativos.remover([mlb(1)])).falha, 'fora_do_ar');
  assert.equal(db.prepare('SELECT remocao FROM anuncios_inativos').get().remocao, 'falha');
  et.r = { resultado: 'removido' };
  rel.t += MIN;
  inativos.marcar({ chave: mlb(1), titulo: 'p', origem: 'regra' });
  assert.equal((await inativos.remover([mlb(1)])).removidas.length, 1);
  assert.equal(et.pedidos.length, 2);
  rel.t += 24 * HORA + MIN; // passou a janela da removida
  inativos.marcar({ chave: mlb(1), titulo: 'p', origem: 'regra' });
  const r = await inativos.remover([mlb(1)]);
  assert.equal(r.removidas.length, 1, 'depois de 24 h pede outra vez');
  assert.equal(et.pedidos.length, 3);
});

// ======================================================================================================= lote, concorrência, lixo

test('QA/CA7: lote de 40 chaves marcadas com o teto vazio: exatamente 5 pedidos, 35 viram teto e o aviso sai uma vez', async () => {
  const db = openDb(tmp());
  const pedidos = [];
  const inativos = createAnunciosInativos({ db, agora: () => T0, catalogo: { async removerAnuncio(c) { pedidos.push(c); return { resultado: 'removido' }; } } });
  const chaves = Array.from({ length: 40 }, (_, i) => mlb(i + 1));
  for (const c of chaves) inativos.marcar({ chave: c, titulo: 'p', origem: 'regra' });
  const r = await inativos.remover(chaves);
  assert.equal(pedidos.length, TETO_REMOCOES_24H);
  assert.equal(r.removidas.length, TETO_REMOCOES_24H);
  assert.equal(r.teto, true);
  assert.equal(r.avisarTeto, true);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM anuncios_inativos WHERE remocao = 'teto'").get().n, 35);
  assert.equal(chaves.filter((c) => inativos.bloqueado(c)).length, 40, 'todas seguem bloqueadas');
  const r2 = await inativos.remover(chaves);
  assert.equal(r2.avisarTeto, false, 'o aviso não repete na mesma janela');
  assert.equal(pedidos.length, TETO_REMOCOES_24H);
});

test('QA/CA7: 4 chamadas de remover ao mesmo tempo, 3 chaves cada, Etiqueta lento: 5 pedidos no total e nunca dois ao mesmo tempo', async () => {
  const db = openDb(tmp());
  let ativos = 0; let maxAtivos = 0; const pedidos = [];
  const inativos = createAnunciosInativos({ db, agora: () => T0, catalogo: { async removerAnuncio(c) {
    ativos++; maxAtivos = Math.max(maxAtivos, ativos); pedidos.push(c);
    await new Promise((r) => setTimeout(r, 3));
    ativos--; return { resultado: 'removido' };
  } } });
  const lotes = [0, 1, 2, 3].map((k) => [1, 2, 3].map((j) => mlb(k * 3 + j)));
  for (const c of lotes.flat()) inativos.marcar({ chave: c, titulo: 'p', origem: 'regra' });
  const rs = await Promise.all(lotes.map((l) => inativos.remover(l)));
  assert.equal(pedidos.length, 5);
  assert.equal(maxAtivos, 1);
  assert.equal(rs.reduce((a, r) => a + r.removidas.length, 0), 5);
  assert.equal(rs.filter((r) => r.avisarTeto).length, 1, 'um aviso só');
});

test('QA/CA4: o cliente do Etiqueta devolve lixo (null, texto, número, objeto sem resultado) ou lança: falha, nunca exceção, e para', async () => {
  for (const lixo of [null, undefined, 'removido', 42, {}, { resultado: 'talvez' }, { resultado: 'falha' }, []]) {
    const db = openDb(tmp());
    const pedidos = [];
    const inativos = createAnunciosInativos({ db, agora: () => T0, catalogo: { async removerAnuncio(c) { pedidos.push(c); return lixo; } } });
    inativos.marcar({ chave: mlb(1), titulo: 'p', origem: 'regra' }); inativos.marcar({ chave: mlb(2), titulo: 'p', origem: 'regra' });
    const r = await inativos.remover([mlb(1), mlb(2)]);
    assert.equal(typeof r.falha, 'string', `lixo ${JSON.stringify(lixo)}`);
    assert.deepEqual(pedidos, [mlb(1)], 'parou na primeira falha');
    assert.equal(db.prepare('SELECT remocao FROM anuncios_inativos WHERE chave = ?').get(mlb(1)).remocao, 'falha');
    assert.equal(db.prepare('SELECT remocao FROM anuncios_inativos WHERE chave = ?').get(mlb(2)).remocao, null);
    assert.equal(inativos.bloqueado(mlb(2)), true);
  }
});

test('QA/CA8: a causa devolvida pelo cliente nunca vai crua para a linha do Histórico (causa desconhecida e causa com texto de produto)', async () => {
  const { textoFalhaRemocao } = await import('../src/envios.js');
  for (const causa of ['coisa_inventada', 'The article must be active, status: paused', '', null, undefined, '__proto__', 'constructor', 'toString']) {
    const t = textoFalhaRemocao(causa);
    assert.match(t, /^Catálogo do Etiqueta: não consegui apagar a oferta recusada pelo Mercado Livre \(o Etiqueta respondeu algo que não esperávamos\)\./, String(causa));
    assert.doesNotMatch(t, /must be active|coisa_inventada|function|\[object/i);
  }
});

// ======================================================================================================= fonte antiga

test('QA/CA5: fonte antiga com link sem código MLB: recusa definitiva descarta, não grava registro, não chama o Etiqueta e a vaga é reposta', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: T0 });
  const s = montar();
  s.lk.link = (p, i) => { if (p.url.includes('sem-codigo')) throw pausado(); return `https://meli.la/Ok${i}x`; };
  // a 1ª não tem MLB na URL; a 2ª tem
  const id = regraListaTexto(s.db, [
    'https://produto.mercadolivre.com.br/sem-codigo-no-link | Produto Sem Codigo Qualquer | 50',
    `https://produto.mercadolivre.com.br/MLB-${4000000002}-x | ${titulo(2)} | 60`,
  ], { per: 1 });
  const r = await s.scheduler.runRule(id);
  assert.equal(s.db.prepare('SELECT COUNT(*) AS n FROM anuncios_inativos').get().n, 0);
  assert.deepEqual(s.et.pedidos, []);
  assert.deepEqual([r.offers, r.descartadas, r.errors], [1, 1, 0], JSON.stringify(s.logs(id)));
  assert.deepEqual(s.saiu(), [titulo(2)]);
  semErro(s.logs(id)); semTextoCru(s.logs(id));
});

test('QA/CA5: fonte antiga com a página de catálogo e pdp_filters: a chave do catálogo é bloqueada e o Etiqueta não é chamado', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: T0 });
  const s = montar();
  s.lk.link = () => { throw pausado(); };
  const id = regraListaTexto(s.db, [`https://www.mercadolivre.com.br/fone/p/MLB${4000000050}?pdp_filters=item_id:MLB${4000000060} | Fone Catalogo Bom | 50`], { per: 1 });
  await s.scheduler.runRule(id);
  assert.deepEqual(s.et.pedidos, []);
  assert.equal(s.scheduler.inativos.bloqueado(mlb(50)), true);
  semErro(s.logs(id));
});

test('QA/CA4: sem o Etiqueta configurado (catalogo nulo), a fonte antiga descarta e bloqueia em silêncio: nenhum aviso de falha, registro "não pedido", sem erro', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: T0 });
  const s = montar({ semCatalogo: true });
  s.lk.link = (p, i) => { if (i <= 3) throw pausado(); return `https://meli.la/Ok${i}x`; };
  const id = regraListaTexto(s.db, [1, 2, 3, 4].map((i) => `https://produto.mercadolivre.com.br/MLB-${4000000000 + i}-x | ${titulo(i)} | 50`), { per: 1 });
  const r = await s.scheduler.runRule(id);
  assert.deepEqual([r.offers, r.descartadas, r.errors], [1, 3, 0]);
  for (const i of [1, 2, 3]) assert.equal(s.scheduler.inativos.bloqueado(mlb(i)), true);
  assert.deepEqual(s.saiu(), [titulo(4)]);
  // achado R5 (rodada 2): sem o Etiqueta configurado não há o que avisar; o bloqueio de 7 dias vale igual
  assert.equal(s.logs(id).filter((l) => l.message.startsWith('Catálogo do Etiqueta')).length, 0, 'nenhuma linha do Etiqueta');
  for (const i of [1, 2, 3]) assert.deepEqual([s.linha(i).remocao, s.linha(i).removido_em], [null, null], `registro ${i}: não pedido`);
  assert.equal(s.logs(id).filter((l) => l.message === FRASE).length, 3, 'a frase do descarte, com o prazo, nas 3');
  semErro(s.logs(id)); semTextoCru(s.logs(id));
});

// ======================================================================================================= o item descartado

test('QA/CA2/regressão: só o descartado por recusa_ml deixa de barrar; esgotado, preço subiu, indisponível, outro produto e descartado sem oferta continuam barrando para sempre', () => {
  const dir = tmp(); const db = openDb(dir);
  const wa = createWhatsApp({ db, dir, dryRun: true });
  const itens = createCatalogoItens({ db, wa, links: createLinkService({ getMode: () => 'fake' }), agora: () => T0 + 400 * DIA });
  const regra = { id: 1, name: 'R', dedupe_days: 7 };
  db.prepare("INSERT INTO rules (id, name, created_at) VALUES (1, 'R', 1)").run();
  const mk = (i, status, oferta) => db.prepare('INSERT INTO catalogo_itens (rule_id, chave, loja, status, motivos, oferta, criado_em, decidido_em) VALUES (1, ?, ?, ?, ?, ?, 1, 1)')
    .run(mlb(i), 'ml', status, '[]', oferta);
  mk(1, 'descartado', JSON.stringify({ title: 'a', price: 1, descartado_por: 'recusada_ml' }));
  mk(2, 'descartado', JSON.stringify({ title: 'a', price: 1, descartado_por: 'esgotado' }));
  mk(3, 'descartado', JSON.stringify({ title: 'a', price: 1, descartado_por: 'preco_subiu' }));
  mk(4, 'descartado', JSON.stringify({ title: 'a', price: 1, descartado_por: 'indisponivel' }));
  mk(5, 'descartado', JSON.stringify({ title: 'a', price: 1, descartado_por: 'outro_produto' }));
  mk(6, 'descartado', JSON.stringify({ title: 'a', price: 1 }));
  mk(7, 'descartado', 'isto não é json');
  mk(8, 'descartado', 'null');
  mk(9, 'revisao', JSON.stringify({ title: 'a', price: 1, descartado_por: 'recusada_ml' }));
  mk(10, 'enviado', JSON.stringify({ title: 'a', price: 1, descartado_por: 'recusada_ml' }));
  for (const modo of ['relevancia', 'atualizacao']) {
    const r = (i) => itens.tratada(regra, { key: mlb(i) }, modo);
    assert.equal(r(1), false, `${modo}: a recusada pelo ML não barra (o bloqueio de 7 dias é quem barra)`);
    for (const i of [2, 3, 4, 5, 6, 7, 8]) assert.equal(r(i), true, `${modo}: descartado #${i} continua barrando para sempre`);
    assert.equal(r(9), true, `${modo}: item em revisão barra, mesmo com descartado_por velho`);
  }
});

test('QA/CA3/CA4: o anúncio volta ao ar depois dos 7 dias: sai normalmente, o item vira enviado, a linha do registro fica e a próxima execução não o repete', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: T0 });
  const s = montar({ ofertas: [oferta(1)] });
  let pausadoAinda = true;
  s.lk.link = (p, i) => { if (i === 1 && pausadoAinda) throw pausado(); return `https://meli.la/Ok${i}x`; };
  const id = regraCatalogo(s.db, { per: 1 });
  await s.scheduler.runRule(id);
  assert.deepEqual(s.saiu(), []);
  assert.equal(s.db.prepare('SELECT status FROM catalogo_itens WHERE chave = ?').get(mlb(1)).status, 'descartado');
  // o dono vê o anúncio de volta; passam 7 dias e um minuto
  pausadoAinda = false;
  t.mock.timers.setTime(T0 + 7 * DIA + MIN);
  await s.scheduler.runRule(id);
  assert.deepEqual(s.saiu(), [titulo(1)], 'voltou à escolha e saiu');
  assert.equal(s.db.prepare('SELECT status FROM catalogo_itens WHERE chave = ?').get(mlb(1)).status, 'enviado');
  const antes = s.saiu().length;
  t.mock.timers.setTime(T0 + 7 * DIA + 2 * HORA);
  await s.scheduler.runRule(id);
  assert.equal(s.saiu().length, antes, 'a dedupe de 7 dias vale de novo: não repete');
  assert.ok(s.linha(1), 'o registro de 90 dias continua');
  assert.equal(s.scheduler.inativos.bloqueado(mlb(1)), false);
});

// ======================================================================================================= migração

test('QA/CA8: banco que já tem a tabela com linhas reabre sem perder nada e sem erro; o índice continua um só', () => {
  const dir = tmp();
  let db = openDb(dir);
  db.prepare("INSERT INTO anuncios_inativos (chave, titulo, origem, visto_em, ate, remocao, removido_em) VALUES ('MLB1234567', 'Produto', 'fila', 10, 20, 'removido', 15)").run();
  db.close?.();
  for (let k = 0; k < 3; k++) {
    db = openDb(dir);
    db.close?.();
  }
  db = openDb(dir);
  assert.deepEqual({ ...db.prepare('SELECT * FROM anuncios_inativos').get() }, { chave: 'MLB1234567', titulo: 'Produto', origem: 'fila', visto_em: 10, ate: 20, remocao: 'removido', removido_em: 15 });
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'idx_inativos_remocao'").get().n, 1);
  // a restrição de origem e de remocao vale mesmo com linhas antigas
  assert.throws(() => db.prepare("INSERT INTO anuncios_inativos (chave, origem, visto_em, ate) VALUES ('MLB7654321', 'outra', 1, 2)").run());
  assert.throws(() => db.prepare("INSERT INTO anuncios_inativos (chave, origem, visto_em, ate, remocao) VALUES ('MLB7654321', 'regra', 1, 2, 'apagado')").run());
});

// ======================================================================================================= dado pessoal e texto cru

test('QA/CA8: nada pessoal no registro nem no Histórico das remoções: só código, título, origem e horas', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: T0 });
  const s = montar({ ofertas: [oferta(1)] });
  s.lk.link = () => { throw pausado(); };
  const id = regraCatalogo(s.db, { per: 1 });
  await s.scheduler.runRule(id);
  const colunas = s.db.prepare('PRAGMA table_info(anuncios_inativos)').all().map((c) => c.name);
  assert.deepEqual(colunas, ['chave', 'titulo', 'origem', 'visto_em', 'ate', 'remocao', 'removido_em']);
  const dump = JSON.stringify(s.db.prepare('SELECT * FROM anuncios_inativos').all()) + JSON.stringify(s.todosLogs());
  assert.doesNotMatch(dump, /@s\.whatsapp\.net|@g\.us|@lid|token|bearer|Authorization|\d{10,}@/i);
  semTextoCru(s.todosLogs());
});

// ======================================================================================================= de ponta a ponta com o cliente real

/** Etiqueta falso de verdade: servidor HTTP local (127.0.0.1) que guarda cada pedido e responde como `responder(req)` manda. */
async function etiquetaHttp(responder) {
  const http = await import('node:http');
  const pedidos = [];
  const srv = http.createServer((req, res) => {
    pedidos.push({ metodo: req.method, rota: req.url, auth: req.headers.authorization ?? null, corpo: req.headers['content-length'] ?? null, origem: req.headers.origin ?? null });
    const r = responder(req, pedidos.length);
    if (r === 'pendurar') return; // nunca responde
    res.writeHead(r.status, { 'content-type': 'application/json', ...(r.headers ?? {}) });
    res.end(JSON.stringify(r.corpo ?? {}));
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  return { pedidos, endereco: `http://127.0.0.1:${srv.address().port}`, fechar: () => { srv.closeAllConnections?.(); return new Promise((ok) => srv.close(ok)); } };
}

/** Agendador cujo `removerAnuncio` é o cliente REAL (src/catalogo.js) falando com `endereco`. */
async function montarComClienteReal(endereco, ofertas) {
  const { createCatalogo } = await import('../src/catalogo.js');
  const s = montar({ ofertas });
  const caminho = path.join(tmp(), 'api_token.txt');
  const TOKEN = `tkFALSO_QA_${'a1B2c3D4e5'.repeat(4)}`;
  fs.writeFileSync(caminho, `${TOKEN}\n`, { mode: 0o600 });
  const real = createCatalogo({ db: s.db, fetch: fetchOriginal, lerConexao: () => ({ endereco, caminho_token: caminho }) });
  const base = s.scheduler.catalogo;
  base.removerAnuncio = (c) => real.removerAnuncio(c); // o agendador já criou `inativos` com este mesmo objeto
  return { s, TOKEN };
}

test('QA/CA4/CA8 (ponta a ponta): cliente real contra um servidor HTTP: 200 gera a linha "Saiu do catálogo", 404 não gera, token só no cabeçalho, sem corpo', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: T0 });
  const srv = await etiquetaHttp((req) => (req.url.includes(mlb(2)) ? { status: 404, corpo: { error: 'oferta do Mercado Livre não encontrada' } } : { status: 200, corpo: { versao: 1, resultado: 'removido' } }));
  t.after(srv.fechar);
  const { s, TOKEN } = await montarComClienteReal(srv.endereco, [oferta(1), oferta(2), oferta(3)]);
  s.lk.link = (p, i) => { if (i <= 2) throw pausado(); return `https://meli.la/Ok${i}x`; };
  const id = regraCatalogo(s.db, { per: 1 });
  await s.scheduler.runRule(id);
  assert.deepEqual(srv.pedidos.map((p) => [p.metodo, p.rota]), [['POST', `/api/v1/ml/${mlb(1)}/anuncio-inativo`], ['POST', `/api/v1/ml/${mlb(2)}/anuncio-inativo`]]);
  for (const p of srv.pedidos) { assert.equal(p.auth, `Bearer ${TOKEN}`); assert.ok(p.corpo == null || p.corpo === '0'); assert.equal(p.origem, null); }
  assert.deepEqual([s.linha(1).remocao, s.linha(2).remocao], ['removido', 'ausente']);
  const removidas = s.logs(id).filter((l) => l.message.startsWith('Saiu do catálogo do Etiqueta'));
  assert.deepEqual(removidas.map((l) => l.message), [REMOVIDA(1)]);
  assert.deepEqual(s.saiu(), [titulo(3)]);
  const dump = JSON.stringify(s.todosLogs()) + JSON.stringify(s.db.prepare('SELECT * FROM anuncios_inativos').all());
  assert.ok(!dump.includes(TOKEN) && !dump.includes('tkFALSO'), 'o token nunca aparece no Histórico nem no registro');
  semErro(s.logs(id)); semTextoCru(s.logs(id));
});

test('QA/CA4 (ponta a ponta): Etiqueta antigo (405) não derruba o envio: aviso de atualização, bloqueio vale e só uma tentativa na execução', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: T0 });
  const srv = await etiquetaHttp(() => ({ status: 405, headers: { allow: 'GET' }, corpo: { error: 'método não permitido' } }));
  t.after(srv.fechar);
  const { s } = await montarComClienteReal(srv.endereco, [oferta(1), oferta(2), oferta(3)]);
  s.lk.link = (p, i) => { if (i <= 2) throw pausado(); return `https://meli.la/Ok${i}x`; };
  const id = regraCatalogo(s.db, { per: 1 });
  await s.scheduler.runRule(id);
  assert.equal(srv.pedidos.length, 1, 'parou na primeira falha');
  assert.equal(s.linha(1).remocao, 'falha');
  assert.equal(s.linha(2).remocao, null);
  assert.equal(s.scheduler.inativos.bloqueado(mlb(1)) && s.scheduler.inativos.bloqueado(mlb(2)), true);
  assert.deepEqual(s.saiu(), [titulo(3)]);
  const aviso = s.logs(id).filter((l) => l.message.includes('o Etiqueta precisa ser atualizado para apagar ofertas'));
  assert.equal(aviso.length, 1);
  assert.equal(aviso[0].level, 'aviso');
  semErro(s.logs(id));
});

test('QA/CA4 (ponta a ponta): Etiqueta que não responde nunca: a execução termina em ~5 s (prazo da remoção), com aviso de resultado incerto e sem erro', { timeout: 30000 }, async (t) => {
  const srv = await etiquetaHttp(() => 'pendurar');
  t.after(srv.fechar);
  const { s } = await montarComClienteReal(srv.endereco, [oferta(1), oferta(2)]);
  s.lk.link = (p, i) => { if (i === 1) throw pausado(); return `https://meli.la/Ok${i}x`; };
  const id = regraCatalogo(s.db, { per: 1 });
  const ini = Date.now();
  await s.scheduler.runRule(id);
  const gasto = Date.now() - ini;
  assert.ok(gasto >= 4500 && gasto < 9000, `a remoção esperou ${gasto} ms (prazo de 5 s)`);
  assert.deepEqual(s.saiu(), [titulo(2)], 'o envio saiu antes de esperar o Etiqueta');
  // achado S1 (rodada 2): o pedido saiu e o prazo acabou, então o Etiqueta pode ter apagado: 'incerto', que conta no teto
  assert.equal(s.linha(1).remocao, 'incerto');
  assert.equal(s.scheduler.inativos.bloqueado(mlb(1)), true);
  const incerta = s.logs(id).filter((l) => l.message.startsWith('Pode ter saído do catálogo do Etiqueta'));
  assert.deepEqual(incerta, [{ level: 'aviso', offer_title: titulo(1), message: `Pode ter saído do catálogo do Etiqueta: ${mlb(1)} (o Etiqueta demorou a responder; o anúncio está pausado ou inativo no Mercado Livre).` }]);
  assert.equal(s.logs(id).filter((l) => l.message.startsWith('Catálogo do Etiqueta: não consegui')).length, 0, 'não é falha');
  semErro(s.logs(id));
});

// ======================================================================================================= rodada 2

const URL_FILA = (i) => `https://produto.mercadolivre.com.br/MLB-${4000000000 + i}-x`;
const criarManual = async (s, i, extra = {}) => (await s.scheduler.envios.criar({ tipo: 'oferta', url: URL_FILA(i), tag_id: 1, template_id: 1, group_jids: ['111@g.us', '222@g.us'], quando: 'agora', ...extra })).id;
/** O `criar` acorda o tick do agendador, que roda o envio sozinho: espera a condição (até 3 s). */
const ate = async (cond) => { for (let k = 0; !cond(); k++) { if (k > 300) throw new Error('condição não veio'); await new Promise((r) => setTimeout(r, 10)); } }; // o Date está falso nos testes
const envioDe = (s, id) => ({ ...s.db.prepare('SELECT status, resultado FROM envios WHERE id = ?').get(id) });

test('R2/QA fila: o bloqueio já está gravado quando o envio é cancelado no meio do pedido de link; o cancelado continua cancelado e nada vira erro', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: T0 });
  const s = montar();
  s.lk.link = async () => { await s.scheduler.envios.cancelar(s.db.prepare('SELECT id FROM envios').get().id); throw pausado(); }; // antes do criar: ele acorda o tick
  const id = await criarManual(s, 7);
  await ate(() => s.lk.pedidos.length > 0 && s.scheduler.inativos.bloqueado(mlb(7)));
  await new Promise((r) => setTimeout(r, 60)); // o pedido ao Etiqueta, se vier, vem depois do finalizar
  assert.equal(envioDe(s, id).status, 'cancelado', 'o cancelamento não é desfeito');
  assert.equal(s.scheduler.inativos.bloqueado(mlb(7)), true, 'a Central recusou: o fato vale mesmo com o envio cancelado');
  assert.ok(s.et.pedidos.length <= 1);
  assert.deepEqual(s.saiu(), []);
  semErro(s.todosLogs()); semTextoCru(s.todosLogs());
});

test('R2/QA fila: o envio some do banco no meio do pedido de link: runEnvio não lança, o bloqueio fica e o Etiqueta é chamado no máximo uma vez', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: T0 });
  const s = montar();
  s.lk.link = async () => { s.db.prepare('DELETE FROM envio_resultados').run(); s.db.prepare('DELETE FROM envios').run(); throw pausado(); }; // o único envio do banco
  await criarManual(s, 7);
  await ate(() => s.lk.pedidos.length > 0 && s.scheduler.inativos.bloqueado(mlb(7)));
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(s.scheduler.inativos.bloqueado(mlb(7)), true);
  assert.ok(s.et.pedidos.length <= 1);
  assert.deepEqual(s.saiu(), []);
});

test('QA fila: a mesma recusa em dois envios seguidos (repetição): o bloqueio é renovado, o Etiqueta é pedido uma vez só e a linha "Saiu do catálogo" sai uma vez', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: T0 });
  const s = montar();
  s.lk.link = () => { throw pausado(); };
  const a = await criarManual(s, 7);
  await s.scheduler.envios.runEnvio(a);
  t.mock.timers.setTime(T0 + 3 * DIA);
  const b = await criarManual(s, 7);
  await s.scheduler.envios.runEnvio(b);
  assert.deepEqual(s.et.pedidos, [mlb(7)]);
  assert.equal(s.todosLogs().filter((l) => l.message === REMOVIDA(7)).length, 1);
  assert.equal(s.linha(7).ate, T0 + 3 * DIA + 7 * DIA, 'o bloqueio andou 7 dias a partir da 2ª recusa');
  assert.equal(s.linha(7).remocao, 'removido');
  for (const id of [a, b]) assert.equal(JSON.parse(envioDe(s, id).resultado).descartado, 'recusada_ml');
  semErro(s.todosLogs());
});

test('QA fila: endereço de anúncio com o código só no meio do caminho: bloqueia a chave mas não chama o Etiqueta (só o caminho de anúncio de verdade pede)', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: T0 });
  const s = montar();
  s.lk.link = () => { throw pausado(); };
  await criarManual(s, 7, { url: `https://produto.mercadolivre.com.br/algum-slug/MLB-${4000000007}-x` });
  await ate(() => s.lk.pedidos.length > 0 && s.scheduler.inativos.bloqueado(mlb(7)));
  await new Promise((r) => setTimeout(r, 60));
  assert.deepEqual(s.et.pedidos, [], 'o Etiqueta não foi chamado');
  assert.equal(s.todosLogs().filter((l) => l.message === FRASE).length, 1, 'mas a oferta foi descartada com a frase');
});

test('R2/S5: a limpeza dentro do bloqueado também roda quando o relógio volta mais de 1 h, nunca apaga bloqueio vivo nem o contador do teto, e banco fechado não lança', () => {
  const db = openDb(tmp());
  const rel = { t: T0 };
  const inativos = createAnunciosInativos({ db, agora: () => rel.t });
  const ins = (chave, visto, ateEm, remocao = null, removidoEm = null) => db.prepare('INSERT INTO anuncios_inativos (chave, origem, visto_em, ate, remocao, removido_em) VALUES (?, ?, ?, ?, ?, ?)')
    .run(chave, 'regra', visto, ateEm, remocao, removidoEm);
  assert.equal(inativos.bloqueado(mlb(1)), false); // 1ª chamada: limpa agora
  ins(mlb(2), T0 - 91 * DIA, T0 - 84 * DIA, 'removido', T0 - 91 * DIA);   // velha e fora do bloqueio: sai
  ins(mlb(3), T0 - 91 * DIA, T0 + DIA);                                    // velha mas ainda bloqueada: fica
  ins(mlb(4), T0 - 2 * HORA, T0 + 5 * DIA, 'removido', T0 - 2 * HORA);     // contador do teto: fica
  rel.t = T0 - 2 * HORA;                                                    // o relógio voltou 2 h
  inativos.bloqueado(mlb(1));
  const chaves = db.prepare('SELECT chave FROM anuncios_inativos ORDER BY chave').all().map((l) => l.chave);
  assert.deepEqual(chaves, [mlb(3), mlb(4)]);
  assert.equal(inativos.bloqueado(mlb(3)), true);
  db.close();
  assert.doesNotThrow(() => inativos.bloqueado(mlb(3)));
  assert.equal(inativos.bloqueado(mlb(3)), false, 'banco fechado: false, sem exceção');
});

test('R2/S4: título sem caracteres de controle nem de formatação (bidi, largura zero, BOM, separadores de linha); só formatação vira vazio e não apaga o título anterior', () => {
  const db = openDb(tmp());
  const inativos = createAnunciosInativos({ db, agora: () => T0 });
  const t = (chave) => db.prepare('SELECT titulo FROM anuncios_inativos WHERE chave = ?').get(chave).titulo;
  inativos.marcar({ chave: mlb(1), titulo: 'Pa\u202Enela\u200B Ele\uFEFFtrica\u2066 X\u2069\u200E\u200F', origem: 'regra' });
  assert.equal(t(mlb(1)), 'Panela Eletrica X');
  inativos.marcar({ chave: mlb(2), titulo: 'linha 1\nlinha 2\r\n\tlinha 3\u2028x\u2029y\u0000z\u009Fw', origem: 'regra' });
  assert.doesNotMatch(t(mlb(2)), /[\p{Cc}\p{Cf}\u2028\u2029]/u);
  assert.match(t(mlb(2)), /^linha 1 linha 2 linha 3 x y z w$/);
  inativos.marcar({ chave: mlb(1), titulo: '\u202E\u200B\uFEFF', origem: 'fila' });
  assert.equal(t(mlb(1)), 'Panela Eletrica X', 'título só de formatação não apaga o anterior');
  inativos.marcar({ chave: mlb(3), titulo: 'a'.repeat(500), origem: 'regra' });
  assert.ok(t(mlb(3)).length <= 200);
});

test('R2/S1: o resultado incerto conta no teto como removido, para o lote, vira aviso e a linha não é trocada por "ausente"', async () => {
  const db = openDb(tmp());
  const rel = { t: T0 };
  const resp = { r: { resultado: 'removido' }, pedidos: [] };
  const inativos = createAnunciosInativos({ db, agora: () => rel.t, catalogo: { async removerAnuncio(c) { resp.pedidos.push(c); return resp.r; } } });
  for (let i = 1; i <= 8; i++) inativos.marcar({ chave: mlb(i), titulo: `P${i}`, origem: 'regra' });
  assert.equal((await inativos.remover([mlb(1), mlb(2), mlb(3)])).removidas.length, 3);
  resp.r = { resultado: 'falha', causa: 'talvez_removido' };
  const r = await inativos.remover([mlb(4), mlb(5)]);
  assert.deepEqual(r.incerta, { chave: mlb(4), titulo: 'P4' });
  assert.equal(r.falha, null, 'não é falha');
  assert.deepEqual(resp.pedidos, [mlb(1), mlb(2), mlb(3), mlb(4)], 'parou na incerta');
  assert.equal(db.prepare('SELECT remocao FROM anuncios_inativos WHERE chave = ?').get(mlb(4)).remocao, 'incerto');
  assert.equal(db.prepare('SELECT remocao FROM anuncios_inativos WHERE chave = ?').get(mlb(5)).remocao, null);
  // 3 removidas + 1 incerta = 4 no teto: mais uma cabe (a 5ª), a 6ª vira teto
  resp.r = { resultado: 'removido' };
  const r2 = await inativos.remover([mlb(5), mlb(6)]);
  assert.equal(r2.removidas.length, 1);
  assert.equal(r2.teto, true);
  assert.equal(db.prepare('SELECT remocao FROM anuncios_inativos WHERE chave = ?').get(mlb(6)).remocao, 'teto');
  // a recusa nova da incerta, 25 h depois, com o Etiqueta dizendo "ausente": o registro continua dizendo que saiu
  rel.t += 25 * HORA;
  inativos.marcar({ chave: mlb(4), titulo: 'P4', origem: 'regra' });
  resp.r = { resultado: 'ausente' };
  await inativos.remover([mlb(4)]);
  assert.equal(db.prepare('SELECT remocao FROM anuncios_inativos WHERE chave = ?').get(mlb(4)).remocao, 'incerto');
});

test('R2/S1 (ponta a ponta): conexão recusada continua fora_do_ar (não é "incerto") e o Etiqueta lento mas dentro do prazo remove de verdade', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: T0 });
  // 1) porta fechada
  const morto = await etiquetaHttp(() => ({ status: 200, corpo: {} }));
  const enderecoMorto = morto.endereco;
  await morto.fechar();
  {
    const { s } = await montarComClienteReal(enderecoMorto, [oferta(1), oferta(2)]);
    s.lk.link = (p, i) => { if (i === 1) throw pausado(); return `https://meli.la/Ok${i}x`; };
    const id = regraCatalogo(s.db, { per: 1 });
    await s.scheduler.runRule(id);
    assert.equal(s.linha(1).remocao, 'falha');
    assert.ok(s.logs(id).some((l) => l.level === 'aviso' && l.message.includes('o Etiqueta não respondeu') && l.message.startsWith('Catálogo do Etiqueta: não consegui apagar')));
    assert.equal(s.logs(id).filter((l) => l.message.startsWith('Pode ter saído')).length, 0);
  }
  // 2) 1,2 s de demora: dentro dos 5 s, removido
  {
    const http = await import('node:http');
    const srv = http.createServer((req, res) => { setTimeout(() => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ versao: 1, resultado: 'removido' })); }, 1200); });
    await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
    t.after(() => { srv.closeAllConnections?.(); srv.close(); });
    const { s } = await montarComClienteReal(`http://127.0.0.1:${srv.address().port}`, [oferta(1), oferta(2)]);
    s.lk.link = (p, i) => { if (i === 1) throw pausado(); return `https://meli.la/Ok${i}x`; };
    const id = regraCatalogo(s.db, { per: 1 });
    await s.scheduler.runRule(id);
    assert.equal(s.linha(1).remocao, 'removido');
    assert.equal(s.logs(id).filter((l) => l.message === REMOVIDA(1)).length, 1);
  }
});
