# Plano técnico: Listas de afiliado do Mercado Livre no painel
- Brief: sem brief; pedido do lead em 11/11/2026 ("faz o achadinhos turbo encontrar essas listas pela minha etiqueta")
- Spec: docs/produto/specs/listas-afiliado-ml.md (o designer escreve em paralelo; ver "A alinhar com a spec")
- Data: 2026-11-11
- **Base:** ramo `feature/rodar-sozinho-e2` (worktree `achadinho_turbo-wt-e2`, HEAD `4586a60`), não a `main`. A E2 reescreveu `extension/background.js` (+213 linhas), `src/links.js` (+328) e `public/conexoes.js`, e a extensão já está na 1.6.0. Partir da `main` gera conflito nos três. Abrir worktree nova a partir desse ramo (ou do mais recente que já o contenha) e medir de novo a linha de base nela. As linhas citadas abaixo são desse ramo.

## Objetivo e critérios de aceite
O painel encontra sozinho as "Listas de afiliados" da conta do Mercado Livre do dono e entrega o link `meli.la` de cada lista pública para ele usar nas mensagens aos grupos.

- CA1: a seção "Listas de afiliados" do cartão Mercado Livre, em Conexões, lista as listas de afiliado da conta logada no Chrome da extensão. Mostra nome, nº de produtos, pública ou privada, link `meli.la` (só das públicas) e a hora da última leitura. A leitura acontece só quando o Dono clica em "Atualizar"; abrir a seção mostra a última leitura gravada.
- CA2: quem lê é a extensão, com um pedido novo (`listas_ml`) na fila que ela já usa (`/api/ext/poll` → `/api/ext/result`), por `chrome.scripting.executeScript` no world MAIN, numa aba do `myaccount` aberta pela extensão e fechada no fim do pedido. Cookie e token CSRF não saem do navegador. No `myaccount` só há GET, sempre de caminhos de uma lista fixa.
- CA3a: só entram listas do tipo afiliado. Listas de produtos (WISHLIST) e Favoritos (BOOKMARK) ficam de fora, com filtro na extensão e conferência de novo no servidor.
- CA3b: os links só aparecem quando a conta da sessão é a da etiqueta. A regra está na Decisão (perfil social). Com outra conta, nenhuma lista aparece (`conta_diferente`). Se não der para conferir (`nao_conferida`), as listas aparecem sem link e com o motivo.
- CA4: nenhuma lista privada vira pública sem ação explícita. O `share` (que publica) só é chamado para lista pública, e a privacidade é conferida no detalhe da lista logo antes. A base não chama `change-privacy`, `create` nem `elements/override`. O botão "Tornar pública" da spec é a etapa 6, opcional e só com aprovação do dono.
- CA5: o dono copia o link em Conexões ou usa "Inserir link de uma lista" em "Disparar mensagem", que põe nome e link no texto. O envio sai pela fila de envios e pelo porteiro de `src/ritmo.js`, como qualquer mensagem. Envio automático de listas fica para depois.
- CA6: testes em `node:test`, sem rede real, com fixtures sintéticas das respostas do ML. Os Docs acompanham: README, `public/ajuda.js` e o capítulo do livro.

## Contexto atual
- A extensão faz quatro pedidos: `executar` em `extension/background.js:677-683`, e tipo desconhecido é recusado. O laço serial e o teto por pedido ficam em `:685-732`, o `x-recursos` em `:30` e `:694`. A Central é chamada só por POST, de dentro da aba (`chamarCentral`, `:84-99`, com CSRF do `<meta>`). `acordar` recarrega aba descartada (`:185-191`); `esperarCarregar` (`:111-117`) e `comPrazo` (`:105-109`) servem para reaproveitar. A leitura de produto (`lerProdutoML`, `:574-594`) é um fetch do service worker, sem aba.
- As funções puras da extensão são testadas por extração entre marcadores, num `vm` (`test/extensao-produto.test.js:17-21`). O `background.js` não usa console.
- A fila de pedidos (`src/links.js`): `RECURSOS_CONHECIDOS` (`:74`) e `lerRecursos` (`:78-81`). `proximoPara` (`:320-323`) só entrega `produto_ml` a quem anunciou o recurso. `ask` (`:340-358`) conta falha da Central só em `link`, `ofertas` e `produto_ml`. `submit` (`:544-570`) ramifica por tipo. A espera da Central (`portaDaCentral`, `:296-303`) vale para link e lista de ofertas. `VERSAO_EXTENSAO = '1.6.0'` (`:90`) só pinta "desatualizada" (`:254`).
- As rotas da extensão ficam em `src/server.js:198-210`; o `/api/ext/result` usa `jsonGrande`. Os módulos montam as próprias rotas com `ctx` (`:835-839`), que tem `db`, `links` e `soDono`.
- Etiquetas: tabela `tags` (`src/server.js:616-633`). Hoje nenhum código confere se a conta do Chrome é a dona da etiqueta. Há só a recusa da Central ao `createLink` (`extension/background.js:265-276`). A Shopee tem conferência de conta pelo `an_<ID>` do link longo (`src/shopee.js:119`), que serve de modelo.
- O `meli.la` de produto redireciona para a vitrine social do afiliado `/social/mp…` (`test/qa-ml-social.test.js:1-5`; `src/ml.js:145`). `resolverPorRedirecionamento` (`src/rede.js:104-150`) lê o `Location` sem visitar o destino e aceita `fetch` injetado.
- "Disparar mensagem" aceita texto livre com qualquer link (`src/envios.js:581-599`). A prévia de link é só para produto do ML (`:1185-1192`): **não verificado** se funciona com link de lista, e o padrão é sem prévia. A fila consulta `ritmo.liberado()` antes de cada envio (`src/envios.js:42-44`).
- Painel: o cartão Mercado Livre de Conexões fica em `public/conexoes.js:167-199` (seções `ml-etiquetas` e extensão, copiar por `[data-c]` em `:194`, `pintarEstadoML` em `:255`). O botão só do Dono usa `podeEquipe()` (`:187`). Disparar mensagem fica em `public/disparos.js:1139`. O harness `test/equipe-qa.test.js` roda todos os `<script>` (sem `localStorage`), e `test/qa.test.js` exige verbete em `TIPS` para cada `q('…')`.
- A versão da extensão está fixada em `test/extensao-shopee.test.js:478-479` e `test/docs.test.js:1822,1844` (manifest igual ao `VERSAO_EXTENSAO`).

## Abordagens consideradas
Onde a extensão lê o `myaccount`:

| Abordagem | Prós | Contras | Risco |
|---|---|---|---|
| A. fetch do service worker (como `produto_ml`) | sem aba, imune a descarte | a origem é `chrome-extension://`; não se sabe se a API aceita sem CSRF/Origin da página; contraria o CA2 | médio |
| **B. aba temporária no `myaccount` + executeScript MAIN** | mesmo contexto da página (cookie, CSRF), modelo já provado na Central; a aba vive menos de 1 min, então o descarte quase não pega | abre e fecha uma aba em segundo plano | baixo |
| C. reaproveitar a aba da Central (`www`) chamando o `myaccount` | nenhuma aba nova | CORS entre subdomínios (não verificado); a aba da Central é a que mais sofre descarte | alto |

Como garantir a conta da etiqueta (CA3b):

| Abordagem | Prós | Contras |
|---|---|---|
| Confiar que é "o mesmo Chrome" | zero código | não garante nada; o lead pediu garantia |
| Endpoint de etiquetas da Central | direto | endpoint desconhecido; mais um caminho de chamada na Central |
| **Perfil social pelo redirecionamento do `meli.la`** | usa só peças existentes (`requestLink`, `resolverPorRedirecionamento`); mesmo modelo da conferência `an_` da Shopee | depende da premissa P1 (Central recusa etiqueta alheia), conferida na etapa 0 |

## Decisão
1. **Pedido `listas_ml` na extensão (abordagem B).** A extensão abre `MINHA_CONTA_LISTAS` (URL da tela Favoritos → Listas, confirmada na etapa 0) com `active:false`, espera carregar, `acordar` e fecha a aba no `finally`, mesmo quando o pedido estoura o teto. Nunca navega nem reaproveita aba do dono. A função injetada `chamarMinhaConta(caminho)` só faz GET: confere `location.origin === 'https://myaccount.mercadolivre.com.br'` e confere o caminho contra a lista fixa (cópia dentro da função injetada, que não enxerga fora): `lists/all?offset=N&limit=32`, `list/details/<uuid>` e `affiliate/share/<uuid>`. Manda `X-Requested-With` e, havendo `<meta name="csrf-token">`, `x-csrf-token`/`X-XSRF-TOKEN`; usa `redirect:'manual'` (redirecionamento = sem sessão) e 15 s por chamada. Devolve `{status, texto}` com texto de até 1 MB e nunca lança.
2. **Fluxo do pedido:** pagina `lists/all` (até 4 páginas de 32) → filtra `affiliate` → para cada lista pública fora de `conhecidos` (até 20 por pedido): confere `pedido.encerrado`, faz GET do detalhe e, se o detalhe disser pública e afiliado, chama `share` e aceita só `^https://meli\.la/[A-Za-z0-9_-]{3,40}$`. Com `amostra:true`, tira até 3 `MLB…` dos detalhes já lidos (ou do detalhe da primeira lista de afiliado, só leitura). O `share` nunca é chamado sem um detalhe "pública" lido no mesmo pedido (CA4).
3. **Fila (`src/links.js`):** recurso novo `listas_ml`, entregue só a quem o anunciou. `requestListas` não passa pela espera da Central e falha dele não conta para ela (é outro domínio, e o pedido é manual). Extensão sem o recurso → erro "atualize a extensão" na hora, sem pedido.
4. **Conta (CA3b): perfil social.** O link de lista redireciona para `/social/<perfil>/lists/<id>`. O perfil da etiqueta sai de um `meli.la` de produto gerado pela Central com a etiqueta (`links.requestLink` com uma das `amostras`), cujo `Location` é `/social/<perfil>?…matt_word=<etiqueta>`. O link só aparece se o perfil da lista for igual ao da etiqueta, o `matt_word` for igual à etiqueta e o `<id>` do redirecionamento for o da lista. O perfil da etiqueta fica gravado (não muda), então a sonda roda uma vez por etiqueta. A resolução usa `resolverPorRedirecionamento` só no `meli.la` público, sem sessão.
5. **Guarda em `settings`, sem tabela nova:** `ml_listas` (última leitura) e `ml_perfis_etiqueta`. São 15 listas, leitura manual, e não há consulta por coluna, então não há migração.
6. **Tela, como na spec:** seção `ml-listas` no cartão Mercado Livre de Conexões e o seletor "Inserir link de uma lista" em Disparar mensagem, que só lê o `GET` gravado. Diferença da spec: **não lê sozinha ao abrir a seção**. Cada leitura abre uma aba no Chrome do dono e o dono abre Conexões o tempo todo para ver a extensão, então só lê no "Atualizar". "Atualizar" é só do Dono (usa a sessão do ML dele); ver, copiar e inserir valem para o Operador também.
7. **Versão:** o manifest sobe para 1.7.0 e `VERSAO_EXTENSAO` fica em 1.6.0, porque o servidor só exige 1.6.0 para a Central e as listas são detectadas pelo recurso. Subir os dois pintaria "desatualizada" e mexeria em uns 6 testes da E2 sem ganho.

Excesso de engenharia evitado: sem tabela, sem fila assíncrona com polling (o POST espera até ~2 min, dentro do `requestTimeout` padrão do Node, **não verificado** neste servidor), sem cooldown (há trava de um por vez), sem imagens (sem mudar a CSP). Publicar pelo painel fica na etapa 6, opcional.

## Esquema e contratos
- **Pedido à extensão:** `{ id, type:'listas_ml', conhecidos: string[≤100 uuid], amostra: boolean }`.
- **Resposta (`/api/ext/result`):** `{ id, ok:true, data:{ listas:[{ id, nome, produtos, tipo:'affiliate', publica, link }], amostras:['MLB123…'] } }`. `link` é `null` ou `meli.la` e só vem com `publica:true`. Os nomes dos campos são os da spec. No erro: `{ id, ok:false, error, tipo }`, com `tipo` `sessao` (vira o estado `deslogado` da spec), `aba`, `sem_resposta` ou `formato` e frase fixa.
- **`src/links.js`:** `PRAZO_LISTAS_MS = 90000`; `requestListas({ conhecidos, amostra, timeoutMs })` → `{ data }`, ou rejeita `Error` com `.codigo` igual a `desconectada`, `antiga`, `tempo` ou `erro`. A extensão usa `TETO_LISTAS = 80000`.
- **`src/listas-ml.js` (novo):**
  - `validarListas(data)` é estrito: chave a mais recusa a resposta inteira. Até 100 listas e 3 amostras; `id` uuid; `nome` de 1 a 60 caracteres, sem caractere de controle; `produtos` inteiro de 0 a 100000 ou `null`; `tipo === 'affiliate'`.
  - `perfilDoLocation(url)` → `{ perfil, listaId }` ou `{ perfil, mattWord }` ou `null`.
  - `createListasML({ db, links, fetch, agora })` → `{ ler(), atualizar({ tagId }) }`, com trava de um por vez.
  - `montarRotas(app, ctx)`.
- **Conta (por leitura, não por lista):**
  - `conferida`: links conferidos.
  - `conta_diferente`: grava `listas: []`, e a tabela some, como na spec.
  - `nao_conferida`: listas sem link, com o motivo.
  - Uma lista pública sem link (o `share` falhou, o limite de 20 passou ou o `listaId` não confere) vai com `link: null`, e a spec mostra "Sem link ainda".
- **`settings.ml_listas`:** `{ lida_em, etiqueta, conta, listas:[{ id, nome, produtos, publica, link }] }`. A leitura nova substitui a anterior, mas reaproveita `link` por `id` (assim o `share` não se repete). `settings.ml_perfis_etiqueta` guarda `{ <etiqueta>: { perfil, em } }`. O perfil nunca vai ao painel.
- **Etiqueta:** a do `tag_id` do POST ou, sem ele, a primeira por nome (como `src/envios.js:218`). Sem nenhuma etiqueta, o erro é `sem_etiqueta`.
- **Rotas:**
  - `GET /api/ml/listas` (logado) → `ml_listas` ou `{ listas: [], lida_em: null }`.
  - `POST /api/ml/listas/atualizar` `{ tag_id? }` (`soDono`) → estado novo. Os erros saem como `{ erro, codigo }`, com frase fixa:

    | HTTP | `codigo` |
    |---|---|
    | 400 | `sem_etiqueta` |
    | 409 | `em_andamento`, `modo_direto` ou `antiga` |
    | 503 | `extensao_off` ou `tempo` |
    | 502 | `deslogado` ou `erro` |
- **Simulação (`DRY_RUN`/`fake`):** `atualizar` devolve 3 listas de exemplo (`https://meli.la/fake-lista-…`, conta `conferida`) sem chamar a fila nem a rede.

## Etapas
| # | Etapa | Arquivos | Verificação | Responsável | Grupo | Sensível | CAs |
|---|---|---|---|---|---|---|---|
| 0 | Descoberta no Chrome do dono, só leitura: (a) URL da tela de listas e se há `<meta csrf-token>`; (b) formato de `lists/all` (campos de id, título, tipo, privacidade, contagem e paginação); (c) `list/details/<id>` (privacidade, tipo, ids `MLB` dos itens); (d) `share` **só numa lista já pública**; (e) se o GET funciona sem CSRF; (f) `Location` de um `meli.la` de lista e de um de produto com `achadosmenicas` (`curl -sI`, sem sessão); (g) resposta da Central a `createLink` com etiqueta inexistente (premissa P1). Grava fixtures sintéticas (sem nickname, e-mail, user_id real nem cookie) e uma nota curta | `docs/produto/referencias/ml-listas-afiliado.md`, `test/fixtures/listas-ml/listas-all.json`, `test/fixtures/listas-ml/detalhes.json`, `test/fixtures/listas-ml/compartilhar.json`, `test/fixtures/listas-ml/locations.json` | `for f in test/fixtures/listas-ml/*.json; do node -e "JSON.parse(require('fs').readFileSync('$f','utf8'))" \|\| exit 1; done` | lead (Chrome do dono) | 0 | sim | CA2, CA3a, CA3b, CA4, CA6 |
| 1 | Extensão: pedido `listas_ml` com aba temporária fechada no `finally`, `chamarMinhaConta` só GET e com caminhos fixos, paginação, filtro `affiliate`, `share` só depois de detalhe "pública" no mesmo pedido, `pedido.encerrado` antes de cada chamada, amostras, `RECURSOS = 'produto_ml,listas_ml'`, `TETO_LISTAS`; estouro não marca `centralTravada`. Funções puras entre marcadores `// ---- Listas do ML: funções puras (início/fim) ----`. Testes: puras com as fixtures; `vm` com `chrome.*` falso cobrindo lista privada sem `share`, detalhe que diz privada sem `share`, WISHLIST/BOOKMARK fora, aba fechada no erro e no estouro, sessão ausente (redirect), aba descartada, caminho fora da lista recusado e nenhum PUT/POST | `extension/background.js`, `test/extensao-listas.test.js` | `node --check extension/background.js && node --disable-warning=ExperimentalWarning --test test/extensao-listas.test.js test/extensao-produto.test.js test/extensao-travamento.test.js test/extensao-shopee.test.js` | dev | A | sim | CA1, CA2, CA3a, CA4, CA6 |
| 2 | Fila: `listas_ml` em `RECURSOS_CONHECIDOS`; `proximoPara` entrega cada tipo com recurso só a quem o anunciou; `requestListas` com `.codigo`; ramo em `submit` que só resolve ou rejeita, sem `falhaDaCentral`/`respostaDaCentral`; estouro de `listas_ml` não conta para a espera. Testes: extensão 1.6.0 (sem recurso) nunca recebe o pedido; espera da Central aberta não bloqueia; falha não abre espera | `src/links.js`, `test/links-listas.test.js` | `node --disable-warning=ExperimentalWarning --test test/links-listas.test.js test/links.test.js test/links-central.test.js test/links-produto.test.js` | dev | A | sim | CA2, CA6 |
| 3 | Serviço e rotas: `src/listas-ml.js` (contratos acima); sonda do perfil com `links.requestLink` (URL de anúncio no formato aceito por `urlProdutoML`, `src/ml.js:233`) e `resolverPorRedirecionamento` com `fetch` injetado e hosts `meli.la`/`mercadolivre.com.br`; mescla com o cache; modo simulado; fiação `rotasListasML` na lista de `src/server.js:839`. Testes com `links` falso e `fetch` falso: perfil igual mostra o link, perfil diferente dá `conta_diferente` sem listas, sonda falhando dá `nao_conferida` sem link, `matt_word` diferente não confere, `listaId` diferente descarta o link, resposta com chave a mais ou `tipo` não afiliado é recusada, 2º POST simultâneo dá 409, Operador recebe 403 no POST e 200 no GET, simulação sem rede | `src/listas-ml.js`, `src/server.js`, `test/listas-ml.test.js` | `node --check src/listas-ml.js && node --disable-warning=ExperimentalWarning --test test/listas-ml.test.js test/servidor.test.js test/seguranca.test.js` | dev | A | sim | CA1, CA3a, CA3b, CA4, CA6 |
| 4 | Painel conforme a spec (seções 1, 3, estados e textos), **menos** a leitura ao abrir e o botão de publicar. Seção `ml-listas` em Conexões, com estado "Ainda não li as suas listas" no lugar da leitura automática; "Atualizar" só para o Dono (`podeEquipe()`), "Lendo…, pode levar até 2 minutos"; códigos de erro → estados da spec; `nao_conferida` com texto próprio; copiar. Seletor "Inserir link de uma lista" em `paginaDispararMensagem`, que lê `GET /api/ml/listas` e insere `nome\nlink`. Texto do ML sempre por `esc()`/`textContent`. Verbetes `TIPS` `conexoes.listas` e `mensagem.lista` | `public/conexoes.js`, `public/disparos.js`, `public/ajuda.js`, `public/style.css`, `test/listas-ml-painel.test.js` | `node --check public/conexoes.js public/disparos.js && node --disable-warning=ExperimentalWarning --test test/listas-ml-painel.test.js test/equipe-qa.test.js test/qa.test.js test/conexoes.test.js` | dev | B | não | CA1, CA3b, CA5 |
| 5 | Docs e versão: seção sobre as listas no capítulo `conexoes` de `public/docs/cap-comecar.js` (o que é, Atualizar, conta conferida, privada não vira pública sozinha, risco da comissão) e parágrafo em Disparar mensagem de `public/docs/cap-disparos.js`; README; `LEIA_MAIS` em `public/ajuda.js`; passo "recarregar a extensão" citando a 1.7.0 (`rg -n "1\.6\.0" README.md public/`); manifest 1.7.0, com a descrição citando as listas; testes que fixam manifest = servidor passam a fixar manifest 1.7.0 e servidor 1.6.0; números que aparecem em README e Docs (20 por leitura, 2 minutos) na `FATOS` | `README.md`, `public/ajuda.js`, `public/docs/cap-comecar.js`, `public/docs/cap-disparos.js`, `extension/manifest.json`, `test/docs.test.js`, `test/extensao-shopee.test.js` | `npm test` | dev | C | não | CA6 |
| 6 | **Opcional, só com "sim" do dono:** "Tornar pública e pegar o link" (spec, seção 2). O pedido ganha `publicar: <uuid>`, e a extensão chama `share` só para esse id, só se ele for de afiliado na leitura do mesmo pedido. O servidor expõe `POST /api/ml/listas/:id/publicar` (`soDono`), aceito só para id que está no cache como privado e com conta `conferida`. O painel abre a confirmação da spec, e o texto de erro é "Confira no Mercado Livre se ela ficou pública" (o `share` pode ter publicado antes de falhar). Testes: sem `publicar` não há `share` em privada; com `publicar` há um só `share`; id fora do cache dá 404; Operador recebe 403 | `extension/background.js`, `test/extensao-listas.test.js`, `src/listas-ml.js`, `test/listas-ml.test.js`, `public/conexoes.js`, `test/listas-ml-painel.test.js`, + Docs da etapa 5 | os da 1, da 3, da 4 e `npm test` | dev | D | sim | CA4 |

Ordem: 0 → A (1, 2 e 3 em paralelo; não compartilham arquivo; a 3 testa com `links` falso, então não espera a 2) → B → C → D (se aprovada). A 4 e a 5 ficam em grupos separados porque as duas mexem em `public/ajuda.js`. Se o dono aprovar a etapa 6 antes do início, é mais simples juntá-la às etapas 1, 3, 4 e 5 (os mesmos arquivos) do que fazer mais uma rodada.

## Pontos para o seguranca
1. **Efeito colateral do `share` (CA4):** confirme que nenhum caminho chama `share` sem um detalhe "pública" lido no mesmo pedido, inclusive com a resposta tardia de um pedido abandonado (`pedido.encerrado`).
2. **Superfície no `myaccount`:** só GET e só os três caminhos fixos com UUID validado. A função injetada roda na sessão do dono, então o filtro tem de estar dentro dela, não só no service worker. Nada de corpo, cabeçalho ou cookie volta ao painel além do resumo.
3. **Aba temporária:** fecha em todo caminho de saída e nunca toca aba do dono.
4. **Entrada externa:** `data` do `/api/ext/result` é estrito (`validarListas`). Títulos vêm do ML e são texto do dono, mas a tela só usa `esc()`/`textContent`. O link só passa se casar com o `meli.la` e com o redirecionamento conferido.
5. **Resolução no servidor:** `resolverPorRedirecionamento` só com hosts do ML, sem seguir para fora e com o limite de saltos dele (proteção contra SSRF).
6. **Papel:** o POST que usa a sessão do ML é `soDono`; o GET (links públicos) vale para logado.
7. **Etapa 6 (se aprovada):** `publicar` só aceita um uuid que está no cache como privado e de afiliado, com conta `conferida` e com `soDono`. A extensão nunca publica em lote e nunca publica sem `publicar` explícito no pedido.
8. **Dado pessoal:** `ml_listas` e `ml_perfis_etiqueta` guardam só títulos, contagens, links públicos e o id do perfil social do próprio dono (vão no backup). Nenhum log com link ou perfil. As fixtures da etapa 0 não podem ter nickname, e-mail, user_id real nem cookie.

## Riscos e como reverter
- **Comissão da lista não confirmada:** o link de lista sai sem `matt_word` (`matt_tool=97003910`). Pode não atribuir comissão à etiqueta. O README diz isso e recomenda o dono conferir no relatório da Central depois dos primeiros envios. Reverter: nada a desfazer no código.
- **Formato do ML muda:** `validarListas` recusa a resposta e a tela mostra "formato inesperado". A última leitura gravada continua valendo. Reverter: ajustar as funções puras com fixture nova.
- **Premissa P1 falsa** (a Central aceita etiqueta alheia): o perfil prova "mesma conta do Chrome", mas não "dona da etiqueta". Se a etapa 0 mostrar isso, parar e levar ao dono antes do grupo A.
- **Sonda falhando** (Central em espera, anúncio pausado): as listas aparecem sem link, como `nao_conferida`. Com 3 amostras e o perfil gravado, isso tende a acontecer uma vez só.
- **Aba aberta à toa ou visível:** ela é aberta em segundo plano e fechada no `finally`. Se escapar, o dono fecha à mão; o teste cobre os caminhos de fechamento.
- **Conflito de merge** com `produto-pausado-descarta` e E3 (Vigia) em `src/links.js`, `src/server.js`, `public/ajuda.js`, `public/docs/cap-disparos.js` e `README.md`: só acréscimos em pontos diferentes. Integrar depois delas ou resolver à mão.
- **Reverter tudo:** é tudo aditivo e não há migração. Basta o revert dos commits e apagar as chaves `ml_listas` e `ml_perfis_etiqueta` de `settings` (opcional). A extensão 1.7.0 funciona com servidor sem o recurso (o pedido nunca chega), e a 1.6.0 com servidor novo também (tela: "atualize a extensão").

## Perguntas em aberto e premissas adotadas
- **P1 (premissa, conferida na etapa 0):** a Central recusa `createLink` com etiqueta que não é da conta logada.
- **P2 (premissa):** cookies de `www` e `myaccount` são da mesma conta (mesmo login em `*.mercadolivre.com.br`).
- **Decisão do dono (etapa 6):** botão "Tornar pública e pegar o link" para as listas privadas (AchadosMeninas, Eletronicos)? Recomendo **não** nesta entrega: as 11 listas novas já são públicas, e publicar é um gesto de um minuto no próprio Mercado Livre. Sem a etapa 6, a linha privada diz "Para usar, deixe esta lista pública no Mercado Livre e clique em Atualizar".
- **Ao dono (spec, perguntas 4 e 5):** quer um texto padrão antes do link ("Veja a lista: …")? Quer ligar lista a grupo ou envio automático de listas? Tudo isso fica fora agora.
- **Ao lead:** a etapa 0 precisa do Chrome logado do dono. Ninguém pode chamar `share` em lista privada durante a descoberta.

## A alinhar com a spec (respostas ao designer)
- **Lugar:** aceito Conexões e o seletor em Disparar mensagem. O menu e `index.html` não mudam.
- **Pergunta 1 (distinguir os estados):** sim. `extensao_off` vem da fila; `deslogado` vem do `tipo:'sessao'` da extensão; `conta_diferente` sai da comparação de perfil. Falta na spec um estado: **`nao_conferida`**, quando a conta não pôde ser conferida (Central em espera, anúncio da amostra pausado). As listas aparecem sem link, com um texto do tipo "Não consegui conferir se esta é a conta da etiqueta X. Os links aparecem depois. Clique em Atualizar." Também falta **`antiga`**: a extensão sem o recurso pede a versão 1.7.0. Pode usar o texto de "Erro ao ler", que já cita a versão.
- **Pergunta 2 (tornar privada):** fora. Nem a etapa 6 traz "Tornar privada".
- **Pergunta 3 (leitura ao abrir):** **não**. A leitura é só no "Atualizar", com o estado "Ainda não li as suas listas" (a alternativa que a própria spec previu). O motivo é que cada leitura abre uma aba no Chrome do dono.
- **Texto de erro ao publicar (seção 2):** o plano **não** garante que a lista continua privada, porque o `share` pode publicar e falhar antes de devolver o link. Vale o texto alternativo, "Confira no Mercado Livre se ela ficou pública".
- **"Conta lida: etiqueta X":** o GET devolve `etiqueta`. Com mais de uma etiqueta cadastrada, o painel precisa de um seletor ao lado de "Atualizar" (manda `tag_id`); com uma só, mostra o texto da spec.
- **Campos:** `{ id, nome, produtos, publica, link }`, `lida_em`, `etiqueta` e `conta`. Os erros vêm em `codigo`.

## ADR
**ADR-017: Listas de afiliado lidas pela extensão no `myaccount`, com conta conferida pelo perfil social.** A extensão ganha o primeiro pedido fora da Central e do produto: uma aba temporária do `myaccount`, só GET, com caminhos fixos. A conta é conferida comparando o perfil `/social/<perfil>` do `meli.la` da lista com o de um `meli.la` de produto gerado com a etiqueta. Esse é o mesmo princípio da conferência `an_` da Shopee: o redirecionamento público diz de quem é o link. Rejeitados: o fetch do service worker (CSRF e Origin incertos, e contraria o CA2), a aba da Central (CORS e descarte) e confiar no "mesmo Chrome" (não garante). O resultado fica em `settings`, sem tabela, porque são poucas linhas, a leitura é manual e não há consulta por coluna.
