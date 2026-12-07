import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { theme, radius, spacing, fonts, type, sombras, touchTarget } from '@/lib/theme';
import { useModalAccessibility } from '@/lib/modal-accessibility';
import AppPressable from './AppPressable';
import AppModal from './AppModal';

export type ItemNovoLancamento = {
  chave: string;
  rotulo: string;
  icone: keyof typeof Ionicons.glyphMap;
  cor?: string;
  /** Primeiro item de um grupo novo: ganha um fio acima. */
  grupoNovo?: boolean;
  onPress: () => void;
};

const LARGURA_MENU = 248;

/**
 * "Novo lançamento" do cabeçalho da Início na web larga (fase 2, 07/12/2026).
 *
 * Junta num lugar só o que antes eram o "+" flutuante e a grade de quatro
 * botões largos (lei de Hick: 64 alvos na primeira dobra). O menu abre colado
 * ao botão, em janela flutuante, fecha com Escape, clique fora ou ao escolher,
 * e devolve o foco ao botão. A voz NÃO mora aqui: o botão de voz grava no
 * próprio lugar e não pode sumir junto com um menu que fecha.
 */
export default function MenuNovoLancamento({ itens }: { itens: ItemNovoLancamento[] }) {
  const [aberto, setAberto] = useState(false);
  const [ancora, setAncora] = useState<{ top: number; right: number } | null>(null);
  const botaoRef = useRef<View>(null);
  const painelRef = useRef<View>(null);
  const { width } = useWindowDimensions();
  useModalAccessibility(painelRef, aberto, () => setAberto(false));

  function abrir() {
    const no = botaoRef.current;
    if (!no) return setAberto(true);
    no.measureInWindow((x, y, w, h) => {
      setAncora({ top: y + h + spacing.sm, right: Math.max(spacing.md, width - (x + w)) });
      setAberto(true);
    });
  }

  return (
    <>
      <View ref={botaoRef} collapsable={false}>
      <AppPressable
        onPress={() => (aberto ? setAberto(false) : abrir())}
        accessibilityRole="button"
        accessibilityLabel="Novo lançamento"
        accessibilityState={{ expanded: aberto }}
        scaleOnPress={false}
        style={({ hovered }) => [styles.botao, hovered && styles.botaoHover]}
      >
        <Ionicons name="add" size={18} color={theme.paper} />
        <Text style={styles.botaoTexto}>Novo lançamento</Text>
        <Ionicons name={aberto ? 'chevron-up' : 'chevron-down'} size={14} color={theme.paper} />
      </AppPressable>
      </View>
      {aberto && (
        <AppModal visible transparent animationType="none" onRequestClose={() => setAberto(false)}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setAberto(false)} accessible={false}>
            <Pressable
              ref={painelRef}
              onPress={() => {}}
              style={[styles.menu, ancora ?? styles.menuSemAncora]}
              accessibilityViewIsModal
              accessibilityLabel="Opções de novo lançamento"
              role="dialog"
              focusable
            >
              {itens.map((item) => (
                <View key={item.chave} style={item.grupoNovo ? styles.grupoNovo : null}>
                  <AppPressable
                    accessibilityRole="button"
                    accessibilityLabel={item.rotulo}
                    scaleOnPress={false}
                    style={({ hovered }) => [styles.item, hovered && styles.itemHover]}
                    onPress={() => {
                      setAberto(false);
                      item.onPress();
                    }}
                  >
                    <Ionicons importantForAccessibility="no" accessibilityElementsHidden name={item.icone} size={18} color={item.cor ?? theme.inkSoft} />
                    <Text style={styles.itemTexto}>{item.rotulo}</Text>
                  </AppPressable>
                </View>
              ))}
            </Pressable>
          </Pressable>
        </AppModal>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  botao: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    height: touchTarget,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: theme.ink,
  },
  botaoHover: { backgroundColor: theme.accent2 },
  botaoTexto: { color: theme.paper, fontSize: type.apoio, fontFamily: fonts.regular },
  menu: {
    position: 'absolute',
    width: LARGURA_MENU,
    backgroundColor: theme.paperRaised,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: theme.rule,
    padding: 6,
    gap: 2,
    ...({ boxShadow: sombras.menu } as object),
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
  itemTexto: { color: theme.ink, fontSize: type.apoio, fontFamily: fonts.regular },
});
