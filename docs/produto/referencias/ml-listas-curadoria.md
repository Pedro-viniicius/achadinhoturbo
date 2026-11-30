# Curadoria das listas de afiliado do ML (manual, pelo Chrome do dono)

Nota de 2026-11-23. Não é código do app: é o roteiro usado para montar as listas
na conta do Mercado Livre pelo Chrome logado, com a ajuda do Claude.

## Listas criadas em 2026-11-23 (privadas até o dono publicar)

| Lista | Itens | Conteúdo |
|---|---|---|
| Consoles para GTA 6 | 27 | PS5 Slim (digital e com disco), PS5 Pro, Xbox Series X e Series S, GTA VI (PS5 e Xbox, Standard e Ultimate) |
| Setup Gamer Console | 42 | DualSense, controle Xbox, headsets, SSD NVMe para PS5, HD externo, TV 4K 50"/55", base carregadora, suporte vertical, cabo HDMI 2.1 |
| Setup Gamer PC | 52 | monitores 24"/27" 144–165 Hz, teclado mecânico, mouse, mousepad, headset, RTX 5060, RX 7600/9060, Ryzen 7, DDR5, SSD 1 TB, PC gamer, gabinete, mesa, controle |
| Microfone e Streaming | 36 | microfones USB (Fifine, HyperX QuadCast, dinâmicos), braço articulado, webcam, ring light, placa de captura, stream deck, fita LED, mesa de som |

Os destaques (GTA VI, consoles mais baratos, DualSense) também entraram em
"Games" e "Black Friday Eletrônicos".

GTA 6 saiu em 19/11/2026 só para PS5, PS5 Pro e Xbox Series X|S (PC sem data).
Por isso "Setup Gamer PC" é setup gamer geral, não de GTA 6.

## Como os produtos foram escolhidos

1. Busca em `lista.mercadolivre.com.br/<termo>_NoIndex_True` (1 página, 48 itens),
   feita de dentro de uma aba desse domínio. Os dados vêm num JSON escapado na
   página: cada anúncio é um objeto `"polycard":{…}`, com `metadata.id` (o item
   `MLB…`), `metadata.product_id`, `metadata.domain_id` e `metadata.signal`
   (`prc` preço, `prc_disc_pct` desconto, `reviews_rating`, `sales`,
   `official_store`). O título fica em `components[type=title].title.text`.
2. Filtro de qualidade: nota ≥ 4,5 e +50 vendas, ou loja oficial com nota ≥ 4,3,
   ou nota ≥ 4,7 e +25 vendas. Fora: usado, recondicionado, vitrine, "bueno".
3. Filtro por termo (palavra obrigatória e proibida no título, preço mínimo para
   cortar acessório barato na busca de console) e, para console e jogo, `domain_id`
   (`MLB-GAME_CONSOLES`, `MLB-VIDEO_GAMES`).
4. Um por produto do catálogo, ordenados do mais barato, e os N primeiros de cada busca.

## Como os itens entram na lista (aba do `myaccount`)

- Ler as listas: `GET /gz/navigation/api/wishlist/lists/all?offset=0&limit=32`.
- Criar: `POST /gz/navigation/api/wishlist/list/create`
  `{name, description:'', type:'affiliate', icon:''}`. Nome com mais de ~25
  caracteres é recusado ("Não foi possível atualizar a lista"). A lista nasce PRIVATE.
- Incluir item: ler o estado em
  `/bookmarks/wishlist/item-list-selector/widget?origin=snackbar&item_id=<MLB>&app=vip&selected_list_id=follow_id`
  (JSON em `"initialState":{"list":[…]}`), juntar o id da lista aos que já estão
  marcados e mandar `PUT /gz/navigation/api/wishlist/elements/override`
  `{entity_id, entity_type:'item', platform:'marketplace', platform_id:1, list_ids}`.
  O PUT substitui as listas do item, então rode uma lista de cada vez (nunca duas
  em paralelo com itens em comum).
- **Cuidado:** o seletor mostra só 32 das 64 listas. Se o item já estiver numa
  lista que o seletor esconde, o PUT tira o item de lá. Em 2026-11-23, nenhum dos
  152 itens estava em lista escondida: as contagens de "Minhas recomendações",
  "TVs e Eletrodomésticos" e "Esquenta Black Friday" não mudaram. Antes de
  reaproveitar um item antigo, confira isso.
- Cabeçalhos: `X-Requested-With`, `x-csrf-token` e `X-XSRF-TOKEN` com o
  `<meta name="csrf-token">` da página.

## Limpeza das listas femininas (2026-11-23)

Pedido do dono: tirar das listas femininas os produtos que não vendem bem.
Nenhuma lista foi apagada. A mediana de vendidos ficou em +500 ou +1000 em todas.

- **Listas:** Presentes para Ela, Black Friday Feminina, Calçados Femininos,
  Bolsas e Acessórios, Lingerie e Pijamas, Moda Feminina, Cabelos, Skincare e
  Beleza, Maquiagem, Perfumes Femininos, AchadosMeninas (privada).
- **Critério:** saiu o que estava pausado (selo `paused` no card da lista) ou
  tinha menos de 50 vendidos. Ao todo foram 130 remoções: 96 pausados e 34 que
  vendem pouco. As outras 53 listas não mudaram.
- **Como ler os itens de uma lista:** buscar
  `/bookmarks/wishlist/hub/detail/<list_id>?page=N` e ler o JSON
  `"initialState"`. Ele traz `list.elements.polycards`, com 32 itens por
  página, e `paging.pageCount`. Cada card tem `metadata.bookmarks_id`, que
  identifica aquele item naquela lista.
- **Como ler as vendas:** abrir a página do produto (`www…/up/MLBU…`,
  `www…/p/MLB…` ou `produto…/MLB-…`) e ler o primeiro `"subtitle":"Novo | +1000 vendidos"`.
  O fetch tem que sair de uma aba do mesmo subdomínio. Para levar os dados de um
  subdomínio a outro, use `window.name` na mesma aba, porque a navegação fica no
  mesmo site. Item que redireciona para fora do subdomínio estava pausado.
- **Cuidado com a memória:** o `slice` ou `match` de uma página de 700 KB
  mantém a página inteira presa na memória. Com ~700 páginas, o Chrome travou
  e a extensão caiu. Passe cada resultado por `JSON.parse(JSON.stringify(…))`
  antes de guardar.
- **Como tirar um item de uma lista só:** mandar
  `DELETE /gz/navigation/api/wishlist/elements/delete/<bookmarks_id>`, com
  corpo `{}`, `Content-Type: application/json` e os cabeçalhos CSRF de sempre.
  É o mesmo botão "Excluir" da página. A resposta esperada é "Você excluiu o
  produto da lista." Esse caminho não mexe nas outras listas do item, ao
  contrário do `elements/override`.
- **O que saiu** (o número sem o `MLB`; `p` = pausado, `v` = vendia pouco; para
  devolver um item, use o `elements/override` descrito acima):
  - Moda Feminina: 7309198066p,4811201687p,4732957191p,6293120870p,7693830936p,6662133666p,6223004828p,4371450239p,7381417544p
  - Lingerie e Pijamas: 5841190236p,4492872459p,6717017560p,6674387718p,4717037677p,5273647463p,5133315179p
  - Calçados Femininos: 5188035523p,4976629219p,6143703464p,7758482010p,7026065160p,7052428276p,4695473777p,5133227851p,6147952326p,5337606295p,7602157128p
  - Maquiagem: 5275858005p,4596076057p,7640070256p,5510553861p,4798993623p,4852802741p,6723332170p,4189325557p,6419608276p,7192739964p,4851529740p,4799291241p,5347315973p
  - Skincare e Beleza: 7492967688p,7744878706p,4110767145p,7191373140p
  - Cabelos: 6433863818p,7111616744p,4090597253p,7029308766p,7290367816p
  - Bolsas e Acessórios: 4621192105v,7108988508p,7682601376p,4060099517p,7335732762p,5997105868p,4610320271p,4462722693p,6132495350p,6456752610p,4944170349p,6673472046p,7210141492p,6864248002p,5386395443p,4414631097p,6994281846p
  - Black Friday Feminina: 6600894432p,5501209446p,7138126988p,4964558465p,4498584653p,5408393075p,7585914544p,5107758367p,6674362546p,4641719628p
  - Presentes para Ela: 4689390171v,7551246964p,4693842373p,7603930532v,5422491981v,7280078710p,4334467453p,6551499296v,7637360158p,6273095342p,4681292163v,5061070549v,6673472046p,4868206477v,4733644661v,4665921631v,5468335189v,5264701231v,5230717227v,5264701365v,7640675714v,4641243029v,5264701415v,4170769089v
  - Perfumes Femininos: 4047393412p,4940953803p,5134650831p,5613273002p,5249448681p,3837511061p,4502418921p,7460524570p,7613545244p
  - AchadosMeninas: 3872589723p,1502748208p,4398375689p,4520896423v,5150812897v,5150811693v,7158857592v,4945383553v,7542996748v,3456265508p,6512493576v,1858048490v,4657167265v,5309714318v,7328674248v,4087906259v,5923238962v,4083547353v,3375437481v,5261798483v,7389498666p

## Atualização Black Friday: Feminina e Eletrônicos (2026-11-29)

Pedido do dono: atualizar as listas com as melhores promoções da Black Friday
para meninas e de tecnologia. As listas continuam privadas.

| Lista | Antes | Pausados que saíram | Entraram | Depois |
|---|---|---|---|---|
| Black Friday Feminina | 138 | 3 | 51 | 186 |
| Black Friday Eletrônicos | 155 | 9 | 60 | 206 |

- **Busca:** `lista.mercadolivre.com.br/<termo>_Discount_30-100_NoIndex_True`
  (só anúncios com 30% ou mais de desconto), 18 termos femininos (perfume,
  body splash, kit e base de maquiagem, protetor solar facial, sérum, secador,
  prancha, escova secadora, bolsa, tênis, sandália, relógio, kit shampoo,
  pijama, vestido, óculos de sol, colar) e 22 de tecnologia (Samsung, iPhone,
  Xiaomi, fone bluetooth, smartwatch, notebook, tablet, smart TV 50", caixa de
  som, monitor gamer, SSD 1 TB, Echo Dot, carregador turbo, power bank, mouse
  gamer, teclado mecânico, headset gamer, câmera wi-fi, roteador, Kindle,
  projetor portátil, PS5). Os dados agora vêm em `_n.ctx.s["nr"].q("…")`: tire
  o literal de string, faça `JSON.parse` e, dentro dele, pegue cada
  `"polycard":{…}` pelo fecho de chaves, trocando `:u` (undefined) por `:null`.
- **Filtro:** o de sempre (nota ≥ 4,5 e +50 vendas, ou loja oficial com nota
  ≥ 4,3, ou nota ≥ 4,7 e +25 vendas), mais desconto ≥ 30%, palavra do termo no
  título e preço mínimo por termo (corta capa, película e acessório). Um por
  produto do catálogo. Ordenados por desconto × log(vendas) × (nota − 3,5);
  os 3 primeiros de cada termo. PS5 não teve nenhum que passasse.
- **Ficaram sem desconto** (não saíram, só os pausados saíram): 13 na
  Feminina e 17 na Eletrônicos. Candidatos a limpeza quando o dono quiser.
- **Pausados que saíram** (DELETE por `bookmarks_id`, sem o `MLB`):
  - Black Friday Feminina: 7335706998,5919902678,7425801296
  - Black Friday Eletrônicos: 7109987850,7357808528,6635569804,7105250018,6838098046,4931509357,7212652324,7730020078,5238024841
- **O que entrou** (sem o `MLB`):
  - Black Friday Feminina: 6494866128,6713018978,5011962698,4435478837,5522796959,5335960175,4957722793,6620238180,4904650578,2699284270,4904716276,5715154936,7574686028,3901308811,7664768532,6954885382,5611563471,6215048690,3573224455,5282993468,7216973728,4595866927,4104379865,5140425520,4388809032,4036303165,5113758330,3767582401,1473971415,4270077891,4252663468,3223920999,7634549962,5961689028,3510522653,6161925990,4315472997,5282201237,5156982318,6486552090,5592385388,5633559242,6572893924,4032495969,5395837382,5615381011,5738431164,5605906219,4762997710,6706756824,6850262024
  - Black Friday Eletrônicos: 8056052712,5264351134,5335962655,3986439067,4509857198,5152145831,5099931195,5288104083,6961013188,4408183622,5410852112,6663443062,3625139089,6548188346,5094379325,4129323465,4539764247,7184466540,5982638630,5477702929,5988263770,3988846231,7909943682,3754166765,7729263486,5256037569,6824048794,4680548201,6789098470,5101415729,8031117004,5124789077,8021686408,4169895537,4171634813,4081280187,3456075419,7398252156,6194820978,5404786101,4373637871,4393245501,4201927481,7795858346,4116666099,7041637500,3960089652,5420306115,7876410092,5735296442,3977168773,4279422349,4279461331,4279474239,5623005307,4411401463,5967241188,8055416030,5049005753,7340465584

### O que se aprendeu nesta rodada

- **O seletor não mostra sempre as mesmas 32 listas.** A ordem muda (parece
  seguir as listas abertas por último; ler as páginas de detalhe já embaralha).
  Não dá para separar "listas mostradas" de "escondidas" uma vez só: mapeie os
  itens das 64 listas e mande no `elements/override` a união de (marcadas no
  seletor) + (listas do mapa onde o item está) + (lista nova). Conferido com o
  iPhone 16e: entrou na Black Friday Eletrônicos e continuou em "Minhas
  recomendações", que o seletor escondia, e em "Eletronicos".
- **O card da lista mostra o anúncio vencedor do produto, não o item salvo.**
  `metadata.id` pode ser outro anúncio; o item salvo é o que está em
  `metadata.bookmarks_id` (`MK-1-<usuário>-I-<MLB salvo>-<lista>`). Em
  "Minhas recomendações", 193 dos ~296 cards estavam assim. Para o mapa de
  listas, use o MLB do `bookmarks_id`, não o `metadata.id`. Nesta rodada o mapa
  usou `metadata.id`; o risco é pequeno porque os itens novos vieram da busca
  (que mostra o vencedor), e a conferência abaixo não achou perda.
- **O total das listas cai sozinho.** Entre o começo e o fim, 11 listas que não
  eram alvo perderam de 1 a 11 no total (ex.: "Consoles para GTA 6" 27 → 26,
  com os mesmos 24 cards visíveis). Os itens que "sumiram" dos cards eram troca
  de anúncio vencedor (ex.: Garmin Forerunner 165 continua em Eletronicos e
  Smartwatch, salvo como 5322153905 e 7650821400) ou anúncios encerrados que não
  aparecem como card. Nenhum era item incluído ou removido nesta rodada, e o
  DELETE por `bookmarks_id` não mexeu nas outras listas (o "Relogio Smartwatch
  Ip68" saiu da Black Friday Feminina e continua em Smartwatch).
- **Sem `<meta name="csrf-token">` na página do hub** (ela abre como "Error!"):
  o token sai do HTML de `/bookmarks/wishlist/hub/detail/<id>`.
- **`Runtime.evaluate` tem 45 s:** rode laços longos sem `await` no fim
  (`(async()=>{…})()`), guarde o progresso em `window` e consulte depois.
