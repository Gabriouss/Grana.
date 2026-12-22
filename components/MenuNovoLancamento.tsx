import { useRef, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { TEMPO } from '@/lib/motion';
import { usePresenca } from '@/lib/presenca';
import { theme, radius, spacing, fonts, type, touchTarget, tracking, vidro } from '@/lib/theme';
import { ALTURA_CABECALHO } from './HeaderAction';
import { useModalAccessibility } from '@/lib/modal-accessibility';
import AppPressable from './AppPressable';
import AppModal from './AppModal';
import CamadaVidro from './CamadaVidro';
import IconeGrana, { ICONES_GRANA, type NomeIconeGrana } from './IconeGrana';

export type ItemNovoLancamento = {
  chave: string;
  rotulo: string;
  /** Nome da biblioteca `IconeGrana` (2.2.1). Nomes Ionicons antigos seguem
      aceitos e são traduzidos abaixo; um nome sem par cai no Ionicons. */
  icone: NomeIconeGrana | keyof typeof Ionicons.glyphMap;
  cor?: string;
  /** Primeiro item de um grupo novo: ganha um fio acima. */
  grupoNovo?: boolean;
  onPress: () => void;
};

const LARGURA_MENU = 248;

/* Ponte dos nomes Ionicons que a Início ainda passa para a biblioteca do
   Design System 2.2.1. Escolhidos pelo rótulo do item, e não pelo desenho
   antigo: "Entrada" é dinheiro chegando, "Colar comprovante" é comprovante. */
const PONTE_IONICONS: Record<string, NomeIconeGrana> = {
  'arrow-up-circle-outline': 'entrada',
  'arrow-down-circle-outline': 'saida',
  'receipt-outline': 'boleto',
  'card-outline': 'credito',
  'camera-outline': 'camera',
  'clipboard-outline': 'recibo',
  'document-text-outline': 'banco',
};

function iconeDoItem(icone: ItemNovoLancamento['icone']): NomeIconeGrana | null {
  if (icone in ICONES_GRANA) return icone as NomeIconeGrana;
  return PONTE_IONICONS[icone] ?? null;
}

/**
 * "Novo lançamento" do cabeçalho da Início na web larga (fase 2, 07/12/2026).
 *
 * Junta num lugar só o que antes eram o "+" flutuante e a grade de quatro
 * botões largos (lei de Hick: 64 alvos na primeira dobra). A voz NÃO mora
 * aqui: o botão de voz grava no próprio lugar e não pode sumir junto com um
 * menu que fecha.
 *
 * Abre ancorado ao botão gatilho (`transform-origin` apontando para o centro
 * horizontal do botão em 85ms `UI_OUT` e saída em 68ms `UI_OUT`, mantendo a
 * presença até terminar), fecha com Escape, clique fora ou ao escolher, e
 * devolve o foco ao botão.
 */
export default function MenuNovoLancamento({ itens, compacto = false }: { itens: ItemNovoLancamento[]; compacto?: boolean }) {
  const [aberto, setAberto] = useState(false);
  const [ancora, setAncora] = useState<{ top: number; right: number; origemX: number } | null>(null);
  const botaoRef = useRef<View>(null);
  const painelRef = useRef<View>(null);
  const { width } = useWindowDimensions();
  const fechar = () => setAberto(false);
  const { presente, progresso, reduzir } = usePresenca(aberto, TEMPO.menu);
  useModalAccessibility(painelRef, aberto, fechar);

  function abrir() {
    const no = botaoRef.current;
    if (!no) return setAberto(true);
    no.measureInWindow((x, y, w, h) => {
      const right = Math.max(spacing.md, width - (x + w));
      const leftDoMenu = width - right - LARGURA_MENU;
      const origemX = Math.max(16, Math.min(LARGURA_MENU - 16, Math.round(x + w / 2 - leftDoMenu)));
      setAncora({ top: y + h + spacing.sm, right, origemX });
      setAberto(true);
    });
  }

  const escala = !reduzir && progresso.interpolate
    ? progresso.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] })
    : null;
  const giro = !reduzir && progresso.interpolate
    ? progresso.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] })
    : aberto ? '180deg' : '0deg';

  return (
    <>
      <View ref={botaoRef} collapsable={false}>
        <AppPressable
          onPress={() => (aberto ? fechar() : abrir())}
          accessibilityRole="button"
          accessibilityLabel="Novo lançamento"
          accessibilityState={{ expanded: aberto }}
          scaleOnPress={false}
          style={({ hovered }) => [styles.botao, compacto && styles.compacto, hovered && styles.botaoHover]}
        >
          <IconeGrana nome="novo" tamanho={16} cor={theme.paper} />
          {!compacto && <>
          <Text style={styles.botaoTexto}>Novo lançamento</Text>
          <Animated.View style={{ transform: [{ rotate: giro }] }}>
            <IconeGrana nome="expandir" tamanho={14} cor={theme.paper} />
          </Animated.View>
          </>}
        </AppPressable>
      </View>
      {presente && (
        <AppModal visible transparent animationType="none" onRequestClose={fechar}>
          <Pressable style={StyleSheet.absoluteFill} onPress={fechar} accessible={false} />
          <Animated.View
            ref={painelRef}
            pointerEvents={aberto ? 'auto' : 'none'}
            style={[
              styles.menu,
              ancora ? { top: ancora.top, right: ancora.right } : styles.menuSemAncora,
              Platform.OS !== 'web' ? { opacity: progresso.interpolate({ inputRange: [0, 1], outputRange: [aberto ? 0.6 : 0, 1] }) } : null,
              escala ? { transform: [{ scale: escala }] } : null,
              Platform.OS === 'web'
                ? ({ transformOrigin: ancora ? `${ancora.origemX}px top` : 'right top' } as object)
                : null,
            ]}
            accessibilityViewIsModal
            accessibilityLabel="Opções de novo lançamento"
            role="dialog"
            focusable
          >
            {/* Vidro B flutuante como camada irmã, ao fundo dos itens. */}
            <CamadaVidro raio={vidro?.raioFlutuante ?? 18} nativo="janela" borda={vidro?.bordaSutil} />
            {itens.map((item) => (
              <View key={item.chave} style={item.grupoNovo ? styles.grupoNovo : null}>
                <AppPressable
                  accessibilityRole="button"
                  accessibilityLabel={item.rotulo}
                  scaleOnPress={false}
                  style={({ hovered }) => [styles.item, hovered && styles.itemHover]}
                  onPress={() => {
                    fechar();
                    item.onPress();
                  }}
                >
                  {iconeDoItem(item.icone) ? (
                    <IconeGrana nome={iconeDoItem(item.icone)!} tamanho={18} cor={item.cor ?? theme.inkSoft} />
                  ) : (
                    <Ionicons importantForAccessibility="no" accessibilityElementsHidden name={item.icone as keyof typeof Ionicons.glyphMap} size={18} color={item.cor ?? theme.inkSoft} />
                  )}
                  <Text style={styles.itemTexto}>{item.rotulo}</Text>
                </AppPressable>
              </View>
            ))}
          </Animated.View>
        </AppModal>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  /* Mesma peça do HeaderAction destaque (Compra, Boleto): pílula menta de 36,
     texto Light em paper. Os botões de novo lançamento têm um só visual. */
  botao: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: ALTURA_CABECALHO,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: theme.accent2,
    backgroundColor: theme.accent2,
  },
  compacto: { paddingHorizontal: 0, width: ALTURA_CABECALHO, justifyContent: 'center' },
  botaoHover: { opacity: 0.88 },
  botaoTexto: { color: theme.paper, fontSize: type.corpo, letterSpacing: tracking.corpo, fontFamily: fonts.light },
  menu: {
    position: 'absolute',
    width: LARGURA_MENU,
    /* Fundo, borda, sombra e desfoque moram na `CamadaVidro` irmã. */
    borderRadius: vidro?.raioFlutuante ?? 18,
    padding: 6,
    gap: 2,
  },
  menuSemAncora: { top: 72, right: spacing.lg },
  grupoNovo: { borderTopWidth: 1, borderTopColor: theme.rule, marginTop: 4, paddingTop: 4 },
  item: {
    minHeight: touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
  },
  itemHover: { backgroundColor: theme.hover },
  itemTexto: { color: theme.ink, fontSize: type.apoio, letterSpacing: tracking.rotulo, fontFamily: fonts.regular },
});
