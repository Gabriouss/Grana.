import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Easing, View, type StyleProp, type ViewStyle } from 'react-native';
import { TEMPO, UI_OUT, useReducedMotion } from '@/lib/motion';

const PASSO_DP = 8;

/**
 * Direção sutil na troca de mês (8dp em 180ms `UI_OUT`):
 * - Ao avançar o mês (`atual > anterior`), desliza discretamente para a
 *   esquerda (`+8 -> 0`).
 * - Ao voltar o mês (`atual < anterior`), desliza discretamente para a
 *   direita (`-8 -> 0`).
 * Com `useReducedMotion`, não há deslocamento.
 */
export default function TransicaoMes({
  ano,
  mes,
  style,
  children,
}: {
  ano: number;
  mes: number;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const reduzir = useReducedMotion();
  const indice = ano * 12 + mes;
  const anteriorRef = useRef(indice);
  const translateX = useRef(Animated?.Value ? new Animated.Value(0) : null).current;
  const opacity = useRef(Animated?.Value ? new Animated.Value(1) : null).current;

  useEffect(() => {
    const anterior = anteriorRef.current;
    anteriorRef.current = indice;
    if (!translateX || !opacity) return;
    if (reduzir || indice === anterior) {
      translateX.setValue(0);
      opacity.setValue(1);
      return;
    }

    const origemX = indice > anterior ? PASSO_DP : -PASSO_DP;
    translateX.setValue(origemX);
    opacity.setValue(0.82);
    const curva = Easing?.bezier ? Easing.bezier(...UI_OUT) : undefined;
    const anim = Animated.parallel([
      Animated.timing(translateX, {
        toValue: 0,
        duration: TEMPO.entrada,
        ...(curva ? { easing: curva } : null),
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 1,
        duration: TEMPO.entrada,
        ...(curva ? { easing: curva } : null),
        useNativeDriver: true,
      }),
    ]);
    anim.start();
    return () => anim.stop();
  }, [indice, opacity, reduzir, translateX]);

  if (!Animated?.View || !translateX || !opacity) {
    return <View style={style}>{children}</View>;
  }

  return (
    <Animated.View style={[style, { opacity, transform: [{ translateX }] }]}>
      {children}
    </Animated.View>
  );
}
