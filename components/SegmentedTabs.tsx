import { startTransition, useEffect, useOptimistic, useRef, useState } from 'react';
import { Animated, ScrollView, StyleSheet, Text, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { theme, radius, fonts, type, touchTarget, tracking, spacing } from '@/lib/theme';
import { useColunaLateral } from '@/lib/breakpoints';
import AppPressable from './AppPressable';
import { SOLTAR, usePrefersReducedTransparency, useReducedMotion } from '@/lib/motion';

const GAP = spacing.xs;
/* Sem trilho nem moldura (Gabriel, 23/12/2026). No celular o recuo em volta das
   opções continua o do trilho antigo, 4 + 1 de fio, para nada mudar de lugar. */
const RECUO = spacing.xs + 1;
/* Ao lado da barra da web a opção tem 30 px de desenho e de espaço ocupado. O
   que falta para o alvo de 44 px é área invisível, metade acima e metade abaixo. */
const ALTURA_LARGA = 30;
const SOBRA_ALVO = (44 - ALTURA_LARGA) / 2;
const ALVO_LARGO = { top: SOBRA_ALVO, bottom: SOBRA_ALVO, left: 0, right: 0 };

type Medida = { x: number; w: number };

/** Segmentado com uma "pílula" que desliza suavemente até a opção
    selecionada, em vez de só trocar o estilo do botão na hora.

    A largura natural dos textos é medida fora do fluxo para a própria
    divisão em colunas não limitar a medida. Só rola se faltar espaço. */
export default function SegmentedTabs<T extends string>({
  options,
  value,
  onChange,
  style,
}: {
  options: { key: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const [medidas, setMedidas] = useState<Record<string, Medida>>({});
  const [larguras, setLarguras] = useState<Record<string, number>>({});
  const minimo = Math.ceil(Math.max(0, ...options.map(({ label }) => larguras[label] ?? 0))) + 2 * spacing.xs;
  const translateX = useRef(new Animated.Value(0)).current;
  const reduzirMovimento = useReducedMotion();
  const larga = useColunaLateral() > 0;
  const reduzirTransparencia = usePrefersReducedTransparency();
  /* A pílula e o texto respondem no quadro do toque; a tela troca o
     conteúdo numa transição logo depois. Recusada a troca, volta ao valor real. */
  const [marcado, marcar] = useOptimistic(value);
  const escolhida = medidas[marcado];
  const primeiraVez = useRef(true);

  useEffect(() => {
    if (!escolhida) return;
    if (reduzirMovimento || primeiraVez.current) {
      primeiraVez.current = false;
      translateX.setValue(escolhida.x);
      return;
    }
    Animated.spring(translateX, { toValue: escolhida.x, useNativeDriver: true, speed: SOLTAR.speed, bounciness: SOLTAR.bounciness }).start();
  }, [escolhida?.x, reduzirMovimento, translateX]);

  function medir(key: string, e: LayoutChangeEvent) {
    const { x, width } = e.nativeEvent.layout;
    setMedidas((m) => (m[key]?.x === x && m[key]?.w === width ? m : { ...m, [key]: { x, w: width } }));
  }

  return (
    <View
      style={[larga && styles.larga, style]}
      {...({ role: 'tablist', 'aria-label': 'Escolha uma opção', 'aria-orientation': 'horizontal' } as any)}
    >
      <ScrollView
        horizontal
        bounces={false}
        showsHorizontalScrollIndicator={false}
        style={larga && styles.rolagemLarga}
        contentContainerStyle={[styles.fileira, larga && styles.fileiraLarga]}
      >
        <View pointerEvents="none" aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.regua}>
          {options.map(({ key, label }) => (
            <Text key={key} numberOfLines={1} style={styles.segmentText}
              onLayout={e => {
                const largura = e.nativeEvent.layout.width;
                setLarguras(prev => prev[label] === largura ? prev : { ...prev, [label]: largura });
              }}>{label}</Text>
          ))}
        </View>
        {escolhida && (
          <Animated.View
            style={[styles.pill, larga && styles.pillLarga, reduzirTransparencia && styles.pillSolida, { width: escolhida.w, transform: [{ translateX }], pointerEvents: 'none' }]}
          />
        )}
        {options.map((opt) => (
          <AppPressable
            key={opt.key}
            scaleOnPress={false}
            hitSlop={larga ? ALVO_LARGO : undefined}
            tatil="acao"
            onPress={() => startTransition(() => { marcar(opt.key); onChange(opt.key); })}
            onLayout={(e: LayoutChangeEvent) => medir(opt.key, e)}
            accessibilityRole="tab"
            accessibilityState={{ selected: marcado === opt.key }}
            style={({ hovered }) => [styles.segmentBtn, larga && styles.segmentBtnLargo, { minWidth: minimo }, hovered && marcado !== opt.key && styles.segmentBtnHover]}
          >
            <Text numberOfLines={1} style={[styles.segmentText, marcado === opt.key && styles.segmentTextOn]}>{opt.label}</Text>
          </AppPressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  larga: { height: ALTURA_LARGA },
  /* A rolagem recorta o que sai dela: as margens negativas abrem espaço para o
     alvo de 44 px e para o anel de foco sem ocupar lugar na tela. */
  rolagemLarga: { flexGrow: 0, flexShrink: 0, marginVertical: -SOBRA_ALVO, marginHorizontal: -spacing.xs },
  /* flexGrow 1: com espaço de sobra, os botões dividem a largura toda. */
  fileira: { flexGrow: 1, flexDirection: 'row', gap: GAP, padding: RECUO },
  fileiraLarga: { paddingVertical: SOBRA_ALVO, paddingHorizontal: spacing.xs },
  pill: {
    position: 'absolute',
    top: RECUO,
    bottom: RECUO,
    left: 0,
    backgroundColor: theme.seletorAtivo.backgroundColor,
    borderRadius: radius.sm - 2,
  },
  pillLarga: { top: SOBRA_ALVO, bottom: SOBRA_ALVO },
  pillSolida: { backgroundColor: theme.seletorSolido.backgroundColor },
  regua: { position: 'absolute', left: 0, top: 0, flexDirection: 'row', opacity: 0 },
  segmentBtn: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minHeight: touchTarget, paddingVertical: spacing.xs, paddingHorizontal: spacing.xs, borderRadius: radius.sm - 2, alignItems: 'center', justifyContent: 'center' },
  segmentBtnLargo: { minHeight: ALTURA_LARGA, height: ALTURA_LARGA, paddingVertical: 0 },
  segmentBtnHover: { backgroundColor: theme.hover },
  segmentText: { flexShrink: 0, color: theme.inkFaint, fontSize: type.legenda, letterSpacing: tracking.pequeno, fontFamily: fonts.light },
  segmentTextOn: { color: theme.ink },
});
