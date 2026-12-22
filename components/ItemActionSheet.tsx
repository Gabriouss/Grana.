import { Pressable, StyleSheet, Text, View } from 'react-native';
import AppModal, { JanelaFlutuante } from './AppModal';
import Ionicons from '@expo/vector-icons/Ionicons';
import { theme, radius, spacing, fonts, type, touchTarget, tracking } from '@/lib/theme';
import { usePrivacy } from '@/lib/privacy-context';
import AppPressable from './AppPressable';
import AccessibleModalPanel from './AccessibleModalPanel';

export default function ItemActionSheet({
  visible,
  title,
  valor,
  onClose,
  onEdit,
  onDelete,
}: {
  visible: boolean;
  title: string;
  /** Vai depois do título e some no modo privacidade. */
  valor?: string;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { hidden } = usePrivacy();
  return (
    <AppModal visible={visible} transparent onRequestClose={onClose}>
      <JanelaFlutuante>{({ aoMedirFundo, scrimStyle, sheetStyle }) => (
      <Pressable style={[styles.modalScrim, scrimStyle]} onLayout={aoMedirFundo} onPress={onClose}>
        <AccessibleModalPanel ativo={visible} onClose={onClose} style={[styles.sheet, sheetStyle]}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle} accessibilityRole="header">{valor && !hidden ? `${title} · ${valor}` : title}</Text>
            <AppPressable onPress={onClose} style={styles.closeBtn} accessibilityRole="button" accessibilityLabel="Fechar">
              <Ionicons name="close" size={22} color={theme.inkFaint} />
            </AppPressable>
          </View>

          <AppPressable
            accessibilityRole="button"
            accessibilityLabel="Editar"
            tatil="toque"
            acaoNoToque
            style={({ hovered }) => [styles.actionBtn, hovered && styles.actionBtnHover]}
            onPress={() => {
              onClose();
              onEdit();
            }}
          >
            <Ionicons importantForAccessibility="no" accessibilityElementsHidden name="create-outline" size={20} color={theme.ink} />
            <Text style={styles.actionText}>Editar</Text>
          </AppPressable>

          <AppPressable
            accessibilityRole="button"
            accessibilityLabel="Excluir"
            tatil="toque"
            acaoNoToque
            style={({ hovered }) => [styles.actionBtn, hovered && styles.actionBtnHover]}
            onPress={() => {
              onClose();
              onDelete();
            }}
          >
            <Ionicons importantForAccessibility="no" accessibilityElementsHidden name="trash-outline" size={20} color={theme.danger} />
            {/* `theme.danger`, não o hex cru que estava aqui. `#bb6b60` é a cor
                da categoria Alimentação e também o `saidaBorda` do seletor, e
                dava 3,74:1 sobre esta superfície, abaixo do AA. O token de
                perigo entrega 5,62:1 e existe exatamente para este papel: o
                comentário que o criou em lib/theme.ts conta que ele nasceu
                porque uma tela já tinha cometido esta mesma troca. */}
            <Text style={[styles.actionText, { color: theme.danger }]}>Excluir</Text>
          </AppPressable>
        </AccessibleModalPanel>
      </Pressable>
      )}</JanelaFlutuante>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  modalScrim: { flex: 1, backgroundColor: theme.scrimFlutuante, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: theme.paperRaised,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: spacing.xl,
    gap: spacing.sm,
  },
  sheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.xs },
  sheetTitle: { color: theme.ink, fontSize: type.titulo, letterSpacing: tracking.titulo, fontFamily: fonts.regular, flex: 1, minWidth: 0 },
  closeBtn: { width: touchTarget, height: touchTarget, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 8,
    borderRadius: radius.md,
  },
  actionBtnHover: { backgroundColor: theme.hover },
  actionText: { color: theme.ink, fontSize: type.corpo, letterSpacing: tracking.corpo, fontFamily: fonts.regular },
});
