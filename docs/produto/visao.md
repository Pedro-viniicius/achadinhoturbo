# Visão do produto: Achadinho Turbo (ecossistema único)

- Status: **rascunho**, escrito em 2026-11-15 a partir do README, dos briefs, dos planos e do prompt `docs/produto/prompts/ecossistema-unico.md`. Os itens marcados com *(confirmar)* esperam a palavra do dono.

## Em uma frase

Um programa só, no computador do dono, que **acha ofertas, manda para os grupos de WhatsApp com link de afiliado e mostra o que deu dinheiro**, para ele decidir o que coletar e enviar a seguir, sem precisar vigiar a tela.

## Problema

Hoje o trabalho se divide em três programas que nasceram separados:

| Programa | O que faz | Onde |
|---|---|---|
| **Achadinho Turbo** | disparo automático e manual, grupos, rotacionador, Ganhos, Relatórios e avisos, Vigia, Grupo vivo, Equipe | `~/Documentos/saas/achadinho_turbo`, Node, porta 3737, serviço do systemd |
| **Etiqueta** | coleta ofertas (Amazon, Mercado Livre, Shopee), atualiza preços, gera mensagens; tem um disparo próprio | `~/Documentos/saas/etiqueta`, Python, porta 8765, sobe à mão |
| **Relatório de campanhas** | junta Meta Ads, páginas ponte e os números dos grupos numa página no celular | `~/Documentos/saas/relatorio-achadinhos`, coletor local a cada 15 min + Vercel |

Cada um funciona sozinho, mas a corrente entre eles quebra sem ninguém perceber. Em 15/11/2026 o Etiqueta estava desligado e os disparos falharam o dia todo. Além disso, a coleta do ML está parada desde 11/11, a da Amazon desde 04/11, e o painel não avisou nada. São três endereços, três jeitos de ligar, três senhas e dois "disparos automáticos" que fazem quase a mesma coisa.

## Para quem

- **Hoje:** o dono (Pedro), afiliado do Mercado Livre, Amazon, Shopee e Magalu, que toca grupos de achadinhos de várias operações (Desejo de Menina, Achadinhos Tech, Achadinhos Black, Garimpo Pet) e compra tráfego na Meta para encher os grupos. Usa no computador e confere pelo celular.
- **Junto:** o sócio (manda links pelo WhatsApp, como Remetente) e uma ou duas pessoas da Equipe (entrega 2).
- **Depois, talvez:** outros afiliados, se um dia virar produto público. Está fora do horizonte atual *(confirmar)*.

## Proposta de valor

1. **Um lugar só:** um endereço, um login e um menu para coletar, disparar e medir.
2. **Uma corrente que se alimenta sozinha:** coleta → estoque de ofertas → disparo → cliques, entradas, saídas e comissões → de volta para decidir o que coletar.
3. **Rodar sozinho:** quando algo cai, o sistema tenta de novo ou põe outra oferta no lugar, e só chama o dono quando a decisão é dele (meta "Rodar sozinho", 11/11/2026).

## Como ganha dinheiro

Comissão de afiliado nas compras feitas pelos links (ML, Amazon, Shopee e Magalu). O custo principal é o tráfego pago na Meta para trazer gente aos grupos. O produto não é vendido: ele vale pelo lucro que gera para o dono (comissões menos o gasto com anúncios).

## Métricas de sucesso

- **Principal (decidido em 15/11/2026):** **lucro por dia** = comissão do dia (todas as lojas) menos o gasto do dia na Meta Ads. Por que não só a comissão: uma campanha pode render comissão e mesmo assim dar prejuízo.
- **Saúde da operação:**
  - regras saindo com pelo menos 90% das vagas nos horários em que havia oferta válida (meta do Rodar sozinho);
  - dias sem o dono precisar abrir o painel para destravar alguma coisa;
  - estoque de ofertas novas por loja nunca zerado sem aviso;
  - idade da última coleta por loja.
- **Grupos:** entradas, saídas e evasão por grupo e por operação (já medidas no Turbo e no Relatório).

## Restrições

- **Programa pessoal e local:** roda no computador do dono. Nuvem nova só com aprovação dele; a página do celular na Vercel pode ficar.
- **LGPD:** dado pessoal dos grupos não sai do computador. Segredos (tokens do ML, Shopee e Meta, `api_token.txt`, `wa_auth`) nunca aparecem em log, tela ou resposta.
- **Não perder dados:** o `achadinhos.db` do Etiqueta tem cerca de 16 mil ofertas, e o histórico do Turbo e do Relatório fica. Toda migração começa com backup.
- **Em etapas:** cada entrega precisa ser algo que o dono use no dia seguinte. Nada de reescrita que pare tudo por semanas.
- **Proteção do número:** toda saída do WhatsApp passa pelo `ritmo.js` (teto por hora, silêncio e pausas). A conexão é não oficial (Baileys), então existe risco de banimento.
- **Trabalho em worktree:** editar `src/` reinicia o serviço real, por isso o código entra no serviço só com a suíte verde, um backup e o ok do dono.
- **Tempo e orçamento:** *(confirmar)*.

## Estágio atual

**Piloto em uso real pelo próprio dono.** O Turbo dispara todo dia para 4 grupos (de 30 a 50 ofertas por dia em 11/11). As entregas 1 a 3 do Rodar sozinho estão no serviço. Há uma campanha na Meta ligada (Operação Black, de 10 a 27/11). O foco agora é a ferramenta ser **utilitária e confiável para o dono**; lançar ao público fica para depois.

## Para onde vamos

1. **Agora:** ecossistema único. O Etiqueta e o Relatório entram no menu do Turbo, tudo liga junto e a saúde do estoque fica visível. Começa pelo que mais dói: Etiqueta desligado e estoque secando sem aviso.
2. **Em seguida:** fechar o Rodar sozinho (Shopee automática, entrega 4) e usar os dados de venda para escolher o que coletar.
3. **Depois (fora do horizonte):** lançar ao público, com VPS, várias contas e talvez a API oficial do WhatsApp.
