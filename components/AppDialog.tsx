import { StyleSheet, Text, View } from 'react-native';
import { fonts, radius, spacing, theme, touchTarget, type, tracking } from '@/lib/theme';
import AppModal from './AppModal';
import AppPressable from './AppPressable';
import IconeGrana from './IconeGrana';
import Sheet from './Sheet';

/** Confirmação ou aviso curto, com o mesmo painel acessível das outras janelas. */
export default function AppDialog({
  visible,
  title,
  message,
  confirmLabel,
  onConfirm,
  onClose,
  destructive = false,
}: {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm?: () => void;
  onClose: () => void;
  destructive?: boolean;
}) {
  function confirmar() {
    onClose();
    onConfirm?.();
  }

  return (
    <AppModal visible={visible} transparent onRequestClose={onClose}>
      <Sheet centered onClose={onClose}>
        <View style={styles.header}>
          <Text style={styles.title} accessibilityRole="header">{title}</Text>
          <AppPressable onPress={onClose} style={styles.closeBtn} accessibilityRole="button" accessibilityLabel="Fechar">
            <IconeGrana nome="fechar" tamanho={22} cor={theme.inkFaint} />
          </AppPressable>
        </View>
        <Text style={styles.message}>{message}</Text>
        <View style={styles.actions}>
          {onConfirm && (
            <AppPressable style={styles.cancel} onPress={onClose} accessibilityRole="button">
              <Text style={styles.cancelText}>Cancelar</Text>
            </AppPressable>
          )}
          <AppPressable
            style={[styles.confirm, destructive && styles.danger]}
            onPress={confirmar}
            accessibilityRole="button"
          >
            <Text style={styles.confirmText}>{confirmLabel}</Text>
          </AppPressable>
        </View>
      </Sheet>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  title: { flex: 1, minWidth: 0, color: theme.ink, fontSize: type.titulo, letterSpacing: tracking.titulo, fontFamily: fonts.regular },
  closeBtn: { width: touchTarget, height: touchTarget, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  message: { color: theme.inkSoft, fontSize: type.apoio, letterSpacing: tracking.rotulo, fontFamily: fonts.light },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  /* Botões no padrão 2.2.1: alvo de toque inteiro, cantos de 12 e o CTA cheio
     em menta com fio claro, texto escuro do fundo para contraste AA. */
  cancel: {
    flexGrow: 1, minHeight: touchTarget, paddingHorizontal: spacing.md, borderRadius: radius.md,
    alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: theme.ruleStrong,
  },
  cancelText: { color: theme.inkSoft, fontSize: type.apoio, letterSpacing: tracking.rotulo, fontFamily: fonts.regular },
  confirm: {
    flexGrow: 1, minHeight: touchTarget, paddingHorizontal: spacing.md, borderRadius: radius.md,
    backgroundColor: theme.accent, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  danger: { backgroundColor: theme.danger },
  confirmText: { color: theme.paper, fontSize: type.apoio, letterSpacing: tracking.rotulo, fontFamily: fonts.regular },
});
