import { startTransition, useOptimistic } from 'react';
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
  /** Dentro de um cartão: sem caixa própria (fundo, borda e recuo) e com as
      setas no recuo do cartão. Evita cartão dentro de cartão e devolve a
      largura que faltava para o período inteiro numa linha a 130%. */
  embutido?: boolean;
  /** Fora de lista que rola: as setas agem já no encostar (só no nativo). */
  fixo?: boolean;
  /** Web com barra lateral: botão compacto de 36 dentro do cabeçalho. */
  noCabecalho?: boolean;
};

export default function MonthSelector({ year, month, onChange, currentYear, currentMonth, mode = 'month', anteriorDesabilitado = false, proximoDesabilitado = false, mesesComLancamento, margemInferior, margemInferiorSetas, embutido = false, fixo = false, noCabecalho = false }: MonthSelectorProps) {
  const { ehAmplo } = useBreakpoint();
  /* O rótulo do mês troca no quadro do toque; a tela recalcula lista e totais
     numa transição logo depois, sem segurar o rótulo. Dois toques rápidos
     andam dois meses, porque cada seta parte do mês já mostrado. */
  const [[ano, mes], marcar] = useOptimistic<readonly [number, number]>([year, month]);
  const trocar = (y: number, m: number) => startTransition(() => { marcar([y, m]); onChange(y, m); });
  const now = new Date();
  const anoAtual = currentYear ?? now.getFullYear();
  const mesAtual = currentMonth ?? now.getMonth();
  const isCurrentMonth = ano === anoAtual && mes === mesAtual;
  /* Na fatura a pílula mostra só mês e ano; "Fatura" vai num sobretítulo
     pequeno acima e no rótulo de acessibilidade (decisão do Gabriel,
     20/12/2026: "Fatura de Janeiro 2027" não cabia a 130%). Mesmo formato
     "Mês Ano" em todos os meses e em todos os seletores, inclusive na web
     larga, onde o botão já diz "Escolher fatura" à leitura de tela. */
  const periodoLabel = formatMonthYear(ano, mes);
  const rotuloCompleto = mode === 'invoice' ? `Fatura de ${periodoLabel}` : periodoLabel;
  const anteriorLabel = mode === 'invoice' ? 'Fatura anterior' : 'Mês anterior';
  const proximoLabel = mode === 'invoice' ? 'Próxima fatura' : 'Próximo mês';

  /* Web larga (fase 3, 07/12/2026): botão compacto com a grade dos 12 meses.
     Celular e nativo seguem com as setas abaixo. */
  if ((ehAmplo || noCabecalho) && Platform.OS === 'web') {
    return (
      <SeletorMesCompacto
        year={year} month={month} onChange={onChange} anoAtual={anoAtual} mesAtual={mesAtual}
        rotulo={formatMonthYear(year, month)} mode={mode} anteriorDesabilitado={anteriorDesabilitado}
        proximoDesabilitado={proximoDesabilitado} mesesComLancamento={mesesComLancamento} margemInferior={margemInferior} noCabecalho={noCabecalho}
      />
    );
  }

  function handlePrev() {
    if (mes === 0) {
      trocar(ano - 1, 11);
    } else {
      trocar(ano, mes - 1);
    }
  }

  function handleNext() {
    if (mes === 11) {
      trocar(ano + 1, 0);
    } else {
      trocar(ano, mes + 1);
    }
  }

  function handleResetCurrent() {
    trocar(anoAtual, mesAtual);
  }

  return (
    <View style={[styles.container, embutido && styles.containerEmbutido, margemInferiorSetas !== undefined && { marginBottom: margemInferiorSetas }]}>
      <AppPressable
        style={({ hovered }) => [styles.arrowBtn, hovered && styles.btnHover]}
        onPress={handlePrev}
        hitSlop={12}
        tatil={fixo ? 'toque' : 'acao'}
        acaoNoToque={fixo}
        accessibilityLabel={anteriorLabel}
        disabled={anteriorDesabilitado}
      >
        <Ionicons name="chevron-back" size={20} color={anteriorDesabilitado ? theme.inkFaint : theme.ink} />
      </AppPressable>

      <AppPressable
        style={({ hovered }) => [styles.centerPill, hovered && styles.btnHover]}
        onPress={handleResetCurrent}
        accessibilityLabel={`${rotuloCompleto}. Voltar para ${mode === 'invoice' ? 'a fatura atual' : 'o mês atual'}`}
      >
        <View style={styles.centerColuna}>
        {mode === 'invoice' && (
          <Text numberOfLines={1} style={styles.sobretitulo} importantForAccessibility="no" accessibilityElementsHidden>Fatura</Text>
        )}
        <TransicaoMes ano={ano} mes={mes} style={styles.centerRow}>
          {/* Mês e ano sempre na mesma linha (pedido do Gabriel, 20/12/2026:
              "Dezembro / 2026" quebrava a 130%). Espaço não separável entre as
              palavras; se faltar largura, quem desce é o selo, nunca o ano. */}
          <Text numberOfLines={1} style={styles.monthText}>{periodoLabel.replace(/ /g, '\u00A0')}</Text>
          {isCurrentMonth ? (
            <View style={styles.currentBadge}>
              <Text style={styles.currentBadgeText}>Atual</Text>
            </View>
          ) : (
            <Ionicons name="refresh-outline" size={14} color={theme.inkFaint} style={{ marginLeft: 6 }} />
          )}
        </TransicaoMes>
        </View>
      </AppPressable>

      <AppPressable
        style={({ hovered }) => [styles.arrowBtn, hovered && styles.btnHover]}
        onPress={handleNext}
        hitSlop={12}
        tatil={fixo ? 'toque' : 'acao'}
        acaoNoToque={fixo}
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
  /* Recuo negativo: o chevron (20 no centro de um alvo de toque) fica
     alinhado ao texto do cartão, sem perder a área de toque. */
  containerEmbutido: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    paddingHorizontal: 0,
    marginHorizontal: -spacing.md,
    marginBottom: 0,
  },
  arrowBtn: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  /* A pílula ocupa todo o espaço entre as setas (flex 1) e centraliza o
     período. Antes ela só encolhia, e "Dezembro 2026" quebrava em duas
     linhas com espaço livre sobrando ao lado. */
  centerPill: {
    flex: 1,
    minHeight: touchTarget,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
    paddingVertical: 6,
    borderRadius: radius.sm,
  },
  /* Sobretítulo (só na fatura) acima do período, os dois centralizados. */
  centerColuna: {
    flexShrink: 1,
    minWidth: 0,
    maxWidth: '100%',
    alignItems: 'center',
  },
  sobretitulo: {
    color: theme.inkFaint,
    fontSize: type.legenda,
    lineHeight: lh(type.legenda, 'apoio'),
    letterSpacing: tracking.pequeno,
    fontFamily: fonts.regular,
  },
  /* Sem largura para período e selo lado a lado, o selo desce (flexWrap). */
  centerRow: {
    maxWidth: '100%',
    flexShrink: 1,
    minWidth: 0,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    rowGap: spacing.fio,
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
