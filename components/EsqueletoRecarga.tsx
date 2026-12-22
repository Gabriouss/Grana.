import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Easing, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { LOOP_SUAVE, useReducedMotion } from '@/lib/motion';
import { radius, screenRhythm, spacing, theme, touchTarget } from '@/lib/theme';

const DURACAO_PULSO_MS = 900;
const OPACIDADE_MIN = 0.45;
const OPACIDADE_MAX = 0.85;
const OPACIDADE_ESTATICA = 0.65;

/**
 * Esqueleto silencioso em `Raised Tide` (`#0b2d35`) durante recarga de mês ou
 * carteira. Respira entre 0.45 e 0.85 de opacidade sem spinner estridente e
 * permanece estático quando `useReducedMotion` está ativo.
 */
export function usePulsoSilencioso(ativo = true) {
  const reduzir = useReducedMotion();
  const opacidade = useRef(
    Animated?.Value ? new Animated.Value(reduzir ? OPACIDADE_ESTATICA : OPACIDADE_MIN) : null
  ).current;

  useEffect(() => {
    if (!opacidade) return;
    if (!ativo || reduzir || !Animated?.loop || !Animated?.sequence || !Animated?.timing) {
      opacidade.setValue(OPACIDADE_ESTATICA);
      return;
    }
    opacidade.setValue(OPACIDADE_MIN);
    const curva = Easing?.bezier ? Easing.bezier(...LOOP_SUAVE) : undefined;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacidade, {
          toValue: OPACIDADE_MAX,
          duration: DURACAO_PULSO_MS,
          ...(curva ? { easing: curva } : null),
          useNativeDriver: true,
          isInteraction: false,
        }),
        Animated.timing(opacidade, {
          toValue: OPACIDADE_MIN,
          duration: DURACAO_PULSO_MS,
          ...(curva ? { easing: curva } : null),
          useNativeDriver: true,
          isInteraction: false,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [ativo, opacidade, reduzir]);

  return opacidade;
}

export function EsqueletoBarra({
  largura = '60%',
  altura = 14,
  style,
}: {
  largura?: number | `${number}%`;
  altura?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const opacidade = usePulsoSilencioso(true);
  const Caixa = Animated?.View ?? View;
  return (
    <Caixa
      pointerEvents="none"
      importantForAccessibility="no"
      aria-hidden
      style={[
        styles.barra,
        { width: largura, height: altura },
        opacidade ? { opacity: opacidade } : { opacity: OPACIDADE_ESTATICA },
        style,
      ]}
    />
  );
}

export default function EsqueletoRecarga({
  variante = 'lista',
  linhas = 4,
  estilo,
  topo = false,
  heroi,
}: {
  variante?: 'lista' | 'inicio';
  linhas?: number;
  estilo?: StyleProp<ViewStyle>;
  /** Início no celular: guarda o lugar do cabeçalho, do mês e dos atalhos, para o
      primeiro card já nascer onde vai ficar. */
  topo?: boolean;
  /** Primeiro card já pronto (o Livre guardado no aparelho), no lugar do esqueleto dele. */
  heroi?: ReactNode;
}) {
  const opacidade = usePulsoSilencioso(true);
  const Caixa = Animated?.View ?? View;

  if (variante === 'inicio') {
    return (
      <View
        style={[styles.inicioWrap, topo && styles.inicioComTopo, estilo]}
        /* Com o card pronto dentro, o leitor de tela precisa entrar nele. */
        {...(heroi ? null : { accessibilityRole: 'progressbar' as const, accessibilityLabel: 'Carregando dados' })}
      >
        {topo && (
          <Caixa style={{ opacity: opacidade ?? OPACIDADE_ESTATICA }}>
            <View style={styles.topoCabecalho}>
              <View style={[styles.traco, styles.topoAvatar]} />
              <View style={styles.linhaEsq}>
                <View style={[styles.traco, { width: '24%', height: 10 }]} />
                <View style={[styles.traco, { width: '46%', height: 14 }]} />
              </View>
            </View>
            <View style={[styles.traco, styles.topoMes]} />
            {[0, 1].map((i) => (
              <View key={i} style={styles.topoAtalhos}>
                <View style={[styles.traco, styles.topoAtalho]} />
                <View style={[styles.traco, styles.topoAtalho]} />
              </View>
            ))}
          </Caixa>
        )}
        {heroi ?? <Caixa style={[styles.cardHeroi, opacidade ? { opacity: opacidade } : { opacity: OPACIDADE_ESTATICA }]}>
          <View style={[styles.traco, { width: '38%', height: 12 }]} />
          <View style={[styles.traco, { width: '64%', height: 28, marginTop: spacing.xs }]} />
          <View style={styles.divisor} />
          <View style={[styles.traco, { width: '82%', height: 12 }]} />
          <View style={[styles.traco, { width: '70%', height: 12 }]} />
        </Caixa>}
        <Caixa style={[styles.cardBloco, opacidade ? { opacity: opacidade } : { opacity: OPACIDADE_ESTATICA }]}>
          <View style={[styles.traco, { width: '46%', height: 14 }]} />
          <View style={[styles.traco, { width: '92%', height: 64, borderRadius: radius.md }]} />
        </Caixa>
        <Caixa style={[styles.cardBloco, opacidade ? { opacity: opacidade } : { opacity: OPACIDADE_ESTATICA }]}>
          <View style={[styles.traco, { width: '34%', height: 14 }]} />
          <View style={[styles.traco, { width: '88%', height: 14 }]} />
          <View style={[styles.traco, { width: '74%', height: 14 }]} />
        </Caixa>
      </View>
    );
  }

  return (
    <View
      style={[styles.listaWrap, estilo]}
      accessibilityRole="progressbar"
      accessibilityLabel="Carregando mês"
    >
      {Array.from({ length: linhas }, (_, i) => (
        <Caixa
          key={`esq-${i}`}
          style={[styles.linhaCard, opacidade ? { opacity: opacidade } : { opacity: OPACIDADE_ESTATICA }]}
        >
          <View style={styles.linhaEsq}>
            <View style={[styles.traco, { width: i % 2 === 0 ? '58%' : '46%', height: 14 }]} />
            <View style={[styles.traco, { width: '32%', height: 11 }]} />
          </View>
          <View style={[styles.traco, { width: 76, height: 15 }]} />
        </Caixa>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  inicioWrap: {
    flex: 1,
    backgroundColor: theme.paper,
    paddingHorizontal: screenRhythm.padding,
    paddingTop: spacing.xl,
    gap: screenRhythm.gap,
  },
  /* Medidas da Início carregada: cabeçalho de 62, seletor de mês e grade 2x2. */
  inicioComTopo: { paddingTop: 0 },
  topoCabecalho: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, height: 62, marginBottom: screenRhythm.padding },
  topoAvatar: { width: 36, height: 36, borderRadius: radius.pill },
  topoMes: { height: touchTarget + 10, borderRadius: radius.md, marginBottom: spacing.md + screenRhythm.gap },
  topoAtalhos: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.sm },
  topoAtalho: { flex: 1, height: touchTarget, borderRadius: radius.md },
  cardHeroi: {
    backgroundColor: theme.paperRaised,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: theme.rule,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  cardBloco: {
    backgroundColor: theme.paperRaised,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: theme.rule,
    padding: spacing.lg,
    gap: spacing.md,
  },
  divisor: {
    height: 1,
    backgroundColor: theme.rule,
    marginVertical: spacing.xs,
  },
  listaWrap: {
    paddingHorizontal: screenRhythm.padding,
    paddingTop: screenRhythm.gap,
    gap: screenRhythm.gap,
  },
  linhaCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: theme.paperRaised,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: theme.rule,
    padding: spacing.md,
    minHeight: 68,
    gap: spacing.md,
  },
  linhaEsq: {
    flex: 1,
    gap: 6,
  },
  traco: {
    backgroundColor: theme.superficieInativa,
    borderRadius: radius.sm,
  },
  barra: {
    backgroundColor: theme.paperRaised,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: theme.rule,
  },
});
