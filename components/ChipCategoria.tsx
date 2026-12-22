import { StyleSheet, Text } from 'react-native';
import { usePrefersReducedTransparency } from '@/lib/motion';
import { vidro, fonts, radius, spacing, theme, type, lh, tracking } from '@/lib/theme';
import AppPressable from './AppPressable';
import IconeCategoria from './IconeCategoria';

/* O botão de categoria do app: um só para as Categorias rápidas da Início e
   para os filtros de Débito e Pix e de Crédito (Gabriel, 21/12/2026: "As
   barras ainda estão diferentes"). Sem `categoria`, sai só o rótulo ("Todas"). */
export default function ChipCategoria({ children, categoria, cor, icone, ativo, compacto = false, onPress }: {
  children: string; categoria?: string; cor?: string; icone?: string | null;
  /** Só nos filtros. Sem valor, o chip é um atalho e não anuncia seleção. */
  ativo?: boolean;
  /** Faixa de uma linha da web larga, dentro de um cartão. */
  compacto?: boolean;
  onPress: () => void;
}) {
  const selecao = usePrefersReducedTransparency() ? theme.seletorSolido : styles.ativo;
  return <AppPressable tatil="acao" onPress={onPress} accessibilityRole="button" accessibilityState={ativo === undefined ? undefined : { selected: ativo }}
    style={({ hovered }) => [styles.chip, compacto && styles.compacto, hovered && styles.sobre, ativo && selecao]}>
    {categoria !== undefined && <IconeCategoria nome={categoria} icone={icone} tamanho={16} cor={cor} />}
    <Text style={[styles.rotulo, compacto && styles.rotuloCompacto]} numberOfLines={1}>{children}</Text>
  </AppPressable>;
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    /* Na faixa que rola, o chip mede o próprio rótulo e não encolhe: a 130%
       na menor largura ele partia "Alimentação" no meio (20/12/2026). */
    flexShrink: 0,
    gap: spacing.icone,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 44,
    borderRadius: radius.md,
    backgroundColor: theme.paperRaised,
    borderWidth: 1,
    borderColor: theme.rule,
  },
  compacto: { paddingVertical: 4, paddingHorizontal: 10, backgroundColor: theme.paper },
  sobre: { backgroundColor: theme.hover },
  ativo: { ...theme.seletorAtivo, borderTopColor: vidro.especular },
  rotulo: { color: theme.ink, fontSize: type.nota, letterSpacing: tracking.rotulo, lineHeight: lh(type.nota, 'apoio'), fontFamily: fonts.regular },
  rotuloCompacto: { fontSize: type.apoio, lineHeight: lh(type.apoio, 'apoio') },
});
