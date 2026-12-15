import { StyleSheet } from 'react-native';
import { radius, spacing, theme } from './theme';

/* Recuo lateral único das linhas de lista (lançamento, compra no crédito,
   últimos lançamentos do Início). Antes cada lista tinha o seu: Lançamentos
   4 px, Início 8 px e Crédito 0 px. No hover (web) o fundo destacado deixava
   o avatar ou o texto colado na borda, e cada aba pousava o conteúdo a uma
   distância diferente. O recuo é o mesmo dos dois lados, vem do token do
   tema e fica no fluxo flex (sem medida absoluta). Quem desenha uma linha
   de lista compõe `linhaLista.recuo` no estilo e `linhaLista.hover` no
   estado de hover. Pedido do Gabriel em 14/12/2026: "margens laterais
   precisam de revisão". */
export const linhaLista = StyleSheet.create({
  recuo: { paddingHorizontal: spacing.md, borderRadius: radius.sm },
  hover: { backgroundColor: theme.hover },
});
