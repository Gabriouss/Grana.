import { StyleSheet, Text, View } from 'react-native';
import IconeCategoria from '@/components/IconeCategoria';
import { outrosPorUltimo } from '@/lib/ordem-categorias';
import { CATEGORIES } from '@/lib/types';
import { theme, radius, spacing, fonts, type, tracking } from '@/lib/theme';
import AppPressable from '@/components/AppPressable';

export default function CategoryChips({
  value,
  onChange,
  extras = [],
}: {
  value: string;
  onChange: (name: string) => void;
  /** Categorias criadas pela pessoa (fora das 9 padrão). Sem passar isto, uma
   *  categoria custom RECONHECIDA no texto — por voz ou por comprovante
   *  colado — ficava selecionada sem chip nenhum na tela pra mostrar qual era,
   *  e tocar em qualquer outra apagava a escolha sem jeito de voltar. */
  extras?: { name: string; color: string }[];
}) {
  /* As 9 fixas primeiro, na ordem de sempre; as da pessoa depois, e "Outros"
     fecha. Uma custom com nome repetido de padrão não duplica o chip. */
  const nomesPadrao = new Set(CATEGORIES.map((c) => c.name));
  const lista = outrosPorUltimo([...CATEGORIES, ...extras.filter((c) => !nomesPadrao.has(c.name))], (c) => c.name);

  return (
    <View style={styles.row}>
      {lista.map((c) => {
        const selected = c.name === value;
        return (
          <AppPressable
            key={c.name}
            onPress={() => onChange(c.name)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={`Categoria ${c.name}`}
            style={({ hovered }) => [
              styles.chip,
              selected && { borderColor: theme.ink, backgroundColor: theme.paperRaised },
              hovered && !selected && styles.chipHover,
            ]}
          >
            <IconeCategoria nome={c.name} tamanho={16} cor={c.color} />
            <Text style={[styles.label, selected && { color: theme.ink }]} numberOfLines={1}>{c.name}</Text>
          </AppPressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    gap: spacing.xs,
    paddingVertical: spacing.xs,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '100%',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: theme.rule,
  },
  chipHover: { backgroundColor: theme.paperRaised, borderColor: theme.ruleStrong },
  label: { flexShrink: 1, color: theme.inkSoft, fontSize: type.apoio, letterSpacing: tracking.rotulo, fontFamily: fonts.light },
});
