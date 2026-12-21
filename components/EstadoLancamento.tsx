import { StyleSheet, Text } from 'react-native';
import { fonts, lh, radius, spacing, theme, tracking, type } from '@/lib/theme';

export default function EstadoLancamento({ children }: { children: string }) {
  return <Text style={styles.estado}>{children}</Text>;
}

const styles = StyleSheet.create({
  estado: {
    alignSelf: 'flex-start',
    marginTop: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.fio,
    borderRadius: radius.md,
    backgroundColor: theme.paperRaised,
    borderColor: theme.rule,
    borderWidth: 1,
    color: theme.accent2,
    fontFamily: fonts.regular,
    fontSize: type.micro,
    letterSpacing: tracking.pequeno,
    lineHeight: lh(type.micro, 'apoio'),
  },
});
