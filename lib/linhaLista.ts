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
   precisam de revisão". O raio fica só no hover: com ele na linha em
   repouso, a divisória de baixo curvava nos cantos e parecia mais curta que
   a do cabeçalho da seção (print "desalinhado", 20/12/2026). */
export const linhaLista = StyleSheet.create({
  recuo: { paddingHorizontal: spacing.md },
  hover: { backgroundColor: theme.hover, borderRadius: radius.sm },
  /* Linha com valor à direita na menor largura a 130% (20/12/2026): a coluna
     de texto chegava a 77 px e partia "Alimentação" no meio. Agora a linha
     quebra como bloco: quando a coluna de texto não tem ao menos 45% da
     linha, o valor desce para a linha de baixo, encostado à direita. Nas
     larguras comuns nada muda. Use `quebraValor` na linha, `textoQuebra` na
     coluna de texto e `valorQuebra` no valor. */
  quebraValor: { flexWrap: 'wrap', rowGap: spacing.xs },
  textoQuebra: { flex: 1, minWidth: '45%' },
  valorQuebra: { marginLeft: 'auto' },
});
