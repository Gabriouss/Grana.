import { StyleSheet, Text, View } from 'react-native';
import AppPressable from './AppPressable';
import { ICONES_CATEGORIA } from './IconeCategoria';
import IconeGrana, { ICONES_GRANA, type NomeIconeGrana } from './IconeGrana';
import { corVisivel } from '@/lib/cor-visivel';
import { fonts, radius, theme, touchTarget, tracking, type } from '@/lib/theme';

/** Grade de ícones da categoria. O escolhido já aparece na cor escolhida, como nos cofrinhos. */
export default function SeletorIconeCategoria({ value, cor, onChange }: {
  value: NomeIconeGrana; cor: string; onChange: (icone: NomeIconeGrana) => void;
}) {
  return (
    <View style={styles.campo}>
      <Text style={styles.rotulo}>Ícone</Text>
      <View style={styles.grade} accessibilityRole="radiogroup" accessibilityLabel="Ícone da categoria">
        {ICONES_CATEGORIA.map((icone) => {
          const selected = icone === value;
          return (
            <AppPressable
              key={icone}
              onPress={() => onChange(icone)}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={ICONES_GRANA[icone].rotulo}
              style={({ hovered }) => [
                styles.opcao,
                hovered && styles.opcaoSobre,
                selected && { borderColor: corVisivel(cor), backgroundColor: cor + '25' },
              ]}
            >
              <IconeGrana nome={icone} tamanho={20} cor={selected ? corVisivel(cor) : theme.inkSoft} />
            </AppPressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  campo: { gap: 8 },
  rotulo: { color: theme.inkFaint, fontSize: type.nota, letterSpacing: tracking.rotulo, fontFamily: fonts.light },
  grade: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  opcao: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.paper,
    borderWidth: 1,
    borderColor: theme.rule,
  },
  opcaoSobre: { borderColor: theme.ruleStrong },
});
