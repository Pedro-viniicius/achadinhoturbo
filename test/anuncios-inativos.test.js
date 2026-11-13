// Anúncio pausado no Mercado Livre (plano produto-pausado-descarta, etapa T1; CA4, CA7 e CA8): a tabela
// anuncios_inativos e src/anuncios-inativos.js (marcar, bloqueado, remover com o teto de 5 remoções em 24 h).
// Relógio falso injetado e o cliente do Etiqueta falso (só removerAnuncio): nenhum teste usa rede.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb } from '../src/db.js';
import {
  createAnunciosInativos, tituloInativo, BLOQUEIO_INATIVO_DIAS, TETO_REMOCOES_24H, RETENCAO_INATIVOS_DIAS,
} from '../src/anuncios-inativos.js';

const pastas = [];
after(() => { for (const p of pastas) fs.rmSync(p, { recursive: true, force: true }); });
const tmp = () => { const p = fs.mkdtempSync(path.join(os.tmpdir(), 'disp-inativos-')); pastas.push(p); return p; };
const linhas = (db, sql, ...a) => db.prepare(sql).all(...a).map((r) => ({ ...r }));
const esquema = (db) => linhas(db, 'SELECT type, name, tbl_name, sql FROM sqlite_master ORDER BY type, name');

const MIN = 60 * 1000;
const HORA = 60 * MIN;
const DIA = 24 * HORA;
const T0 = 1_786_000_000_000;
const mlb = (i) => `MLB${4000000000 + i}`;

/** Relógio falso: r.agora() lê, r.t muda. */
function relogio(t = T0) { const r = { t, agora: () => r.t }; return r; }

/** Cliente do Etiqueta falso: responde por chave (padrão 'removido') e guarda os pedidos. */
function catalogoFalso(resposta = () => ({ resultado: 'removido' }), { atraso = 0 } = {}) {
  const pedidos = [];
  return {
    pedidos,
    async removerAnuncio(chave) {
      pedidos.push(chave);
      if (atraso) await new Promise((ok) => setTimeout(ok, atraso));
      return resposta(chave);
    },
  };
}

function montar({ catalogo = catalogoFalso(), dir = tmp(), t = T0 } = {}) {
  const db = openDb(dir);
  const r = relogio(t);
  const inativos = createAnunciosInativos({ db, catalogo, agora: r.agora });
  return { db, dir, r, catalogo, inativos };
}
const linha = (db, chave) => { const l = db.prepare('SELECT * FROM anuncios_inativos WHERE chave = ?').get(chave); return l ? { ...l } : null; };

// ------------------------------------------------------------------------------------------------ esquema
const COLUNAS = ['chave', 'titulo', 'origem', 'visto_em', 'ate', 'remocao', 'removido_em'];

test('T1: constantes do plano', () => {
  assert.deepEqual([BLOQUEIO_INATIVO_DIAS, TETO_REMOCOES_24H, RETENCAO_INATIVOS_DIAS], [7, 5, 90]);
});

test('T1/CA8: banco novo tem anuncios_inativos com as colunas da decisão 6 e o índice; reabrir não cria nem altera nada', () => {
  const dir = tmp();
  const db1 = openDb(dir);
  const info = db1.prepare('PRAGMA table_info(anuncios_inativos)').all().map((c) => ({ ...c }));
  assert.deepEqual(info.map((c) => c.name), COLUNAS, 'só código, título, origem e horas: nenhum dado pessoal');
  assert.deepEqual(info.filter((c) => c.pk).map((c) => c.name), ['chave']);
  assert.deepEqual(info.filter((c) => c.notnull).map((c) => c.name), ['titulo', 'origem', 'visto_em', 'ate']);
  assert.equal(info.find((c) => c.name === 'titulo').dflt_value, "''");
  assert.equal(db1.prepare("SELECT tbl_name FROM sqlite_master WHERE type = 'index' AND name = 'idx_inativos_remocao'").get()?.tbl_name, 'anuncios_inativos');
  assert.deepEqual(db1.prepare('PRAGMA index_info(idx_inativos_remocao)').all().map((c) => c.name), ['remocao', 'removido_em']);
  // CHECK de origem e remocao
  const ins = db1.prepare('INSERT INTO anuncios_inativos (chave, origem, visto_em, ate, remocao) VALUES (?, ?, 1, 2, ?)');
  ins.run('MLB1000001', 'regra', null);
  for (const r of ['removido', 'ausente', 'falha', 'teto', 'incerto']) ins.run(`MLB200000${r.length}${r[0].charCodeAt(0)}`, 'fila', r);
  assert.throws(() => ins.run('MLB3000001', 'manual', null), /CHECK/);
  assert.throws(() => ins.run('MLB3000002', 'regra', 'apagado'), /CHECK/);
  assert.throws(() => ins.run('MLB1000001', 'regra', null), /UNIQUE|PRIMARY/);
  const antes = esquema(db1);
  const dados = linhas(db1, 'SELECT * FROM anuncios_inativos ORDER BY chave');
  db1.close();
  const db2 = openDb(dir);
  assert.deepEqual(esquema(db2), antes, 'reabrir não cria nem altera nada');
  assert.deepEqual(linhas(db2, 'SELECT * FROM anuncios_inativos ORDER BY chave'), dados);
  db2.close();
});

test('T1: banco da versão anterior (sem anuncios_inativos) ganha a tabela e o índice, com o resto intacto', () => {
  const dir = tmp();
  const velho = openDb(dir);
  velho.exec(`
    DROP TABLE anuncios_inativos;
    INSERT INTO groups (jid, name, size, updated_at) VALUES ('g1@g.us', 'Grupo 1', 250, 1);
    INSERT INTO rules (id, name, template_id, group_jids, created_at) VALUES (3, 'Regra', 1, '["g1@g.us"]', 1);
    INSERT INTO sent_offers (rule_id, offer_key, sent_at) VALUES (3, 'MLB123456', 1730000000000);
    INSERT INTO catalogo_itens (rule_id, chave, loja, status, oferta, criado_em) VALUES (3, 'MLB123456', 'ml', 'descartado', '{}', 1);
  `);
  assert.ok(!velho.prepare("SELECT 1 FROM sqlite_master WHERE name IN ('anuncios_inativos', 'idx_inativos_remocao')").get());
  const objetosAntigos = esquema(velho);
  const tabelas = objetosAntigos.filter((o) => o.type === 'table').map((o) => o.name);
  const antes = Object.fromEntries(tabelas.map((t) => [t, linhas(velho, `SELECT * FROM ${t} ORDER BY rowid`)]));
  velho.close();
  for (let abertura = 1; abertura <= 2; abertura++) {
    const db = openDb(dir);
    const objetos = esquema(db);
    assert.deepEqual(objetos.filter((o) => o.tbl_name !== 'anuncios_inativos'), objetosAntigos, `nada antigo muda (abertura ${abertura})`);
    assert.deepEqual(objetos.filter((o) => o.tbl_name === 'anuncios_inativos').map((o) => o.name).sort(),
      ['anuncios_inativos', 'idx_inativos_remocao', 'sqlite_autoindex_anuncios_inativos_1'], `só a tabela nova e os índices dela (abertura ${abertura})`);
    for (const t of tabelas) assert.deepEqual(linhas(db, `SELECT * FROM ${t} ORDER BY rowid`), antes[t], `${t} intacta (abertura ${abertura})`);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM anuncios_inativos').get().n, 0, 'nasce vazia');
    db.close();
  }
});

// ------------------------------------------------------------------------------------------- marcar e bloqueio
test('T1/CA4: marcar bloqueia a chave por 7 dias (ate > agora); a borda dos 7 dias já está livre', () => {
  const { db, r, inativos } = montar();
  assert.equal(inativos.bloqueado(mlb(1)), false);
  assert.equal(inativos.marcar({ chave: mlb(1), titulo: 'Fone Bom', origem: 'regra' }), true);
  assert.deepEqual(linha(db, mlb(1)), {
    chave: mlb(1), titulo: 'Fone Bom', origem: 'regra', visto_em: T0, ate: T0 + 7 * DIA, remocao: null, removido_em: null,
  });
  assert.equal(inativos.bloqueado(mlb(1)), true);
  assert.equal(inativos.bloqueado(mlb(2)), false, 'só a chave marcada');
  r.t = T0 + 7 * DIA - 1;
  assert.equal(inativos.bloqueado(mlb(1)), true, 'um ms antes dos 7 dias');
  r.t = T0 + 7 * DIA;
  assert.equal(inativos.bloqueado(mlb(1)), false, 'aos 7 dias, livre');
  // marcar de novo renova o prazo a partir da nova recusa
  assert.equal(inativos.marcar({ chave: mlb(1), titulo: 'Fone Bom', origem: 'fila' }), true);
  assert.equal(inativos.bloqueado(mlb(1)), true);
  assert.deepEqual([linha(db, mlb(1)).visto_em, linha(db, mlb(1)).ate, linha(db, mlb(1)).origem], [r.t, r.t + 7 * DIA, 'fila']);
});

test('T1/CA8: chave fora de ^MLB\\d{6,20}$ ou origem desconhecida é recusada, sem gravar nada', () => {
  const { db, inativos } = montar();
  for (const chave of ['MLB12345', `MLB${'1'.repeat(21)}`, 'mlb4000000001', 'MLB-4000000001', 'MLA4000000001', 'ASIN:B0ABCDEF12',
    `${mlb(1)}\n`, ` ${mlb(1)}`, 'MLB4000000001/x', '', null, undefined, 4000000001, {}, [mlb(1)]]) {
    assert.equal(inativos.marcar({ chave, titulo: 'x', origem: 'regra' }), false, JSON.stringify(chave));
    assert.equal(inativos.bloqueado(chave), false, JSON.stringify(chave));
  }
  for (const origem of ['manual', 'catalogo', '', null, undefined, 'REGRA']) {
    assert.equal(inativos.marcar({ chave: mlb(1), titulo: 'x', origem }), false, String(origem));
  }
  assert.equal(inativos.marcar(), false, 'sem argumento');
  assert.equal(inativos.marcar(null), false, 'nulo');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM anuncios_inativos').get().n, 0);
  // os limites do formato valem
  for (const chave of ['MLB123456', `MLB${'9'.repeat(20)}`]) assert.equal(inativos.marcar({ chave, titulo: '', origem: 'fila' }), true, chave);
});

test('T1/CA8: título com quebra de linha vira uma linha só, sem controle, até 200 caracteres; vazio mantém o anterior', () => {
  const { db, inativos } = montar();
  inativos.marcar({ chave: mlb(1), titulo: 'Fone\nBom\r\n\tsem\u0000fio\u2028Bluetooth\u001b[31m', origem: 'regra' });
  assert.equal(linha(db, mlb(1)).titulo, 'Fone Bom sem fio Bluetooth [31m');
  const longo = `${'palavra '.repeat(40)}fim`;
  inativos.marcar({ chave: mlb(2), titulo: longo, origem: 'regra' });
  const t2 = linha(db, mlb(2)).titulo;
  assert.ok(t2.length <= 200 && !/\s$/.test(t2) && t2.startsWith('palavra palavra'), t2);
  // título vazio, só espaços ou que não é texto: '' na primeira vez, e o anterior fica numa nova recusa
  inativos.marcar({ chave: mlb(3), titulo: null, origem: 'fila' });
  assert.equal(linha(db, mlb(3)).titulo, '');
  for (const titulo of ['', '   \n ', undefined, 42, { t: 'x' }]) {
    inativos.marcar({ chave: mlb(1), titulo, origem: 'fila' });
    assert.equal(linha(db, mlb(1)).titulo, 'Fone Bom sem fio Bluetooth [31m', JSON.stringify(titulo));
  }
  inativos.marcar({ chave: mlb(1), titulo: 'Fone Novo', origem: 'fila' });
  assert.equal(linha(db, mlb(1)).titulo, 'Fone Novo', 'título novo troca o anterior');
  assert.equal(tituloInativo('a\nb'), 'a b');
  // formatação invisível (achado S4): bidi (U+202E, U+2066…U+2069, U+200E/F), largura zero (U+200B…U+200D, U+2060, U+FEFF)
  // e o hífen invisível somem; U+2029 e U+0085 (controle C1) viram espaço
  assert.equal(tituloInativo('Fone \u202Eetnof\u202C Bom'), 'Fone etnof Bom');
  assert.equal(tituloInativo('\u2066Fone\u2069\u200B\u200C\u200D\u2060\uFEFFBom\u200E\u200F\u00AD'), 'FoneBom');
  assert.equal(tituloInativo('Fone\u2029Bom\u0085Sem Fio'), 'Fone Bom Sem Fio');
  assert.doesNotMatch(tituloInativo('a\u061Cb\u180Ec\u{E0001}d'), /[\p{Cc}\p{Cf}]/u);
  assert.equal(tituloInativo(7), '');
});

test('T1/CA8: a linha removida sobrevive ao fim do bloqueio e some aos 90 dias da última recusa (limpeza no marcar)', async () => {
  const { db, r, inativos } = montar();
  inativos.marcar({ chave: mlb(1), titulo: 'Fone', origem: 'regra' });
  assert.deepEqual(await inativos.remover([mlb(1)]), { removidas: [{ chave: mlb(1), titulo: 'Fone' }], ausentes: [], incerta: null, falha: null, teto: false, avisarTeto: false });
  r.t = T0 + 8 * DIA;
  inativos.marcar({ chave: mlb(2), titulo: 'Outro', origem: 'fila' });
  assert.equal(inativos.bloqueado(mlb(1)), false, 'fora do bloqueio');
  assert.deepEqual([linha(db, mlb(1))?.remocao, linha(db, mlb(1))?.removido_em], ['removido', T0], 'mas o registro fica');
  r.t = T0 + 90 * DIA;
  inativos.marcar({ chave: mlb(3), titulo: 'Mais um', origem: 'fila' });
  assert.ok(linha(db, mlb(1)), 'aos 90 dias exatos ainda fica');
  r.t = T0 + 90 * DIA + 1;
  inativos.marcar({ chave: mlb(3), titulo: 'Mais um', origem: 'fila' });
  assert.equal(linha(db, mlb(1)), null, 'passou dos 90 dias: some');
  assert.ok(linha(db, mlb(2)) && linha(db, mlb(3)), 'as recentes ficam');
  // uma nova recusa no meio conta os 90 dias de novo
  inativos.marcar({ chave: mlb(4), titulo: 'Volta', origem: 'regra' });
  r.t += 80 * DIA;
  inativos.marcar({ chave: mlb(4), titulo: 'Volta', origem: 'regra' });
  r.t += 20 * DIA;
  inativos.marcar({ chave: mlb(5), titulo: 'x', origem: 'regra' });
  assert.ok(linha(db, mlb(4)), '20 dias depois da última recusa: fica');
});

test('S5: o registro some aos 90 dias também sem recusa nova: a limpeza roda no remover e, uma vez por hora, no bloqueado', async () => {
  // no remover: a chamada com uma chave marcada limpa as velhas antes de pedir
  {
    const { db, r, inativos } = montar();
    inativos.marcar({ chave: mlb(1), titulo: 'Velha', origem: 'regra' });
    db.prepare('INSERT INTO anuncios_inativos (chave, origem, visto_em, ate) VALUES (?, ?, ?, ?)').run(mlb(2), 'regra', T0 + 89 * DIA, T0 + 96 * DIA);
    r.t = T0 + 90 * DIA + 1;
    await inativos.remover([mlb(2)]);
    assert.equal(linha(db, mlb(1)), null, 'remover limpou a de 90 dias');
    assert.ok(linha(db, mlb(2)));
  }
  // no bloqueado (as regras o chamam a cada execução): no máximo uma limpeza por hora
  {
    const { db, r, inativos } = montar();
    inativos.marcar({ chave: mlb(1), titulo: 'Velha', origem: 'regra' });
    inativos.marcar({ chave: mlb(2), titulo: 'Outra', origem: 'regra' });
    r.t = T0 + 90 * DIA - 30 * MIN;
    assert.equal(inativos.bloqueado(mlb(3)), false); // limpa agora: nada passou dos 90 dias ainda
    assert.ok(linha(db, mlb(1)));
    r.t = T0 + 90 * DIA + 1;
    assert.equal(inativos.bloqueado(mlb(3)), false);
    assert.ok(linha(db, mlb(1)), 'menos de 1 h depois da última limpeza: não limpa de novo');
    r.t = T0 + 90 * DIA + 30 * MIN;
    assert.equal(inativos.bloqueado(mlb(3)), false);
    assert.equal(linha(db, mlb(1)), null, 'passada 1 h: limpa');
    assert.equal(linha(db, mlb(2)), null);
    // chave inválida não toca o banco
    db.prepare('INSERT INTO anuncios_inativos (chave, origem, visto_em, ate) VALUES (?, ?, ?, ?)').run(mlb(4), 'regra', T0, T0 + DIA);
    r.t += 2 * HORA;
    assert.equal(inativos.bloqueado('MLB12'), false);
    assert.ok(linha(db, mlb(4)), 'chave inválida: sem limpeza');
  }
});

test('T1/CA8: limpeza nunca apaga linha ainda bloqueada, mesmo com visto_em antigo', () => {
  const { db, r, inativos } = montar();
  // linha "estranha" (relógio voltou): vista há 100 dias, mas com bloqueio ainda valendo
  db.prepare("INSERT INTO anuncios_inativos (chave, origem, visto_em, ate) VALUES (?, 'regra', ?, ?)").run(mlb(9), T0 - 100 * DIA, T0 + DIA);
  inativos.marcar({ chave: mlb(1), titulo: 'x', origem: 'regra' });
  assert.ok(linha(db, mlb(9)), 'ainda bloqueada: fica');
  r.t = T0 + DIA;
  inativos.marcar({ chave: mlb(1), titulo: 'x', origem: 'regra' });
  assert.equal(linha(db, mlb(9)), null, 'fora do bloqueio e com mais de 90 dias: some');
});

// --------------------------------------------------------------------------------------------- remover e teto
test('T1/CA7: a 6ª remoção em 24 h vira teto, sem pedido; a 7ª da mesma chamada também; a chave segue bloqueada e o aviso sai uma vez', async () => {
  const { db, r, catalogo, inativos } = montar();
  // 7 chaves na mesma chamada (achado R6): passado o teto, as que sobram viram 'teto' uma a uma, sem pedido
  const chaves = [1, 2, 3, 4, 5, 6, 7].map(mlb);
  for (const c of chaves) inativos.marcar({ chave: c, titulo: `T ${c}`, origem: 'regra' });
  const res = await inativos.remover(chaves);
  assert.deepEqual(catalogo.pedidos, chaves.slice(0, 5), 'só 5 pedidos ao Etiqueta');
  assert.deepEqual(res, {
    removidas: chaves.slice(0, 5).map((c) => ({ chave: c, titulo: `T ${c}` })), ausentes: [], incerta: null, falha: null, teto: true, avisarTeto: true,
  });
  for (const c of [mlb(6), mlb(7)]) {
    assert.deepEqual(linha(db, c), { chave: c, titulo: `T ${c}`, origem: 'regra', visto_em: T0, ate: T0 + 7 * DIA, remocao: 'teto', removido_em: T0 }, c);
    assert.equal(inativos.bloqueado(c), true, `passado o teto, o bloqueio vale do mesmo jeito (${c})`);
  }
  for (const c of chaves.slice(0, 5)) assert.deepEqual([linha(db, c).remocao, linha(db, c).removido_em], ['removido', T0], c);
  // outra recusa 1 h depois: teto de novo, sem pedido e sem novo aviso
  r.t = T0 + HORA;
  inativos.marcar({ chave: mlb(8), titulo: 'Oito', origem: 'fila' });
  assert.deepEqual(await inativos.remover([mlb(8)]), { removidas: [], ausentes: [], incerta: null, falha: null, teto: true, avisarTeto: false });
  assert.equal(catalogo.pedidos.length, 5);
  assert.equal(linha(db, mlb(8)).remocao, 'teto');
});

test('T1/CA7: a janela de 24 h desliza: a remoção de exatamente 24 h atrás já não conta', async () => {
  const { r, catalogo, inativos } = montar();
  for (let i = 1; i <= 5; i++) {
    r.t = T0 + i * HORA; // uma remoção por hora
    inativos.marcar({ chave: mlb(i), titulo: '', origem: 'regra' });
    await inativos.remover([mlb(i)]);
  }
  assert.equal(catalogo.pedidos.length, 5);
  r.t = T0 + HORA + DIA - 1;
  inativos.marcar({ chave: mlb(6), titulo: '', origem: 'regra' });
  assert.equal((await inativos.remover([mlb(6)])).teto, true, '1 ms antes de a 1ª sair da janela');
  assert.equal(catalogo.pedidos.length, 5);
  r.t = T0 + HORA + DIA;
  inativos.marcar({ chave: mlb(7), titulo: '', origem: 'regra' });
  const res = await inativos.remover([mlb(7)]);
  assert.deepEqual([res.teto, res.removidas.map((x) => x.chave)], [false, [mlb(7)]], 'a 1ª saiu da janela: abre uma vaga');
  r.t += 1;
  inativos.marcar({ chave: mlb(8), titulo: '', origem: 'regra' });
  assert.equal((await inativos.remover([mlb(8)])).teto, true, 'e só uma');
  assert.deepEqual(catalogo.pedidos, [1, 2, 3, 4, 5, 7].map(mlb));
});

test('T1/CA7: o teto é o mesmo depois de recriar o módulo sobre o mesmo banco (sobrevive a um reinício)', async () => {
  const dir = tmp();
  const a = montar({ dir });
  for (let i = 1; i <= 5; i++) a.inativos.marcar({ chave: mlb(i), titulo: '', origem: 'regra' });
  await a.inativos.remover([1, 2, 3, 4, 5].map(mlb));
  a.db.close();
  const b = montar({ dir, t: T0 + 2 * HORA });
  b.inativos.marcar({ chave: mlb(6), titulo: '', origem: 'fila' });
  const res = await b.inativos.remover([mlb(6)]);
  assert.deepEqual(b.catalogo.pedidos, [], 'reiniciado, o teto continua contado na tabela');
  assert.deepEqual([res.teto, res.avisarTeto], [true, true], 'o aviso pode se repetir uma vez depois do reinício');
});

test('T1/CA7: o aviso do teto sai no máximo uma vez a cada 24 h', async () => {
  const { r, inativos } = montar({ catalogo: catalogoFalso() });
  let n = 0;
  const recusar = async () => { n++; inativos.marcar({ chave: mlb(n), titulo: '', origem: 'regra' }); return inativos.remover([mlb(n)]); };
  for (let i = 0; i < 5; i++) await recusar();
  assert.equal((await recusar()).avisarTeto, true);
  r.t = T0 + 23 * HORA;
  assert.equal((await recusar()).avisarTeto, false, '23 h depois do aviso');
  // as 5 remoções seguem na janela até T0 + 24 h; na borda o teto já abriu, então refaz o teto com novas remoções
  r.t = T0 + DIA;
  for (let i = 0; i < 5; i++) assert.equal((await recusar()).teto, false);
  const sexta = await recusar();
  assert.deepEqual([sexta.teto, sexta.avisarTeto], [true, true], '24 h depois do último aviso: avisa de novo');
});

test('T1/CA4: na primeira falha para: a chave fica com falha, as seguintes sem pedido; a causa volta', async () => {
  const catalogo = catalogoFalso((c) => (c === mlb(2) ? { resultado: 'falha', causa: 'fora_do_ar' } : { resultado: 'removido' }));
  const { db, inativos } = montar({ catalogo });
  for (let i = 1; i <= 3; i++) inativos.marcar({ chave: mlb(i), titulo: `T${i}`, origem: 'regra' });
  const res = await inativos.remover([1, 2, 3].map(mlb));
  assert.deepEqual(res, { removidas: [{ chave: mlb(1), titulo: 'T1' }], ausentes: [], incerta: null, falha: 'fora_do_ar', teto: false, avisarTeto: false });
  assert.deepEqual(catalogo.pedidos, [mlb(1), mlb(2)]);
  assert.deepEqual([1, 2, 3].map((i) => linha(db, mlb(i)).remocao), ['removido', 'falha', null]);
  assert.deepEqual([1, 2, 3].map((i) => linha(db, mlb(i)).removido_em), [T0, T0, null]);
  assert.ok([1, 2, 3].every((i) => inativos.bloqueado(mlb(i))), 'o bloqueio vale em qualquer resultado');
});

test('T1/CA4: Etiqueta antigo (405), fora do ar, sem cliente ou cliente que lança: falha com causa, nunca exceção', async () => {
  for (const [nome, catalogo, causa] of [
    ['405', catalogoFalso(() => ({ resultado: 'falha', causa: 'etiqueta_antigo' })), 'etiqueta_antigo'],
    ['desligado', catalogoFalso(() => ({ resultado: 'falha', causa: 'desligada' })), 'desligada'],
    ['lança', { removerAnuncio: async () => { throw new Error('boom'); } }, 'resposta_inesperada'],
    ['lança na hora', { removerAnuncio: () => { throw new Error('boom'); } }, 'resposta_inesperada'],
    ['resposta estranha', catalogoFalso(() => undefined), 'resposta_inesperada'],
    ['falha sem causa', catalogoFalso(() => ({ resultado: 'falha' })), 'resposta_inesperada'],
  ]) {
    const { db, inativos } = montar({ catalogo });
    inativos.marcar({ chave: mlb(1), titulo: '', origem: 'fila' });
    const res = await inativos.remover([mlb(1)]);
    assert.deepEqual(res, { removidas: [], ausentes: [], incerta: null, falha: causa, teto: false, avisarTeto: false }, nome);
    assert.equal(linha(db, mlb(1)).remocao, 'falha', nome);
    assert.equal(inativos.bloqueado(mlb(1)), true, nome);
  }
});

test('R5: sem o Etiqueta configurado (sem cliente, cliente sem removerAnuncio ou causa nao_configurada): em silêncio, remocao NULL e para', async () => {
  for (const [nome, catalogo] of [
    ['sem cliente', null],
    ['cliente sem removerAnuncio', {}],
    ['nao_configurada', catalogoFalso(() => ({ resultado: 'falha', causa: 'nao_configurada' }))],
  ]) {
    const { db, inativos } = montar({ catalogo });
    for (const i of [1, 2]) inativos.marcar({ chave: mlb(i), titulo: '', origem: 'fila' });
    const res = await inativos.remover([mlb(1), mlb(2)]);
    assert.deepEqual(res, { removidas: [], ausentes: [], incerta: null, falha: null, teto: false, avisarTeto: false }, nome);
    for (const i of [1, 2]) {
      assert.deepEqual([linha(db, mlb(i)).remocao, linha(db, mlb(i)).removido_em], [null, null], `${nome}: não pedido`);
      assert.equal(inativos.bloqueado(mlb(i)), true, `${nome}: o bloqueio de 7 dias vale igual`);
    }
    if (catalogo?.pedidos) assert.deepEqual(catalogo.pedidos, [mlb(1)], `${nome}: para na primeira`);
  }
});

test('S1: o prazo acabou com o pedido enviado (talvez_removido): remocao incerto, vai em `incerta`, para e conta no teto', async () => {
  const resp = { r: { resultado: 'falha', causa: 'talvez_removido' } };
  const catalogo = catalogoFalso(() => resp.r);
  const { db, r, inativos } = montar({ catalogo });
  for (let i = 1; i <= 4; i++) inativos.marcar({ chave: mlb(i), titulo: `T${i}`, origem: 'regra' });
  const res = await inativos.remover([1, 2, 3].map(mlb));
  assert.deepEqual(res, { removidas: [], ausentes: [], incerta: { chave: mlb(1), titulo: 'T1' }, falha: null, teto: false, avisarTeto: false });
  assert.deepEqual(catalogo.pedidos, [mlb(1)], 'para no primeiro resultado incerto');
  assert.deepEqual([linha(db, mlb(1)).remocao, linha(db, mlb(1)).removido_em, linha(db, mlb(2)).remocao], ['incerto', T0, null]);
  // 4 incertas + 1 removida enchem o teto de 5: a seguinte não é pedida
  for (let i = 2; i <= 4; i++) { r.t += MIN; await inativos.remover([mlb(i)]); }
  resp.r = { resultado: 'removido' };
  r.t += MIN;
  inativos.marcar({ chave: mlb(5), titulo: 'T5', origem: 'regra' });
  assert.equal((await inativos.remover([mlb(5)])).removidas.length, 1);
  inativos.marcar({ chave: mlb(6), titulo: 'T6', origem: 'fila' });
  const sexta = await inativos.remover([mlb(6)]);
  assert.deepEqual([sexta.teto, sexta.avisarTeto, catalogo.pedidos.length], [true, true, 5], 'as incertas contam no teto');
  assert.equal(linha(db, mlb(6)).remocao, 'teto');
  // a incerta é pedida de novo na próxima recusa (não é "removida há menos de 24 h"); o 404 não apaga o registro
  r.t = T0 + DIA + 10 * MIN;
  resp.r = { resultado: 'ausente' };
  inativos.marcar({ chave: mlb(1), titulo: 'T1', origem: 'regra' });
  assert.deepEqual((await inativos.remover([mlb(1)])).ausentes, [mlb(1)]);
  assert.deepEqual([linha(db, mlb(1)).remocao, linha(db, mlb(1)).removido_em], ['incerto', T0], 'o registro continua dizendo que pode ter saído');
});

test('R4: a recusa nova, mais de 24 h depois de uma remoção, que volta ausente, teto, falha ou sem Etiqueta não apaga o registro "removido"', async () => {
  for (const [nome, resposta, encher] of [
    ['ausente', { resultado: 'ausente' }, false],
    ['falha', { resultado: 'falha', causa: 'fora_do_ar' }, false],
    ['sem Etiqueta', { resultado: 'falha', causa: 'nao_configurada' }, false],
    ['teto', { resultado: 'removido' }, true],
  ]) {
    const et = { r: { resultado: 'removido' } };
    const catalogo = catalogoFalso(() => et.r);
    const { db, r, inativos } = montar({ catalogo });
    inativos.marcar({ chave: mlb(1), titulo: 'Um', origem: 'regra' });
    await inativos.remover([mlb(1)]);
    assert.deepEqual([linha(db, mlb(1)).remocao, linha(db, mlb(1)).removido_em], ['removido', T0], nome);
    r.t = T0 + DIA + HORA;
    if (encher) {
      // 5 remoções de outros produtos na última hora: a nova recusa de mlb(1) cai no teto
      for (let i = 10; i < 15; i++) { inativos.marcar({ chave: mlb(i), titulo: '', origem: 'regra' }); await inativos.remover([mlb(i)]); }
    }
    et.r = resposta;
    inativos.marcar({ chave: mlb(1), titulo: 'Um', origem: 'fila' });
    const res = await inativos.remover([mlb(1)]);
    if (encher) assert.equal(res.teto, true, nome);
    assert.deepEqual([linha(db, mlb(1)).remocao, linha(db, mlb(1)).removido_em], ['removido', T0], `${nome}: o registro de 90 dias continua dizendo que saiu`);
    assert.equal(inativos.bloqueado(mlb(1)), true, `${nome}: o bloqueio renovado vale`);
  }
  // uma remoção nova troca o registro (a hora passa a ser a da nova remoção)
  const { db, r, inativos } = montar();
  inativos.marcar({ chave: mlb(1), titulo: 'Um', origem: 'regra' });
  await inativos.remover([mlb(1)]);
  r.t = T0 + 2 * DIA;
  inativos.marcar({ chave: mlb(1), titulo: 'Um', origem: 'regra' });
  await inativos.remover([mlb(1)]);
  assert.deepEqual([linha(db, mlb(1)).remocao, linha(db, mlb(1)).removido_em], ['removido', T0 + 2 * DIA]);
});

test('T1/CA4: ausente (404) grava ausente, não conta no teto e segue para a próxima', async () => {
  const catalogo = catalogoFalso((c) => (Number(c.slice(3)) % 2 ? { resultado: 'ausente' } : { resultado: 'removido' }));
  const { db, inativos } = montar({ catalogo });
  const chaves = Array.from({ length: 10 }, (_, i) => mlb(i + 1));
  for (const c of chaves) inativos.marcar({ chave: c, titulo: '', origem: 'regra' });
  const res = await inativos.remover(chaves);
  assert.deepEqual(catalogo.pedidos, chaves, 'cinco ausentes não gastam o teto');
  assert.deepEqual(res.ausentes, chaves.filter((c, i) => i % 2 === 0));
  assert.deepEqual(res.removidas.map((x) => x.chave), chaves.filter((c, i) => i % 2 === 1));
  assert.equal(res.teto, false);
  assert.equal(linha(db, mlb(1)).remocao, 'ausente');
});

test('T1: remover só pede pelas chaves marcadas, válidas e sem repetir; a removida há menos de 24 h não é pedida de novo', async () => {
  const { db, r, catalogo, inativos } = montar();
  inativos.marcar({ chave: mlb(1), titulo: 'Um', origem: 'regra' });
  const res = await inativos.remover([mlb(2), mlb(1), mlb(1), 'MLB123', null, 'ASIN:B0ABCDEF12', `${mlb(1)}\n`]);
  assert.deepEqual(catalogo.pedidos, [mlb(1)], 'não marcada, inválida e repetida: sem pedido');
  assert.deepEqual(res, { removidas: [{ chave: mlb(1), titulo: 'Um' }], ausentes: [], incerta: null, falha: null, teto: false, avisarTeto: false });
  assert.equal(linha(db, mlb(2)), null, 'remover não cria linha');
  for (const x of [undefined, null, 'MLB4000000001', {}]) {
    assert.deepEqual(await inativos.remover(x), { removidas: [], ausentes: [], incerta: null, falha: null, teto: false, avisarTeto: false }, String(x));
  }
  // nova recusa da mesma chave (a fila não olha o bloqueio) 1 h depois: o Etiqueta já não a tem, nada é pedido
  r.t = T0 + HORA;
  inativos.marcar({ chave: mlb(1), titulo: 'Um', origem: 'fila' });
  assert.deepEqual(await inativos.remover([mlb(1)]), { removidas: [], ausentes: [mlb(1)], incerta: null, falha: null, teto: false, avisarTeto: false });
  assert.deepEqual([linha(db, mlb(1)).remocao, linha(db, mlb(1)).removido_em], ['removido', T0], 'a remoção continua contando no teto');
  assert.equal(catalogo.pedidos.length, 1);
  // depois de 24 h, uma nova recusa pede de novo
  r.t = T0 + DIA;
  inativos.marcar({ chave: mlb(1), titulo: 'Um', origem: 'regra' });
  catalogo.pedidos.length = 0;
  await inativos.remover([mlb(1)]);
  assert.deepEqual(catalogo.pedidos, [mlb(1)]);
});

test('T1/CA7: duas chamadas ao mesmo tempo (regra e fila) não passam juntas do teto', async () => {
  const catalogo = catalogoFalso(undefined, { atraso: 20 });
  const { inativos } = montar({ catalogo });
  for (let i = 1; i <= 6; i++) inativos.marcar({ chave: mlb(i), titulo: '', origem: i % 2 ? 'regra' : 'fila' });
  await inativos.remover([1, 2, 3, 4].map(mlb));
  const [a, b] = await Promise.all([inativos.remover([mlb(5)]), inativos.remover([mlb(6)])]);
  assert.equal(catalogo.pedidos.length, 5, 'a 6ª ficou no teto');
  assert.deepEqual([a.removidas.length, b.removidas.length, a.teto, b.teto], [1, 0, false, true]);
});

test('T1: banco fechado ou quebrado: marcar e bloqueado devolvem false e remover não lança', async () => {
  const { db, catalogo, inativos } = montar();
  inativos.marcar({ chave: mlb(1), titulo: '', origem: 'regra' });
  db.close();
  assert.equal(inativos.marcar({ chave: mlb(2), titulo: '', origem: 'regra' }), false);
  assert.equal(inativos.bloqueado(mlb(1)), false);
  assert.deepEqual(await inativos.remover([mlb(1)]), { removidas: [], ausentes: [], incerta: null, falha: 'erro_interno', teto: false, avisarTeto: false });
  assert.deepEqual(catalogo.pedidos, []);
});
