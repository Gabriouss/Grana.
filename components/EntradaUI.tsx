import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Animated, Easing, Platform, View, type StyleProp, type ViewStyle } from 'react-native';
import { atrasoBloco, ENTRADAS, UI_OUT, UI_OUT_CSS, useReducedMotion } from '@/lib/motion';

type Props = {
  tipo: keyof typeof ENTRADAS;
  indice?: number;
  animar?: boolean;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
};

export default function EntradaUI({ indice = 0, animar = true, ...props }: Props) {
  // Não criar valores nem assinar eventos para o restante da lista virtualizada.
  const entrar = useRef(animar && indice < 4).current;
  if (!entrar) return <>{props.children}</>;
  return <Entrada {...props} atraso={atrasoBloco(indice)} />;
}

function Entrada({ tipo, atraso, children, style }: Props & { atraso: number }) {
  const reduzir = useReducedMotion();
  const inicial = useRef({ ...ENTRADAS[tipo], atraso, reduzir }).current;
  const alvo = useRef<View>(null);
  const valor = useRef<Animated.Value | null>(null);
  if (Platform.OS !== 'web' && !valor.current) valor.current = new Animated.Value(reduzir ? 1 : 0);
  const progresso = valor.current;
  const { x, y, escala, ms } = inicial;

  useLayoutEffect(() => {
    if (inicial.reduzir || reduzir) {
      inicial.reduzir = true;
      progresso?.setValue(1);
      return;
    }
    if (Platform.OS === 'web') {
      const elemento = alvo.current as unknown as HTMLElement | null;
      const animacao = elemento?.animate?.([
        { opacity: 0.35, transform: `translate(${x}px,${y}px) scale(${escala})` },
        { opacity: 1, transform: 'translate(0,0) scale(1)' },
      ], { duration: ms, delay: inicial.atraso, easing: UI_OUT_CSS, fill: 'backwards' });
      return () => animacao?.cancel();
    }
    if (!progresso) return;
    const animacao = Animated.timing(progresso, {
      toValue: 1, duration: ms, delay: inicial.atraso, easing: Easing.bezier(...UI_OUT),
      useNativeDriver: true, isInteraction: false,
    });
    animacao.start();
    return () => animacao.stop();
  }, [reduzir, inicial, progresso, ms, x, y, escala]);

  if (!progresso) return <View ref={alvo} style={style}>{children}</View>;
  const de = (a: number, b: number) => progresso.interpolate({ inputRange: [0, 1], outputRange: [a, b] });
  return (
    <Animated.View style={[style, {
      opacity: de(0.35, 1),
      transform: [{ translateX: de(x, 0) }, { translateY: de(y, 0) }, { scale: de(escala, 1) }],
    }]}>{children}</Animated.View>
  );
}
