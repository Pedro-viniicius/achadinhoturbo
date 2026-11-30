# Plano técnico: anúncio pausado no Mercado Livre é descartado, sai do Etiqueta e não volta
- Brief: sem brief; pedido do lead em 11/11/2026, com as palavras do dono ("não quero que vá para revisão... descarte de imediato e envie outro produto no lugar e apague do banco da etiqueta")
- Data: 2026-11-11 (emendado na rodada 2, no mesmo dia)
- Projetos: Achadinho Turbo (este) e Etiqueta (`~/Documentos/saas/etiqueta`, `CLAUDE.md` próprio)
- Situação: **aprovado pelo dono em 11/11/2026** (abordagem A, bloqueio de 7 dias, Etiqueta primeiro). Lado do Etiqueta (E1, E2) implementado em `etiqueta-wt-inativo`, aprovado pelo `seguranca`.

## Emenda de 11/11/2026 (rodada 2)
- **Base do Turbo:** a E2 fechou em `41304da`. O trabalho segue no worktree `/home/ufla/Documentos/saas/achadinho_turbo-wt-pausado`, ramo `feature/produto-pausado`. Todas as referências `arquivo:linha` abaixo foram conferidas de novo nesse HEAD.
  - Os nomes continuam os mesmos.
  - Mudaram as linhas de `linkMlFalhou`, do laço, de `criarEscolha.proxima`, de `fraseFiltradas`, de `exec.filtradas`, de `createEnvios`, de `fonteCatalogo`, de `fecharAtual`, de `logarUmaVez`, de `TETO_REPOSICAO`, dos trechos de `envios.js`, de `MOTIVOS_VERIFICADOR`/`OfertaDescartada` e do `gerarLink` da extensão.
- **Contrato real do Etiqueta** (`etiqueta-wt-inativo/docs/produto/referencias/api-ofertas.md:357-396`): bate com o plano. O T2 só ganhou o detalhe dos dois 404, do 400 e do 405 `Allow: GET`.
- **Teto de remoções:** novo CA7, decisão 5. São 5 remoções por 24 h (janela deslizante), contadas na própria tabela.
  - Passado o teto, a oferta não sai do Etiqueta, mas o bloqueio no Turbo continua valendo.
  - O Histórico ganha um `aviso`, no máximo um por 24 h.
- **Registro das remoções:** novo CA8, decisão 6. `anuncios_inativos` passa a guardar `titulo`, `origem`, `remocao` e `removido_em`, por 90 dias (não apaga mais no vencimento do bloqueio).
  - Cada remoção feita gera uma linha `info` no Histórico com o código `MLB…` e o título.
  - O log do Etiqueta continua sem o código.
- **Etapas que mudaram:**
  - T1: esquema, teto e retenção;
  - T2: mapeamento das respostas;
  - T4 e T5: linhas do Histórico e teto;
  - T7 e T8: textos e `FATOS`;
  - E1 e E2: feitas.

## Fato que muda o tamanho do pedido
A **entrega 2 do Rodar sozinho** já faz CA1 a CA3. A recusa definitiva é descartada sem passar pela revisão, e a vaga é reposta.
- **Base:** `feature/produto-pausado`, criado a partir de `41304da`, a E2 fechada.
- **E3:** começa depois deste ramo. Ela também mexe em `src/scheduler.js`.
- **Não implemente sobre a `main`.**

## Objetivo e critérios de aceite
O anúncio que o Mercado Livre recusa por não estar ativo é descartado sem passar pela revisão, e a vaga dele passa para outra oferta. Ele sai do catálogo do Etiqueta e fica fora da escolha das regras.

- **CA1:** a recusa por anúncio não ativo é reconhecida à parte das falhas passageiras. Na E2, isso é `RECUSAS_DEFINITIVAS` → `classe:'recusa'`, causa `anuncio_inativo`. Extensão desligada, timeout, limite e etiqueta sem permissão seguem os caminhos de hoje.
- **CA2:** a oferta não vai à revisão. Fica `descartado` com `descartado_por: 'recusada_ml'`. O Histórico mostra: `Descartada: o Mercado Livre recusou gerar o link (o anúncio está pausado ou inativo). Ela fica 7 dias fora da escolha de todas as regras.` O texto cru em inglês não aparece.
- **CA3:** na mesma execução, a vaga é reposta. O teto vem da E2: até `want × (1 + TETO_REPOSICAO)` escolhidas (`TETO_REPOSICAO = 3`, `src/scheduler.js:71`) e até `ORCAMENTO_FALHAS_S = 120` s (`:79`).
- **CA4:** o Turbo bloqueia a chave `MLB…` por `BLOQUEIO_INATIVO_DIAS = 7`, em todas as regras e nas fontes antigas, e pede ao Etiqueta que apague a oferta (`POST /api/v1/ml/<MLB>/anuncio-inativo`).
  - Se o Etiqueta estiver fora do ar, desligado ou sem a rota, o envio não trava nem cai: prazo de 5 s, a chamada nunca lança exceção e para na primeira falha da execução. O bloqueio continua valendo.
  - Não há fila de novas tentativas: a próxima recusa, depois de o bloqueio vencer, refaz o pedido.
- **CA5:** a tabela "CA5 por caminho", abaixo, diz o que muda em cada caminho.
- **CA6:** a documentação acompanha a mudança nos dois projetos (E2, T7, T8).
- **CA7 (teto):** o Turbo pede no máximo `TETO_REMOCOES_24H = 5` remoções bem-sucedidas a cada 24 h, numa janela deslizante e somando todos os caminhos.
  - Passado o teto, nada é pedido ao Etiqueta. A chave fica bloqueada por 7 dias como sempre, com `remocao='teto'`.
  - O Histórico ganha um `aviso` (nunca `erro`), no máximo uma vez a cada 24 h.
  - O contador sobrevive a um reinício.
- **CA8 (registro):** cada chave recusada fica em `anuncios_inativos` por `RETENCAO_INATIVOS_DIAS = 90` contados da última recusa, com código, título, origem, resultado da remoção e hora.
  - Cada remoção feita gera uma linha `info` no Histórico com o título e o código.
  - Nenhum dado pessoal é gravado.

## Contexto atual (HEAD `41304da`, worktree `achadinho_turbo-wt-pausado`)
- **Origem do texto:**
  - A extensão manda `u.error?.message` com `tipo:'recusa'` (`extension/background.js:266-278`). Não vem código nem status estruturado (**não verificado** se a Central manda mais campos).
  - O servidor classifica pelo texto: `RECUSAS_DEFINITIVAS` (`src/links.js:95-97`, `/must be active|status:\s*(paused|closed|inactive)/i`), `classificarFalhaLink` (`:153`) e `ErroLinkML` (`:128`).
- **Status do ML que contam como "não ativo":**
  - Pela documentação de sincronização de publicações do ML, só `active` gera link. Os demais são `paused`, `closed`, `under_review`, `inactive` e `payment_required`; `not_yet_active` não foi verificado.
  - A frase `must be active` pega todos eles. No banco do dono, só `paused` foi visto.
- **Regra, recusa:** `linkMlFalhou`, `src/scheduler.js:974-990`.
  - No Catálogo, grava `registrar(..., 'descartado', [], { descartadoPor: 'recusada_ml' })`.
  - Na fonte antiga, chama `pausar` por 6 h.
  - Nos dois casos, `descartar()` (`:936`) → `faltou()` (`:928`), e a vaga é reposta no laço `:993-998`.
- **Bloqueio por regra e escolha:**
  - `catalogoItens.tratada` (`src/catalogo-itens.js:237-248`): o item `descartado` barra a oferta para sempre naquela regra.
  - `criarEscolha` (`src/scheduler.js:688`) e `proxima` (`:727`) filtram por `pausada`: no Catálogo em `:735`, nas fontes antigas em `:754-755`.
  - A frase "Antes da escolha" vem de `fraseFiltradas` (`:135-146`) e de `exec.filtradas` (`:571`).
  - `logarUmaVez` está em `:321`.
- **Fila:**
  - A falha do link vira `link de afiliado não gerado: …` (`src/envios.js:1348`, `:1386`) e uma linha `erro` por grupo (`:1544-1550`).
  - O trilho da oferta barrada já existe: `OfertaDescartada` → `aviso` e `resultado.descartado` (`:1531-1543`).
  - `OfertaDescartada` só aceita chaves de `MOTIVOS_VERIFICADOR` (`src/verificador.js:95-102`, `:184-193`).
  - `liberarFalhos` (`src/catalogo-itens.js:302-324`) devolve à revisão; o agendador o chama em `liberarFalhosDoCatalogo` (`src/scheduler.js:1370`).
- **Cliente do Etiqueta:** `src/catalogo.js`.
  - Modelo: `confirmarPreco` (`:667`), `naFila` (`:498`), `TIMEOUT_PADRAO` (`:95`) e `RE_ML = /^MLB(\d{6,20})$/` (`:275`).
  - `createEnvios` é criado em `src/scheduler.js:245`; `fonteCatalogo`, em `:376`; `fecharAtual()` depois do laço, em `:1214`.
  - `offerKey` está em `src/ml.js:24`.
- **Log do Turbo:** guarda cerca de 5.000 linhas (`src/db.js:421`). Por isso o Histórico sozinho não serve de registro durável (CA8).
- **Etiqueta, `etiqueta-wt-inativo` (feito):** rota, `excluir_item` e `remover_anuncio_inativo` em `servidor.py`; contrato em `docs/produto/referencias/api-ofertas.md:357-396`. A reinserção só acontece por `ColetaML.coletar`, como descrito na rodada 1.

## Abordagens consideradas (como apagar no Etiqueta)
| Abordagem | Prós | Contras | Risco |
|---|---|---|---|
| A. Rota v1 `POST /api/v1/ml/<MLB>/anuncio-inativo`, com token, que apaga a linha | Contrato, token e log sem o código | Mexe nos dois projetos | Baixo |
| B. Reusar `DELETE /api/items/<id>` | Sem mudança no Etiqueta | Fora do contrato, sem token | A rota muda sem aviso |
| C. Marcar como indisponível | Reversível | Filtro em 4 lugares | Médio |
| D. Gravar no `achadinhos.db` | Nenhuma | O arquivo é de outro processo | Alto |

A **A** foi aprovada pelo dono.

## Decisão
1. **Etiqueta (feito):** contrato em `api-ofertas.md:357-396`.
   - 200 `{"versao":1,"resultado":"removido"}`.
   - 404 `oferta do Mercado Livre não encontrada` quando o item não existe, ou `rota não encontrada` com código fora de `MLB[0-9]{6,20}`.
   - 400 com corpo; 401, 403 e 503 como o resto da v1.
   - O Etiqueta antigo responde 405 `Allow: GET`.
2. **Turbo, bloqueio:**
   - `marcar({ chave, titulo, origem })` grava ou atualiza a linha com `ate = agora + 7 d`.
   - `bloqueado(chave)` olha `ate > agora`.
   - A escolha pula a chave bloqueada nas duas fontes. No Catálogo, a candidata entra em `exec.recusadas` e conta em `exec.filtradas.inativos`, que gera o trecho "N com o anúncio pausado no Mercado Livre".
   - `tratada` deixa de barrar o item `descartado` com `recusada_ml`: o prazo de 7 dias vale também na regra que viu a recusa.
3. **Turbo, remoção:**
   - `catalogo.removerAnuncio(mlb)` devolve `removido | ausente | { falha }`, sempre com `TIMEOUT_REMOCAO = 5000` e via `naFila`.
   - `inativos.remover(chaves)` passa por cada chave, uma de cada vez, depois do laço de envio (`src/scheduler.js:1214`) ou do `finalizar` da fila. Antes de cada chave, confere o teto (decisão 5). Na primeira falha, para. Grava `remocao` e `removido_em`.
4. **Fila:**
   - O `ErroLinkML` com `classe:'recusa'` vindo de `linksPorGrupo` (`src/envios.js:1386`) vira `OfertaDescartada('recusada_ml', <frase do CA2>)`.
   - `runEnvio`, com `descartado === 'recusada_ml'`, chama `marcar` com a chave de `offerKey(p.url)` e o título de `p.offer.title`, e em seguida `remover`.
   - `liberarFalhos` põe em `descartado` (`recusada_ml`) o item aprovado cujo envio foi descartado por esse motivo, em vez de devolvê-lo à revisão.
5. **Teto (CA7):** `TETO_REMOCOES_24H = 5`, contado com `SELECT COUNT(*) … WHERE remocao='removido' AND removido_em > agora − 24 h`. Ou seja, o contador mora na tabela e sobrevive a reinícios.
   - **Por que 5 por dia:** o volume real foi de 3 produtos em vários dias. Um erro de classificação (o ML muda o texto e a lista casa com tudo) apagaria no máximo 5 `meli.la` por dia antes de alguém ver o aviso.
   - **Sem teto por execução:** uma execução já fica limitada pelo teto diário e pelas `want × 4` escolhidas.
   - **Quando estoura:**
     - nada é pedido ao Etiqueta, e a linha fica com `remocao='teto'`;
     - o bloqueio de 7 dias continua, porque é reversível (é só apagar a linha);
     - o Histórico recebe um `aviso` `Catálogo do Etiqueta: já tirei 5 ofertas do catálogo nas últimas 24 h, o limite. As próximas recusadas ficam só fora da escolha por 7 dias e continuam no Etiqueta. Se forem muitas seguidas, a resposta do Mercado Livre pode ter mudado: confira o Histórico.`;
     - esse aviso sai no máximo uma vez a cada 24 h, por todos os caminhos. A marca fica na memória do módulo (`avisoTetoEm`), e um reinício pode repetir o aviso uma vez.
   - A oferta barrada pelo teto não é removida depois: a próxima recusa, depois de os 7 dias vencerem, tenta de novo.
6. **Registro (CA8):** a linha de `anuncios_inativos` guarda `chave`, `titulo` (uma linha só, ≤ 200 caracteres), `origem` (`regra|fila`), `visto_em`, `ate`, `remocao` (`removido|ausente|falha|teto|NULL`) e `removido_em`.
   - **Limpeza:** `marcar` apaga só as linhas com `visto_em` de mais de 90 dias **e** já fora do bloqueio.
   - **Por que 90 dias:** a rotação de backups do Etiqueta guarda só os 14 `auto-*` mais novos. Com o código e o título, o dono acha o produto na busca do ML, coleta de novo e roda `afiliar()`, sem depender de backup.
   - **No Histórico:** cada `removido` gera uma linha `info`, com `offer_title` = título e a mensagem `Saiu do catálogo do Etiqueta: MLB1234567 (o anúncio está pausado ou inativo no Mercado Livre).`
   - A falha gera um `aviso`, no máximo um por hora (`logarUmaVez`), com a causa (`o Etiqueta não respondeu` e similares, ou `o Etiqueta precisa ser atualizado para apagar ofertas` no 405).
   - `ausente` não gera linha.
   - **Sem tela nova:** a lista dos últimos 90 dias sai por leitura do banco, feita pelo lead (pergunta P1).

### CA5 por caminho
| Caminho | Hoje (E2) | Muda |
|---|---|---|
| Regra, Catálogo | descarta, sem revisão; vaga reposta | + bloqueio de 7 d em todas as regras + remoção (com teto e registro) |
| Regra, fonte antiga | 6 h fora daquela regra | + bloqueio + remoção (`ausente` é o caso comum) |
| Disparo manual e agendado | `erro` por grupo, com o texto em inglês, e aviso por WhatsApp | `aviso` com a frase do CA2 + bloqueio + remoção. A vaga não é reposta |
| "Enviar" do Catálogo | volta à revisão | `descartado` (`recusada_ml`) + bloqueio + remoção |
| Remetente | resposta genérica ao sócio (`src/remetentes.js:210`) | só a linha do painel muda |
| Espelho, mensagem, enquete | não pedem link do ML | nada |

## Esquema e contratos
- **`src/db.js`:** a tabela nasce já com as colunas novas, porque a T1 ainda não foi implementada e não há migração de uma versão anterior. Só aditiva:

  ```sql
  CREATE TABLE IF NOT EXISTS anuncios_inativos (
    chave TEXT PRIMARY KEY,
    titulo TEXT NOT NULL DEFAULT '',
    origem TEXT NOT NULL CHECK (origem IN ('regra','fila')),
    visto_em INTEGER NOT NULL,
    ate INTEGER NOT NULL,
    remocao TEXT CHECK (remocao IN ('removido','ausente','falha','teto')),
    removido_em INTEGER);
  CREATE INDEX IF NOT EXISTS idx_inativos_remocao ON anuncios_inativos (remocao, removido_em);
  ```

  - O módulo aceita em `chave` só `^MLB\d{6,20}$`.
- **`src/anuncios-inativos.js`:**
  - Constantes: `BLOQUEIO_INATIVO_DIAS = 7`, `TETO_REMOCOES_24H = 5` e `RETENCAO_INATIVOS_DIAS = 90`.
  - `createAnunciosInativos({ db, catalogo = null, agora = Date.now })` devolve:
    - `marcar({ chave, titulo, origem }) → bool`;
    - `bloqueado(chave) → bool`;
    - `async remover(chaves) → { removidas: [{ chave, titulo }], ausentes, falha: causa|null, teto: bool, avisarTeto: bool }`, que nunca lança.
- **`src/catalogo.js`:** `removerAnuncio(mlb)`.
  - Chave fora de `RE_ML`: devolve `{ falha:'nao_encontrado' }` sem pedido nenhum.
  - Mapa das respostas:

    | Resposta do Etiqueta | Resultado no Turbo |
    |---|---|
    | 200 `resultado:'removido'` | `removido` |
    | 404 (qualquer frase; o Turbo nunca manda código fora do formato) | `ausente` |
    | 401 | `token_recusado` |
    | 503 | `desligada` |
    | 405 | `etiqueta_antigo` |
    | 5xx, rede ou tempo esgotado | `fora_do_ar` |
    | 3xx, 400, 403 ou JSON fora do contrato | `resposta_inesperada` |
    | sem endereço ou sem token | `nao_configurada` |

- **`src/verificador.js`:** `MOTIVOS_VERIFICADOR.recusada_ml = 'Descartada: o Mercado Livre recusou gerar o link'`.
- **`src/envios.js`:** `createEnvios({ …, inativos = null })`.
- **Compatibilidade:** se o Etiqueta for antigo, o 405 vira `etiqueta_antigo`. O bloqueio e o registro (`remocao='falha'`) valem do mesmo jeito.

## Etapas
Ordem de implantação:
1. Etiqueta: merge de `etiqueta-wt-inativo`; o dono reinicia o `servidor.py`.
2. Turbo.

Nunca trabalhe nos diretórios vivos.

| # | Etapa | Arquivos | Verificação | Responsável | Grupo | Sensível | CAs |
|---|---|---|---|---|---|---|---|
| E1 | **Feita** (`etiqueta-wt-inativo`, aprovada pelo `seguranca`): rota, `excluir_item`, testes | `servidor.py`, `testes/test_anuncio_inativo*.py` | `python3 verificar.py` | dev | E-A | sim | 4 |
| E2 | **Feita:** contrato e docs do Etiqueta | `docs/produto/referencias/api-ofertas.md`, `CLAUDE.md`, `README.md` | `python3 verificar.py` | dev | E-B | não | 6 |
| T1 | Tabela com as colunas da decisão 6 e o índice; `src/anuncios-inativos.js` (`marcar` com upsert e limpeza de 90 d, `bloqueado`, `remover` com teto de 5 em 24 h contado na tabela, parada na primeira falha, gravação de `remocao`/`removido_em`, `avisarTeto` uma vez por 24 h). Testes com relógio falso: chave inválida recusada; 6ª remoção em 24 h vira `teto` sem pedido e a chave segue bloqueada; a janela desliza; o teto é igual depois de recriar o módulo sobre o mesmo banco; a linha removida sobrevive ao fim do bloqueio e some aos 90 d; título com quebra de linha vira uma linha só | `src/db.js`, `src/anuncios-inativos.js` (novo), `test/anuncios-inativos.test.js` (novo) | `node --disable-warning=ExperimentalWarning --test test/anuncios-inativos.test.js test/base.test.js` | dev | T-1 | sim (migração aditiva, teto) | 4, 7, 8 |
| T2 | `removerAnuncio(mlb)` com o mapa de respostas acima: fetch falso para 200, os dois 404, 400, 401, 403, 405, 503, 5xx, 3xx, rede, tempo esgotado e JSON fora do contrato; o token nunca aparece no resultado; código fora de `RE_ML` não faz pedido; sem corpo, `redirect:'error'` | `src/catalogo.js`, `test/catalogo.test.js` | idem com `test/catalogo.test.js` | dev | T-1 | sim (rota de escrita com token) | 4 |
| T3 | `MOTIVOS_VERIFICADOR.recusada_ml`; atualizar `TEXTO_PERMITIDO` e as listas fixadas | `src/verificador.js`, `test/verificador.test.js` | idem com `test/verificador.test.js` | dev | T-1 | não | 2, 5 |
| T4 | Agendador: cria `inativos` e o passa a `createEnvios`; bloqueio na escolha (`:735` e `:754-755`), `filtradas.inativos` em `fraseFiltradas`; em `linkMlFalhou`, `marcar` com `origem:'regra'` e o título, mais a frase do CA2; `remover` depois do laço (`:1214`); uma linha `info` por removida (com o código), `aviso` de falha (`logarUmaVez`) e `aviso` do teto. Testes: recusa → descarta, repõe e sai outra (CA3); a chave fica fora em **outra** regra; Etiqueta fora do ar → o envio sai igual; 405 → `etiqueta_antigo`; 6 recusas em 24 h → 5 pedidos e 1 aviso de teto; nenhuma linha `erro` | `src/scheduler.js`, `test/anuncio-inativo-regras.test.js` (novo), `test/ml-recupera.test.js` (frase do CA2) | `npm test` | dev | T-2 | sim (agendador, rota de escrita) | 1–5, 7, 8 |
| T5 | Fila: `ErroLinkML` recusa → `OfertaDescartada('recusada_ml')`; `runEnvio` faz `marcar` (`origem:'fila'`) e `remover` depois do `finalizar`, com as mesmas linhas de Histórico (`logDe`). Testes: manual e agendado com recusa dão `aviso` sem `erro`, `resultado.descartado`, linha gravada e remoção pedida; com o teto cheio, nenhum pedido; falha passageira continua `erro` | `src/envios.js`, `test/anuncio-inativo-fila.test.js` (novo) | idem com o arquivo novo e `test/envios.test.js` | dev | T-2 | sim (rota de escrita, teto) | 5, 7, 8 |
| T6 | `liberarFalhos` descarta, em vez de devolver à revisão, o aprovado com `descartado:'recusada_ml'`; `tratada` ignora o `descartado` de `recusada_ml` | `src/catalogo-itens.js`, `test/catalogo-itens.test.js` | idem com `test/catalogo-itens.test.js` | dev | T-2 | não | 4, 5 |
| T7 | Docs do Turbo: `README.md` (parágrafo da recusa, ~linha 315); `cap-referencia.js` (`:187`, `:224`, mais as linhas novas: "Saiu do catálogo do Etiqueta…", o aviso de falha e o do teto, e o trecho "Antes da escolha"); `cap-amazon-revisao.js:154`; `cap-disparos.js` (Descartada no Disparo manual); como desfazer (código e título no Histórico → buscar no ML, coletar de novo e `afiliar()`, ou backup do Etiqueta); `TIPS`/`LEIA_MAIS` se citarem a recusa (`rg -n "pausado ou inativo" public`) | `README.md`, `public/ajuda.js`, `public/docs/cap-referencia.js`, `public/docs/cap-amazon-revisao.js`, `public/docs/cap-disparos.js` | `npm test` | designer | T-3 | não | 6 |
| T8 | `FATOS`: 7 (`BLOQUEIO_INATIVO_DIAS`), 5 (`TETO_REMOCOES_24H`) e 90 (`RETENCAO_INATIVOS_DIAS`), quando os Docs citarem; frases novas | `test/docs.test.js` | idem com `test/docs.test.js` e depois `npm test` | dev | T-4 | não | 6, 7, 8 |

- Os grupos rodam na ordem T-1 → T-2 → T-3 → T-4.
- No T-2, as etapas T4, T5 e T6 não compartilham arquivo.
- A T4 usa a assinatura de `createEnvios` da T5 (contrato acima) e o `envios` real no teste.

## Pontos para o seguranca
- **E1 (feito):** aprovado, sem bloqueio.
- **T2:**
  - o token existe só dentro da função;
  - a URL só é montada com chave que passou em `RE_ML`;
  - sem corpo, `redirect:'error'`, corpo de resposta limitado, prazo de 5 s;
  - nunca lança exceção.
- **T1, T4 e T5 (pontos da rodada 1 do `seguranca`):**
  - o teto de 5 por 24 h fica na tabela (sobrevive a reinício) e soma todos os caminhos;
  - passado o teto, nada é pedido e só o bloqueio reversível vale;
  - o registro de 90 dias guarda código e título, sem dado de pessoa;
  - só `classe:'recusa'` de `RECUSAS_DEFINITIVAS` dispara remoção;
  - recusa desconhecida continua como falha da oferta.
- **Informativo:** `DELETE /api/items/<id>` do Etiqueta já apaga sem token para processo local sem `Origin`. Fora do escopo.

## Riscos e como reverter
1. **Classificação larga apaga oferta boa.** No máximo 5 por 24 h (CA7). O código e o título ficam 90 dias em `anuncios_inativos` e no Histórico. Para desfazer:
   - buscar no ML, `ColetaML.coletar` e `afiliar()`;
   - ou restaurar `backups/auto-*.db` do Etiqueta.

   Para liberar a escolha, basta apagar a linha da chave (feito pelo lead).
2. **Migração do Turbo:** tabela e índice novos, sem `ALTER`. Para reverter, tire o código; a tabela fica sem efeito. Se um dia for preciso apagá-la, isso vai numa migração separada, que aborta se houver linhas.
3. **Rota do Etiqueta:** para reverter, desfaça o commit e reinicie. O Turbo passa a ver 405 e continua bloqueando e registrando.
4. **Remoção que trava a execução:** prazo de 5 s e parada na primeira falha, sempre depois dos envios.
5. **O produto volta ativo:** depois de 7 dias, ele volta à escolha. Se o ML recusar de novo, o pedido de remoção se repete (respeitando o teto).
6. **Ordem:** este ramo nasce de `41304da`. A E3 começa depois dele. `filtradas.inativos` não entra no `esperou` da E3.

## Perguntas em aberto e premissas adotadas
- **D1 a D4:** aprovadas pelo dono em 11/11/2026 (rota A apagando a linha; nada a mais para as que já estão na revisão; 7 dias em todas as regras; Etiqueta primeiro).
- **P1, para o dono e não bloqueante:** ele quer uma lista "Saíram do Etiqueta" no painel, com os 90 dias do registro? Recomendo deixar para depois. O Histórico já mostra cada remoção enquanto o log a guardar, e o lead consulta a tabela quando for preciso.
- **P2, não bloqueante:** 5 por 24 h é o teto recomendado. Mudar é trocar uma constante, que também está nos `FATOS`.
- **Premissas:**
  - o Disparo manual também bloqueia e remove;
  - a resposta ao remetente não muda;
  - não há sonda de status no ML;
  - o aviso do teto pode se repetir uma vez depois de um reinício.
- **Linhas de base:**
  - **Turbo:** medir no HEAD `41304da`, no `achadinho_turbo-wt-pausado`, antes de delegar.
  - **Etiqueta:** `python3 verificar.py` no `etiqueta-wt-inativo`, já medido pelo lead na implementação da E1.

## ADR
**ADR-016: anúncio inativo no ML apaga a oferta no Etiqueta por rota v1 e bloqueia a chave no Turbo por 7 dias.**
- **Contexto:** a recusa "must be active" é definitiva enquanto o anúncio estiver fora do ar. O produto voltava pelo catálogo e por outras regras.
- **Decisão:**
  - no Etiqueta, rota autenticada `POST /api/v1/ml/<MLB>/anuncio-inativo`, que apaga a linha;
  - no Turbo, tabela `anuncios_inativos` com bloqueio de 7 dias, consultada na escolha de todas as regras;
  - teto de 5 remoções a cada 24 h, contado na tabela;
  - registro de 90 dias com código e título;
  - sem fila de novas tentativas.
- **Consequências:**
  - a v1 do Etiqueta passa a ter uma rota que apaga;
  - o `meli.la` se perde (volta com `afiliar()`);
  - o Etiqueta fora do ar só adia a remoção;
  - um erro de classificação apaga no máximo 5 ofertas por dia, todas registradas.
- **Alternativas rejeitadas:**
  - `DELETE /api/items/<id>`;
  - marcar como indisponível;
  - gravar no banco do Etiqueta;
  - teto só em memória (zera ao reiniciar).

Fontes externas: [Sincronização de publicações, Mercado Livre](https://developers.mercadolivre.com.br/produto-sincronizacao-de-publicacoes).
