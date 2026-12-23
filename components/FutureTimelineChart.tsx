import { memo, useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { theme, radius, spacing, fonts, type, lh, tracking } from '@/lib/theme';
import { formatBRL, formatMoney } from '@/lib/format';
import type { MesProjetado } from '@/lib/projections';
import PrivacyValue from './PrivacyValue';
import ComPrivacidade from './ComPrivacidade';
import { UI_OUT, useReducedMotion } from '@/lib/motion';

const CURVA_ENTRADA = Easing.bezier(...UI_OUT);

const MESES_EXTENSO = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

/** "R$ 0" no mês sem nada, como pede a lista; os demais com centavos. */
const valorDoMes = (total: number) => (total > 0 ? formatBRL(total) : 'R$0');

/**
 * Comprometimento futuro (contas recorrentes + parcelas já lançadas) dos
 * próximos meses, em lista por mês: Épico 2 do PLANO_DE_EVOLUCAO.md.
 *
 * Era um gráfico de colunas empilhadas sem número nenhum: o valor de cada mês
 * só existia como altura, e o Gabriel achava a leitura confusa ("sempre me
 * incomodou"). Agora cada mês é uma linha com o nome, uma barra fina
 * proporcional ao maior mês (recorrentes à esquerda, parcelas à direita) e o
 * valor escrito. Mês sem nada mostra "R$ 0" com a barra vazia, sem sumir.
 * Mesmos dados e mesma soma de antes (`total` de cada `MesProjetado`).
 */
function FutureTimelineChart({ meses, compacto = false }: { meses: MesProjetado[]; compacto?: boolean }) {
  const maxVal = Math.max(...meses.map((m) => m.total), 1);
  const temParcelas = meses.some((m) => m.parcelasFuturas > 0);
  const temRecorrentes = meses.some((m) => m.total - m.parcelasFuturas > 0);
  const totalGeral = meses.reduce((s, m) => s + m.total, 0);

  const progress = useRef(new Animated.Value(0)).current;
  const reduzirMovimento = useReducedMotion();

  /* As barras nascem na largura final e o conjunto entra por opacidade, no
     driver nativo. Largura é dado: vê-la crescer não informa nada. */
  useEffect(() => {
    progress.setValue(0);
    Animated.timing(progress, {
      toValue: 1,
      duration: reduzirMovimento ? 0 : 240,
      easing: CURVA_ENTRADA,
      useNativeDriver: true,
    }).start();
  }, [maxVal, meses.length, progress, reduzirMovimento]);

  /* Nada comprometido: uma frase no lugar de seis linhas zeradas (achado G6). */
  if (meses.every((m) => m.total <= 0)) {
    return (
      <Text style={[styles.vazio, compacto && styles.vazioCompacto]}>
        {`Nenhuma conta recorrente nem parcela a vencer nos próximos ${meses.length} meses.`}
      </Text>
    );
  }

  const total = (
    <>
      <Text style={[styles.totalRotulo, compacto && styles.totalRotuloCompacto]} numberOfLines={1} aria-hidden>
        {`${meses.length} meses`}
      </Text>
      <PrivacyValue>
        <Text style={[styles.totalValor, compacto && styles.totalValorCompacto]} numberOfLines={1} aria-hidden>
          {formatBRL(totalGeral)}
        </Text>
      </PrivacyValue>
    </>
  );

  return (
    <Animated.View style={[{ gap: compacto ? spacing.sm : spacing.md, opacity: progress }, compacto && styles.cresce]}>
      <View style={[styles.lista, compacto && styles.listaCompacta]}>
        {meses.map((m, i) => {
          const recorrentes = Math.max(0, m.total - m.parcelasFuturas);
          const larguraBarra = m.total > 0 ? Math.max(2, (m.total / maxVal) * 100) : 0;
          const atual = i === 0;
          const nome = MESES_EXTENSO[m.mes] ?? m.label;
          const linha = (
            <>
              <Text
                style={[styles.mes, compacto && styles.mesCompacto, atual && styles.mesAtual]}
                numberOfLines={1}
                aria-hidden
              >
                {m.label}
              </Text>
              <View style={[styles.trilha, compacto && styles.trilhaCompacta]} aria-hidden>
                {m.total > 0 && (
                  <View style={[styles.barra, { width: `${larguraBarra}%` }]}>
                    {recorrentes > 0 && <View style={{ flex: recorrentes, backgroundColor: theme.accent }} />}
                    {m.parcelasFuturas > 0 && <View style={{ flex: m.parcelasFuturas, backgroundColor: theme.down }} />}
                  </View>
                )}
              </View>
              <PrivacyValue>
                <Text
                  style={[styles.valor, compacto && styles.valorCompacto, m.total <= 0 && styles.valorZero]}
                  numberOfLines={1}
                  aria-hidden
                >
                  {valorDoMes(m.total)}
                </Text>
              </PrivacyValue>
            </>
          );
          return (
            <ComPrivacidade key={`${m.ano}-${m.mes}`}>{(oculto) => <View
              style={[styles.linha, compacto && styles.linhaCompacta]}
              accessibilityRole="text"
              accessibilityLabel={
                oculto
                  ? `${nome}: valor oculto.`
                  : m.total > 0
                    ? `${nome}, ${formatMoney(m.total)} reais, ${formatMoney(recorrentes)} em contas recorrentes e ${formatMoney(m.parcelasFuturas)} em parcelas futuras.`
                    : `${nome}, nada comprometido.`
              }
            >{linha}</View>}</ComPrivacidade>
          );
        })}
      </View>

      <View style={styles.rodape}>
        <View style={[styles.legenda, compacto && styles.legendaCompacta]} aria-hidden>
          {temRecorrentes && (
            <View style={styles.legendaItem}>
              <View style={[styles.ponto, compacto && styles.pontoCompacto, { backgroundColor: theme.accent }]} />
              <Text style={[styles.legendaTexto, compacto && styles.legendaTextoCompacto]} numberOfLines={1}>Recorrentes</Text>
            </View>
          )}
          {temParcelas && (
            <View style={styles.legendaItem}>
              <View style={[styles.ponto, compacto && styles.pontoCompacto, { backgroundColor: theme.down }]} />
              <Text style={[styles.legendaTexto, compacto && styles.legendaTextoCompacto]} numberOfLines={1}>Parcelas</Text>
            </View>
          )}
        </View>
        <ComPrivacidade>{(oculto) => <View style={styles.total} accessibilityRole="text" accessibilityLabel={oculto ? `Total dos ${meses.length} meses: valor oculto.` : `Total dos ${meses.length} meses: ${formatMoney(totalGeral)} reais.`}>{total}</View>}</ComPrivacidade>
      </View>
    </Animated.View>
  );
}

/* Coluna do mês e do valor com largura fixa: as barras de todos os meses
   começam e terminam no mesmo x, e a comparação entre elas é direta. */
const LARGURA_MES = 36;
const LARGURA_MES_COMPACTO = 30;
const LARGURA_VALOR = 104;
const LARGURA_VALOR_COMPACTO = 84;

const styles = StyleSheet.create({
  lista: { gap: spacing.sm },
  /* Web larga: o cartão estica até a base da faixa e os meses dividem a sobra. */
  cresce: { flexGrow: 1 },
  listaCompacta: { gap: 3, flexGrow: 1, justifyContent: 'space-between' },
  linha: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  linhaCompacta: { gap: spacing.xs + 2 },
  mes: { width: LARGURA_MES, color: theme.inkFaint, fontSize: type.legenda, letterSpacing: tracking.pequeno, lineHeight: lh(type.legenda, 'apoio'), fontFamily: fonts.light },
  mesCompacto: { width: LARGURA_MES_COMPACTO, fontSize: type.micro, letterSpacing: tracking.pequeno, lineHeight: lh(type.micro, 'apoio') },
  /* Mês atual: só o tom do texto muda, sem caixa de fundo. */
  mesAtual: { color: theme.accent2, fontFamily: fonts.regular },
  trilha: { flex: 1, height: 8, borderRadius: radius.sm, backgroundColor: theme.superficieInativa, overflow: 'hidden' },
  trilhaCompacta: { height: 6 },
  barra: { height: '100%', flexDirection: 'row', borderRadius: radius.sm, overflow: 'hidden' },
  valor: { width: LARGURA_VALOR, textAlign: 'right', color: theme.ink, fontSize: type.legenda, letterSpacing: tracking.pequeno, lineHeight: lh(type.legenda, 'valor'), fontFamily: fonts.regular, fontVariant: ['tabular-nums'] },
  valorCompacto: { width: LARGURA_VALOR_COMPACTO, fontSize: type.micro, letterSpacing: tracking.pequeno, lineHeight: lh(type.micro, 'valor') },
  valorZero: { color: theme.inkFaint, fontFamily: fonts.light },
  /* Quebra quando a legenda e o total não cabem lado a lado (celular): o
     total desce para a linha de baixo, ainda à direita, sem encavalar. */
  rodape: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: spacing.sm, rowGap: spacing.xs },
  legenda: { flexDirection: 'row', gap: spacing.md, flexShrink: 0 },
  legendaCompacta: { gap: spacing.sm },
  legendaItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  ponto: { width: 7, height: 7, borderRadius: 3.5 },
  pontoCompacto: { width: 6, height: 6, borderRadius: 3 },
  legendaTexto: { color: theme.inkFaint, fontSize: type.legenda, letterSpacing: tracking.pequeno, lineHeight: lh(type.legenda, 'apoio'), fontFamily: fonts.light },
  legendaTextoCompacto: { fontSize: type.micro, letterSpacing: tracking.pequeno, lineHeight: lh(type.micro, 'apoio') },
  total: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.xs + 2, flexShrink: 0, marginLeft: 'auto' },
  totalRotulo: { color: theme.inkFaint, fontSize: type.legenda, letterSpacing: tracking.pequeno, lineHeight: lh(type.legenda, 'apoio'), fontFamily: fonts.light },
  totalRotuloCompacto: { fontSize: type.micro, letterSpacing: tracking.pequeno, lineHeight: lh(type.micro, 'apoio') },
  totalValor: { color: theme.ink, fontSize: type.legenda, letterSpacing: tracking.pequeno, lineHeight: lh(type.legenda, 'valor'), fontFamily: fonts.regular, fontVariant: ['tabular-nums'] },
  totalValorCompacto: { fontSize: type.micro, letterSpacing: tracking.pequeno, lineHeight: lh(type.micro, 'valor') },
  /* Entrelinha explícita: sem ela a Neue Machina usa a dela, curta. */
  vazio: { color: theme.inkFaint, fontSize: type.apoio, letterSpacing: tracking.rotulo, lineHeight: lh(type.apoio, 'corpo'), fontFamily: fonts.light, paddingVertical: spacing.sm },
  vazioCompacto: { fontSize: type.legenda, letterSpacing: tracking.pequeno, lineHeight: lh(type.legenda, 'corpo'), fontFamily: fonts.light, paddingVertical: 0 },
});

/* `memo` pelo mesmo motivo do PieChart: a Início re-renderiza por estado que
   não tem relação com a projeção, e `meses` já chega memoizado de lá. */
export default memo(FutureTimelineChart);
