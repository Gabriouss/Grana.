import { useCallback, useRef, type ReactNode } from 'react';
import { Animated, Easing, Platform } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { TEMPO, UI_OUT, useReducedMotion } from '@/lib/motion';

/** A rosca inteira entra de uma vez. Selecionar uma categoria mantém a posição das fatias. */
export default function EntradaRosca({ children }: { children: ReactNode }) {
  const reduzir = useReducedMotion();
  const progresso = useRef(new Animated.Value(reduzir ? 1 : 0)).current;
  useFocusEffect(useCallback(() => {
    if (reduzir) {
      progresso.setValue(1);
      return;
    }
    progresso.setValue(0);
    const entrada = Animated.timing(progresso, {
      toValue: 1,
      duration: TEMPO.recibo,
      easing: Easing.bezier(...UI_OUT),
      useNativeDriver: Platform.OS !== 'web',
      isInteraction: false,
    });
    entrada.start();
    return () => entrada.stop();
  }, [progresso, reduzir]));

  return (
    <Animated.View testID="entrada-rosca" style={{
      opacity: progresso,
      transform: [
        { scale: progresso.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) },
        { rotate: progresso.interpolate({ inputRange: [0, 1], outputRange: ['-8deg', '0deg'] }) },
      ],
    }}>
      {children}
    </Animated.View>
  );
}
