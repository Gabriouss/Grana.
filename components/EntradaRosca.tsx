import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Easing, Platform } from 'react-native';
import { TEMPO, UI_OUT, useReducedMotion } from '@/lib/motion';

/** A rosca inteira entra uma vez ao montar (sem apagar em `opacity: 0` a cada
 *  retorno de aba). Selecionar uma categoria mantém a posição das fatias. */
export default function EntradaRosca({ children }: { children: ReactNode }) {
  const reduzir = useReducedMotion();
  const jaEntrou = useRef(false);
  const progresso = useRef(new Animated.Value(reduzir ? 1 : 0)).current;
  useEffect(() => {
    if (reduzir) {
      jaEntrou.current = true;
      progresso.setValue(1);
      return;
    }
    if (jaEntrou.current) return;
    jaEntrou.current = true;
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
  }, [progresso, reduzir]);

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
