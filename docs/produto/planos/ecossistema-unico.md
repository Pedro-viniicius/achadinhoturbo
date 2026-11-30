# Plano técnico: Ecossistema único (Turbo, Etiqueta e Relatório num produto só)
- Brief: docs/produto/briefs/ecossistema-unico.md (aprovado em 15/11/2026). Decisões: docs/produto/decisoes.md (15/11). Visão: docs/produto/visao.md.
- Data: 2026-11-15
- Projetos: Achadinho Turbo (este), Etiqueta (`~/Documentos/saas/etiqueta`, `CLAUDE.md` próprio) e Relatório (`~/Documentos/saas/relatorio-achadinhos`, só nas entregas 4).
- Situação: **proposta**. A entrega 1 está em etapas executáveis; as entregas 2 a 4 estão em nível de etapas e decisões.
- Linha de base: não rodei (meu Bash é só leitura). O lead roda `npm test` (Turbo) e `python3 verificar.py` (Etiqueta) antes de delegar.

## Objetivo e critérios de aceite
Um produto só, com o menu do Turbo como porta de entrada. A entrega 1 tira as duas dores de 15/11: o Etiqueta cai sem ninguém saber, e o estoque seca em silêncio.

- **CA1** — Dado o computador recém-ligado e o dono logado na sessão, quando nenhum comando é digitado, então o Turbo e o Etiqueta estão de pé (a API v1 do Etiqueta responde ao Turbo) em até 2 minutos.
- **CA2** — Dado o Etiqueta de pé, quando o processo dele morre (por exemplo, com `kill`), então ele volta sozinho em até 1 minuto, sem ação do dono.
- **CA3** — Dado o Etiqueta sem responder ao Turbo por mais de 5 minutos seguidos, quando o dono olha o painel, então a faixa de status mostra a pílula "Etiqueta fora", com o que fazer. A pílula fica até o Etiqueta voltar e some sozinha depois disso.
- **CA4** — Dado o Etiqueta fora por mais de 5 minutos, quando o Vigia roda, então sai **um** aviso "Etiqueta fora" para os destinos de erro, com o que fazer. Isso vale mesmo que as execuções das regras tenham `conta=0`, e enquanto a queda durar não sai outro aviso dessa causa.
- **CA5** — Dado um grupo de WhatsApp cadastrado como destino de alertas em Relatórios e avisos, quando sai um aviso de erro (inclusive os do Vigia), então ele vai para esse grupo e passa pelo `ritmo.js`, como toda saída do WhatsApp.
- **CA6** — Dado uma regra ativa do catálogo cujas ofertas inéditas (fora do prazo de repetição) não bastam para um dia dos envios dela, quando o Vigia roda, então a faixa mostra a pílula "Estoque baixo" com o nome da regra, e sai um aviso por queda. Quando houver zero ofertas inéditas, o aviso diz "acabou".
- **CA7** — Dado o painel aberto, quando o dono abre o cartão de saúde do estoque, então vê por loja (e por categoria, ao abrir a loja): as ofertas inéditas, a data e hora da última coleta (com a idade, como "há 4 dias") e, por regra ativa, quantas ofertas ainda saem antes de repetir e para quantos dias isso dá no ritmo atual.
- **CA8** — Dado o resumo diário ligado, quando ele sai, então traz uma linha de estoque com as ofertas inéditas por loja e a idade da última coleta, marcando a loja que está há mais de 3 dias sem coleta.
- **CA9** — Dado o Etiqueta reiniciado com o código da entrega 1, quando ele sobe, então o disparo automático dele não roda (a thread `Agendador` não inicia) e as tabelas `envios`, `regras` e `numeros` continuam no banco.
- **CA10** — Dado qualquer tela, log ou aviso desta entrega, quando são mostrados, então nenhum segredo (`api_token.txt`, tokens do ML, Shopee e Meta, `wa_auth`) e nenhum número de telefone aparece.
- **CA11** — Dado a entrega 1 no ar, quando o dono abre os Docs, o README e os `?` das telas alteradas, então estão explicados a pílula "Etiqueta fora", a pílula "Estoque baixo", o grupo de alertas e o cartão de estoque.
- **CA12** — Dado o dono logado no Turbo, quando abre o menu, então há uma entrada de ofertas (o Etiqueta) com: estoque, coletar agora, atualizar preços e gerar mensagem, com a mesma cara do painel e sem pedir outra senha.
- **CA13** — Dado alguém sem login no Turbo, quando tenta abrir as telas ou rotas do Etiqueta pelo Turbo, então recebe a tela de login (ou 401) e nada é coletado nem mostrado.
- **CA14** — Dado o dono em "Coletar agora" para uma loja, quando clica, então a coleta roda em segundo plano, o painel mostra o andamento e o resultado (quantas ofertas novas), e o estoque do CA7 se atualiza. Uma segunda coleta da mesma loja não começa enquanto a primeira roda.
- **CA15** — Dado a coleta ou a atualização que hoje pede uma chave secreta no terminal (`operacao/atualizar-*.sh`), quando roda pelo painel, então a chave não aparece em tela, log, URL nem resposta.
- **CA16** — Dado a entrega 2 no ar, quando o dono procura o disparo do Etiqueta, então ele não existe mais nem no menu nem no código, e as tabelas antigas continuam no banco.
- **CA17** — Dado o `index.html` antigo do Etiqueta, quando o dono o abre, então ele aponta para o Turbo ou continua funcionando só no computador (`127.0.0.1`). Não fica exposto sem login a outro computador da rede.
- **CA18** — Dado uma loja com coleta agendada (Shopee primeiro, depois Amazon, depois ML), quando chega o horário, então a coleta roda sem o dono e o cartão de estoque mostra a hora da última coleta e quantas ofertas novas ela trouxe.
- **CA19** — Dado uma coleta agendada que falha ou traz zero ofertas duas vezes seguidas, quando o Vigia roda, então sai um aviso por queda ("Coleta da <loja> falhou: <motivo>"), com a pílula na faixa.
- **CA20** — Dado a coleta agendada do ML, quando roda, então não depende de colar script no console do Chrome.
- **CA21** — Dado as coletas agendadas, quando rodam, então respeitam um teto de leituras por hora por loja, configurável e documentado.
- **CA22** — Dado o dono logado no Turbo, quando abre Campanhas, então vê as mesmas seções da página do celular (Resumo, Funil, Campanhas, Grupos e Ganhos), com o mesmo login e a mesma cara do painel.
- **CA23** — Dado um dia com comissão e gasto na Meta, quando o dono vê o resumo, então aparece o **lucro do dia** (comissão menos gasto), igual ao que o Relatório calcula hoje (`relatorio-achadinhos/public/calculo.js:515-563`). No dia em que falta um dos dois números, a tela diz qual falta, em vez de mostrar um lucro errado.
- **CA24** — Dado as categorias com envios nos últimos 14 dias, quando o dono abre a tela de estoque, então vê por categoria os cliques e as comissões (quando houver) e quais estão com estoque baixo, ordenadas para sugerir o que coletar a seguir.
- **CA25** — Dado a página do celular na Vercel, quando a entrega 4 entra, então ela continua funcionando e dado pessoal dos grupos continua sem sair do computador.

## Contexto atual
- **Serviços.** O Turbo é um serviço de usuário (`~/.config/systemd/user/achadinhoturbo.service`: `Restart=always`, `RestartSec=5`, `WantedBy=default.target`, já habilitado). Como `Linger=no`, ele sobe no login. O Etiqueta roda à mão (`python3 servidor.py`, iniciado às 14:56 de 15/11). Não há unit para ele.
- **Etiqueta.** Liga com `bind` em 127.0.0.1 e depois inicia a API v1 e o disparo (`servidor.py:1472-1484`). O agendador liga sempre que `ACHADINHOS_DISPARO` for diferente de `0` (`disparo.py:1313-1316`).
  - A v1 só tem as rotas `ofertas` e `categorias` (`api_ofertas.py:325-342`). Toda rota passa pelo `bloquear_v1` (token, navegador e método) e roda com `query_only` (`servidor.py:1136-1160`).
  - O `listar` calcula todas as ofertas válidas a cada página (`api_ofertas.py:303`). A validade padrão do preço é de 24 h.
  - O checkout principal está no ramo `endurecer-engenharia`, com alterações sem commit (README, `coletar_ml.js`). O `feature/anuncio-inativo` (e088646) espera para ser juntado.
- **Cliente do catálogo no Turbo.** A fila é única, com 15 s por pedido (`src/catalogo.js:517-551`). O `situacao().falha_desde` (`:585-598`) só muda quando uma regra lê ou no "Testar", então entre execuções não há sinal. A chave do candidato é `MLB…`, `ASIN:…` ou `SHOPEE:…` (`:316-336`). A repetição é controlada por `sent_offers.offer_key` (`src/db.js:25`) e por `catalogoItens.tratada` (`src/catalogo-itens.js:237`).
- **Vigia.** As execuções com `conta=0` são puladas (`src/vigia.js:479`). As chaves de causa são fixas (`:174`).
  - Já existe causa por "estado da hora", que abre e fecha sem execução: revisão (`:552-564`) e extensão ou Central (`:566-572`). É o molde para as causas do Etiqueta e do estoque.
  - O `fechar(..., { semVolta })` já existe (`:416`).
- **Erro do catálogo.** Cada execução que falha grava `erro` (`src/scheduler.js:1118`), e isso vira o aviso genérico de 30 em 30 min (`src/avisos.js:423-438`). Há precedente: a Central em espera não grava `erro` porque o vigia já cuida dela (`src/scheduler.js:1111-1116`, achado Q2).
- **Avisos.** Hoje o destino é só um número (`src/avisos.js:166-176`; `aviso_destinos.jid UNIQUE` em `src/db.js:67-69`). O `entregarAosDeErro` (`src/avisos.js:249-260`) usa o `wa` embrulhado pelo ritmo (`src/scheduler.js:276,285`), e o embrulho não olha o jid (`src/ritmo.js:310-335`). O bloco de saúde entra no resumo por injeção (`src/avisos.js:279-320`).
- **Faixa.** As pílulas do vigia cobrem só loja, regra e revisão (`public/app.js:171,197-213`).
- **Extensão.** O job `ofertas` (`extension/background.js:663-672`) chama `hub/search` (`:13`) com `search` (termo), `sort`, categoria e `offset`. São 18 produtos por página, até 10 páginas (`src/afiliados.js:33-44`).
- **Relatório.** O coletor é oneshot, a cada 15 min (`relatorio-coletor.service`). Ele lê o Turbo só para leitura. O lucro é calculado em `public/calculo.js:515-563` de lá.
- **Ramo pendente.** O `feature/produto-pausado` (2d6fc2d, base 41304da) mexe em `src/catalogo.js`, `src/scheduler.js` e `src/db.js`, os mesmos arquivos da E1.

## Abordagens consideradas (arquitetura do todo)
**D1 · Um app só ou três integrados**
| Abordagem | Prós | Contras | Risco |
|---|---|---|---|
| A. Integrar: o Turbo é a casa e a única tela; o Etiqueta vira o "motor de catálogo" atrás da API v1; o coletor do Relatório continua | Entrega no dia seguinte; cada lado mantém os seus testes (900+ e `verificar.py`) | Duas linguagens e dois bancos | Baixo |
| B. Reescrever o Etiqueta em Node dentro do Turbo | Um código só | Semanas: coleta da Amazon (bs4/lxml), Shopee assinada, OAuth do ML, gênero, 17 abas e centenas de testes. Fere a restrição do dono | Alto |
| C. A com migração gradual: só nasce no Turbo o que já ia ser reescrito (a coleta do ML pela extensão, a agenda de coletas, as telas) | O Etiqueta encolhe sem parar nada | Exige disciplina de fronteira | Baixo |

**D2 · Login único**
| Abordagem | Prós | Contras | Risco |
|---|---|---|---|
| A. Proxy reverso do site do Etiqueta atrás do login do Turbo | Reaproveita o `index.html` | Precisa reescrever o `Host` e a `Origin`, o que anula a proteção dele (`/api/items` não tem token). Fica com a "cara" de outro app (fere o CA12) | Alto |
| B. Telas no Turbo que falam com a API v1 (token Bearer, só loopback) | Uma porta só, já endurecida; o login é o do Turbo | Cada função nova pede uma rota v1 | Baixo |
| C. Pôr login no Etiqueta | — | Duas sessões e duas senhas, o contrário do pedido | Médio |

**D3 · Um serviço ou vários**
| Abordagem | Prós | Contras | Risco |
|---|---|---|---|
| A. Duas units de usuário independentes (`achadinhoturbo` + `etiqueta`, `Restart=always`) | Padrão que já existe na máquina; o `--watch` do Turbo não derruba o Etiqueta | Dois `systemctl` | Baixo |
| B. O Turbo sobe o Etiqueta como processo filho | Um processo | Cada mudança em `src/` (com `--watch-path`) mataria o Etiqueta; seria reescrever o systemd | Alto |
| C. Um `.target` que agrupa os dois | Um comando | Ganho pequeno: o target não reinicia as units sem `PartOf` | — |

**D5 · Coleta do ML sem console (P3).** A lista da extensão não se limita a "Produtos selecionados para você". O pedido aceita `search` com termo, categoria, ordem e até 10 páginas de 18 (`src/afiliados.js:33-44`). Isso indica que dá para buscar pelos termos do `buscas.json`.
- **Não verificado:**
  - se o resultado bate com a busca do `lista.mercadolivre.com.br` em volume e ordem;
  - se o `polycard` traz nota e avaliações (o piso do Etiqueta é nota ≥ 4,5).
- **Proposta:** a E3 começa por uma sondagem do lead no Chrome do dono, com 3 termos.
- **Plano B:** uma aba temporária da busca do ML pela extensão (o molde é o `listas_ml`, ADR-017), com o extrator do `coletar_ml.js` consertado.
- **Descartado:** API oficial de busca pelo servidor. O ML barra o servidor (prova de 09/11, ADR-011).

**D6 · Juntar repositórios ou trocar de linguagem.** Não vale agora. Juntar dois repositórios em linguagens diferentes, cada um com `CLAUDE.md`, testes e portões próprios, não tira nenhuma emenda que quebra hoje. O que quebra é o processo (D3), o aviso (vigia) e a coleta manual (E3). Trocar de linguagem é a opção D1-B.

## Decisão
- **D1 = C:** integração com migração gradual. **D2 = B:** a API v1 é a única ponte; o site do Etiqueta continua só em 127.0.0.1. **D3 = A:** sem `.target` (excesso de engenharia para dois serviços).
- **D4 · O que migra:**
  - O disparo do Etiqueta é desligado na E1 e removido na E2 (decisão do dono, 15/11).
  - Coleta, preços e banco de ofertas ficam no Etiqueta. As telas vão para o Turbo (E2).
  - A agenda de coletas e a coleta do ML nascem no Turbo (E3), e a coleta do ML grava no Etiqueta pela v1.
  - O Relatório continua coletando. O Turbo passa a ler o retrato local que o coletor grava (E4).
  - "Gerar mensagem" usa os templates do Turbo (um lugar só).
- **E1 em duas entradas:**
  - O lado do Etiqueta (serviço e disparo desligado) pode entrar **antes**, porque não toca o `src/` do Turbo e resolve já a queda.
  - O lado do Turbo entra depois, com backup, a suíte verde e o ok do dono, fora dos horários de envio.
- **"Etiqueta fora":**
  - O Turbo sonda o Etiqueta a cada 60 s (rota nova `/api/v1/saude`) pela mesma fila e atualiza o `situacao()`.
  - O vigia abre a causa quando `falha_desde` passa de 5 min, mesmo sem nenhuma execução (é o fim do problema do `conta=0`).
  - A linha `erro` por execução com o catálogo fora vira `aviso`, no mesmo padrão do Q2: assim o Etiqueta fora gera um aviso só, e não um a cada 30 min.
- **Estoque:**
  - **Contagem:** a cada 30 min, mais uma na primeira passada depois de ligar, em segundo plano (nunca segura o tick). É feita por regra, com a mesma leitura da prévia (`candidatos` com `previa: true` e o `utilizavel` da regra). A conta não inclui a trava de parecidos, porque ela vale por 24 h e subestimaria o estoque; a regra vazia por parecidas já é causa do vigia.
  - **Por loja e categoria:** a rota nova `/api/v1/estoque` devolve as contagens e os `item_id` válidos. O Turbo tira desse total o que alguma regra mandou nos últimos 7 dias.
  - **"Última coleta":** é o último item novo (`max(criado_em)`). O cartão mostra também o último preço confirmado, porque o estoque também seca por preço vencido (validade de 24 h), e aí a ação é "atualizar preços", não "coletar".
  - **"Um dia de envios":** a soma de `qtd` da grade, ou `per_run` × execuções na janela.
  - **Quando avisa:** abre com menos de 1 dia de estoque e fecha com 2 dias ou mais (o mesmo molde abre/fecha da revisão).
- **Grupo de alertas:** é um destino em `aviso_destinos` com `tipo='grupo'` e o jid de um grupo de `groups`. Há uma guarda contra mandar alerta a clientes: grupo com até 10 membros, que não esteja em regra, bloco nem link do rotacionador.

## Esquema e contratos (entrega 1)
- **Etiqueta, `GET /api/v1/saude`** → `{versao:1, ok:true}`. Só token, sem banco.
- **Etiqueta, `GET /api/v1/estoque[?preco_max_horas=N]`** → `{versao:1, gerado_em, validade_horas, lojas:{amazon|ml|shopee:{itens, validas, ultimo_novo_em, ultimo_preco_em, categorias:[{nome, itens, validas, ultimo_novo_em, ids:[item_id válidos]}]}}}`.
  - Usa o mesmo `oferta()` do CA2 da v1.
  - Datas no formato do contrato.
  - Teto de 50 mil ids.
- **Etiqueta, disparo:** `ACHADINHOS_DISPARO=1` liga o agendador. Ausente ou `0`, ele fica desligado.
- **Turbo, `src/db.js`:** `ALTER TABLE aviso_destinos ADD COLUMN tipo TEXT NOT NULL DEFAULT 'numero'`. A migração é aditiva, e o código antigo ignora a coluna.
- **Turbo, `src/catalogo.js`:**
  - `chaveDe(loja, item_id)` sai do `paraCandidato`.
  - `sondar()` faz GET em `saude` e chama o `concluir`.
  - `estoque({ preco_max_horas })` → o objeto acima, validado. Falha → `ErroCatalogo`. Sem configuração, não faz rede.
- **Turbo, `src/estoque.js` (novo):**
  - Funções puras: `ofertasPorDia(rule)`, `nivelDe(n, porDia)` (`ok`, `baixo` ou `acabou`), `ineditasPorLoja(estoqueEtiqueta, chavesEnviadas7d)` e `linhaDeEstoque(estado, agora)`.
  - `createEstoque({ db, catalogo, contarRegra, agora })` → `{ tick(now), estado(), recontar() }`.
  - `estado()` → `{ etiqueta:{ok, fora_desde}, contado_em, lojas:[{loja, ineditas, itens, validas, ultimo_novo_em, ultimo_preco_em, categorias:[…sem ids]}], regras:[{rule_id, nome, n, por_dia, dias, nivel, mais (lido até o teto), mista}] }`.
  - Constantes: `SONDA_S=60`, `CONTAGEM_MIN=30`, `DIAS_INEDITA=7`, `DIAS_SEM_COLETA=3`, `HORIZONTE_DIAS=7`.
- **Turbo, `src/vigia.js`:**
  - Entradas novas do `avaliar`: `etiqueta:{fora, desde}|null` e `estoque:[{rule_id, n, por_dia, mista}]|null`.
  - Chaves novas: `etiqueta` e `estoque:<id>`. Constantes: `ETIQUETA_FORA_MIN=5`, `ESTOQUE_ABRE_DIAS=1`, `ESTOQUE_FECHA_DIAS=2`.
  - Fecham com `semVolta`, conforme a premissa P1.
  - Enquanto `etiqueta` está aberta, o estoque fica congelado, e a loja ou regra cujo motivo mais comum é `etiqueta_fora` é calada.
- **Turbo, rotas novas:** `GET /api/estoque` (com login, sem ids) e `POST /api/estoque/recontar` (com login, freio de 60 s).
- **Unit `etiqueta.service`, versionada em `etiqueta/operacao/systemd/`:**
  - `WorkingDirectory=%h/Documentos/saas/etiqueta` e `ExecStart=/usr/bin/python3 servidor.py`.
  - `Environment=PYTHONUNBUFFERED=1 ACHADINHOS_DISPARO=0`.
  - `Restart=always`, `RestartSec=5` e `StartLimitIntervalSec=0`.
  - `UMask=0077` e `NoNewPrivileges=yes`.
  - `WantedBy=default.target`. Sem segredo no `Environment`.

## Etapas (entrega 1)
Worktrees:
- Etiqueta: `etiqueta-wt-ecossistema`, a partir de `feature/anuncio-inativo`.
- Turbo: `achadinho_turbo-wt-ecossistema`, ramo `feature/ecossistema-e1`, a partir do `main` depois da junção do `feature/produto-pausado`. Se a junção atrasar, partir do `main` e juntar antes da T4.

Comandos de verificação:
- Turbo: `node --disable-warning=ExperimentalWarning --test test/<arquivo>.test.js` em cada etapa; `npm test` no fim de cada grupo.
- Etiqueta: com os proxies em `127.0.0.1:9`, rodar `python3 testes/<arquivo>.py -v`. No fim, `python3 verificar.py`.

| # | Etapa | Arquivos | Verificação | Responsável | Grupo | Sensível | CAs |
|---|---|---|---|---|---|---|---|
| EA1 | Etiqueta: agendador desligado por padrão (só `ACHADINHOS_DISPARO=1` liga); log "agendador desligado"; teste de que, sem a variável, a thread não inicia e as 3 tabelas continuam | `disparo.py`, `servidor.py` (docstring :8), `testes/test_disparo.py`, `testes/test_disparo_servidor.py` | `python3 testes/test_disparo.py -v && python3 testes/test_disparo_servidor.py -v` | dev | A | não | CA9 |
| T1 | `chaveDe`, `sondar()` e `estoque()` no cliente do catálogo (fila única, token só local, `concluir` no resultado da sonda) | `src/catalogo.js`, `test/catalogo.test.js` | `…--test test/catalogo.test.js` | dev | A | sim | CA3, CA4, CA7 |
| T2 | Coluna `aviso_destinos.tipo` (aditiva) | `src/db.js`, `test/base.test.js` | `…--test test/base.test.js` | dev | A | sim | CA5 |
| EA2 | Etiqueta: rotas v1 `saude` e `estoque` (só GET, `query_only`, mesmo `oferta()`), com testes de rota, 401 sem token e teto de ids; contrato documentado | `api_ofertas.py`, `servidor.py` (`SUFIXOS_V1_LOG` :71), `testes/test_api_ofertas.py`, `testes/test_api_ofertas_servidor.py`, `docs/produto/referencias/api-ofertas.md` | `python3 testes/test_api_ofertas.py -v && python3 testes/test_api_ofertas_servidor.py -v` | dev | B | sim | CA3, CA7, CA8 |
| T3 | `src/estoque.js`: funções puras e serviço (sonda a cada 60 s; contagem a cada 30 min e na 1ª passada, em segundo plano e com trava própria; `contarRegra` injetado). Testes com relógio e catálogo falsos | `src/estoque.js`, `test/estoque.test.js` | `…--test test/estoque.test.js` | dev | B | não | CA6, CA7, CA8 |
| T5 | Vigia: causas `etiqueta` e `estoque:<id>` no `avaliar`, `lerEstado`, prioridade, mensagens (textos da spec) e linha de saúde; congelar e calar; `createVigia` recebe `catalogo` e `estoque` injetados | `src/vigia.js`, `test/vigia.test.js`, `test/vigia-servico.test.js` | `…--test test/vigia.test.js test/vigia-servico.test.js` | dev | B | não | CA3, CA4, CA6 |
| T6 | Avisos: destino de grupo (escolhido de `groups`, com a guarda de membros, regra, bloco e link; a lista mostra o nome do grupo, nunca o jid); opção `linhaDeEstoque` no resumo | `src/avisos.js`, `test/avisos.test.js` | `…--test test/avisos.test.js` | dev | B | sim | CA5, CA8, CA10 |
| EA3 | Etiqueta: unit versionada; README e CLAUDE.md (subir, reiniciar, journal, `ACHADINHOS_DISPARO`); teste que lê a unit (Restart, sem segredo) | `operacao/systemd/etiqueta.service`, `README.md`, `CLAUDE.md`, `testes/test_operacao.py` | `python3 testes/test_operacao.py -v && python3 verificar.py` | dev | C | sim | CA1, CA2, CA9, CA10, CA11 |
| T4 | Agendador: `contarEstoqueDaRegra` (só as fontes catálogo, `previa:true`, `quer=ceil(porDia×7/4)`); cria o estoque e o liga ao vigia e aos avisos; passo do estoque no tick sem `await` da contagem; `scheduler.js:1118` grava `aviso` quando o erro é `ErroCatalogo` | `src/scheduler.js`, `test/estoque-agendador.test.js` (novo) | `…--test test/estoque-agendador.test.js test/vigia-agendador.test.js` | dev | C | sim | CA4, CA6, CA8 |
| T7 | Rotas `GET /api/estoque` e `POST /api/estoque/recontar` (com login, sem ids, freio) | `src/server.js`, `test/estoque-servidor.test.js` (novo) | `…--test test/estoque-servidor.test.js` | dev | C | sim | CA7, CA10 |
| T8 | Painel, conforme a spec: pílulas "Etiqueta fora" e "Estoque baixo" na faixa; cartão de estoque; grupo em Relatórios e avisos; `TIPS` dos `q()` novos | `public/app.js`, `public/paineis.js`, `public/relatorios.js`, `public/style.css`, `public/ajuda.js`, `test/estoque-painel.test.js` (novo) | `…--test test/estoque-painel.test.js test/qa.test.js test/equipe-qa.test.js` | dev (com spec do **designer**) | D | não | CA3, CA5, CA6, CA7 |
| T9 | Docs do Turbo: README, `LEIA_MAIS`, capítulos (vigia em `cap-disparos.js`, avisos em `cap-grupos.js`, `cap-referencia.js` para estados e limites) e `FATOS` (5 min, 1 e 2 dias, 30 min, 7 dias, 3 dias, 10 membros, 60 s) | `README.md`, `public/ajuda.js`, `public/docs/cap-disparos.js`, `public/docs/cap-grupos.js`, `public/docs/cap-referencia.js`, `test/docs.test.js` | `…--test test/docs.test.js test/qa-docs.test.js && npm test` | dev | E | não | CA11 |
| L1 | Lead, entrada do Etiqueta: backup (`backup_banco.py --motivo servico`), juntar EA1 a EA3, parar o processo manual, copiar a unit, `systemctl --user enable --now etiqueta`; provar o CA2 com `kill -9` e `NRestarts`, e o CA1 num novo login | `~/.config/systemd/user/etiqueta.service` | `systemctl --user is-active etiqueta && python3 verificar.py --servidor` | lead | F | sim | CA1, CA2, CA9 |
| L2 | Lead, entrada do Turbo: backup, suíte verde, ok do dono, fora dos horários de envio; o dono cadastra o grupo de alertas e usa "Enviar teste" | — | `npm test`; teste de queda: `systemctl --user stop etiqueta` por 6 min | lead + dono | G | sim | CA3–CA8 |

Dependências: EA1 → EA2 (as duas mexem em `servidor.py`). T1 → T3, T4. T2 → T6. T3, T5 e T6 → T4. T7 roda em paralelo com T4 contra um `scheduler.estoque` falso com o contrato acima. T4 e T7 → T8 → T9.

## Entregas 2 a 4 (etapas e decisões; detalhar na vez de cada uma)
**E2 · Etiqueta no menu (CA12–CA17)**
1. **Etiqueta:**
   - Rota v1 `POST /api/v1/coletas` (`loja`, `aba`, `tipo` = `coletar` ou `atualizar`) que roda o script em subprocesso, com a trava por loja que já existe (7478f8a), e `GET /api/v1/coletas/<id>`.
   - As chaves (Secret e AppID da Shopee, o token do ML que já está em `ml_tokens.json`) são lidas de arquivo 0600 fora do repo, com o mesmo rigor do `api_token`. Nunca passam por corpo, `argv` ou log (CA15).
   - **Sensível.**
2. **Etiqueta:**
   - Remove do código o `disparo.py`, o `/api/disparo/*` e a aba Disparo do `index.html`.
   - As migrações de esquema saem do `disparo.py` para um módulo próprio, porque o `criar_banco` depende delas. As tabelas ficam (CA16).
   - O `index.html` ganha a faixa "use o Turbo" e continua em 127.0.0.1 (CA17).
3. **Turbo:**
   - Entrada "Ofertas" no menu: estoque (o cartão da E1 ampliado), Coletar agora com andamento, Atualizar preços e Gerar mensagem com os templates do Turbo.
   - Rotas `/api/ofertas/*` atrás do login; coletar é só do Dono (CA13, CA14). Precisa de spec do **designer**. **Sensível.**
4. Docs nos dois projetos.
- **Decidir:** o lugar das chaves (P5) e se o Operador pode coletar.

**E3 · Coleta agendada (CA18–CA21)**
1. **E3.0 (lead):** sondagem de D5 no Chrome do dono.
2. Tabela `coletas_agenda` (loja, horários, teto de leituras por hora) e passo no tick que chama a E2.1. Precisa de spec do **designer** para horários e estado. Causa do vigia `coleta:<loja>` com 2 falhas ou 2 zeros seguidos (CA19).
3. Ligar uma loja por vez: Shopee (Open API oficial), depois Amazon (só depois de o dono conferir os termos), depois ML.
4. **ML:**
   - Job `ofertas` da extensão com os termos do `buscas.json`, e o teto entra na fila de `src/links.js` (CA20, CA21).
   - Grava no Etiqueta por uma rota v1 nova.
   - **Decidir com o dono:** o link guardado. O Turbo já refaz o `meli.la` no envio (D4 do ADR-004), mas a regra do Etiqueta exige link de afiliado gravado (P6). **Sensível.**

**E4 · Campanhas e lucro (CA22–CA25)**
1. **Relatório:** o coletor grava também o retrato que já envia num arquivo local 0600. O envelope não muda e a Vercel continua (CA25).
2. **Turbo:**
   - `GET /api/campanhas/retrato` (com login, só do Dono, como Ganhos) lê esse arquivo.
   - A tela Campanhas reaproveita o `calculo.js` e o `graficos.js` do Relatório, copiados para o Turbo com um teste de paridade por hash, para não divergirem.
   - Não lê a Meta direto, então nenhum token novo no Turbo (CA22, CA23).
   - Precisa de spec do **designer**.
3. **Visão por categoria (CA24):** cliques e comissões por categoria. Não verifiquei se `rastreio_envios` guarda a categoria da oferta; se não guardar, entra uma coluna aditiva.
- **Atenção:** o Relatório lê `groups`, `group_events`, `group_reads`, `rastreio_envios`, `comissoes` e `cliques_loja`. Nenhuma etapa deste plano renomeia essas colunas.

## Pontos para o seguranca
- **EA2:** as rotas novas herdam o `bloquear_v1` (token, sem navegador e só GET). O `ids` não vira vetor de varredura (teto, `query_only`). Os ids de produto não são dado pessoal.
- **T1:** a sonda não lê o token sem caminho salvo (os testes não podem tocar o `api_token.txt` real). O token só existe dentro do `pedir`. Uma falha nunca imprime URL nem corpo.
- **T6:**
  - A guarda do grupo de alertas: membros, uso em regra, bloco ou link, e grupo que sumiu de `groups`.
  - Só o Dono cadastra, troca ou tira grupo, como no S1 de hoje (`src/avisos.js:614-620`, `soDono` no POST e no DELETE).
  - O jid do grupo nunca vai à tela, ao log ou ao Histórico.
- **T4:** a contagem em segundo plano não pode prender a fila do catálogo no orçamento de 30 s de uma regra: cada página é um pedido separado na fila. Mudar `erro` para `aviso` não pode esconder falha que não seja do Etiqueta.
- **T7:** as rotas exigem login; o freio de recontar; a resposta não leva ids nem caminhos.
- **EA3 e L1:** `UMask=0077` (o banco tem telefones da tabela `numeros`), nenhum segredo no `Environment` e o bind continua em 127.0.0.1. Conferir que o journal não grava query nem token (o log do Etiqueta já omite a query).
- **E2 e E3 (adiante):** a porta que dispara coleta e as chaves da Shopee e do ML (CA13, CA15).

## Riscos e como reverter
- **Unit em laço** (porta ocupada pelo processo manual): o L1 para o processo manual antes. **Reverter:** `systemctl --user disable --now etiqueta` e voltar ao `setsid nohup`.
- **Disparo do Etiqueta desligado:** nunca foi usado (0 linhas). **Reverter:** `ACHADINHOS_DISPARO=1`.
- **Migração `aviso_destinos.tipo`:** só aditiva. O código antigo a ignora; reverter o código basta, a coluna fica.
- **Contagem pesada no Etiqueta** (o `listar` calcula tudo a cada página): no máximo 10 páginas por regra a cada 30 min. Se pesar, o lead sobe o `CONTAGEM_MIN` (constante) ou desliga o passo.
- **Estimativa errada de "um dia de envios"** (premissa do brief): os limiares são constantes do `FATOS`; ajuste em uma linha.
- **Linha `erro` virar `aviso` esconder queda:** o vigia passa a ser a única voz do Etiqueta fora. Se ele falhar, ainda grava "O vigia não conseguiu verificar agora" (`src/vigia.js:752,928`). **Reverter:** devolver o `erro` em `scheduler.js:1118`.
- **Conflito com o `feature/produto-pausado`:** juntar esse ramo antes, como manda a ordem do dono.
- **Serviço real:** o trabalho é feito em worktree; a entrada segue as regras do brief. Gravar em `src/` nesta ordem: `catalogo.js`, `db.js`, `estoque.js`, `vigia.js`, `avisos.js`, `scheduler.js`, `server.js` (o serviço reinicia a cada arquivo).

## Perguntas em aberto e premissas adotadas
**Bloqueiam a entrega 1**
- **P-A:** quais variáveis `ACHADINHOS_*` o dono põe ao subir o Etiqueta à mão? Só os nomes, nunca os valores. A unit precisa delas. **Resposta do dono (15/11):** nenhuma; ele só roda `python3 servidor.py`.
- **P-B:** juntar o `feature/produto-pausado` ao `main` (e o `feature/anuncio-inativo` no Etiqueta) antes de começar? Recomendo que sim. **Resposta do dono (15/11):** sim, entra antes, com backup e ok.
- **P-C:** o lado do Etiqueta (EA1 a EA3 e L1) pode entrar antes do Turbo, ainda hoje? Recomendo que sim: é o que resolve a queda. **Resposta do dono (15/11):** sim, pode entrar hoje.

**Não bloqueiam (premissas adotadas)**
- **P1 (brief):** sem aviso de "voltou" para o Etiqueta e o estoque; basta a pílula sumir.
- **P2:** se uma regra passa de "baixo" para "acabou" na mesma queda, não sai novo aviso; a pílula muda.
- **P3:** regra mista (catálogo e outra fonte) aparece no cartão, mas não abre "Estoque baixo".
- **P4:** guarda do grupo de alertas: até 10 membros, sem uso em regra, bloco ou link.
- **P5 (E2):** as chaves da coleta ficam em arquivos 0600 fora dos repositórios?
- **P6 (E3):** o ML coletado pela extensão pode ser gravado sem `meli.la` (o Turbo gera o link no envio)?
- **P7 (E3):** horários das coletas (P2 do brief) e leitura dos termos de uso da Amazon e do ML.
- **P8:** o lugar do cartão de estoque no menu (a spec decide; sugiro a Visão Geral).

## ADR
**ADR-020 · Ecossistema por integração: o Turbo é a casa, o Etiqueta é o motor de catálogo atrás da API v1, e cada um tem o seu serviço**
- **Contexto:** três programas, três endereços, e quedas sem aviso.
- **Decisão:**
  - Nada de reescrita nem de juntar repositórios.
  - Toda tela fica no Turbo, atrás do login dele.
  - O Etiqueta só é alcançado pela v1 com token, em loopback.
  - Duas units de usuário com `Restart=always`.
  - A saúde do Etiqueta e o estoque viram causas de "estado da hora" do vigia.
  - O que precisar ser reescrito nasce no Turbo (agenda de coletas, ML pela extensão).
- **Alternativas:** reescrever em Node, proxy do site do Etiqueta, login no Etiqueta, processo filho, `.target`.
- **Consequências:**
  - Cada função nova do Etiqueta exposta ao painel pede uma rota v1 e um teste dos dois lados.
  - O Etiqueta continua com o seu `verificar.py` e o dono reinicia o servidor dele (agora por `systemctl --user restart etiqueta`).
