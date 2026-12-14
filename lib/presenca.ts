import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Animated, Easing } from 'react-native';
import { saida, TEMPO, UI_OUT, useReducedMotion } from './motion';

export type EstadoProgressoModal = {
  progresso: Animated.Value;
  visivel: boolean;
  reduzir: boolean;
};

export const ProgressoModal = createContext<EstadoProgressoModal | null>(null);
export const useProgressoModal = () => useContext(ProgressoModal);

/**
 * Controlador de presença para janelas, folhas e menus ancorados.
 *
 * Mantém a superfície montada enquanto anima a saída (~20% mais rápida que a
 * entrada) e parte sempre do valor em curso se for interrompida ou reaberta no
 * meio do caminho. Em bloqueio de privacidade (`imediato`) ou preferência de
 * movimento reduzido, desmonta e oculta sem atraso.
 */
export function usePresenca(aberto: boolean, duracao: number = TEMPO.painel, imediato = false) {
  const reduzir = useReducedMotion();
  const direto = imediato || reduzir;
  const [retido, reter] = useState(() => aberto && !direto);
  const progresso = useRef(new Animated.Value(direto && aberto ? 1 : 0)).current;

  useEffect(() => {
    if (direto) {
      progresso.setValue(aberto ? 1 : 0);
      reter(false);
      return;
    }
    if (!aberto && !retido) {
      progresso.setValue(0);
      return;
    }
    if (aberto && !retido) reter(true);
    let atual = true;
    const animacao = Animated.timing(progresso, {
      toValue: aberto ? 1 : 0,
      duration: aberto ? duracao : saida(duracao),
      easing: Easing.bezier(...UI_OUT),
      useNativeDriver: true,
    });
    animacao.start(({ finished }) => {
      if (atual && finished && !aberto) reter(false);
    });
    return () => {
      atual = false;
      animacao.stop();
    };
  }, [aberto, direto, duracao, progresso, retido]);

  return { presente: aberto || (!direto && retido), progresso, reduzir };
}
