# Ecossistema único: Turbo, Etiqueta e Relatório num produto só

- Status: aprovado (pelo dono em 2026-11-15)
- Prioridade: alta
- Data: 2026-11-15
- Origem: pedido do dono em `docs/produto/prompts/ecossistema-unico.md` e conversa de 15/11/2026. As decisões estão em `docs/produto/decisoes.md` (15/11).

## Problema

O trabalho do dono passa por três programas: o **Achadinho Turbo** (dispara), o **Etiqueta** (coleta ofertas) e o **Relatório de campanhas** (mede). As emendas entre eles quebram sem ninguém perceber:

- **O Etiqueta cai e os disparos param.** O Etiqueta sobe à mão (`setsid nohup`), sem serviço. Houve "Catálogo do Etiqueta indisponível: o Etiqueta não respondeu" em 13/11 (51 erros), 14/11 (28) e 15/11 (7, das 14:25 às 14:55).
- **O aviso não chamou atenção.** Saíram avisos de erro genéricos no WhatsApp (14:25 e 14:55 de 15/11), misturados às outras conversas, e o dono não os viu. O **Vigia não pegou o caso**: quando o Etiqueta cai antes de trazer ofertas, a execução fica com `conta=0` e o Vigia a pula (`src/vigia.js:479`). A faixa de status não mostra o Etiqueta (`public/app.js:215-229`).
- **O estoque secou em silêncio.** Toda coleta é manual e nenhuma está agendada (sem cron e sem timer). Último item novo: ML em 11/11, Amazon em 04/11, Shopee em 03/11. Os disparos esgotaram entre 11 e 13/11 tudo o que estava fora do prazo de repetição e agora dizem "sem ofertas novas". O painel não mostra isso.
- **Duplicação.** São três endereços, três jeitos de ligar e dois "disparos automáticos". O do Etiqueta (`disparo.py`) nunca foi usado: `envios`, `regras` e `numeros` têm 0 linhas.

## Para quem

O dono, que opera os grupos de achadinhos sozinho no computador e confere pelo celular. Também, indiretamente, o sócio (Remetente) e a Equipe.

## Por que agora

Fatos de 15/11/2026: três dias seguidos de disparos falhando por Etiqueta fora, e o estoque das três lojas parado há de 4 a 12 dias, em plena Operação Black (campanha paga na Meta de 10 a 27/11). Cada dia sem oferta nova é gasto com anúncio trazendo gente para um grupo parado, o que bate direto na métrica principal: o **lucro por dia** (comissão menos gasto na Meta).

## Proposta

Um produto só, com o **menu do Achadinho Turbo como porta de entrada**, entregue em quatro etapas. Cada etapa é usada no dia seguinte:

1. **Ligar junto e avisar.** O Etiqueta sobe e reinicia sozinho junto com o Turbo. "Etiqueta fora" e "Estoque baixo" viram causas do Vigia, com pílula fixa na faixa e aviso num grupo de WhatsApp só de alertas. Um cartão mostra a saúde do estoque, e o disparo do Etiqueta é desligado.
2. **Etiqueta no menu.** Coletar agora, atualizar preços, ver o estoque e gerar mensagem, dentro do Turbo, com o mesmo login e a mesma cara. O código do disparo do Etiqueta sai.
3. **Coleta agendada, loja por loja.** Primeiro a Shopee, depois a Amazon, depois o ML. Cada loja tem horário e avisa se falhar.
4. **Campanhas e lucro no menu.** O Relatório de campanhas entra no Turbo, com o lucro por dia e um retorno para a coleta: categorias que vendem, que esgotam e que ninguém clica.

**Decisões técnicas para o `arquiteto`:** um app só ou três integrados, como fica o login único, um serviço ou vários, o que migra do Etiqueta e do Relatório para o Turbo, e a coleta do ML sem o console (pela extensão do Turbo, que já lê ofertas da Central em `extension/background.js:663-681`, ou por outro caminho). Pode propor trocar de linguagem ou juntar repositórios, se mostrar que vale. O plano precisa cobrir a arquitetura do todo e detalhar a **entrega 1** para ela começar já. As entregas 2 a 4 podem ficar em nível de etapas, detalhadas quando chegar a vez de cada uma.

## Histórias de usuário

- Como dono, quero ligar o computador e ter tudo de pé sem lembrar de subir nada, para os disparos não falharem por esquecimento.
- Como dono, quero saber no celular, num lugar só de alertas, quando o Etiqueta cair ou o estoque estiver acabando, para resolver antes de o grupo ficar parado.
- Como dono, quero ver de relance quantas ofertas novas tenho por loja e quantos dias de disparo ainda restam, para saber quando coletar.
- Como dono, quero coletar, atualizar preços e ver o estoque pelo menu do Turbo, para não ter outro endereço nem terminal.
- Como dono, quero que a coleta rode sozinha, para o estoque não secar quando eu esquecer.
- Como dono, quero ver o lucro por dia e o que vende no mesmo painel, para decidir o que coletar e onde gastar com anúncio.

## Critérios de aceite

### Entrega 1 · Ligar junto e avisar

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

### Entrega 2 · Etiqueta no menu do Turbo

- **CA12** — Dado o dono logado no Turbo, quando abre o menu, então há uma entrada de ofertas (o Etiqueta) com: estoque, coletar agora, atualizar preços e gerar mensagem, com a mesma cara do painel e sem pedir outra senha.
- **CA13** — Dado alguém sem login no Turbo, quando tenta abrir as telas ou rotas do Etiqueta pelo Turbo, então recebe a tela de login (ou 401) e nada é coletado nem mostrado.
- **CA14** — Dado o dono em "Coletar agora" para uma loja, quando clica, então a coleta roda em segundo plano, o painel mostra o andamento e o resultado (quantas ofertas novas), e o estoque do CA7 se atualiza. Uma segunda coleta da mesma loja não começa enquanto a primeira roda.
- **CA15** — Dado a coleta ou a atualização que hoje pede uma chave secreta no terminal (`operacao/atualizar-*.sh`), quando roda pelo painel, então a chave não aparece em tela, log, URL nem resposta.
- **CA16** — Dado a entrega 2 no ar, quando o dono procura o disparo do Etiqueta, então ele não existe mais nem no menu nem no código, e as tabelas antigas continuam no banco.
- **CA17** — Dado o `index.html` antigo do Etiqueta, quando o dono o abre, então ele aponta para o Turbo ou continua funcionando só no computador (`127.0.0.1`). Não fica exposto sem login a outro computador da rede.

### Entrega 3 · Coleta agendada

- **CA18** — Dado uma loja com coleta agendada (Shopee primeiro, depois Amazon, depois ML), quando chega o horário, então a coleta roda sem o dono e o cartão de estoque mostra a hora da última coleta e quantas ofertas novas ela trouxe.
- **CA19** — Dado uma coleta agendada que falha ou traz zero ofertas duas vezes seguidas, quando o Vigia roda, então sai um aviso por queda ("Coleta da <loja> falhou: <motivo>"), com a pílula na faixa.
- **CA20** — Dado a coleta agendada do ML, quando roda, então não depende de colar script no console do Chrome.
- **CA21** — Dado as coletas agendadas, quando rodam, então respeitam um teto de leituras por hora por loja, configurável e documentado.

### Entrega 4 · Campanhas e lucro no menu

- **CA22** — Dado o dono logado no Turbo, quando abre Campanhas, então vê as mesmas seções da página do celular (Resumo, Funil, Campanhas, Grupos e Ganhos), com o mesmo login e a mesma cara do painel.
- **CA23** — Dado um dia com comissão e gasto na Meta, quando o dono vê o resumo, então aparece o **lucro do dia** (comissão menos gasto), igual ao que o Relatório calcula hoje (`relatorio-achadinhos/public/calculo.js:515-563`). No dia em que falta um dos dois números, a tela diz qual falta, em vez de mostrar um lucro errado.
- **CA24** — Dado as categorias com envios nos últimos 14 dias, quando o dono abre a tela de estoque, então vê por categoria os cliques e as comissões (quando houver) e quais estão com estoque baixo, ordenadas para sugerir o que coletar a seguir.
- **CA25** — Dado a página do celular na Vercel, quando a entrega 4 entra, então ela continua funcionando e dado pessoal dos grupos continua sem sair do computador.

## Fora do escopo

- Consertar o `coletar_ml.js` (o ML mudou a página de busca e não existe mais o `.q("…")`). Fica para hoje, numa sessão do Etiqueta, como correção de bug. A coleta do ML **sem console** está na entrega 3.
- Repetir o mesmo aviso a cada X horas. Decidido "sem repetir"; reavaliar se ainda passar batido.
- Nuvem nova, VPS, várias contas e lançar ao público.
- Shopee com link próprio da conta (entrega 4 do Rodar sozinho) e coleta da Magalu.
- Ligar o computador sozinho ou avisar quando o computador está desligado. Hoje o Turbo pula horários quando o PC está desligado ("o programa estava desligado"), e isso continua.
- Apagar dados antigos de qualquer um dos três bancos.

## Como vamos medir o sucesso

- **Principal:** lucro por dia (comissão menos gasto na Meta), acompanhado depois da entrega 4.
- **Entrega 1:** nos 14 dias seguintes, nenhuma queda do Etiqueta que dure mais de 15 minutos sem aviso no grupo de alertas, e nenhum dia com regra "sem ofertas novas" sem a pílula "Estoque baixo" antes.
- **Entrega 3:** idade da última coleta de cada loja agendada sempre abaixo de 24 horas, e zero execuções "sem ofertas novas" por estoque seco em 14 dias.

## Riscos e premissas

- **Premissa:** o dono vê o grupo de alertas no celular, se ele estiver com som e sem outras mensagens. Validação: as duas primeiras quedas depois da entrega 1.
- **Premissa:** "um dia de envios" é um bom limite para o "Estoque baixo". Se avisar cedo ou tarde demais, ajusta-se o número.
- **Risco:** coletar sozinho aumenta as leituras na Amazon e no ML, e com isso o risco de bloqueio ou de ferir os termos dos programas de afiliados. Por isso há teto de leituras (CA21) e a coleta entra loja por loja.
- **Risco:** trazer o Etiqueta para o menu do Turbo abre uma porta nova para algo que hoje só escuta em `127.0.0.1` sem login (CA13, CA17). Etapa sensível: precisa do `seguranca`.
- **Risco:** dois repositórios em linguagens diferentes; mudança no Etiqueta segue as regras de lá (`python3 verificar.py`), e o dono reinicia o servidor dele.
- **Risco operacional:** editar `src/` reinicia o serviço real. O trabalho é feito em worktree e entra com backup, suíte verde, ok do dono e fora dos horários de envio.

## Pendências para entrar no ar (não bloqueiam o desenvolvimento)

- Criar o grupo de WhatsApp de alertas e cadastrá-lo (dono, na entrega 1).
- Antes de ligar a coleta agendada da Amazon e do ML (entrega 3), conferir os termos de uso dos programas de afiliados sobre leitura automática de páginas. Recomendo que o dono leia os termos atuais, porque não os verifiquei.
- LGPD: as telas novas mostram só números agregados e nomes de grupo, como hoje. Nada novo sai do computador.

## Perguntas em aberto

- **P1 (não bloqueia):** quer também um aviso de "Etiqueta voltou" no grupo de alertas, ou basta a pílula sumir? Recomendação: basta a pílula.
- **P2 (não bloqueia):** os horários da coleta agendada (entrega 3). Sugestão: de madrugada, fora dos horários de envio. Fica para quando a entrega 3 for detalhada.
- **P3 (para o arquiteto):** a coleta do ML pela extensão do Turbo lê a lista "Produtos selecionados para você" da Central, que é diferente da busca por termo do `coletar_ml.js`. Isso basta para encher o estoque?

## Interface

Tem tela, e cada entrega precisa de spec do `designer`:

- **Entrega 1:** pílulas "Etiqueta fora" e "Estoque baixo" na faixa de status, o cartão de saúde do estoque (onde fica no menu fica para a spec decidir) e o grupo de alertas em Relatórios e avisos.
- **Entrega 2:** a entrada de ofertas no menu e as telas de estoque, coletar, atualizar preços e gerar mensagem.
- **Entrega 3:** horários de coleta por loja e o estado de cada coleta.
- **Entrega 4:** a entrada Campanhas e as suas cinco seções, mais a visão por categoria.
