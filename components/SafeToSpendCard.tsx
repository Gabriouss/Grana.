import SuperficieVidro from './SuperficieVidro';
import { StyleSheet, Text, View } from 'react-native';
import { theme, radius, spacing, card as cardTokens, fonts, type, lh, tracking, textStyles } from '@/lib/theme';
import { formatBRL, formatBRLSaldo, formatBRLSubtraido, formatMoney } from '@/lib/format';
import { rotuloDaSobraIncluida, rotuloDiasRestantes } from '@/lib/safe-to-spend';
import type { SafeToSpend } from '@/lib/projections';
import type { Arquetipo } from '@/lib/diagnostico';
import PrivacyValue from './PrivacyValue';
import NumeroAnimado from './NumeroAnimado';
import { EsqueletoDoLivre, SurgirNumeros } from './EsqueletoRecarga';

/**
 * Card minimalista de "Livre para gastar" — Épico 2 do PLANO_DE_EVOLUCAO.md.
 * `sugestaoArquetipo`, quando presente, é um convite silencioso a refazer o
 * diagnóstico (ver lib/projections.ts / sugerirEvolucaoArquetipo); nunca troca
 * o arquétipo sozinho.
 */
export default function SafeToSpendCard({
  data,
  sugestaoArquetipo,
  indisponivel = false,
  carregando = false,
  destaque = false,
}: {
  data: SafeToSpend;
  sugestaoArquetipo?: Arquetipo | null;
  indisponivel?: boolean;
  carregando?: boolean;
  /** Web larga: quem decide é a Início (`entradasNoCabecalho`). */
  destaque?: boolean;
}) {
  const { livrePorDia, livreTotal, saldoAtual, sobraConfirmada, entradasPrevistas, reservadoEmMetas, diasRestantes, semSaldo } = data;
  /* Saldo de hoje (Gabriel, 08/12/2026): "Precisa haver a possibilidade do
     saldo do dia ficar negativo e diminuir o gasto nos próximos dias." O número
     grande é a cota do dia menos as saídas de hoje, sem piso; a cota fica numa
     linha própria. Mesmo texto do widget (WidgetText.saldoDoDia). */
  const saldoHoje = data.saldoHoje ?? livrePorDia;
  const acimaDaCota = saldoHoje < 0;
  const rotuloDoSaldo = acimaDaCota ? 'acima da cota de hoje' : 'livre hoje';
  /* Web larga (fase 2, 07/12/2026): o número que importa ganha a hierarquia
     da tela, no degrau "valor" em Light, com o "por dia" numa linha própria;
     antes ele dividia peso com outros dez tamanhos de fonte. */

  return (
    <SuperficieVidro variante="heroi" raio={cardTokens.radius} semPadding style={[styles.card, destaque && styles.cardCompacto]}>
      <Text style={[styles.label, destaque && styles.labelCompacto]}>Livre para gastar</Text>

      <View style={destaque && styles.cresce}>
      {carregando ? <EsqueletoDoLivre style={styles.estado} /> : indisponivel && (
        <View style={[styles.estado, styles.estadoAviso]}>
          <Text style={styles.zeroText} accessibilityRole="alert">
            Livre indisponível. Atualize a Início para conferir lançamentos e cofrinhos.
          </Text>
        </View>
      )}
      {/* Mantém o espaço dos dados, sem expor valores de fontes ainda não conferidas. */}
      <View style={{ flexGrow: destaque ? 1 : 0, opacity: carregando || indisponivel ? 0 : 1 }}
        aria-hidden={carregando || indisponivel}
        accessibilityElementsHidden={carregando || indisponivel}
        importantForAccessibility={carregando || indisponivel ? 'no-hide-descendants' : 'auto'}>
      <SurgirNumeros visivel={!carregando && !indisponivel} style={destaque && styles.cresce}>
      <View style={destaque ? styles.corpoCompacto : { gap: spacing.sm }}>

      {semSaldo && !acimaDaCota ? (
        /* \u00a0: "ainda." ficava sozinha em fonte 1,3 (51-C, regra 29). */
        <Text style={styles.zeroText}>{'Sem saldo disponível este mês\u00a0ainda.'}</Text>
      ) : destaque ? (
        <View>
          <PrivacyValue>
            <Text style={[styles.headline, styles.headlineDestaque]}>
              <NumeroAnimado valor={saldoHoje} texto={formatBRLSaldo(saldoHoje)} />
            </Text>
          </PrivacyValue>
          <Text style={[styles.headlineSuffix, styles.headlineSuffixDestaque, acimaDaCota && styles.acimaDaCota]}>{rotuloDoSaldo}</Text>
        </View>
      ) : (
        <PrivacyValue>
          <Text style={styles.headline}>
            {formatBRLSaldo(saldoHoje)}
            <Text style={[styles.headlineSuffix, acimaDaCota && styles.acimaDaCota]}>{` ${rotuloDoSaldo}`}</Text>
          </Text>
        </PrivacyValue>
      )}

      <View style={[styles.breakdown, destaque && styles.breakdownCompacto]}>
        {/* A cota fica fixa no dia; o excesso de hoje sai da cota de amanhã. */}
        <View style={styles.row}>
          <Text style={[styles.rowKey, destaque && styles.rowKeyCompacto]}>Cota de hoje</Text>
          <PrivacyValue><Text style={[styles.rowVal, destaque && styles.rowValCompacto]}>{`${formatBRL(livrePorDia)}/dia`}</Text></PrivacyValue>
        </View>
        <View style={styles.row}>
          <Text style={[styles.rowKey, destaque && styles.rowKeyCompacto]}>Saldo atual</Text>
          <PrivacyValue><Text style={[styles.rowVal, destaque && styles.rowValCompacto]}>
            {destaque ? <NumeroAnimado valor={saldoAtual} texto={formatBRLSaldo(saldoAtual)} /> : formatBRLSaldo(saldoAtual)}
          </Text></PrivacyValue>
        </View>
        {/* A sobra confirmada já está no Saldo atual; a linha mostra de onde
            vem a diferença para o Saldo do mês sem ela (autor, 20/11/2026).
            Recuada (21/11/2026): é parte do Saldo atual, logo acima, e não
            mais uma parcela somada às outras linhas. */}
        {sobraConfirmada > 0 && (
          <View style={styles.row}>
            <Text style={[styles.rowKey, destaque && styles.rowKeyCompacto]}>{rotuloDaSobraIncluida()}</Text>
            <PrivacyValue><Text style={[styles.rowVal, destaque && styles.rowValCompacto]}>{formatBRL(sobraConfirmada)}</Text></PrivacyValue>
          </View>
        )}
        {/* Entradas com data ainda neste mês já contam no Livre (autor,
            07/11/2026), e o Saldo atual só as soma no dia delas. A linha
            aparece só quando existe, para a conta visível fechar. */}
        {entradasPrevistas > 0 && (
          <View style={styles.row}>
            <Text style={[styles.rowKey, destaque && styles.rowKeyCompacto]}>Entradas previstas no mês</Text>
            <PrivacyValue><Text style={[styles.rowVal, destaque && styles.rowValCompacto, styles.rowEntrada]}>{formatBRL(entradasPrevistas, '+')}</Text></PrivacyValue>
          </View>
        )}
        {/* Sem "Contas a vencer este mês" (autor, 25/09/2026, regra 20): boleto
            pendente ou atrasado não desconta do Livre. Ele pesa quando é pago,
            porque o pagamento vira saída de caixa no Pix/débito. Sem "Crédito
            ainda não pago" (autor, 07/11/2026): a fatura pesa quando é paga,
            pelo mesmo motivo. */}
        <View style={styles.row}>
          <Text style={[styles.rowKey, destaque && styles.rowKeyCompacto]}>Guardado do mês em cofrinhos</Text>
          <PrivacyValue><Text style={[styles.rowVal, destaque && styles.rowValCompacto]}>{formatBRLSubtraido(reservadoEmMetas)}</Text></PrivacyValue>
        </View>
        <View style={[styles.row, styles.rowTotal]}>
          <Text style={[styles.rowKey, destaque && styles.rowKeyCompacto]}>{`Livre no total · ${destaque ? rotuloDiasRestantes(diasRestantes).replace(/ (\S+)$/, '\u00a0$1') : rotuloDiasRestantes(diasRestantes)}`}</Text>
          <PrivacyValue><Text style={[styles.rowVal, destaque && styles.rowValCompacto, styles.rowValStrong]}>{`R$${formatMoney(livreTotal)}`}</Text></PrivacyValue>
        </View>
      </View>
      </View>
      </SurgirNumeros>
      </View>
      </View>

      {sugestaoArquetipo && (
        <Text style={styles.hint}>
          {/* Ponto final em vez de travessão: a regra de copy do projeto o
              proíbe, e esta frase aparece no card mais visível da Início. */}
          Seu comportamento recente lembra o perfil {sugestaoArquetipo.nome}. Vale refazer o diagnóstico no Perfil.
        </Text>
      )}
    </SuperficieVidro>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: theme.paperRaised,
    borderRadius: cardTokens.radius,
    borderWidth: cardTokens.borderWidth,
    borderColor: theme.rule,
    padding: cardTokens.padding,
    gap: spacing.sm,
  },
  cardCompacto: { flexGrow: 1, borderColor: theme.ruleStrong, padding: spacing.md, gap: spacing.icone },
  cresce: { flexGrow: 1 },
  /* Web larga: quando o cartão estica até a base da faixa, o número fica em
     cima e a conta se apoia embaixo. */
  corpoCompacto: { flexGrow: 1, gap: spacing.icone, justifyContent: 'space-between' },
  label: { ...textStyles.tituloBloco },
  labelCompacto: { ...textStyles.tituloBloco },
  estado: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 },
  estadoAviso: { justifyContent: 'center' },
  headline: { color: theme.ink, fontSize: type.marca, letterSpacing: tracking.destaque, fontVariant: ['tabular-nums'], fontFamily: fonts.light },
  headlineSuffix: { color: theme.inkFaint, fontSize: type.nota, letterSpacing: tracking.rotulo, fontFamily: fonts.light },
  headlineDestaque: { fontSize: type.marca, lineHeight: lh(type.marca, 'valor'), fontFamily: fonts.light, letterSpacing: tracking.destaque },
  headlineSuffixDestaque: { fontSize: type.micro, fontFamily: fonts.light, letterSpacing: tracking.pequeno },
  zeroText: { color: theme.inkFaint, fontSize: type.apoio, letterSpacing: tracking.rotulo, lineHeight: lh(type.apoio, 'corpo'), fontFamily: fonts.light },
  breakdown: { gap: spacing.sm, marginTop: 2 },
  breakdownCompacto: { gap: spacing.icone, marginTop: 0 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  /* Fidelidade ao DS 2.2.1 (21/12/2026): rótulo em ink-soft e valor em ink,
     como na proposta aprovada; antes os dois ficavam em ink-faint e o card
     inteiro lia como texto de apoio. */
  rowKey: { color: theme.inkSoft, fontSize: type.nota, letterSpacing: tracking.rotulo, flex: 1, marginRight: spacing.sm, fontFamily: fonts.light },
  rowKeyCompacto: { fontSize: type.micro, letterSpacing: tracking.pequeno, fontFamily: fonts.light },
  rowVal: { color: theme.ink, fontSize: type.nota, letterSpacing: tracking.rotulo, fontVariant: ['tabular-nums'], fontFamily: fonts.light },
  rowValCompacto: { fontSize: type.micro, letterSpacing: tracking.pequeno, fontFamily: fonts.light, fontVariant: ['tabular-nums'] },
  /* A linha "Inclui sobra" fica alinhada com Saldo atual, sem recuo nem filete
     (decisão do autor, 23/11/2026), embora a proposta do DS 2.2.1 tenha o filete. */
  rowEntrada: { color: theme.up },
  /* O total fecha a conta: divisor acima e o valor em menta. */
  rowTotal: { marginTop: spacing.xs, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: theme.rule },
  rowValStrong: { fontSize: type.nota, letterSpacing: tracking.rotulo, color: theme.accent2 },
  acimaDaCota: { color: theme.ink },
  hint: { color: theme.accent2, fontSize: type.legenda, letterSpacing: tracking.pequeno, lineHeight: lh(type.legenda, 'corpo'), marginTop: 4, fontFamily: fonts.regular },
});
