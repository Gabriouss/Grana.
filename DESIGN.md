---
name: Grana.
description: Registro de finanças pessoais que você conta — por voz ou por nota fiscal — não preenche.
colors:
  deep-petroleum: "#052229"
  raised-tide: "#0b2d35"
  sea-foam-white: "#effffa"
  soft-kelp: "#a6d9ce"
  faint-kelp: "#7fa9a0"
  working-teal: "#1fa98d"
  instrument-mint: "#aeffe3"
  abyss-teal: "#04475c"
  clear-green: "#74e291"
  calm-cyan: "#00a6ca"
  rule: "rgba(175,255,227,0.14)"
  rule-strong: "rgba(175,255,227,0.26)"
  danger: "#e08a7d"
typography:
  display:
    fontFamily: "NeueMachina-Regular, sans-serif"
    fontSize: "28px"
    lineHeight: 1.2
    letterSpacing: "0.2px"
  title:
    fontFamily: "NeueMachina-Regular, sans-serif"
    fontSize: "20px"
    lineHeight: 1.25
    letterSpacing: "0.3px"
  body:
    fontFamily: "NeueMachina-Regular, sans-serif"
    fontSize: "16px"
    lineHeight: 1.45
    letterSpacing: "0.5px"
  label:
    fontFamily: "NeueMachina-Regular, sans-serif"
    fontSize: "14px"
    lineHeight: 1.35
    letterSpacing: "0.7px"
  small:
    fontFamily: "NeueMachina-Regular, sans-serif"
    fontSize: "12px"
    lineHeight: 1.4
    letterSpacing: "0.6px"
  display-persuasao:
    fontFamily: "NeueMachina-Regular, sans-serif"
    fontSize: "clamp(34px, 2.6vw + 16px, 56px)"
    lineHeight: "clamp(40px, 2.8vw + 20px, 64px)"
  display-persuasao-compacto:
    fontFamily: "NeueMachina-Regular, sans-serif"
    fontSize: "clamp(26px, 6vw, 32px)"
    lineHeight: "clamp(33px, 7.4vw, 41px)"
  display-fechamento:
    fontFamily: "NeueMachina-Regular, sans-serif"
    fontSize: "clamp(32px, 3.2vw, 52px)"
    lineHeight: 1.08
rounded:
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "22px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
  xxl: "28px"
components:
  button-primary:
    backgroundColor: "{colors.sea-foam-white}"
    textColor: "{colors.deep-petroleum}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "14px 20px"
  button-primary-hover:
    backgroundColor: "{colors.sea-foam-white}"
    textColor: "{colors.deep-petroleum}"
  button-cta:
    backgroundColor: "{colors.working-teal}"
    textColor: "{colors.deep-petroleum}"
    typography: "{typography.body}"
    rounded: "{rounded.pill}"
    padding: "16px 28px"
  card:
    backgroundColor: "{colors.deep-petroleum}"
    textColor: "{colors.sea-foam-white}"
    rounded: "{rounded.lg}"
    padding: "16px"
  card-raised:
    backgroundColor: "{colors.raised-tide}"
    textColor: "{colors.sea-foam-white}"
    rounded: "{rounded.xl}"
    padding: "20px"
  glass-card:
    blur: "28px"
    backgroundTop: "rgba(20, 38, 44, 0.44)"
    backgroundBottom: "rgba(10, 22, 27, 0.58)"
    borderColor: "rgba(255, 255, 255, 0.11)"
    specularTop: "rgba(255, 255, 255, 0.22)"
    solidFallback: "{colors.raised-tide}"
---

# Design System: Grana.

## Overview

**Creative North Star: "The Confessional Ledger"**

Você conta o que aconteceu com seu dinheiro — falando no app, falando no
widget com o app fechado, apontando a câmera pra uma nota — e o Grana.
escuta sem julgar.
Não existe vermelho de alarme pra gasto, não existe tom de erro pra ter
saído dinheiro da conta: "saída" usa ciano, a mesma família cromática de
"entrada", porque gastar não é um erro a ser sinalizado. A superfície é
água escura e calma — petróleo profundo, quase preto — com um brilho menta
pontual fazendo o papel de agulha de bússola: aparece exatamente onde a
atenção precisa ir (marca, ação primária, valor em foco) e some no resto.

O sistema é deliberadamente contido. Não é uma planilha utilitária — a
personalidade entra pela tipografia de marca (Neue Machina) e pelo ritmo
generoso de espaço, não por densidade de dado. E não é um banco tradicional
nem um fintech gamificado: sem confete, sem selo, sem urgência fabricada.
Confiança aqui vem de consistência silenciosa, não de efeito.

**Key Characteristics:**
- Fundo quase preto, petróleo profundo — nunca branco, nunca cinza neutro.
- Menta e ciano carregam toda a marca; vermelho não existe no vocabulário.
- Números monetários sempre tabulares — não podem "dançar" ao atualizar.
- Neue Machina é a ÚNICA fonte do produto, ponto a ponto — marca, títulos,
  corpo, campos, controles, valores. Nunca a fonte do sistema, nunca outra
  família em lugar nenhum, em plataforma nenhuma.
- Superfícies ficam chapadas por padrão; sombra é reservada pra sinalizar
  algo genuinamente flutuando sobre o resto (ver Elevation & Depth).

## Colors

Paleta de duas famílias: água escura pra superfície, menta/ciano pra tudo
que precisa de atenção. Sem cinza neutro em lugar nenhum — mesmo o texto
secundário é um verde-água dessaturado, não um cinza.

### Primary
- **Working Teal** (#1fa98d): ação primária em contexto de persuasão (CTA da landing page) — o verde mais saturado da paleta, reservado pra esse único papel.
- **Instrument Mint** (#aeffe3): cor-base da marca. É também a base de `rule`/`rule-strong` (este mesmo tom em alfa 0,14 e 0,26) — toda borda e divisória do app é, na origem, esta cor diluída.

### Secondary
- **Abyss Teal** (#04475c): fundo de círculos de ícone e superfícies de destaque secundário — mais escuro que Raised Tide, mais saturado que Deep Petroleum.

### Neutral
- **Deep Petroleum** (#052229): fundo de tela. Também fundo de trilhos e poços (segmented control, barra de orçamento).
- **Raised Tide** (#0b2d35): cards, folhas, chips, menus — tudo que se eleva sobre o fundo.
- **Sea Foam White** (#effffa): texto primário. Também vira FUNDO em superfícies invertidas — botão de salvar, FAB, toast.
- **Soft Kelp** (#a6d9ce): links e ações textuais discretas.
- **Faint Kelp** (#7fa9a0): texto secundário, placeholder, ícone inativo. Contraste medido: ~5,6:1 sobre Raised Tide, ~6,4:1 sobre Deep Petroleum — dentro de AA (4,5:1) nas duas superfícies onde é usado.

### Estado (dados, não decoração)
- **Clear Green** (#74e291): entrada de dinheiro, valor positivo.
- **Calm Cyan** (#00a6ca): saída de dinheiro. Deliberadamente ciano — não vermelho. Ver a Regra abaixo.

### Named Rules
**The No-Red Rule.** Vermelho não existe no vocabulário de **dado financeiro**. Saída de dinheiro usa Calm Cyan, não uma cor de alerta — o produto nunca trata "você gastou" como um evento negativo a ser sinalizado.

Duas cores ficam fora dessa regra, as duas por função e não por decoração:

- **Danger** (#e08a7d): ação destrutiva e estado de atraso — excluir conta, excluir cartão, erro de reautenticação, fatura "Atrasada". É um salmão dessaturado, não um vermelho de alarme, e mede 6,39:1 sobre Deep Petroleum e 5,62:1 sobre Raised Tide. Nunca aparece em valor de gasto: a fronteira é "isto vai destruir algo ou já venceu", não "isto é dinheiro saindo". Substituiu um `#bb6b60` cru (a cor da categoria Alimentação, reaproveitada por engano) que dava 3,74:1, abaixo do AA.
- **Verde do WhatsApp** (#25D366): num botão que abre o WhatsApp de verdade — cor emprestada com propósito funcional, citada como exceção no próprio comentário do código. **Esses botões estão ocultos desde 05/09/2026**, pelo interruptor remoto `whatsapp`, e a exceção fica registrada para o caso de o canal voltar; não usar essa cor em nenhum lugar novo.

**The Mint-Is-Rare Rule.** Instrument Mint é a cor mais chamativa da paleta e por isso a mais restrita — marca, ação em foco, valor em destaque. Se ela aparece em mais de um ou dois lugares na mesma tela, algo que devia ser silencioso está gritando.

## Typography

**Única fonte do produto:** Neue Machina — Light e Regular, os dois únicos
pesos que existem como arquivo (`NeueMachina-Light.otf`,
`NeueMachina-Regular.otf`, carregados via `expo-font` em `app/_layout.tsx`).
Isto vale em TODO texto do app, em toda plataforma, sem exceção: marca,
títulos, corpo, campo, controle, rótulo, metadado, valor monetário.

**Character:** a voz geométrica do Grana. é a interface inteira, não um
acento reservado a momentos de assinatura. Nenhum papel tipográfico usa
fonte do sistema (San Francisco, Roboto, `system-ui`) — essa era uma
decisão de uma rodada anterior, revertida a pedido explícito do autor, e a
regra agora é permanente: **proibido qualquer fonte que não seja Neue
Machina**, em qualquer papel, em qualquer plataforma. Dynamic Type/sp
continuam funcionando normalmente com fonte customizada — o React Native
escala texto de qualquer família — então não há trade-off de acessibilidade
nessa escolha.

### Hierarchy
Escala única de 5 tamanhos, igual em celular, tablet e web (aprovada pelo Gabriel em 15/12/2026; `type` em `lib/theme.ts`):
- **Valor** (28px, Regular, tabular): valor principal da tela e entrada de quantia.
- **Título** (20px, Regular, lh 1.25): título de tela, folha e modal; valor em destaque de um bloco.
- **Corpo** (16px, Regular, lh 1.45): corpo, campo, botão e título de bloco (`textStyles.tituloBloco`).
- **Apoio** (14px, Regular ou Light, lh 1.35): texto de apoio, valor de linha, rótulo de controle e ação secundária só em texto, sem fundo (`type.acaoSecundaria`: Cancelar, Pular, Desfazer).
- **Legenda** (12px, Light, lh 1.4): metadado e selo; piso, nada interativo abaixo dele.

Título de bloco nunca é menor que os itens do bloco: a diferença entre título e item vem do peso (Light/Regular) e da cor, não do tamanho. `fontSize` literal fora da escala é drift.
- **Display de persuasão** (Neue Machina Regular, fluido, só na landing page): três degraus acima de tudo o que o app usa, porque uma dobra de tela cheia precisa de um título que ocupe a cena, e o corpo de 24px vira um bloquinho perdido no meio de 1080px. `clamp(34px, 2.6vw + 16px, 56px)` no H1 do herói amplo, `clamp(26px, 6vw, 32px)` na variante compacta dele, `clamp(32px, 3.2vw, 52px)` no título do fechamento. Fora da landing este degrau não existe: numa tela de app ele seria drift, não escala.

### Named Rules
**The Only-Font Rule.** Neue Machina é a única fonte do produto — sem exceção, sem "fonte de sistema pro corpo", sem fallback que vaze pra tela. Qualquer PR/edição que introduza `fontFamily: 'System'`, `'sans-serif'`, `'system-ui'`, `Platform.select` de fonte, ou qualquer nome de família que não seja `NeueMachina-Light`/`NeueMachina-Regular` em `lib/theme.ts` está quebrando a marca, não fazendo acessibilidade — reverta, não documente como aceito. Só existem DOIS pesos (Light/Regular); não existe um terceiro degrau nem arquivo bold, e `fontWeight` nunca deve ser usado (o nativo ignora, a web sintetiza um falso negrito).

**The Tabular Rule.** Todo valor monetário usa `fontVariant: ['tabular-nums']`. Sem isso, dígitos de largura variável fazem o número "dançar" visualmente a cada atualização — inaceitável numa tela que existe pra mostrar dinheiro.

## Layout

Toda plataforma usa classes de janela (`compacto` <768px, `medio` 768–1279px, `amplo` ≥1280px), inclusive iPad Split View, Android multiwindow e aparelhos dobráveis. Compacto permanece em uma coluna; médio pode reestruturar cards em duas colunas ou modal central; amplo comporta até três colunas. A web usa SideNav em médio/amplo. No nativo, a própria navegação do sistema decide tab bar, Navigation Bar ou sidebar adaptável.

Ritmo padrão do corpo de tela: `padding` 16px, `gap` entre blocos 16px no celular e na web, 16px dentro do bloco e 24px antes de um título de seção solto (token `screenRhythm`, respiro aprovado em 15/12/2026). Card de destaque em largura cheia usa `padding` 16px, borda 1px — a mesma receita em toda tela principal, depois de uma consolidação que unificou paddings de 12/16/20 que cada tela tinha herdado de sessões diferentes.

## Elevation & Depth

Duas filosofias coexistem, por modo — e isso é decisão, não inconsistência.

**Operar (telas do app, pós-login):** chapado por padrão. A maioria dos cards não tem sombra nenhuma — só borda de 1px em `rule`. Sombra é reservada pra sinalizar algo que está genuinamente flutuando sobre o resto do conteúdo: o menu do FAB, o próprio FAB, o toast. Três receitas nomeadas, sem uma quarta variação improvisada.

**Persuadir (landing page pública):** pode pesar mais. Cards de recurso, o cartão do herói e o card de "Livre para Gastar" usam sombra suave e profunda (`0 16px 40px -12px rgba(0,0,0,0.5)`) porque a landing precisa competir por atenção antes de haver qualquer confiança estabelecida — o mesmo motivo que não se aplica a uma tela que a pessoa já abre todo dia.

### Shadow Vocabulary
As receitas vivem em `sombras`, em `lib/theme.ts`, e `__tests__/corpus-design-system.ts`
recusa qualquer `boxShadow` escrito à mão fora de lá. Esta lista descreve o que cada
uma é para; o valor está no código, que é onde ele passou a ser verificável.

**Operar (telas do app) — só o que flutua SOBRE o conteúdo:**
- `sombras.menu` — menu suspenso do FAB (Android elevation 8).
- `sombras.flutuante` — o botão de ação flutuante em si (Android elevation 6).
- `sombras.toast` — notificação toast (Android elevation 6).
- `sombras.barraAbas` — a barra flutuante de navegação. Mais forte que a do FAB porque atravessa a largura toda e passa por cima de conteúdo de contraste variável.
- `sombras.abaCentral` — a aba do Granabô. Só sombra escura de apoio, sem brilho em volta (pedido do Gabriel, 21/12/2026); o brilho verde fica na casca, no render 3D.
- `sombras.conquista` — o cartão de conquista desbloqueada, que entra por cima de tudo.
- `sombras.painelFlutuante` — painel grande sobre tudo: o Granabô em tela e o painel do menu da landing.
- `sombras.vidroCartao`, `sombras.vidroHeroi`, `sombras.vidroFlutuante` e `sombras.fioEspecular`: receitas do Vidro B aprovado na versão 2.2.1 para cartões, destaque herói e camadas flutuantes em `SuperficieVidro`.

**Persuadir (landing pública) — pode pesar mais, e pode ter cor:**
- `sombras.cardPersuasao` — cards de recurso, cena de dor, FAQ, "Livre para Gastar".
- `sombras.cardHeroi` — moldura de dispositivo/navegador, o maior destaque da página.
- `sombras.navGatilho` / `sombras.navGatilhoHover` — o gatilho do menu flutuante. Único controle de navegação do sistema com glow de cor.
- `sombras.ctaPrimario` / `sombras.ctaPrimarioHover` — o CTA da landing.
- `sombras.planoDestaque` / `sombras.planoDestaqueHover` — o card do plano em destaque.

Duas correções vieram da auditoria de 08/09/2026. A barra de abas estava
documentada aqui como `0 6px 16px rgba(0,0,0,0.35)` e no código como
`0 10px 30px -8px rgba(0,0,0,0.55)` — prevaleceu o código, que é a tela no ar.
E o painel do Granabô tinha valor próprio a 4px e 0,05 de alfa do painel da
landing: diferença que ninguém enxerga, existindo só por terem sido escritos
em semanas diferentes. Ficaram sendo `painelFlutuante`, um só.

### Named Rules
**The No-Red Rule.** Vermelho não existe no vocabulário de **dado financeiro**. Saída de dinheiro usa Calm Cyan, não uma cor de alerta — o produto nunca trata "você gastou" como um evento negativo a ser sinalizado.

Duas cores ficam fora dessa regra, as duas por função e não por decoração:

- **Danger** (#e08a7d): ação destrutiva e estado de atraso — excluir conta, excluir cartão, erro de reautenticação, fatura "Atrasada". É um salmão dessaturado, não um vermelho de alarme, e mede 6,39:1 sobre Deep Petroleum e 5,62:1 sobre Raised Tide. Nunca aparece em valor de gasto: a fronteira é "isto vai destruir algo ou já venceu", não "isto é dinheiro saindo". Substituiu um `#bb6b60` cru (a cor da categoria Alimentação, reaproveitada por engano) que dava 3,74:1, abaixo do AA.
- **Verde do WhatsApp** (#25D366): num botão que abre o WhatsApp de verdade — cor emprestada com propósito funcional, citada como exceção no próprio comentário do código.

**The Mint-Is-Rare Rule.** Instrument Mint é a cor mais chamativa da paleta e por isso a mais restrita — marca, ação em foco, valor em destaque. Se ela aparece em mais de um ou dois lugares na mesma tela, algo que devia ser silencioso está gritando.

## Typography

**Única fonte do produto:** Neue Machina — Light e Regular, os dois únicos
pesos que existem como arquivo (`NeueMachina-Light.otf`,
`NeueMachina-Regular.otf`, carregados via `expo-font` em `app/_layout.tsx`).
Isto vale em TODO texto do app, em toda plataforma, sem exceção: marca,
títulos, corpo, campo, controle, rótulo, metadado, valor monetário.

**Character:** a voz geométrica do Grana. é a interface inteira, não um
acento reservado a momentos de assinatura. Nenhum papel tipográfico usa
fonte do sistema (San Francisco, Roboto, `system-ui`) — essa era uma
decisão de uma rodada anterior, revertida a pedido explícito do autor, e a
regra agora é permanente: **proibido qualquer fonte que não seja Neue
Machina**, em qualquer papel, em qualquer plataforma. Dynamic Type/sp
continuam funcionando normalmente com fonte customizada — o React Native
escala texto de qualquer família — então não há trade-off de acessibilidade
nessa escolha.

### Hierarchy
Escala única de 5 tamanhos, igual em celular, tablet e web (aprovada pelo Gabriel em 15/12/2026; `type` em `lib/theme.ts`):
- **Valor** (28px, Regular, tabular): valor principal da tela e entrada de quantia.
- **Título** (20px, Regular, lh 1.25): título de tela, folha e modal; valor em destaque de um bloco.
- **Corpo** (16px, Regular, lh 1.45): corpo, campo, botão e título de bloco (`textStyles.tituloBloco`).
- **Apoio** (14px, Regular ou Light, lh 1.35): texto de apoio, valor de linha, rótulo de controle e ação secundária só em texto, sem fundo (`type.acaoSecundaria`: Cancelar, Pular, Desfazer).
- **Legenda** (12px, Light, lh 1.4): metadado e selo; piso, nada interativo abaixo dele.

Título de bloco nunca é menor que os itens do bloco: a diferença entre título e item vem do peso (Light/Regular) e da cor, não do tamanho. `fontSize` literal fora da escala é drift.
- **Display de persuasão** (Neue Machina Regular, fluido, só na landing page): três degraus acima de tudo o que o app usa, porque uma dobra de tela cheia precisa de um título que ocupe a cena, e o corpo de 24px vira um bloquinho perdido no meio de 1080px. `clamp(34px, 2.6vw + 16px, 56px)` no H1 do herói amplo, `clamp(26px, 6vw, 32px)` na variante compacta dele, `clamp(32px, 3.2vw, 52px)` no título do fechamento. Fora da landing este degrau não existe: numa tela de app ele seria drift, não escala.

### Named Rules
**The Only-Font Rule.** Neue Machina é a única fonte do produto — sem exceção, sem "fonte de sistema pro corpo", sem fallback que vaze pra tela. Qualquer PR/edição que introduza `fontFamily: 'System'`, `'sans-serif'`, `'system-ui'`, `Platform.select` de fonte, ou qualquer nome de família que não seja `NeueMachina-Light`/`NeueMachina-Regular` em `lib/theme.ts` está quebrando a marca, não fazendo acessibilidade — reverta, não documente como aceito. Só existem DOIS pesos (Light/Regular); não existe um terceiro degrau nem arquivo bold, e `fontWeight` nunca deve ser usado (o nativo ignora, a web sintetiza um falso negrito).

**The Tabular Rule.** Todo valor monetário usa `fontVariant: ['tabular-nums']`. Sem isso, dígitos de largura variável fazem o número "dançar" visualmente a cada atualização — inaceitável numa tela que existe pra mostrar dinheiro.

## Layout

Toda plataforma usa classes de janela (`compacto` <768px, `medio` 768–1279px, `amplo` ≥1280px), inclusive iPad Split View, Android multiwindow e aparelhos dobráveis. Compacto permanece em uma coluna; médio pode reestruturar cards em duas colunas ou modal central; amplo comporta até três colunas. A web usa SideNav em médio/amplo. No nativo, a própria navegação do sistema decide tab bar, Navigation Bar ou sidebar adaptável.

Ritmo padrão do corpo de tela: `padding` 16px, `gap` entre blocos 16px no celular e na web, 16px dentro do bloco e 24px antes de um título de seção solto (token `screenRhythm`, respiro aprovado em 15/12/2026). Card de destaque em largura cheia usa `padding` 16px, borda 1px — a mesma receita em toda tela principal, depois de uma consolidação que unificou paddings de 12/16/20 que cada tela tinha herdado de sessões diferentes.

## Elevation & Depth

Duas filosofias coexistem, por modo — e isso é decisão, não inconsistência.

**Operar (telas do app, pós-login):** chapado por padrão. A maioria dos cards não tem sombra nenhuma — só borda de 1px em `rule`. Sombra é reservada pra sinalizar algo que está genuinamente flutuando sobre o resto do conteúdo: o menu do FAB, o próprio FAB, o toast. Três receitas nomeadas, sem uma quarta variação improvisada.

**Persuadir (landing page pública):** pode pesar mais. Cards de recurso, o cartão do herói e o card de "Livre para Gastar" usam sombra suave e profunda (`0 16px 40px -12px rgba(0,0,0,0.5)`) porque a landing precisa competir por atenção antes de haver qualquer confiança estabelecida — o mesmo motivo que não se aplica a uma tela que a pessoa já abre todo dia.

### Shadow Vocabulary
- **Menu** (`0 6px 14px rgba(0,0,0,0.20)`, Android elevation 8): menu suspenso do FAB.
- **Flutuante** (`0 6px 12px rgba(0,0,0,0.30)`, Android elevation 6): o botão de ação flutuante em si.
- **Toast** (`0 4px 10px rgba(0,0,0,0.25)`, Android elevation 6): notificação toast.
- **Card de persuasão** (`0 16px 40px -12px rgba(0,0,0,0.5)`, web only): cards de recurso na landing page.
- **Card de herói** (`0 32px 80px -16px rgba(0,0,0,0.55), 0 0 0 1px rgba(174,255,227,0.07)`, web only): o card de maior destaque de uma página persuasiva, flutuando sem moldura de dispositivo (referência: como a Linear expõe telas reais do próprio produto).
- **Barra de abas** (`0 6px 16px rgba(0,0,0,0.35)`): a barra flutuante de navegação (`app/(app)/_layout.tsx`). Mais forte que a receita "Flutuante" do FAB porque ela atravessa a largura toda da tela e passa por cima de conteúdo de contraste variável.
- **Conquista** (`0 10px 28px -12px rgba(0,0,0,0.55)`): o cartão de conquista desbloqueada, que entra por cima de tudo.
- **Nav flutuante da landing** (`0 18px 44px -14px rgba(0,0,0,0.65)` no painel; `0 10px 30px -8px rgba(31,169,141,0.75)` no gatilho, subindo para `0 14px 38px -6px rgba(31,169,141,0.95)` no hover): só na landing (Persuadir), o único lugar do sistema onde um controle de navegação usa glow de cor.

Estas quatro últimas não existiam neste catálogo e foram encontradas por auditoria em 02/09/2026 — o código tinha dez receitas contra as cinco documentadas. Foram catalogadas em vez de consolidadas porque cada uma cobre um objeto genuinamente flutuante e distinto; o que estava errado era o documento, não a tela.

### Named Rules
**The Floating-Only Rule.** Em modo Operar, sombra existe só pra objetos que estão literalmente sobre o conteúdo (menu, FAB, toast) — nunca em um card no fluxo normal da tela. Ver um card comum com sombra numa tela do app é sinal de drift, não de estilo.

## Shapes

Escala de raio única, cinco degraus: 8 / 12 / 16 / 22 / 999 (pílula). Elemento aninhado dentro de outro desconta 2px do raio do pai — por exemplo, a pílula do segmented control usa `sm - 2` dentro de um trilho `sm`, pra a curva interna acompanhar visualmente a externa em vez de competir com ela.

Botão de ação primária dentro do fluxo do app usa raio `md` (12px); o CTA da landing page usa `pill` (999px) — modos diferentes, forma diferente, do mesmo jeito que a elevação muda por modo.

## Components

### Widget Android — lançamento por voz

Na tela inicial do Android, o atalho de voz funciona como extensão do ícone do
aplicativo, não como um card da interface. Por isso ele é a exceção explícita
à regra de reservar o gradiente para a marca: disco perfeitamente circular de
64dp com a rampa horizontal oficial `#B0F7C9 → #22A1C1`.

Repouso e ativo invertem o par círculo/ícone de propósito (pedido do autor,
05/09/2026): no repouso o ícone é escuro (`#052229`) sobre a rampa clara;
"Ouvindo" inverte para fundo petróleo sólido com ícone Instrument Mint —
mesmo padrão que "Lançando" já usava, então os dois estados "o sistema está
fazendo algo" ficam consistentes entre si. "Atenção" mantém fundo petróleo
com o coral reservado só pra essa exceção — nunca reaproveitado no estado
ativo. A forma e o diâmetro não mudam entre estados, evitando salto visual
na grade do launcher.

**Achado em aberto, não corrigido:** a rampa está com `android:angle="0"`
(horizontal), mas o token `brand.gradient` (`lib/theme.ts`) documenta 45°
diagonal, e o SVG-fonte confirma a diagonal. As cores extremas batem exatas;
só o ângulo diverge do documentado.

### Widget Android — central de lançamentos

Barra horizontal de 4 botões-pílula (Entrada, Débito/Pix, Crédito, Boleto),
não mais grade 2×2: o widget mudou de forma (`targetCellWidth="4"
targetCellHeight="1"`, era 2×2) pra caber os 4 lado a lado, mesma barra
visual de "Colar comprovante"/"Escanear nota" na Início. Cada ícone é um
selo circular CHEIO (`#04475C`, mesma receita de `habitoIcone`) com um
glifo simples dentro — seta pra Entrada/Saída, cartão pro Crédito, papel
com linhas pro Boleto — colorido por ação (verde/ciano/menta/branco), nunca
o selo em si. Ícone fica acima do rótulo dentro da pílula, não ao lado: a
largura de ~70dp por pílula não sobra espaço pros dois lado a lado.

### Buttons
- **Shape:** `md` (12px) em contexto de app; `pill` (999px) em CTA de persuasão.
- **Primary (Operar):** fundo Sea Foam White, texto Deep Petroleum — a superfície invertida, mesma receita do FAB e do toast.
- **CTA (Persuadir):** fundo Working Teal, texto Deep Petroleum, sombra colorida por trás (`0 10px 32px -8px rgba(31,169,141,0.6)`) — o único botão do sistema que usa glow de cor, porque só ele precisa competir por clique numa página sem confiança pré-estabelecida.
- **Hover (web):** opacidade 0,88 no botão de app; no CTA, a sombra intensifica e o botão sobe 2px (`translateY(-2px)`).

### Cards / Containers
- **Corner Style:** `lg` (16px) padrão; `xl` (22px) em cartões de maior destaque (herói, "Livre para Gastar").
- **Background:** Deep Petroleum (mesma cor do fundo — usado quando o card só precisa de borda pra se separar) ou Raised Tide (quando precisa se elevar de verdade).
- **Shadow Strategy:** ver Elevation & Depth — depende do modo da superfície.
- **Border:** 1px em `rule` (chapado) ou `rule-strong` (quando precisa de mais presença, como o campo de valor).
- **Internal Padding:** `lg` (16px) padrão, `xl` (20px) em cards de destaque.

### Inputs / Fields
- **Style:** sem moldura fechada — a maioria dos campos usa só uma linha inferior (`borderBottomWidth: 1`) em `rule`/`rule-strong`, não uma caixa completa. O campo de texto livre (colar comprovante) é a exceção, com caixa completa em Deep Petroleum e borda `rule`.
- **Focus (web):** anel de foco na cor Instrument Mint, não o azul padrão do navegador — acessibilidade mantida, cor trocada pra identidade do produto.
- **Prefixo monetário:** "R$" em Faint Kelp, tamanho `destaque` (20px), ao lado do valor em si — nunca dentro do mesmo campo de texto que o número.

### Navigation
- **iOS, Android e web compacto:** barra inferior de vidro do Grana., desenhada
  em JavaScript. **Não é a navegação do sistema** — e isso é uma dívida
  conhecida, não uma escolha estética. As Native Tabs do Expo Router
  (`expo-router/unstable-native-tabs`) foram usadas até 01/09/2026 e removidas
  depois de causarem tela branca muda: quando o componente Fabric falha ao
  remontar, nada renderiza e nenhum erro sobe pro JavaScript. Aconteceu duas
  vezes, a segunda numa build de release, no momento em que o Android recria a
  Activity ao voltar do desbloqueio por digital. Perder ripple e materiais do
  sistema é melhor que repetir aquilo. Reabrir exige validação em aparelho
  físico, nunca inferência de API.
- **Médio/amplo (web E tablet nativo):** trilho lateral customizado (`SideNav`).
  Passou a valer também em iPad e tablet Android quando as Native Tabs saíram —
  antes a trava era `Platform.OS === 'web'`, porque o `sidebarAdaptable` do
  UIKit já entregava a sidebar e ligar as duas daria navegação lateral em
  dobro. Sem concorrente, a trava virou o bug: num iPad a barra flutuante era a
  única navegação, esticada de ponta a ponta com cinco itens `flex: 1`.
- **Iconografia:** Ionicons em toda plataforma — consequência direta da
  remoção acima. Com as Native Tabs, cada aba declarava `sf`/`md` (SF Symbols e
  Material Symbols reais). Volta junto com elas, não antes.
- **Landing:** cabeçalho fixo com blur, logotipo à esquerda e o link "Entrar" à direita. Nada mais mora ali. A navegação pelas dobras (Como funciona, Granabô, Hábitos, Benefícios, Segurança, Preços, Dúvidas) fica num botão flutuante no canto inferior direito, em TODAS as larguras, no mesmo espírito do FAB de lançamentos do app. Rodapé em colunas (Produto, Conta, Transparência) com botão de ícone do Instagram.

  A fileira de atalhos no topo foi retirada por decisão do autor e não volta. Ela existiu, virou um amontoado de sete botões colados uns nos outros, e depois voltou uma vez condicionada a `ehAmplo`, o que a trouxe de volta inteira no desktop. O rodapé é quem cobre a descoberta das seções para quem prefere links persistentes.

### Herói da landing page (assinatura da página)
Uma cena só, de tela cheia: o título principal à esquerda sobre a composição do notebook (três camadas WebP soltas, animadas em `transform`/`opacity`), sem moldura de dispositivo. O título é revelado letra por letra na entrada (revelação progressiva, não um crossfade de bloco inteiro nem scramble de caractere), decisão deliberada pra maximizar impacto na primeira dobra, e `prefers-reduced-motion` faz as letras nascerem visíveis.

Substituiu uma sequência de 4 "capítulos" trocados por scroll, cada um mostrando um canal de registro (voz, WhatsApp, nota fiscal, Livre para Gastar). Os capítulos foram aposentados quando cada canal ganhou dobra própria mais abaixo: a pessoa lia a mesma informação três vezes antes de chegar a qualquer argumento novo. O herói de hoje faz só o trabalho que só ele pode fazer, que é prometer o resultado.

## Do's and Don'ts

### Do:
- **Do** usar Calm Cyan pra saída de dinheiro, nunca vermelho — é a regra de cor mais importante do sistema.
- **Do** manter sombra fora de cards de tela de app; reservar pra menu/FAB/toast.
- **Do** aplicar `fontVariant: ['tabular-nums']` em todo valor monetário, sem exceção.
- **Do** usar Instrument Mint com parcimônia — marca, ação em foco, valor em destaque, nunca decoração de fundo.
- **Do** deixar a landing page (Persuadir) mais pesada visualmente que o app (Operar) — é intencional, não drift.

### Don't:
- **Don't** usar fonte do sistema (ou qualquer fonte que não seja Neue Machina) em lugar nenhum — nem corpo, nem controle, nem campo, nem metadado. E não sintetizar `fontWeight` nos arquivos Light/Regular da marca.
- **Don't** clonar a identidade visual de outro banco/fintech — sem vermelho de alarme, sem badge/confete de gamificação, sem urgência fabricada.
- **Don't** desenhar a interface como planilha utilitária — a voz é a entrada principal; a tela nunca deveria parecer uma ferramenta de contador.
- **Don't** inventar uma nova sombra ad hoc — as receitas em `sombras` (lib/theme.ts) cobrem todo caso real, e o corpus quebra se aparecer um `boxShadow` literal. Receita nova exige uma linha no catálogo, que é exatamente o momento de perguntar se ela precisa existir.
- **Don't** emprestar cor de marca de terceiro sem necessidade funcional — a única exceção (verde do WhatsApp) existe porque o botão literalmente abre o WhatsApp, está documentada como tal no código, e hoje esses botões estão ocultos pelo interruptor remoto.

## Design System 2.2.1 (combinação aprovada B · A · B)

Aprovação oficial em 14/12/2026 sobre três eixos complementares que preservam a identidade escura e silenciosa do Grana.:

1. **Vidro B (Vidro translúcido, `vidro` em `lib/theme.ts` e `components/SuperficieVidro.tsx`):**
   - Desfoque de `28px` com saturação (`155%` em cartões e `165%` em superfícies flutuantes na web; `expo-blur` no nativo para camadas flutuantes e vidro ótico leve com fio especular superior de `1px` para cartões roláveis).
   - Gradientes translúcidos: cartão de `rgba(20, 38, 44, 0.44)` a `rgba(10, 22, 27, 0.58)`, flutuante de `rgba(22, 42, 48, 0.68)` a `rgba(10, 22, 27, 0.78)` e destaque herói com brilho menta sutil (`rgba(31, 169, 141, 0.10)`).
   - Bordas e brilho especular: `bordaSutil` (`rgba(255, 255, 255, 0.11)`), `bordaHeroi` (`rgba(255, 255, 255, 0.14)`), `bordaForte` (`rgba(255, 255, 255, 0.20)`) e fio superior `especular` (`rgba(255, 255, 255, 0.22)`).
   - **Isolamento de camada:** a camada de vidro em `SuperficieVidro` fica posicionada ao fundo como irmã dos filhos (`pointerEvents="none"`), sem `backdrop-filter` nem `overflow: hidden` no contêiner externo, para que menus e janelas filhos continuem borrando o conteúdo real por baixo.
   - **Acessibilidade (`usePrefersReducedTransparency`):** quando a redução de transparência está ativa, toda superfície recua imediatamente para o fundo sólido `#0b2d35` (`Raised Tide`), sem desfoque e sem gradiente translúcido.

2. **Fonte A (100% Neue Machina):**
   - Mantém exclusivamente `NeueMachina-Light` (300) e `NeueMachina-Regular` (400) em toda a interface, rótulos, tabelas e valores tabulares, sem `fontWeight` sintético e sem fonte de sistema.
   - **Espaçamento entre letras (`tracking` em `lib/theme.ts`):** cinco níveis por papel do texto: `destaque` 0,2, `titulo` 0,3, `corpo` 0,5, `rotulo` 0,7 e `pequeno` 0,6. Número solto em `letterSpacing` é drift.
   - **Exceção única, `nenhum` (0):** só o rótulo dos atalhos compactos da Início (`smartActionTextCompacto`), para "Colar comprovante" não perder espaço com fonte ampliada. Não é nível de leitura e não vale para outro texto.

3. **Fundo B (`#052229` atual):**
   - Mantém o fundo petróleo oficial `theme.paper` (`#052229`), a barra lateral com fio ativo deslizante e a barra inferior de seis destinos com o Granabô 3D central intacto (`components/Granabo3D.tsx`).

4. **Iconografia vetorial própria (60 ícones em grade 24x24):**
   - Catalogada em `design-system/icones/` (60 arquivos SVG individuais e sprite `grana-icones.svg`) e renderizada no produto por `components/IconeGrana.tsx` via `react-native-svg`.
   - Traço contínuo com `strokeWidth` `1.75` (`3.2` apenas em `outros`), `strokeLinecap="round"` e `strokeLinejoin="round"`.

5. **Movimento e privacidade (48 interações em 8 grupos):**
   - Os 8 grupos oficiais de movimento cobrem: `Navegação`, `Lançamentos`, `Gráficos`, `Saldo e metas`, `Formulários`, `Voz e Granabô`, `Respostas` e `Gestos e janelas` (6 interações por grupo, 48 no total).
   - Toda animação de interface respeita o teto de `300ms` (`TEMPO` em `lib/motion.ts`), usa a curva de desaceleração `UI_OUT` (`cubic-bezier(0.23, 1, 0.32, 1)`), evita `ease-in` e `transition: all`, faz saídas ~20% mais rápidas que entradas e honra `useReducedMotion()`.
   - A ocultação de valores sensíveis (`components/PrivacyValue.tsx`) preserva a máscara de privacidade com desfoque de `7px`, sem expor os dígitos reais na árvore.

### Seletores de opção única

Trilho em `vidro.bgBot` com `vidro.bordaSutil`. A opção ativa usa `theme.seletorAtivo` (menta a 13%, fio de 1 px a 35% e topo em `vidro.especular`), sem halo. Com transparência reduzida, use `theme.seletorSolido`. Texto em `theme.ink` na seleção e `theme.seletorInativo` nas demais opções. O contador de Tudo aparece só acima de zero.
