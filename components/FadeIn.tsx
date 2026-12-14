import { useEffect, useRef } from 'react';
import { Animated, Easing, View, type StyleProp, type ViewStyle } from 'react-native';
import { TEMPO, UI_OUT, useReducedMotion } from '@/lib/motion';

const ATRASO_MAXIMO_MS = 105; // 180ms + 105ms = 285ms (< 300ms)
const SUBIDA_DP = 8;

/**
 * Entrada suave e curta (180ms `UI_OUT`, cascata limitada a 35ms por degrau e
 * teto total abaixo de 300ms). Roda no máximo uma vez por montagem e respeita
 * `animar={false}` para não repetir quando preferências assíncronas chegarem.
 */
export default function FadeIn({
  children,
  delay = 0,
  animar = true,
  style,
}: {
  children: React.ReactNode;
  delay?: number;
  animar?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const reduzirMovimento = useReducedMotion();
  const direto = reduzirMovimento || !animar;
  const jaEntrou = useRef(direto);
  const opacity = useRef(Animated?.Value ? new Animated.Value(direto ? 1 : 0) : null).current;
  const translateY = useRef(Animated?.Value ? new Animated.Value(direto ? 0 : SUBIDA_DP) : null).current;

  useEffect(() => {
    if (!opacity || !translateY) return;
    if (reduzirMovimento || !animar) {
      jaEntrou.current = true;
      opacity.setValue(1);
      translateY.setValue(0);
      return;
    }
    if (jaEntrou.current) return;
    jaEntrou.current = true;

    const atraso = Math.min(ATRASO_MAXIMO_MS, Math.max(0, delay));
    const curva = Easing?.bezier ? Easing.bezier(...UI_OUT) : undefined;
    const anim = Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: TEMPO.entrada,
        delay: atraso,
        ...(curva ? { easing: curva } : null),
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration: TEMPO.entrada,
        delay: atraso,
        ...(curva ? { easing: curva } : null),
        useNativeDriver: true,
      }),
    ]);
    anim.start();
    return () => anim.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduzirMovimento, animar]);

  if (!Animated?.View || !opacity || !translateY) {
    return <View style={style}>{children}</View>;
  }

  return (
    <Animated.View style={[style, { opacity, transform: [{ translateY }] }]}>
      {children}
    </Animated.View>
  );
}
