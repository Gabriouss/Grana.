import { startTransition, useOptimistic } from 'react';
import { ScrollView, StyleSheet, type ScrollViewProps } from 'react-native';
import ChipCategoria from './ChipCategoria';
import { spacing } from '@/lib/theme';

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
  if (!opcoes.length && !onTodas) return null;
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.fila} keyboardShouldPersistTaps={keyboardShouldPersistTaps}>
    <ChipCategoria ativo={!marcada} onPress={() => escolher(null, onTodas ?? (() => onSelect(null)))}>Todas</ChipCategoria>
    {opcoes.map(([nome, cor]) => {
      const ativo = marcada === nome;
      return <ChipCategoria key={nome} categoria={nome} cor={cor} ativo={ativo}
        onPress={() => { const proxima = ativo ? null : nome; escolher(proxima, () => onSelect(proxima)); }}>{nome}</ChipCategoria>;
    })}
  </ScrollView>;
}
const styles = StyleSheet.create({
  fila: { gap: spacing.sm },
});
