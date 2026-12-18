import FadeIn from '@/components/FadeIn';
import EntradaRosca from '@/components/EntradaRosca';
import IconeGrana from '@/components/IconeGrana';
import SuperficieVidro from '@/components/SuperficieVidro';
import { categoriaDaFatia, TODAS_AS_FATIAS } from '@/lib/chart-colors';
import { semViuva } from '@/lib/sem-viuva';
import { useCategorias, useVisaoCategorias } from '@/lib/use-categorias';
import { categoriasDaVisao } from '@/lib/categorias-cliente';
import { abrirCategoria } from '@/lib/abrir-categoria';
import CategoriasContexto from '@/components/CategoriasContexto';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import SafeAreaView from '@/components/SafeAreaViewComFaixa';
import { useTabBarInset } from '@/lib/tab-bar';
import { controleCompacto, useBreakpoint, useReguas, LARGURA_MAXIMA_CONTEUDO, REGUA_WEB } from '@/lib/breakpoints';
import Ionicons from '@expo/vector-icons/Ionicons';
import ScreenHeader from '@/components/ScreenHeader';
import FaixaOffline, { useRecarregarAoChegarDadoNovo } from '@/components/FaixaOffline';
import HeaderAction from '@/components/HeaderAction';
import AppPressable from '@/components/AppPressable';
import LineAreaChart, { type LinhaColumn } from '@/components/LineAreaChart';
import PieChart, { type PieSlice } from '@/components/PieChart';
import DatePickerModal from '@/components/DatePickerModal';
import SegmentedTabs from '@/components/SegmentedTabs';
import PrivacyValue from '@/components/PrivacyValue';
import WalletPickerModal from '@/components/WalletPickerModal';
import ExportPdfButton from '@/components/ExportPdfButton';
import WalletPill from '@/components/WalletPill';
import { useWallet } from '@/lib/wallet-context';
import { usePrivacy } from '@/lib/privacy-context';
import { useDemo } from '@/lib/demo-context';
import { DEMO_TRANSACTIONS } from '@/lib/demo-data';
import { lancamentosDeExemplo } from '@/lib/lancamentos-teste';
import { fetchTransactions, fetchTransactionsDoPeriodo } from '@/lib/data';
import { formatMoney, formatBRLSaldo, isCreditTx, todayISO, formatDateLabel } from '@/lib/format';
import { theme, radius, spacing, type, screenRhythm, card as cardTokens, fonts, lh, tracking } from '@/lib/theme';
import { percentualDaFatia, prepararFatias } from '@/lib/chart-colors';
import type { Transaction } from '@/lib/types';

type TabModo = 'geral' | 'despesas' | 'renda';
type Granularidade = 'anos' | 'meses' | 'periodo';

/** Diferença em meses inteiros entre dois "YYYY-MM-DD", inclusive nas pontas. */
function mesesEntre(inicioISO: string, fimISO: string): { anoMes: string; ateAnoMes: string; label: string }[] {
  const [anoIni, mesIni] = inicioISO.split('-').map(Number);
  const [anoFim, mesFim] = fimISO.split('-').map(Number);
  const totalMeses = Math.max((anoFim - anoIni) * 12 + (mesFim - mesIni), 0);
  const lista: { anoMes: string; ateAnoMes: string; label: string }[] = [];
  // Teto de 24 pontos: um período de anos inteiros não deveria virar uma
  // régua ilegível de dezenas de rótulos espremidos no eixo X.
  const passo = Math.ceil((totalMeses + 1) / 24);
  for (let i = 0; i <= totalMeses; i += passo) {
    const d = new Date(anoIni, mesIni - 1 + i, 1);
    const anoMes = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const fim = new Date(anoIni, mesIni - 1 + Math.min(i + passo - 1, totalMeses), 1);
    const ateAnoMes = `${fim.getFullYear()}-${String(fim.getMonth() + 1).padStart(2, '0')}`;
    const label = `${MESES_ABREV[d.getMonth()]}/${String(d.getFullYear()).slice(2)}`;
    lista.push({ anoMes, ateAnoMes, label: anoMes === ateAnoMes ? label : `${label} a ${MESES_ABREV[fim.getMonth()]}/${String(fim.getFullYear()).slice(2)}` });
  }
  return lista;
}

const MESES_ABREV = [
  'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun',
  'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'
];

export default function GraficosScreen() {
  const router = useRouter();
  const { paddingConteudo } = useTabBarInset();
  const { activeWalletId, activeWalletName } = useWallet();
  /* O donut nasceu com 150px, medida boa para a largura de um celular. Num
     card que agora tem mais de 1000px ele vira um detalhe no canto, com a
     legenda ocupando todo o resto — e é o donut que carrega a informação.
     Cresce com a janela, mantendo a legenda ao lado. */
  const { ehAmplo, ehMedio, ehCompacto, largura } = useBreakpoint();
  /* No celular eram 150px fixos, e o anel, que ocupa pouco mais da metade do
     viewBox por causa da margem dos rótulos, saía com ~80px (autor,
     17/10/2026: "gráfico de pizza muito pequeno"). Ali o donut fica sozinho
     acima da legenda, então cresce com a largura da tela, com teto. */
  const tamanhoDonut = ehAmplo ? 280 : ehMedio ? 220 : Math.min(Math.round(largura * 0.7), 300);
  /* Largura real do card do gráfico de linha, calculada em vez de medida por
     onLayout — dentro do ScrollView largo da web, onLayout fica preso na
     primeira medição (estreita, de antes do layout final assentar) e nunca
     acompanha o card verdadeiro, deixando o desenho colado à esquerda de um
     card muito mais largo. Mesmo padrão do `tamanhoDonut` acima: a tela já
     sabe a largura disponível, então calcula e passa pronta. */
  const sidebarLargura = ehAmplo ? 232 : ehMedio ? 76 : 0;
  /* Na web larga a caixa do corpo segue a régua de 1200 das outras abas
     (useReguas); fora dela, o teto de sempre (auditoria I1, 07/12/2026). */
  const reguas = useReguas();
  const larguraConteudo = Math.min(largura - sidebarLargura, reguas.ativa ? REGUA_WEB : LARGURA_MAXIMA_CONTEUDO);
  const larguraGrafico = larguraConteudo - screenRhythm.padding * 2 - spacing.lg * 2;
  const { hidden, toggle: togglePrivacy } = usePrivacy();
  const { isDemoMode } = useDemo();

  const [transactions, setTransactions] = useState<Transaction[]>([]);
  /* `loading` existia e nunca era lido: durante a carga o gráfico dizia "Sem
     dados suficientes" e o total dizia R$ 0,00 (achado X1, 18/09/2026). */
  const [loading, setLoading] = useState(true);
  const [erroCarga, setErroCarga] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const historicoCache = useRef<Transaction[] | null>(null);
  const [walletModalVisible, setWalletModalVisible] = useState(false);

  const [tabModo, setTabModo] = useState<TabModo>('despesas');
  const [granularidade, setGranularidade] = useState<Granularidade>('meses');
  useFocusEffect(useCallback(() => {
    setTabModo('despesas');
    setGranularidade('meses');
  }, []));
  const hoje = todayISO();
  const [periodoInicio, setPeriodoInicio] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() - 5);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
  });
  const [periodoFim, setPeriodoFim] = useState(hoje);
  const [pickerAberto, setPickerAberto] = useState<'inicio' | 'fim' | null>(null);
  const cargaAtual = useRef(0);
  const filtroCarga = JSON.stringify([isDemoMode, granularidade, periodoInicio, periodoFim]);
  const ultimoFiltroCarga = useRef(filtroCarga);
  if (ultimoFiltroCarga.current !== filtroCarga) {
    ultimoFiltroCarga.current = filtroCarga;
    cargaAtual.current++;
  }

  const carregarDados = useCallback(async (forcar = false) => {
    const pedido = ++cargaAtual.current;
    try {
      if (isDemoMode) {
        setTransactions(lancamentosDeExemplo());
        return;
      }
      /* Em "Período" a tela já descarta tudo fora do intervalo (ver
          `filteredTransactions`), então buscar o histórico inteiro para jogar
          fora em seguida é trabalho perdido. Nos outros dois modos o recorte
          NÃO pode acontecer: "Ano a Ano" e "Mês a Mês" montam a régua a partir
          do primeiro e do último lançamento existentes, e um recorte mudaria o
          que aparece no eixo. */
      const data = granularidade === 'periodo'
        ? await fetchTransactionsDoPeriodo(periodoInicio, periodoFim)
        : historicoCache.current && !forcar
          ? historicoCache.current
          : await fetchTransactions();
      if (pedido !== cargaAtual.current) return;
      if (granularidade !== 'periodo') historicoCache.current = data;
      setTransactions(data || []);
      setErroCarga(null);
    } catch (e) {
      if (pedido !== cargaAtual.current) return;
      console.warn('Erro ao carregar transações para gráficos:', e);
      setErroCarga('Não consegui carregar seus lançamentos. Puxe a tela para tentar de novo.');
    } finally {
      if (pedido === cargaAtual.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [isDemoMode, granularidade, periodoInicio, periodoFim]);

  useEffect(() => {
    carregarDados();
    return () => { cargaAtual.current++; };
  }, [carregarDados]);
  useRecarregarAoChegarDadoNovo(() => { void carregarDados(true); });

  const onRefresh = () => {
    setRefreshing(true);
    carregarDados(true);
    void categorias.carregar();
  };

  // Filtra transações pela carteira selecionada. Compra no crédito fica de
  // fora — só aparece na aba Crédito até a fatura ser paga (vira saída real).
  const filteredTransactions = useMemo(() => {
    const base = activeWalletId === 'total' ? transactions : transactions.filter((tx) => tx.wallet_id === activeWalletId);
    const semCredito = base.filter((tx) => !isCreditTx(tx));
    // Só recorta pela data quando "Período" está ativo — Ano a Ano e Mês a
    // Mês continuam olhando o histórico inteiro, do jeito que já era.
    if (granularidade !== 'periodo') return semCredito;
    return semCredito.filter((tx) => tx.occurred_on >= periodoInicio && tx.occurred_on <= periodoFim);
  }, [transactions, activeWalletId, granularidade, periodoInicio, periodoFim]);

  // Agrupamento Ano a Ano ou Mês a Mês
  const barColumns: LinhaColumn[] = useMemo(() => {
    if (filteredTransactions.length === 0) return [];

    const targetType = tabModo === 'renda' ? 'in' : 'out';
    const txsToUse =
      tabModo === 'geral'
        ? filteredTransactions
        : filteredTransactions.filter((t) => t.type === targetType);

    let grupos: { chave: string; label: string; inclui: (tx: Transaction) => boolean }[];

    if (granularidade === 'periodo') {
      grupos = mesesEntre(periodoInicio, periodoFim).map(({ anoMes, ateAnoMes, label }) => ({
        chave: anoMes,
        label,
        inclui: (tx) => tx.occurred_on.slice(0, 7) >= anoMes && tx.occurred_on.slice(0, 7) <= ateAnoMes,
      }));
    } else if (txsToUse.length === 0) {
      grupos = [];
    } else if (granularidade === 'anos') {
      const anos = txsToUse.map((t) => Number(t.occurred_on.slice(0, 4))).sort((a, b) => a - b);
      const primeiro = anos[0];
      const ultimo = anos[anos.length - 1];
      const passo = ultimo - primeiro + 1 > 24 ? Math.ceil((ultimo - primeiro + 1) / 24) : 1;
      grupos = [];
      for (let ano = primeiro; ano <= ultimo; ano += passo) {
        const limite = Math.min(ano + passo - 1, ultimo);
        grupos.push({
          chave: String(ano),
          label: passo === 1 ? String(ano) : `${ano} a ${limite}`,
          inclui: (tx) => {
            const anoTx = Number(tx.occurred_on.slice(0, 4));
            return anoTx >= ano && anoTx <= limite;
          },
        });
      }
    } else {
      /* TODOS os meses com lançamento, do primeiro ao mais recente — não
         mais um teto fixo dos "últimos 6 meses" a partir de hoje, que
         escondia qualquer lançamento fora dessa janela (inclusive meses
         mais antigos com movimentação real). Preenche os meses vazios NO
         MEIO do intervalo em vez de escondê-los, e reaproveita o teto de 24
         pontos já pronto em mesesEntre() pra não virar uma régua ilegível
         quando o intervalo é de anos inteiros. */
      const anosMeses = txsToUse.map((t) => t.occurred_on.slice(0, 7)).sort();
      const primeiro = anosMeses[0];
      const ultimo = anosMeses[anosMeses.length - 1];
      grupos = mesesEntre(`${primeiro}-01`, `${ultimo}-01`).map(({ anoMes, ateAnoMes, label }) => ({
        chave: anoMes,
        label,
        inclui: (tx) => tx.occurred_on.slice(0, 7) >= anoMes && tx.occurred_on.slice(0, 7) <= ateAnoMes,
      }));
    }

    return grupos.map(({ chave, label, inclui }) => {
      const txsMes = txsToUse.filter(inclui);
      const catMap: Record<string, { amount: number; color: string }> = {};

      txsMes.forEach((t) => {
        const cat = t.category || 'Outros';
        const cor = t.color || theme.accent;
        if (!catMap[cat]) catMap[cat] = { amount: 0, color: cor };
        catMap[cat].amount += Number(t.amount || 0);
      });

      const segments = Object.entries(catMap)
        .map(([cat, info]) => ({
          category: cat,
          amount: info.amount,
          color: info.color,
        }))
        .sort((a, b) => b.amount - a.amount);

      const total = segments.reduce((acc, s) => acc + s.amount, 0);
      /* Na aba Geral o gráfico desenha as duas linhas, como o "Ambos" da
         Início; o total continua sendo a soma, que o resumo abaixo usa. */
      const soma = (tipo: 'in' | 'out') => txsMes.filter((t) => t.type === tipo).reduce((acc, t) => acc + Number(t.amount || 0), 0);

      return {
        label,
        sublabel: chave,
        total,
        entradas: soma('in'),
        saidas: soma('out'),
        segments,
      };
    });
  }, [filteredTransactions, tabModo, granularidade, periodoInicio, periodoFim]);

  const datasCategorias = transactions.map(t => t.occurred_on).sort();
  const inicioCategorias = granularidade === 'periodo' ? periodoInicio : datasCategorias[0] ?? `${hoje.slice(0, 7)}-01`;
  const fimCategorias = granularidade === 'periodo' ? periodoFim : datasCategorias.at(-1) ?? hoje;
  const categorias = useCategorias(inicioCategorias, fimCategorias, isDemoMode, DEMO_TRANSACTIONS);
  const { visao, mudar } = useVisaoCategorias();
  const fatiasConsumo = categorias.resultado ? categoriasDaVisao(categorias.resultado.consumo, visao).map(c => ({ ...c, color: c.color ?? theme.down })) : [];
  const categoriasCaixa = useMemo(() => {
    const mapa = new Map<string, { name: string; value: number; color: string }>();
    for (const t of filteredTransactions.filter(t => t.type === 'in')) {
      const c = mapa.get(t.category) ?? { name: t.category || 'Outros', value: 0, color: t.color };
      c.value += Number(t.amount); mapa.set(t.category, c);
    }
    return prepararFatias([...mapa.values()], TODAS_AS_FATIAS);
  }, [filteredTransactions]);
  // Fatias do Donut Totalizador do Período
  const pieSlices: PieSlice[] = tabModo === 'renda' ? categoriasCaixa : prepararFatias(fatiasConsumo, TODAS_AS_FATIAS);

  const totalPeriodo = useMemo(() => {
    return pieSlices.reduce((acc, s) => acc + s.value, 0);
  }, [pieSlices]);
  const totaisGerais = useMemo(() => ({
    entradas: filteredTransactions.filter((t) => t.type === 'in').reduce((s, t) => s + Number(t.amount || 0), 0),
    saidas: filteredTransactions.filter((t) => t.type === 'out').reduce((s, t) => s + Number(t.amount || 0), 0),
  }), [filteredTransactions]);

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: theme.paper }}>
      <ScreenHeader
        eyebrow="Relatórios"
        title="Gráficos"
        right={
          <>
            <HeaderAction
              icon={hidden ? 'eye-off-outline' : 'eye-outline'}
              onPress={togglePrivacy}
              accessibilityLabel={hidden ? 'Mostrar valores' : 'Ocultar valores'}
            />

            {/* Seletor de Carteiras — sempre o último item da linha */}
            <WalletPill onPress={() => setWalletModalVisible(true)} />
          </>
        }
      />
      <FaixaOffline estilo={[reguas.conteudo, { marginTop: spacing.sm }]} />

      <ScrollView showsVerticalScrollIndicator={!reguas.ativa}
        contentContainerStyle={[styles.content, reguas.conteudo, { paddingBottom: paddingConteudo }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {/* Em telas médias/amplas (web) as duas fileiras de filtro cabem numa
            só, com Despesas/Renda/Geral ajustado à direita — a régua de
            granularidade fica à esquerda, colada no gráfico logo abaixo. No
            celular (`ehCompacto`) continuam empilhadas, cada uma ocupando a
            linha inteira: é só a largura estreita que exige isso. */}
        <View
          style={[
            styles.filtrosRow,
            /* `column-reverse` no celular: o DOM abaixo lista granularidade
               primeiro e as abas depois (pra "row" empurrar as abas pra
               direita), mas a ordem visual do celular sempre foi abas em
               cima, granularidade embaixo — reverter a coluna devolve essa
               ordem sem duplicar o JSX pras duas larguras. Na versão em
               linha (`filtrosRowLargo`) o `controleCompacto` NÃO entra: seu
               teto de 460px é pensado pra um controle sozinho, e aqui
               cortaria a régua inteira (grupo + abas) bem antes da borda do
               card, matando o "ajustado à direita". */
            ehCompacto ? [styles.filtrosColunaCompacta, controleCompacto] : styles.filtrosRowLargo,
          ]}
        >
          {/* Filtro de Granularidade (Ano a Ano | Mês a Mês | Período) — mesmo
              SegmentedTabs das abas à direita, pedido explícito de deixar os
              dois grupos com a mesma linguagem visual (antes este usava
              chips com borda e ícone, um estilo à parte). */}
          <SegmentedTabs
            options={[
              { key: 'anos', label: 'Ano a Ano' },
              { key: 'meses', label: 'Mês a Mês' },
              { key: 'periodo', label: 'Período' },
            ]}
            value={granularidade}
            onChange={setGranularidade}
            style={ehCompacto ? controleCompacto : styles.granularityAutoWidth}
          />

          {/* Abas Superiores (GERAL | DESPESAS | RENDA) */}
          <SegmentedTabs
            options={[
              { key: 'despesas', label: 'Despesas' },
              { key: 'renda', label: 'Renda' },
              { key: 'geral', label: 'Geral' },
            ]}
            value={tabModo}
            onChange={setTabModo}
            style={ehCompacto ? controleCompacto : styles.tabsAutoWidth}
          />
        </View>

        {/* Data de início/fim — só aparece com "Período" selecionado. */}
        {granularidade === 'periodo' && (
          <View style={[styles.periodoRow, controleCompacto]}>
            <AppPressable style={styles.periodoField} onPress={() => setPickerAberto('inicio')}>
              <Text style={styles.periodoFieldLabel}>De</Text>
              <Text style={styles.periodoFieldValue}>{formatDateLabel(periodoInicio)}</Text>
            </AppPressable>
            <IconeGrana nome="avancar" tamanho={14} cor={theme.inkFaint} />
            <AppPressable style={styles.periodoField} onPress={() => setPickerAberto('fim')}>
              <Text style={styles.periodoFieldLabel}>Até</Text>
              <Text style={styles.periodoFieldValue}>{formatDateLabel(periodoFim)}</Text>
            </AppPressable>
          </View>
        )}

        <Text style={styles.summaryLabel}>Fluxo de caixa</Text>
        {/* Gráfico de linha — total por período, com a composição por
            categoria da coluna selecionada logo abaixo. */}
        <LineAreaChart
          columns={barColumns}
          modo={tabModo === 'geral' ? 'ambos' : tabModo === 'renda' ? 'entradas' : 'saidas'}
          height={240}
          width={larguraGrafico}
          carregando={loading && transactions.length === 0}
          erro={transactions.length === 0 ? erroCarga : null}
        />

        {/* Total Consolidado do Período. Enquanto nada chegou, ou se a busca
            falhou sem nada guardado, R$ 0,00 seria uma afirmação sobre o
            dinheiro da pessoa que ninguém conferiu. */}
        <SuperficieVidro semPadding variante="cartao" style={styles.summaryCard}>
          <Text style={styles.summaryLabel}>
            {tabModo === 'despesas'
              ? 'Total gasto no período'
              : tabModo === 'renda'
              ? 'Total recebido no período'
              : 'Entradas + saídas no período'}
          </Text>
          {(tabModo === 'despesas' && !categorias.resultado) || (transactions.length === 0 && (loading || erroCarga)) ? (
            <Text style={[styles.summaryLabel, styles.summaryPendente]}>
              {loading ? 'Carregando…' : 'Indisponível agora'}
            </Text>
          ) : tabModo === 'geral' ? (
            <View style={styles.summaryGrid}>
              <View style={styles.summaryGridItem}>
                <Text style={styles.summaryGridLabel}>Entradas</Text>
                <FadeIn key={totaisGerais.entradas}><PrivacyValue><Text style={[styles.summaryGridValue, { color: theme.up }]}>R${formatMoney(totaisGerais.entradas)}</Text></PrivacyValue></FadeIn>
              </View>
              <View style={styles.summaryGridItem}>
                <Text style={styles.summaryGridLabel}>Saídas</Text>
                <FadeIn key={totaisGerais.saidas}><PrivacyValue><Text style={[styles.summaryGridValue, { color: theme.down }]}>R${formatMoney(totaisGerais.saidas)}</Text></PrivacyValue></FadeIn>
              </View>
              <View style={styles.summaryGridItem}>
                <Text style={styles.summaryGridLabel}>Saldo</Text>
                <FadeIn key={totaisGerais.entradas - totaisGerais.saidas}><PrivacyValue><Text style={styles.summaryGridValue}>{formatBRLSaldo(totaisGerais.entradas - totaisGerais.saidas)}</Text></PrivacyValue></FadeIn>
              </View>
            </View>
          ) : (
            <FadeIn key={totalPeriodo}>
              <PrivacyValue><Text style={styles.summaryValue}>R${formatMoney(totalPeriodo)}</Text></PrivacyValue>
            </FadeIn>
          )}
        </SuperficieVidro>

        {/* Distribuição por Categorias (Donut) */}
        {(tabModo !== 'renda' || pieSlices.length > 0) && (
          <SuperficieVidro semPadding variante="cartao" style={styles.donutCard}>
            <Text style={styles.donutTitle}>Composição por categorias</Text>
            {tabModo !== 'renda' && <CategoriasContexto visao={visao} onChange={mudar} resultado={categorias.resultado} erro={categorias.erro} carregar={categorias.carregar} />}
            {pieSlices.length > 0 ? (
            <View style={[styles.donutRow, ehCompacto && styles.donutRowCompacta, !ehCompacto && styles.donutRowLargo]}>
              <EntradaRosca><PieChart data={pieSlices} size={tamanhoDonut} /></EntradaRosca>
              <View style={[styles.legendCol, ehCompacto && styles.legendColCompacta, !ehCompacto && styles.legendColLargo]}>
                {/* Todas as fatias: desde 08/12/2026 o donut não dobra mais a
                    cauda em "Outros" (TODAS_AS_FATIAS), e a legenda espelha o
                    anel por inteiro, uma linha por categoria com gasto. A
                    porcentagem entra aqui porque só uma parte
                    das fatias ganha rótulo direto — sem ela, a identidade das
                    fatias pequenas dependeria só da cor. */}
                {pieSlices.map((slice, i) => {
                  const categoria = tabModo !== 'renda' ? categoriaDaFatia(slice, fatiasConsumo, TODAS_AS_FATIAS) : null;
                  const conteudo = <>
                    <View style={[styles.legendDot, { backgroundColor: slice.color }]} />
                    <Text style={styles.legendName} numberOfLines={1}>{slice.name}</Text>
                    <Text style={styles.legendPct} numberOfLines={1}>{percentualDaFatia(slice.value, totalPeriodo)}%</Text>
                    <PrivacyValue><Text style={[styles.legendVal, reguas.ativa && { minWidth: 100 }]}>R${formatMoney(slice.value)}</Text></PrivacyValue>
                  </>;
                  return categoria ? (
                    <AppPressable key={i} style={({ hovered }) => [styles.legendRow, hovered && { backgroundColor: theme.hover }]} accessibilityRole="button" onPress={() => abrirCategoria(categorias.resultado, categoria, visao, destino => router.push(destino))}>{conteudo}</AppPressable>
                  ) : (
                    <View key={i} style={styles.legendRow}>{conteudo}</View>
                  );
                })}
              </View>
            </View>
            ) : categorias.resultado && <Text style={styles.summaryLabel}>{semViuva('Nenhum gasto nesta visão.')}</Text>}
          </SuperficieVidro>
        )}

        <ExportPdfButton
          ano={new Date().getFullYear()}
          mes={new Date().getMonth()}
          transactions={filteredTransactions}
          carteira={activeWalletName}
          /* A36: com "Período" ativo o relatório cobre o intervalo escolhido, e
             o botão continuava dizendo o mês corrente. */
          rotulo={granularidade === 'periodo' ? 'Exportar relatório do período' : undefined}
          /* V06: com "Período" o documento cobre o intervalo escolhido, não só o
             mês corrente (antes saía vazio para intervalo sem o mês atual). */
          periodo={granularidade === 'periodo' ? { inicio: periodoInicio, fim: periodoFim } : undefined}
        />

        <View style={{ height: 100 }} />
      </ScrollView>

      {/* Modal de Seleção de Carteiras */}
      <WalletPickerModal
        visible={walletModalVisible}
        onClose={() => setWalletModalVisible(false)}
      />

      {/* Seletor de data de início/fim do período customizado */}
      <DatePickerModal
        visible={pickerAberto !== null}
        currentISO={pickerAberto === 'inicio' ? periodoInicio : periodoFim}
        title={pickerAberto === 'inicio' ? 'Início do período' : 'Fim do período'}
        onClose={() => setPickerAberto(null)}
        onSelectDate={(iso) => {
          if (pickerAberto === 'inicio') setPeriodoInicio(iso);
          else setPeriodoFim(iso);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: screenRhythm.padding,
    gap: screenRhythm.gap,
  },
  summaryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, marginTop: spacing.sm },
  summaryGridItem: { flexGrow: 1, flexBasis: 0, minWidth: 120, gap: spacing.fio },
  summaryGridLabel: { color: theme.inkFaint, fontSize: type.legenda, letterSpacing: tracking.pequeno, fontFamily: fonts.light },
  summaryGridValue: { color: theme.ink, fontSize: type.corpo, letterSpacing: tracking.corpo, lineHeight: lh(type.corpo, 'valor'), fontFamily: fonts.regular, fontVariant: ['tabular-nums'] },
  headerBtn: {
    padding: spacing.icone,
    borderRadius: radius.sm,
  },
  tabContainer: {
    flexDirection: 'row',
    backgroundColor: theme.paper,
    borderRadius: radius.pill,
    padding: spacing.xs,
    borderWidth: 1,
    borderColor: theme.rule,
  },
  filtrosRow: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  filtrosRowLargo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    width: '100%',
  },
  filtrosColunaCompacta: {
    flexDirection: 'column-reverse',
    alignItems: 'stretch',
  },
  /* SegmentedTabs distribui os 3 botões com `flex:1` por dentro — precisa de
     uma largura resolvida vinda de fora pra fazer essa conta. Numa linha com
     `justifyContent:'space-between'` e sem largura própria, o container
     ficava "auto" (0 de base) e os 3 rótulos colapsavam uns sobre os
     outros. 240px é o suficiente pros três rótulos com folga, sem esticar
     feito o controle sozinho no celular. */
  /* 264 e não 240: com 240 "Despesas" ficava a 4 px da borda do botão
     (pedido do Gerente, 14/12). Cada botão tem agora 12 px de folga. */
  tabsAutoWidth: {
    width: 264,
  },
  /* "Ano a Ano / Mês a Mês / Período" tem rótulos mais longos que
     "Despesas/Renda/Geral" — precisa de mais espaço que `tabsAutoWidth`
     pra não repetir o mesmo colapso de largura que já aconteceu ali. */
  granularityAutoWidth: {
    width: 300,
  },
  periodoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  periodoField: {
    flex: 1,
    backgroundColor: theme.paper,
    borderWidth: 1,
    borderColor: theme.rule,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: spacing.fio,
  },
  periodoFieldLabel: {
    color: theme.inkFaint,
    fontSize: type.legenda, letterSpacing: tracking.pequeno,
    lineHeight: lh(type.legenda, 'apoio'), fontFamily: fonts.light },
  periodoFieldValue: {
    color: theme.ink,
    fontSize: type.apoio, letterSpacing: tracking.rotulo,
    lineHeight: lh(type.apoio, 'apoio'), fontFamily: fonts.regular },
  summaryCard: {
    backgroundColor: theme.paperRaised,
    borderRadius: cardTokens.radius,
    borderWidth: cardTokens.borderWidth,
    borderColor: theme.rule,
    padding: cardTokens.padding,
    gap: spacing.xs,
  },
  summaryLabel: {
    color: theme.inkFaint,
    fontSize: type.nota, letterSpacing: tracking.rotulo,
    lineHeight: lh(type.nota, 'apoio'), fontFamily: fonts.light },
  summaryValue: {
    color: theme.ink,
    fontSize: type.cabecalho, letterSpacing: tracking.titulo,
    lineHeight: lh(type.cabecalho, 'titulo'), fontFamily: fonts.regular },
  /* Mesma altura de linha do valor, para o cartão não mudar de tamanho quando
     o número chega. */
  summaryPendente: {
    lineHeight: lh(type.cabecalho, 'titulo'),
  },
  donutCard: {
    backgroundColor: theme.paperRaised,
    borderRadius: cardTokens.radius,
    borderWidth: cardTokens.borderWidth,
    borderColor: theme.rule,
    padding: cardTokens.padding,
    paddingVertical: spacing.xl,
    gap: spacing.lg,
    alignItems: 'center',
  },
  donutTitle: {
    alignSelf: 'flex-start',
    color: theme.ink,
    fontSize: type.corpo, letterSpacing: tracking.corpo,
    lineHeight: lh(type.corpo, 'corpo'), fontFamily: fonts.regular },
  donutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    width: '100%',
  },
  /* O par donut+legenda forma um bloco só, centralizado dentro do card, em
     vez de esticado ponta a ponta — num card com mais de 1000px de largura
     (web média/ampla), "space-between" empurrava a legenda pro canto
     direito e deixava um vão vazio enorme no meio. Só entra a partir de
     `medio`: no celular (sempre `compacto`) a legenda já precisa de toda a
     largura disponível, e um teto aqui era o que cortava "Salário" em
     "Salár…". */
  /* 580 = donut (280 no amplo) + gap (20) + legenda (280).
   *
   * A legenda precisa de 280 porque cada linha carrega quatro coisas: ponto
   * de cor (6), nome da categoria (~110 para caber "Alimentação" inteiro),
   * porcentagem (44) e valor em reais (~85), mais os vãos. O teto anterior
   * era 460, herdado de quando o donut media 220 e a legenda não tinha coluna
   * de porcentagem — com o donut em 280 sobravam 160, o nome ficava com uns
   * 60px e virava "Morad…", "Alime…". O `maxWidth` de `legendColLargo` nunca
   * chegava a valer, porque o teto da LINHA apertava antes dele. */
  donutRowLargo: {
    gap: spacing.xl,
    maxWidth: 580,
    alignSelf: 'center',
  },
  /* No celular donut e legenda empilham. Lado a lado, o donut de 150 mais o
     respiro deixavam a legenda com ~164px numa tela de 390 — o mesmo nome
     cortado do desktop, e sem teto nenhum pra culpar. Empilhado, a legenda
     usa a largura inteira do card. */
  donutRowCompacta: {
    flexDirection: 'column',
    gap: spacing.lg,
  },
  legendCol: {
    flex: 1,
    gap: spacing.sm,
  },
  legendColLargo: {
    maxWidth: 280,
  },
  /* Empilhada, a legenda precisa vencer o `alignItems:'center'` do
     `donutRow`, que senão a encolheria até a largura do conteúdo e deixaria
     as linhas desalinhadas entre si. */
  legendColCompacta: {
    alignSelf: 'stretch',
    /* Na web, `flex: 0` sozinho vira base 0% e a lista fica sem altura: o fim
       dela passava por baixo de "Exportar relatório". O `flex: 0` continua para
       anular o `flex: 1` do `legendCol` no Android. */
    flex: 0,
    flexGrow: 0,
    flexShrink: 0,
    flexBasis: 'auto',
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.icone,
  },
  legendDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  legendName: {
    flex: 1,
    color: theme.ink,
    fontSize: type.nota, letterSpacing: tracking.rotulo,
    lineHeight: lh(type.nota, 'corpo'), fontFamily: fonts.regular },
  /* `minWidth` + `flexShrink: 0`, nunca `width` fixo.
   *
   * Uma primeira versão desta coluna usava `width: 34`. Não cabia: em
   * `type.nota` a Neue Machina escreve "61%" em ~38px, e o texto quebrava
   * dentro da caixa — o número ficava numa linha e o "%" na de baixo, que na
   * tela lia como se os caracteres da porcentagem estivessem espaçados.
   *
   * A Neue Machina também não tem conjunto de algarismos tabulares: aplicar
   * `font-variant-numeric: tabular-nums` nela não muda largura nenhuma
   * (medido no navegador). Então o alinhamento da coluna vem do `minWidth` e
   * do `textAlign`, não do recurso da fonte. Isso vale para toda coluna de
   * número deste app. */
  legendPct: {
    fontVariant: ['tabular-nums'],
    minWidth: 44,
    flexShrink: 0,
    textAlign: 'right',
    color: theme.inkSoft,
    fontSize: type.nota, letterSpacing: tracking.rotulo,
    lineHeight: lh(type.nota, 'corpo'),
    fontFamily: fonts.regular,
  },
  legendVal: {
    fontVariant: ['tabular-nums'],
    textAlign: 'right',
    color: theme.inkFaint,
    fontSize: type.nota, letterSpacing: tracking.rotulo,
    lineHeight: lh(type.nota, 'corpo'), fontFamily: fonts.light },
});
