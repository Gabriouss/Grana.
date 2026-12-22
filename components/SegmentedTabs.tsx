import { startTransition, useEffect, useOptimistic, useRef, useState } from 'react';
import { Animated, ScrollView, StyleSheet, Text, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { theme, radius, fonts, type, touchTarget, vidro, tracking, spacing } from '@/lib/theme';
import AppPressable from './AppPressable';
import { usePrefersReducedTransparency, useReducedMotion } from '@/lib/motion';

/* Recuo interno do trilho e espaço entre os botões. */
const PAD = spacing.xs;
const GAP = spacing.xs;
const BORDA = 1;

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
    Animated.spring(translateX, { toValue: escolhida.x, useNativeDriver: true, speed: 34, bounciness: 2 }).start();
  }, [escolhida?.x, reduzirMovimento, translateX]);

  function medir(key: string, e: LayoutChangeEvent) {
    const { x, width } = e.nativeEvent.layout;
    setMedidas((m) => (m[key]?.x === x && m[key]?.w === width ? m : { ...m, [key]: { x, w: width } }));
  }

  return (
    <View
      style={[styles.segmented, reduzirTransparencia && styles.segmentedSolido, style]}
      {...({ role: 'tablist', 'aria-label': 'Escolha uma opção', 'aria-orientation': 'horizontal' } as any)}
    >
      <ScrollView
        horizontal
        bounces={false}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.fileira}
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
            style={[styles.pill, reduzirTransparencia && styles.pillSolida, { width: escolhida.w, transform: [{ translateX }], pointerEvents: 'none' }]}
          />
        )}
        {options.map((opt) => (
          <AppPressable
            key={opt.key}
            scaleOnPress={false}
            onPress={() => startTransition(() => { marcar(opt.key); onChange(opt.key); })}
            onLayout={(e: LayoutChangeEvent) => medir(opt.key, e)}
            accessibilityRole="tab"
            accessibilityState={{ selected: marcado === opt.key }}
            android_ripple={{ color: theme.hover, borderless: false }}
            style={({ hovered }) => [styles.segmentBtn, { minWidth: minimo }, hovered && marcado !== opt.key && styles.segmentBtnHover]}
          >
            <Text numberOfLines={1} style={[styles.segmentText, marcado === opt.key && styles.segmentTextOn]}>{opt.label}</Text>
          </AppPressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  /* O fio especular fica só no topo da seleção translúcida. */
  segmented: {
    backgroundColor: vidro.bgBot, borderRadius: radius.sm, padding: PAD,
    borderWidth: BORDA, borderColor: vidro.bordaSutil,
  },
  segmentedSolido: { backgroundColor: theme.paper, borderColor: theme.rule },
  /* flexGrow 1: com espaço de sobra, os botões dividem a largura toda do trilho. */
  fileira: { flexGrow: 1, flexDirection: 'row', gap: GAP },
  pill: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    ...theme.seletorAtivo,
    borderWidth: 1,
    borderTopColor: vidro.especular,
    borderRadius: radius.sm - 2,
  },
  pillSolida: { ...theme.seletorSolido, borderTopColor: theme.seletorSolido.borderColor },
  regua: { position: 'absolute', left: 0, top: 0, flexDirection: 'row', opacity: 0 },
  segmentBtn: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minHeight: touchTarget, paddingVertical: spacing.xs, paddingHorizontal: spacing.xs, borderRadius: radius.sm - 2, alignItems: 'center', justifyContent: 'center' },
  segmentBtnHover: { backgroundColor: theme.rule },
  segmentText: { flexShrink: 0, color: theme.seletorInativo, fontSize: type.legenda, letterSpacing: tracking.pequeno, fontFamily: fonts.light },
  segmentTextOn: { color: theme.ink },
});
