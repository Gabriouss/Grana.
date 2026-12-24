import SuperficieVidro from './SuperficieVidro';
import { StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { theme, radius, spacing, card as cardTokens, fonts, type, lh, tracking, textStyles } from '@/lib/theme';
import { formatMoney, todayISO } from '@/lib/format';
import { comprasRecentesDasFaturas, resumoDeFaturas } from '@/lib/creditoFaturas';
import { dataVencimentoFatura } from '@/lib/faturaCiclo';
import { BANKS, type CreditCard, type CreditCardInvoicePayment, type Transaction } from '@/lib/types';
import AppPressable from './AppPressable';
import PrivacyValue from './PrivacyValue';

/** Linhas montadas para a grade escolher; ela mostra só as que cabem. */
const MAXIMO_DE_COMPRAS = 12;

/**
 * Bloco "Resumo de Faturas de Crédito" da Home (item 2 do Plano Mestre) —
 * versão compacta da aba Crédito: total do mês + até 3 cartões, com atalho
 * para a aba completa.
 */
export default function CreditSummaryCard({
  cards,
  transactions,
  year,
  month,
  onPress,
  cartoesNaConta,
  pagamentos,
  verbo = 'Toque',
  compacto = false,
}: {
  cards: CreditCard[];
  transactions: Transaction[];
  /** Pagamentos de fatura, para o "A pagar agora". `null` enquanto não
      carregaram: aí a linha não aparece, porque sem eles uma fatura já paga
      pareceria devida. */
  pagamentos?: CreditCardInvoicePayment[] | null;
  year: number;
  month: number;
  onPress: () => void;
  /** Quantos cartões a conta tem, em todas as carteiras. `cards` chega já
      filtrado pela carteira ativa; sem este número, uma carteira sem cartão
      afirmava "Nenhum cartão cadastrado ainda" a quem tem cartão em outra. */
  cartoesNaConta?: number;
  /** Web larga passa "Clique": lá é mouse, não dedo. */
  verbo?: 'Toque' | 'Clique';
  /** Web larga: densidade compacta do painel. */
  compacto?: boolean;
}) {
  /* Fatura não é mês civil: cada cartão pode fechar em um dia diferente, e a
     tela de Crédito abre na fatura ATUAL. Este resumo seguia o mês do
     calendário e por isso mostrava R$ 0,00 enquanto aquela tela mostrava
     R$ 300,00 do mesmo cartão (achado V8 da varredura de 17/09/2026). */
  /* Uma fatura por cartão: no mês corrente, a aberta de cada um, no próprio
     ciclo (ver `resumoDeFaturas`). Antes era UM ciclo para todos, que caía
     no mês civil quando os cartões fechavam em dias diferentes. */
  const resumo = resumoDeFaturas(transactions, cards, year, month, todayISO(), pagamentos ?? []);
  /* T25 (decisão 1 do autor, 23/09): a fatura que já fechou e não foi paga
     aparece em "A pagar agora", separada do "Em aberto". Antes, logo depois
     do fechamento, o cartão dizia R$ 0,00 com uma fatura inteira vencendo. */
  const mostrarAPagar = pagamentos != null && resumo.totalAPagarAgora > 0;
  /* Só avisa quando o número NÃO é do mês que a pessoa selecionou lá em cima:
     mostrar o valor de outra fatura sem dizer qual é foi metade do defeito.
     Texto mínimo; a apresentação é do Prism. */
  const outraFatura = mostrarAPagar
    ? 'Em aberto'
    : resumo.noMesCorrente && resumo.porCartao.some((p) => p.ciclo.year !== year || p.ciclo.month !== month)
      ? 'Faturas em aberto'
      : null;
  const totalMes = resumo.total;

  const porCartao = resumo.porCartao
    .map(({ cartao, ciclo, valor, aPagarAgora }) => ({
      card: cartao,
      valor,
      aPagar: mostrarAPagar ? aPagarAgora?.valor ?? 0 : 0,
      /* Web larga: o card estica até a base da faixa (item 16 da densidade) e
         ganha o vencimento de cada fatura, do dia cadastrado no cartão. */
      vence: diaEMes(dataVencimentoFatura(ciclo.year, ciclo.month, cartao.due_day, cartao.closing_day)),
      venceAPagar: aPagarAgora ? diaEMes(dataVencimentoFatura(aPagarAgora.ciclo.year, aPagarAgora.ciclo.month, cartao.due_day, cartao.closing_day)) : null,
    }))
    .sort((a, b) => b.aPagar + b.valor - (a.aPagar + a.valor))
    .slice(0, 3);

  /* Web larga (24/12/2026): o card estica até a base da faixa e sobrava vazio.
     A sobra vira as compras que formam o "Em aberto", das mais novas às mais
     antigas. No celular o card tem a altura do conteúdo e não há sobra. */
  const compras = compacto ? comprasRecentesDasFaturas(resumo, todayISO(), MAXIMO_DE_COMPRAS) : [];

  return (
    <AppPressable style={({ hovered }) => [styles.card, compacto && styles.cardCompacto, hovered && styles.cardHover]} onPress={onPress}>
      <SuperficieVidro pointerEvents="none" semPadding style={StyleSheet.absoluteFill} />
      <View style={styles.headRow}>
        <Text style={[styles.label, compacto && styles.labelCompacto]}>Faturas de crédito</Text>
        <Ionicons name="chevron-forward" size={14} color={theme.inkFaint} />
      </View>
      {resumo.incerto && (
        <Text style={styles.cicloAviso}>Parcela incerta: não achei a compra original. O total pode estar incompleto.</Text>
      )}

      {cards.length === 0 ? (
        <Text style={[styles.emptyText, compacto && styles.emptyTextCompacto]}>
          {(cartoesNaConta ?? 0) > 0
            ? 'Nenhum cartão nesta carteira.'
            : `Nenhum cartão cadastrado ainda. ${verbo} para adicionar.`}
        </Text>
      ) : (
        <>
          {mostrarAPagar && (
            <View>
              <Text style={styles.cicloAviso}>A pagar agora</Text>
              <PrivacyValue>
                <Text style={[styles.total, compacto && styles.totalCompacto]}>{`R$${formatMoney(resumo.totalAPagarAgora)}`}</Text>
              </PrivacyValue>
            </View>
          )}
          <View>
            {outraFatura && <Text style={styles.cicloAviso}>{outraFatura}</Text>}
            <PrivacyValue>
              <Text style={mostrarAPagar ? [styles.totalSecundario, compacto && styles.totalSecundarioCompacto] : [styles.total, compacto && styles.totalCompacto]}>{`R$${formatMoney(totalMes)}`}</Text>
            </PrivacyValue>
          </View>
          <View style={{ gap: compacto ? 4 : 6 }}>
            {porCartao.map(({ card, valor, aPagar, vence, venceAPagar }) => {
              const bankObj = BANKS.find((b) => b.id === card.bank);
              return (
                <View key={card.id} style={styles.cardBloco}>
                  <View style={styles.cardRow}>
                    <View style={styles.cardRowLeft}>
                      <View style={[styles.dot, compacto && styles.dotCompacto, { backgroundColor: bankObj?.color || card.color }]} />
                      <Text style={[styles.cardName, compacto && styles.cardNameCompacto]} numberOfLines={1}>{card.name}</Text>
                    </View>
                    <PrivacyValue>
                      <Text style={[styles.cardValue, compacto && styles.cardValueCompacto]}>{`R$${formatMoney(valor)}`}</Text>
                    </PrivacyValue>
                  </View>
                  {/* Opcional da grade da web larga: só aparece se couber no
                      espaço do card esticado (WidgetGrid, `opcionaisDe`). */}
                  {compacto && (
                    <View style={styles.opcionalGrade} {...({ dataSet: { opcionalGrade: '1' } } as object)}>
                      <View style={styles.cardRowLeft}>
                        <View style={[styles.dot, styles.dotCompacto]} />
                        <Text style={styles.cardSub}>{`vence ${vence}`}</Text>
                      </View>
                    </View>
                  )}
                  {aPagar > 0 && (
                    <View style={styles.cardRow}>
                      {/* Ponto invisível com o mesmo estilo: a linha fica sob o
                          nome do cartão pelo fluxo, sem recuo copiado à mão. */}
                      <View style={styles.cardRowLeft}>
                        <View style={[styles.dot, compacto && styles.dotCompacto]} />
                        <Text style={styles.cardSub}>{compacto && venceAPagar ? `A pagar agora, vence ${venceAPagar}` : 'A pagar agora'}</Text>
                      </View>
                      <PrivacyValue>
                        <Text style={styles.cardSubValor}>{`R$${formatMoney(aPagar)}`}</Text>
                      </PrivacyValue>
                    </View>
                  )}
                </View>
              );
            })}
          </View>
          {compacto && (
            <View>
              {compras.length === 0 && (
                <View style={styles.opcionalGrade} {...({ dataSet: { opcionalGrade: '1' } } as object)}>
                  <Text style={[styles.emptyText, styles.emptyTextCompacto]}>
                    {cards.length > 1 ? 'Nenhuma compra nestas faturas.' : 'Nenhuma compra nesta fatura.'}
                  </Text>
                </View>
              )}
              {/* O rótulo vai junto da primeira compra: sem espaço para ela,
                  não sobra um título solto. */}
              {compras.map(({ compra, cartao }, i) => (
                <View key={compra.id} style={styles.opcionalGrade} {...({ dataSet: { opcionalGrade: '1' } } as object)}>
                  {i === 0 && <Text style={styles.cardSub}>Últimas compras</Text>}
                  <View style={[styles.compraRow, i > 0 && styles.compraDivisor]}>
                    <Text style={[styles.cardSub, styles.compraDia]} numberOfLines={1}>{diaEMes(new Date(`${compra.occurred_on.slice(0, 10)}T12:00:00`))}</Text>
                    <Text style={styles.compraNome} numberOfLines={1}>{compra.description}</Text>
                    <DetalheDaCompra compra={compra} cartao={cards.length > 1 ? cartao.name : null} />
                    <PrivacyValue>
                      <Text style={styles.compraValor}>{`R$${formatMoney(Number(compra.amount))}`}</Text>
                    </PrivacyValue>
                  </View>
                </View>
              ))}
            </View>
          )}
        </>
      )}
    </AppPressable>
  );
}

const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
function diaEMes(data: Date): string {
  return `${data.getDate()} ${MESES_CURTOS[data.getMonth()]}`;
}

/** "3/10x · C6": a parcela só quando há, o cartão só com mais de um. */
function DetalheDaCompra({ compra, cartao }: { compra: Transaction; cartao: string | null }) {
  const parcelas = compra.installment_total ?? 1;
  const partes = [parcelas > 1 ? `${compra.installment_current ?? 1}/${parcelas}x` : null, cartao].filter(Boolean);
  return partes.length ? <Text style={[styles.cardSub, styles.compraDetalhe]} numberOfLines={1}>{partes.join(' · ')}</Text> : null;
}

const styles = StyleSheet.create({
  cicloAviso: { color: theme.inkFaint, fontSize: type.micro, letterSpacing: tracking.pequeno, lineHeight: lh(type.micro), fontFamily: fonts.light },
  card: {
    backgroundColor: 'transparent',
    borderRadius: cardTokens.radius,
    borderWidth: cardTokens.borderWidth,
    borderColor: 'transparent',
    padding: cardTokens.padding,
    gap: spacing.sm,
  },
  cardCompacto: { flexGrow: 1, padding: spacing.xl, gap: spacing.icone },
  cardHover: { borderColor: theme.ruleStrong },
  headRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { ...textStyles.tituloBloco },
  labelCompacto: { ...textStyles.tituloBloco },
  total: { color: theme.down, fontSize: type.destaque, letterSpacing: tracking.titulo, fontVariant: ['tabular-nums'], fontFamily: fonts.regular },
  totalCompacto: { fontSize: type.titulo, letterSpacing: tracking.titulo, fontVariant: ['tabular-nums'], fontFamily: fonts.regular },
  totalSecundario: { color: theme.ink, fontSize: type.nota, letterSpacing: tracking.rotulo, fontVariant: ['tabular-nums'], fontFamily: fonts.regular },
  totalSecundarioCompacto: { fontSize: type.legenda, letterSpacing: tracking.pequeno, fontVariant: ['tabular-nums'], fontFamily: fonts.regular },
  emptyText: { color: theme.inkFaint, fontSize: type.apoio, letterSpacing: tracking.rotulo, lineHeight: lh(type.apoio, 'corpo'), fontFamily: fonts.light },
  emptyTextCompacto: { fontSize: type.legenda, letterSpacing: tracking.pequeno, lineHeight: lh(type.legenda, 'corpo'), fontFamily: fonts.light },
  cardBloco: { gap: 2 },
  opcionalGrade: { display: 'none', flexDirection: 'column' },
  compraRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm, paddingVertical: 5 },
  compraDivisor: { borderTopWidth: 1, borderTopColor: theme.rule },
  /* Largura fixa: os nomes começam na mesma vertical, seja "5 jan" ou "22 dez". */
  compraDia: { width: 52, fontVariant: ['tabular-nums'] },
  /* O nome da compra cede espaço antes do valor, e o do cartão tem teto. */
  compraDetalhe: { maxWidth: '35%', flexShrink: 0 },
  compraNome: { flex: 1, minWidth: 0, color: theme.ink, fontSize: type.legenda, letterSpacing: tracking.pequeno, lineHeight: lh(type.legenda, 'apoio'), fontFamily: fonts.regular },
  compraValor: { color: theme.ink, fontSize: type.legenda, letterSpacing: tracking.pequeno, lineHeight: lh(type.legenda, 'valor'), fontVariant: ['tabular-nums'], fontFamily: fonts.regular },
  cardRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardRowLeft: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  dot: { width: 7, height: 7, borderRadius: 3.5 },
  dotCompacto: { width: 6, height: 6, borderRadius: 3 },
  cardName: { color: theme.ink, fontSize: type.nota, letterSpacing: tracking.rotulo, flexShrink: 1, fontFamily: fonts.regular },
  cardNameCompacto: { fontSize: type.micro, letterSpacing: tracking.pequeno, fontFamily: fonts.regular },
  cardValue: { color: theme.inkFaint, fontSize: type.nota, letterSpacing: tracking.rotulo, fontVariant: ['tabular-nums'], fontFamily: fonts.light },
  cardValueCompacto: { fontSize: type.micro, letterSpacing: tracking.pequeno, fontVariant: ['tabular-nums'], fontFamily: fonts.light },
  cardSub: { color: theme.inkFaint, fontSize: type.micro, letterSpacing: tracking.pequeno, fontFamily: fonts.light },
  cardSubValor: { color: theme.down, fontSize: type.micro, letterSpacing: tracking.pequeno, fontVariant: ['tabular-nums'], fontFamily: fonts.light },
});
