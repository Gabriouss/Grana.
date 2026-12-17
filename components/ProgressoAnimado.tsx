import { useEffect, useRef } from 'react';
import { Animated, Easing, Platform } from 'react-native';
import { TEMPO, UI_OUT, useReducedMotion } from '@/lib/motion';

export default function ProgressoAnimado({ fracao, cor }: { fracao: number; cor: string }) {
  const reduzir = useReducedMotion();
  const alvo = Number.isFinite(fracao) ? Math.max(0, Math.min(1, fracao)) : 0;
  const escala = useRef(new Animated.Value(reduzir ? alvo : 0)).current;
  useEffect(() => {
    if (reduzir) { escala.setValue(alvo); return; }
    const animacao = Animated.timing(escala, {
      toValue: alvo, duration: TEMPO.painel, easing: Easing.bezier(...UI_OUT),
      useNativeDriver: Platform.OS !== 'web', isInteraction: false,
    });
    animacao.start();
    return () => animacao.stop();
  }, [escala, alvo, reduzir]);
  return <Animated.View testID="progresso-animado" style={{
    width: '100%', height: '100%', borderRadius: 3, backgroundColor: cor,
    transformOrigin: 'left center', transform: [{ scaleX: escala }],
  }} />;
}
