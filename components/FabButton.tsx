import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, BackHandler, Easing, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useKeyboardHeight } from '@/lib/teclado';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { theme, radius, spacing, fonts, type, sombras, touchTarget, tracking, vidro } from '@/lib/theme';
import { FAB_TAMANHO, useTabBarInset } from '@/lib/tab-bar';
import AppPressable from './AppPressable';
import { SOLTAR, TEMPO, UI_OUT, saida, usePrefersReducedTransparency, useReducedMotion } from '@/lib/motion';
import { useModalAccessibility } from '@/lib/modal-accessibility';
import AppModal from './AppModal';
import { aoMudarJanelas, quantasJanelasAbertas, registrarJanelaAberta } from '@/lib/janelas-abertas';
import CamadaVidro from './CamadaVidro';

/* Com leitor de tela, o menu precisa prender a leitura, e só uma janela nativa
   faz isso no Android. */
function useLeitorDeTela() {
  const [ligado, setLigado] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let vivo = true;
    AccessibilityInfo.isScreenReaderEnabled?.().then((v) => { if (vivo) setLigado(v); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.('screenReaderChanged', setLigado);
    return () => { vivo = false; sub?.remove?.(); };
  }, []);
  return ligado;
}

export default function FabButton({
  medirFab,
  onAddIncome,
  onAddExpense,
  onAddBill,
  onAddCredit,
}: {
  medirFab: (e: import('react-native').LayoutChangeEvent) => void;
  onAddIncome: () => void;
  onAddExpense: () => void;
  /** Omitido em telas que não lidam com contas/boletos (ex: Lançamentos) — o item "Boleto" só aparece quando informado. */
  onAddBill?: () => void;
  /** Abre o lançamento de uma compra no cartão de crédito. Omitido em telas onde não faz sentido. */
  onAddCredit?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const progress = useRef(new Animated.Value(0)).current;
  const painelRef = useRef<View>(null);
  const reduzirMovimento = useReducedMotion();
  const solido = usePrefersReducedTransparency();
  const { total: tabBarTotal } = useTabBarInset();
  /* Com o teclado aberto, o "+" sai de cena, junto com a barra de abas
     (FloatingTabBar em app/(app)/_layout.tsx). No Android a janela encolhe para
     o teclado e o que é preso à base sobe com ela: na busca de Lançamentos, o
     botão e a barra cobriam justamente o resultado que a pessoa acabou de
     buscar (achado W3, 18/09/2026). Na web não há teclado de tela. */
  const alturaTeclado = useKeyboardHeight();
  const tecladoAberto = Platform.OS !== 'web' && alturaTeclado > 0;
  const leitorDeTela = useLeitorDeTela();
  /* No aparelho o menu abre na própria tela. Criar uma janela nativa a cada
     toque era a parte mais cara de abrir, e ainda trocava o "+" de lugar na
     árvore no meio do toque. */
  const naTela = Platform.OS !== 'web' && !leitorDeTela;
  useModalAccessibility(painelRef, mounted && !naTela, () => setOpen(false));

  // O que a janela nativa fazia sozinha: voltar do Android fecha.
  useEffect(() => {
    if (!naTela || !open) return;
    const voltar = BackHandler.addEventListener('hardwareBackPress', () => {
      setOpen(false);
      return true;
    });
    return () => voltar.remove();
  }, [naTela, open]);

  /* Conta como janela aberta, para os avisos esperarem, e dá lugar a qualquer
     outra que abra (a barra de abas continua viva atrás do menu). */
  useEffect(() => {
    if (!naTela || !mounted) return;
    const liberar = registrarJanelaAberta();
    const parar = aoMudarJanelas(() => { if (quantasJanelasAbertas() > 1) setOpen(false); });
    return () => { parar(); liberar(); };
  }, [naTela, mounted]);

  useEffect(() => {
    if (open) {
      if (reduzirMovimento) {
        progress.setValue(1);
        return;
      }
      Animated.spring(progress, { toValue: 1, useNativeDriver: true, speed: SOLTAR.speed, bounciness: SOLTAR.bounciness }).start();
    } else if (mounted) {
      if (reduzirMovimento) {
        progress.setValue(0);
        setMounted(false);
        return;
      }
      Animated.timing(progress, { toValue: 0, duration: saida(TEMPO.menu), easing: Easing.bezier(...UI_OUT), useNativeDriver: true }).start(({ finished }) => { if (finished) setMounted(false); });
    }
  }, [mounted, open, progress, reduzirMovimento]);

  /* Fecha o menu à força quando a tela perde o foco.
   *
   * Sem isto, um item do menu que NAVEGA (hoje só o "Crédito", que leva pra
   * tela de Cartões) deixava este componente num estado impossível de sair:
   * `setMounted(false)` só acontece no callback da animação de saída, e a
   * navegação parte no mesmo toque. Se o callback não roda — e no nativo ele
   * não roda de forma confiável quando a tela sai de foco no meio da
   * animação — `mounted` fica preso em `true`.
   *
   * O estrago disso é grande porque, com `mounted` verdadeiro e leitor de
   * tela ligado, este componente devolve um <Modal> de tela cheia, e no React Native um Modal
   * aparece por cima de TUDO, inclusive de outra tela da pilha. O
   * `Pressable` com `StyleSheet.absoluteFill` lá dentro passa a interceptar
   * cada toque da tela seguinte: a pessoa chega em Cartões e nenhum botão
   * responde, sem nada visível explicando o porquê.
   *
   * A limpeza do `useFocusEffect` roda no blur, ou seja exatamente quando a
   * navegação acontece, e zera os três estados de uma vez. */
  useFocusEffect(
    useCallback(() => {
      return () => {
        setOpen(false);
        setMounted(false);
        progress.setValue(0);
      };
    }, [progress])
  );

  const rotate = progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '135deg'] });

  const conteudo: ReactNode = (
    <>
      {mounted && (
        <Animated.View
          pointerEvents={open ? 'auto' : 'none'}
          style={[
            styles.menu, !solido && styles.menuVidro, Platform.OS !== 'web' && !solido && sombras?.flutuanteNativo ? { boxShadow: sombras.flutuanteNativo } : null,
            {
              // Já nasce visível: o menu responde no primeiro quadro e só assenta.
              opacity: Platform.OS === 'web' ? undefined : progress.interpolate({ inputRange: [0, 1], outputRange: [open ? 0.6 : 0, 1], extrapolate: 'clamp' }),
              transformOrigin: 'right bottom',
              transform: [
                { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) },
                { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] }) },
              ],
            },
          ]}
        >{!solido && <CamadaVidro raio={vidro?.raioFlutuante ?? 18} nativo="janela" borda={vidro?.bordaSutil} />}
          <AppPressable
            accessibilityRole="button"
            accessibilityLabel="Entrada"
            tatil="toque"
            acaoNoToque
            style={({ hovered }) => [styles.menuItem, hovered && styles.menuItemHover]}
            onPress={() => {
              setOpen(false);
              onAddIncome();
            }}
          >
            <Ionicons importantForAccessibility="no" accessibilityElementsHidden name="arrow-up-circle-outline" size={18} color={theme.up} />
            <Text style={styles.menuText}>Entrada</Text>
          </AppPressable>

          <AppPressable
            accessibilityRole="button"
            accessibilityLabel="Saída"
            tatil="toque"
            acaoNoToque
            style={({ hovered }) => [styles.menuItem, hovered && styles.menuItemHover]}
            onPress={() => {
              setOpen(false);
              onAddExpense();
            }}
          >
            <Ionicons importantForAccessibility="no" accessibilityElementsHidden name="arrow-down-circle-outline" size={18} color={theme.down} />
            <Text style={styles.menuText}>Saída</Text>
          </AppPressable>

          {onAddBill && (
            <AppPressable
              accessibilityRole="button"
              accessibilityLabel="Boleto"
              tatil="toque"
              acaoNoToque
              style={({ hovered }) => [styles.menuItem, hovered && styles.menuItemHover]}
              onPress={() => {
                setOpen(false);
                onAddBill?.();
              }}
            >
              <Ionicons importantForAccessibility="no" accessibilityElementsHidden name="receipt-outline" size={18} color={theme.ink} />
              <Text style={styles.menuText}>Boleto</Text>
            </AppPressable>
          )}

          {onAddCredit && (
            <AppPressable
              accessibilityRole="button"
              accessibilityLabel="Crédito"
              tatil="toque"
              acaoNoToque
              style={({ hovered }) => [styles.menuItem, hovered && styles.menuItemHover]}
              onPress={() => {
                setOpen(false);
                onAddCredit();
              }}
            >
              <Ionicons importantForAccessibility="no" accessibilityElementsHidden name="card" size={18} color={theme.accent2} />
              <Text style={styles.menuText}>Crédito</Text>
            </AppPressable>
          )}
        </Animated.View>
      )}

      <AppPressable
        onLayout={medirFab}
        tatil="toque"
        acaoNoToque
        style={({ hovered }) => [styles.fabBtn, open && styles.fabBtnOpen, hovered && styles.fabBtnHover]}
        onPress={() => { setMounted(true); setOpen((prev) => !prev); }}
        accessibilityRole="button"
        accessibilityLabel="Novo lançamento"
        accessibilityState={{ expanded: open }}
      >
        <Animated.View style={{ transform: [{ rotate }] }}>
          <Ionicons name="add" size={24} color={theme.paper} />
        </Animated.View>
      </AppPressable>
    </>
  );

  const posicaoStyle = [styles.fabContainer, { bottom: tabBarTotal + spacing.md }];

  const corDoVeu = solido ? (theme.scrimSolido ?? 'rgba(5,34,41,0.92)') : (theme.scrimFlutuante ?? 'rgba(2,18,23,0.56)');

  /* No aparelho: véu e área de fechar existem só com o menu aberto, então
     fechado nada intercepta o toque da tela. O bloco do "+" fica sempre na
     mesma posição da árvore e não perde o toque que abriu o menu. */
  if (naTela) {
    return (
      <>
        {mounted && <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: corDoVeu, opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' }) }]} />}
        {mounted && <Pressable style={StyleSheet.absoluteFill} onPressIn={() => setOpen(false)} accessible={false} />}
        {(mounted || !tecladoAberto) && <View key="mais" style={posicaoStyle}>{conteudo}</View>}
      </>
    );
  }

  /* Web e leitor de tela. Fechado: o botão vive direto na tela, como um View
     comum — é só o "+" flutuante de sempre. Aberto: o mesmo bloco migra pra dentro de um
     <Modal>, sobre um fundo transparente que cobre a tela inteira e fecha ao
     toque nela.

     Antes o menu não tinha nenhum fundo — só o próprio conteúdo boiando por
     cima da tela, sem nada capturando o toque "de fora" pra fechar. A
     primeira tentativa de corrigir isso envolveu um Pressable extra,
     `flex:1`, só pra blindar o menu contra o fundo — mas `flex:1` faz esse
     blindador esticar pela tela INTEIRA, então ele mesmo passava a capturar
     qualquer toque (inclusive os que deveriam fechar o menu), e nada nunca
     chegava até o fundo. A correção certa: o próprio `fabContainer` — que já
     é do tamanho exato do menu+botão, não da tela — vira o blindador
     (`Pressable` com `onPress` vazio) quando está dentro do Modal. */
  return open || mounted ? (
    <AppModal visible transparent animationType="none" onRequestClose={() => setOpen(false)}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: corDoVeu, opacity: progress }]} />
      <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} accessible={false}>
        <Pressable ref={painelRef} style={posicaoStyle} onPress={() => {}} accessibilityViewIsModal accessibilityLabel="Opções de novo lançamento" role="dialog" focusable>
          {conteudo}
        </Pressable>
      </Pressable>
    </AppModal>
  ) : tecladoAberto ? null : (
    <View style={posicaoStyle}>{conteudo}</View>
  );
}

const styles = StyleSheet.create({
  fabContainer: {
    position: 'absolute',
    right: 20,
    /* `bottom` vem do useTabBarInset() no JSX: o FAB precisa ficar acima da
       barra flutuante, e a altura dela depende da navegação do sistema. */
    alignItems: 'flex-end',
    zIndex: 40,
  },
  menu: {
    position: 'relative', backgroundColor: theme.paperRaised,
    borderRadius: vidro?.raioFlutuante ?? 18,
    borderWidth: 1,
    borderColor: theme.rule,
    padding: 6,
    marginBottom: 10,
    gap: 4,
    minWidth: 156,
    ...({ boxShadow: sombras.menu } as any),
  },
  menuVidro: { backgroundColor: 'transparent', borderColor: 'transparent' },
  menuItem: {
    minHeight: touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: radius.md,
  },
  menuItemHover: { backgroundColor: theme.hover },
  menuText: { color: theme.ink, fontSize: type.apoio, letterSpacing: tracking.rotulo, fontFamily: fonts.regular },
  fabBtn: {
    width: FAB_TAMANHO,
    height: FAB_TAMANHO,
    borderRadius: FAB_TAMANHO / 2,
    backgroundColor: theme.ink,
    alignItems: 'center',
    justifyContent: 'center',
    ...({ boxShadow: sombras.flutuante } as any),
  },
  fabBtnOpen: { backgroundColor: theme.inkSoft },
  fabBtnHover: { opacity: 0.9 },
});
