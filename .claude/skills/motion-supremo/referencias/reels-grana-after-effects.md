# Reels do Grana no After Effects

Direção do autor em 12/12/2026 para o filme narrado de 57 s. Reutilize as decisões de direção em peças semelhantes. Os tempos, dados fictícios, quantidades e medidas abaixo documentam a execução deste corte e devem acompanhar a fala e o formato da próxima peça. A aprovação dos cinco Reels de referência não implica aprovação deste corte.

## Antes da montagem

1. Compare **Compra por impulso**, **Comprometimento futuro**, **Fatura e parcelas**, **Metas e Cofrinhos** e **Esse é um mês organizado**. Procure os quatro primeiros em `docs/marketing/2026-10/semana-43-2026-10-19-a-2026-10-25/aprovados/pecas/reels/` (reedição v3) e o último na semana 44. Observe ritmo, enquadramento, contraste e transições. Descarte as antigas versões experimentais do After Effects como referência visual.
2. Quando o pedido for via MCP, abra o projeto correto no After Effects, confira a composição e salve uma versão recuperável. Mantenha narração, efeitos, legendas, destaques e interfaces em camadas ou pré-composições separadas. Priorize texto editável. Conserve a pasta de mídias junto do AEP e informe o que estiver rasterizado.
3. Use a **narração original completa** como eixo. Marque cada palavra-chave e a funcionalidade correspondente antes de animar. Preserve pausas, início e fim, sem acelerar a fala para caber. Planeje um movimento e um efeito sonoro por intenção. Evite reutilizar o mesmo som ou repetir a coreografia entre cenas. Neste corte foram usados 25 efeitos distintos.
4. Confira as capturas indicadas pelo autor e a versão correspondente do app. Consulte `lib/theme.ts`, `components/VoiceEntryButton.tsx`, `TransactionSheet.tsx`, `SafeToSpendCard.tsx`, `DatePickerModal.tsx` em components e `app/(app)/credito.tsx` e `app/(app)/index.tsx`. Se houver divergência, reproduza a captura pedida para a cena. Use dados de demonstração. Retire dados pessoais inclusive das áreas escurecidas ao fundo.

## Direção e legibilidade

- Mantenha o fundo em degradê petróleo, a tipografia Neue Machina Light e Regular e o contraste do app. Referência de cores em hexadecimal — fundo #052229, superfície elevada #0B2D35, texto #EFFFFA, secundário #A6D9CE, discreto #7FA9A0, divisória rgba(174,255,227,0.14) e menta #AEFFE3. Confira raios, espaçamentos, ícones, pesos e estados contra o original.
- Em 1080 × 1920, mantenha o conteúdo essencial entre y 240 e 1680. Neste filme a legenda desceu de y 290 para 440 e depois **perto de 500**. Meça as bordas visíveis da última linha e do elemento abaixo durante todo o movimento. Busque pelo menos **90 px livres**, inclusive com duas linhas e no pico do zoom. Ajuste posição e escala da janela se faltar espaço. A pergunta de abertura ocupa o centro.
- Destaque palavras sincronizadas à fala com retângulo menta de cantos arredondados, texto escuro e respiro uniforme. Dimensione pelo texto real, incluindo acentos e descendentes. Evite palavras órfãs, duplicação e sobras de destaques. Alterne entradas por máscara, deslocamento curto, escala e revelação por palavras a cada 2 a 6 s. **Nunca mantenha uma entrada de texto por mais de 10 s.**
- Alterne aproximações e recuos com aceleração e desaceleração suaves. Varie direção, profundidade, rotação e duração entre cenas. Estabilize na leitura. Em **todas as funcionalidades narradas**, aproxime levemente o controle no instante da menção, mantenha a posição original reconhecível e recue na passagem ao próximo. Comece com 1,14× em linhas largas e até 1,25× em campos pequenos. Reduza se necessário. Escureça o entorno com discrição e cubra a cópia de origem para evitar duas linhas visíveis. Evite faixas gigantes deslocadas para o centro.
- Use janelas isoladas quando a interação exigir detalhe. Ao mostrar o celular, prenda tela, máscara e moldura à mesma transformação. Mantenha a lateral atrás do vidro. Confira os extremos da rotação e os quadros intermediários para eliminar a faixa vertical que cobria a tela.

## Roteiro visual deste corte

### 0–8,5 s · Pergunta e voz

Componha em quatro linhas “Você sabe quanto / ainda pode / gastar / até o fim do mês?”. Dê maior peso a “gastar” sobre menta. Distribua oito interrogações flutuantes na periferia, com escalas, inclinações, velocidades, paralaxe e desfoque gaussiano diferentes para simular profundidade de campo. Preserve o centro nítido. Foram descartados o saldo logo na abertura, a interrogação gigante isolada e o valor mascarado por bolinhas depois de R$.

Aproxime a composição até revelar o botão **Lançar por voz** do app, com a mesma superfície dos atalhos e mic-outline de 18. Ao ouvir, use microfone preenchido e botão menta “Ouvindo…”. Reserve espaço entre o botão e o maior pico da onda. Neste corte a onda desceu 42 px e a amplitude foi limitada a 74%. Confira os picos quadro a quadro. Reserve o círculo em degradê para o widget Android.

### 8,46–15 s · Lançar compra no crédito

Preserve a proporção do modal da captura (aprox. 883 × 1234 numa tela de 926 px de largura), fundo Crédito escurecido, título e fechar no canto superior direito. Comece vazio e preencha progressivamente **na própria janela**. Preserve esta ordem vertical.

1. Carteira com ponto colorido e chip Principal.
2. Descrição com exemplo Supermercado, preenchida com Mercado. Valor de R$ 0,00 para R$ 48,00.
3. Cartão / Banco com chip C6 independente. **Principal identifica a carteira. C6 identifica o cartão.**
4. Categoria de Escolher para Alimentação, com marcador e seta.
5. Data da compra, 12 dez 2026, ícone de calendário e opções Hoje, Ontem e Calendário, com Hoje selecionado.
6. Compra parcelada ligada e Em quantas vezes com controles − 2x +.
7. Salvar compra em botão claro de largura útil total e raio de 12 unidades do app.

A ordem dos focos segue a voz mesmo quando a ordem dos campos é outra.

| Fala | Intervalo em segundos | Escala local |
| --- | --- | --- |
| Valor | 9,84–10,46 | 1,25× |
| Categoria | 10,40–11,29 | 1,14× |
| Data | 11,22–11,87 | 1,14× |
| Cartão | 11,80–12,49 | 1,25× |

Faça a troca sem dois picos de destaque simultâneos. A partir de 12,8 s mostre a confirmação com OK e Desfazer.

### 15–22,5 s · Nova saída e widget

Reproduza a captura de Nova saída (aprox. 883 × 1067 em 926 px), com Lançamentos escurecido atrás, título, fechar e seletor Saída ativo ao lado de Entrada. Em sequência, mostre Carteira Principal, Descrição, valor, Categoria, Data do lançamento com ícone, Hoje / Ontem / Calendário, Repetir mensalmente desligado e Salvar lançamento. Preencha Mercado e R$ 48,00. Deixe a categoria em Escolher enquanto faltar informação. Preserve a diferença entre os dois formulários.

Em 18,74–22,5 s use o widget Android conforme `modules/grana-voice-widget/android/src/main/res/layout/grana_voice_widget.xml`, com círculo em degradê #B0F7C9 a #22A1C1.

### 22,4–48 s · Parcelas, fatura e cálculo diário

- Divida R$ 48 em duas parcelas de R$ 24, uma em dezembro e outra em janeiro. Confira 1/2 e 2/2, mês da fatura, cartão e Pagar fatura. Mantenha a mesma quantidade de parcelas em todos os planos.
- Em torno de 31 s, conduza a atenção para o bloco Livre para gastar e destaque cada linha na fala. Evite ícone solto de calendário na transição. Para cofrinhos, mostre o valor guardado no contexto da conta. Foram rejeitados o fundo claro com moldura e o carrossel com cartões inclinados e cortados.
- O cálculo diário é outro exemplo, em outubro. Saldo de −R$ 310 mais R$ 4.000 previstos menos R$ 330 guardados resulta em R$ 3.360. Use um calendário legível, com dias da semana e datas numeradas de 11 a 31, totalizando 21 dias. Evite a grade de blocos vazios.
- Em torno de 45–48 s revele o valor por contagem animada, arco com 21 marcas menta e cálculo R$ 3.360,00 ÷ 21 dias. Estabilize em **R$ 160,00 por dia**. A versão só com título e número foi descartada.

### 48–57 s · Granabô e encerramento

Use o chat original do Grana. Preserve cabeçalho, avatar, campo de digitação, teclado e mensagens nos respectivos estados. Neste filme foram usadas três capturas. Evite substituir a conversa por mascote solto e balões genéricos. Feche com a assinatura em degradê original e o botão menta Saiba mais.

## Conferência antes de entregar

- Compare quadros de início, meio, pico e saída de cada interação com as capturas. Meça posição, escala, opacidade e folgas ao longo do tempo. Confira a leitura no tamanho de celular e a sincronização de cada foco com a voz.
- Revise em velocidade normal, incluindo transições, SFX e fim da fala. Compare o áudio exportado com a narração por janelas de tempo para detectar cortes ou deriva. Verifique picos, quadros pretos, congelamentos e mídias ausentes.
- Para esta peça, composição `01 GRANA - FILME 57s`, 1080 × 1920, 60 fps, 3420 quadros, H.264 e AAC estéreo 48 kHz. Confira os modelos instalados antes de usar aerender. O nome High Quality não estava disponível nesta instalação. Entregue o MP4 e o AEP com a pasta `material` preservada.
- Na revisão Zoom suave, a entrada do celular da fatura aos 27,07 s passou de 147% para 106% de escala inicial para liberar a legenda. Confira também o atraso fixo do AAC. Neste MP4 a compensação de 21,33 ms alinhou a voz original nas 56 janelas medidas. Meça de novo a cada exportação antes de aplicar qualquer compensação.
