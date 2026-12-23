import { createContext, use, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, View, type GestureResponderEvent, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import { SOLTAR, TEMPO, UI_OUT, UI_OUT_CSS, useReducedMotion } from '@/lib/motion';
import { useWebLarga } from '@/lib/breakpoints';
import { hapticSelection } from '@/lib/haptics';
import { theme } from '@/lib/theme';

type HoverState = { pressed: boolean; hovered: boolean };

type Props = Omit<PressableProps, 'style'> & {
  style?: StyleProp<ViewStyle> | ((state: HoverState) => StyleProp<ViewStyle>);
  /** Ativa o leve "encolher" de toque (padrão true). Desative se o alvo não pode oscilar de tamanho. */
  scaleOnPress?: boolean;
  /** Só nativo: vibração curta de seleção. `toque` vibra quando o dedo encosta
      (botão fixo na tela); `acao`, só quando o toque se confirma (item dentro
      de rolagem, para arrastar a lista não vibrar). */
  tatil?: 'toque' | 'acao';
  /** Só nativo: dispara o `onPress` quando o dedo encosta, sem esperar a
      soltura. Só para botão fixo na tela; NUNCA dentro de lista que rola, onde
      o começo da rolagem viraria ação. */
  acaoNoToque?: boolean;
  /** Só web: repassado até o `View` por baixo do Pressable, que o
      react-native-web reconhece e usa pra renderizar o nó como uma tag `<a
      href>` de verdade (mantendo todo o resto do componente — estilo função,
      hover, encolher no toque) em vez de um `<div>` clicável só por JS. Sem
      efeito nenhum no nativo (a prop não é lida) — não precisa de guarda de
      Platform aqui, quem decide passar ou não é a tela que usa. */
  href?: string;
  /** Só web: atributos do link externo renderizado pelo react-native-web. */
  target?: '_self' | '_blank' | '_parent' | '_top';
  rel?: string;
};

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

const NATIVO = Platform.OS !== 'web';

/** Ligado só na raiz da landing (app/index.tsx). O Gabriel decidiu em
    23/12/2026 manter lá a resposta de sempre: só a escala transita, em 150 ms
    ease-out, e fundo, borda e opacidade trocam de uma vez. */
export const RespostaDaLandingContexto = createContext(false);
/* O encolher do toque é uma curva curta com fim certo, e não mola: a mola
   ainda andava quando o dedo já tinha saído. */
const AFUNDAR_MS = 55;

/* Onda do Android para quem não escolheu uma. É a resposta mais rápida que o
   app tem, porque o sistema a desenha sem passar pelo React. No Android ela é
   um retângulo e só acompanha a curva do botão que recorta o que passa da
   borda. Por isso entra só em botão com raio, e junto com o recorte. */
const ONDA = { color: theme.hover, borderless: false, foreground: true };
const RECORTE: ViewStyle = { overflow: 'hidden' };
function aceitaOnda(estilo: StyleProp<ViewStyle>) {
  const plano = StyleSheet.flatten(estilo);
  return !!plano?.borderRadius && plano.overflow !== 'visible';
}

/**
 * No navegador, Pressable sozinho não dá nenhuma pista visual ao passar o
 * mouse por cima — só existe feedback de "pressed" (clique/toque). Este
 * wrapper acrescenta um estado "hovered" real via onHoverIn/onHoverOut
 * (eventos que só disparam com mouse; inofensivos e ignorados em toque
 * ou nativo) para as telas poderem estilizar o hover. No iOS/Android,
 * "hovered" nunca vira true, então o visual e o comportamento continuam
 * idênticos a um Pressable comum.
 *
 * Também aplica um encolher sutil (1 -> 0.96) no press-in/press-out em
 * todo o app pro toque parecer "premium" em vez de trocar de estilo sem
 * transição nenhuma. No nativo isso usa Animated (curva curta ao encostar, mola ao soltar). Na web, em vez
 * de embrulhar o Pressable com Animated.createAnimatedComponent — o que
 * faz o react-native-web vazar a prop interna `collapsable` do Animated
 * pra um atributo DOM inválido e disparar um erro visível na tela — a
 * escala é uma transform estática ligada ao estado `pressed`, suavizada
 * por uma transição CSS (`transitionProperty`), que o react-native-web
 * já traduz nativamente.
 */
/**
 * Traduz `accessibilityState` para atributos `aria-*`.
 *
 * O react-native-web encaminha `aria-checked`, `aria-selected`,
 * `aria-expanded`, `aria-disabled` e `aria-busy` como props diretas, e NÃO
 * lê o objeto `accessibilityState` do React Native. O resultado, medido na
 * tela de cadastro, era um `role="checkbox"` que nunca emitia `aria-checked`,
 * nem marcado nem desmarcado: quem usa leitor de tela ouvia "caixa de seleção"
 * sem o estado, bem no aceite dos Termos.
 *
 * A tradução aqui cobre de uma vez os 16 arquivos que dependiam só do objeto,
 * em vez de exigir que cada tela lembre de passar as duas formas.
 */
function ariaDoEstado(estado: PressableProps['accessibilityState']) {
  if (!estado) return null;
  const aria: Record<string, boolean> = {};
  if (typeof estado.checked === 'boolean') aria['aria-checked'] = estado.checked;
  if (typeof estado.selected === 'boolean') aria['aria-selected'] = estado.selected;
  if (typeof estado.expanded === 'boolean') aria['aria-expanded'] = estado.expanded;
  if (typeof estado.disabled === 'boolean') aria['aria-disabled'] = estado.disabled;
  if (typeof estado.busy === 'boolean') aria['aria-busy'] = estado.busy;
  return aria;
}

/**
 * Devolve o `hitSlop` na web.
 *
 * O `Pressable` do react-native-web ignora `hitSlop` por completo: a prop só
 * existe no `Touchable` antigo. São 65 usos no app, e há componente cujo
 * desenho depende dela, como o `HeaderAction`, um círculo de 36px que só
 * alcança os 48dp do Android por causa do acréscimo.
 *
 * A compensação é um filho absoluto com deslocamento negativo. Fica fora do
 * fluxo, então não mexe em `flexDirection` nem `gap` do conteúdo, é
 * transparente, e o clique nela sobe para o Pressable. O comportamento passa a
 * ser o mesmo do nativo, inclusive a sobreposição entre vizinhos muito
 * próximos, que o `hitSlop` também produz lá.
 */
function bordasDoHitSlop(hitSlop: PressableProps['hitSlop']) {
  if (hitSlop == null) return null;
  if (typeof hitSlop === 'number') return { top: -hitSlop, bottom: -hitSlop, left: -hitSlop, right: -hitSlop };
  return {
    top: -(hitSlop.top ?? 0),
    bottom: -(hitSlop.bottom ?? 0),
    left: -(hitSlop.left ?? 0),
    right: -(hitSlop.right ?? 0),
  };
}

export default function AppPressable({ style, onHoverIn, onHoverOut, onPressIn, onPressOut, scaleOnPress = true, tatil, acaoNoToque = false, accessibilityRole, target, rel, ...rest }: Props) {
  const [hovered, setHovered] = useState(false);
  const [pressed, setPressed] = useState(false);
  const scale = useRef(new Animated.Value(1)).current;
  /* A escala só entra no estilo no primeiro toque. Ligar um valor animado ao
     estilo custa uns 8 ms por botão na montagem (medido no Pixel 8 em
     produção), e uma janela com dez botões atrasava ~90 ms o primeiro quadro
     (21/12/2026). Até alguém tocar, a escala é 1 de qualquer jeito, então
     nada muda na tela; no toque o valor é ligado e a mola anda como antes. */
  const [escalaLigada, setEscalaLigada] = useState(false);
  /* Escala de pressão PROPORCIONAL ao tamanho do alvo, medida em layout.
     Com um 0.96 fixo, um card de 350dp encolhia 14dp (viagem visível) e um
     ícone de 44dp encolhia 1,8dp (quase nada) — o mesmo número produzindo
     dois feedbacks diferentes. Aqui a mira é um recuo aproximadamente
     constante em dp: alvo pequeno comprime mais em escala, alvo grande
     comprime menos, e os dois cedem a mesma distância física. Os limites
     impedem tanto o exagero num alvo minúsculo quanto o imperceptível num
     alvo enorme. */
  const ladoMaior = useRef(0);
  function escalaPressionada() {
    if (!ladoMaior.current) return 0.96;
    const RECUO_DP = 3;
    return Math.min(0.985, Math.max(0.94, 1 - (RECUO_DP * 2) / ladoMaior.current));
  }
  const reduzirMovimento = useReducedMotion();
  const animarPressao = scaleOnPress && !reduzirMovimento;
  const webLarga = useWebLarga();
  const naLanding = use(RespostaDaLandingContexto);
  const papel = accessibilityRole ?? (rest.href ? 'link' : rest.onPress ? 'button' : undefined);

  useEffect(() => {
    if (reduzirMovimento) scale.setValue(1);
  }, [reduzirMovimento, scale]);

  /* No nativo, o estilo em função só vale um desenho a mais por toque se ele
     olhar `pressed`. Quase todos olham só `hovered`, que ali nunca muda: a
     leitura fica anotada, e os outros não redesenham ao encostar nem ao soltar. */
  const usaPressed = useRef(false);
  const merged: HoverState = NATIVO
    ? { get pressed() { usaPressed.current = true; return pressed; }, hovered: false }
    : { pressed, hovered };
  const resolvedStyle = typeof style === 'function' ? style(merged) : style;

  /* `onHoverIn` também dispara num TOQUE em telemóvel/tablet — o comentário
     acima ("inofensivos e ignorados em toque") era a suposição, mas vários
     navegadores móveis emitem o hover sintético do Pressable ao tocar, e
     como não existe um "mouse saindo" depois de erguer o dedo, `onHoverOut`
     nunca vem: o botão fica preso no estado hover pra sempre (achado real —
     o CTA de conversão travava com o brilho e o reflexo diagonal acesos
     depois de um toque). `(hover: hover) and (pointer: fine)` só é
     verdadeiro com mouse/trackpad de verdade; em toque a checagem barra o
     hover antes de ele entrar no estado. */
  function suportaHoverReal() {
    return typeof window !== 'undefined' && window.matchMedia?.('(hover: hover) and (pointer: fine)').matches === true;
  }

  function handleHoverIn(e: any) {
    if (Platform.OS === 'web' && !suportaHoverReal()) return;
    setHovered(true);
    onHoverIn?.(e);
  }
  function handleHoverOut(e: any) {
    setHovered(false);
    onHoverOut?.(e);
  }
  /* `acaoNoToque`: a ação já saiu no encostar, então o `onPress` do mesmo toque
     não repete. A janela de 450 ms cobre a soltura atrasada do RN; o leitor de
     tela e o teclado chamam `onPress` sem encostar e continuam valendo. */
  const agiu = useRef(false);
  const soltouEm = useRef(0);
  function handlePress(e: GestureResponderEvent) {
    if (agiu.current) {
      agiu.current = false;
      if (!soltouEm.current || Date.now() - soltouEm.current < 450) return;
    }
    if (tatil === 'acao') hapticSelection();
    rest.onPress?.(e);
  }
  function handlePressIn(e: GestureResponderEvent) {
    if (!NATIVO || usaPressed.current) setPressed(true);
    if (animarPressao && NATIVO) {
      if (!escalaLigada) setEscalaLigada(true);
      Animated.timing(scale, { toValue: escalaPressionada(), duration: AFUNDAR_MS, easing: Easing.bezier(...UI_OUT), useNativeDriver: true, isInteraction: false }).start();
    }
    if (NATIVO && tatil === 'toque') hapticSelection();
    onPressIn?.(e);
    if (NATIVO && acaoNoToque && rest.onPress) {
      agiu.current = true;
      soltouEm.current = 0;
      rest.onPress(e);
    }
  }
  function handlePressOut(e: GestureResponderEvent) {
    if (!NATIVO || usaPressed.current) setPressed(false);
    if (animarPressao && NATIVO) {
      Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: SOLTAR.speed, bounciness: SOLTAR.bounciness, isInteraction: false }).start();
    }
    if (agiu.current) soltouEm.current = Date.now();
    onPressOut?.(e);
  }

  if (Platform.OS === 'web') {
    const alvoDeToque = bordasDoHitSlop(rest.hitSlop);

    /* Barra de espaço nos controles de estado.
     *
     * O react-native-web renderiza o Pressable como `div` com `role`, e trata
     * só o Enter. Para `button` isso passa, mas a convenção ARIA de checkbox,
     * radio e switch é a BARRA DE ESPAÇO, e era ela que faltava: medido na
     * tela de cadastro, o aceite dos Termos não alternava com Space (e a
     * página ainda rolava), só com Enter. Link fica de fora de propósito, que
     * é acionado por Enter e nunca por espaço. */
    const precisaDeEspaco = !rest.href && !!rest.onPress
      && (papel === 'checkbox' || papel === 'radio' || papel === 'switch');
    /* O `disabled` é conferido AQUI porque este manipulador passa por fora do
       Pressable: o react-native-web já ignora clique e toque num controle
       desabilitado, mas quem chama `onPress` nesta linha somos nós, e nada
       nesse caminho consulta o estado. Sem a guarda, o teclado aciona o que o
       mouse recusa. As duas formas contam — a prop e o `accessibilityState`,
       que é como um controle anuncia "indisponível" ao leitor de tela. */
    const desabilitado = rest.disabled === true || rest.accessibilityState?.disabled === true;
    const aoTeclar = precisaDeEspaco
      ? (evento: any) => {
          if (desabilitado) return;
          if (evento?.key !== ' ' && evento?.key !== 'Spacebar') return;
          evento.preventDefault?.();
          rest.onPress?.(evento);
        }
      : undefined;
    /* Hover e pressão com transição curta (fase 2 da web desktop, 07/12/2026):
       o fundo e a borda do hover trocavam num corte seco. `TEMPO.toque` na curva
       UI_OUT de lib/motion.ts; com movimento reduzido, nada transita. Só na
       web larga (auditoria M2): no celular web e na faixa média o pressionado
       e o desabilitado seguem trocando de uma vez, e só a escala transita. */
    const duracaoCss = `${TEMPO?.toque ?? 55}ms`;
    const curvaCss = UI_OUT_CSS ?? `cubic-bezier(${UI_OUT.join(', ')})`;
    const curvaEscala = pressed ? curvaCss : SOLTAR?.curva ?? curvaCss;
    const webTransition: any = reduzirMovimento
      ? null
      : naLanding
        ? animarPressao
          ? {
              transform: [{ scale: pressed ? 0.96 : 1 }],
              transitionProperty: 'transform',
              transitionDuration: '150ms',
              transitionTimingFunction: 'ease-out',
            }
          : null
      : webLarga
        ? {
            ...(animarPressao ? { transform: [{ scale: pressed ? 0.96 : 1 }] } : null),
            transitionProperty: animarPressao ? 'transform, background-color, border-color, opacity' : 'background-color, border-color, opacity',
            transitionDuration: duracaoCss,
            transitionTimingFunction: animarPressao ? `${curvaEscala}, ${curvaCss}, ${curvaCss}, ${curvaCss}` : curvaCss,
          }
        : animarPressao
          ? {
              transform: [{ scale: pressed ? 0.96 : 1 }],
              transitionProperty: 'transform',
              transitionDuration: duracaoCss,
              transitionTimingFunction: curvaEscala,
            }
          : null;
    return (
      <Pressable
        {...rest}
        {...(rest.href && (target || rel) ? ({ hrefAttrs: { target, rel } } as any) : null)}
        {...(ariaDoEstado(rest.accessibilityState) as any)}
        {...(aoTeclar ? ({ onKeyDown: aoTeclar } as any) : null)}
        accessibilityRole={papel}
        onHoverIn={handleHoverIn}
        onHoverOut={handleHoverOut}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        style={[resolvedStyle, webTransition]}
      >
        {rest.children as any}
        {alvoDeToque && typeof rest.children !== 'function' ? (
          <View style={[{ position: 'absolute' }, alvoDeToque as any]} aria-hidden />
        ) : null}
      </Pressable>
    );
  }

  const onda = Platform.OS === 'android' && rest.android_ripple === undefined && !!rest.onPress && !rest.disabled && aceitaOnda(resolvedStyle);
  const estilo = onda ? [resolvedStyle, RECORTE] : resolvedStyle;
  return (
    <AnimatedPressable
      {...rest}
      android_ripple={onda ? ONDA : rest.android_ripple}
      onPress={tatil === 'acao' || acaoNoToque ? handlePress : rest.onPress}
      accessibilityRole={papel}
      onHoverIn={handleHoverIn}
      onHoverOut={handleHoverOut}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        const maior = Math.max(width, height);
        if (maior) ladoMaior.current = maior;
        rest.onLayout?.(e);
      }}
      style={escalaLigada ? [estilo, { transform: [{ scale }] }] : estilo}
    />
  );
}
