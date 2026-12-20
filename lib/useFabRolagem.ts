import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { TEMPO, UI_OUT, saida, useReducedMotion } from './motion';
import { spacing } from './theme';

export function useFabRolagem() {
  const [oculto, definirOculto] = useState(false);
  const anterior = useRef(0);
  const opacity = useRef(new Animated.Value(1)).current;
  const reduzir = useReducedMotion();
  useFocusEffect(useCallback(() => { definirOculto(false); }, []));
  useEffect(() => {
    const toValue = oculto ? 0 : 1;
    if (reduzir) {
      opacity.setValue(toValue);
      return;
    }
    const animacao = Animated.timing(opacity, {
      toValue, duration: oculto ? saida(TEMPO.menu) : TEMPO.menu,
      easing: Easing.bezier(...UI_OUT), useNativeDriver: true,
    });
    animacao.start();
    return () => animacao.stop();
  }, [oculto, opacity, reduzir]);

  const onScroll = useCallback(({ nativeEvent: e }: NativeSyntheticEvent<NativeScrollEvent>) => {
    const fim = Math.max(0, e.contentSize.height - e.layoutMeasurement.height);
    const y = Math.max(0, Math.min(fim, e.contentOffset.y));
    const delta = y - anterior.current;
    if (y > 0 && Math.abs(delta) < spacing.xs) return;
    anterior.current = y;
    definirOculto(y > 0 && delta > 0);
  }, []);
  return { onScroll, props: {
    pointerEvents: oculto ? 'none' as const : 'box-none' as const,
    accessibilityElementsHidden: oculto,
    importantForAccessibility: oculto ? 'no-hide-descendants' as const : 'auto' as const,
    style: { opacity },
  } };
}
