import FundoDosBlocos from './FundoDosBlocos';
import { useEffect, useRef, type PropsWithChildren } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import { useIsFocused } from 'expo-router';
import { TEMPO, UI_OUT, useReducedMotion } from '@/lib/motion';
import { theme } from '@/lib/theme';
import { useBreakpoint } from '@/lib/breakpoints';
import { PrivacidadeDaCena } from '@/lib/privacy-context';

/**
 * Entrada direcional curta da cena ao trocar de aba.
 *
 * Por que existe: a troca de abas era corte seco — a tela nova simplesmente
 * substituía a anterior, sem nada dizendo de onde ela veio. Uma entrada curta
 * na direção do movimento dá à navegação um senso de lugar: ir pra direita na
 * barra traz a tela da direita.
 *
 * Três restrições que moldaram o desenho:
 *
 * 1. **A barra não se move.** Ela é o ponto fixo do app; animá-la junto faria
 *    a âncora escorregar. Só a cena entra.
 * 2. **A navegação não espera.** A troca de rota acontece na hora; isto é uma
 *    camada visual por cima. Nenhum toque fica bloqueado por 90ms.
 * 3. **Não toca no alvo do blur.** Este wrapper mora DENTRO do
 *    `TabBlurTarget`, como filho — a árvore que a barra amostra continua
 *    exatamente a mesma.
 *
 * 6dp e 90ms de propósito: troca de aba é ação de dezenas de vezes por dia,
 * e nessa frequência o movimento tem que ser quase imperceptível. Deslocamento
 * grande aqui viraria enjoo na terceira troca.
 */

/** Deslocamento lateral da entrada. Curto por ser interação frequente. */
const DESLOCAMENTO = 6;
const DURACAO = TEMPO.entrada;
const CURVA = Easing.bezier(...UI_OUT);
/* Web larga: a navegação é vertical (trilho lateral), então deslizar de lado
   não diz de onde a tela veio. Ali a troca é só um fade de 85 ms. */
const DURACAO_FADE_WEB = TEMPO.menu;

/* Última aba visitada, compartilhada entre as instâncias do wrapper (uma por
   tela). É o que permite saber a DIREÇÃO: sem comparar com a anterior, a cena
   só sabe que foi focada, não se veio da esquerda ou da direita. */
let ultimoIndice = 0;

export default function CenaAnimada({ indice, children }: PropsWithChildren<{ indice: number }>) {
  const focada = useIsFocused();
  const reduzirMovimento = useReducedMotion();
  const progresso = useRef(new Animated.Value(1)).current;
  const deslocamento = useRef(new Animated.Value(0)).current;
  const { ehAmplo } = useBreakpoint();
  const soFade = Platform.OS === 'web' && ehAmplo;
  const estavaFocada = useRef(false);
  const entradaPendente = useRef<'reduzido' | 'fade' | 'deslize' | null>(null);

  /* Prepara opacidade alta (0.86) e deslocamento curto ANTES do primeiro paint
     da aba focada: elimina tanto o apagão de `opacity: 0` quanto o salto de um
     quadro em `1 -> 0.82` que acontecia quando o `setValue` só rodava no efeito. */
  if (focada && !estavaFocada.current) {
    const veioDaEsquerda = indice > ultimoIndice;
    const mesmaAba = indice === ultimoIndice;
    ultimoIndice = indice;
    if (!mesmaAba) {
      progresso.setValue(0.86);
      if (reduzirMovimento) {
        deslocamento.setValue(0);
        entradaPendente.current = 'reduzido';
      } else if (soFade) {
        deslocamento.setValue(0);
        entradaPendente.current = 'fade';
      } else {
        deslocamento.setValue(veioDaEsquerda ? DESLOCAMENTO : -DESLOCAMENTO);
        entradaPendente.current = 'deslize';
      }
    }
  }
  estavaFocada.current = focada;

  useEffect(() => {
    if (!focada) return;
    const modo = entradaPendente.current;
    entradaPendente.current = null;
    if (!modo) return;

    if (modo === 'reduzido') {
      Animated.timing(progresso, {
        toValue: 1, duration: 100, easing: CURVA, useNativeDriver: true,
      }).start();
      return;
    }

    if (modo === 'fade') {
      Animated.timing(progresso, { toValue: 1, duration: DURACAO_FADE_WEB, easing: CURVA, useNativeDriver: true }).start();
      return;
    }

    Animated.parallel([
      Animated.timing(progresso, { toValue: 1, duration: DURACAO, easing: CURVA, useNativeDriver: true }),
      Animated.timing(deslocamento, { toValue: 0, duration: DURACAO, easing: CURVA, useNativeDriver: true }),
    ]).start();
  }, [focada, progresso, deslocamento]);

  return (
    // Fundo sólido fora da parte animada de propósito: as telas não pintam
    // seu próprio fundo escuro no container raiz (nunca precisaram — sem
    // esta animação, opacidade é sempre 1 e nada por trás jamais aparece).
    // Animar `opacity` nesta MESMA View que pinta o fundo desbotaria o fundo
    // junto, revelando por baixo o cinza claro que o navigator usa por
    // padrão — o "flash de tela branca" reportado ao trocar de aba. Por
    // isso o fundo mora numa View de fora, nunca animada, e só o conteúdo
    // (dentro da Animated.View, sem fundo próprio) desbota.
    <View style={styles.fundo}>
      <Animated.View
        style={[
          styles.cena,
          { opacity: progresso, transform: [{ translateX: deslocamento }] },
        ]}
      >
        <PrivacidadeDaCena ativa={focada} indice={indice}>
          <FundoDosBlocos ativa={focada}>{children}</FundoDosBlocos>
        </PrivacidadeDaCena>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  fundo: { flex: 1, backgroundColor: theme.paper },
  cena: { flex: 1 },
});
