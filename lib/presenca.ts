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
  const retido = useRef(false);
  const [, desmontar] = useState(0);
  const progresso = useRef(new Animated.Value(direto && aberto ? 1 : 0)).current;

  useEffect(() => {
    if (direto) {
      progresso.setValue(aberto ? 1 : 0);
      retido.current = false;
      return;
    }
    if (!aberto && !retido.current) {
      progresso.setValue(0);
      return;
    }
    if (aberto) retido.current = true;
    let atual = true;
    const duracaoSaida = saida(duracao);
    const concluirSaida = () => {
      if (!atual || aberto || !retido.current) return;
      progresso.setValue(0);
      retido.current = false;
      desmontar(n => n + 1);
    };
    /* Se o conteúdo animado desmontar antes do fim da saída, o Animated para o
       nó com `finished: false`; e se o driver nativo perder o retorno numa
       troca de janela, o prazo abaixo solta a retenção para nunca deixar um
       Modal transparente vazio bloqueando toques no Android. */
    const guarda = !aberto && typeof setTimeout === 'function'
      ? setTimeout(concluirSaida, duracaoSaida + 120)
      : undefined;
    (guarda as { unref?: () => void } | undefined)?.unref?.();
    const animacao = Animated.timing(progresso, {
      toValue: aberto ? 1 : 0,
      duration: aberto ? duracao : duracaoSaida,
      easing: Easing.bezier(...UI_OUT),
      useNativeDriver: true,
    });
    animacao.start(() => {
      if (!aberto) concluirSaida();
    });
    return () => {
      atual = false;
      if (guarda !== undefined && typeof clearTimeout === 'function') clearTimeout(guarda);
      animacao.stop();
    };
  }, [aberto, direto, duracao, progresso]);

  return { presente: aberto || (!direto && retido.current), progresso, reduzir };
}
