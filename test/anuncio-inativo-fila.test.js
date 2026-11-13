// Produto pausado no Mercado Livre, etapa T5 (docs/produto/planos/produto-pausado-descarta.md; CA1, CA2, CA5, CA7,
// CA8): a fila de envios (src/envios.js) com a recusa definitiva da Central ao gerar o link. Disparo manual (agora e
// agendado), "Enviar" do Catálogo e remetente: a oferta é descartada (`aviso`, `resultado.descartado`, nada como `erro`),
// a chave fica 7 dias bloqueada (src/anuncios-inativos.js, origem 'fila') e o Etiqueta é chamado para apagá-la, com o
// teto de 5 por 24 h e as linhas do Histórico. Fila real, WhatsApp simulado, links falsos com o requestLink trocado,
// cliente do Etiqueta falso (só removerAnuncio). O fetch global fica bloqueado e o último teste prova que ninguém o chamou.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb } from '../src/db.js';
import { createWhatsApp } from '../src/whatsapp.js';
import { createLinkService, ErroLinkML } from '../src/links.js';
import {
  createEnvios, textoRecusadaMl, textoRemovida, textoIncerta, textoFalhaRemocao, TEXTO_TETO_REMOCOES, CAUSAS_REMOCAO, linhasDaRemocao,
} from '../src/envios.js';
import { createAnunciosInativos, TETO_REMOCOES_24H, BLOQUEIO_INATIVO_DIAS } from '../src/anuncios-inativos.js';
import { createCatalogoItens } from '../src/catalogo-itens.js';
import { createRemetentes, RESPOSTAS } from '../src/remetentes.js';
import { extractItemId } from '../src/ml.js';

let acessosRede = 0;
globalThis.fetch = async () => { acessosRede++; throw new Error('rede proibida no teste'); };

const pastas = [];
after(() => { for (const p of pastas) fs.rmSync(p, { recursive: true, force: true }); });
const tmp = () => { const p = fs.mkdtempSync(path.join(os.tmpdir(), 'inativo-fila-')); pastas.push(p); return p; };

const HORA = 3600000;
const DIA = 24 * HORA;
const URL_ML = 'https://produto.mercadolivre.com.br/MLB-1234567890-fone-bom-_JM';
const CHAVE = 'MLB1234567890';
const urlN = (n) => `https://produto.mercadolivre.com.br/MLB-${3000000000 + n}-produto-${n}-_JM`;
const chaveN = (n) => `MLB${3000000000 + n}`;
const IMG = 'https://http2.mlstatic.com/D_NQ_NP_123-O.jpg';
const G1 = '111@g.us';
const G2 = '222@g.us';
// a frase do CA2, literal (a T7 documenta esta linha)
const FRASE = 'Descartada: o Mercado Livre recusou gerar o link (o anúncio está pausado ou inativo). Ela fica 7 dias fora da escolha de todas as regras.';
// sem bloqueio gravado (chave que não é MLB…, fila sem o agendador): a frase sem o prazo (achado R7)
const FRASE_SEM_PRAZO = 'Descartada: o Mercado Livre recusou gerar o link (o anúncio está pausado ou inativo).';
const INCERTA = (chave) => `Pode ter saído do catálogo do Etiqueta: ${chave} (o Etiqueta demorou a responder; o anúncio está pausado ou inativo no Mercado Livre).`;
const REMOVIDA = (chave) => `Saiu do catálogo do Etiqueta: ${chave} (o anúncio está pausado ou inativo no Mercado Livre).`;
const TEXTO_CRU = /must be active|status: paused/i;

const pausado = () => new ErroLinkML('The article must be active, status: paused', { classe: 'recusa', causa: 'anuncio_inativo', detalhe: 'The article must be active, status: paused' });
const passageira = () => new ErroLinkML('a extensão não respondeu a tempo', { classe: 'passageira', causa: 'central_sem_resposta', detalhe: 'x' });

/** ml falso: a leitura do Disparo manual, sem rede. */
const mlFalso = () => ({
  async resolveOffer(c) {
    return { key: extractItemId(c.url) ?? c.key, url: c.url, title: 'Fone Bom', price: 89.9, oldPrice: 149.9, discountPct: 40, sold: 1200, freeShipping: true, image: IMG };
  },
});

/** Cliente do Etiqueta falso: `resposta(chave)` decide (padrão: removido); `pedidos` guarda as chaves pedidas. */
function etiquetaFalso() {
  const e = { pedidos: [], resposta: () => ({ resultado: 'removido' }) };
  e.removerAnuncio = async (chave) => { e.pedidos.push(chave); return e.resposta(chave); };
  return e;
}

/**
 * Banco, dois grupos, duas etiquetas, WhatsApp simulado, links falsos (`s.link(o)` decide cada pedido: padrão é o link
 * falso de sempre), o Etiqueta falso e a fila com `inativos` (relógio `s.relogio.t`). `comInativos: false` = sem.
 */
function montar({ comInativos = true } = {}) {
  const dir = tmp();
  const db = openDb(dir);
  const wa = createWhatsApp({ db, dir, dryRun: true }); wa.connect();
  const links = createLinkService({ getMode: () => 'fake' });
  const requestLink = links.requestLink;
  const s = { dir, db, wa, links, relogio: { t: Date.now() }, pedidosDeLink: [] };
  s.link = (o) => requestLink(o);
  links.requestLink = async (o) => { s.pedidosDeLink.push(o.url); return s.link(o); };
  s.etiqueta = etiquetaFalso();
  s.inativos = comInativos ? createAnunciosInativos({ db, catalogo: s.etiqueta, agora: () => s.relogio.t }) : null;
  s.envios = createEnvios({ db, wa, links, ml: mlFalso(), fast: true, dir, acordar: () => {}, inativos: s.inativos });
  for (const [jid, nome] of [[G1, 'Achadinhos'], [G2, 'Tech']]) db.prepare('INSERT INTO groups (jid, name, size, updated_at) VALUES (?,?,?,?)').run(jid, nome, 10, Date.now());
  for (const nome of ['etiquetaA', 'etiquetaB']) db.prepare('INSERT INTO tags (name, created_at) VALUES (?, 1)').run(nome);
  return s;
}

/** Disparo manual pelo criar. → id */
async function criar(s, extra = {}) {
  return (await s.envios.criar({ tipo: 'oferta', url: URL_ML, tag_id: 2, template_id: 1, group_jids: [G1, G2], quando: 'agora', ...extra })).id;
}
const envio = (s, id) => ({ ...s.db.prepare('SELECT * FROM envios WHERE id = ?').get(id) });
const resultadoDe = (s, id) => JSON.parse(envio(s, id).resultado);
const resultadosDe = (s, id) => s.db.prepare('SELECT jid, ok, erro FROM envio_resultados WHERE envio_id = ? ORDER BY id').all(id).map((r) => ({ ...r }));
const logs = (s) => s.db.prepare('SELECT rule_name, level, group_name, offer_title, message FROM log ORDER BY id').all().map((r) => ({ ...r }));
const linha = (s, chave) => { const l = s.db.prepare('SELECT * FROM anuncios_inativos WHERE chave = ?').get(chave); return l ? { ...l } : null; };
const semTextoCru = (s) => {
  for (const l of logs(s)) assert.doesNotMatch(String(l.message), TEXTO_CRU, `texto cru no Histórico: ${l.message}`);
  for (const r of s.db.prepare('SELECT erro, resultado FROM envio_resultados, envios').all()) {
    assert.doesNotMatch(`${r.erro} ${r.resultado}`, TEXTO_CRU);
  }
};

// ------------------------------------------------------------------------------------------- textos

test('textos: a frase do CA2, a linha da removida, a do teto e a da falha (uma por causa, sem código cru)', () => {
  assert.equal(textoRecusadaMl('anuncio_inativo'), FRASE);
  assert.equal(textoRecusadaMl('outra'), FRASE, 'causa fora da lista: a frase da única recusa definitiva');
  assert.equal(textoRecusadaMl('anuncio_inativo', true), FRASE);
  for (const sem of [false, null, 0, 'sim']) {
    assert.equal(textoRecusadaMl('anuncio_inativo', sem), FRASE_SEM_PRAZO, `bloqueio não gravado (${JSON.stringify(sem)}): sem o prazo`);
  }
  assert.equal(textoRemovida(CHAVE), REMOVIDA(CHAVE));
  assert.equal(textoIncerta(CHAVE), INCERTA(CHAVE));
  assert.equal(TEXTO_TETO_REMOCOES, 'Catálogo do Etiqueta: já tirei 5 ofertas do catálogo nas últimas 24 h, o limite. As próximas recusadas ficam só fora da escolha por 7 dias e continuam no Etiqueta. Se forem muitas seguidas, a resposta do Mercado Livre pode ter mudado: confira o Histórico.');
  assert.equal(TETO_REMOCOES_24H, 5);
  assert.equal(BLOQUEIO_INATIVO_DIAS, 7);
  assert.equal(textoFalhaRemocao('etiqueta_antigo'),
    'Catálogo do Etiqueta: não consegui apagar a oferta recusada pelo Mercado Livre (o Etiqueta precisa ser atualizado para apagar ofertas). Ela continua 7 dias fora da escolha de todas as regras.');
  // sem o Etiqueta configurado não há linha (achado R5): a causa nem existe na lista
  assert.equal(Object.hasOwn(CAUSAS_REMOCAO, 'nao_configurada'), false);
  for (const causa of ['token_recusado', 'desligada', 'etiqueta_antigo', 'fora_do_ar', 'resposta_inesperada', 'erro_interno']) {
    const t = textoFalhaRemocao(causa);
    assert.ok(t.includes(`(${CAUSAS_REMOCAO[causa]})`), t);
    assert.doesNotMatch(t, /_/, `sem código cru: ${t}`);
  }
  assert.equal(textoFalhaRemocao('xyz'), textoFalhaRemocao('resposta_inesperada'), 'causa desconhecida não vai crua');
  // ausente não gera linha; nada é `erro`
  const r = linhasDaRemocao({ removidas: [{ chave: CHAVE, titulo: 'Fone Bom' }], ausentes: [chaveN(1)], falha: 'fora_do_ar', teto: true, avisarTeto: true });
  assert.deepEqual(r, {
    linhas: [{ level: 'info', offer_title: 'Fone Bom', message: REMOVIDA(CHAVE) }, { level: 'aviso', message: TEXTO_TETO_REMOCOES }],
    falha: textoFalhaRemocao('fora_do_ar'),
  });
  assert.deepEqual(linhasDaRemocao({ removidas: [], ausentes: [CHAVE], falha: null, teto: true, avisarTeto: false }), { linhas: [], falha: null });
  assert.deepEqual(linhasDaRemocao(null), { linhas: [], falha: null });
  // a que pode ter saído (o Etiqueta demorou a responder): um aviso com o título e o código, nunca erro (achado S1)
  assert.deepEqual(linhasDaRemocao({ removidas: [{ chave: chaveN(1), titulo: 'Um' }], ausentes: [], incerta: { chave: CHAVE, titulo: 'Fone Bom' }, falha: null, teto: false, avisarTeto: false }), {
    linhas: [{ level: 'info', offer_title: 'Um', message: REMOVIDA(chaveN(1)) }, { level: 'aviso', offer_title: 'Fone Bom', message: INCERTA(CHAVE) }],
    falha: null,
  });
  assert.deepEqual(linhasDaRemocao({ removidas: [], ausentes: [], incerta: { chave: CHAVE, titulo: '' }, falha: null }).linhas,
    [{ level: 'aviso', offer_title: null, message: INCERTA(CHAVE) }]);
});

// ------------------------------------------------------------------------------------------- Disparo manual

test('CA2/CA5: Disparo manual "agora" recusado pelo ML: um aviso com a frase, sem erro, resultado.descartado, bloqueio e remoção pedida', async () => {
  const s = montar();
  s.link = () => { throw pausado(); };
  const id = await criar(s);
  await s.envios.processarPendentes();

  assert.equal(envio(s, id).status, 'erro', 'sem status novo: o descartado termina em erro');
  assert.deepEqual(resultadoDe(s, id), { ok: 0, erro: 2, motivo: FRASE, descartado: 'recusada_ml' });
  assert.deepEqual(resultadosDe(s, id), [{ jid: G1, ok: 0, erro: FRASE }, { jid: G2, ok: 0, erro: FRASE }]);
  assert.deepEqual(logs(s), [
    { rule_name: 'Disparo manual', level: 'aviso', group_name: null, offer_title: 'Fone Bom', message: FRASE },
    { rule_name: 'Disparo manual', level: 'info', group_name: null, offer_title: 'Fone Bom', message: REMOVIDA(CHAVE) },
  ], 'nenhuma linha erro (que alertaria por WhatsApp); a removida em info, com o título e o código');
  assert.equal(s.wa.simulated.length, 0);
  semTextoCru(s);

  assert.deepEqual(s.etiqueta.pedidos, [CHAVE], 'a remoção é pedida uma vez, com a chave do link');
  const l = linha(s, CHAVE);
  assert.deepEqual([l.origem, l.titulo, l.remocao, l.removido_em, l.ate - l.visto_em], ['fila', 'Fone Bom', 'removido', s.relogio.t, 7 * DIA]);
  assert.equal(s.inativos.bloqueado(CHAVE), true);

  const painel = await s.envios.painel('oferta');
  assert.deepEqual(painel.linhas.map((x) => [x.status, x.erro, x.descartado]), [['erro', FRASE, 'recusada_ml'], ['erro', FRASE, 'recusada_ml']]);
});

test('CA5: Disparo manual agendado recusado: o mesmo descarte; o Etiqueta sem a oferta (404) não gera linha', async (t) => {
  // o agendado do Disparo manual é só para hoje: relógio fixo às 14h (hora local), agendado para as 16h
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 10, 11, 14, 0).getTime() });
  const s = montar();
  s.link = () => { throw pausado(); };
  s.etiqueta.resposta = () => ({ resultado: 'ausente' });
  const alvo = new Date(2026, 10, 11, 16, 0);
  const id = await criar(s, { quando: 'agendado', group_jids: [G1], agendar_data: '2026-11-11', agendar_hhmm: '16:00' });
  assert.equal(envio(s, id).next_run_at, alvo.getTime());
  await s.envios.processarPendentes(alvo.getTime() + 1000);

  assert.deepEqual(resultadoDe(s, id), { ok: 0, erro: 1, motivo: FRASE, descartado: 'recusada_ml' });
  assert.deepEqual(logs(s).map((x) => [x.level, x.message]), [['aviso', FRASE]], 'ausente: só a linha do descarte');
  assert.deepEqual(s.etiqueta.pedidos, [CHAVE]);
  assert.equal(linha(s, CHAVE).remocao, 'ausente');
  assert.equal(s.inativos.bloqueado(CHAVE), true);
});

// ------------------------------------------------------------------------------------------- Etiqueta com falha

test('CA4/CA8: Etiqueta fora do ar não muda o envio; o aviso da falha sai no máximo uma vez por hora; 405 diz que o Etiqueta precisa ser atualizado', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 10, 11, 14, 0).getTime() });
  const s = montar();
  s.relogio.t = Date.now();
  s.link = () => { throw pausado(); };
  s.etiqueta.resposta = () => ({ resultado: 'falha', causa: 'fora_do_ar' });
  const id1 = await criar(s, { url: urlN(1), group_jids: [G1] });
  await s.envios.processarPendentes();
  assert.deepEqual(resultadoDe(s, id1), { ok: 0, erro: 1, motivo: FRASE, descartado: 'recusada_ml' }, 'o envio fecha igual');
  assert.deepEqual(logs(s).map((x) => [x.level, x.message]), [['aviso', FRASE], ['aviso', textoFalhaRemocao('fora_do_ar')]]);
  assert.match(textoFalhaRemocao('fora_do_ar'), /\(o Etiqueta não respondeu\)/);
  assert.deepEqual([linha(s, chaveN(1)).remocao, s.inativos.bloqueado(chaveN(1))], ['falha', true], 'o bloqueio vale na falha');

  // dentro da hora: outro envio recusado, o Etiqueta antigo (405): pedido feito, sem novo aviso de falha
  s.etiqueta.resposta = () => ({ resultado: 'falha', causa: 'etiqueta_antigo' });
  t.mock.timers.setTime(Date.now() + 30 * 60000);
  await criar(s, { url: urlN(2), group_jids: [G1] });
  await s.envios.processarPendentes();
  assert.deepEqual(s.etiqueta.pedidos, [chaveN(1), chaveN(2)], 'sem fila de novas tentativas: só a chave nova');
  assert.equal(logs(s).filter((x) => x.message.startsWith('Catálogo do Etiqueta')).length, 1, 'um aviso de falha por hora');

  // passada a hora: o aviso volta, com a causa do 405
  t.mock.timers.setTime(Date.now() + HORA);
  await criar(s, { url: urlN(3), group_jids: [G1] });
  await s.envios.processarPendentes();
  assert.deepEqual(logs(s).at(-1), { rule_name: 'Disparo manual', level: 'aviso', group_name: null, offer_title: 'Fone Bom', message: textoFalhaRemocao('etiqueta_antigo') });
  assert.ok(logs(s).every((x) => x.level !== 'erro'));
  for (const n of [1, 2, 3]) assert.equal(s.inativos.bloqueado(chaveN(n)), true);
});

// ------------------------------------------------------------------------------------------- teto (CA7)

test('CA7: com 5 remoções nas últimas 24 h a fila não pede nada; a chave fica bloqueada com remocao teto e o aviso sai uma vez', async () => {
  const s = montar();
  // 5 removidas antes (pela regra, por exemplo): o teto soma os caminhos
  for (let n = 10; n < 10 + TETO_REMOCOES_24H; n++) assert.equal(s.inativos.marcar({ chave: chaveN(n), titulo: `Produto ${n}`, origem: 'regra' }), true);
  const antes = await s.inativos.remover(Array.from({ length: TETO_REMOCOES_24H }, (_, i) => chaveN(10 + i)));
  assert.equal(antes.removidas.length, TETO_REMOCOES_24H);
  s.etiqueta.pedidos.length = 0;

  s.link = () => { throw pausado(); };
  for (const n of [1, 2]) { await criar(s, { url: urlN(n), group_jids: [G1] }); await s.envios.processarPendentes(); }
  assert.deepEqual(s.etiqueta.pedidos, [], 'passado o teto, nada é pedido ao Etiqueta');
  for (const n of [1, 2]) assert.deepEqual([linha(s, chaveN(n)).remocao, s.inativos.bloqueado(chaveN(n))], ['teto', true]);
  assert.deepEqual(logs(s).map((x) => [x.level, x.message]), [['aviso', FRASE], ['aviso', TEXTO_TETO_REMOCOES], ['aviso', FRASE]],
    'o aviso do teto uma vez (nunca erro)');

  // a janela desliza: 24 h depois da 1ª remoção há vaga de novo
  s.relogio.t += DIA + 1;
  await criar(s, { url: urlN(3), group_jids: [G1] });
  await s.envios.processarPendentes();
  assert.deepEqual(s.etiqueta.pedidos, [chaveN(3)]);
  assert.equal(logs(s).at(-1).message, REMOVIDA(chaveN(3)));
});

// ------------------------------------------------------------------------------------------- o que não muda (CA1)

test('CA1: falha passageira, recusa fora da lista e texto parecido fora do ErroLinkML seguem como erro de link, sem bloqueio nem pedido', async () => {
  const s = montar();
  const casos = [
    passageira(),
    new ErroLinkML('Error: etiqueta inválida (etiqueta "etiquetaB")', { classe: 'passageira', causa: 'recusa_ml', detalhe: 'x' }),
    new ErroLinkML('o Mercado Livre recusou', { classe: 'recusa', causa: 'recusa_ml', detalhe: 'x' }),
    new Error('The article must be active, status: paused'),
  ];
  for (const [i, erro] of casos.entries()) {
    s.link = () => { throw erro; };
    const id = await criar(s, { url: urlN(i + 1), group_jids: [G1] });
    await s.envios.processarPendentes();
    const r = resultadoDe(s, id);
    assert.equal(r.descartado, undefined, `caso ${i}`);
    assert.match(r.motivo, /^link de afiliado não gerado: /, `caso ${i}`);
    assert.deepEqual(logs(s).at(-1).level, 'erro', `caso ${i}: segue o caminho de hoje`);
  }
  assert.deepEqual(s.etiqueta.pedidos, []);
  assert.equal(s.db.prepare('SELECT COUNT(*) AS n FROM anuncios_inativos').get().n, 0);
});

test('sem inativos (fila sem o agendador): a recusa é descartada igual, sem bloqueio nem pedido (e a frase sem o prazo)', async () => {
  const s = montar({ comInativos: false });
  s.link = () => { throw pausado(); };
  const id = await criar(s);
  await s.envios.processarPendentes();
  assert.deepEqual(resultadoDe(s, id), { ok: 0, erro: 2, motivo: FRASE_SEM_PRAZO, descartado: 'recusada_ml' });
  assert.deepEqual(logs(s).map((x) => x.level), ['aviso']);
  assert.deepEqual(s.etiqueta.pedidos, []);
  assert.equal(s.db.prepare('SELECT COUNT(*) AS n FROM anuncios_inativos').get().n, 0);
});

test('R7: link sem código MLB… (a chave não é bloqueada): a frase sai sem o prazo de 7 dias, sem registro nem pedido', async () => {
  const s = montar();
  s.link = () => { throw pausado(); };
  const id = await criar(s, { group_jids: [G1] });
  const p = JSON.parse(envio(s, id).payload);
  s.db.prepare('UPDATE envios SET payload = ? WHERE id = ?').run(JSON.stringify({ ...p, url: 'https://produto.mercadolivre.com.br/fone-sem-codigo' }), id);
  await s.envios.processarPendentes();
  assert.deepEqual(resultadoDe(s, id), { ok: 0, erro: 1, motivo: FRASE_SEM_PRAZO, descartado: 'recusada_ml' });
  assert.deepEqual(resultadosDe(s, id), [{ jid: G1, ok: 0, erro: FRASE_SEM_PRAZO }]);
  assert.deepEqual(logs(s).map((x) => [x.level, x.message]), [['aviso', FRASE_SEM_PRAZO]]);
  assert.deepEqual(s.etiqueta.pedidos, []);
  assert.equal(s.db.prepare('SELECT COUNT(*) AS n FROM anuncios_inativos').get().n, 0);
});

test('pdp_filters num caminho que não é de anúncio (/ofertas?pdp_filters=item_id:MLB…): bloqueia a chave, mas o Etiqueta não é chamado', async () => {
  const s = montar();
  s.link = () => { throw pausado(); };
  const url = 'https://www.mercadolivre.com.br/ofertas?pdp_filters=item_id:MLB5257531512';
  const id = await criar(s, { group_jids: [G1] });
  const p = JSON.parse(envio(s, id).payload);
  s.db.prepare('UPDATE envios SET payload = ? WHERE id = ?').run(JSON.stringify({ ...p, url }), id);
  await s.envios.processarPendentes();
  assert.deepEqual(resultadoDe(s, id), { ok: 0, erro: 1, motivo: FRASE, descartado: 'recusada_ml' });
  assert.equal(s.inativos.bloqueado('MLB5257531512'), true);
  assert.deepEqual(s.etiqueta.pedidos, [], 'o código pedido é sempre o do caminho do anúncio');
  assert.equal(linha(s, 'MLB5257531512').remocao, null);
});

test('página de catálogo do ML (/p/MLB…): a chave do link fica bloqueada, mas o Etiqueta não é chamado (não é o código de um anúncio)', async () => {
  const s = montar();
  s.link = () => { throw pausado(); };
  for (const url of ['https://www.mercadolivre.com.br/fone-bom/p/MLB15142194', 'https://www.mercadolivre.com.br/fone-bom/p/MLB15142195?pdp_filters=item_id:MLB5257531512']) {
    const id = await criar(s, { group_jids: [G1] });
    const p = JSON.parse(envio(s, id).payload);
    s.db.prepare('UPDATE envios SET payload = ? WHERE id = ?').run(JSON.stringify({ ...p, url }), id);
    await s.envios.processarPendentes();
    assert.equal(resultadoDe(s, id).descartado, 'recusada_ml');
  }
  assert.deepEqual(s.etiqueta.pedidos, []);
  assert.equal(s.inativos.bloqueado('MLB15142194'), true);
  assert.equal(s.inativos.bloqueado('MLB15142195'), true);
  assert.equal(linha(s, 'MLB15142194').remocao, null);
});

// ------------------------------------------------------------------------------------------- "Enviar" do Catálogo e remetente

test('CA5: "Enviar" do Catálogo recusado: o item vai a descartado (recusada_ml) em vez da revisão, com bloqueio e remoção', async () => {
  const s = montar();
  s.link = () => { throw pausado(); };
  const itens = createCatalogoItens({ db: s.db, wa: s.wa, links: s.links, envios: s.envios, acordar: () => {} });
  const regra = { id: Number(s.db.prepare(`INSERT INTO rules (name, tag_id, template_id, group_jids, dedupe_days, created_at) VALUES ('Catálogo', 1, 1, ?, 7, ?)`)
    .run(JSON.stringify([G1, G2]), Date.now()).lastInsertRowid), name: 'Catálogo', dedupe_days: 7 };
  const c = { key: CHAVE, title: 'Fone Bom', price: 89.9, oldPrice: 149.9, discountPct: 40, sold: 1, freeShipping: true, coupon: null, image: IMG, categoria: 'X', tag_id: null, source_index: 0 };
  assert.equal(itens.registrar(regra, c, 'revisao', ['falhas_repetidas']), true);
  const idItem = s.db.prepare('SELECT id FROM catalogo_itens WHERE chave = ?').get(CHAVE).id;
  const { envio_id: idEnvio } = await itens.enviar(idItem, {});
  await s.envios.runEnvio(idEnvio);
  assert.deepEqual(resultadoDe(s, idEnvio), { ok: 0, erro: 2, motivo: FRASE, descartado: 'recusada_ml' });
  assert.equal(itens.liberarFalhos(), 1);
  const item = itens.listar({ status: 'todos' }).itens.find((i) => i.id === idItem);
  assert.deepEqual([item.status, item.descartado_por], ['descartado', 'recusada_ml'], 'não volta à revisão');
  assert.deepEqual([s.etiqueta.pedidos, linha(s, CHAVE).origem, s.inativos.bloqueado(CHAVE)], [[CHAVE], 'fila', true]);
  assert.deepEqual(logs(s).map((x) => [x.rule_name, x.level, x.message]), [
    ['Catálogo: Catálogo', 'aviso', FRASE], ['Catálogo: Catálogo', 'info', REMOVIDA(CHAVE)],
  ]);
});

test('CA5: remetente recusado pelo ML: a resposta ao sócio é a de sempre; o painel ganha o descarte, o bloqueio e a remoção', async () => {
  const s = montar();
  s.link = () => { throw pausado(); };
  const PN = '5535999991234@s.whatsapp.net';
  const relogio = { t: Date.now() };
  const rem = createRemetentes({ db: s.db, wa: s.wa, envios: s.envios, acordar: () => {}, agora: () => relogio.t });
  s.db.prepare(`INSERT INTO remetentes (nome, jid, lid, enabled, destino_jids, template_id, tag_id, enviar_foto, max_por_hora, dedupe_horas, responder,
    created_at, updated_at) VALUES ('Sócio', ?, NULL, 1, ?, 1, 2, 0, 10, 24, 1, 1, 1)`).run(PN, JSON.stringify([G1, G2]));
  rem.receber({ ids: [PN], texto: URL_ML, msgId: 'MSG1', ts: relogio.t });
  await rem.processarPendentes(relogio.t);
  await s.envios.processarPendentes(relogio.t);
  await rem.responderPendentes(relogio.t);
  const respostas = s.wa.simulated.filter((m) => m.jid === PN).map((m) => m.text);
  assert.deepEqual(respostas, [RESPOSTAS.falhaEnvio], 'a mesma resposta de quando o link não sai');
  const [e] = s.db.prepare('SELECT id FROM envios').all();
  assert.equal(resultadoDe(s, e.id).descartado, 'recusada_ml');
  assert.deepEqual([s.etiqueta.pedidos, s.inativos.bloqueado(CHAVE)], [[CHAVE], true]);
  assert.ok(logs(s).every((x) => x.level !== 'erro'), JSON.stringify(logs(s)));
});

test('S1: o Etiqueta demorou a responder (talvez_removido): aviso com título e código, remocao incerto, sem o aviso de falha', async () => {
  const s = montar();
  s.link = () => { throw pausado(); };
  s.etiqueta.resposta = () => ({ resultado: 'falha', causa: 'talvez_removido' });
  const id = await criar(s, { group_jids: [G1] });
  await s.envios.processarPendentes();
  assert.deepEqual(resultadoDe(s, id), { ok: 0, erro: 1, motivo: FRASE, descartado: 'recusada_ml' });
  assert.deepEqual(logs(s).map((x) => [x.level, x.offer_title, x.message]), [['aviso', 'Fone Bom', FRASE], ['aviso', 'Fone Bom', INCERTA(CHAVE)]]);
  assert.deepEqual([linha(s, CHAVE).remocao, linha(s, CHAVE).removido_em, s.inativos.bloqueado(CHAVE)], ['incerto', s.relogio.t, true]);
});

test('R5: sem o Etiqueta configurado (nao_configurada), a fila fica em silêncio: só a linha do descarte, remocao NULL, bloqueio de 7 dias', async () => {
  const s = montar();
  s.link = () => { throw pausado(); };
  s.etiqueta.resposta = () => ({ resultado: 'falha', causa: 'nao_configurada' });
  const id = await criar(s, { group_jids: [G1] });
  await s.envios.processarPendentes();
  assert.deepEqual(resultadoDe(s, id), { ok: 0, erro: 1, motivo: FRASE, descartado: 'recusada_ml' });
  assert.deepEqual(logs(s).map((x) => [x.level, x.message]), [['aviso', FRASE]], 'nenhum aviso de falha da remoção');
  assert.deepEqual([linha(s, CHAVE).remocao, linha(s, CHAVE).removido_em, s.inativos.bloqueado(CHAVE)], [null, null, true]);
});

test('nenhum acesso à rede nos testes deste arquivo', () => {
  assert.equal(acessosRede, 0);
});
