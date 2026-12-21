import IconeGrana from '@/components/IconeGrana';
import SuperficieVidro from '@/components/SuperficieVidro';
import { apurarGastosCategoria } from '@/lib/gastos-categoria';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { depoisDoQuadro } from '@/lib/depois-do-quadro';
import { manterSeIgual } from '@/lib/mesmo-valor';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import SafeAreaView from '@/components/SafeAreaViewComFaixa';
import { useTabBarInset } from '@/lib/tab-bar';
import { useBreakpoint, useReguas } from '@/lib/breakpoints';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  fetchBills,
  fetchCardInvoicePayments,
  fetchDiasDeAtividade,
  fetchCreditCards,
  fetchBudgets,
  fetchConquistas,
  fetchGamificationHistoricalSummary,
  fetchTransactions,
  registrarConquistas,
} from '@/lib/data';
import { conquistasNovas, diasComRegistro, getGamificationState, type Badge, type BadgeCategory, type GamificationState } from '@/lib/gamification';
import { fetchGoals } from '@/lib/goals';
import { formatBRL } from '@/lib/format';
import { diasParaOLembrete } from '@/lib/lembrete-habito-dias';
import { semViuva } from '@/lib/sem-viuva';
import DesafiosPadraoGastos from '@/components/DesafiosPadraoGastos';
import { calcularPadraoDeGastos, type PadraoDeGastos } from '@/lib/desafios-padrao-gastos';
import DesafiosCalendario from '@/components/DesafiosCalendario';
import HojeNoSeuMes from '@/components/HojeNoSeuMes';
import { hapticTap } from '@/lib/haptics';
import { fonts, radius, spacing, theme, screenRhythm, card as cardTokens, type, lh, touchTarget, tracking } from '@/lib/theme';
import { useDemo } from '@/lib/demo-context';
import { DEMO_BILLS, DEMO_BUDGETS, DEMO_GOALS, DEMO_CREDIT_CARDS, DEMO_TRANSACTIONS } from '@/lib/demo-data';
import BadgeCard from '@/components/BadgeCard';
import FaixaOffline, { useRecarregarAoChegarDadoNovo } from '@/components/FaixaOffline';
import SegmentedTabs from '@/components/SegmentedTabs';
import AppPressable from '@/components/AppPressable';
import ConquistaDesbloqueada from '@/components/ConquistaDesbloqueada';
import ScreenHeader from '@/components/ScreenHeader';
import HeaderAction from '@/components/HeaderAction';
import PrivacyValue from '@/components/PrivacyValue';
import { useFlags } from '@/lib/feature-flags';
import { usePrivacy } from '@/lib/privacy-context';
import type { Bill, Transaction, Goal, CreditCard } from '@/lib/types';

type FilterType = 'all' | 'unlocked' | 'locked';

const ItemMural = memo(function ItemMural({ badge, largura }: { badge: Badge; largura: `${number}%` }) {
  return (
    <View style={[styles.badgeWrapper, { width: largura }]}>
      <BadgeCard badge={badge} />
    </View>
  );
});

export default function DesafiosScreen() {
  const { ligado, flag } = useFlags();
  const { paddingConteudo, total: alturaDaBarra } = useTabBarInset();
  const rolagemRef = useRef<ScrollView>(null);
  const rolagemY = useRef(0);
  /* O painel do dia abre abaixo da grade, que pode ficar atrás da barra de abas:
     sem isso o toque pareceria não fazer nada. Rola só o necessário; já visível,
     não rola; mais alto que a área, para com o topo logo abaixo do cabeçalho. */
  const garantirPainelVisivel = useCallback((painel: View) => {
    rolagemRef.current?.getNativeScrollRef()?.measureInWindow((_x: number, topoJanela: number, _l: number, alturaArea: number) => painel.measureInWindow((_px: number, y: number, _pl: number, altura: number) => {
      const topo = topoJanela;
      const fundo = topoJanela + alturaArea - alturaDaBarra;
      let delta = 0;
      if (altura > fundo - topo) delta = y - topo;
      else if (y + altura > fundo) delta = y + altura - fundo + spacing.md + cardTokens.padding;
      else if (y < topo) delta = y - topo;
      if (Math.abs(delta) > 1) rolagemRef.current?.scrollTo({ y: Math.max(0, rolagemY.current + delta), animated: true });
    }));
  }, [alturaDaBarra]);
  const { isDemoMode } = useDemo();
  const { hidden, toggle: togglePrivacy } = usePrivacy();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [state, setState] = useState<GamificationState | null>(null);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [acoes, setAcoes] = useState<{ bills: Bill[]; cards: CreditCard[]; tx: Transaction[] }>({ bills: [], cards: [], tx: [] });
  const [padrao, setPadrao] = useState<PadraoDeGastos | null>(null);
  const [dias, setDias] = useState<ReadonlySet<string>>(new Set());
  const [detalhes, setDetalhes] = useState(false);
  const [filter, setFilter] = useState<FilterType>('all');
  const [conquistaNova, setConquistaNova] = useState<Badge | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [muralPronto, setMuralPronto] = useState(false);
  useEffect(() => depoisDoQuadro(() => setMuralPronto(true)), []);
  const temDados = useRef(false);
  const fallbackCache = useRef<{ transactions: Transaction[]; bills: Bill[] } | null>(null);

  const loadData = useCallback(async () => {
    const hojeDoConsumo = new Date();
    const inicioConsumo = `${hojeDoConsumo.getFullYear()}-${String(hojeDoConsumo.getMonth() + 1).padStart(2, '0')}-01`;
    const fimConsumo = `${inicioConsumo.slice(0, 8)}${new Date(hojeDoConsumo.getFullYear(), hojeDoConsumo.getMonth() + 1, 0).getDate()}`;
    if (isDemoMode) {
      const diasDemo = diasComRegistro(DEMO_TRANSACTIONS);
      const gState = getGamificationState(DEMO_TRANSACTIONS, DEMO_BILLS, DEMO_BUDGETS, undefined, undefined, { dias: diasDemo, consumoCategorias: apurarGastosCategoria(DEMO_TRANSACTIONS, { inicio: inicioConsumo, fim: fimConsumo }) });
      setDias(diasDemo);
      setPadrao(calcularPadraoDeGastos(DEMO_TRANSACTIONS, new Date().getFullYear(), new Date().getMonth()));
      setState(gState);
      setGoals(DEMO_GOALS);
      setAcoes({ bills: DEMO_BILLS, cards: DEMO_CREDIT_CARDS, tx: DEMO_TRANSACTIONS });
      setLoadError(null);
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      const [tx, b, bg, historical, conquistadas, metas, cartoes, diasCarregados, pagamentos] = await Promise.all([
        fetchTransactions({ sinceDays: 45 }),
        /* TODAS as contas, não só as pendentes: "Contas acompanhadas" mede as
           PAGAS sobre o total. Só com as pendentes o fator nunca via uma conta
           paga — com tudo pago dizia "Nenhuma conta cadastrada", e com 2 de 3
           pagas dava 0 pontos. O caminho alternativo abaixo já buscava todas. */
        fetchBills(),
        fetchBudgets(),
        fetchGamificationHistoricalSummary().catch(() => null),
        fetchConquistas(),
        fetchGoals(),
        fetchCreditCards(),
        /* A1 (QA, 23/11/2026): consulta invalidada é corrida benigna, não falha.
           Repete o que vale repetir e devolve null quando a carga foi descartada. */
        diasParaOLembrete(fetchDiasDeAtividade, undefined, (mensagem) => console.warn('[desafios]', mensagem)),
        fetchCardInvoicePayments(),
      ]);
      if (!diasCarregados) {
        /* Descartada: fica o que já estava na tela. Sem nada na tela, o recibo
           é o pedido para atualizar, como numa falha (regra 9). */
        if (!temDados.current) setLoadError('Não foi possível atualizar seus desafios.');
        setLoading(false);
        setRefreshing(false);
        return;
      }
      /* Mesmos dados na volta à aba: a tela não desenha de novo (21/12/2026). */
      setDias(manterSeIgual<ReadonlySet<string>>(diasCarregados));
      const idsDePagamento = new Set(pagamentos.flatMap(p => [p.paid_transaction_id, ...(p.extra_transaction_ids ?? [])].filter((id): id is string => !!id)));
      let gState: GamificationState;
      if (historical) {
        gState = getGamificationState(tx, b, bg, historical, conquistadas, { dias: diasCarregados, consumoCategorias: apurarGastosCategoria(tx, { inicio: inicioConsumo, fim: fimConsumo, idsPagamentos: idsDePagamento }) });
      } else {
        // Compatibilidade temporária com bancos ainda sem a função nova.
        let fallback = fallbackCache.current;
        if (!fallback) {
          const [allTx, allBills] = await Promise.all([fetchTransactions(), fetchBills()]);
          fallback = { transactions: allTx, bills: allBills };
          fallbackCache.current = fallback;
        }
        gState = getGamificationState(fallback.transactions, fallback.bills, bg, undefined, conquistadas, { dias: diasCarregados, consumoCategorias: apurarGastosCategoria(tx, { inicio: inicioConsumo, fim: fimConsumo, idsPagamentos: idsDePagamento }) });
      }
      setState(manterSeIgual<GamificationState | null>(gState));
      temDados.current = true;
      setGoals(manterSeIgual(metas));
      setAcoes(manterSeIgual({ bills: b, cards: cartoes, tx }));
      const hoje = new Date();
      setPadrao(manterSeIgual<PadraoDeGastos | null>(calcularPadraoDeGastos(tx, hoje.getFullYear(), hoje.getMonth(), hoje, { idsDePagamento })));
      setLoadError(null);

      /* O desbloqueio vira evento gravado, e ganha um momento.
         Antes não havia nenhum: a medalha simplesmente passava a aparecer
         acesa se a pessoa voltasse a esta aba e reparasse. Esforço sem
         entrega não reforça hábito nenhum. */
      const novas = conquistasNovas(gState.badges, conquistadas);
      if (novas.length > 0) {
        registrarConquistas(novas.map((b) => b.id)).catch((erro) => {
          console.error('[desafios] registro de conquista falhou', erro);
          setLoadError('Não foi possível guardar sua conquista. Tente atualizar novamente.');
        });
        setConquistaNova(novas[0]);
      }
    } catch (erro) {
      console.error('[desafios] carga principal falhou', erro);
      setLoadError('Não foi possível atualizar seus desafios.');
    }

    setLoading(false);
    setRefreshing(false);
  }, [isDemoMode]);

  useRecarregarAoChegarDadoNovo(() => { void loadData(); });
  /* A carga começa depois do primeiro quadro: a aba aparece antes (21/12/2026). */
  useFocusEffect(
    useCallback(() => depoisDoQuadro(() => { loadData(); }), [loadData])
  );

  /* Mantenha os hooks antes do retorno de carregamento. */
  /* Uma coluna no celular preserva os nomes das conquistas com fonte ampliada. */
  const { ehAmplo, ehMedio } = useBreakpoint();
  /* Web larga: corpo em coluna de leitura (a semana e o calendário espalhavam
     7 pontos por 1176 px). */
  const reguas = useReguas();
  const larguraBadge = ehAmplo ? '23.5%' : ehMedio ? '32%' : '100%';

  const filteredBadges = useMemo(
    () =>
      (state?.badges ?? []).filter((b) => {
        if (filter === 'unlocked') return b.unlocked;
        if (filter === 'locked') return !b.unlocked;
        return true;
      }),
    [state?.badges, filter]
  );

  /* Desafios desligado troca a tela inteira pelo aviso, em vez de esconder a
     aba: a aba é navegação, e sumir com ela no meio de uma sessão moveria o
     resto da barra debaixo do dedo de quem já sabe onde as coisas ficam. */
  if (!ligado('desafios')) {
    const f = flag('desafios');
    return (
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.screen}>
        <View style={styles.center}>
          <Text style={styles.emptyTitulo}>{f?.titulo ?? 'Desafios indisponíveis'}</Text>
          <Text style={styles.emptyTexto}>
            {f?.mensagem ?? 'Esta seção está passando por instabilidade e voltará em breve.'}
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  if (loading || !state) {
    /* Mesmas bordas seguras da tela pronta: como `View` puro, o indicador
       aparecia sob a barra de status até os dados chegarem — a única tela do
       app cujo carregamento saía da área segura. */
    return (
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.screen}>
        <ScreenHeader
          eyebrow="Todas as carteiras"
          title="Desafios"
          right={
            <>
              <HeaderAction
                icon={hidden ? 'eye-off-outline' : 'eye-outline'}
                onPress={togglePrivacy}
                accessibilityLabel={hidden ? 'Mostrar valores' : 'Ocultar valores'}
              />

            </>
          }
        />
        <FaixaOffline estilo={[reguas.leitura, { marginTop: spacing.sm }]} />
        <View style={[styles.loadingCardWrap, reguas.leitura]}>
          <View style={styles.loadingCard}>
            {loading && <ActivityIndicator color={theme.ink} />}
            <Text style={styles.loadingTitle}>{loadError ?? 'Carregando seus desafios…'}</Text>
            <Text style={styles.loadingText}>
              {loadError ? 'Seus dados continuam protegidos. Tente atualizar novamente.' : 'Calculando seu ritmo, score e conquistas.'}
            </Text>
            {loadError && (
              <AppPressable
                style={styles.retryButton}
                onPress={() => {
                  setLoading(true);
                  void loadData();
                }}
              >
                <Text style={styles.retryButtonText}>Tentar novamente</Text>
              </AppPressable>
            )}
          </View>
        </View>

      </SafeAreaView>
    );
  }

  const metasConcluidas = goals.filter(g => Number(g.current_amount) >= Number(g.target_amount)).length;
  const totalGuardado = goals.reduce((s, g) => s + Number(g.current_amount), 0);
  const {
    streak,
    score,
    factors,
    weekActivity,
    unlockedBadgesCount,
    indicadores,
    totalBadgesCount,
  } = state;


  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.screen}>
      <ScreenHeader
        eyebrow="Todas as carteiras"
        title="Desafios"
        right={
          <>
            <HeaderAction
              icon={hidden ? 'eye-off-outline' : 'eye-outline'}
              onPress={togglePrivacy}
              accessibilityLabel={hidden ? 'Mostrar valores' : 'Ocultar valores'}
            />

          </>
        }
      />
      <FaixaOffline estilo={[reguas.leitura, { marginTop: spacing.sm }]} />



      <ScrollView
        ref={rolagemRef}
        onScroll={(e) => { rolagemY.current = e.nativeEvent.contentOffset.y; }}
        scrollEventThrottle={16}
        style={styles.scroll}
        contentContainerStyle={[styles.content, reguas.leitura, { paddingBottom: paddingConteudo }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadData();
            }}
            tintColor={theme.ink}
          />
        }
      >
        {/* O reconhecimento vem ANTES do painel de números: quem acabou de
            conquistar algo precisa ver isso primeiro, não o Score. */}
        {conquistaNova && (
          <ConquistaDesbloqueada
            titulo={semViuva(conquistaNova.title)}
            descricao={semViuva(conquistaNova.description)}
            onFechar={() => setConquistaNova(null)}
          />
        )}

        {loadError && <Text accessibilityRole="alert" style={styles.factorDesc}>{semViuva(loadError)}</Text>}
        <HojeNoSeuMes bills={acoes.bills} cards={acoes.cards} goals={ligado('cofrinhos') ? goals : []} tx={acoes.tx} />
        <SuperficieVidro semPadding variante="cartao" style={styles.heroCard}>
          <View style={styles.heroTop}>
            <View style={styles.scoreCircle}>
              <Text numberOfLines={1} style={styles.scorePoints}>{score}</Text>
              <Text numberOfLines={1} style={styles.scorePointsLabel}>{'de\u00A01000'}</Text>
            </View>
            <View style={styles.heroInfo}>
              <Text style={styles.masteryTitle}>{semViuva('Score de hábito')}</Text>
              <Text style={styles.masteryDesc}>{semViuva('Seu ritmo de registro e acompanhamento no aplicativo.')}</Text>
            </View>
          </View>
          <View accessible accessibilityRole="progressbar" accessibilityLabel="Score de hábito" accessibilityValue={{ min: 0, max: 1000, now: score }} style={styles.progressBarBg}>
            <View style={[styles.progressBarFill, { width: `${score / 10}%` }]} />
          </View>
        </SuperficieVidro>

        <DesafiosCalendario dias={dias} weekActivity={weekActivity} streak={streak} demo={isDemoMode} aoPainelMudar={garantirPainelVisivel} />

        <SuperficieVidro semPadding variante="cartao" style={styles.card}>
          <Text style={styles.cardTitle}>{semViuva('Suas metas')}</Text>
          <Text style={styles.factorLabel}>{semViuva(`${metasConcluidas} ${metasConcluidas === 1 ? 'meta concluída' : 'metas concluídas'}`)}</Text>
          <PrivacyValue><Text style={styles.scoreTotalLabel}>{formatBRL(totalGuardado)} guardados</Text></PrivacyValue>
        </SuperficieVidro>

        <DesafiosPadraoGastos padrao={padrao} />

        <AppPressable accessibilityRole="button" accessibilityState={{ expanded: detalhes }} onPress={() => setDetalhes(v => !v)} style={styles.detailsButton}>
          <Text style={styles.detailsButtonText}>{semViuva(detalhes ? 'Ocultar detalhes' : 'Ver detalhes')}</Text>
        </AppPressable>
        {detalhes && <>
        {/* Fatores do Score */}
        <SuperficieVidro semPadding variante="cartao" style={styles.card}>
          <View style={styles.cardHeadRow}>
            <View style={styles.titleWithIcon}>
              <IconeGrana nome="grafico" tamanho={17} cor={theme.accent2} />
              <Text style={styles.cardTitle}>{semViuva('Composição do Score')}</Text>
            </View>
            <Text style={styles.scoreTotalLabel}>{score}/1000 pts</Text>
          </View>

          <View style={styles.factorsList}>
            {factors.map((f, i) => (
              <View key={i} style={styles.factorItem}>
                <View style={styles.factorTop}>
                  <Text style={styles.factorLabel}>{semViuva(f.label)}</Text>
                  <Text style={styles.factorPoints}>{`${f.points}/${f.maxPoints} pts`}</Text>
                </View>
                <View style={styles.factorBarBg}>
                  <View
                    style={[
                      styles.factorBarFill,
                      {
                        width: `${Math.round((f.points / f.maxPoints) * 100)}%`,
                        backgroundColor:
                          f.status === 'positive' ? theme.up : f.status === 'neutral' ? theme.accent2 : theme.down,
                      },
                    ]}
                  />
                </View>
                <Text style={styles.factorDesc}>{semViuva(f.description)}</Text>
              </View>
            ))}
          </View>
        </SuperficieVidro>

        {/* Retrato do mês — informação, não nota.
            Superávit, tetos e vencimentos moravam DENTRO do Score e o
            transformavam num julgamento sobre a vida financeira da pessoa. Um
            mês apertado derrubava a nota de quem mais precisa do app, e
            definir um teto e estourá-lo custava mais pontos do que nunca ter
            definido nenhum. Continuam visíveis, porque são informação útil, e
            sem pontuação, porque mês apertado não é falha de hábito. */}
        {indicadores.length > 0 && (
          <SuperficieVidro semPadding variante="cartao" style={styles.card}>
            <View style={styles.cardHeadRow}>
              <View style={styles.titleWithIcon}>
                <IconeGrana nome="ver" tamanho={17} cor={theme.accent2} />
                <Text style={styles.cardTitle}>{semViuva('Retrato do mês')}</Text>
              </View>
            </View>
            <View style={styles.factorsList}>
              {indicadores.map((ind, i) => (
                <View key={i} style={styles.indicadorItem}>
                  <View style={styles.factorTop}>
                    <Text style={styles.factorLabel}>{semViuva(ind.label)}</Text>
                    <PrivacyValue>
                      <Text
                        style={[
                          styles.indicadorValor,
                          ind.tom === 'alta' && { color: theme.up },
                          ind.tom === 'baixa' && { color: theme.down },
                        ]}
                      >
                        {ind.valor}
                      </Text>
                    </PrivacyValue>
                  </View>
                  <Text style={styles.factorDesc}>{semViuva(ind.descricao)}</Text>
                </View>
              ))}
            </View>
          </SuperficieVidro>
        )}

        </>}

        {/* Mural de Conquistas */}
        <SuperficieVidro semPadding variante="cartao" style={styles.card}>
          <View style={styles.cardHeadRow}>
            <View style={styles.titleWithIcon}>
              <IconeGrana nome="trofeu" tamanho={17} cor={theme.accent2} />
              <Text style={styles.cardTitle}>{semViuva('Mural de conquistas')}</Text>
            </View>
            <Text style={styles.badgeRatioText}>{`${unlockedBadgesCount} de ${totalBadgesCount}`}</Text>
          </View>

          <View style={{ marginBottom: spacing.sm }}>
            <SegmentedTabs
              options={[
                { key: 'all', label: `Todas (${totalBadgesCount})` },
                { key: 'unlocked', label: `Obtidas (${unlockedBadgesCount})` },
                { key: 'locked', label: `Pendentes (${totalBadgesCount - unlockedBadgesCount})` },
              ]}
              value={filter}
              onChange={(v) => {
                hapticTap();
                setFilter(v as FilterType);
              }}
            />
          </View>

          {muralPronto && (
            <View style={styles.badgesGrid}>
              {filteredBadges.map((b) => (
                <ItemMural key={b.id} badge={b} largura={larguraBadge} />
              ))}
            </View>
          )}
        </SuperficieVidro>

      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  emptyTitulo: {
    color: theme.ink,
    fontSize: type.titulo, letterSpacing: tracking.titulo,
    lineHeight: lh(type.titulo, 'titulo'),
    fontFamily: fonts.light,
    textAlign: 'center',
    marginBottom: spacing.sm,
  },
  emptyTexto: {
    color: theme.inkSoft,
    fontSize: type.apoio, letterSpacing: tracking.rotulo,
    lineHeight: lh(type.apoio, 'corpo'),
    fontFamily: fonts.light,
    textAlign: 'center',
    maxWidth: 420,
  },
  screen: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.paper },
  loadingCardWrap: { paddingHorizontal: screenRhythm.padding },
  loadingCard: {
    alignSelf: 'center',
    marginTop: spacing.xl,
    padding: cardTokens.padding,
    borderRadius: cardTokens.radius,
    borderWidth: cardTokens.borderWidth,
    borderColor: theme.rule,
    backgroundColor: theme.paperRaised,
    alignItems: 'center',
    gap: spacing.sm,
  },
  loadingTitle: { color: theme.ink, fontSize: type.corpo, letterSpacing: tracking.corpo, lineHeight: lh(type.corpo, 'corpo'), fontFamily: fonts.regular, textAlign: 'center' },
  loadingText: { color: theme.inkFaint, fontSize: type.nota, letterSpacing: tracking.rotulo, lineHeight: lh(type.nota, 'corpo'), fontFamily: fonts.light, textAlign: 'center' },
  retryButton: { minHeight: touchTarget, justifyContent: 'center', marginTop: spacing.xs, borderRadius: radius.md, backgroundColor: theme.ink, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  retryButtonText: { color: theme.paper, fontSize: type.corpo, letterSpacing: tracking.corpo, fontFamily: fonts.regular },
  detailsButton: { minHeight: touchTarget, alignItems: 'center', justifyContent: 'center', borderWidth: cardTokens.borderWidth, borderColor: theme.rule, borderRadius: radius.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  detailsButtonText: { color: theme.inkSoft, fontSize: type.corpo, letterSpacing: tracking.corpo, lineHeight: lh(type.corpo, 'corpo'), fontFamily: fonts.light, textAlign: 'center' },
  scroll: { flex: 1 },
  content: { padding: screenRhythm.padding, gap: screenRhythm.gap },
  heroCard: {
    backgroundColor: theme.paperRaised,
    borderRadius: cardTokens.radius,
    padding: cardTokens.padding,
    borderWidth: cardTokens.borderWidth,
    borderColor: 'rgba(174,255,227,0.25)',
    gap: spacing.md,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  /* O círculo cresce com o texto: largura pelo conteúdo mais o respiro de
     12 dp de cada lado, altura igual à largura (aspectRatio). Com 80 fixos,
     "de 1000" encostava no anel e "1000" a 130% não cabia (pedido do
     Gabriel, 20/12/2026). */
  scoreCircle: {
    minWidth: 80,
    aspectRatio: 1,
    paddingHorizontal: spacing.md,
    flexShrink: 0,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(174,255,227,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: theme.accent2,
  },
  scorePoints: {
    fontFamily: fonts.regular,
    fontSize: type.destaque, letterSpacing: tracking.titulo,
    lineHeight: lh(type.destaque, 'valor'),
    color: theme.accent2,
  },
  scorePointsLabel: {
    fontFamily: fonts.regular,
    fontSize: type.micro, letterSpacing: tracking.pequeno,
    lineHeight: lh(type.micro, 'apoio'),
    color: theme.inkSoft,
  },
  heroInfo: { flex: 1, gap: spacing.fio },
  masteryTitle: {
    fontFamily: fonts.regular,
    fontSize: type.titulo, letterSpacing: tracking.titulo,
    lineHeight: lh(type.titulo, 'titulo'),
    color: theme.ink,
  },
  masteryDesc: {
    fontFamily: fonts.regular,
    fontSize: type.legenda, letterSpacing: tracking.pequeno,
    color: theme.inkFaint,
    /* Era `15` fixo. `type` é Platform.select — `legenda` vale 12 no Android e
       14 na web —, então o pixel cravado dava 1,25× num lugar e 1,07× no
       outro, com as linhas quase se encostando. O `lh()` existe pra
       entrelinha seguir o corpo em cada plataforma. */
    lineHeight: lh(type.legenda, 'apoio'),
  },
  progressBarBg: {
    height: 6,
    backgroundColor: theme.superficieInativa,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: theme.accent2,
    borderRadius: radius.pill,
  },
  card: {
    backgroundColor: theme.paperRaised,
    borderRadius: cardTokens.radius,
    padding: cardTokens.padding,
    borderWidth: cardTokens.borderWidth,
    borderColor: theme.rule,
    gap: spacing.md,
  },
  /* `flexWrap` + `flexShrink` no título: "Composição do seu Score" + ícone
     colidia com "210/1000 pts" quando os dois juntos não cabiam numa linha
     só — nenhum dos dois lados podia ceder espaço nem quebrar. Achado num
     print da landing que mostrava o card real do app. */
  cardHeadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    rowGap: spacing.sm,
    columnGap: spacing.sm,
  },
  titleWithIcon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.icone,
    flexShrink: 1,
  },
  indicadorItem: { gap: spacing.fio },
  indicadorValor: { color: theme.ink, fontSize: type.apoio, letterSpacing: tracking.rotulo,
  lineHeight: lh(type.apoio, 'valor'), fontFamily: fonts.regular, fontVariant: ['tabular-nums'] },
  cardTitle: {
    fontFamily: fonts.regular,
    fontSize: type.corpo, letterSpacing: tracking.corpo,
    lineHeight: lh(type.corpo, 'corpo'),
    color: theme.ink,
    flexShrink: 1,
  },
  scoreTotalLabel: {
    fontFamily: fonts.regular,
    fontSize: type.nota, letterSpacing: tracking.rotulo,
    lineHeight: lh(type.nota, 'valor'),
    color: theme.accent2,
  },
  badgeRatioText: {
    fontFamily: fonts.regular,
    fontSize: type.legenda, letterSpacing: tracking.pequeno,
    lineHeight: lh(type.legenda, 'apoio'),
    color: theme.inkSoft,
  },
  factorsList: { gap: spacing.md },
  factorItem: { gap: 3 },
  /* Mesma causa do `cardHeadRow`: rótulos como "Sequência de registros" ou
     "Contas acompanhadas" são mais longos que "Composição do seu Score" e
     colidiam com "XXX/1000 pts" do mesmo jeito quando não cabiam juntos. */
  factorTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    rowGap: 2,
  },
  factorLabel: {
    fontFamily: fonts.regular,
    fontSize: type.nota, letterSpacing: tracking.rotulo,
    lineHeight: lh(type.nota, 'apoio'),
    color: theme.ink,
    flexShrink: 1,
  },
  factorPoints: {
    fontFamily: fonts.regular,
    fontSize: type.legenda, letterSpacing: tracking.pequeno,
    lineHeight: lh(type.legenda, 'apoio'),
    color: theme.inkSoft,
  },
  factorBarBg: {
    height: 4,
    backgroundColor: theme.superficieInativa,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  factorBarFill: {
    height: '100%',
    borderRadius: radius.pill,
  },
  factorDesc: {
    fontFamily: fonts.regular,
    fontSize: type.micro, letterSpacing: tracking.pequeno,
    lineHeight: lh(type.micro, 'corpo'),
    color: theme.inkFaint,
  },
  badgesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  /* `width` vem do componente (larguraBadge), não daqui: depende da classe de
     janela. `flexGrow` mantém a última fileira preenchendo a linha. */
  badgeWrapper: {
    flexGrow: 1,
  },
});
