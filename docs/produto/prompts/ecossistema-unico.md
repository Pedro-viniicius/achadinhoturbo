# Prompt: um produto só (Achadinho Turbo + Etiqueta + Relatório de campanhas)

Cole o texto abaixo numa sessão `claude --agent produto` aberta em `~/Documentos/saas/achadinho_turbo`.
O `produto` conversa comigo, fecha o brief e entrega ao `arquiteto`; nada de código antes do plano aprovado.

---

Quero transformar três programas meus num **produto só**, com o Achadinho Turbo como casa. Um alimenta o outro, tudo faz parte do mesmo ecossistema e eu entro por um lugar só: o menu principal do Achadinho Turbo.

## Como está hoje (leia antes de propor)

1. **Achadinho Turbo** — `~/Documentos/saas/achadinho_turbo` (este repositório). Node 22 + Express 5 + SQLite (`node:sqlite`), painel estático sem framework em `public/`, serviço systemd de usuário na porta 3737, WhatsApp por Baileys, extensão do Chrome para a Central de Afiliados do ML. Faz: disparo automático e manual, grupos, rotacionador, Ganhos (só Dono), Relatórios e avisos, Vigia, Grupo vivo, Equipe. Contexto completo no `CLAUDE.md` e no `README.md`.
2. **Etiqueta** — `~/Documentos/saas/etiqueta` (repositório `LinksDosAchados`). Python 3.14 só stdlib (`servidor.py`, `http.server` + `sqlite3`), banco `achadinhos.db`, front num `index.html` único, porta 8765, **sem serviço do systemd** (sobe na mão com `setsid nohup`). Faz: coleta de ofertas da Amazon (terminal), Mercado Livre (script `coletar_ml.js` colado no console do Chrome) e Shopee (Open API); atualização de preços (`atualizar_precos.py`, `operacao/*.sh`); gerador de mensagens com link de afiliado; e tem **um disparo automático próprio** (`disparo.py`, tabelas `numeros`, `regras`, `envios`). Alimenta o Turbo pela API v1 (`GET /api/v1/ofertas`, `/api/v1/categorias`, `POST /api/v1/amazon/<ASIN>/confirmar-preco`, token Bearer em `api_token.txt`); no Turbo é a fonte "Catálogo do Etiqueta" (`src/catalogo.js`, ADR-004, plano `fonte-catalogo-etiqueta`). Contexto no `CLAUDE.md` e no `README.md` de lá.
3. **Relatório de campanhas** — `~/Documentos/saas/relatorio-achadinhos`. Node 22 sem dependências; um coletor local (`collector/`, timer systemd `relatorio-coletor`, a cada 15 min) lê o banco do Turbo (só leitura), as páginas ponte (`contar.php` na Hostinger) e a Meta Ads, e envia números agregados para uma página na Vercel (Upstash Redis), protegida por senha, para eu ver no celular. Dados pessoais dos grupos nunca saem do computador. Há ainda `~/Documentos/relatorios-campanhas/` com relatórios diários e scripts soltos (`ent.py`, `entradas-por-pagina.py`, `toques.sh`).

## Dores que me fizeram pedir isto (15/11/2026)

- O Etiqueta estava desligado e os disparos do Turbo falharam o dia todo com "o Etiqueta não respondeu"; só descobri olhando o histórico. Ninguém liga o Etiqueta junto com o Turbo.
- O Etiqueta não coleta nada do ML desde 11/11 e da Amazon desde 04/11; os disparos rodam e dizem "sem ofertas novas". O painel do Turbo não mostra que o estoque de ofertas secou nem me leva a resolver.
- A coleta do ML quebrou porque o Mercado Livre mudou a página de busca (o `coletar_ml.js` procura `.q("…")`, que não existe mais). Eu só sei disso abrindo o console.
- Tenho três endereços, três jeitos de ligar, três senhas e dois "disparos automáticos" (Turbo e Etiqueta) que fazem quase a mesma coisa.

## O que eu quero

1. **Um menu só.** No menu principal do Achadinho Turbo, entradas para o Etiqueta (ofertas: coletar, atualizar preços, ver o estoque, gerar mensagem) e para os Relatórios de campanha (o que hoje está na Vercel e em `relatorios-campanhas/`), com o mesmo login e a mesma cara do painel. Do jeito que o "Ganhos" já entrou no menu.
2. **Um alimenta o outro, de ponta a ponta:** coleta (Etiqueta) → estoque de ofertas → disparo (Turbo) → cliques, entradas, saídas e comissões (Turbo + relatório) → de volta para decidir o que coletar mais (categorias que vendem, que esgotaram, que ninguém clica).
3. **Ligar uma vez e pronto.** Um comando/serviço sobe tudo; se uma parte cair, o painel avisa na faixa de status (como já faz com WhatsApp, extensão e Central) e diz o que fazer.
4. **Saúde do estoque visível:** quantas ofertas novas por loja e categoria, idade da última coleta, quantas cada disparo ainda tem para mandar antes de repetir, e aviso quando acabar (no Vigia e no resumo diário).
5. **Fim da duplicação:** decidir com o arquiteto o que fica de um lado só (ex.: o disparo do Etiqueta some e fica o do Turbo; os templates num lugar só; números de WhatsApp num lugar só).
6. **Docs e ajuda:** os Docs do Turbo (`public/docs/cap-*.js`) passam a explicar o produto inteiro.

## Restrições

- Continua sendo programa pessoal, no meu computador, uma pessoa (mais a Equipe da entrega 2). Nada de nuvem nova sem eu aprovar; a página do celular na Vercel pode continuar se for o melhor caminho.
- LGPD como hoje: dado pessoal dos grupos não sai do computador; segredos (tokens do ML, Shopee, Meta, `api_token.txt`, `wa_auth`) nunca em log, tela ou resposta.
- Não perder dados: o `achadinhos.db` tem ~16 mil ofertas; o histórico do relatório e do Turbo fica. Toda migração com backup antes.
- Pode ser em etapas, cada uma entregando algo que eu uso no dia seguinte. Não quero uma reescrita que pare tudo por semanas.
- Pode trocar de linguagem/juntar repositórios se o arquiteto mostrar que vale; senão, integração entre os três como estão.

## O que quero de volta

1. Perguntas que você precisar me fazer, **uma por vez**, em linguagem simples.
2. Um brief em `docs/produto/briefs/ecossistema-unico.md` com: problema, para quem, o que entra e o que fica de fora, critérios de aceite numerados (CA1, CA2…) e a ordem das entregas (começando pelo que mais dói: Etiqueta desligado e estoque secando sem aviso).
3. Depois do brief aprovado, entregue ao `arquiteto` para o plano (decidir: um app só ou três integrados, um login, um serviço, o que migra do Etiqueta e do relatório para o Turbo, e o conserto do `coletar_ml.js`), e ao `designer` para a spec do menu e das telas novas.
