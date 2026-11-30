# Decisões

## 2026-11-15 — O lado do Etiqueta da entrega 1 entra hoje, antes do Turbo

- **Contexto:** o plano separa a entrega 1 em etapas do Etiqueta (serviço, rotas de saúde e de estoque, disparo desligado) e do Turbo (pílulas, Vigia, cartão, grupo de alertas).
- **Decisão:** o lado do Etiqueta entra hoje, sem esperar o Turbo. O Etiqueta sobe só com `python3 servidor.py`, sem variáveis `ACHADINHOS_*`.
- **Motivo:** já acaba com o "Etiqueta desligado" sem mexer no `src/` do Turbo nem reiniciar o serviço do dono.
- **Alternativas descartadas:** entregar os dois lados juntos.

## 2026-11-15 — O produto pausado entra antes da entrega 1 do ecossistema

- **Contexto:** `feature/produto-pausado` (Turbo) e `feature/anuncio-inativo` (Etiqueta) estão prontos, mas fora do serviço, e mexem em `catalogo.js`, `scheduler.js` e `db.js`, os mesmos arquivos da entrega 1.
- **Decisão:** juntar os dois primeiro, com backup e o ok do dono; depois começa a entrega 1. O dono respondeu "ok" à recomendação.
- **Motivo:** evitar que as duas mudanças se atropelem nos mesmos arquivos.
- **Alternativas descartadas:** fazer a entrega 1 primeiro e juntar o produto pausado depois.

## 2026-11-15 — Arquitetura do ecossistema: integrar, sem reescrever (proposta do arquiteto, ADR-020)

- **Contexto:** o brief `ecossistema-unico` pediu decidir entre um app só ou três integrados, o login, o serviço e a coleta do ML.
- **Decisão (proposta, no plano `planos/ecossistema-unico.md`):** o Turbo vira a casa e a única tela; o Etiqueta fica como "motor de catálogo" atrás da API v1 (com token, só 127.0.0.1); duas units do systemd independentes (`etiqueta.service` nova, com `Restart=always`); a coleta do ML passa à extensão do Turbo, que já busca por termo.
- **Motivo:** reescrever ou juntar repositórios levaria semanas e não tira nenhuma das emendas que quebram hoje.
- **Alternativas descartadas:** reescrever o Etiqueta em Node; juntar repositórios; proxy para o site do Etiqueta (o `/api/items` dele não tem token); o Turbo subir o Etiqueta como processo filho (cada mudança em `src/` o reiniciaria).

## 2026-11-15 — O disparo automático do Etiqueta é aposentado

- **Contexto:** o `disparo.py` roda como thread do `servidor.py`, mas as tabelas `envios`, `regras` e `numeros` têm 0 linhas: ele nunca foi usado.
- **Decisão:** sai do menu e do `servidor.py`. As tabelas ficam no banco, sem apagar nada. Fica só o disparo do Turbo, com templates e números num lugar só.
- **Motivo:** dois disparos que fazem quase a mesma coisa confundem e duplicam manutenção.
- **Alternativas descartadas:** manter os dois.

## 2026-11-15 — Alertas: faixa fixa no painel e grupo de WhatsApp só de alertas, sem repetir

- **Contexto:** em 15/11 o Vigia mandou dois avisos de erro no WhatsApp (14:25 e 14:55, "Catálogo do Etiqueta indisponível"), mas o dono não percebeu. O painel só mostrava o problema no Histórico.
- **Decisão:** (A) a faixa de status mostra "Etiqueta fora" e "Estoque baixo", que só somem quando o problema se resolve; (B) os avisos de erro podem ir para um grupo de WhatsApp só de alertas. O aviso continua saindo uma vez só.
- **Motivo:** cobre o computador e o celular sem encher o WhatsApp.
- **Alternativas descartadas:** repetir o aviso a cada X horas (fica guardado para depois, se ainda passar batido).

## 2026-11-15 — Coleta: primeiro avisar e facilitar, depois agendar loja por loja

- **Contexto:** o estoque secou porque toda coleta do Etiqueta depende do dono rodar na mão. ML: último item novo em 11/11; Amazon: 04/11; Shopee: 03/11. A coleta do ML também quebrou, porque o ML mudou a página de busca.
- **Decisão:** opção C. Na primeira entrega, o painel mostra a idade da coleta e o estoque, avisa e tem "Coletar agora". Numa entrega seguinte, a coleta passa a ser agendada, loja por loja.
- **Motivo:** ataca já a dor de "não fiquei sabendo" sem esperar o desenho da coleta automática do ML.
- **Alternativas descartadas:** só avisar (a dor volta quando o dono não está por perto); agendar tudo de uma vez (demora para entregar algo útil).

## 2026-11-15 — A métrica principal é o lucro por dia

- **Contexto:** a visão precisava de um número para dizer se o produto está indo bem.
- **Decisão:** lucro por dia = comissão do dia (todas as lojas) menos o gasto do dia na Meta Ads.
- **Motivo:** o dono paga tráfego, e uma campanha pode render comissão e ainda assim dar prejuízo.
- **Alternativas descartadas:** só a comissão por dia (ignora o custo); comissão por grupo ou por membro (compara as operações, mas não mostra o resultado total).

## 2026-11-15 — Turbo, Etiqueta e Relatório viram um produto só, com o Turbo como casa

- **Contexto:** em 15/11 o Etiqueta estava desligado e os disparos falharam o dia todo sem aviso. A coleta do ML está parada desde 11/11 e a da Amazon desde 04/11.
- **Decisão:** o objetivo do produto passa a ser um ecossistema único, com entrada pelo menu do Achadinho Turbo. Os detalhes vão para o brief `ecossistema-unico`.
- **Motivo:** a corrente coleta → disparo → medição quebra nas emendas entre os programas.
- **Alternativas descartadas:** manter os três separados e só pôr avisos (resolve a dor de hoje, mas mantém três senhas e dois disparos).

## 2026-11-11 — Meta "Rodar sozinho": autocura mais vigia, em quatro entregas

- **Contexto:** o dono precisava vigiar o painel; falhas passageiras viravam revisão manual sem aviso.
- **Decisão:** abordagem C (tentar de novo, repor a vaga e avisar só se a falha persistir). Uso pessoal e local antes de pensar em público.
- **Motivo:** é a única opção que tira o dono de vigiar o painel.
- **Alternativas descartadas:** consertar loja por loja; só o vigia. Detalhes em `briefs/rodar-sozinho.md`.
