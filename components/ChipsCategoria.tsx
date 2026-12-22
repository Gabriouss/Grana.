import { startTransition, useOptimistic } from 'react';
import { usePrefersReducedTransparency } from '@/lib/motion';
import { ScrollView, StyleSheet, Text, View, type ScrollViewProps } from 'react-native';
import AppPressable from './AppPressable';
import { vidro, fonts, radius, spacing, theme, type, lh, tracking } from '@/lib/theme';

export default function ChipsCategoria({ opcoes, selecionada, onSelect, onTodas, keyboardShouldPersistTaps }: {
  opcoes: ReadonlyArray<readonly [string, string]>; selecionada: string | null;
  onSelect: (categoria: string | null) => void; onTodas?: () => void;
  keyboardShouldPersistTaps?: ScrollViewProps['keyboardShouldPersistTaps'];
}) {
  /* O chip acende no quadro do toque; a tela refiltra a lista logo depois,
     numa transição que não segura o destaque. Se a tela recusar a escolha,
     o valor otimista volta sozinho ao que ela manda. */
  const [marcada, marcar] = useOptimistic(selecionada);
  const escolher = (categoria: string | null, acao: () => void) => startTransition(() => { marcar(categoria); acao(); });
  const selecao = usePrefersReducedTransparency() ? theme.seletorSolido : styles.categoryChipActive;
  if (!opcoes.length && !onTodas) return null;
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryChipsRow} keyboardShouldPersistTaps={keyboardShouldPersistTaps}>
    <AppPressable onPress={() => escolher(null, onTodas ?? (() => onSelect(null)))} hitSlop={{ top: 7, bottom: 7 }} style={[styles.categoryChip, !marcada && selecao]}>
      <Text style={[styles.categoryChipText, !marcada && styles.categoryChipTextActive]}>Todas</Text>
    </AppPressable>
    {opcoes.map(([name, color]) => {
      const active = marcada === name;
      return <AppPressable key={name} onPress={() => { const proxima = active ? null : name; escolher(proxima, () => onSelect(proxima)); }} hitSlop={{ top: 7, bottom: 7 }} style={[styles.categoryChip, active && selecao]}>
        <View style={[styles.categoryChipDot, { backgroundColor: color }]} />
        <Text style={[styles.categoryChipText, active && styles.categoryChipTextActive]}>{name}</Text>
      </AppPressable>;
    })}
  </ScrollView>;
}
const styles = StyleSheet.create({
  categoryChipsRow: { gap: spacing.icone },
  categoryChip: { flexDirection: 'row', alignItems: 'center', gap: spacing.icone, paddingHorizontal: 10,
    paddingVertical: spacing.icone, borderRadius: radius.pill, borderWidth: 1, borderColor: theme.rule },
  categoryChipActive: { ...theme.seletorAtivo, borderTopColor: vidro.especular },
  categoryChipDot: { width: 7, height: 7, borderRadius: 3.5 },
  categoryChipText: { color: theme.seletorInativo, fontSize: type.nota, letterSpacing: tracking.rotulo, lineHeight: lh(type.nota, 'apoio'), fontFamily: fonts.light },
  categoryChipTextActive: { color: theme.ink },
});
