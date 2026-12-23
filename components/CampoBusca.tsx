import { useState } from 'react';
import { Platform, StyleSheet, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import AppPressable from './AppPressable';
import { fonts, radius, spacing, theme, type, hitSlopPara, tracking } from '@/lib/theme';

export default function CampoBusca({ value, onChangeText, onFocus, onBlur }: { value: string; onChangeText: (texto: string) => void; onFocus?: () => void; onBlur?: () => void }) {
  const [focado, setFocado] = useState(false);
  return <View style={[styles.searchRow, focado && Platform.OS !== 'web' && styles.searchRowFocada]}>
    <Ionicons name="search-outline" size={16} color={theme.inkFaint} />
    {/* Dica curta e numa linha só: com a fonte do sistema em 130% a frase
        antiga ("Buscar por descrição ou categoria") quebrava no Android e a
        segunda linha saía cortada pela altura do campo (20/12/2026). */}
    <TextInput accessibilityLabel="Buscar lançamentos" style={styles.searchInput}
      placeholder="Buscar descrição ou categoria" placeholderTextColor={theme.inkFaint}
      numberOfLines={1}
      value={value} onChangeText={onChangeText}
      onFocus={() => { setFocado(true); onFocus?.(); }}
      onBlur={() => { setFocado(false); onBlur?.(); }}
      returnKeyType="search" />
    {value.length > 0 && <AppPressable onPress={() => onChangeText('')} hitSlop={hitSlopPara(16)} accessibilityLabel="Limpar busca">
      <Ionicons name="close-circle" size={16} color={theme.inkFaint} />
    </AppPressable>}
  </View>;
}
const styles = StyleSheet.create({
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: theme.paperRaised,
    borderRadius: radius.md, borderWidth: 1, borderColor: theme.rule, paddingHorizontal: spacing.sm, paddingVertical: spacing.sm },
  // Só no app instalado: na web o Gabriel pediu a caixa sem traçado (23/12/2026).
  searchRowFocada: { borderColor: theme.bordaFoco },
  searchInput: { flex: 1, color: theme.ink, fontSize: type.apoio, letterSpacing: tracking.rotulo, fontFamily: fonts.regular },
});
