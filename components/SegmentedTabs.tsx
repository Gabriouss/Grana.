import { useEffect, useRef, useState } from 'react';
import { Animated, ScrollView, StyleSheet, Text, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { theme, radius, fonts, type, touchTarget, vidro, tracking, spacing } from '@/lib/theme';
import AppPressable from './AppPressable';
import { usePrefersReducedTransparency, useReducedMotion } from '@/lib/motion';

/* Recuo interno do trilho e espaço entre os botões. */
const PAD = 3;
const GAP = 3;
const BORDA = 1;

type Medida = { x: number; w: number };

/** Segmentado com uma "pílula" que desliza suavemente até a opção
    selecionada, em vez de só trocar o estilo do botão na hora.

    Rótulo sempre em uma linha (pedido do Gabriel, 20/12/2026: "Débito e Pix"
    quebrava em "Débito e / Pix"). Cada botão cresce pelo próprio texto e
    divide o que sobra; a pílula segue a posição e a largura MEDIDAS do botão
    escolhido, em vez de supor larguras iguais. Se a soma dos rótulos não
    couber (fonte a 130% numa tela estreita), a fileira rola na horizontal. */
export default function SegmentedTabs<T extends string>({
  options,
  value,
  onChange,
  style,
  compacto = false,
}: {
  options: { key: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  style?: StyleProp<ViewStyle>;
  /** Web larga: barra mais baixa (30 px) e rótulo micro, preservando 44 dp no celular. */
  compacto?: boolean;
}) {
  const [medidas, setMedidas] = useState<Record<string, Medida>>({});
  const translateX = useRef(new Animated.Value(0)).current;
  const reduzirMovimento = useReducedMotion();
  const reduzirTransparencia = usePrefersReducedTransparency();
  const escolhida = medidas[value];
  const primeiraVez = useRef(true);

  useEffect(() => {
    if (!escolhida) return;
    if (reduzirMovimento || primeiraVez.current) {
      primeiraVez.current = false;
      translateX.setValue(escolhida.x);
      return;
    }
    Animated.spring(translateX, { toValue: escolhida.x, useNativeDriver: true, speed: 22, bounciness: 6 }).start();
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
        {escolhida && (
          <Animated.View
            style={[styles.pill, reduzirTransparencia && styles.pillSolida, { width: escolhida.w, transform: [{ translateX }], pointerEvents: 'none' }]}
          />
        )}
        {options.map((opt) => (
          <AppPressable
            key={opt.key}
            scaleOnPress={false}
            onPress={() => onChange(opt.key)}
            onLayout={(e: LayoutChangeEvent) => medir(opt.key, e)}
            accessibilityRole="tab"
            accessibilityState={{ selected: value === opt.key }}
            android_ripple={{ color: theme.hover, borderless: false }}
            style={({ hovered }) => [styles.segmentBtn, compacto && styles.segmentBtnCompacto, hovered && value !== opt.key && styles.segmentBtnHover]}
          >
            <Text numberOfLines={1} style={[styles.segmentText, compacto && styles.segmentTextCompacto, value === opt.key && styles.segmentTextOn]}>{opt.label}</Text>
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
  /* Cresce pelo texto (flexShrink 0) e divide a sobra igualmente (flexGrow 1). */
  segmentBtn: { flexGrow: 1, flexShrink: 0, flexBasis: 'auto', minHeight: touchTarget, paddingVertical: 7, paddingHorizontal: spacing.md, borderRadius: radius.sm - 2, alignItems: 'center', justifyContent: 'center' },
  segmentBtnCompacto: { minHeight: 30, paddingVertical: 4 },
  segmentBtnHover: { backgroundColor: theme.rule },
  segmentText: { color: theme.seletorInativo, fontSize: type.legenda, letterSpacing: tracking.pequeno, fontFamily: fonts.light },
  segmentTextCompacto: { fontSize: type.micro, letterSpacing: tracking.pequeno, fontFamily: fonts.light },
  segmentTextOn: { color: theme.ink },
});
