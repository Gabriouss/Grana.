import { Platform, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { theme, radius, spacing, fonts, type, lh, touchTarget, tracking } from '@/lib/theme';
import { formatMonthYear } from '@/lib/format';
import AppPressable from './AppPressable';
import SeletorMesCompacto from './SeletorMesCompacto';
import TransicaoMes from './TransicaoMes';
import { useBreakpoint } from '@/lib/breakpoints';

type MonthSelectorProps = {
  year: number;
  month: number; // 0-11
  onChange: (year: number, month: number) => void;
  /** O que conta como "mês atual" pro selo "Atual" e pro toque na pílula
      central voltar. Default: ano/mês civil de hoje — o mesmo de sempre.
      Sobrescrito por quem navega um eixo que não é mês civil (ex.: fatura de
      cartão de crédito, cujo "aberta agora" pode já ter virado de mês antes
      do calendário virar, dependendo do dia de fechamento). */
  currentYear?: number;
  currentMonth?: number;
  /** Troca a linguagem do controle sem alterar seu eixo numérico. */
  mode?: 'month' | 'invoice';
  anteriorDesabilitado?: boolean;
  proximoDesabilitado?: boolean;
  /** Meses (`AAAA-MM`) que já têm lançamento no estado da tela; só a web
      larga usa, para um ponto discreto na grade. Nunca dispara consulta. */
  mesesComLancamento?: ReadonlySet<string>;
  /** Só a web larga: espaço abaixo do botão compacto. */
  margemInferior?: number;
  /** Celular, web estreita e nativo: espaço abaixo das setas. Sem ele, fica a
      margem padrão do controle. Separado de `margemInferior` porque a Início
      zera a margem da web larga e não pode zerar a do celular. */
  margemInferiorSetas?: number;
};

export default function MonthSelector({ year, month, onChange, currentYear, currentMonth, mode = 'month', anteriorDesabilitado = false, proximoDesabilitado = false, mesesComLancamento, margemInferior, margemInferiorSetas }: MonthSelectorProps) {
  const { ehAmplo } = useBreakpoint();
  const now = new Date();
  const anoAtual = currentYear ?? now.getFullYear();
  const mesAtual = currentMonth ?? now.getMonth();
  const isCurrentMonth = year === anoAtual && month === mesAtual;
  const periodoLabel = mode === 'invoice'
    ? `Fatura de ${formatMonthYear(year, month)}`
    : formatMonthYear(year, month);
  const anteriorLabel = mode === 'invoice' ? 'Fatura anterior' : 'Mês anterior';
  const proximoLabel = mode === 'invoice' ? 'Próxima fatura' : 'Próximo mês';

  /* Web larga (fase 3, 07/12/2026): botão compacto com a grade dos 12 meses.
     Celular e nativo seguem com as setas abaixo. */
  if (ehAmplo && Platform.OS === 'web') {
    return (
      <SeletorMesCompacto
        year={year} month={month} onChange={onChange} anoAtual={anoAtual} mesAtual={mesAtual}
        rotulo={periodoLabel} mode={mode} anteriorDesabilitado={anteriorDesabilitado}
        proximoDesabilitado={proximoDesabilitado} mesesComLancamento={mesesComLancamento} margemInferior={margemInferior}
      />
    );
  }

  function handlePrev() {
    if (month === 0) {
      onChange(year - 1, 11);
    } else {
      onChange(year, month - 1);
    }
  }

  function handleNext() {
    if (month === 11) {
      onChange(year + 1, 0);
    } else {
      onChange(year, month + 1);
    }
  }

  function handleResetCurrent() {
    onChange(anoAtual, mesAtual);
  }

  return (
    <View style={[styles.container, margemInferiorSetas !== undefined && { marginBottom: margemInferiorSetas }]}>
      <AppPressable
        style={({ hovered }) => [styles.arrowBtn, hovered && styles.btnHover]}
        onPress={handlePrev}
        hitSlop={12}
        accessibilityLabel={anteriorLabel}
        disabled={anteriorDesabilitado}
      >
        <Ionicons name="chevron-back" size={20} color={anteriorDesabilitado ? theme.inkFaint : theme.ink} />
      </AppPressable>

      <AppPressable
        style={({ hovered }) => [styles.centerPill, hovered && styles.btnHover]}
        onPress={handleResetCurrent}
        accessibilityLabel={`${periodoLabel}. Voltar para ${mode === 'invoice' ? 'a fatura atual' : 'o mês atual'}`}
      >
        <TransicaoMes ano={year} mes={month} style={styles.centerRow}>
          <Text style={[styles.monthText, { flexShrink: 1 }]}>{periodoLabel}</Text>
          {isCurrentMonth ? (
            <View style={styles.currentBadge}>
              <Text style={styles.currentBadgeText}>Atual</Text>
            </View>
          ) : (
            <Ionicons name="refresh-outline" size={14} color={theme.inkFaint} style={{ marginLeft: 6 }} />
          )}
        </TransicaoMes>
      </AppPressable>

      <AppPressable
        style={({ hovered }) => [styles.arrowBtn, hovered && styles.btnHover]}
        onPress={handleNext}
        hitSlop={12}
        accessibilityLabel={proximoLabel}
        disabled={proximoDesabilitado}
      >
        <Ionicons name="chevron-forward" size={20} color={proximoDesabilitado ? theme.inkFaint : theme.ink} />
      </AppPressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: theme.paperRaised,
    borderRadius: radius.md,
    paddingHorizontal: spacing.xs,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: theme.rule,
    marginBottom: spacing.md,
  },
  arrowBtn: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  /* Com a fonte do sistema grande o texto do período não cabe ao lado das duas
     setas; a pílula cede (quebra o texto) em vez de empurrar a seta da direita
     para fora do cartão. */
  centerPill: {
    minHeight: touchTarget,
    flexShrink: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderRadius: radius.sm,
  },
  centerRow: {
    flexShrink: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
  },
  btnHover: {
    backgroundColor: theme.hover,
  },
  monthText: {
    color: theme.ink,
    fontSize: type.corpo,
    lineHeight: lh(type.corpo, 'corpo'),
    letterSpacing: tracking.corpo, fontFamily: fonts.regular },
  currentBadge: {
    backgroundColor: theme.accent + '25',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    marginLeft: 6,
  },
  currentBadgeText: {
    color: theme.accent2,
    fontSize: type.micro, letterSpacing: tracking.pequeno, fontFamily: fonts.regular },
});
