// Anúncio pausado ou inativo no Mercado Livre (plano produto-pausado-descarta, ADR-016): quando a Central de Afiliados
// recusa gerar o link porque o anúncio não está ativo, a chave MLB… fica fora da escolha de TODAS as regras por
// BLOQUEIO_INATIVO_DIAS e o Turbo pede ao Etiqueta que apague a oferta do catálogo dele.
//
// Contrato do módulo:
//
// - createAnunciosInativos({ db, catalogo = null, agora = Date.now }) → { marcar, bloqueado, remover }
//   - catalogo: o cliente do Etiqueta (src/catalogo.js); só `removerAnuncio(mlb)` é usado. Sem ele (ou com a causa
//     `nao_configurada`), remover() para na primeira chave em silêncio, sem rede: nem falha, nem linha no Histórico.
//   - marcar({ chave, titulo, origem }) → bool. Grava ou atualiza a linha da chave: visto_em = agora, ate = agora +
//     BLOQUEIO_INATIVO_DIAS. O título vira uma linha só (até 200 caracteres; vazio mantém o anterior). origem: regra|fila.
//     O resultado de uma remoção anterior (remocao, removido_em) fica como está: a remoção só muda em remover().
//     Chave fora de ^MLB\d{6,20}$, origem desconhecida ou erro do banco → false, sem gravar.
//   - Limpeza do registro: apaga as linhas vistas há mais de RETENCAO_INATIVOS_DIAS que já saíram do bloqueio. Roda no
//     marcar, no começo de cada remover e, no máximo uma vez por hora, no bloqueado (que as regras chamam a cada
//     execução): o registro some aos 90 dias mesmo sem recusa nova.
//   - bloqueado(chave) → bool: há linha da chave com ate > agora. Nunca lança.
//   - remover(chaves) → { removidas: [{ chave, titulo }], ausentes: [chave], incerta: { chave, titulo }|null,
//     falha: causa|null, teto: bool, avisarTeto: bool }. Nunca lança. Passa pelas chaves marcadas (sem repetir; a não
//     marcada ou fora do formato é ignorada, sem pedido), uma de cada vez, e grava remocao e removido_em de cada uma:
//     - removida há menos de 24 h: nada é pedido (o Etiqueta já não a tem) e ela vai em `ausentes`, sem mudar a linha;
//     - teto: se já houve TETO_REMOCOES_24H remoções 'removido' ou 'incerto' nas últimas 24 h (janela deslizante,
//       contadas na tabela, por todos os caminhos), nada é pedido e a linha fica 'teto'; `avisarTeto` é true no máximo
//       uma vez a cada 24 h por instância (um reinício pode repetir o aviso uma vez);
//     - catalogo.removerAnuncio: 'removido' e 'ausente' gravam o resultado; a causa `talvez_removido` (o prazo acabou
//       com o pedido já enviado: o Etiqueta pode ter apagado) grava 'incerto', vai em `incerta` e para; a causa
//       `nao_configurada` (sem Etiqueta) não grava resultado nem falha e para; outra falha grava 'falha' e para (as
//       chaves seguintes ficam sem pedido). `falha` é a causa do catálogo (fora_do_ar, etiqueta_antigo…).
//     - o registro de quem já saiu do Etiqueta ('removido' ou 'incerto') não é trocado por um resultado que não seja
//       outra remoção ('ausente', 'teto', 'falha' ou sem Etiqueta): o registro de 90 dias continua dizendo que saiu.
//     As chamadas de remover() da mesma instância rodam uma de cada vez, para o teto valer entre a regra e a fila.
// - O bloqueio continua valendo em qualquer resultado da remoção (é reversível: basta apagar a linha).
// - Nenhum dado pessoal: só o código do anúncio, o título da oferta, a origem e as horas.

import { tituloDeUmaLinha } from './titulo.js';

export const BLOQUEIO_INATIVO_DIAS = 7;
export const TETO_REMOCOES_24H = 5;
export const RETENCAO_INATIVOS_DIAS = 90;
/** Chave aceita na tabela: a do ML (offerKey de src/ml.js), o mesmo formato do RE_ML de src/catalogo.js. */
export const RE_CHAVE_INATIVA = /^MLB\d{6,20}$/;
export const ORIGENS_INATIVO = Object.freeze(['regra', 'fila']);

const DIA_MS = 24 * 60 * 60 * 1000;
const BLOQUEIO_MS = BLOQUEIO_INATIVO_DIAS * DIA_MS;
const RETENCAO_MS = RETENCAO_INATIVOS_DIAS * DIA_MS;
const JANELA_TETO_MS = DIA_MS;
const LIMPEZA_MS = 60 * 60 * 1000; // a limpeza pelo bloqueado(), no máximo uma vez por hora
const MAX_TITULO = 200;
// controle e separadores de linha viram espaço; formatação invisível (bidi, largura zero) some
const RE_CONTROLE = /[\p{Cc}\u2028\u2029]/gu;
const RE_FORMATACAO = /\p{Cf}/gu;
/** Resultados que dizem que a oferta saiu (ou pode ter saído) do Etiqueta: contam no teto e não são trocados por outro. */
const SAIU = Object.freeze(['removido', 'incerto']);

const chaveValida = (v) => typeof v === 'string' && RE_CHAVE_INATIVA.test(v);

/** Título numa linha só, sem caracteres de controle, até 200 caracteres; '' se vazio ou não for texto. */
export function tituloInativo(v) {
  if (typeof v !== 'string') return '';
  return tituloDeUmaLinha(v.replace(RE_CONTROLE, ' ').replace(RE_FORMATACAO, ''), MAX_TITULO) ?? '';
}

export function createAnunciosInativos({ db, catalogo = null, agora = Date.now } = {}) {
  let avisoTetoEm = null; // hora do último aviso do teto (memória: um reinício pode repetir o aviso uma vez)
  let fila = Promise.resolve();
  let limpoEm = null; // hora da última limpeza (memória): o bloqueado() limpa no máximo uma vez por hora

  /** Apaga as linhas vistas há mais de 90 dias que já saíram do bloqueio. Lança o erro do banco (quem chama trata). */
  function limparVelhas(t) {
    limpoEm = t;
    db.prepare('DELETE FROM anuncios_inativos WHERE visto_em < ? AND ate <= ?').run(t - RETENCAO_MS, t);
  }

  function marcar(dados) {
    const { chave, titulo, origem } = dados ?? {};
    if (!chaveValida(chave) || !ORIGENS_INATIVO.includes(origem)) return false;
    try {
      const t = agora();
      limparVelhas(t);
      db.prepare(`INSERT INTO anuncios_inativos (chave, titulo, origem, visto_em, ate) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(chave) DO UPDATE SET
          titulo = CASE WHEN excluded.titulo <> '' THEN excluded.titulo ELSE anuncios_inativos.titulo END,
          origem = excluded.origem, visto_em = excluded.visto_em, ate = excluded.ate`)
        .run(chave, tituloInativo(titulo), origem, t, t + BLOQUEIO_MS);
      return true;
    } catch {
      return false;
    }
  }

  function bloqueado(chave) {
    if (!chaveValida(chave)) return false;
    try {
      const t = agora();
      if (limpoEm == null || Math.abs(t - limpoEm) >= LIMPEZA_MS) {
        try { limparVelhas(t); } catch { /* a limpeza fica para a próxima vez; o bloqueio é lido igual */ }
      }
      return !!db.prepare('SELECT 1 FROM anuncios_inativos WHERE chave = ? AND ate > ?').get(chave, t);
    } catch {
      return false;
    }
  }

  const removidasNa24h = (t) => db.prepare("SELECT COUNT(*) AS n FROM anuncios_inativos WHERE remocao IN ('removido', 'incerto') AND removido_em > ?")
    .get(t - JANELA_TETO_MS).n;
  /**
   * Grava o resultado (null = não pedido) da chave. O registro de quem já saiu do Etiqueta ('removido' ou 'incerto')
   * só é trocado por outra remoção: 'ausente', 'teto', 'falha' ou null depois dele não apagam o fato de que saiu.
   */
  const gravar = (chave, remocao, linha) => {
    if (SAIU.includes(linha?.remocao) && !SAIU.includes(remocao)) return;
    db.prepare('UPDATE anuncios_inativos SET remocao = ?, removido_em = ? WHERE chave = ?')
      .run(remocao, remocao == null ? null : agora(), chave);
  };

  async function removerJa(chaves) {
    const out = { removidas: [], ausentes: [], incerta: null, falha: null, teto: false, avisarTeto: false };
    try {
      const lista = [...new Set(Array.isArray(chaves) ? chaves.filter(chaveValida) : [])];
      if (lista.length) limparVelhas(agora());
      for (const chave of lista) {
        const linha = db.prepare('SELECT titulo, remocao, removido_em FROM anuncios_inativos WHERE chave = ?').get(chave);
        if (!linha) continue; // não marcada: nada a pedir
        const t = agora();
        if (linha.remocao === 'removido' && linha.removido_em > t - JANELA_TETO_MS) { out.ausentes.push(chave); continue; }
        if (removidasNa24h(t) >= TETO_REMOCOES_24H) {
          gravar(chave, 'teto', linha);
          out.teto = true;
          continue;
        }
        let r;
        try {
          r = typeof catalogo?.removerAnuncio === 'function' ? await catalogo.removerAnuncio(chave) : { resultado: 'falha', causa: 'nao_configurada' };
        } catch {
          r = { resultado: 'falha', causa: 'resposta_inesperada' };
        }
        if (r?.resultado === 'removido') {
          gravar(chave, 'removido', linha);
          out.removidas.push({ chave, titulo: linha.titulo });
        } else if (r?.resultado === 'ausente') {
          gravar(chave, 'ausente', linha);
          out.ausentes.push(chave);
        } else if (r?.resultado === 'falha' && r.causa === 'talvez_removido') {
          // o prazo acabou com o pedido já enviado: o Etiqueta pode ter apagado (conta no teto, o Histórico avisa)
          gravar(chave, 'incerto', linha);
          out.incerta = { chave, titulo: linha.titulo };
          break;
        } else if (r?.resultado === 'falha' && r.causa === 'nao_configurada') {
          gravar(chave, null, linha); // sem Etiqueta: nada foi pedido, em silêncio (o bloqueio vale igual)
          break;
        } else {
          gravar(chave, 'falha', linha);
          out.falha = typeof r?.causa === 'string' && r.causa ? r.causa : 'resposta_inesperada';
          break;
        }
      }
    } catch {
      out.falha ??= 'erro_interno'; // banco: o que já foi feito fica em `removidas`/`ausentes`
    }
    if (out.teto) {
      const t = agora();
      if (avisoTetoEm == null || t - avisoTetoEm >= JANELA_TETO_MS) { avisoTetoEm = t; out.avisarTeto = true; }
    }
    return out;
  }

  /** Uma chamada de cada vez nesta instância: conferir o teto, pedir e gravar não se cruzam com outra chamada. */
  function remover(chaves) {
    const p = fila.then(() => removerJa(chaves));
    fila = p.then(() => {}, () => {});
    return p;
  }

  return { marcar, bloqueado, remover };
}
