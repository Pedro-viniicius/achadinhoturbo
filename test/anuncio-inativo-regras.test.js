// Produto pausado no Mercado Livre, etapa T4 (docs/produto/planos/produto-pausado-descarta.md; CA1–CA5, CA7, CA8): o
// agendador com a recusa definitiva da Central ("must be active"). A oferta é descartada e a vaga reposta (entrega 2), a
// chave fica 7 dias fora da escolha de TODAS as regras (catálogo e fontes antigas, inclusive a que viu a recusa) e,
// depois do laço de envio, o Etiqueta é chamado para apagá-la: teto de 5 por 24 h somando regra e fila, uma linha `info`
// por removida, `aviso` de falha (um por hora por regra) e do teto, nenhuma linha `erro`.
// Agendador real, WhatsApp simulado, dublê do serviço de links (sempre on-line), catálogo falso no formato do Etiqueta
// com `removerAnuncio` falso. Nenhum teste chama Mercado Livre, Etiqueta nem WhatsApp reais.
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
import { textoFalhaRemocao, TEXTO_TETO_REMOCOES } from '../src/envios.js';
import { TETO_REMOCOES_24H } from '../src/anuncios-inativos.js';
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
const tmp = () => { const p = fs.mkdtempSync(path.join(os.tmpdir(), 'inativo-regras-')); pastas.push(p); return p; };

const MIN = 60000;
const HORA = 60 * MIN;
const DIA = 24 * HORA;
const idDe = (url) => /MLB-?(\d+)/.exec(String(url))?.[1] ?? null;
const n = (id) => Number(id) - 4000000000; // MLB4000000003 → 3
const mlb = (i) => `MLB${4000000000 + i}`;
// títulos bem diferentes: a trava de produto parecido (src/parecido.js) não barra nenhum
const TITULOS = ['Panela Pressão Elétrica Mondial', 'Cadeira Gamer Reclinável Azul', 'Mochila Notebook Executiva Couro', 'Aspirador Robô Inteligente Wifi',
  'Smartwatch Esportivo Prova Água', 'Luminária Mesa Articulada Led', 'Toalha Banho Algodão Egípcio', 'Kit Ferramentas Maleta Completa',
  'Liquidificador Turbo Inox Preto'];
const titulo = (i) => TITULOS[i - 1];
/** Oferta do ML no formato do Etiqueta. */
const oferta = (i) => ({ id: i, loja: 'ml', titulo: titulo(i), preco: 100 + i, preco_antigo: 150 + i, desconto_pct: 30, categoria: 'Casa', item_id: mlb(i), link: 'https://meli.la/TerCeiro1' });
// as frases do CA2 e do CA8, literais (a T7 documenta estas linhas)
const FRASE = 'Descartada: o Mercado Livre recusou gerar o link (o anúncio está pausado ou inativo). Ela fica 7 dias fora da escolha de todas as regras.';
// a chave sem código MLB… não é bloqueada: a frase sai sem o prazo (achado R7)
const FRASE_SEM_PRAZO = 'Descartada: o Mercado Livre recusou gerar o link (o anúncio está pausado ou inativo).';
const REMOVIDA = (i) => `Saiu do catálogo do Etiqueta: ${mlb(i)} (o anúncio está pausado ou inativo no Mercado Livre).`;
const ANTES_1 = 'Antes da escolha, 1 oferta ficou de fora: 1 com o anúncio pausado no Mercado Livre.';

const pausado = () => new ErroLinkML('The article must be active, status: paused', { classe: 'recusa', causa: 'anuncio_inativo', detalhe: 'x' });

/** Dublê do serviço de links no modo da extensão, sempre on-line. `estado.link(p, i)` decide (lança = falha); `estado.pedidos`: os números pedidos. */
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

/**
 * Agendador com o catálogo falso (ofertas no formato do Etiqueta, com `removerAnuncio` falso). `et.resposta(chave)`
 * decide a remoção (padrão: removido); `et.pedidos`: [chave, quantas mensagens já tinham saído quando o pedido chegou].
 */
function montar({ ofertas = [], grupos = [['111@g.us', 'Achadinhos']], ml } = {}) {
  const dir = tmp(); const db = openDb(dir);
  const wa = createWhatsApp({ db, dir, dryRun: true }); wa.connect();
  const { links, estado: lk } = linksDuble();
  const amazon = createAmazon({ db, fetch: async () => { throw new Error('rede proibida (Amazon)'); }, esperar: async () => {}, lerConexao: () => ({ tag: 'achadinho-20' }) });
  const estado = { ofertas, utilizaveis: [] };
  const et = { pedidos: [], resposta: () => ({ resultado: 'removido' }) };
  const fonte = {
    async candidatos(cfg, ctx) {
      const lista = estado.ofertas.map(paraCandidato).filter((c) => c && !ctx.tratada(c, cfg.ordem));
      estado.utilizaveis.push(Object.fromEntries(lista.map((c) => [n(c.key.slice(3)), ctx.utilizavel?.(c)])));
      return lista;
    },
    avancar() {},
    async removerAnuncio(chave) { et.pedidos.push([chave, wa.simulated.length]); return et.resposta(chave); },
  };
  const catalogoItens = createCatalogoItens({ db, wa, links, amazon });
  const scheduler = createScheduler({ db, wa, links, ml, fast: true, amazon, catalogo: fonte, catalogoItens });
  for (const [jid, nome] of grupos) db.prepare('INSERT INTO groups (jid, name, size, updated_at) VALUES (?,?,?,?)').run(jid, nome, 10, Date.now());
  db.prepare('INSERT INTO tags (name, created_at) VALUES (?,?)').run('etiquetaA', Date.now());
  const logs = (id) => db.prepare('SELECT level, offer_title, message FROM log WHERE rule_id IS ? ORDER BY id').all(id).map((l) => ({ ...l }));
  const saiu = () => wa.simulated.map((m) => m.text.split('\n')[0].replace(/^\*|\*$/g, ''));
  const linha = (i) => { const l = db.prepare('SELECT * FROM anuncios_inativos WHERE chave = ?').get(mlb(i)); return l ? { ...l } : null; };
  return { db, dir, wa, links, lk, scheduler, estado, et, catalogoItens, logs, saiu, linha };
}

const regraCatalogo = (db, { per = 1, dedupe = 7, ordem = 'relevancia' } = {}) => Number(db.prepare(`INSERT INTO rules (name, enabled, tag_id, template_id,
  group_jids, source_type, source_config, sources, per_run, interval_min, window_start, window_end, dedupe_days, send_image, created_at)
  VALUES ('Catálogo', 1, 1, 1, '["111@g.us"]', 'list', '{}', ?, ?, 60, '00:00', '23:59', ?, 0, ?)`)
  .run(JSON.stringify([{ type: 'catalogo', tag_id: null, config: { ordem, lojas: ['ml'] } }]), per, dedupe, Date.now()).lastInsertRowid);
/** Regra da "Lista de links" (fonte antiga): linhas com preço digitado, MLB-400000000i. */
const regraLista = (db, ids, { per = 1 } = {}) => Number(db.prepare(`INSERT INTO rules (name, enabled, tag_id, template_id, group_jids, source_type,
  source_config, per_run, interval_min, window_start, window_end, dedupe_days, send_image, created_at)
  VALUES ('Lista', 1, 1, 1, '["111@g.us"]', 'list', ?, ?, 60, '00:00', '23:59', 7, 0, ?)`)
  .run(JSON.stringify({ items: ids.map((i) => `https://produto.mercadolivre.com.br/MLB-${4000000000 + i}-x | ${titulo(i)} | 50`).join('\n') }), per, Date.now()).lastInsertRowid);
const linhasDe = (s, id, i) => s.logs(id).filter((l) => l.offer_title === titulo(i)).map((l) => [l.level, l.message]);
const semErro = (s, id) => assert.ok(s.logs(id).every((l) => l.level !== 'erro'), JSON.stringify(s.logs(id)));

// ======================================================================================================== catálogo

test('CA2/CA3/CA4/CA8: catálogo — a recusada é descartada, a vaga vai à seguinte e o Etiqueta é chamado DEPOIS do envio', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 10, 11, 14, 0).getTime() });
  const s = montar({ ofertas: [oferta(1), oferta(2)] });
  s.lk.link = (p, i) => { if (i === 1) throw pausado(); return `https://meli.la/Ok${i}x`; };
  const id = regraCatalogo(s.db, { per: 1 });
  const r = await s.scheduler.runRule(id);
  assert.deepEqual([r.offers, r.descartadas, r.puladas, r.revisao, r.errors], [1, 1, 0, 0, 0]);
  assert.deepEqual(s.saiu(), [titulo(2)], 'a vaga foi para a 2ª (CA3)');
  assert.deepEqual(s.et.pedidos, [[mlb(1), 1]], 'um pedido, depois de a 2ª sair (depois do laço)');
  assert.deepEqual(linhasDe(s, id, 1), [['aviso', FRASE], ['info', REMOVIDA(1)]], 'o descarte e a removida, com o título; nada como erro');
  semErro(s, id);
  const l = s.linha(1);
  assert.deepEqual([l.origem, l.titulo, l.remocao, l.removido_em, l.ate - l.visto_em], ['regra', titulo(1), 'removido', Date.now(), 7 * DIA]);
  assert.equal(s.scheduler.inativos.bloqueado(mlb(1)), true);
  assert.equal(s.db.prepare('SELECT status FROM catalogo_itens WHERE chave = ?').get(mlb(1)).status, 'descartado');
  for (const m of s.logs(id)) assert.doesNotMatch(m.message, /must be active|status: paused/i, 'o texto cru não aparece');
});

test('CA4: a chave fica 7 dias fora em OUTRA regra e na própria (tratada não barra mais); depois volta, e a nova recusa pede de novo', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 10, 11, 14, 0).getTime() });
  const s = montar({ ofertas: [oferta(1), oferta(2), oferta(3)] });
  s.lk.link = (p, i) => { if (i === 1) throw pausado(); return `https://meli.la/Ok${i}x`; };
  const a = regraCatalogo(s.db, { per: 2 });
  await s.scheduler.runRule(a);
  assert.deepEqual(s.et.pedidos.map((p) => p[0]), [mlb(1)]);
  assert.deepEqual(s.saiu(), [titulo(2), titulo(3)]);

  // outra regra (catálogo, Novidades) e a fonte antiga com o mesmo anúncio: fora da escolha, sem pedido de link
  s.lk.pedidos.length = 0;
  const b = regraCatalogo(s.db, { per: 1, ordem: 'atualizacao' });
  await s.scheduler.runRule(b);
  const lista = regraLista(s.db, [1, 3], { per: 2 });
  await s.scheduler.runRule(lista);
  assert.ok(!s.lk.pedidos.includes(1), `a bloqueada não pede link: ${s.lk.pedidos}`);
  assert.ok(s.logs(lista).some((l) => l.message === ANTES_1), JSON.stringify(s.logs(lista)));
  assert.equal(s.estado.utilizaveis.at(-1)[1], false, 'a bloqueada não conta para o alvo da leitura do catálogo');

  // a própria regra, na execução seguinte: o item 'descartado' (recusada_ml) não barra, o bloqueio barra
  s.lk.pedidos.length = 0;
  await s.scheduler.runRule(a);
  assert.ok(!s.lk.pedidos.includes(1));
  assert.equal(s.logs(a).at(-1).message, `${ANTES_1} Nenhuma sobrou.`, 'a 2 e a 3 já saíram; a 1 está bloqueada');

  // 7 dias depois o bloqueio vence: a oferta volta à escolha e, recusada de novo, o pedido se repete
  t.mock.timers.setTime(Date.now() + 7 * DIA + MIN);
  s.estado.ofertas = [oferta(1), oferta(4)];
  s.lk.pedidos.length = 0;
  await s.scheduler.runRule(a);
  assert.equal(s.lk.pedidos[0], 1, 'voltou à escolha da regra que a viu recusada');
  assert.deepEqual(s.et.pedidos.map((p) => p[0]), [mlb(1), mlb(1)]);
  assert.equal(s.linha(1).remocao, 'removido');
  semErro(s, a);
});

// ======================================================================================================== fonte antiga

test('CA5: fonte antiga — a recusa bloqueia a chave em todas as regras e pede a remoção (ausente: sem linha)', async () => {
  const s = montar({ ofertas: [oferta(1), oferta(2)] });
  s.lk.link = (p, i) => { if (i === 1) throw pausado(); return `https://meli.la/Ok${i}x`; };
  s.et.resposta = () => ({ resultado: 'ausente' });
  const lista = regraLista(s.db, [1, 2], { per: 1 });
  const r = await s.scheduler.runRule(lista);
  assert.deepEqual([r.offers, r.descartadas, r.errors], [1, 1, 0]);
  assert.deepEqual(linhasDe(s, lista, 1), [['aviso', FRASE]], 'ausente não gera linha');
  assert.deepEqual(s.et.pedidos, [[mlb(1), 1]]);
  assert.deepEqual([s.linha(1).origem, s.linha(1).remocao], ['regra', 'ausente']);
  // o catálogo de outra regra também deixa a chave de fora
  s.lk.pedidos.length = 0;
  const cat = regraCatalogo(s.db, { per: 2 });
  await s.scheduler.runRule(cat);
  assert.deepEqual(s.lk.pedidos, [2]);
  assert.ok(s.logs(cat).some((l) => l.message.startsWith('Antes da escolha') && l.message.includes('1 com o anúncio pausado no Mercado Livre')), JSON.stringify(s.logs(cat)));
  semErro(s, lista);
});

test('fonte antiga com página de catálogo do ML (/p/MLB…): a chave fica bloqueada, mas o Etiqueta não é chamado (não é um anúncio)', async () => {
  const s = montar();
  s.lk.link = (p, i) => { if (i === 1) throw pausado(); return `https://meli.la/Ok${i}x`; };
  const id = Number(s.db.prepare(`INSERT INTO rules (name, enabled, tag_id, template_id, group_jids, source_type, source_config, per_run, interval_min,
    window_start, window_end, dedupe_days, send_image, created_at) VALUES ('Lista', 1, 1, 1, '["111@g.us"]', 'list', ?, 1, 60, '00:00', '23:59', 7, 0, ?)`)
    .run(JSON.stringify({ items: `https://www.mercadolivre.com.br/panela/p/${mlb(1)} | ${titulo(1)} | 50\nhttps://produto.mercadolivre.com.br/MLB-${4000000000 + 2}-x | ${titulo(2)} | 50` }), Date.now()).lastInsertRowid);
  const r = await s.scheduler.runRule(id);
  assert.deepEqual([r.offers, r.descartadas], [1, 1]);
  assert.deepEqual(s.et.pedidos, [], 'o código da página de catálogo não vai ao Etiqueta');
  assert.deepEqual([s.scheduler.inativos.bloqueado(mlb(1)), s.linha(1).remocao], [true, null]);
});

test('R7: fonte antiga com link sem código MLB…: a chave não é bloqueada e a frase do descarte sai sem o prazo de 7 dias', async () => {
  const s = montar();
  s.lk.link = (p, i) => { if (p.url.includes('sem-codigo')) throw pausado(); return `https://meli.la/Ok${i}x`; };
  const id = Number(s.db.prepare(`INSERT INTO rules (name, enabled, tag_id, template_id, group_jids, source_type, source_config, per_run, interval_min,
    window_start, window_end, dedupe_days, send_image, created_at) VALUES ('Lista', 1, 1, 1, '["111@g.us"]', 'list', ?, 1, 60, '00:00', '23:59', 7, 0, ?)`)
    .run(JSON.stringify({ items: `https://produto.mercadolivre.com.br/panela-sem-codigo | ${titulo(1)} | 50\nhttps://produto.mercadolivre.com.br/MLB-${4000000000 + 2}-x | ${titulo(2)} | 50` }), Date.now()).lastInsertRowid);
  const r = await s.scheduler.runRule(id);
  assert.deepEqual([r.offers, r.descartadas, r.errors], [1, 1, 0]);
  assert.deepEqual(linhasDe(s, id, 1), [['aviso', FRASE_SEM_PRAZO]]);
  assert.equal(s.db.prepare('SELECT COUNT(*) AS n FROM anuncios_inativos').get().n, 0);
  assert.deepEqual(s.et.pedidos, []);
  semErro(s, id);
});

test('CA1: recusa fora da lista (classe passageira) segue como falha da oferta, sem bloqueio nem pedido', async () => {
  const s = montar({ ofertas: [oferta(1), oferta(2)] });
  s.lk.link = (p, i) => {
    if (i === 1) throw new ErroLinkML('Error: etiqueta inválida (etiqueta "etiquetaA")', { classe: 'passageira', causa: 'recusa_ml', detalhe: 'x' });
    return `https://meli.la/Ok${i}x`;
  };
  const id = regraCatalogo(s.db, { per: 1 });
  await s.scheduler.runRule(id);
  assert.deepEqual(linhasDe(s, id, 1), [['aviso', 'Pulada: não deu para gerar o link de afiliado (o Mercado Livre recusou gerar o link). Tenta de novo no próximo envio.']]);
  assert.deepEqual(s.et.pedidos, []);
  assert.equal(s.linha(1), null);
});

// ======================================================================================================== Etiqueta com falha

test('CA4/CA8: Etiqueta fora do ar não segura o envio; para na 1ª falha; o aviso da falha sai uma vez por hora por regra; 405 = etiqueta_antigo', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 10, 11, 14, 0).getTime() });
  const s = montar({ ofertas: [oferta(1), oferta(2), oferta(3), oferta(4)] });
  s.lk.link = (p, i) => { if (i <= 2) throw pausado(); return `https://meli.la/Ok${i}x`; };
  s.et.resposta = () => ({ resultado: 'falha', causa: 'fora_do_ar' });
  const id = regraCatalogo(s.db, { per: 1 });
  const r = await s.scheduler.runRule(id);
  assert.deepEqual([r.offers, r.descartadas, r.errors], [1, 2, 0], 'o envio sai igual');
  assert.deepEqual(s.saiu(), [titulo(3)]);
  assert.deepEqual(s.et.pedidos.map((p) => p[0]), [mlb(1)], 'para na primeira falha da execução');
  assert.deepEqual([s.linha(1).remocao, s.linha(2).remocao], ['falha', null]);
  assert.ok(s.scheduler.inativos.bloqueado(mlb(1)) && s.scheduler.inativos.bloqueado(mlb(2)), 'o bloqueio vale do mesmo jeito');
  const falhas = () => s.logs(id).filter((l) => l.message.startsWith('Catálogo do Etiqueta: não consegui'));
  assert.deepEqual(falhas(), [{ level: 'aviso', offer_title: null, message: textoFalhaRemocao('fora_do_ar') }]);

  // meia hora depois, outra recusa e o Etiqueta antigo: o pedido sai, o aviso não se repete
  s.et.resposta = () => ({ resultado: 'falha', causa: 'etiqueta_antigo' });
  t.mock.timers.setTime(Date.now() + 30 * MIN);
  s.estado.ofertas = [oferta(5), oferta(6)];
  s.lk.link = (p, i) => { if (i === 5) throw pausado(); return `https://meli.la/Ok${i}x`; };
  await s.scheduler.runRule(id);
  assert.deepEqual(s.et.pedidos.map((p) => p[0]), [mlb(1), mlb(5)], 'sem nova tentativa da chave que falhou');
  assert.equal(falhas().length, 1);

  // passada a hora: o aviso volta, com a causa do 405
  t.mock.timers.setTime(Date.now() + HORA);
  s.estado.ofertas = [oferta(7), oferta(8)];
  s.lk.link = (p, i) => { if (i === 7) throw pausado(); return `https://meli.la/Ok${i}x`; };
  await s.scheduler.runRule(id);
  assert.deepEqual(falhas().map((l) => l.message), [textoFalhaRemocao('fora_do_ar'), textoFalhaRemocao('etiqueta_antigo')]);
  assert.match(textoFalhaRemocao('etiqueta_antigo'), /o Etiqueta precisa ser atualizado para apagar ofertas/);
  semErro(s, id);
});

// ======================================================================================================== saídas antecipadas (R3)

test('R3: a busca de ofertas falha no meio da execução (erro ou Mercado Livre em espera): a recusada antes da falha é pedida ao Etiqueta igual', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 10, 11, 14, 0).getTime() });
  for (const [nome, falha, erros] of [
    ['erro na busca', () => new Error('lista quebrada'), 1],
    ['Mercado Livre em espera', () => Object.assign(new Error('em espera'), { espera: true }), 0],
  ]) {
    // a 2ª chamada da escolha lança (depois de a 1ª oferta ser recusada pela Central)
    const estado = { lancar: false };
    const ml = { ...mlReal, rejectReason(c, rule) { if (estado.lancar) throw falha(); return mlReal.rejectReason(c, rule); } };
    const s = montar({ ofertas: [oferta(1), oferta(2)], ml });
    s.lk.link = (p, i) => { if (i === 1) { estado.lancar = true; throw pausado(); } return `https://meli.la/Ok${i}x`; };
    const id = regraCatalogo(s.db, { per: 1 });
    const r = await s.scheduler.runRule(id);
    assert.equal(r.errors, erros, nome);
    assert.deepEqual(s.saiu(), [], nome);
    assert.deepEqual(s.et.pedidos.map((p) => p[0]), [mlb(1)], `${nome}: o pedido sai também nesta saída`);
    assert.deepEqual(linhasDe(s, id, 1), [['aviso', FRASE], ['info', REMOVIDA(1)]], nome);
    assert.equal(s.linha(1).remocao, 'removido', nome);
    assert.equal(s.logs(id).filter((l) => l.level === 'erro').length, erros, nome);
  }
});

// ======================================================================================================== teto (CA7)

test('CA7: 6 recusas em 24 h → 5 pedidos e 1 aviso do teto; a fila, depois, também não pede (uma instância só)', async () => {
  const ofertas = Array.from({ length: 8 }, (_, k) => oferta(k + 1));
  const s = montar({ ofertas });
  s.lk.link = (p, i) => { if (i <= 6) throw pausado(); return `https://meli.la/Ok${i}x`; };
  const id = regraCatalogo(s.db, { per: 2 });
  const r = await s.scheduler.runRule(id);
  assert.deepEqual([r.offers, r.descartadas], [2, 6], 'as 6 recusadas e 2 que saíram: want × (1 + TETO_REPOSICAO) = 8 escolhidas');
  assert.equal(s.et.pedidos.length, TETO_REMOCOES_24H);
  assert.deepEqual(s.et.pedidos.map((p) => p[0]), [1, 2, 3, 4, 5].map(mlb));
  assert.deepEqual([s.linha(6).remocao, s.scheduler.inativos.bloqueado(mlb(6))], ['teto', true]);
  const daRegra = s.logs(id);
  assert.equal(daRegra.filter((l) => l.level === 'info' && l.message.startsWith('Saiu do catálogo do Etiqueta')).length, 5);
  assert.deepEqual(daRegra.filter((l) => l.message === TEXTO_TETO_REMOCOES).map((l) => l.level), ['aviso']);
  semErro(s, id);

  // envio da fila do mesmo agendador (gravado direto, como o catálogo e o remetente gravam): o teto vale (soma os
  // caminhos) e o aviso não se repete em 24 h
  s.lk.link = () => { throw pausado(); };
  const payload = { loja: 'mercadolivre', url: 'https://produto.mercadolivre.com.br/MLB-4000000009', etiqueta: 'etiquetaA', template_id: 1,
    offer: { key: mlb(9), title: titulo(9), price: 50, oldPrice: 80, discountPct: 37 }, origem: { tipo: 'manual' } };
  const agora = Date.now();
  s.db.prepare(`INSERT INTO envios (tipo, payload, group_jids, quando, status, next_run_at, created_at) VALUES ('oferta', ?, '["111@g.us"]', 'agora', 'pendente', ?, ?)`)
    .run(JSON.stringify(payload), agora, agora);
  await s.scheduler.envios.processarPendentes();
  assert.equal(s.et.pedidos.length, TETO_REMOCOES_24H, 'nada pedido pela fila');
  assert.deepEqual([s.linha(9).origem, s.linha(9).remocao], ['fila', 'teto']);
  assert.equal(s.db.prepare('SELECT COUNT(*) AS n FROM log WHERE message = ?').get(TEXTO_TETO_REMOCOES).n, 1);
  assert.equal(s.db.prepare("SELECT COUNT(*) AS n FROM log WHERE level = 'erro'").get().n, 0);
});
