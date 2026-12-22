import { Platform, type TextStyle } from 'react-native';
/* Paleta petróleo → ciano → verde-menta. Dois pontos de retorno existem:
   lib/theme.petroleo-backup.ts guarda esta mesma paleta antes da
   sincronização com o design system, e lib/theme.classic-dark-backup.ts
   guarda o tema escuro grayscale anterior a ela. Para reverter, copie o
   objeto `theme` do arquivo desejado pra cá. */
/* `accent2` (#aeffe3 = 174,255,227) com alfa.
 *
 * Existia como literal em nove lugares, e em SETE deles escrito
 * `rgba(175,...)` — um dígito a mais que ninguém enxerga na tela e que mesmo
 * assim significava que a cor não vinha de lugar nenhum: era digitada de novo
 * a cada uso, e uma delas errou. A função remove a possibilidade: o canal RGB
 * fica escrito uma vez só, e o call site escolhe apenas o alfa. */
export const menta = (alfa: number) => `rgba(174,255,227,${alfa})`;
/* `theme.paper` (#052229 = 5,34,41) com alfa — mesma ideia de `menta`, para
   textura sobre fundo CLARO (`accent2`): ali um traço de menta translúcida
   funde com o próprio fundo e some, então a grade precisa da cor escura da
   marca, não da clara. */
export const petroleo = (alfa: number) => `rgba(5,34,41,${alfa})`;

export const theme = {
  paper: '#052229',
  paperRaised: '#0b2d35',
  ink: '#effffa',
  inkSoft: '#a6d9ce',
  // ~5.6:1 contra paperRaised e ~6.4:1 contra paper — dentro do AA (4.5:1).
  inkFaint: '#7fa9a0',
  rule: menta(0.14),
  ruleStrong: menta(0.26),
  /* Borda da caixa externa de campos de texto em foco (clique ou teclado).
     Mede ~7,4:1 contra paperRaised e ~4,25:1 de salto sobre ruleStrong, acima
     do piso 3:1 de contraste não textual e de indicador de foco da WCAG. */
  bordaFoco: menta(0.72),
  seletorInativo: '#a4acae',
  seletorAtivo: { backgroundColor: menta(0.13), borderColor: menta(0.35) },
  seletorSolido: { backgroundColor: '#1b3f41', borderColor: '#407069' },
  up: '#74e291',
  down: '#00a6ca',
  accent: '#1fa98d',
  accent2: '#aeffe3',
  accentDeep: '#04475c',
  /* Realce de hover, para superfícies. Um véu de menta a 7% funciona sobre
     `paper` E sobre `paperRaised`, o que uma cor sólida não faz: o
     `backgroundColor: paperRaised` que algumas linhas usavam era invisível
     quando a própria seção já era paperRaised, e pesado demais quando não
     era. Para botões, o padrão continua sendo `ruleStrong` na borda ou
     opacidade — hover não precisa ser fundo em tudo. */
  hover: menta(0.07),
  /* Superfície do que ainda NÃO foi preenchido ou ativado: o trilho vazio de
     uma barra de progresso/limite, o ícone de uma conquista bloqueada, o
     widget desligado no personalizador. Mesmo valor de `hover` de propósito —
     é o mesmo véu de menta a 7%, que funciona sobre `paper` e `paperRaised`
     igual — mas com nome próprio porque o papel é outro: um trilho não some
     quando o ponteiro sai, e chamá-lo de `hover` faz o próximo leitor
     procurar um estado de interação que não existe ali. Antes disso os sete
     lugares escreviam `rgba(255,255,255,0.0X)` cru, cinza neutro no meio de
     uma paleta que não tem cinza neutro — três alfas diferentes, nenhum
     deles combinando com o outro. */
  superficieInativa: menta(0.07),
  /* Cor de perigo/atenção — excluir conta, fatura atrasada, erro de
     reautenticação. Já era usada assim em `app/(app)/perfil.tsx` e
     `app/(app)/credito.tsx`, só nunca tinha virado token: cada tela
     escrevia o hex cru, e uma delas (o botão "Excluir conta") chegou a
     reaproveitar por engano a cor da categoria "Alimentação" pro mesmo
     papel. Valor já catalogado como "proposto" em
     design-system/tokens/tokens.json antes deste token existir de verdade. */
  danger: '#e08a7d',
  /* Estrela de avaliação preenchida. Exceção à paleta, pedida pelo autor em
     17/10/2026: estrela amarela é a convenção que todo mundo reconhece, e a
     menta (`accent`) não lia como nota. Só para estrela; não reaproveitar. */
  estrela: '#f5c542',
  /* Tom de qualquer coisa SELECIONADA numa lista de opções: o cartão de
     crédito escolhido em `credito.tsx`, o chip de banco/carteira nos
     formulários, a conquista já obtida no `BadgeCard`. Mais claro que
     `paperRaised` de propósito, pra distinguir do estado não selecionado.
     Nomeado aqui pra não ficar como hex solto competindo com o resto da
     paleta de superfície.

     Não confundir com `hover`: seleção PERSISTE depois que o ponteiro sai, e
     os chips que usavam o véu de hover pra marcar escolha ficavam
     indistinguíveis de um chip qualquer sob o cursor. */
  paperSelected: '#0c353e',
  /* O preto da TELA dentro das molduras de celular e navegador da landing —
     mais fundo que `paper` de propósito, pra a moldura ler como vidro
     desligado e o conteúdo do mockup se destacar dela. Estava como hex cru em
     três lugares de dois arquivos, que é o número exato a partir do qual um
     valor começa a derivar. */
  mockupTela: '#02141a',
  /* Par do seletor entrada/saída (os botões "Entrada"/"Saída" da Início e de
     Lançamentos, e "Guardar"/"Resgatar" do cofrinho). Não são `up`/`down`:
     aqueles pintam o VALOR de um lançamento já existente, estes pintam o
     estado selecionado de um BOTÃO de formulário, e usar o verde/ciano de
     valor aqui faria o botão competir visualmente com as quantias da mesma
     tela. Vinham repetidos como hex cru em 3 arquivos — viraram token porque
     é exatamente o tipo de par que sai de sincronia quando alguém ajusta um
     lado e esquece os outros dois. O sufixo `Fundo` é o mesmo tom com alfa
     `33` (20%), como o hex cru já fazia.

     A saída era `#bb6b60` (terracota) até 08/09/2026, e isso reconstruía o
     semáforo verde/vermelho que a No-Red Rule existe para impedir — o motivo
     documentado acima explica por que o par não usa `up`/`down`, mas nunca
     justificou escolher vermelho de um dos lados. `#4f8894` é o mesmo matiz
     ciano da marca (191°) com a luminosidade e a saturação IDÊNTICAS às do
     verde ao lado (L 0.45, S 0.30): os dois botões pesam igual, que é o ponto
     da regra. Escolher por conversão de matiz, e não a olho, também evita
     reincidir no acidente que `#bb6b60` era — ele é a cor da categoria
     Alimentação, reaproveitada aqui por engano (ver ItemActionSheet.tsx:54). */
  entradaBorda: '#4f9483',
  entradaFundo: '#4f948333',
  saidaBorda: '#4f8894',
  saidaFundo: '#4f889433',
  /* Fundo escurecido (scrim) e estados de opção dentro de janelas em vidro FLOAT
     (DS 2.2.1): véu petróleo translúcido e borda menta sutil sem bloco chapado. */
  scrimFlutuante: 'rgba(2, 18, 23, 0.56)',
  scrimSolido: 'rgba(5, 34, 41, 0.92)',
  itemFlutuanteFundo: 'rgba(5, 34, 41, 0.28)',
  itemFlutuanteBorda: 'rgba(255, 255, 255, 0.08)',
  itemFlutuanteAtivoFundo: 'rgba(31, 169, 141, 0.10)',
  itemFlutuanteAtivoBorda: 'rgba(174, 255, 227, 0.36)',
};

/* Recorte de 30 cores da paleta "Refreshing Aqua Tones" (lib/demo-data.ts),
   escolhidas para variar de matiz numa progressão só — teal/azul, verde,
   dourado/terracota, vermelho, rosa, roxo — e caber numa grade fixa de 5
   colunas por 6 linhas no seletor de cor de categorias. */
export const PALETTE_30 = [
  '#0b4f6c', '#12a8de', '#4f9bab', '#4f8f8f', '#6f9a97',
  '#6ba398', '#5aa79b', '#339989', '#4f9483', '#5f9468',
  '#74a17c', '#93aa7e', '#7fdc8a', '#b0f7d4', '#d8c384',
  '#d3b869', '#c1a24c', '#d19a72', '#c1804e', '#c98a5e',
  '#a8534c', '#bb6b60', '#b3564f', '#cf7d8f', '#c66f8e',
  '#d087a0', '#a3566a', '#ab8bc2', '#8f6bb0', '#93739e',
];

/* `fio` e `icone` não são degraus da escala de camiseta — são PAPÉIS, no mesmo
   espírito de `leading.corpo`/`leading.apoio` mais abaixo. Nasceram de uma
   medição: a escala saltava 4 → 8 → 12 → 16 e não tinha nada abaixo de 4 nem
   entre os degraus, então todo ajuste fino escapava do sistema. O resultado
   eram 62 números soltos nas telas — mas não 62 decisões: eram DOIS valores
   repetidos com um papel consistente cada, `6` em 39 lugares e `2` em 23.
   Um valor usado 39 vezes para a mesma coisa é um token que ninguém nomeou.

   Nomeados por papel, e não como `xxs`/`xsm`, justamente para o uso errado
   ficar visível: `spacing.icone` num espaço que não envolve ícone lê como
   engano na revisão; um `xxs` genérico não lê como nada. */
export const spacing = {
  /** O fio entre um rótulo e o sub-rótulo logo abaixo dele. */
  fio: 2,
  xs: 4,
  /** O vão entre um ícone e o texto ao lado. */
  icone: 6,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 28,
};
export const radius = { sm: 8, md: 12, lg: 16, xl: 22, pill: 999 };

/* Rítmica do corpo das telas principais (abaixo do ScreenHeader). Cada tela
   tinha escolhido seu próprio padding/gap numa sessão diferente — Início
   20/16, Lançamentos e Contas 12/8, Crédito e Desafios 16/12, Gráficos
   12/12 — e o resultado era visível: o mesmo seletor de mês pousava a
   distâncias diferentes do cabeçalho dependendo da aba. Crédito (16/12) foi
   escolhida como referência por já ser o padrão adotado pro próprio
   `ScreenHeader`. Import isto em vez de repetir os números. */
export const screenRhythm = {
  /** Distância da borda do cabeçalho até o primeiro card, e margem lateral do corpo. */
  padding: spacing.lg,
  /** Espaço entre um card/seção e o próximo: 16 no celular e na web
   *  (respiro aprovado em 15/12/2026; antes 12, e 0 no celular). */
  gap: spacing.lg,
};

/* Card de destaque em largura cheia (um por seção da tela — "Fluxo
   financeiro", "Gastos por categoria", "Level Up Infinito" etc.). Achei o
   mesmo desenho reimplementado com dois paddings diferentes (16 em algumas
   telas, 12 em outras) — o resultado é visível: o card de Crédito ficava
   "mais apertado" que o de mesmo tipo na Início. Não cobre cards menores de
   item de lista (uma conta, um lançamento) nem cards de carrossel horizontal
   (uma meta, um cartão) — esses têm densidade própria de propósito. */
export const card = {
  /* 18, o raio do `.glass` da proposta 2.2.1 aprovada (ordem de 21/12/2026). */
  radius: 18,
  padding: spacing.lg,
  borderWidth: 1,
};

/* Desenho dos gráficos de linha. A Início (`FlowChart`) é a referência, e
   Gráficos (`LineAreaChart`) segue o mesmo traço, marcador, degradê e grade
   (pedido do autor de 09/11/2026: "Deixe o gráfico da aba de gráficos no
   mesmo estilo do gráfico da home"). Mudou aqui, muda nos dois. */
export const graficoLinha = {
  espessura: 2,
  raioPonto: 2.5,
  raioPontoSelecionado: 4,
  opacidadePonto: 0.8,
  opacidadeTopoDegrade: 0.3,
  opacidadeGrade: 0.6,
};

/* Sombra "persuasiva" dos cards de destaque da landing (cena de dor, card
   de benefício, FAQ) — grande, escura, sem cor de marca (ela só reforça
   profundidade, não decora). `as any` porque `boxShadow` não existe no
   tipo `ViewStyle` do React Native, só o react-native-web reconhece.
   Achado da auditoria de 03/09/2026: `BeneficiosHorizontais.tsx` tinha um
   valor ad hoc (`0 18px 45px -24px rgba(0,0,0,0.7)`) só um pouco diferente
   deste — consolidado aqui pra não deixar os dois derivarem mais. */
/* O catálogo de sombras, em código.
 *
 * O `DESIGN.md` proíbe "inventar uma nova sombra ad hoc" desde a auditoria de
 * 02/09/2026, e mesmo assim a de 08/09 achou três receitas novas — inclusive a
 * barra de abas, cujo valor no código (`0 10px 30px -8px`) já não era o que o
 * documento afirmava (`0 6px 16px`). Uma regra escrita só em markdown depende
 * de alguém lembrar de abrir o markdown; ninguém abre. Aqui ela vira import,
 * e `__tests__/corpus-design-system.ts` recusa qualquer `boxShadow` literal
 * fora deste arquivo — receita nova passa a exigir uma linha AQUI, que é
 * exatamente o momento em que dá pra perguntar se ela precisa existir.
 *
 * Os valores são os que estavam no código, não os do documento: é a tela que
 * está no ar. As divergências foram levadas de volta pro `DESIGN.md`.
 */
export const sombras = {
  /* ── Operar (telas do app) — só o que flutua SOBRE o conteúdo ─────────── */
  menu: '0 6px 14px rgba(0,0,0,0.2)',
  flutuante: '0 6px 12px rgba(0,0,0,0.3)',
  toast: '0 4px 10px rgba(0,0,0,0.25)',
  barraAbas: '0 10px 30px -8px rgba(0,0,0,0.55)',
  /* A aba central (Granabô) só tem sombra escura de apoio. O brilho menta em
     volta saiu a pedido do Gabriel (21/12/2026); o brilho que resta é o da
     própria casca, no render 3D. */
  abaCentral: '0 3px 10px rgba(0,0,0,0.45)',
  conquista: '0 10px 28px -12px rgba(0,0,0,0.55)',
  /* Painel grande que entra por cima de tudo: o Granabô em tela, e o painel
     do menu flutuante da landing. Eram dois valores a 4px e 0.05 de alfa de
     distância um do outro — diferença que ninguém enxerga e que só existia
     por terem sido escritos em semanas diferentes. */
  painelFlutuante: '0 18px 44px -14px rgba(0,0,0,0.65)',

  /* Superfícies Liquid Glass do Design System 2.2.1 (Vidro B aprovado). */
  cartaoNativo: '0 12px 26px -18px rgba(0, 0, 0, 0.65)',
  heroiNativo: '0 14px 28px -18px rgba(0, 0, 0, 0.72)',
  flutuanteNativo: '0 18px 36px -14px rgba(0, 0, 0, 0.80)',
  vidroCartao: 'inset 0 1px 0 rgba(255, 255, 255, 0.22), inset 0 -1px 0 rgba(0, 0, 0, 0.35), 0 12px 26px -18px rgba(0, 0, 0, 0.65)',
  vidroHeroi: 'inset 0 1px 0 rgba(255, 255, 255, 0.18), inset 0 -1px 0 rgba(0, 0, 0, 0.35), 0 14px 28px -18px rgba(0, 0, 0, 0.72)',
  vidroFlutuante: 'inset 0 1px 0 rgba(255, 255, 255, 0.22), inset 0 -1px 0 rgba(0, 0, 0, 0.35), 0 18px 36px -14px rgba(0, 0, 0, 0.80)',
  fioEspecular: 'inset 0 1px 0 rgba(255, 255, 255, 0.22)',

  /* ── Persuadir (landing pública) — pode pesar mais, e pode ter cor ────── */
  cardPersuasao: '0 16px 40px -12px rgba(0,0,0,0.5)',
  cardHeroi: '0 32px 80px -16px rgba(0,0,0,0.55), 0 0 0 1px rgba(174,255,227,0.07)',
  navGatilho: '0 10px 30px -8px rgba(31,169,141,0.75)',
  navGatilhoHover: '0 14px 38px -6px rgba(31,169,141,0.95)',
  ctaPrimario: '0 8px 22px -10px rgba(31,169,141,0.8)',
  ctaPrimarioHover: '0 10px 28px -9px rgba(174,255,227,0.55)',
  planoDestaque: '0 0 0 1px rgba(255,255,255,0.04), 0 10px 28px -12px rgba(174,255,227,0.65)',
  planoDestaqueHover: '0 0 0 1px rgba(255,255,255,0.08), 0 14px 34px -10px rgba(174,255,227,0.8)',
} as const;

/* Escala tipográfica única de 5 tamanhos (Gabriel aprovou em 14/12/2026,
   "pode seguir com os 5 tamanhos"). A mesma em iOS, Android e web: antes
   eram três escalas por aparelho com 10 degraus cada, e a Início chegava a
   11 tamanhos distintos na tela. Hierarquia entre itens vem do peso (Light e
   Regular) e da cor, não de um tamanho a mais. Título de bloco usa `corpo`
   (16) e nunca fica menor que os itens dele. Text segue com font scaling
   ligado: estes valores são base, não teto. */
const escala = { legenda: 12, apoio: 14, corpo: 16, titulo: 20, valor: 28 } as const;

/** As chaves antigas viram apelidos dos 5 degraus, para não espalhar troca de
    nome por 80 arquivos: micro e legenda 12; nota e apoio 14; corpo 16;
    titulo, destaque e cabecalho 20; marca e valor 28. */
export const type = {
  ...escala,
  micro: escala.legenda,
  nota: escala.apoio,
  destaque: escala.titulo,
  cabecalho: escala.titulo,
  marca: escala.valor,
  /** Ação secundária só em texto, sem fundo (Cancelar, Pular, Desfazer,
      Personalizar): um degrau abaixo do botão (corpo). Decisão do Gabriel, 20/12. */
  acaoSecundaria: escala.apoio,
};

/* Neue Machina, carregada via expo-font em app/_layout.tsx — em todo o
   texto operacional, não só em título/assinatura. São os DOIS únicos pesos
   do app (Light/Regular); não existe um terceiro degrau nem arquivo bold, e
   `fontWeight` nunca deve ser usado (o nativo ignora, a web sintetiza um
   falso negrito). Uma rodada anterior trocou este token para a fonte do
   sistema em busca de Dynamic Type/sp — mas isso silenciosamente tirou a
   marca de ~470 pontos de uso no app inteiro (a decisão real de
   acessibilidade era escala de TAMANHO, não de FAMÍLIA — o React Native já
   escala texto de fonte customizada normalmente). Revertido a pedido do
   autor. `brandRegular`/`brandLight` continuam existindo como alias, iguais
   a `regular`/`light` — nada mais no app depende de uma fonte "de marca"
   separada de uma fonte "de sistema", porque essa distinção nunca existiu
   aqui. */
export const fonts = {
  regular: 'NeueMachina-Regular',
  light: 'NeueMachina-Light',
  medium: 'NeueMachina-Regular',
  brandRegular: 'NeueMachina-Regular',
  brandLight: 'NeueMachina-Light',
};

/* Espaçamento entre letras por nível, aprovado pelo autor em 14/12/2026
   ("Ok. Proposta do espaçamento e do cartão aprovados"). A Neue Machina é
   geométrica e fecha demais em tamanho pequeno; o ganho cresce conforme o
   texto diminui e quase some em destaque. Escolhe-se o nível pelo papel do
   texto (o degrau de `type`), não pelo pixel de cada plataforma:
     micro, legenda        -> pequeno  (12 a 13 px)
     nota, apoio           -> rotulo   (14 px)
     corpo                 -> corpo    (16 px)
     titulo, destaque      -> titulo   (20 px)
     cabecalho, marca, valor -> destaque (24 px ou mais)
   Nunca reduzir para caber: se o texto não couber, ajusta-se o layout.
   `nenhum` (zero) é exceção, não nível de leitura: só o rótulo dos atalhos
   compactos da Início, cuja geometria foi fixada em 21/12/2026.
   `trackingPara` nunca o devolve. */
export const tracking = {
  nenhum: 0,
  destaque: 0.2,
  titulo: 0.3,
  corpo: 0.5,
  rotulo: 0.7,
  pequeno: 0.6,
} as const;

/* Paleta fixa de "Cor do cartão" (personalização fase 1, aprovada em
   14/12/2026). Oito tons sóbrios; cada um tem o par escuro que pinta o corpo
   do cartão, como o `bgDark` dos bancos em lib/types.ts. `cor` só aparece em
   traço, fio de limite e bolinha (nunca como cor de texto). Sem seletor
   livre: a cor gravada em `credit_cards.color` é sempre uma destas ou a do
   banco. O oitavo tom, petróleo, é a escolha do design: conversa com o fundo
   #052229 sem copiar o menta da marca. */
export const paletaCartao = [
  { id: 'grafite', nome: 'Grafite', cor: '#8a949c', escuro: '#1d2327' },
  { id: 'marinho', nome: 'Marinho', cor: '#5a7cc2', escuro: '#101d3a' },
  { id: 'verde', nome: 'Verde', cor: '#3fa37a', escuro: '#0d2b20' },
  { id: 'vinho', nome: 'Vinho', cor: '#b04a60', escuro: '#33101a' },
  { id: 'roxo', nome: 'Roxo', cor: '#8a6bc4', escuro: '#24163d' },
  { id: 'bronze', nome: 'Bronze', cor: '#b8875a', escuro: '#33231a' },
  { id: 'prata', nome: 'Prata', cor: '#c3ccd2', escuro: '#2c3338' },
  { id: 'petroleo', nome: 'Petróleo', cor: '#2fb3a0', escuro: '#06302d' },
] as const;

/** Nível de espaçamento para um tamanho em px (texto sem degrau de `type`). */
export function trackingPara(fontSize: number): number {
  if (fontSize >= 24) return tracking.destaque;
  if (fontSize >= 20) return tracking.titulo;
  if (fontSize >= 16) return tracking.corpo;
  if (fontSize >= 14) return tracking.rotulo;
  return tracking.pequeno;
}

/** Papéis completos para componentes-base; nomes descrevem função, não valor. */
/* Entrelinha por papel do texto.
 *
 * A Neue Machina é geométrica e tem leading intrínseco curto: um `<Text>` sem
 * `lineHeight` explícito sai com as linhas quase encostadas, e é isso que
 * deixava blocos de duas ou três linhas com aparência "embolada" pelo app.
 * Pior ainda eram os estilos que declaravam um `lineHeight` menor que o
 * necessário — havia um caso de 14/14, ou seja, entrelinha IGUAL ao corpo da
 * letra, onde descendente de uma linha tocava ascendente da seguinte.
 *
 * Os ratios abaixo são os mesmos que `textStyles` já usava; ficam expostos
 * aqui para que qualquer estilo solto aplique o mesmo ritmo em vez de inventar
 * um número. Preferir `textStyles` quando o papel do texto já existir lá;
 * `lh()` é para os estilos locais que só precisam da entrelinha certa.
 */
export const leading = {
  /** Texto corrido e descrições de duas linhas ou mais. O caso comum. */
  corpo: 1.45,
  /** Rótulo, metadado e legenda: linha curta, ainda precisa de respiro. */
  apoio: 1.4,
  /** Título: o corpo grande já dá presença, a entrelinha fecha um pouco. */
  titulo: 1.25,
  /** Valor monetário: quase sempre uma linha só. */
  valor: 1.15,
};

/** Entrelinha arredondada para um tamanho de fonte e um papel. */
export function lh(fontSize: number, papel: keyof typeof leading = 'corpo'): number {
  return Math.round(fontSize * leading[papel]);
}

export const textStyles = {
  metadata: { fontFamily: fonts.light, fontSize: type.nota, lineHeight: Math.round(type.nota * 1.4), letterSpacing: tracking.rotulo },
  label: { fontFamily: fonts.medium, fontSize: type.apoio, lineHeight: Math.round(type.apoio * 1.35), letterSpacing: tracking.rotulo },
  body: { fontFamily: fonts.regular, fontSize: type.corpo, lineHeight: Math.round(type.corpo * 1.45), letterSpacing: tracking.corpo },
  title: { fontFamily: fonts.brandRegular, fontSize: type.titulo, lineHeight: Math.round(type.titulo * 1.25), letterSpacing: tracking.titulo },
  headline: { fontFamily: fonts.brandRegular, fontSize: type.cabecalho, lineHeight: Math.round(type.cabecalho * 1.2), letterSpacing: tracking.titulo },
  amount: { fontFamily: fonts.medium, fontSize: type.valor, lineHeight: Math.round(type.valor * 1.15), fontVariant: ['tabular-nums'], letterSpacing: tracking.destaque },
  /* Título de bloco (Início, Gráficos, Crédito...): 16 Regular em ink, nunca
     menor que os itens do bloco (escala de 5 tamanhos aprovada em 15/12).
     A diferença entre título e item vem do peso e da cor, não do tamanho. */
  tituloBloco: { fontFamily: fonts.regular, fontSize: type.corpo, lineHeight: Math.round(type.corpo * 1.35), letterSpacing: tracking.corpo, color: theme.ink },
} satisfies Record<string, TextStyle>;

/** Área física mínima dos controles, preservando a métrica de cada sistema. */
export const touchTarget = Platform.OS === 'android' ? 48 : 44;

/** `hitSlop` que completa um desenho de `tamanho` até a área mínima de toque
 *  da plataforma. Fica fora da view, então não mexe no layout. */
export const hitSlopPara = (tamanho: number) => Math.max(0, Math.ceil((touchTarget - tamanho) / 2));

/* Tokens da marca, extraídos dos vetores de design-system/marca/.
   Valem para peças de marca — ícone, splash, logotipo — e não para a
   interface: a UI é inteiramente de cores chapadas, e o gradiente ser
   exclusivo da marca é o que o mantém como assinatura.

   O gradiente atravessa a peça inteira como um objeto único, a 45°
   descendente. Em SVG isso significa `gradientUnits="userSpaceOnUse"` com as
   coordenadas do vetor original — nunca `objectBoundingBox`, que reinicia a
   rampa no bounding box de cada elemento e quebra a continuidade. */
export const brand = {
  gradient: { from: '#b0f7c9', to: '#22a1c1', angle: 45 },
  /* O ponto do "Grana." — sólido, nunca dentro da rampa quando o texto é
     chapado. Contra `ink` (off-white) o ponto é menta; a regra geral é que
     ele seja sempre o contraste do texto. */
  dot: '#a9f8c8',
  dark: '#052229',
};

/* Tokens do Vidro B (Vidro translúcido) aprovados na versão 2.2.1 do Design System
   em conjunto com Fonte A (100% Neue Machina Light e Regular) e Fundo B (#052229).
   Quando a pessoa ativa redução de transparência no sistema, toda superfície
   recua para `solidoFallback` (#0b2d35) sem blur. */
export const vidro = {
  blur: 28,
  bgTop: 'rgba(20, 38, 44, 0.44)',
  bgBot: 'rgba(10, 22, 27, 0.58)',
  floatTop: 'rgba(22, 42, 48, 0.68)',
  floatBot: 'rgba(10, 22, 27, 0.78)',
  cartaoGradiente: 'linear-gradient(165deg, rgba(20, 38, 44, 0.44) 0%, rgba(10, 22, 27, 0.58) 100%)',
  flutuanteGradiente: 'linear-gradient(165deg, rgba(22, 42, 48, 0.68) 0%, rgba(10, 22, 27, 0.78) 100%)',
  heroGradiente: 'linear-gradient(155deg, rgba(255, 255, 255, 0.09) 0%, rgba(31, 169, 141, 0.10) 32%, rgba(10, 22, 27, 0.56) 76%)',
  bordaSutil: 'rgba(255, 255, 255, 0.11)',
  bordaHeroi: 'rgba(255, 255, 255, 0.14)',
  bordaForte: 'rgba(255, 255, 255, 0.20)',
  especular: 'rgba(255, 255, 255, 0.22)',
  especularHeroi: 'rgba(255, 255, 255, 0.18)',
  /* Aurora de cada bloco (`.glass::before` da proposta): halo menta no canto
     superior direito. A forma CSS serve a web; as paradas servem o SVG nativo. */
  auroraBloco: 'radial-gradient(ellipse 80% 60% at 85% 0%, rgba(25, 118, 102, 0.14) 0%, transparent 72%)',
  auroraBlocoParadas: [
    { offset: 0, cor: '#197666', opacidade: 0.14 },
    { offset: 0.72, cor: '#197666', opacidade: 0 },
  ],
  /* Mesmas cores e posições do CSS, inclusive em binários sem o módulo Expo. */
  raioFlutuante: 18,
  baseBlocoNativo: '#052229',
  baseBlocoSaturado: '#002630',
  tintaFlutuante: 'rgba(0, 68, 82, 0.42)',
  baseFlutuanteNativo: 'rgba(0, 62, 74, 0.88)',
  cartaoAngulo: 165,
  heroiAngulo: 155,
  cartaoParadas: [
    { offset: 0, cor: 'rgba(20, 38, 44, 0.44)' },
    { offset: 1, cor: 'rgba(10, 22, 27, 0.58)' },
  ],
  heroiParadas: [
    { offset: 0, cor: 'rgba(255, 255, 255, 0.09)' },
    { offset: 0.32, cor: 'rgba(31, 169, 141, 0.10)' },
    { offset: 0.76, cor: 'rgba(10, 22, 27, 0.56)' },
  ],
  flutuanteParadas: [
    { offset: 0, cor: 'rgba(22, 42, 48, 0.68)' },
    { offset: 1, cor: 'rgba(10, 22, 27, 0.78)' },
  ],
  auroraOpacidade: 0.65,
  saturacaoCartao: 155,
  saturacaoFlutuante: 165,
  solidoFallback: '#0b2d35',
} as const;

/* Alias histórico: já importado por seis componentes da landing. */
export const sombraCard = { boxShadow: sombras.cardPersuasao } as any;
