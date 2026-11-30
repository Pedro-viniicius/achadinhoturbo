# Especificação de UI/UX: Listas de afiliados do Mercado Livre

Rascunho de CAs do lead (CA1, CA3, CA4, CA5 e os estados). Plano do arquiteto em paralelo: `docs/produto/planos/listas-afiliado-ml.md`. Onde esta spec e o plano divergirem, vale o plano. Só apresentação: a leitura das listas pela extensão, o rascunho de dados e a regra de publicar são do plano. Tokens e classes: nenhum novo (`.card.conexao`, `.secao`, `.estado-pill`, `.estado-linha`, `.chip`, `.tabela`, `.copia`, `.dica`, `.vazio`, `button.pri/leve/perigo`).

## Objetivo e usuário

O dono (não técnico, no computador, com pressa) criou 11 listas públicas no Mercado Livre e quer: ver todas num lugar, pegar o link de cada uma e colar nas mensagens dos grupos "Desejo de Menina" e "Garimpo da Black". Não quer abrir o Mercado Livre, nem saber o que é "extensão" além de "o Chrome precisa estar aberto e logado".

Vocabulário na interface: **"Listas de afiliados"** (nome do Mercado Livre), **"pública"** e **"privada"**. Nunca "endpoint", "scraping", "sessão", "cookie". "Lista de produtos" e "Favoritos" não aparecem em lugar nenhum (CA3).

## Fluxo

1. **Conexões > Mercado Livre > "Listas de afiliados"**: o painel lê as listas sozinho ao abrir a seção (se a última leitura tem mais de 10 min ou nunca houve) e mostra a tabela. "Atualizar" lê de novo na hora.
2. Cada lista pública tem **"Copiar link"**. Cada lista privada tem **"Tornar pública e pegar o link"**, que abre uma confirmação (CA4).
3. **Disparar mensagem**: sob o campo de texto, "Inserir link de uma lista" escolhe uma lista pública, e o painel põe "nome da lista + link" no texto, na posição do cursor (CA5). O dono envia como qualquer mensagem.

Por que em Conexões e não em item próprio no menu: a leitura depende da extensão e da conta (é "estado de conexão"), e o menu já tem 13 itens. Por que também em Disparar mensagem: é onde o link é usado; ir até Conexões, copiar e voltar é o caminho longo. Disparo manual (um produto) e Disparo automático (ofertas) ficam fora: lista não é oferta.

## Layout (mobile e desktop)

### 1. Conexões: nova `<section class="secao" id="ml-listas" aria-labelledby="ml-lst-h">` no cartão Mercado Livre, **depois** de "Extensão do Chrome"

(depois, porque o estado dela depende da extensão e da etiqueta; o dono já passou por essas duas.)

De cima para baixo:

1. `<h3 id="ml-lst-h">Listas de afiliados</h3>` + ajuda `?` (`conexoes.listas`).
2. `.desc`: "São as listas de produtos que você criou na sua conta do Mercado Livre. Cada lista pública tem um link para colar nas mensagens dos grupos."
3. Linha de contexto (`.dica`): "Conta lida: etiqueta **achadosmenicas**" (nome da etiqueta cadastrada cuja conta foi conferida; omitir se o plano não informar). Botão **"Atualizar"** (padrão, `button`) na mesma `.linha`, com "Última leitura: dd/mm hh:mm" ao lado (`.dica`).
4. `.estado-linha` `role="status"` (todos os estados abaixo; só um por vez).
5. Quando há listas: **tabela** (`.tabela` com `<caption class="so-leitor">Listas de afiliados da sua conta</caption>`):

| Lista | Produtos | Situação | Link |
|---|---|---|---|
| Perfumes Femininos | 150 | Pública | `meli.la/…` + **Copiar link** |
| Lista antiga | 12 | Privada | **Tornar pública e pegar o link** |

   - Ordem: públicas primeiro (A–Z), depois privadas (A–Z). Quem vai usar é a pública.
   - Situação é `.chip` com texto ("Pública" / "Privada"), nunca só cor. Lista pública com 0 produtos ganha um segundo chip "Vazia".
   - Link: texto curto em `.mono` com `overflow-wrap:anywhere`; botão Copiar com `aria-label="Copiar o link da lista Perfumes Femininos"`. Após copiar: toast "Link copiado" (já existe `aviso('Copiado')`; reusar o padrão).
   - Lista pública **sem link** devolvido pelo Mercado Livre: célula "Sem link ainda. Clique em Atualizar." (não inventar link.)
   - Contagem no topo da tabela: "11 listas públicas e 3 privadas." (singular/plural correto.)
6. Rodapé `.dica` fixo: "Só entram Listas de afiliados. Listas de produtos e Favoritos não aparecem aqui."

**Mobile 375 px:** a tabela vira cartões empilhados (um `<li>` por lista; nome em negrito, linha "150 produtos · Pública", botão em largura total, alvo >= 44 px). Se o projeto já tem padrão de tabela-em-cartão no `style.css`, reusar; senão `display:block` por linha com `data-rotulo`. Sem rolagem horizontal; nome longo quebra (`overflow-wrap:anywhere`).
**Desktop 1280 px:** tabela na largura do cartão; botão da coluna Link alinhado à direita.

### 2. Confirmação de lista privada (CA4)

Clicar em "Tornar pública e pegar o link" **não faz nada ainda**: abre `confirm()`-equivalente do projeto (hoje `confirm()` nativo em "Gerar novo token"; reusar o mesmo mecanismo para consistência, ou `#dlg` se o dev já tiver helper de diálogo com foco no "Cancelar"):

- Título/primeira linha: "Tornar pública a lista “{nome}”?"
- Corpo: "Para pegar o link, o Mercado Livre precisa deixar esta lista pública. Qualquer pessoa com o link vai ver a lista, e ela também aparece no seu perfil de afiliado. Você pode voltar a deixá-la privada lá no Mercado Livre."
- Botões: **"Cancelar"** (padrão, foco inicial) e **"Tornar pública e pegar o link"** (`perigo`, não `pri`: ação com efeito fora do painel).
- Enquanto roda: botão da linha "Publicando…" desabilitado, `aria-busy`. Sucesso: a linha vira Pública com o link e toast "Lista “{nome}” agora é pública. Link pronto para copiar." Erro: `.estado-linha` "Não consegui tornar a lista pública. Ela continua privada. Tente de novo em instantes." (o plano garante que continua privada; se não garantir, trocar o texto por "Confira no Mercado Livre se ela ficou pública.").
- Nunca publicar em lote, nunca ao carregar a seção, nunca por "Atualizar". Não existe botão "Publicar todas".

### 3. Disparar mensagem: "Inserir link de uma lista" (`public/disparos.js`, `paginaDispararMensagem`)

Dentro de `#mg-sec-msg`, **entre** o `.linha` com a dica de formato e o fieldset da imagem; só no tipo "Mensagem" (não na enquete). Uma `<label class="campo">` com `<select id="mg-lista">`:

- Rótulo: "Inserir link de uma lista" + ajuda `?` (`mensagem.lista`).
- Primeira opção: "Escolha uma lista…" (valor vazio).
- Opções: só listas **públicas, com link e com 1 ou mais produtos**: "Perfumes Femininos (150 produtos)".
- Botão ao lado, **"Inserir no texto"**, desabilitado até escolher. Ao clicar: insere no cursor do `#mg-texto` (se vazio, no fim; com linha em branco antes se já houver texto) o bloco `Perfumes Femininos\nhttps://meli.la/xxxx`, devolve o foco ao textarea com o cursor depois do link, atualiza contador e prévia (disparar o evento `input`). Se passar de 4096, não insere e mostra "Não coube no texto. Apague algo e tente de novo." (`#mg-texto-dica`/`role=status`).
- Nunca lista privada aqui. Se só houver privadas ou nenhuma lista: select desabilitado com "Nenhuma lista pública" e `<small>` "Veja as suas listas em Conexões." com link `#conexoes`.
- As listas vêm do que já foi lido (cache do servidor); **este select não dispara leitura pelo Mercado Livre** nem publica nada. Se a leitura tem mais de 24 h, `<small>` "Lista lida em dd/mm. Atualize em Conexões se criou listas novas."

## Estados (seção em Conexões)

Cada um aparece na `.estado-linha` (`.aviso` quando exige ação do dono), com o botão "Atualizar" conforme indicado. Só um por vez, na prioridade da tabela. O select de Disparar mensagem usa o mesmo estado para a dica: quando não há listas utilizáveis, mostra "Nenhuma lista pública" e o link para Conexões.

| Estado | Texto | Tabela | Atualizar |
|---|---|---|---|
| Sem etiqueta cadastrada | "Cadastre uma etiqueta acima. As listas são lidas da conta dela." | não | desabilitado |
| Extensão ausente ou desconectada | "A extensão do Chrome não está conectada. Abra o Chrome com a extensão e tente de novo." (mesma causa da linha da extensão logo acima; não repetir o último erro técnico) | mantém a última leitura, com "Última leitura: dd/mm hh:mm (pode estar desatualizada)" | habilitado |
| Mercado Livre deslogado | "O Chrome não está logado no Mercado Livre. Entre na sua conta lá e clique em Atualizar." + link `https://www.mercadolivre.com.br` `target=_blank rel="noopener"` | idem acima | habilitado |
| Conta diferente da etiqueta | "O Chrome está logado em outra conta do Mercado Livre, não na da etiqueta achadosmenicas. Entre na conta certa e clique em Atualizar." Não mostrar listas desta leitura, **nem as antigas**, para não confundir: a tabela some. | não | habilitado |
| Lendo | "Lendo as suas listas…" (`aria-busy` na seção; botão "Atualizar" desabilitado com texto "Lendo…"). Com leitura antiga, a tabela fica visível, esmaecida (`opacity:.6`). Só a primeira vez, sem tabela, mostra 3 linhas-esqueleto simples ou só o texto. | — | desabilitado |
| Nenhuma lista | `.vazio` "Nenhuma Lista de afiliados nesta conta ainda. Crie uma no Mercado Livre (Central de Afiliados) e clique em Atualizar." | não | habilitado |
| Só privadas | tabela normal + `.estado-linha` "Nenhuma lista pública ainda. Você pode tornar uma pública com o botão da linha." | sim | habilitado |
| Erro ao ler | "Não consegui ler as listas agora. Tente de novo; se continuar, veja se a extensão está na versão mais nova em chrome://extensions." | mantém a última leitura | habilitado |
| Lida com sucesso | "Pronto: 11 listas públicas e 3 privadas." (some em 5 s; a contagem fica no item 5 do layout) | sim | habilitado |
| Lista pública com 0 produtos | chip "Vazia"; link existe mas "Copiar link" fica desabilitado com `title`/`aria-describedby` "Lista sem produtos: não vale enviar." Não entra no select de Disparar mensagem. | linha normal | — |
| Conteúdo longo | nome com 100+ caracteres quebra; 150+ listas: tabela rola dentro do cartão com `max-height:420px` e cabeçalho fixo, ou paginação do projeto se já houver | — | — |

Estados de Disparar mensagem: `select` carregando = desabilitado com "Carregando listas…"; erro de leitura = "Não consegui carregar as listas." e o link para Conexões; nada disso bloqueia o envio da mensagem.

Hover, foco e ativo: os dos botões e inputs existentes (`:focus-visible` com `--primary-text`). Nenhuma animação nova (esmaecer é só opacidade, sem transição).

## Textos da interface (lista completa)

Em `public/conexoes.js`, dentro de `TEXTOS_CONEXOES` (novo bloco `listas`), e em `public/disparos.js`, em `TEXTOS_DISPAROS.mensagem`:

- Título: "Listas de afiliados"; descrição e rodapé: acima.
- Botões: "Atualizar", "Lendo…", "Copiar link", "Tornar pública e pegar o link", "Publicando…", "Cancelar", "Inserir no texto".
- Chips: "Pública", "Privada", "Vazia".
- Colunas: "Lista", "Produtos", "Situação", "Link".
- Plural de produtos: "1 produto", "150 produtos", "0 produtos".
- Toasts: "Link copiado"; "Lista “{nome}” agora é pública. Link pronto para copiar."
- Estados: os da tabela acima, frases completas.
- Disparar mensagem: "Inserir link de uma lista", "Escolha uma lista…", "Nenhuma lista pública", "Veja as suas listas em Conexões.", "Carregando listas…", "Não consegui carregar as listas.", "Não coube no texto. Apague algo e tente de novo."
- Ajuda `?` (`public/ajuda.js`, `TIPS`):
  - `conexoes.listas`: "Mostra as Listas de afiliados da sua conta do Mercado Livre (não as listas de produtos nem os Favoritos). Usa a extensão do Chrome, que precisa estar aberta e logada na conta da sua etiqueta. Cada lista pública tem um link para colar nas mensagens. Uma lista privada só ganha link se você a tornar pública, e o painel sempre pergunta antes."
  - `mensagem.lista`: "Põe no texto o nome e o link de uma das suas listas públicas do Mercado Livre. As listas são lidas em Conexões."
  - `LEIA_MAIS`: `conexoes.listas` aponta para o capítulo de Conexões (`primeiros-passos/extensao` já existe para a extensão; usar o âncora da nova seção do capítulo); `mensagem.lista` para o capítulo de Disparar mensagem.

## Acessibilidade

- Seção com `aria-labelledby`; tabela real com `<caption>` e `<th scope="col">`; botões com `aria-label` que levam o nome da lista (cada "Copiar link" tem destino próprio).
- Estados em `.estado-linha role="status"` (leitor de tela anuncia sem roubar o foco); durante a leitura, `aria-busy="true"` na seção.
- Situação por texto no chip (cor nunca é o sinal único); contraste dos chips e dos avisos reaproveita os tokens já aprovados (`--ok`, `--warn`, `--text`).
- Confirmação: foco inicial em "Cancelar"; Esc cancela; ao fechar, o foco volta ao botão que abriu (ou, se a linha mudou, ao nome da lista).
- Depois de publicar com sucesso, o foco vai para o "Copiar link" da mesma linha.
- Alvos de toque >= 44 px em 375 px (botões da lista em cartões, largura total).
- Select e botão de Disparar mensagem com rótulo visível; link para Conexões é `<a>` nativo.
- `prefers-reduced-motion`: nada animado.

## O que o dev precisa implementar

Dados que a tela assume (o plano define a rota e o formato exatos; se divergirem, ajustar a tela): lista de `{ id, nome, produtos (número), publica (booleano), link (texto ou vazio) }`, mais `lida_em`, e um estado da leitura: `ok | sem_etiqueta | extensao_off | deslogado | conta_diferente | erro`, com a conta lida. Ações: ler (Atualizar), publicar uma lista por `id` (só após confirmação). O painel só desenha e pergunta.

1. `public/conexoes.js`: seção `ml-listas` (`paginaListasAfiliado`) com todos os estados acima; leitura ao abrir se vencida (10 min); repintar o estado quando a extensão muda (`pintarEstadoML` já roda a cada 3 s: reusar para o caso "extensão desconectada" sem nova leitura); confirmação antes de publicar; Copiar com `navigator.clipboard` (o padrão de `[data-c]`).
2. `public/disparos.js`: select e botão "Inserir no texto" na `paginaDispararMensagem`, só tipo Mensagem; reaproveita a lista em cache (`S.listasML` ou equivalente) sem chamar a leitura.
3. `public/ajuda.js`: `TIPS` e `LEIA_MAIS` para `conexoes.listas` e `mensagem.lista`.
4. `public/docs/cap-comecar.js` ou `cap-conta.js` (onde está o capítulo de Conexões e da extensão) e `public/docs/cap-disparos.js` (capítulo 8, Disparar mensagem): parágrafo curto e a regra "nunca publica sozinho". `README.md` com uma linha. Se algum número aparecer nos dois (10 min, 24 h, 4096), entra em `FATOS` de `test/docs.test.js`. Estados novos de conexão: `public/docs/cap-referencia.js` (`estados`/`motivos`) se o plano criar motivos novos.
5. `public/style.css`: no máximo uma regra para a lista em cartões no mobile e para o `max-height` da tabela; nenhum token novo.

## Arquivos de apresentação afetados

`public/conexoes.js`, `public/disparos.js`, `public/ajuda.js`, `public/docs/cap-*.js` (Conexões e Disparar mensagem), `public/style.css` (mínimo), `README.md`, `test/docs.test.js` (só `FATOS`, se couber). Não afeta menu (`index.html`).

## Perguntas em aberto

1. **O plano consegue distinguir "sem sessão", "conta diferente" e "extensão fora"?** A spec assume que sim; se o Mercado Livre não disser qual conta está logada, o estado "Conta diferente" não existe e vira "sem lista ou erro". Dizer ao dono é melhor do que mostrar listas da conta errada.
2. **Tornar pública é reversível pelo painel?** A spec diz que o dono volta a deixar privada no Mercado Livre. Se o plano trouxer o botão "Tornar privada", entra como ação leve com a mesma confirmação.
3. **A leitura é automática ao abrir a seção?** Assumido sim (10 min de validade). Se for cara para o Mercado Livre, trocar por leitura só no clique em "Atualizar" e mostrar o estado "Ainda não li as suas listas".
4. **Mensagem com a lista deve levar a etiqueta/atribuição?** O link meli.la da lista já é do afiliado; o painel não reescreve nem acrescenta nada. Confirmar com o dono se quer um texto padrão (ex.: "Veja a lista: …") além do nome.
5. **Atalho por grupo:** o dono falou em dois grupos ("Desejo de Menina" e "Garimpo da Black"). Esta spec não amarra lista a grupo; a escolha é do dono na mensagem. Se quiser "as 8 listas femininas vão para o Desejo de Menina", é entrega futura.
