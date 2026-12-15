import type { ReactNode } from 'react';
import { Platform, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { fonts, spacing, theme, type, textStyles, tracking } from '@/lib/theme';
import { colunaConteudo, useReguas } from '@/lib/breakpoints';
import { useFaixaTopoVisivel } from '@/lib/faixa-topo';

/**
 * Cabeçalho padrão das telas principais. Antes cada tela tinha seu próprio
 * padding, borda, peso e família de fonte para a mesma dupla eyebrow+título —
 * quatro variações para a mesma peça. `children` recebe conteúdo extra que
 * fica abaixo da linha eyebrow/título (ex.: o resumo e o MonthSelector de
 * Contas), sem herdar o `alignItems: center` da linha de cima.
 */
export default function ScreenHeader({
  left,
  eyebrow,
  eyebrowBadges,
  title,
  saudacaoCompacta = false,
  right,
  children,
  coluna = colunaConteudo,
  largura = 'ampla',
}: {
  left?: ReactNode;
  eyebrow?: string;
  /** Selos curtos (hoje só "exemplo") ao lado do eyebrow — ex.: modo demo na Início. */
  eyebrowBadges?: ReactNode;
  title: string;
  saudacaoCompacta?: boolean;
  right?: ReactNode;
  children?: ReactNode;
  /* Teto de largura do CONTEÚDO do cabeçalho. A borda de baixo continua
     atravessando a tela inteira — ela separa o cabeçalho do corpo, e uma linha
     que para no meio do nada leria como recorte. O que se alinha com a coluna
     de baixo é o título e as ações.

     Sem isso, num monitor largo o título ficava colado na borda esquerda da
     janela enquanto a lista começava centralizada bem mais para dentro: duas
     réguas diferentes na mesma tela. O padrão `colunaConteudo` serve às telas
     de grade; Lançamentos e Boletos passam `colunaLista`, mais estreita, e é
     justamente por isso que este prop existe. */
  coluna?: StyleProp<ViewStyle>;
  /* Na web larga: `ampla` alinha com o corpo de 1200 (Início, Gráficos,
     Crédito); `lista` alinha com o corpo de 900 (Lançamentos, Contas a pagar,
     Desafios, Perfil). Fora da web larga não muda nada: vale o `coluna`. */
  largura?: 'ampla' | 'lista';
}) {
  const faixaTopoVisivel = useFaixaTopoVisivel();
  /* Com a fonte do sistema bem acima do normal, título e ações não cabem lado
     a lado: sem quebra, a coluna do título estreita até partir a palavra
     ("Credit"/"o"). Nesse caso as ações descem para uma segunda linha. */
  const { fontScale } = useWindowDimensions();
  const quebraAcoes = fontScale >= FONTE_GRANDE;
  /* Na web larga as abas usam as réguas centralizadas de lib/breakpoints.ts
     (1200 ou 900, conforme `largura`): o `coluna` de cada tela vale só fora dela. */
  const reguas = useReguas();
  const miolo = largura === 'lista' ? reguas.cabecalhoLista : reguas.cabecalho;
  return (
    <View style={[styles.header, faixaTopoVisivel && styles.headerComFaixa]}>
      <View style={[styles.interno, reguas.ativa ? miolo : coluna]}>
        <View style={[styles.row, quebraAcoes && styles.rowQuebra]}>
          <View style={[styles.leftCol, saudacaoCompacta && styles.leftColCompacta]}>
            {left}
            <View style={styles.texts}>
              {eyebrow || eyebrowBadges ? <View style={styles.eyebrowRow}>
                {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
                {/* Os selos moram num contêiner de altura zero, centrado na
                    linha do texto: aparecem, mas não entram na conta da altura
                    da linha. Antes, a pílula "oculto" (entrelinha própria mais
                    borda e enchimento) era mais alta que o eyebrow, e ligar o
                    olho empurrava o cabeçalho inteiro para baixo (achado G5).
                    Sem medida copiada à mão: vale para qualquer selo e escala.
                    A fileira de dentro é absoluta porque, filha direta de um
                    contêiner de altura zero, o Android media o texto com altura
                    zero e só a borda da pílula aparecia (visto no emulador). */}
                {eyebrowBadges ? (
                  <View style={styles.selos}>
                    <View style={styles.selosLinha}>{eyebrowBadges}</View>
                  </View>
                ) : null}
              </View> : null}
              {/* Duas linhas, não uma. Com o teto em 1, "Lançamentos" virava
                  "Lança..." assim que a direita do cabeçalho enchia — a palavra
                  era mutilada mesmo havendo altura de sobra logo abaixo. Com 2,
                  o título continua numa linha só onde cabe (nada muda em tela
                  folgada) e QUEBRA em vez de truncar onde aperta. Reticências
                  voltam a ser o último recurso, não o primeiro. */}
              <Text style={[styles.title, saudacaoCompacta && styles.titleCompacto]} numberOfLines={saudacaoCompacta ? 1 : 2} adjustsFontSizeToFit={saudacaoCompacta} minimumFontScale={saudacaoCompacta ? 1 / Math.max(1, fontScale) : undefined} accessibilityRole="header">
                {title}
              </Text>
            </View>
          </View>
          {right ? <View style={[styles.right, quebraAcoes && styles.rightQuebra]}>{right}</View> : null}
        </View>
        {children}
      </View>
    </View>
  );
}

/** Escala de fonte do sistema a partir da qual o cabeçalho empilha as ações. */
const FONTE_GRANDE = 1.25;

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: theme.rule,
  },
  headerComFaixa: { paddingTop: spacing.sm },
  interno: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  /* Regra dura, não negociável: o seletor de carteira e os botões de ação
     NUNCA encolhem e NUNCA saem da tela — só o título/saudação cede espaço,
     até truncar com reticências se precisar. Por isso `right` tem
     `flexShrink: 0` (nem tenta encolher, então nunca corre risco de perder a
     briga por espaço e ficar cortado) e só `leftCol`/`texts` têm
     `flexShrink: 1`.

     `minWidth: 0` em `leftCol`/`texts` é o que faz esse encolhimento
     funcionar de verdade na web: sem ele, o padrão do CSS flexbox é um item
     nunca encolher abaixo do tamanho intrínseco do próprio conteúdo (aqui, o
     texto do título por extenso) — `flexShrink: 1` sozinho não é suficiente,
     e é exatamente essa lacuna que fazia a pílula de carteira estourar a
     borda da tela em celular grande antes desta correção. */
  rowQuebra: { flexWrap: 'wrap', rowGap: spacing.sm },
  rightQuebra: { marginLeft: 'auto' },
  leftCol: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, flexShrink: 1, minWidth: 0 },
  leftColCompacta: { gap: spacing.sm },
  texts: { flexShrink: 1, minWidth: 0 },

  eyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  selos: { height: 0, justifyContent: 'center', overflow: 'visible' },
  selosLinha: { position: 'absolute', left: 0, flexDirection: 'row', alignItems: 'center', gap: 6 },
  right: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexShrink: 0 },
  eyebrow: {
    fontFamily: fonts.regular,
    fontSize: type.legenda,
    color: theme.accent2,
    letterSpacing: tracking.pequeno,
  },
  /* Era textStyles.headline (24) — grande demais pro papel que essa linha
     cumpre (é uma saudação/rótulo de tela, não um valor em destaque), e ficava
     ainda mais evidente ao lado dos ícones e da pílula de carteira, que são
     pequenos por design. textStyles.title (20) já existe pra esse papel
     intermediário — reaproveitado em vez de inventar um tamanho novo. */
  title: {
    ...textStyles.title,
    color: theme.ink,
    /* Nunca partir PALAVRA. Com duas linhas liberadas, o react-native-web
       passou a quebrar "Lançamentos" em "Lançam"/"entos" quando a direita do
       cabeçalho aperta a coluna — o que é pior que a reticência que as duas
       linhas vieram resolver. Quebrar só entre palavras devolve a decisão
       pro caminho normal: cabe em uma linha, cabe em duas, ou elide. */
    ...({ wordBreak: 'keep-all', overflowWrap: 'normal' } as any),
  },
  titleCompacto: {
    fontFamily: fonts.brandRegular,
    fontSize: Platform.OS === 'ios' ? type.legenda + spacing.fio : Platform.OS === 'android' ? type.nota : type.legenda,
    letterSpacing: Platform.OS === 'android' ? tracking.rotulo : tracking.pequeno,
    lineHeight: Math.round((Platform.OS === 'ios' ? type.legenda + spacing.fio : Platform.OS === 'android' ? type.nota : type.legenda) * 1.25),
  },
});
