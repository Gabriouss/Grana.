import { Animated as FabAnimado } from 'react-native';
import { useFabRolagem } from '@/lib/useFabRolagem';
import ProgressoAnimado from '@/components/ProgressoAnimado';
import EntradaRosca from '@/components/EntradaRosca';
import EstadoLancamento from '@/components/EstadoLancamento';
import IconeCategoria from '@/components/IconeCategoria';
import IconeGrana from '@/components/IconeGrana';
import SuperficieVidro from '@/components/SuperficieVidro';
import { categoriaDaFatia } from '@/lib/chart-colors';
import CategoriasContexto from '@/components/CategoriasContexto';
import { consumirAvisoCategorias } from '@/lib/categorias-aviso';
import { semViuva } from '@/lib/sem-viuva';
import { useCategorias, useVisaoCategorias } from '@/lib/use-categorias';
import { categoriasDaVisao } from '@/lib/categorias-cliente';
import { abrirCategoria as abrirCategoriaNaAba } from '@/lib/abrir-categoria';
import { linhaDoTeto } from '@/lib/gastos-categoria';
import { fetchDiasDeAtividade } from '@/lib/data';
import { movimentarCofrinhoLocal, type OrigemCofrinho } from '@/lib/cofrinho-origem';
import { boletoAtrasado, boletosDaSemana } from '../../lib/boletos-da-semana';
import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactElement, type Ref } from 'react';
import { Redirect, useFocusEffect, useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import {
  ActivityIndicator,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
/* `expo-image` no lugar do `Image` do React Native: o avatar do cabeçalho vem
   de URL remota e era decodificado em tamanho cheio pra ser exibido a 44px,
   sem cache em disco no Android, a cada montagem da tela. */
import { Image } from 'expo-image';
import AppModal from '@/components/AppModal';
import FaixaOffline, { useRecarregarAoChegarDadoNovo } from '@/components/FaixaOffline';
import FaixaAssinatura from '@/components/FaixaAssinatura';
import LancamentosEmRevisao from '@/components/LancamentosEmRevisao';
import AvisosAConferir from '@/components/AvisosAConferir';
import type { DestinoRevisaoVoz } from '@/lib/avisos-banco/caixa-voz';
import { useAvisosNaFrente } from '@/lib/avisos-banco/conferencia-aberta';
import AtalhoDeAvisos from '@/components/AtalhoDeAvisos';
import { versaoDosLancamentos } from '@/lib/lancamentos-alterados';
import { Alert } from '@/lib/alerta';
import { mensagemErro } from '@/lib/erros';
import { ROTA_INICIO } from '@/lib/rota-inicio';
import SafeAreaView from '@/components/SafeAreaViewComFaixa';
import { useTabBarInset } from '@/lib/tab-bar';
import { supabase } from '@/lib/supabase';
import Ionicons from '@expo/vector-icons/Ionicons';
import { enfileirarPendente, isLikelyNetworkError, novoIdLocal, salvarOuGuardarNoAparelho } from '@/lib/offline-cache';
import { addBill, deleteBudget, deleteInstallmentPurchase, deleteTransaction, encerrarSerieAPartirDe, fetchBills, fetchBudgets, fetchCardInvoicePayments, fetchCategories, fetchCreditCards, fetchTransactions, updateTransaction, upsertBudget } from '@/lib/data';
import { confirmarExclusaoDeLancamento, conferirContaPaga } from '@/lib/excluir-lancamento';
import { carregarLayoutHomeEmEtapas, layoutDoPreset, layoutPadrao, modeloDoLayout, salvarLayoutHome, salvarModeloWeb, type HomeBlockConfig, type HomePreset } from '@/lib/home-layout';
import { createGoal, deleteGoal, depositToGoal, fetchGamification, fetchGoals, updateGoal } from '@/lib/goals';
import { calcularSafeToSpend, projetarComprometimentoFuturo, sugerirEvolucaoArquetipo } from '@/lib/projections';
import { carteiraPrincipalDaSobra, carteiraRecebeSobra, sobraLancadaNoMes, sobraParaOLivre } from '@/lib/sobra-do-mes';
import { useSobraDoMes } from '@/lib/use-sobra-do-mes';
import { useRetratoDoLivre } from '@/lib/retrato-livre';
import { sugerirSobraDoMesAnterior } from '@/lib/safe-to-spend';
import { notificarDadosDosWidgetsAlterados } from '@/lib/widgets-home-events';
import { ARQUETIPOS, carregarDiagnostico, type DiagnosticoCarregado } from '@/lib/diagnostico';
import { formatBRL, formatMoney, formatDateLabel, formatDateLabelInteira, parseAmount, saudacaoDoDia, todayISO, formatMoneyInput } from '@/lib/format';
import { hapticDelete, hapticSuccess } from '@/lib/haptics';
import { carregarPerfil, nomeDeExibicao, type Perfil } from '@/lib/profile';
import PrivacyValue from '@/components/PrivacyValue';
import { theme, radius, spacing, screenRhythm, card as cardTokens, fonts, type, touchTarget, lh, hitSlopPara, tracking, textStyles } from '@/lib/theme';
import { linhaLista } from '@/lib/linhaLista';
import { percentualDaFatia, percentuaisDaLegenda, prepararFatias, TODAS_AS_FATIAS } from '@/lib/chart-colors';
import { CATEGORIES } from '@/lib/types';
import { useDemo } from '@/lib/demo-context';
import { useSession } from '@/lib/auth-context';
import { aoPedirTopoDaInicio } from '@/lib/topo-da-inicio';
import { useWallet } from '@/lib/wallet-context';
import { DEMO_BILLS, DEMO_BUDGETS, DEMO_GOALS, DEMO_LIFETIME_XP, DEMO_TRANSACTIONS } from '@/lib/demo-data';
import { guardarLancamentosDeExemplo, lancamentosDeExemplo } from '@/lib/lancamentos-teste';
import { MODO_TESTE, SIMULACAO_CELULAR } from '@/lib/modo-teste';
import type { Bill, Budget, Category, Goal, Transaction, TxType } from '@/lib/types';
import PieChart, { type PieSlice } from '@/components/PieChart';
import FlowChart, { ChartPeriod } from '@/components/FlowChart';
import CategoryChips from '@/components/CategoryChips';
import ChipCategoria from '@/components/ChipCategoria';
import AppPressable from '@/components/AppPressable';
import ScreenHeader from '@/components/ScreenHeader';
import BotaoPrivacidade from '@/components/BotaoPrivacidade';
import { PrivacidadeDoBloco } from '@/lib/privacy-context';
import { ALTURA_CABECALHO } from '@/components/HeaderAction';
import WalletPill from '@/components/WalletPill';
import WidgetGrid from '@/components/WidgetGrid';
import { useFlags } from '@/lib/feature-flags';
import { useBreakpoint, useColunaLateral, useReguas, useWebLarga } from '@/lib/breakpoints';
import { destinoDaFala } from '@/lib/destino-da-fala';
import PasteReceiptModal from '@/components/PasteReceiptModal';
import { referenciaDosParametros, referenciaParaParametros, type ReferenciaDaFala } from '@/lib/data-da-fala';
import VoiceEntryButton from '@/components/VoiceEntryButton';
import ImportarExtratoModal from '@/components/ImportarExtratoModal';
import FotoNotaModal from '@/components/FotoNotaModal';
import FotoNotaDaSimulacao from '@/components/FotoNotaDaSimulacao';
import MonthlyWrappedModal from '@/components/MonthlyWrappedModal';
import { carregarNotifPrefs, scheduleDailyHabitReminder, cancelDailyHabitReminder } from '@/lib/notifications';
import { contextoDoLembrete } from '@/lib/contexto-lembrete';
import { diasParaOLembrete } from '@/lib/lembrete-habito-dias';
import {
  gerarMonthlyWrapped,
  marcarWrappedVisto,
  wrappedJaVisto,
  type MonthlyWrapped,
} from '@/lib/monthly-wrapped';
import BudgetTemplatesModal from '@/components/BudgetTemplatesModal';
import OnboardingModal from '@/components/OnboardingModal';
import HomeTourOverlay, { type Rect } from '@/components/HomeTourOverlay';
import { HOME_TOUR_STEPS, homeTourJaVisto, marcarHomeTourVisto, type HomeTourStepId } from '@/lib/home-tour';
import DatePickerModal from '@/components/DatePickerModal';
import CategoryPickerModal from '@/components/CategoryPickerModal';
import ItemActionSheet from '@/components/ItemActionSheet';
import EstadoIsolado, { useEstadoIsolado, useToastIsolado } from '@/components/EstadoIsolado';
import TransactionSheet, { type ValoresLancamento } from '@/components/TransactionSheet';
import Toast from '@/components/Toast';
import FabButton from '@/components/FabButton';
import MenuNovoLancamento, { type ItemNovoLancamento } from '@/components/MenuNovoLancamento';
import FadeIn from '@/components/FadeIn';
import TransicaoMes from '@/components/TransicaoMes';
import EsqueletoRecarga from '@/components/EsqueletoRecarga';
import Sheet from '@/components/Sheet';
import SegmentedTabs from '@/components/SegmentedTabs';
import MonthSelector from '@/components/MonthSelector';
import GoalDepositModal from '@/components/GoalDepositModal';
import GoalsCarousel from '@/components/GoalsCarousel';
import SafeToSpendCard from '@/components/SafeToSpendCard';
import PerguntaSobraDoMes from '@/components/PerguntaSobraDoMes';
import FutureTimelineChart from '@/components/FutureTimelineChart';
import CreditSummaryCard from '@/components/CreditSummaryCard';
import { lancamentosDaCarteira } from '@/lib/creditoFaturas';
import HomeCustomizerModal from '@/components/HomeCustomizerModal';
import ToggleSwitch from '@/components/ToggleSwitch';
import { isSameMonth, isCreditTx } from '@/lib/format';
import { LIMITS } from '@/lib/limits';
import { DEMO_CREDIT_CARDS } from '@/lib/demo-data';
import type { CreditCard, CreditCardInvoicePayment } from '@/lib/types';
import { atrasoBloco, useReducedMotion } from '@/lib/motion';
import { manterSeIgual } from '@/lib/mesmo-valor';
import { depoisDoQuadro } from '@/lib/depois-do-quadro';
import { outrosPorUltimo } from '@/lib/ordem-categorias';
import { categoriaServeAoTipo } from '@/lib/heuristics';


type ChartView = 'in' | 'out' | 'both';


/** Abaixo desta largura (dp/px) os atalhos da grade 2x2 usam recuo e rótulo menores. */
const ATALHOS_COMPACTOS_ATE = 430;
/* Rosca da web larga, ao lado da legenda vertical (era 152). A legenda precisa
   de ~133 px para "Alimentação 10%" inteiro: no card de ~331 px da janela de
   1280 a rosca vai até 160; de 1366 em diante o card já cabe 176. */
const ROSCA_WEB_LARGA = 160;
const ROSCA_WEB_LARGA_AMPLA = 176;
const ROSCA_AMPLA_DESDE = 1366;

/** Largura útil (dp ÷ escala da fonte) a partir da qual a legenda da rosca usa duas colunas. */
const LEGENDA_DUAS_COLUNAS_DESDE = 340;

/* Lê o foco da aba só onde ele é usado: com `useIsFocused` na Início, cada
   troca de aba desenhava a tela inteira de novo (21/12/2026). Assim só a
   janela que depende do foco desenha. */
function ComFoco({ children }: { children: (emFoco: boolean) => ReactElement }) {
  return children(useIsFocused());
}

/* Na web `/` é da landing e a Início mora em `/inicio` (lib/rota-inicio.ts):
   quem chega aqui com a sessão aberta segue para lá, com os parâmetros. */
export default function RotaRaizDoApp() {
  const params = useLocalSearchParams<Record<string, string>>();
  if (Platform.OS !== 'web') return <InicioScreen />;
  const busca = new URLSearchParams(params).toString();
  return <Redirect href={(busca ? `${ROTA_INICIO}?${busca}` : ROTA_INICIO) as never} />;
}

export function InicioScreen() {
  const { ligado } = useFlags();
  /* Foto da nota só no celular (Gabriel, 14/12/2026: "Na web não é para ter
     lançamento por foto da nota"). A flag `foto_nota` segue valendo no Android.
     Exceção: o celular desenhado na landing, com nota de exemplo e sem câmera (Gabriel, 27/12/2026). */
  const fotoNotaDisponivel = (Platform.OS !== 'web' || SIMULACAO_CELULAR) && ligado('foto_nota');
  const JanelaDaFoto = SIMULACAO_CELULAR ? FotoNotaDaSimulacao : FotoNotaModal;
  /* Celular estreito (360 a 390): os rótulos dos atalhos 2x2 não cabem no tamanho de tela larga. */
  const { width: larguraJanela, fontScale: escalaFonte } = useWindowDimensions();
  /* Legenda da rosca em uma coluna quando a largura útil, descontada a escala
     da fonte, fica abaixo de 340: a 130% na menor largura cada coluna tinha
     54 px e partia "Alimentação" e "Moradia" no meio (20/12/2026). A ordem
     não muda: a primeira metade vem antes da segunda. */
  const legendaUmaColuna = larguraJanela / (escalaFonte || 1) < LEGENDA_DUAS_COLUNAS_DESDE;
  const atalhosCompactos = larguraJanela / (escalaFonte || 1) < ATALHOS_COMPACTOS_ATE;
  const tamanhoRosca = Math.round(Math.min(larguraJanela * 0.4, 168));
  /* Legenda da rosca no piso da escala (12) em toda largura: a escala de 5 tamanhos
     não tem degrau menor, e 12 cabe nas duas colunas a 360 (medido em 15/12). */
  const fonteLegenda = type.legenda;
  const textoLegenda = { fontSize: fonteLegenda, letterSpacing: tracking.pequeno, lineHeight: lh(fonteLegenda, 'titulo') };
  /* Web larga (fase 2, 07/12/2026): as entradas saem da grade de quatro botões
     largos e do "+" flutuante para o cabeçalho, em "Novo lançamento" com menu.
     A voz vira um botão próprio ao lado, com o mesmo componente e as mesmas
     ações de sempre. Celular, tablet e janela média seguem iguais. */
  const { ehAmplo, colunas } = useBreakpoint();
  const entradasNoCabecalho = Platform.OS === 'web' && ehAmplo;
  /* Na web larga os dez blocos da Início usam a mesma moldura de card
     (polimento de 07/12/2026); antes Cofrinhos, Categorias rápidas, Vence
     esta semana e Últimos lançamentos eram rótulo solto, sem moldura. */
  const blocosEmCard = entradasNoCabecalho;
  /* Densidade compacta da web larga (07/12/2026, "blocos exageradamente
     grandes"): moldura, rótulo e valor do cabeçalho menores só lá. */
  const estiloCard = blocosEmCard ? [styles.card, styles.cardCompacto] : styles.card;
  const estiloRotulo = blocosEmCard ? [styles.cardLabel, styles.cardLabelCompacto] : styles.cardLabel;
  const estiloValorCab = blocosEmCard ? [styles.flowValue, styles.flowValueCompacto] : styles.flowValue;
  /* Corpo na régua de 1200 da web larga; fora dela, o teto de sempre (auditoria I1). */
  const reguas = useReguas();
  const cabecalhoLateral = useColunaLateral() > 0;
  const { paddingConteudoComFab, medirFab } = useTabBarInset();
  const fabRolagem = useFabRolagem();
  const router = useRouter();
  const { isDemoMode } = useDemo();
  const { session, sessaoNaoConfirmada } = useSession();
  const { activeWalletId, selecaoConhecida, activeWallet, activeWalletName, activeWalletColor, wallets, updateSaldosComTransacoes, refreshSaldos, updateEntradasComTransacoes, refreshEntradas } = useWallet();
  const [revisaoAberta, setRevisaoAberta] = useState(false);
  const [loading, setLoading] = useState(true);
  const entradaInicialPronta = useRef(false);
  /* O Livre já estava na tela durante o esqueleto: não entra de novo. */
  const livreNaAbertura = useRef(false);
  useEffect(() => {
    if (!loading) entradaInicialPronta.current = true;
  }, [loading]);
  const [refreshing, setRefreshing] = useState(false);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  /* Teste da landing: o que se lança ou edita aqui vale também nas outras telas
     (lib/lancamentos-teste.ts). Fora do teste, isto não guarda nada. */
  useEffect(() => {
    if (isDemoMode && transactions.length) guardarLancamentosDeExemplo(transactions);
  }, [isDemoMode, transactions]);
  /* Pagamentos de fatura: só o resumo de faturas usa, para saber se a fatura
     que já fechou ainda tem algo "A pagar agora" (T25). `null` = ainda não
     carregou: sem eles o resumo não afirma dívida que pode já estar paga. */
  const [invoicePayments, setInvoicePayments] = useState<CreditCardInvoicePayment[] | null>(null);
  const [bills, setBills] = useState<Bill[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [fontesLivreDisponiveis, setFontesLivreDisponiveis] = useState(false);
  const [carregandoFontesLivre, setCarregandoFontesLivre] = useState(true);
  const [carregandoPagamentos, setCarregandoPagamentos] = useState(true);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [lifetimeXp, setLifetimeXp] = useState(0);
  /* Cofrinhos, pagamentos e XP já chegaram (a Início aparece antes deles). */
  const [extrasCarregados, setExtrasCarregados] = useState(false);
  const [diagnostico, setDiagnostico] = useState<DiagnosticoCarregado | null>(null);
  const [perfil, setPerfil] = useState<Perfil | null>(null);
  const [creditCards, setCreditCards] = useState<CreditCard[]>([]);
  /* Nunca vazio: lista vazia desenha uma Início sem nenhum bloco enquanto a sessão renova. */
  const [homeLayout, setHomeLayout] = useState<HomeBlockConfig[]>(layoutPadrao);
  const [layoutConhecido, setLayoutConhecido] = useState(false);
  /* O computador tem escolha própria: um dos três modelos da grade. */
  const [modeloWeb, setModeloWeb] = useState<HomePreset>('completo');
  const webLarga = useWebLarga();
  const layoutNaTela = webLarga ? layoutDoPreset(modeloWeb) : homeLayout;
  const cargaLayoutRef = useRef({ dono: session?.user.id, geracao: 0 });
  if (cargaLayoutRef.current.dono !== session?.user.id) {
    cargaLayoutRef.current = { dono: session?.user.id, geracao: 0 };
  }
  const carregarHomeLayout = useCallback(() => {
    const carga = cargaLayoutRef.current;
    const geracao = ++carga.geracao;
    return carregarLayoutHomeEmEtapas((novo, web) => {
      if (cargaLayoutRef.current !== carga || carga.geracao !== geracao) return;
      setHomeLayout(manterSeIgual(novo));
      setModeloWeb(web);
      setLayoutConhecido(true);
    });
  }, []);
  /* Janelas que abrem por toque: só elas desenham, não a Início inteira. */
  const janelas = useEstadoIsolado(() => ({ personalizar: false, csv: false, foto: false, orcamentos: false }));
  const setCustomizerOpen = janelas.campo('personalizar');
  const [error, setError] = useState<string | null>(null);
  const [nomeExibicao, setNomeExibicao] = useState(() => {
    const meta = session?.user.user_metadata;
    const nome = typeof meta?.nome === 'string' ? meta.nome.trim() : '';
    return nome || session?.user.email?.split('@')[0] || '';
  });
  const [chartView, setChartView] = useState<ChartView>('both');
  const [chartPeriod, setChartPeriod] = useState<ChartPeriod>('year');

  // Mês e Ano Selecionados (inicializa com o mês atual)
  const now = new Date();
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth());


  // Modals state
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [budgetCategory, setBudgetCategory] = useState(CATEGORIES[0].name);
  const [budgetAmount, setBudgetAmount] = useState('');
  const [budgetSaving, setBudgetSaving] = useState(false);
  const [editingBudget, setEditingBudget] = useState(false);

  const colar = useEstadoIsolado(() => ({
    aberta: false,
    texto: undefined as string | undefined,
    /* A data da captura da fala em revisão (data na voz, 30/09/2026). */
    referencia: undefined as ReferenciaDaFala | undefined,
    /* Fala da fila de áudios em revisão: o salvamento a tira da fila. */
    falaGuardada: undefined as string | undefined,
  }));
  const setPasteModalOpen = colar.campo('aberta');
  const setVoiceText = colar.campo('texto');
  const setReferenciaDaVoz = colar.campo('referencia');
  const setFalaGuardadaDaRevisao = colar.campo('falaGuardada');
  /* A janela de depósito guarda o próprio estado (ver `DepositoCofrinho`):
     abrir e fechar não redesenham a Início inteira. */
  const depositoRef = useRef<ControleDeposito>(null);
  const abrirDeposito = useCallback((goal: Goal | null) => depositoRef.current?.abrir(goal), []);
  const [widgetGoalId, setWidgetGoalId] = useState<string | null>(null);
  const setCsvModalOpen = janelas.campo('csv');
  const setFotoNotaOpen = janelas.campo('foto');
  const [wrappedOpen, setWrappedOpen] = useState(false);
  const [wrapped, setWrapped] = useState<MonthlyWrapped | null>(null);
  const setTemplatesModalOpen = janelas.campo('orcamentos');
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  /* O updateUser dispara um evento de sessão antes de garantir que o objeto
     entregue ao listener já contém o metadata novo. Sem esta trava, concluir
     o diagnóstico fechava o modal e a sessão intermediária o reabria na
     primeira etapa, mesmo com `onboarding_seen` já salvo no servidor. */
  const onboardingDismissedForUser = useRef<string | null>(null);

  // New Transaction Sheet
  const formulario = useEstadoIsolado(() => ({
    aberto: false,
    editandoId: null as string | null,
    salvando: false,
    type: 'out' as TxType,
    desc: '',
    amount: '',
    category: '',
    catColor: '',
    date: todayISO(),
    recurring: false,
  }));
  const setTxSheetOpen = formulario.campo('aberto');
  const setEditingTxId = formulario.campo('editandoId');
  const setTxSaving = formulario.campo('salvando');
  const setTxType = formulario.campo('type');
  const setTxDesc = formulario.campo('desc');
  const setTxAmount = formulario.campo('amount');
  const setTxCategory = formulario.campo('category');
  const setTxCatColor = formulario.campo('catColor');
  const setTxDate = formulario.campo('date');
  const setTxRecurring = formulario.campo('recurring');

  // New Bill Sheet
  const [billSheetOpen, setBillSheetOpen] = useState(false);
  const [billDesc, setBillDesc] = useState('');
  const [billAmount, setBillAmount] = useState('');
  const [billCategory, setBillCategory] = useState(CATEGORIES[CATEGORIES.length - 1].name);
  const [billCatColor, setBillCatColor] = useState(CATEGORIES[CATEGORIES.length - 1].color);
  const [billDueDate, setBillDueDate] = useState(todayISO());
  const [billRecurring, setBillRecurring] = useState(false);
  const [billSaving, setBillSaving] = useState(false);

  // Date and Category pickers
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [catPickerOpen, setCatPickerOpen] = useState(false);
  const [catPickerTarget, setCatPickerTarget] = useState<'bill' | 'budget'>('bill');

  // Item Long Press Action Sheet
  const acoes = useEstadoIsolado(() => ({ aberta: false, tx: null as Transaction | null }));
  const setActionSheetOpen = acoes.campo('aberta');
  const setSelectedTx = acoes.campo('tx');

  // Toast
  const { toast, triggerToast, esconderToast } = useToastIsolado();

  // Diagnóstico inicial (onboarding) abre sozinho no primeiro login de cada
  // conta — a flag fica em user_metadata do Supabase Auth (não AsyncStorage
  // local), então não repete depois que a pessoa já respondeu ou fechou uma
  // vez, em NENHUM aparelho/navegador da mesma conta.
  const userId = session?.user.id;
  const avisosNaFrente = useAvisosNaFrente();
  /* `load` nasce abaixo; a sobra chama a versão atual depois de lançar. */
  const loadRef = useRef<(() => Promise<void>) | null>(null);
  const { hoje: hojeDaSobra, sobraDoMes, sobraForaDaLista, sobraAdiada, carregando: carregandoSobra, erro: erroSobra,
    adiar: adiarSobra, confirmar: confirmarSobra, recarregar: recarregarSobra } = useSobraDoMes(userId, !isDemoMode, {
      // A sobra virou lançamento: a lista e o Livre precisam dele (carga completa).
      aoLancar: () => loadRef.current?.(),
      lancamentos: loading ? undefined : transactions,
    });
  useEffect(() => {
    if (!userId) {
      onboardingDismissedForUser.current = null;
      return;
    }
    if (isDemoMode || onboardingDismissedForUser.current === userId) return;
    if (session?.user.user_metadata?.onboarding_seen !== true) setOnboardingOpen(true);
  }, [userId, isDemoMode, session]);

  function markOnboardingSeen() {
    if (!userId) return;
    onboardingDismissedForUser.current = userId;
    void supabase.auth.updateUser({ data: { onboarding_seen: true } });
  }

  // Tour essencial da Início: 5 pontos tocáveis sobre elementos reais da
  // tela. Nunca simultâneo com o OnboardingModal — só considera abrir depois
  // que onboarding_seen já é true, o que também cobre o caso de acabar de
  // fechar o onboarding nesta mesma sessão: markOnboardingSeen() dispara
  // USER_UPDATED, o listener em lib/auth-context.tsx atualiza `session`, e
  // este efeito roda de novo com a flag já true.
  const [tourOpen, setTourOpen] = useState(false);
  const [tourTargets, setTourTargets] = useState<Partial<Record<HomeTourStepId, Rect>>>({});
  const tourRefs = useRef<Partial<Record<HomeTourStepId, View | null>>>({});

  function medirUmTour(id: HomeTourStepId): Promise<void> {
    return new Promise((resolve) => {
      const node = tourRefs.current[id];
      if (!node) return resolve();
      node.measureInWindow((x, y, width, height) => {
        setTourTargets((prev) => ({ ...prev, [id]: { x, y, width, height } }));
        resolve();
      });
    });
  }

  function medirTour(): Promise<void> {
    return Promise.all(HOME_TOUR_STEPS.map((s) => medirUmTour(s.id))).then(() => undefined);
  }

  /* Rola até o alvo do passo atual ficar visível, e remede depois. Sem isso,
     um alvo abaixo da dobra (comum em tela de celular, onde a Início é bem
     mais alta que a viewport) deixava o destaque E O PRÓPRIO TOOLTIP fora da
     área visível — os botões Pular/Concluir ficavam atrás da barra de
     navegação, sem jeito de tocar. HomeTourOverlay também tem um clamp de
     segurança pra esse caso, mas rolar até o alvo é a correção de verdade —
     o clamp só evita a pior consequência se o scroll não rolar a tempo.
     Só web: `scrollIntoView` é DOM puro, e é onde o problema foi visto (o
     relato foi "no navegador do celular"). Sem guarda equivalente no app
     nativo, o clamp do overlay é quem segura a peteca lá. */
  function aoMudarPassoTour(id: HomeTourStepId) {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const no = tourRefs.current[id] as unknown as HTMLElement | null;
    if (!no) return;
    no.scrollIntoView({ behavior: 'smooth', block: 'center' });
    // A rolagem é suave (animada) — remedir cedo demais pegaria a posição de
    // antes de rolar. 400ms cobre a duração típica do scrollIntoView.
    setTimeout(() => {
      medirUmTour(id);
    }, 400);
  }

  useEffect(() => {
    if (isDemoMode || !userId || loading || onboardingOpen) return;
    if (session?.user.user_metadata?.onboarding_seen !== true) return;
    homeTourJaVisto().then((visto) => {
      if (visto) return;
      // Espera o próximo frame pra medir depois que a grade de widgets já
      // fez o primeiro layout — mesmo raciocínio de medirTudo() em
      // components/WidgetGrid.tsx.
      requestAnimationFrame(() => {
        medirTour().then(() => setTourOpen(true));
      });
    });
  }, [isDemoMode, userId, loading, onboardingOpen, session]);

  /* Contas/orçamentos/cofrinhos/cartões, SEM lançamentos — a parte barata do
     `load()` de baixo, pensada pra rodar em todo foco de tela sem custar o
     histórico inteiro (ver comentário em `load` sobre por que ele é caro e
     por que não é seguro encurtar o QUE é buscado). Chamada em foco repetido
     e nas ações que só mexem em conta/orçamento/cofrinho — nenhuma delas
     muda a lista de lançamentos, então recarregá-la ali seria pagar o preço
     de novo por um dado que não mudou. */

  /* `goals`/`user_gamification` são tabelas mais novas: um banco que não
     rodou a migration devolve PGRST202/PGRST205/42883/42P01, e ISSO é
     silencioso de propósito (não é bug, é schema antigo — comentário acima).
     Qualquer OUTRO erro (RLS negada, servidor fora do ar) não pode desaparecer
     do mesmo jeito: virava "0 XP"/"nenhuma meta" sem log nenhum, o mesmo
     defeito que já escondeu o lançamento por voz por dias (achado do Codex,
     19/09/2026, revisando o código; ver lib/voice-operations.ts e a regra 9
     do AGENTS.md). Fora do caso de schema antigo, mantém o último valor bom
     em vez de zerar — uma falha passageira não pode apagar metas e XP que já
     estavam certos na tela. */
  function ehTabelaNovaAusente(erro: unknown): boolean {
    const codigo = String((erro as { code?: string })?.code ?? '');
    return /^(PGRST202|PGRST205|42883|42P01)/.test(codigo);
  }

  /* Incrementado só por `load()` — a chamada pesada e autoritativa, que busca
     tudo que `carregarDadosLeves` busca e mais o histórico de lançamentos.
     `carregarDadosLeves()` roda mais barato a cada foco e não pode escrever
     por cima de um `load()` mais recente: se um começou antes ou durante a
     carga leve, os dados dele chegam mais completos, e ela cede (achado do
     Codex, 19/09/2026 — os dois gravavam `bills`/`budgets`/`creditCards`
     independentemente, e o que terminasse por último vencia, mesmo sendo o
     mais velho). */
  const cargaAtualInicio = useRef(0);

  /* Versão de `lib/lancamentos-alterados` que a última carga completa já
     contempla. O foco compara com a atual: se algum lançamento foi gravado,
     editado ou apagado fora daqui desde então, a carga leve não basta, porque
     ela não busca lançamentos (achado T2 do Sentinel, 23/09/2026: salvar pelo
     "+" mudava o saldo, mas "Últimos lançamentos" ficava sem o item). */
  const versaoLancamentosCarregada = useRef(-1);

  /* Só `load()` recalcula as fontes do Livre: depois de uma falha, a carga leve
     deixaria "Livre indisponível" até a pessoa puxar a tela, com a rede já de
     volta (B3 do Vigil). Baixada ao começar a carga, para um foco no meio dela
     não sobrepor; e erguida de novo se ela falhar. Cada foco tenta uma vez. */
  const repetirFontesNoFoco = useRef(false);

  /* Só as Categorias rápidas usam: falhar não mexe no resto da tela, e a
     última lista do aparelho já responde sem rede. */
  const [categoriasDaConta, setCategoriasDaConta] = useState<Category[]>([]);
  const carregarCategoriasDaConta = useCallback(() => {
    fetchCategories().then((lista) => setCategoriasDaConta(manterSeIgual(lista)))
      .catch((erro) => { if (!isLikelyNetworkError(erro)) console.error('[inicio] fetchCategories falhou', erro); });
  }, []);

  const carregarDadosLeves = useCallback(async () => {
    if (isDemoMode) return; // dados de exemplo já são fixos, nada aqui muda sozinho
    const cargaDeLoadAoComecar = cargaAtualInicio.current;
    const seguro = () => cargaAtualInicio.current === cargaDeLoadAoComecar;
    try {
      const [b, bg, cc] = await Promise.all([fetchBills(), fetchBudgets(), fetchCreditCards()]);
      if (!seguro()) return;
      /* Recarga com os mesmos dados não desenha a Início de novo (21/12/2026). */
      setBills(manterSeIgual(b));
      setBudgets(manterSeIgual(bg));
      setCreditCards(manterSeIgual(cc));
      setError(null);
    } catch (e: any) {
      if (seguro()) setError(mensagemErro(e, 'Erro ao carregar dados'));
    }
    if (!seguro()) return;
    // Cofrinhos e XP em paralelo: são independentes e cada um falha sozinho.
    const [rGoals, rXp] = await Promise.allSettled([fetchGoals(), fetchGamification()]);
    if (!seguro()) return;
    if (rGoals.status === 'fulfilled') setGoals(manterSeIgual(rGoals.value));
    else if (ehTabelaNovaAusente(rGoals.reason)) setGoals(manterSeIgual<Goal[]>([]));
    else if (!isLikelyNetworkError(rGoals.reason)) console.error('[inicio] fetchGoals falhou (carga leve)', rGoals.reason);
    if (rXp.status === 'fulfilled') setLifetimeXp(rXp.value.lifetime_xp);
    else if (ehTabelaNovaAusente(rXp.reason)) setLifetimeXp(0);
    else if (!isLikelyNetworkError(rXp.reason)) console.error('[inicio] fetchGamification falhou (carga leve)', rXp.reason);
  }, [isDemoMode]);

  const load = useCallback(async () => {
    const minhaCarga = ++cargaAtualInicio.current;
    const vigente = () => minhaCarga === cargaAtualInicio.current;
    repetirFontesNoFoco.current = false;
    /* Lida ANTES da busca: uma gravação que aconteça durante a carga sobe a
       versão de novo e o próximo foco recarrega, em vez de ser engolida. */
    const versaoAoComecar = versaoDosLancamentos();
    if (isDemoMode) {
      setTransactions(lancamentosDeExemplo());
      setBills(DEMO_BILLS);
      setBudgets(DEMO_BUDGETS);
      setGoals(DEMO_GOALS);
      setLifetimeXp(DEMO_LIFETIME_XP);
      setExtrasCarregados(true);
      setInvoicePayments([]);
      setFontesLivreDisponiveis(true);
      setCarregandoFontesLivre(false);
      setCarregandoPagamentos(false);
      setCreditCards(DEMO_CREDIT_CARDS);
      versaoLancamentosCarregada.current = versaoAoComecar;
      setError(null);
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      // Cofrinhos e XP vitalício (goals/user_gamification) são tabelas mais
      // novas que podem ainda não existir num banco que não rodou o SQL
      // mais recente. Buscados fora do Promise.all principal para que uma
      // falha ali (tabela ausente, RLS não aplicada) nunca derrube os dados
      // já estabelecidos — sem isso, um `throw` num `fetchGoals` zerava a
      // Home inteira, inclusive lançamentos que já estavam funcionando.
      //
      // `fetchTransactions()` SEM `sinceDays` é de propósito, não descuido —
      // a auditoria Impeccable (P2, 28/08/2026) já investigou encurtar essa
      // janela e reverteu: Início navega por mês (inclusive meses antigos),
      // e uma janela curta mostraria um mês vazio em vez de lento. O saldo
      // por carteira NÃO depende mais disto (veio do banco via
      // `refreshSaldos()`, ver useEffect abaixo) — o que ainda depende do
      // histórico completo é só a navegação por mês. Por isso o fix aqui é
      // outro: não repetir esta busca cara a cada foco de tela que não
      // mexeu em lançamento nenhum — ver `carregarDadosLeves` acima e o
      // `useFocusEffect` abaixo.
      /* Cofrinhos, pagamentos de fatura e XP saem JUNTO com a carga principal,
         não depois dela (antes eram 3 idas à rede em série, uns 340 ms a mais
         na abertura). `allSettled` mantém o isolamento de falha descrito
         acima: um erro aqui nunca derruba lançamentos, contas e cartões. Cada
         um chega sozinho (22/12/2026): o Livre só usa cofrinhos, e esperava os
         pagamentos e o XP com o card vazio. */
      const isolado = <T,>(busca: Promise<T>) => Promise.allSettled([busca]).then(([r]) => r);
      const cofrinhos = isolado(fetchGoals());
      const pagamentos = isolado(fetchCardInvoicePayments());
      const xp = isolado(fetchGamification());
      const [tx, b, bg, cc] = await Promise.all([
        fetchTransactions(),
        fetchBills(),
        fetchBudgets(),
        fetchCreditCards(),
      ]);
      if (!vigente()) return;
      setTransactions(tx);
      // A lista nova invalida cofrinhos e pagamentos anteriores, mas buscar não é falhar.
      setCarregandoFontesLivre(true);
      setFontesLivreDisponiveis(false);
      setCarregandoPagamentos(true);
      setInvoicePayments(null);
      versaoLancamentosCarregada.current = versaoAoComecar;
      /* Recarga com os mesmos dados não desenha a Início de novo (21/12/2026). */
      setBills(manterSeIgual(b));
      setBudgets(manterSeIgual(bg));
      setCreditCards(manterSeIgual(cc));
      setError(null);
      /* Libera o esqueleto já com os dados principais. O Livre continua
         "carregando" pelo próprio estado (carregandoFontesLivre) até os
         cofrinhos chegarem; a Retrospectiva espera `extrasCarregados`. */
      setExtrasCarregados(false);
      setLoading(false);

      // Reagenda o lembrete diário de hábito toda vez que os lançamentos são
      // recarregados de verdade (abrir o app, puxar pra atualizar, ou depois
      // de qualquer ação que crie/edite/exclua um lançamento) — não mais em
      // todo foco de tela, já que a maioria deles agora não busca lançamento
      // nenhum (ver carregarDadosLeves). Streak/jaLancouHoje podem ficar
      // minutos desatualizados entre uma ação e outra; é um lembrete de
      // notificação, não um valor financeiro.
      carregarNotifPrefs().then(async (prefs) => {
        if (!prefs.lembreteDiarioAtivo) {
          cancelDailyHabitReminder().catch(() => {});
          return;
        }
        // Consulta descartada em voo não é falha: ver lib/lembrete-habito-dias.ts.
        const dias = await diasParaOLembrete(fetchDiasDeAtividade, vigente);
        if (!dias) return;
        await scheduleDailyHabitReminder({ ...prefs.horario, ...contextoDoLembrete(tx, new Date(), dias), almocoAtivo: prefs.almocoAtivo });
      }).catch(erro => console.error('[inicio] lembrete de hábito falhou', erro));

      await Promise.all([
        cofrinhos.then((r) => {
          if (!vigente()) return;
          if (r.status === 'fulfilled') {
            setGoals(r.value);
            setFontesLivreDisponiveis(true);
          } else {
            repetirFontesNoFoco.current = true;
            if (ehTabelaNovaAusente(r.reason)) setGoals([]);
            console.error('[inicio] fetchGoals falhou', r.reason);
          }
          setCarregandoFontesLivre(false);
        }),
        /* Sem os pagamentos, o resumo de faturas esconde o "A pagar agora" (ver
           o estado), e o resto da Início não pode cair junto. */
        pagamentos.then((r) => {
          if (!vigente()) return;
          if (r.status === 'fulfilled') {
            setInvoicePayments(r.value);
          } else {
            repetirFontesNoFoco.current = true;
            setInvoicePayments(null);
            console.error('[inicio] fetchCardInvoicePayments falhou', r.reason);
          }
          setCarregandoPagamentos(false);
        }),
        xp.then((r) => {
          if (!vigente()) return;
          if (r.status === 'fulfilled') setLifetimeXp(r.value.lifetime_xp);
          else if (ehTabelaNovaAusente(r.reason)) setLifetimeXp(0);
          else if (!isLikelyNetworkError(r.reason)) console.error('[inicio] fetchGamification falhou', r.reason);
        }),
      ]);
      if (!vigente()) return;
      setExtrasCarregados(true);
    } catch (e: any) {
      if (!vigente()) return;
      repetirFontesNoFoco.current = true;
      setCarregandoFontesLivre(false);
      setCarregandoPagamentos(false);
      setExtrasCarregados(true);
      setError(mensagemErro(e, 'Erro ao carregar dados'));
    } finally {
      if (vigente()) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [isDemoMode]);
  loadRef.current = load;

  /* Atalhos por deep link (grana://add-tx, safe-to-spend). O
     roteamento acontece em app/(app)/_layout.tsx, que empurra a ação para cá
     como query param; aqui só executamos. Os params são limpos logo em
     seguida com replace — sem isso, voltar para a Home reabriria o mesmo
     modal, porque a rota continuaria carregando o parâmetro. */
  const [destinoVoz, setDestinoVoz] = useState<DestinoRevisaoVoz | null>(null);
  const donoDaRevisao = session?.user.id;
  const params = useLocalSearchParams<{
    acao?: string; amount?: string; desc?: string; type?: string; category?: string;
    colarTexto?: string;
    falaGuardada?: string;
    revisaoVozDono?: string;
    revisaoVozRequestId?: string;
    referencia?: string;
    aproximada?: string;
    goalId?: string;
  }>();

  /* Foco por `useFocusEffect`, não `useIsFocused` (21/12/2026): este só roda
     com a Início em foco, como antes, mas sem desenhar a Início inteira a
     cada troca de aba (medido no Pixel_8: duas passadas de 90 a 160 ms ao
     sair dela, que atrasavam a aba seguinte). */
  useFocusEffect(useCallback(() => {
    const { revisaoVozDono, revisaoVozRequestId } = params;
    if (!donoDaRevisao || (!revisaoVozDono && !revisaoVozRequestId)) return;
    if (revisaoVozDono === donoDaRevisao && typeof revisaoVozRequestId === 'string' && revisaoVozRequestId.trim()) {
      setDestinoVoz({ dono: donoDaRevisao, requestId: revisaoVozRequestId });
    }
    router.setParams({ revisaoVozDono: undefined, revisaoVozRequestId: undefined });
  }, [donoDaRevisao, params.revisaoVozDono, params.revisaoVozRequestId, router]));

  useEffect(() => {
    setDestinoVoz((atual) => atual?.dono === donoDaRevisao ? atual : null);
  }, [donoDaRevisao]);

  useEffect(() => {
    abrirDeposito(null);
  }, [userId, abrirDeposito]);

  // O atalho também funciona sem carrossel e fora da carteira selecionada.
  useFocusEffect(useCallback(() => {
    if (!widgetGoalId || carregandoFontesLivre) return;
    const alvo = goals.find(goal => goal.id === widgetGoalId);
    if (alvo && ligado('cofrinhos')) abrirDeposito(alvo);
    else Alert.alert('Cofrinho indisponível', 'Confira se o cofrinho ainda existe e tente de novo.');
    setWidgetGoalId(null);
  }, [widgetGoalId, carregandoFontesLivre, goals, ligado, abrirDeposito]));

  const consumirDestinoVoz = useCallback((destino: DestinoRevisaoVoz) => {
    setDestinoVoz((atual) => atual === destino ? null : atual);
  }, []);

  /* Fala vinda do widget que o próprio widget se recusou a salvar sozinho
     (sem valor, categoria incerta): abre a mesma revisão do botão de voz, com
     a transcrição preenchida, pra ninguém ter que repetir o que já falou. */
  useEffect(() => {
    if (!params.colarTexto) return;
    setVoiceText(params.colarTexto);
    setFalaGuardadaDaRevisao(params.falaGuardada);
    setReferenciaDaVoz(referenciaDosParametros(params, todayISO()));
    setPasteModalOpen(true);
    router.replace(ROTA_INICIO);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.colarTexto]);

  useEffect(() => {
    if (!params.acao) return;

    if (params.acao === 'add-tx') {
      openTxModal(params.type === 'in' ? 'in' : 'out', params.category);
      if (params.amount) setTxAmount(params.amount);
      if (params.desc) setTxDesc(params.desc);
    } else if (params.acao === 'revisao') {
      // Toque na notificação "não foi salvo" da fila offline.
      setRevisaoAberta(true);
    } else if (params.acao === 'deposit-goal' && params.goalId) {
      setWidgetGoalId(params.goalId);
    }
    // 'safe-to-spend' e 'goals' já cumpriram o papel ao trazer a pessoa para
    // a Home, onde os blocos correspondentes vivem.

    router.replace(ROTA_INICIO);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.acao, params.amount, params.desc, params.type, params.category, params.goalId]);

  /* Retrospectiva do mês fechado: monta a partir dos dados já carregados e
     abre uma vez só por mês. Espera `loading` terminar para não gerar um
     "resumo" de listas ainda vazias, e nunca abre no modo de exemplo — um
     wrapped de dados fictícios não diz nada sobre o mês da pessoa. */
  useEffect(() => {
    if (loading || !extrasCarregados || isDemoMode || onboardingOpen) return;
    const w = gerarMonthlyWrapped(transactions, bills, budgets, lifetimeXp, new Date(), goals, new Set((invoicePayments ?? []).flatMap(p => [p.paid_transaction_id, ...(p.extra_transaction_ids ?? [])].filter((id): id is string => !!id))));
    if (w.vazio) return;
    let cancelado = false;
    wrappedJaVisto(w.chave).then((visto) => {
      if (cancelado || visto) return;
      setWrapped(w);
      setWrappedOpen(true);
    });
    return () => {
      cancelado = true;
    };
  }, [loading, extrasCarregados, isDemoMode, onboardingOpen, transactions, bills, budgets, lifetimeXp, goals, invoicePayments]);

  /* Saldo por carteira depois de cada mudança nas transações.
   *
   * No app real quem soma é o banco (`saldos_por_carteira()`), e o cliente
   * recebe uma linha por carteira. Antes a soma percorria a lista baixada, o
   * que ficava errado assim que o histórico passasse das 1000 linhas que o
   * PostgREST devolve por requisição.
   *
   * O modo de exemplo continua somando em memória: ali os dados são fictícios
   * e não existe banco para consultar. */
  useEffect(() => {
    if (isDemoMode || sessaoNaoConfirmada) {
      updateSaldosComTransacoes(transactions);
      updateEntradasComTransacoes(transactions);
      return;
    }
    void refreshSaldos();
    void refreshEntradas();
  }, [transactions, isDemoMode, sessaoNaoConfirmada, updateSaldosComTransacoes, refreshSaldos, updateEntradasComTransacoes, refreshEntradas]);


  const quickChipsScrollRef = useRef<ScrollView>(null);
  /* Clique na logo com a Início já aberta (só a barra da web pede). */
  const rolagemRef = useRef<ScrollView>(null);
  const reduzirMovimento = useReducedMotion();
  useEffect(() => aoPedirTopoDaInicio(() => rolagemRef.current?.scrollTo({ y: 0, animated: !reduzirMovimento })), [reduzirMovimento]);
  const quickChipsScrollX = useRef(0);
  /* Faixa de Categorias rápidas na web larga: setas só com overflow real. */
  const [larguraFaixaChips, setLarguraFaixaChips] = useState(0);
  const [larguraChips, setLarguraChips] = useState(0);
  const faixaChipsTransborda = larguraFaixaChips > 0 && larguraChips > larguraFaixaChips + 2;
  function scrollQuickChips(dir: 1 | -1) {
    const delta = 220 * dir;
    quickChipsScrollRef.current?.scrollTo({ x: Math.max(0, quickChipsScrollX.current + delta), animated: true });
  }

  /* Guarda o último `isDemoMode` com que a tela realmente carregou dados —
     não o valor atual, o valor JÁ CARREGADO. `null` só antes da primeira
     carga. Serve pra decidir, a cada foco, se este é um foco "de verdade
     novo" (primeira vez, ou acabou de trocar de modo real/exemplo — os dois
     precisam da carga completa) ou só voltar pra uma aba que já tinha os
     dados certos (aí a carga leve basta). Sem isto, alternar o modo exemplo
     no Perfil e voltar pra Início pela navegação (que também é um foco)
     cairia na carga leve e nunca chegaria a mostrar os dados de exemplo. */
  const ultimoModoCarregadoRef = useRef<boolean | null>(null);

  useRecarregarAoChegarDadoNovo(() => { void load(); });
  /* As cargas do foco começam depois do primeiro quadro: a aba aparece antes
     e os dados chegam como antes (21/12/2026). */
  useFocusEffect(
    useCallback(() => depoisDoQuadro(() => {
      if (ultimoModoCarregadoRef.current === isDemoMode && versaoLancamentosCarregada.current === versaoDosLancamentos() && !repetirFontesNoFoco.current) {
        carregarDadosLeves();
      } else {
        ultimoModoCarregadoRef.current = isDemoMode;
        load();
      }
      carregarPerfil().then((p) => {
        if (!p) return;
        setPerfil(manterSeIgual<Perfil | null>(p));
        setNomeExibicao(nomeDeExibicao(p));
      });
      carregarDiagnostico().then((d) => setDiagnostico(manterSeIgual(d)));
      if (!isDemoMode) { void carregarHomeLayout(); carregarCategoriasDaConta(); }
    }), [load, carregarDadosLeves, isDemoMode, carregarHomeLayout, carregarCategoriasDaConta])
  );

  /* ── Valores derivados ──────────────────────────────────────────────────
     Ficam ANTES do `if (loading)` porque agora são `useMemo`, e hook não
     pode ficar depois de um return antecipado. Antes eram consts soltas aqui
     embaixo, recalculadas a cada render — inclusive a cada tecla digitada num
     campo de modal, sobre o histórico de lançamentos INTEIRO (a busca desta
     tela não pagina; ver a auditoria Impeccable). Com 5 anos de uso importados
     de outro app, isso é a diferença entre a tela responder e engasgar.
     `graficos.tsx` já fazia assim; esta tela era a exceção. */

  const carteiraPrincipalId = useMemo(() => carteiraPrincipalDaSobra(wallets, userId), [wallets, userId]);
  const carteiraIncluiSobra = carteiraRecebeSobra(activeWalletId, carteiraPrincipalId);
  // Total agrega; legado sem carteira pertence à Principal do próprio dono.
  const walletTransactions = useMemo(
    () => (activeWalletId === 'total' ? transactions : transactions.filter((t) => (t.wallet_id ?? carteiraPrincipalId) === activeWalletId)),
    [activeWalletId, transactions, carteiraPrincipalId]
  );
  /* Ponto discreto no seletor de mês da web larga: meses que já têm lançamento
     no histórico que a Início carrega inteiro (ver `fetchTransactions()` sem
     `sinceDays` acima), na carteira ativa, como o resto da tela (auditoria M5).
     Só lê o estado; nenhuma consulta nova. */
  const mesesComLancamento = useMemo(() => {
    if (!entradasNoCabecalho) return undefined;
    return new Set(walletTransactions.map((t) => (t.occurred_on ?? '').slice(0, 7)).filter((chave) => chave.length === 7));
  }, [entradasNoCabecalho, walletTransactions]);
  const walletBills = useMemo(
    () => (activeWalletId === 'total' ? bills : bills.filter((b) => (b.wallet_id ?? carteiraPrincipalId) === activeWalletId)),
    [activeWalletId, bills, carteiraPrincipalId]
  );
  // `createGoal` (mais abaixo) já grava o `wallet_id` da carteira ativa no
  // momento da criação — os cofrinhos são pensados como algo por carteira,
  // igual lançamento/conta/cartão. Sem este filtro, o "Livre para Gastar" de
  // uma carteira descontava o valor guardado em cofrinhos de OUTRA carteira.
  const walletGoals = useMemo(
    () => (activeWalletId === 'total' ? goals : goals.filter((g) => (g.wallet_id ?? carteiraPrincipalId) === activeWalletId)),
    [activeWalletId, goals, carteiraPrincipalId]
  );
  // Compra no crédito só vira saída de caixa quando a fatura é paga — some
  // do saldo/fluxo/orçamento até lá (ver lib/wallets.ts::calcularSaldosWallets).
  // walletTransactions continua com tudo, inclusive crédito, pro CreditSummaryCard.
  const walletCashTransactions = useMemo(
    () => walletTransactions.filter((t) => !isCreditTx(t)),
    [walletTransactions]
  );

  /* "Saldo atual" e "Livre para gastar" só do mês vigente, sem saldo
     inicial e sem boleto pendente (regra 20 do AGENTS.md). O recorte do mês é
     feito dentro de `calcularSafeToSpend`, a mesma função dos widgets. */
  /* A sobra lançada já está em `transactions`; por fora entra só a legada
     (linha de cliente antigo ainda não convertida). A linha "Inclui sobra" do
     card soma as duas para mostrar quanto do saldo veio do mês passado. */
  const safeToSpend = useMemo(() => {
    const r = calcularSafeToSpend(lancamentosDaCarteira(transactions, creditCards, activeWalletId, carteiraPrincipalId), walletGoals, new Date(`${hojeDaSobra}T12:00:00`), { cards: creditCards, payments: invoicePayments ?? [], sobraConfirmada: sobraParaOLivre(sobraDoMes, userId, hojeDaSobra.slice(0, 7), activeWalletId, carteiraPrincipalId) });
    const lancada = sobraLancadaNoMes(sobraDoMes, lancamentosDaCarteira(transactions, creditCards, activeWalletId, carteiraPrincipalId), userId, hojeDaSobra.slice(0, 7));
    return lancada > 0 ? { ...r, sobraConfirmada: Math.round((r.sobraConfirmada + lancada) * 100) / 100 } : r;
  }, [transactions, creditCards, activeWalletId, walletGoals, invoicePayments, sobraDoMes, userId, hojeDaSobra, carteiraPrincipalId]);
  const livreCarregando = carregandoFontesLivre || carregandoSobra || sobraForaDaLista === 'conferindo';
  const livreSemFonte = !fontesLivreDisponiveis || erroSobra || sobraForaDaLista === 'ausente';
  /* Recarregando, o card segue com o último conjunto completo (22/12/2026). */
  const livreRetratado = useRetratoDoLivre({
    dono: isDemoMode ? undefined : userId, hoje: hojeDaSobra, carteiraId: activeWalletId, carteiraConhecida: selecaoConhecida,
    carregando: livreCarregando, semFonte: livreSemFonte,
    principalId: carteiraPrincipalId, transactions, creditCards, goals, sobraDoMes,
  });
  // O núcleo resolve séries e ciclos com o histórico completo antes de filtrar a carteira.
  const comprometimentoFuturo = useMemo(
    () => invoicePayments === null ? [] : projetarComprometimentoFuturo(transactions, bills, 6, new Date(), {
      cards: creditCards,
      payments: invoicePayments,
      walletId: activeWalletId,
    }),
    [transactions, bills, creditCards, invoicePayments, activeWalletId]
  );
  const sugestaoEvolucao = useMemo(
    () =>
      diagnostico
        ? sugerirEvolucaoArquetipo(walletCashTransactions, walletBills, budgets, diagnostico.arquetipo.id)
        : null,
    [diagnostico, walletCashTransactions, walletBills, budgets]
  );
  const arquetipoSugerido = sugestaoEvolucao?.mudou ? ARQUETIPOS[sugestaoEvolucao.sugeridoId] : null;

  // Transações estritamente do mês selecionado
  const monthTransactions = useMemo(
    () => walletCashTransactions.filter((t) => isSameMonth(t.occurred_on, selectedYear, selectedMonth)),
    [walletCashTransactions, selectedYear, selectedMonth]
  );
  const { totalIn, totalOut } = useMemo(
    () => ({
      totalIn: monthTransactions.filter((t) => t.type === 'in').reduce((s, t) => s + Number(t.amount), 0),
      totalOut: monthTransactions.filter((t) => t.type === 'out').reduce((s, t) => s + Number(t.amount), 0),
    }),
    [monthTransactions]
  );
  const flowSummary =
    chartView === 'in'
      ? { text: `+ R$${formatMoney(totalIn)}`, color: theme.up }
      : chartView === 'out'
      ? { text: `− R$${formatMoney(totalOut)}`, color: theme.down }
      : { text: `no mês ${totalIn - totalOut >= 0 ? '+' : '−'} R$${formatMoney(Math.abs(totalIn - totalOut))}`, color: theme.inkFaint };

  /* `today` entra no memo em vez de ser recalculado a cada render: a tela
     recarrega `bills` a cada foco (useFocusEffect → load()), então a virada
     de dia sempre chega junto com dado novo. */
  const dueThisWeek = useMemo(() => {
    return boletosDaSemana(walletBills, new Date());
  }, [walletBills]);
  /* Web larga: o card de Vence esta semana estica até a base da faixa (item
     16 da densidade). O espaço que sobra mostra as próximas contas em aberto
     depois da semana, até três, da mesma lista de contas; nada inventado. */
  const proximosBoletos = useMemo(() => {
    const naSemana = new Set(dueThisWeek.map((b) => b.id));
    return walletBills
      .filter((b) => b.status !== 'paid' && !naSemana.has(b.id))
      .sort((a, b) => a.due_date.localeCompare(b.due_date))
      .slice(0, 3);
  }, [walletBills, dueThisWeek]);

  /* Gasto por categoria do mês. Alimenta DUAS seções — o donut e a barra de
     progresso de cada orçamento —, por isso é memo próprio em vez de ficar
     dentro do cálculo do donut. */
  const categoriaInicio = `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}-01`;
  const categoriaFim = `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}-${new Date(selectedYear, selectedMonth + 1, 0).getDate()}`;
  const categorias = useCategorias(categoriaInicio, categoriaFim, isDemoMode, DEMO_TRANSACTIONS);
  const { visao: visaoCategoria, mudar: mudarVisaoCategoria } = useVisaoCategorias();
  const fatiasCategorias = categorias.resultado ? categoriasDaVisao(categorias.resultado.consumo, visaoCategoria) : [];
  const byCategory = Object.fromEntries(fatiasCategorias.map(c => [c.name, { amount: c.value, color: c.color ?? theme.down }]));
  useEffect(() => {
    if (!userId || isDemoMode || loading || onboardingOpen || !categorias.resultado) return;
    let ativo = true;
    void consumirAvisoCategorias(userId).then(mostrar => {
      if (ativo && mostrar) triggerToast(semViuva('As categorias agora incluem compras no crédito. Seus tetos continuam iguais.'));
    });
    return () => { ativo = false; };
  }, [userId, isDemoMode, loading, onboardingOpen, !!categorias.resultado]);
  function abrirCategoria(category: string) {
    abrirCategoriaNaAba(categorias.resultado, category, visaoCategoria, destino => router.push(destino));
  }

  /* Mesmo tratamento do donut de Gráficos: paleta validada por nome de
     categoria e TODAS as categorias com gasto, sem dobrar a cauda em
     "Outros" (Gabriel, 08/12/2026: "na home, todas as categorias precisam
     aparecer"). */
  const pieData: PieSlice[] = useMemo(
    () =>
      prepararFatias(
        /* Valor em reais, não porcentagem: o `PieChart` calcula a fatia e o
           rótulo a partir do valor, e a legenda usa `percentualDaFatia` sobre
           o mesmo total. Entregar porcentagem já arredondada aqui fazia os
           dois números divergirem em um ponto (auditoria de 17/09/2026). */
        Object.entries(byCategory).map(([name, info]) => ({
          name,
          color: info.color,
          value: info.amount,
        })),
        TODAS_AS_FATIAS
      ),
    [byCategory]
  );

  /* O mesmo total que o `PieChart` usa por dentro (a soma das fatias que ele
     recebeu), para a legenda não calcular a porcentagem sobre outra base. */
  const totalPie = useMemo(() => pieData.reduce((soma, fatia) => soma + fatia.value, 0), [pieData]);
  const percentuais = blocosEmCard ? [] : percentuaisDaLegenda(pieData, totalPie);

  /* Categoria em foco no card do celular: tocar na legenda ou na fatia mostra
     o valor dela em R$ no título; tocar de novo, ou fora, volta ao total.
     Só existe no celular (a web larga mantém a legenda vertical que abre a
     categoria direto) e cai sozinha se a categoria sair dos dados. */
  const [fatiaEmFoco, setFatiaEmFoco] = useState<string | null>(null);
  const alternarFoco = useCallback((nome: string) => setFatiaEmFoco(atual => (atual === nome ? null : nome)), []);
  useEffect(() => { setFatiaEmFoco(null); }, [selectedYear, selectedMonth, visaoCategoria]);
  const fatiaFocada = !blocosEmCard && fatiaEmFoco ? pieData.find(seg => seg.name === fatiaEmFoco) ?? null : null;
  const categoriaFocada = fatiaFocada ? categoriaDaFatia(fatiaFocada, fatiasCategorias, TODAS_AS_FATIAS) : null;
  // Conserva a altura do título para o segundo toque cair na mesma linha.
  const [alturaCabCategoria, setAlturaCabCategoria] = useState(0);
  const valorCategoria = fatiaFocada?.value ?? totalPie;
  // Leitura de cima para baixo, na mesma ordem decrescente do gráfico.
  const metadeLegenda = Math.ceil(pieData.length / 2);
  const colunasLegenda = pieData.length <= 1 ? [pieData] : [pieData.slice(0, metadeLegenda), pieData.slice(metadeLegenda)];
  /* Duas colunas só quando a célula comporta o nome mais longo e o % em uma
     linha. Com o respiro de 12 da pílula (21/12/2026), o limite fixo de 340
     deixava "Alimentação" e "Assinaturas" partidos no meio a 360. A conta usa
     a largura medida da legenda e a largura média de um caractere da Neue
     Machina no tamanho da legenda (~0,68 em, medido no navegador). */
  const [larguraLegenda, setLarguraLegenda] = useState(0);
  const legendaEmUmaColuna = (() => {
    if (pieData.length <= 1) return false;
    if (larguraLegenda <= 0) return legendaUmaColuna;
    const caracteres = Math.max(...pieData.map((seg, i) => seg.name.length + `${percentuais[i] ?? 100}%`.length));
    const textoPrecisa = caracteres * 0.68 * fonteLegenda * (escalaFonte || 1);
    const enfeitePrecisa = 2 * spacing.md + 6 + spacing.xs + spacing.sm;
    return (larguraLegenda - spacing.sm) / 2 < textoPrecisa + enfeitePrecisa;
  })();

  // Da mais usada para a menos usada, com as criadas pela pessoa e "Outros" no fim.
  const quickCategories = useMemo(() => {
    const expenseCounts: Record<string, number> = {};
    transactions.filter((t) => t.type === 'out').forEach((t) => {
      expenseCounts[t.category] = (expenseCounts[t.category] || 0) + 1;
    });
    const daConta = isDemoMode ? [] : categoriasDaConta;
    const lista: { name: string; color: string; icon?: string | null }[] = [
      ...CATEGORIES.map((c) => daConta.find((d) => d.name === c.name) ?? c).filter((c) => categoriaServeAoTipo(c.name, true, 'out')),
      ...daConta.filter((d) => d.type !== 'in' && !CATEGORIES.some((c) => c.name === d.name)),
    ];
    return outrosPorUltimo(lista.sort((a, b) => (expenseCounts[b.name] || 0) - (expenseCounts[a.name] || 0)), (c) => c.name);
  }, [transactions, categoriasDaConta, isDemoMode]);

  if (loading) {
    /* Rede lenta: o Livre guardado no aparelho aparece antes da resposta, no
       lugar em que vai ficar. Só quando ele abre a Início da pessoa. */
    livreNaAbertura.current = !!livreRetratado && layoutConhecido && !webLarga && layoutNaTela.find((b) => b.visible)?.key === 'saldo';
    return (
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
        <EsqueletoRecarga
          variante="inicio"
          estilo={reguas.conteudo}
          topo={!webLarga}
          heroi={livreNaAbertura.current && livreRetratado ? <SafeToSpendCard data={livreRetratado} /> : undefined}
        />
      </SafeAreaView>
    );
  }

  function openTxModal(type: TxType, prefillCat?: string) {
    setEditingTxId(null);
    setTxType(type);
    setTxDesc('');
    setTxAmount('');
    /* Só a categoria pedida de propósito (atalho com categoria); sem ela, o
       formulário abre sem nenhuma e pergunta ao salvar. Nunca uma padrão. */
    const catObj = prefillCat ? (quickCategories.find((c) => c.name === prefillCat) ?? CATEGORIES.find((c) => c.name === prefillCat)) : undefined;
    setTxCategory(catObj?.name ?? '');
    setTxCatColor(catObj?.color ?? '');

    const isCurrent = selectedYear === now.getFullYear() && selectedMonth === now.getMonth();
    const pad = (n: number) => String(n).padStart(2, '0');
    const initialDate = isCurrent ? todayISO() : `${selectedYear}-${pad(selectedMonth + 1)}-01`;
    setTxDate(initialDate);

    setTxRecurring(false);
    setTxSheetOpen(true);
  }


  function openTxEdit(tx: Transaction) {
    setEditingTxId(tx.id);
    setTxType(tx.type);
    setTxDesc(tx.description);
    setTxAmount(formatMoney(Number(tx.amount)));
    setTxCategory(tx.category);
    setTxCatColor(tx.color);
    setTxDate(tx.occurred_on);
    setTxRecurring(!!tx.recurring);
    setTxSheetOpen(true);
  }

  function openBillModal() {
    setBillDesc('');
    setBillAmount('');
    // Sem categoria padrão: o formulário pergunta ao salvar.
    setBillCategory('');
    setBillCatColor('');
    setBillDueDate(todayISO());
    setBillRecurring(false);
    setBillSheetOpen(true);
  }

  async function handleSaveTx(v: ValoresLancamento, editingTxId: string | null) {
    const val = parseAmount(v.amount);
    if (!val || val <= 0) {
      Alert.alert('Informe um valor válido');
      return;
    }

    if (isDemoMode) {
      // Modo de exemplo é só uma "lente" de exploração — nunca deve tocar o banco real.
      if (editingTxId) {
        setTransactions((prev) =>
          prev.map((t) =>
            t.id === editingTxId
              ? { ...t, type: v.type, description: v.description.trim() || 'Sem descrição', amount: val, category: v.category, color: v.color, occurred_on: v.occurred_on, recurring: v.recurring }
              : t
          )
        );
        triggerToast('Lançamento atualizado (exemplo)');
      } else {
        setTransactions((prev) => [
          {
            id: `demo-local-${Date.now()}`,
            user_id: 'demo',
            type: v.type,
            description: v.description.trim() || (v.type === 'in' ? 'Entrada' : 'Saída'),
            amount: val,
            category: v.category,
            color: v.color,
            occurred_on: v.occurred_on,
            recurring: v.recurring,
            parent_id: null,
            created_at: new Date().toISOString(),
          },
          ...prev,
        ]);
        triggerToast('Lançamento salvo (exemplo)');
      }
      hapticSuccess();
      setTxSheetOpen(false);
      return;
    }

    setTxSaving(true);
    try {
      if (editingTxId) {
        await updateTransaction(editingTxId, {
          type: v.type,
          description: v.description.trim() || 'Sem descrição',
          amount: val,
          category: v.category,
          color: v.color,
          occurred_on: v.occurred_on,
          recurring: v.recurring,
          wallet_id: v.wallet_id,
        });
        triggerToast('Lançamento atualizado');
      } else {
        const entradaLancamento = {
          type: v.type,
          description: v.description.trim() || (v.type === 'in' ? 'Entrada' : 'Saída'),
          amount: val,
          category: v.category,
          color: v.color,
          occurred_on: v.occurred_on,
          recurring: v.recurring,
          wallet_id: v.wallet_id,
        };
        /* Sem rede, o lançamento entra na fila em vez de sumir com um
           alerta (visto em vídeo em 11/09/2026: "Erro ao salvar / Usuário não
           autenticado" em modo avião, e o valor digitado foi perdido). O
           `guardado` só vem depois da fila gravada, e o item já aparece nas
           listas (`juntarPendentes`). */
        const { guardado } = await salvarOuGuardarNoAparelho(entradaLancamento);
        triggerToast(guardado ? 'Sem conexão. Lançamento salvo no aparelho' : 'Lançamento salvo');
      }
      hapticSuccess();
      setTxSheetOpen(false);
      load();
    } catch (e: any) {
      Alert.alert('Erro ao salvar', mensagemErro(e));
    } finally {
      setTxSaving(false);
    }
  }

  async function handleSaveBill() {
    const val = parseAmount(billAmount);
    if (!val || val <= 0) {
      Alert.alert('Informe um valor válido');
      return;
    }

    if (isDemoMode) {
      setBills((prev) => [
        {
          id: `demo-local-${Date.now()}`,
          user_id: 'demo',
          description: billDesc.trim() || 'Sem descrição',
          amount: val,
          category: billCategory,
          color: billCatColor,
          due_date: billDueDate,
          status: 'due',
          recurring: billRecurring,
          paid_transaction_id: null,
          created_at: new Date().toISOString(),
        },
        ...prev,
      ]);
      hapticSuccess();
      setBillSheetOpen(false);
      triggerToast('Boleto / Conta salva (exemplo)');
      return;
    }

    setBillSaving(true);
    const entradaBoleto = {
      description: billDesc.trim() || 'Sem descrição',
      amount: val,
      category: billCategory,
      color: billCatColor,
      due_date: billDueDate,
      recurring: billRecurring,
      wallet_id: activeWallet?.id ?? wallets.find((w) => w.is_default)?.id ?? wallets[0]?.id ?? null,
    };
    try {
      try {
        await addBill(entradaBoleto);
        triggerToast('Boleto / Conta salva');
      } catch (erroInterno) {
        // Sem rede o boleto entra na fila em vez de sumir com o formulário.
        if (!isLikelyNetworkError(erroInterno)) throw erroInterno;
        await enfileirarPendente<Bill>('boleto', entradaBoleto, {
          id: novoIdLocal(),
          user_id: 'local',
          description: entradaBoleto.description,
          amount: entradaBoleto.amount,
          category: entradaBoleto.category,
          color: entradaBoleto.color,
          due_date: entradaBoleto.due_date,
          status: 'due',
          recurring: !!entradaBoleto.recurring,
          paid_transaction_id: null,
          wallet_id: entradaBoleto.wallet_id ?? null,
          created_at: new Date().toISOString(),
        });
        triggerToast('Sem conexão. Conta salva no aparelho');
      }
      hapticSuccess();
      setBillSheetOpen(false);
      carregarDadosLeves();
    } catch (e: any) {
      Alert.alert('Erro ao salvar conta', e.message);
    } finally {
      setBillSaving(false);
    }
  }

  function openBudgetModal(existing?: Budget) {
    setEditingBudget(!!existing);
    setBudgetCategory(existing?.category ?? CATEGORIES[0].name);
    setBudgetAmount(existing ? formatMoney(Number(existing.amount)) : '');
    setBudgetModalOpen(true);
  }

  async function handleSaveBudget() {
    const value = parseAmount(budgetAmount);
    if (!value || value <= 0) {
      Alert.alert('Informe um valor maior que zero');
      return;
    }
    const catObj = CATEGORIES.find((c) => c.name === budgetCategory) ?? CATEGORIES[0];

    if (isDemoMode) {
      setBudgets((prev) => {
        const rest = prev.filter((b) => b.category !== catObj.name);
        return [...rest, { user_id: 'demo', category: catObj.name, amount: value, color: catObj.color, updated_at: new Date().toISOString() }];
      });
      setBudgetModalOpen(false);
      triggerToast('Orçamento salvo (exemplo)');
      return;
    }

    setBudgetSaving(true);
    try {
      await upsertBudget(catObj.name, value, catObj.color);
      setBudgetModalOpen(false);
      triggerToast('Orçamento salvo');
      carregarDadosLeves();
    } catch (e: any) {
      Alert.alert('Erro ao salvar orçamento', e.message);
    } finally {
      setBudgetSaving(false);
    }
  }

  async function handleRemoveBudget() {
    if (isDemoMode) {
      setBudgets((prev) => prev.filter((b) => b.category !== budgetCategory));
      setBudgetModalOpen(false);
      triggerToast('Orçamento removido (exemplo)');
      return;
    }
    try {
      await deleteBudget(budgetCategory);
      setBudgetModalOpen(false);
      triggerToast('Orçamento removido');
      carregarDadosLeves();
    } catch (e: any) {
      Alert.alert('Erro ao remover orçamento', e.message);
    }
  }

  /* Mesma pergunta das telas de Lançamentos e Crédito (lib/excluir-lancamento.ts).
     Até 19/09/2026 esta também apagava no primeiro toque. */
  async function handleDeleteSelectedTx(tx: Transaction | null) {
    if (!tx) return;
    /* Se este lançamento pagou uma conta, apagar reabre a conta (gatilho do
       servidor), e a pergunta tem de dizer isso (L1, 08/10/2026). */
    const conta = isDemoMode ? undefined : await conferirContaPaga(tx, () => fetchBills({ status: 'paid' }));
    confirmarExclusaoDeLancamento(tx, {
      apagarEste: async () => {
        if (isDemoMode) {
          setTransactions((prev) => prev.filter((t) => t.id !== tx.id));
          hapticDelete();
          triggerToast('Lançamento excluído (exemplo)');
          return;
        }
        try {
          await deleteTransaction(tx.id);
          hapticDelete();
          triggerToast('Lançamento excluído');
          load();
        } catch (e: any) {
          Alert.alert('Erro ao excluir', e.message);
        }
      },
      apagarCompraInteira: async () => {
        const cabeca = tx.parent_id ?? tx.id;
        if (isDemoMode) {
          setTransactions((prev) => prev.filter((t) => !((t.installment_total ?? 1) > 1 && (t.id === cabeca || t.parent_id === cabeca))));
          hapticDelete();
          triggerToast('Compra excluída (exemplo)');
          return;
        }
        try {
          const apagadas = await deleteInstallmentPurchase(tx);
          hapticDelete();
          triggerToast(apagadas === 1 ? '1 parcela excluída' : `${apagadas} parcelas excluídas`);
          load();
        } catch (e: any) {
          Alert.alert('Erro ao excluir', e.message);
        }
      },
      /* "Este e os próximos": encerra a série e mantém os meses anteriores. */
      encerrarSerie: async () => {
        if (isDemoMode) {
          setTransactions((prev) => prev.filter((t) => !(t.parent_id === tx.parent_id && t.occurred_on >= tx.occurred_on)));
          hapticDelete();
          triggerToast('Repetição encerrada (exemplo)');
          return;
        }
        try {
          await encerrarSerieAPartirDe(tx);
          hapticDelete();
          triggerToast('Repetição encerrada');
          load();
        } catch (e: any) {
          Alert.alert('Erro ao encerrar a repetição', e.message);
        }
      },
    }, conta);
  }

  async function handleCreateGoal(input: { title: string; target_amount: number; color: string; icon: string; deadline: string | null }) {
    if (isDemoMode) {
      setGoals((prev) => [
        ...prev,
        {
          id: `demo-goal-${Date.now()}`,
          user_id: 'demo',
          current_amount: 0,
          created_at: new Date().toISOString(),
          ...input,
        },
      ]);
      triggerToast('Meta criada (exemplo)');
      return;
    }
    const entradaMeta = {
      ...input,
      wallet_id: activeWallet?.id ?? wallets.find((w) => w.is_default)?.id ?? wallets[0]?.id ?? null,
    };
    try {
      const novaMeta = await createGoal(entradaMeta);
      setGoals((prev) => [...prev, novaMeta]);
      triggerToast('Meta criada');
    } catch (erro) {
      // Mesmo tratamento do boleto: sem rede a meta espera, não some.
      if (!isLikelyNetworkError(erro)) throw erro;
      const pendente = await enfileirarPendente<Goal>('meta', entradaMeta, {
        id: novoIdLocal(),
        user_id: 'local',
        title: entradaMeta.title,
        target_amount: entradaMeta.target_amount,
        current_amount: 0,
        color: entradaMeta.color,
        icon: entradaMeta.icon,
        deadline: entradaMeta.deadline ?? null,
        wallet_id: entradaMeta.wallet_id ?? null,
        created_at: new Date().toISOString(),
      });
      setGoals((prev) => [...prev, pendente]);
      triggerToast('Sem conexão. Meta salva no aparelho');
    }
  }

  async function handleDepositGoal(goal: Goal, delta: number, origem: OrigemCofrinho) {
    if (isDemoMode) {
      setGoals((prev) =>
        prev.map((g) => (g.id === goal.id ? movimentarCofrinhoLocal(g, delta, origem) : g))
      );
      hapticSuccess();
      triggerToast(delta >= 0 ? 'Guardado no cofrinho (exemplo)' : 'Resgatado do cofrinho (exemplo)');
      return;
    }
    const atualizada = await depositToGoal(goal, delta, origem);
    setGoals((prev) => prev.map((g) => (g.id === goal.id ? atualizada : g)));
    hapticSuccess();
    triggerToast(delta >= 0 ? 'Guardado no cofrinho' : 'Resgatado do cofrinho');
    try {
      const xpAtualizado = (await fetchGamification()).lifetime_xp;
      setLifetimeXp(xpAtualizado);
    } catch (erro) {
      if (!isLikelyNetworkError(erro)) console.error('[inicio] atualização de XP após cofrinho falhou', erro);
    }
  }

  async function handleUpdateGoal(goal: Goal, input: { title: string; target_amount: number; color: string; icon: string; deadline: string | null }) {
    if (isDemoMode) {
      setGoals((prev) => prev.map((g) => (g.id === goal.id ? { ...g, ...input } : g)));
      triggerToast('Meta atualizada (exemplo)');
      return;
    }
    const atualizada = await updateGoal(goal.id, input);
    setGoals((prev) => prev.map((g) => (g.id === goal.id ? atualizada : g)));
    triggerToast('Meta atualizada');
  }

  async function handleLayoutChange(novo: HomeBlockConfig[]) {
    const carga = cargaLayoutRef.current;
    carga.geracao++;
    if (!isDemoMode) await salvarLayoutHome(novo);
    if (cargaLayoutRef.current !== carga) return;
    carga.geracao++;
    setHomeLayout(novo);
  }

  async function handleModeloWebChange(novo: HomePreset) {
    const carga = cargaLayoutRef.current;
    carga.geracao++;
    if (!isDemoMode) await salvarModeloWeb(novo);
    if (cargaLayoutRef.current !== carga) return;
    carga.geracao++;
    setModeloWeb(novo);
  }


  async function handleDeleteGoal(goal: Goal) {
    if (isDemoMode) {
      setGoals((prev) => prev.filter((g) => g.id !== goal.id));
      triggerToast('Meta removida (exemplo)');
      return;
    }
    await deleteGoal(goal.id);
    triggerToast('Meta removida');
    carregarDadosLeves();
  }

  // Só monta listas e gráficos dos blocos que o modelo exibe.
  const HOME_BLOCOS: Record<HomeBlockConfig['key'], () => React.ReactNode> = {
    saldo: () => (
      <View
        ref={(n) => {
          tourRefs.current.saldo = n;
        }}
        style={blocosEmCard && styles.cresceNaGrade}
        collapsable={false}
      >
        <SafeToSpendCard carregando={livreCarregando && !livreRetratado} indisponivel={livreSemFonte && !livreRetratado} data={livreRetratado ?? safeToSpend} sugestaoArquetipo={arquetipoSugerido} destaque={entradasNoCabecalho} />
      </View>
    ),
    cofrinhos: () => {
      const carrossel = (
        <GoalsCarousel
          goals={walletGoals}
          lifetimeXp={lifetimeXp}
          onCreateGoal={handleCreateGoal}
          onUpdateGoal={handleUpdateGoal}
          onAbrirDeposito={abrirDeposito}
          onDeleteGoal={handleDeleteGoal}
          emCard={blocosEmCard}
        />
      );
      return blocosEmCard ? <SuperficieVidro semPadding variante="cartao" style={estiloCard}>{carrossel}</SuperficieVidro> : carrossel;
    },
    atalhos: () => blocosEmCard ? (
      /* Web larga: faixa fina de 12 colunas em uma linha (escolha do Gabriel,
         07/12/2026). As 8 categorias padrão cabem inteiras; quem cadastrar
         muitas extras ganha rolagem com setas, que só aparecem com overflow. */
      <SuperficieVidro semPadding variante="cartao" style={[styles.card, styles.faixaChips]}>
        <Text style={[styles.cardLabel, styles.cardLabelCompacto, styles.faixaChipsRotulo]}>Categorias rápidas</Text>
        <ScrollView
          ref={quickChipsScrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.faixaChipsTrilho}
          onLayout={(e) => setLarguraFaixaChips(e.nativeEvent.layout.width)}
          onContentSizeChange={(w) => setLarguraChips(w)}
          onScroll={(e) => { quickChipsScrollX.current = e.nativeEvent.contentOffset.x; }}
          scrollEventThrottle={16}
          contentContainerStyle={styles.faixaChipsLinha}
        >
          {quickCategories.map((c) => (
            <ChipCategoria key={c.name} compacto categoria={c.name} icone={c.icon} cor={c.color} onPress={() => openTxModal('out', c.name)}>{c.name}</ChipCategoria>
          ))}
        </ScrollView>
        {faixaChipsTransborda && (
          <View style={{ flexDirection: 'row', gap: spacing.fio }}>
            <AppPressable
              style={({ hovered }) => [styles.carouselArrow, styles.carouselArrowFaixa, hovered && styles.carouselArrowHover]}
              onPress={() => scrollQuickChips(-1)}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Categorias anteriores"
            >
              <IconeGrana nome="voltar" tamanho={14} cor={theme.inkSoft} />
            </AppPressable>
            <AppPressable
              style={({ hovered }) => [styles.carouselArrow, styles.carouselArrowFaixa, hovered && styles.carouselArrowHover]}
              onPress={() => scrollQuickChips(1)}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Próximas categorias"
            >
              <IconeGrana nome="avancar" tamanho={14} cor={theme.inkSoft} />
            </AppPressable>
          </View>
        )}
      </SuperficieVidro>
    ) : (
      /* Celular: no mesmo cartão dos outros blocos da Início (20/12/2026). */
      <SuperficieVidro semPadding variante="cartao" style={estiloCard}>
        <View style={styles.quickChipsHeadRow}>
          <Text style={estiloRotulo}>Categorias rápidas</Text>
          {/* Mesma solução do carrossel de cofrinhos: sem scrollbar do
              sistema (fora da identidade visual), setinhas só na web, onde
              não existe gesto de arrastar com o mouse. */}
          {Platform.OS === 'web' && (
            <View style={{ flexDirection: 'row', gap: spacing.fio }}>
              <AppPressable
                style={({ hovered }) => [styles.carouselArrow, hovered && styles.carouselArrowHover]}
                onPress={() => scrollQuickChips(-1)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Categorias anteriores"
              >
                <IconeGrana nome="voltar" tamanho={16} cor={theme.inkSoft} />
              </AppPressable>
              <AppPressable
                style={({ hovered }) => [styles.carouselArrow, hovered && styles.carouselArrowHover]}
                onPress={() => scrollQuickChips(1)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Próximas categorias"
              >
                <IconeGrana nome="avancar" tamanho={16} cor={theme.inkSoft} />
              </AppPressable>
            </View>
          )}
        </View>
        <ScrollView
          ref={quickChipsScrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          onScroll={(e) => { quickChipsScrollX.current = e.nativeEvent.contentOffset.x; }}
          scrollEventThrottle={16}
          contentContainerStyle={styles.quickChipsRow}
        >
          {quickCategories.map((c) => (
            <ChipCategoria key={c.name} categoria={c.name} icone={c.icon} cor={c.color} onPress={() => openTxModal('out', c.name)}>{c.name}</ChipCategoria>
          ))}
        </ScrollView>
      </SuperficieVidro>
    ),
    fluxo: () => (
      <SuperficieVidro semPadding variante="cartao" style={estiloCard}>
        <View style={styles.cardHeadRow}>
          <Text style={estiloRotulo}>Fluxo financeiro</Text>
          <PrivacyValue>
            <Text style={[estiloValorCab, { color: flowSummary.color }]}>{flowSummary.text}</Text>
          </PrivacyValue>
        </View>

        <View style={blocosEmCard ? styles.filtrosLadoALado : { gap: cabecalhoLateral ? spacing.lg : spacing.sm }}>
          <SegmentedTabs
            style={blocosEmCard ? { flex: 1 } : undefined}
            options={[
              { key: 'month', label: 'Mês' },
              { key: '7days', label: '7 Dias' },
              { key: 'year', label: 'Ano' },
            ]}
            value={chartPeriod}
            onChange={(p) => setChartPeriod(p as ChartPeriod)}
          />

          {blocosEmCard && <View style={styles.fioEntreFiltros} />}
          <SegmentedTabs
            style={blocosEmCard ? { flex: 1 } : undefined}
            options={[
              { key: 'in', label: 'Entradas' },
              { key: 'out', label: 'Saídas' },
              { key: 'both', label: 'Ambos' },
            ]}
            value={chartView}
            onChange={(v) => setChartView(v as ChartView)}
          />
        </View>

        <FlowChart
          transactions={
            chartView === 'in'
              ? walletCashTransactions.filter((t) => t.type === 'in')
              : chartView === 'out'
              ? walletCashTransactions.filter((t) => t.type === 'out')
              : walletCashTransactions
          }
          period={chartPeriod}
          year={selectedYear}
          month={selectedMonth}
          altura={blocosEmCard ? 124 : undefined}
          preencher={blocosEmCard}
        />
      </SuperficieVidro>
    ),
    categoria: () => (
      <SuperficieVidro semPadding variante="cartao"
        style={estiloCard}
        ref={(n) => {
          tourRefs.current.graficos = n;
        }}
        collapsable={false}
      >
        <View
          style={[styles.cardHeadRow, fatiaFocada && { flexWrap: 'nowrap', minHeight: alturaCabCategoria }]}
          onLayout={fatiaFocada || blocosEmCard ? undefined : e => setAlturaCabCategoria(e.nativeEvent.layout.height)}
        >
          {fatiaFocada ? (
            /* O título abre a categoria selecionada. */
            <AppPressable
              scaleOnPress={false}
              style={styles.focoCab}
              disabled={!categoriaFocada}
              onPress={() => { if (categoriaFocada) abrirCategoria(categoriaFocada); }}
              accessibilityRole="button"
              accessibilityLabel={`Abrir ${fatiaFocada.name}`}
            >
              <View style={[styles.dot, styles.dotFaixa, { backgroundColor: fatiaFocada.color }]} />
              <Text style={[estiloRotulo, styles.focoCabNome]}>{semViuva(fatiaFocada.name)}</Text>
              {categoriaFocada ? <IconeGrana nome="avancar" tamanho={14} cor={theme.inkSoft} /> : null}
            </AppPressable>
          ) : (
            <Text style={estiloRotulo}>Gastos por categoria</Text>
          )}
          <PrivacyValue style={fatiaFocada ? styles.focoCabValor : undefined}>
            <Text style={[estiloValorCab, { color: theme.down }]} accessibilityLiveRegion="polite">
              {!categorias.resultado
                ? 'Indisponível agora'
                : blocosEmCard
                  ? formatBRL(fatiasCategorias.reduce((s, c) => s + c.value, 0), '−')
                  : '−\u00a0R$' + formatMoney(valorCategoria)}
            </Text>
          </PrivacyValue>
        </View>

        <View style={!blocosEmCard && larguraJanela <= 370 && styles.contextoEstreito}>
          <CategoriasContexto compacto={blocosEmCard} visao={visaoCategoria} onChange={mudarVisaoCategoria} resultado={categorias.resultado} erro={categorias.erro} carregar={categorias.carregar} />
        </View>
        {!categorias.resultado ? null : pieData.length === 0 ? (
          <Text style={styles.emptyText}>{semViuva(visaoCategoria === 'tudo' ? 'Nenhum gasto registrado ainda.' : 'Nenhum gasto nesta visão.')}</Text>
        ) : blocosEmCard ? (
          /* Web larga: rosca ao lado de uma legenda vertical, no lugar da
             rosca grande com chips embaixo (o bloco tinha 553 px). */
          <View style={styles.pieLadoALado}>
            <EntradaRosca>
              <PieChart data={pieData} size={larguraJanela >= ROSCA_AMPLA_DESDE ? ROSCA_WEB_LARGA_AMPLA : ROSCA_WEB_LARGA} />
            </EntradaRosca>
            <View style={styles.legendaVertical}>
              {pieData.map((seg) => {
                const categoria = categoriaDaFatia(seg, fatiasCategorias, TODAS_AS_FATIAS);
                const conteudo = <>
                  <View style={styles.legendaVerticalNome}>
                    <View style={[styles.dot, styles.dotFaixa, { backgroundColor: seg.color }]} />
                    <Text style={styles.legendaVerticalTexto} numberOfLines={1}>{seg.name}</Text>
                  </View>
                  <Text style={styles.legendaVerticalPct}>{percentualDaFatia(seg.value, totalPie)}%</Text>
                </>;
                return categoria ? (
                  <AppPressable key={seg.name} style={({ hovered }) => [styles.legendaVerticalLinha, hovered && styles.budgetRowHover]} onPress={() => abrirCategoria(categoria)} accessibilityRole="button">{conteudo}</AppPressable>
                ) : (
                  <View key={seg.name} style={styles.legendaVerticalLinha}>{conteudo}</View>
                );
              })}
            </View>
          </View>
        ) : (
          /* Celular: rosca acima das duas colunas, com o valor no título.
             Tocar no vão do card, fora das células e das fatias, solta o foco.
             View com responder, não Pressable: na web um Pressable vira
             <button>, e um <button> desabilitado engole o clique dos botões
             de dentro (célula e fatia paravam de responder). */
          <View
            style={styles.pieCompacta}
            onStartShouldSetResponder={e => {
              // Na web o clique da fatia vem depois do release. Limpar antes
              // faria o segundo toque selecionar a mesma fatia outra vez.
              const alvo = e.target as unknown as { nodeName?: string };
              return fatiaFocada !== null && !(Platform.OS === 'web' && alvo.nodeName === 'path');
            }}
            onResponderRelease={() => setFatiaEmFoco(null)}
          >
            <EntradaRosca>
              <PieChart data={pieData} size={tamanhoRosca} rotulos={false} percentuais={percentuais} destaque={fatiaFocada?.name ?? null} onPressFatia={alternarFoco} />
            </EntradaRosca>
            <View style={[styles.legendaDupla, legendaEmUmaColuna && styles.legendaUmaColuna]} onLayout={e => { const largura = Math.round(e.nativeEvent.layout.width); setLarguraLegenda(atual => (Math.abs(atual - largura) < 2 ? atual : largura)); }}>
              {colunasLegenda.map((coluna, i) => (
                <View key={i} style={[styles.legendaDuplaColuna, legendaEmUmaColuna && styles.legendaColunaInteira]}>
                  {coluna.map((seg, j) => {
                    const ativa = fatiaFocada?.name === seg.name;
                    const pct = percentuais[i * metadeLegenda + j];
                    return (
                      <AppPressable
                        key={seg.name}
                        scaleOnPress={false}
                        style={({ hovered }) => [styles.legendaDuplaCelula, hovered && styles.budgetRowHover, ativa && styles.legendaDuplaAtiva]}
                        onPress={() => alternarFoco(seg.name)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: ativa }}
                        accessibilityLabel={`${seg.name}, ${pct}%`}
                        accessibilityHint={ativa ? 'Voltar ao total' : 'Mostrar o valor no título'}
                      >
                        <View style={[styles.dot, styles.dotFaixa, { backgroundColor: seg.color }]} />
                        <View style={styles.legendaDuplaLinha}>
                          {/* Nome longo termina em "..." e nunca encosta no % (21/12/2026). */}
                          <Text style={[styles.legendaDuplaNome, textoLegenda]} numberOfLines={1} ellipsizeMode="tail">{seg.name}</Text>
                          <Text style={[styles.legendaDuplaPct, textoLegenda]}>{pct}%</Text>
                        </View>
                      </AppPressable>
                    );
                  })}
                </View>
              ))}
            </View>
          </View>
        )}
      </SuperficieVidro>
    ),
    orcamento: () => (
      <SuperficieVidro semPadding variante="cartao" style={estiloCard}>
        <View style={styles.cardHeadRow}>
          <Text style={estiloRotulo}>Orçamento do mês</Text>
          <View style={{ flexDirection: 'row', gap: spacing.md }}>
            <AppPressable onPress={() => setTemplatesModalOpen(true)} hitSlop={entradasNoCabecalho ? 12 : undefined}>
              <Text style={[styles.templateBudgetText, blocosEmCard && styles.textoLegendaLight]}>Modelos</Text>
            </AppPressable>
            <AppPressable onPress={() => openBudgetModal()} hitSlop={entradasNoCabecalho ? 12 : undefined}>
              <Text style={[styles.addBudgetText, blocosEmCard && styles.textoLegendaLight]}>+ Definir</Text>
            </AppPressable>
          </View>
        </View>
        {budgets.length === 0 ? (
          <Text style={styles.emptyText}>{`Nenhum orçamento definido. ${entradasNoCabecalho ? 'Clique' : 'Toque'} em "+ Definir" ou escolha "Modelos".`}</Text>
        ) : (
          categorias.resultado ? <View style={blocosEmCard ? [styles.budgetListaCompacta, budgets.length >= 4 && styles.distribuiNaGrade] : styles.budgetLista}>{budgets.map((b) => {
            const { gasto: spent, percentual: pct, excedido: over } = linhaDoTeto(
              categorias.resultado?.consumo.porCategoria.find(c => c.category === b.category), Number(b.amount)
            );
            const spentFormatted = `R$${formatMoney(spent)}`;
            const limitFormatted = `R$${formatMoney(Number(b.amount))}`;
            return (
              <AppPressable
                key={b.category}
                style={({ hovered }) => [styles.budgetRow, blocosEmCard && styles.budgetRowCompacta, hovered && styles.budgetRowHover]}
                onPress={() => openBudgetModal(b)}
              >
                <View style={styles.budgetTopLine}>
                  <View style={styles.categoryLeft}>
                    <View style={[styles.dot, { backgroundColor: b.color }]} />
                    <Text style={[styles.categoryName, blocosEmCard && styles.textoMicroRegular]}>{b.category}</Text>
                  </View>
                  {/* "R$Y de R$X" é um bloco que não parte; sem largura, quem
                      desce é o "· excedido", e nada passa da borda do cartão.
                      Mesmo estilo em todas as linhas, com ou sem teto excedido:
                      quem avisa é o "· excedido" e a barra cheia (21/12/2026). */}
                  <View style={styles.budgetAmountRow}>
                    <View style={styles.budgetAmountPar}>
                      <PrivacyValue>
                        <Text style={[styles.categoryAmount, blocosEmCard && styles.textoMicro]}>{spentFormatted}</Text>
                      </PrivacyValue>
                      <Text style={[styles.categoryAmount, blocosEmCard && styles.textoMicro]}>{'\u00A0de\u00A0'}</Text>
                      <PrivacyValue>
                        <Text style={[styles.categoryAmount, blocosEmCard && styles.textoMicro]}>{limitFormatted}</Text>
                      </PrivacyValue>
                    </View>
                    {over && <Text numberOfLines={1} style={[styles.categoryAmount, blocosEmCard && styles.textoMicro]}>{'\u00A0·\u00A0excedido'}</Text>}
                  </View>
                </View>
                <View style={[styles.budgetTrack, blocosEmCard && styles.budgetTrackCompacta]}>
                  <ProgressoAnimado fracao={pct / 100} cor={b.color} />
                </View>
              </AppPressable>
            );
          })}</View> : <Text style={styles.emptyText}>Tetos indisponíveis agora.</Text>
        )}
      </SuperficieVidro>
    ),
    credito: () => (
      <View
        ref={(n) => {
          tourRefs.current.credito = n;
        }}
        style={blocosEmCard && styles.cresceNaGrade}
        collapsable={false}
      >
        <CreditSummaryCard
          cards={activeWalletId === 'total' ? creditCards : creditCards.filter((c) => c.wallet_id === activeWalletId)}
          cartoesNaConta={creditCards.length}
          verbo={entradasNoCabecalho ? 'Clique' : 'Toque'}
          compacto={blocosEmCard}
          /* Crédito segue a carteira do CARTÃO (P11), não o wallet_id gravado
             no lançamento: mesmo filtro da tela de Crédito. */
          transactions={lancamentosDaCarteira(transactions, creditCards, activeWalletId, carteiraPrincipalId)}
          pagamentos={invoicePayments}
          year={selectedYear}
          month={selectedMonth}
          onPress={() => router.push('/credito')}
        />
      </View>
    ),
    boletos: () => (
      /* Mesmo cartão dos outros blocos também no celular (print de 20/12/2026:
         o bloco ficava solto, sem fundo nem borda). */
      <SuperficieVidro semPadding variante="cartao" style={estiloCard}>
        <View style={styles.cardHeadRow}>
          <Text style={estiloRotulo}>Vence esta semana</Text>
        </View>
        {/* Na web larga a lista da semana e as próximas contas ficam no mesmo
            contêiner, sem o respiro do card entre elas. */}
        <View style={!blocosEmCard ? styles.listaPadrao : dueThisWeek.length + proximosBoletos.length === 0 && styles.vazioNaGrade}>
        {dueThisWeek.length === 0 ? (
          <Text style={styles.emptyText}>{blocosEmCard && proximosBoletos.length > 0 ? 'Nada vence esta semana.' : 'Nenhuma conta a vencer.'}</Text>
        ) : (
          /* No card, o divisor fica só ENTRE itens: o último não ganha linha
             solta encostada na borda de baixo. */
          <View style={blocosEmCard ? undefined : styles.listaPadrao}>{dueThisWeek.map((b, i, lista) => (
            <View key={b.id} style={[styles.dueRow, blocosEmCard && styles.dueRowCompacta, i === lista.length - 1 && styles.semDivisor]}>
              <View style={{ flexShrink: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Text style={[styles.dueName, blocosEmCard && styles.textoLegenda]}>{b.description}</Text>
                  {b.recurring && (
                    <IconeGrana nome="repetir" tamanho={11} cor={theme.inkFaint} style={{ marginLeft: spacing.xs }} />
                  )}
                </View>
                <Text style={[styles.dueDate, blocosEmCard && styles.textoMicro]}>{boletoAtrasado(b, new Date()) ? 'venceu' : 'vence'} {formatDateLabel(b.due_date)}</Text>
              </View>
              <PrivacyValue>
                <Text style={[styles.dueAmount, blocosEmCard && styles.textoLegendaValor]}>{`R$${formatMoney(Number(b.amount))}`}</Text>
              </PrivacyValue>
            </View>
          ))}</View>
        )}
        {/* Próximas contas depois da semana: só aparecem no espaço que o card
            ganha ao esticar até a base da faixa, uma a uma, e nunca aumentam a
            faixa (WidgetGrid, `opcionaisDe`). Escondidas por padrão. O rótulo
            vai junto da primeira conta. */}
        {blocosEmCard && proximosBoletos.map((b, i) => (
          <View key={b.id} style={styles.opcionalGrade} {...({ dataSet: { opcionalGrade: '1' } } as object)}>
            {i === 0 && <Text style={[styles.dueDate, styles.textoMicro, styles.proximosRotulo]}>Depois desta semana</Text>}
            <View style={[styles.dueRow, styles.dueRowCompacta, i > 0 && styles.divisorAcima, styles.semDivisor]}>
              <View style={{ flexShrink: 1 }}>
                <Text style={[styles.dueName, styles.textoLegenda]}>{b.description}</Text>
                <Text style={[styles.dueDate, styles.textoMicro]}>vence {formatDateLabel(b.due_date)}</Text>
              </View>
              <PrivacyValue>
                <Text style={[styles.dueAmount, styles.textoLegendaValor]}>{`R$${formatMoney(Number(b.amount))}`}</Text>
              </PrivacyValue>
            </View>
          </View>
        ))}
        </View>
      </SuperficieVidro>
    ),
    timeline: () => (
      <SuperficieVidro semPadding variante="cartao" style={estiloCard}>
        <View style={styles.cardHeadRow}>
          <Text style={estiloRotulo}>Comprometimento futuro</Text>
        </View>
        <View style={blocosEmCard ? styles.cresceNaGrade : { minHeight: 168, justifyContent: 'center' }}>
          {invoicePayments === null ? (
            <Text style={styles.emptyText} accessibilityRole={carregandoPagamentos ? undefined : 'alert'}>
              {carregandoPagamentos ? 'Conferindo os pagamentos de fatura…' : 'Não consegui confirmar os pagamentos de fatura. Puxe a tela para tentar de novo.'}
            </Text>
          ) : comprometimentoFuturo.some((mes) => mes.incompleto) ? (
            <Text style={styles.emptyText}>Não consegui confirmar o ciclo de algumas parcelas. Puxe a tela para tentar de novo.</Text>
          ) : (
            <FutureTimelineChart meses={comprometimentoFuturo} compacto={blocosEmCard} />
          )}
        </View>
      </SuperficieVidro>
    ),
    lancamentos: () => (
      <SuperficieVidro semPadding variante="cartao" style={estiloCard}>
        {/* `larguraCheia`: com o card na largura toda (Essencial, por exemplo),
            a lista fica limitada a 8 colunas, mas o cabeçalho não, para o "Ver
            todos" encostar na borda direita do card (WidgetGrid). */}
        <View style={styles.cardHeadRow} {...(blocosEmCard ? ({ dataSet: { larguraCheia: '1' } } as object) : null)}>
          <Text style={estiloRotulo}>Últimos lançamentos</Text>
          {/* DS 2.2.1: o atalho é uma pílula com seta, como na proposta. */}
          <AppPressable onPress={() => router.push('/lancamentos')} hitSlop={8} style={styles.seeAllPill} accessibilityRole="link" accessibilityLabel="Ver todos os lançamentos">
            <Text style={[styles.seeAllText, blocosEmCard && styles.textoLegendaLight]} numberOfLines={1}>Ver todos</Text>
            <Ionicons name="arrow-forward" size={14} color={theme.inkSoft} />
          </AppPressable>
        </View>
        {walletCashTransactions.length === 0 ? (
          <Text style={styles.emptyText}>Nenhum lançamento ainda.</Text>
        ) : (
          /* No celular a lista sangra o recuo da linha para dentro do padding do
             cartão: o texto alinha com o título e o realce de toque usa a
             largura toda. */
          <View style={blocosEmCard ? undefined : styles.listaNoCartao}>{walletCashTransactions.slice(0, 5).map((t, i, lista) => (
            <AppPressable
              key={t.id}
              style={({ hovered }) => [styles.recentRow, linhaLista.recuo, !blocosEmCard && linhaLista.quebraValor, blocosEmCard && styles.recentRowCompacta, i === lista.length - 1 && styles.semDivisor, hovered && linhaLista.hover]}
              /* Ver o comentário equivalente em lancamentos.tsx: o toque longo
                 sozinho deixava editar e excluir fora do alcance de leitor de
                 tela e de teclado. */
              onPress={() => {
                setSelectedTx(t);
                setActionSheetOpen(true);
              }}
              onLongPress={() => {
                setSelectedTx(t);
                setActionSheetOpen(true);
              }}
              accessibilityHint="Abre as opções de editar e excluir este lançamento."
            >
              <View style={[styles.recentIcon, blocosEmCard && styles.recentIconCompacto, { backgroundColor: t.color + '25' }]}>
                <IconeCategoria nome={t.category} cor={t.color} />
              </View>
              {/* A categoria fica abaixo do título, sem disputar espaço com o valor. */}
              <View style={blocosEmCard ? styles.recentTextoLinha : linhaLista.textoQuebra}>
                <Text style={[styles.recentRowTitle, blocosEmCard && styles.recentRowTitleCompacto]} numberOfLines={1}>
                  {t.description && t.description.trim() ? t.description : t.category}
                </Text>
                {/* Nome da categoria em cor de tinta, não na cor da categoria.
                    Medido: a cor da categoria em 12px sobre esta superfície dá
                    de 3,60:1 (Moradia) a 4,21:1 (Lazer), abaixo dos 4,5:1 da
                    WCAG AA, e reprovava em sete das nove categorias. Quem
                    carrega a identidade da categoria na linha é o avatar
                    colorido à esquerda, que não depende de leitura. */}
                <Text style={[styles.recentRowSub, blocosEmCard && styles.recentRowSubCompacto]} numberOfLines={blocosEmCard ? 1 : undefined}>
                  {t.category} · {formatDateLabelInteira(t.occurred_on)}
                </Text>
                {t.id.startsWith('local-') && <EstadoLancamento>aguardando envio</EstadoLancamento>}
              </View>
              <View style={[styles.recentAmountRow, linhaLista.valorQuebra]}>
                <Text style={[styles.recentRowAmount, blocosEmCard && styles.textoLegendaValor, { color: t.type === 'in' ? theme.up : theme.down }]}>
                  {t.type === 'in' ? '+ ' : '− '}
                </Text>
                <PrivacyValue>
                  <Text style={[styles.recentRowAmount, blocosEmCard && styles.textoLegendaValor, { color: t.type === 'in' ? theme.up : theme.down }]}>
                    {`R$${formatMoney(Number(t.amount))}`}
                  </Text>
                </PrivacyValue>
              </View>
            </AppPressable>
          ))}</View>
        )}
      </SuperficieVidro>
    ),
  };

  /* O mesmo botão de voz, com as mesmas ações, na grade (celular, tablet,
     janela média) ou no cabeçalho (web larga). Só a aparência muda; os dois
     nunca estão montados juntos. */
  const botaoDeVoz = (
    estilo: StyleProp<ViewStyle>,
    estiloHover: StyleProp<ViewStyle>,
    estiloTexto: StyleProp<TextStyle>,
  ) => (
        <VoiceEntryButton
          emGrade={!entradasNoCabecalho}
          label="Lançar por voz"
          onSaved={() => { void load(); }}
          onRevisaoNoSino={(destino) => {
            if (destino.dono === donoDaRevisao) setDestinoVoz(destino);
          }}
          textStyle={estiloTexto}
          /* Mesmo padrão dos outros três atalhos (autor, 18/10/2026): a voz
             segue na primeira posição, sem destaque próprio. */
          iconColor={theme.ink}
          iconSize={18}
          style={estilo}
          hoverStyle={estiloHover}
          onTranscribed={(text, ref) => {
            const destino = destinoDaFala(text, wallets, creditCards);
            if (destino === 'contas') {
              router.push({ pathname: '/(app)/contas', params: { novaConta: '1', texto: text } });
              return;
            }
            if (destino === 'credito') {
              router.push({ pathname: '/(app)/credito', params: { novaCompra: '1', texto: text, ...referenciaParaParametros(ref) } });
              return;
            }
            setReferenciaDaVoz(ref);
            setVoiceText(text);
            setPasteModalOpen(true);
          }}
        />
  );

  const alturaAtalho = atalhosCompactos
    ? Math.max(touchTarget, 20 + spacing.fio + Math.ceil(lh(type.micro, 'apoio') * escalaFonte) + 2 * (spacing.xs + cardTokens.borderWidth))
    : touchTarget;
  const smartActionCells: ReactElement[] = [
    ligado('lancamento_voz') ? (
      <SuperficieVidro semPadding variante="cartao" key="lancamento-voz" style={styles.smartActionCell}>
        {botaoDeVoz(
          [styles.smartActionBtn, atalhosCompactos && styles.smartActionBtnCompacto],
          styles.smartActionBtnHover,
          [styles.smartActionText, atalhosCompactos && styles.smartActionTextCompacto],
        )}
      </SuperficieVidro>
    ) : null,
    fotoNotaDisponivel ? (
      <SuperficieVidro semPadding variante="cartao" key="foto-nota" style={styles.smartActionCell}>
        <AppPressable
          style={({ hovered }) => [styles.smartActionBtn, atalhosCompactos && styles.smartActionBtnCompacto, hovered && styles.smartActionBtnHover]}
          onPress={() => setFotoNotaOpen(true)}
          accessibilityRole="button"
          accessibilityLabel="Fotografar nota"
        >
          <IconeGrana nome="camera" tamanho={18} cor={theme.ink} />
          <Text style={[styles.smartActionText, atalhosCompactos && styles.smartActionTextCompacto]} numberOfLines={1}>Fotografar nota</Text>
        </AppPressable>
      </SuperficieVidro>
    ) : null,
    ligado('colar_comprovante') ? (
      <SuperficieVidro semPadding variante="cartao" key="colar-comprovante" style={styles.smartActionCell}>
        <AppPressable
          style={({ hovered }) => [styles.smartActionBtn, atalhosCompactos && styles.smartActionBtnCompacto, hovered && styles.smartActionBtnHover]}
          onPress={() => setPasteModalOpen(true)}
          accessibilityRole="button"
          accessibilityLabel="Colar comprovante"
        >
          <IconeGrana nome="copiar" tamanho={18} cor={theme.ink} />
          <Text style={[styles.smartActionText, atalhosCompactos && styles.smartActionTextCompacto]} numberOfLines={1}>Colar comprovante</Text>
        </AppPressable>
      </SuperficieVidro>
    ) : null,
    ligado('importar_extrato') ? (
      <SuperficieVidro semPadding variante="cartao" key="importar-extrato" style={styles.smartActionCell}>
        <AppPressable
          style={({ hovered }) => [styles.smartActionBtn, atalhosCompactos && styles.smartActionBtnCompacto, hovered && styles.smartActionBtnHover]}
          onPress={() => setCsvModalOpen(true)}
          accessibilityRole="button"
          accessibilityLabel="Importar extrato"
        >
          <IconeGrana nome="recibo" tamanho={18} cor={theme.ink} />
          <Text style={[styles.smartActionText, atalhosCompactos && styles.smartActionTextCompacto]} numberOfLines={1}>Importar extrato</Text>
        </AppPressable>
      </SuperficieVidro>
    ) : null,
  ].filter((cell): cell is ReactElement => cell !== null);
  /* A mesma grade no app e na web (autor, 18/10/2026): linha 1 voz e foto da
     nota, linha 2 colar comprovante e importar extrato. Atalho desligado por
     flag (ou a foto, ausente na web) só encurta a grade; a ordem não muda. */
  const smartActionRows = Array.from(
    { length: Math.ceil(smartActionCells.length / 2) },
    (_, row) => smartActionCells.slice(row * 2, row * 2 + 2),
  );
  /* Menu do "Novo lançamento" da web larga: os mesmos destinos do "+"
     flutuante e, num segundo grupo, os atalhos de foto, colar e importar. */
  const entradasExtras: ItemNovoLancamento[] = [
    ...(fotoNotaDisponivel ? [{ chave: 'foto-nota', rotulo: 'Fotografar nota', icone: 'camera-outline' as const, onPress: () => setFotoNotaOpen(true) }] : []),
    ...(ligado('colar_comprovante') ? [{ chave: 'colar-comprovante', rotulo: 'Colar comprovante', icone: 'clipboard-outline' as const, onPress: () => setPasteModalOpen(true) }] : []),
    ...(ligado('importar_extrato') ? [{ chave: 'importar-extrato', rotulo: 'Importar extrato', icone: 'document-text-outline' as const, onPress: () => setCsvModalOpen(true) }] : []),
  ].map((item, i) => (i === 0 ? { ...item, grupoNovo: true } : item));
  const itensNovoLancamento: ItemNovoLancamento[] = [
    { chave: 'entrada', rotulo: 'Entrada', icone: 'arrow-up-circle-outline', cor: theme.up, onPress: () => router.push('/(app)/lancamentos?novoLancamento=in&origem=inicio') },
    { chave: 'saida', rotulo: 'Saída', icone: 'arrow-down-circle-outline', cor: theme.down, onPress: () => router.push('/(app)/lancamentos?novoLancamento=out&origem=inicio') },
    { chave: 'boleto', rotulo: 'Boleto', icone: 'receipt-outline', onPress: () => router.push('/(app)/contas?novaConta=1') },
    { chave: 'credito', rotulo: 'Compra no crédito', icone: 'card-outline', cor: theme.accent2, onPress: () => router.push('/(app)/credito?novaCompra=1') },
    ...entradasExtras,
  ];

  /* Web com barra lateral: o mês mora na faixa do topo e a saudação, na barra. */
  const seletorDeMes = (
    <MonthSelector
      noCabecalho={cabecalhoLateral}
      year={selectedYear}
      month={selectedMonth}
      onChange={(y, m) => {
        setSelectedYear(y);
        setSelectedMonth(m);
      }}
      mesesComLancamento={mesesComLancamento}
      margemInferior={0}
    />
  );

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1 }}>
      {/* Fora do ScrollView de propósito: a marca fica fixa na tela em vez de
          rolar junto com o conteúdo, para reforçar a identidade visual. */}
      <ScreenHeader
        eyebrow="Início"
        /* Sem o selo "oculto" (autor, 21/11/2026, pediu a remoção): o olho
           cortado no cabeçalho já diz que os valores estão ocultos. */
        eyebrowBadges={isDemoMode && !MODO_TESTE ? <Text style={styles.demoFlag}>exemplo</Text> : undefined}
        title={cabecalhoLateral ? 'Início' : saudacaoDoDia(nomeExibicao)}
        saudacaoCompacta
        mes={cabecalhoLateral ? seletorDeMes : undefined}
        left={cabecalhoLateral ? undefined :
          <AppPressable onPress={() => router.push('/perfil')} hitSlop={10} style={styles.avatarBtn} android_ripple={{ color: theme.hover, borderless: false, foreground: true }} accessibilityLabel="Abrir perfil">
            {perfil?.fotoUrl ? (
              <Image
                source={{ uri: perfil.fotoUrl }}
                style={styles.avatarImg}
                contentFit="cover"
                cachePolicy="disk"
                accessibilityLabel="Foto de perfil"
              />
            ) : (
              <IconeGrana nome="perfil" tamanho={ALTURA_CABECALHO} cor={theme.inkFaint} />
            )}
          </AppPressable>
        }
        right={
          <>
            <BotaoPrivacidade onAviso={triggerToast} />
            <AtalhoDeAvisos />
            <WalletPill />
            {entradasNoCabecalho && (
              <View
                ref={(n) => {
                  tourRefs.current.lancar = n;
                }}
                collapsable={false}
                style={styles.entradasCabecalho}
              >
                {ligado('lancamento_voz') && botaoDeVoz(styles.vozCabecalho, styles.vozCabecalhoHover, styles.vozCabecalhoTexto)}
                <MenuNovoLancamento itens={itensNovoLancamento} />
              </View>
            )}
          </>
        }
      />
      <FaixaOffline estilo={[reguas.conteudo, { marginTop: spacing.sm }]} />
      {!isDemoMode && session?.user.id && <ComFoco>{(inicioEmFoco) => <AvisosAConferir key={session.user.id} dono={session.user.id}
        nomeDoPerfil={nomeExibicao} bloqueado={tourOpen} emFoco={inicioEmFoco}
        destinoVoz={destinoVoz} aoConsumirDestinoVoz={consumirDestinoVoz} />}</ComFoco>}
      <LancamentosEmRevisao
        estilo={[reguas.conteudo, { marginTop: spacing.sm }]}
        aberta={revisaoAberta}
        onAbrir={() => setRevisaoAberta(true)}
        onFechar={() => setRevisaoAberta(false)}
      />


      <ScrollView ref={rolagemRef} onScroll={fabRolagem.onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={!reguas.ativa}
        style={styles.container}
        contentContainerStyle={[styles.content, reguas.conteudo, blocosEmCard && styles.contentCompacto, { paddingBottom: entradasNoCabecalho ? spacing.sm : paddingConteudoComFab }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); recarregarSobra(); void categorias.carregar(); }} tintColor={theme.ink} />}
      >
        <FaixaAssinatura />

        {/* Seletor Mês a Mês */}
        {!cabecalhoLateral && <FadeIn delay={atrasoBloco(0)} animar={!entradaInicialPronta.current}>
          {seletorDeMes}
        </FadeIn>}

        {error && <Text style={styles.errorText}>{error}</Text>}

        {/* Ações Inteligentes: todas as opções ficam visíveis na grade, sem
            depender de arrastar para descobrir o que existe. A voz continua
            sendo a primeira e única ação com destaque primário. */}
        {!entradasNoCabecalho && <FadeIn delay={atrasoBloco(1)} animar={!entradaInicialPronta.current}>
          <View
            ref={(n) => {
              tourRefs.current.lancar = n;
            }}
            collapsable={false}
          >
          <View style={[styles.smartActionsGrid, larguraJanela / escalaFonte < 300 && { marginHorizontal: -spacing.sm }]}>
            {smartActionRows.map((row, index) => (
              <View key={`smart-action-row-${index}`} style={[styles.smartActionsGridRow, { height: alturaAtalho }]}>
                {row}
                {row.length === 1 && <View style={styles.smartActionCell} />}
              </View>
            ))}
          </View>
          </View>
        </FadeIn>}

        <TransicaoMes ano={selectedYear} mes={selectedMonth}>
          <WidgetGrid
            modelo={modeloWeb}
            widgets={layoutNaTela
              .filter((b) => b.visible && (b.key !== 'cofrinhos' || ligado('cofrinhos')))
              .map((b, idx) => ({
                chave: b.key,
                conteudo: (
                  <FadeIn
                    delay={atrasoBloco(idx + (entradasNoCabecalho ? 1 : 2))}
                    animar={!entradaInicialPronta.current && !(b.key === 'saldo' && livreNaAbertura.current)}
                    style={blocosEmCard ? styles.cresceNaGrade : b.key === 'atalhos' ? styles.quickChipsSection : undefined}
                  >
                    <PrivacidadeDoBloco>{HOME_BLOCOS[b.key]()}</PrivacidadeDoBloco>
                  </FadeIn>
                ),
              }))}
          />
        </TransicaoMes>

        {/* Personalizar Início */}
        <AppPressable style={[styles.customizeBtn, entradasNoCabecalho && { marginTop: 0 }]} onPress={() => setCustomizerOpen(true)}>
          <IconeGrana nome="filtros" tamanho={14} cor={theme.inkSoft} />
          <Text style={styles.customizeBtnText}>Personalizar Início</Text>
        </AppPressable>
      </ScrollView>

      {/* Floating Action Button.

          Todo item leva para a tela dona daquele tipo de lançamento e abre o
          formulário lá, em vez de abrir um sheet aqui na Início. É o
          comportamento que o Crédito já tinha: além de ficar consistente, a
          pessoa termina o lançamento já olhando a lista onde ele acabou de
          entrar, e não numa tela que não mostra o resultado.

          Entrada e Saída vão para Movimentações (débito e Pix), Boleto para
          Contas, Crédito para Cartões. Cada destino lê o parâmetro e abre o
          próprio formulário — ver o efeito de trava única em cada tela. */}
      {!entradasNoCabecalho && <FabAnimado.View {...fabRolagem.props} style={[StyleSheet.absoluteFill, fabRolagem.props.style]}>
      <FabButton medirFab={medirFab}
        onAddIncome={() => router.push('/(app)/lancamentos?novoLancamento=in&origem=inicio')}
        onAddExpense={() => router.push('/(app)/lancamentos?novoLancamento=out&origem=inicio')}
        onAddBill={() => router.push('/(app)/contas?novaConta=1')}
        onAddCredit={() => router.push('/(app)/credito?novaCompra=1')}
      /></FabAnimado.View>}

      {/* Sheet de lançamento — mesmo componente das telas de Lançamentos e Crédito. */}
      {/* Sobra do mês passado (autor, 07/11/2026): janela flutuante, nunca bloco
          na Início. No Total e na Principal do dono, só enquanto não
          confirmada, e nunca com a tabela ainda ausente no servidor (estado
          `desligada`). Abre com a Início em foco e sem outra janela aberta. */}
      {!isDemoMode && sobraDoMes?.estado === 'pendente' && (<ComFoco>{(inicioEmFoco) => (
        <PerguntaSobraDoMes
          key={`${userId}:${sobraDoMes.mes}`}
          espera={avisosNaFrente}
          pode={carteiraIncluiSobra && sobraAdiada === false && !carregandoFontesLivre && inicioEmFoco}
          sugestao={sugerirSobraDoMesAnterior(transactions, goals, todayISO())}
          onAgoraNao={adiarSobra}
          onConfirmar={async (valor) => {
            await confirmarSobra(valor);
            notificarDadosDosWidgetsAlterados();
            triggerToast('Sobra do mês passado confirmada');
          }}
        />
      )}</ComFoco>)}
      <EstadoIsolado de={formulario}>{(f) => (
      <TransactionSheet
        visible={f.aberto}
        onClose={() => setTxSheetOpen(false)}
        modo="carteira"
        editando={!!f.editandoId}
        salvando={f.salvando}
        carteiras={wallets}
        inicial={{
          type: f.type,
          description: f.desc,
          amount: f.amount,
          category: f.category,
          color: f.catColor,
          occurred_on: f.date,
          recurring: f.recurring,
          installments: 1,
          card_id: null,
          wallet_id: transactions.find((t) => t.id === f.editandoId)?.wallet_id ?? activeWallet?.id ?? wallets.find((w) => w.is_default)?.id ?? wallets[0]?.id ?? '',
        }}
        onSalvar={(v) => handleSaveTx(v, f.editandoId)}
      />
      )}</EstadoIsolado>

      {/* Sheet: Novo Boleto */}
      <AppModal visible={billSheetOpen} transparent onRequestClose={() => setBillSheetOpen(false)}>
        <Sheet centered onClose={() => setBillSheetOpen(false)}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle} accessibilityRole="header">Nova conta a pagar</Text>
              <AppPressable onPress={() => setBillSheetOpen(false)} hitSlop={hitSlopPara(22)} accessibilityRole="button" accessibilityLabel="Fechar">
                <IconeGrana nome="fechar" tamanho={22} cor={theme.inkFaint} />
              </AppPressable>
            </View>

            <TextInput accessibilityLabel="Descrição da conta a pagar" maxLength={LIMITS.description}
              style={styles.descInput}
              placeholder="Descrição, ex.: Energia"
              placeholderTextColor={theme.inkFaint}
              value={billDesc}
              onChangeText={setBillDesc}
            />

            <View style={styles.amountRow}>
              <Text style={styles.amountPrefix}>R$</Text>
              <TextInput accessibilityLabel="Valor da conta a pagar em reais" maxLength={LIMITS.amount}
                style={styles.amountInput}
                placeholder="0,00"
                placeholderTextColor={theme.inkFaint}
                keyboardType="number-pad"
                value={billAmount}
                onChangeText={(t) => setBillAmount(formatMoneyInput(t))}
              />
            </View>


            <AppPressable
              style={styles.fieldRow}
              onPress={() => {
                setCatPickerTarget('bill');
                setCatPickerOpen(true);
              }}
            >
              <Text style={styles.fieldKey}>Categoria</Text>
              <View style={styles.fieldVal}>
                <View style={[styles.dot, { backgroundColor: billCatColor }]} />
                <Text style={styles.fieldValText}>{billCategory}</Text>
                <IconeGrana nome="avancar" tamanho={14} cor={theme.inkFaint} />
              </View>
            </AppPressable>

            <AppPressable
              style={styles.fieldRow}
              onPress={() => {
                setDatePickerOpen(true);
              }}
            >
              <Text style={styles.fieldKey}>Vencimento</Text>
              <View style={styles.fieldVal}>
                <Text style={styles.fieldValText}>{formatDateLabel(billDueDate)}</Text>
                <IconeGrana nome="avancar" tamanho={14} cor={theme.inkFaint} />
              </View>
            </AppPressable>

            <View style={styles.fieldRow}>
              <Text style={styles.fieldKey}>Conta recorrente (todo mês)</Text>
              <ToggleSwitch
                value={billRecurring}
                onToggle={() => setBillRecurring((p) => !p)}
                label="Conta recorrente"
              />
            </View>

            <AppPressable
              style={({ hovered }) => [styles.saveBtn, hovered && styles.saveBtnHover]}
              onPress={handleSaveBill}
              disabled={billSaving}
            >
              {billSaving ? <ActivityIndicator color={theme.paper} /> : <Text style={styles.saveBtnText}>Salvar conta</Text>}
            </AppPressable>
        </Sheet>
      </AppModal>

      {/* Modal de Orçamento */}
      <AppModal visible={budgetModalOpen} transparent onRequestClose={() => setBudgetModalOpen(false)}>
        <Sheet onClose={() => setBudgetModalOpen(false)}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle} accessibilityRole="header">Orçamento de {budgetCategory}</Text>
              <AppPressable onPress={() => setBudgetModalOpen(false)} hitSlop={hitSlopPara(22)} accessibilityRole="button" accessibilityLabel="Fechar">
                <IconeGrana nome="fechar" tamanho={22} cor={theme.inkFaint} />
              </AppPressable>
            </View>

            {!editingBudget && <CategoryChips value={budgetCategory} onChange={setBudgetCategory} />}

            <View style={styles.amountRow}>
              <Text style={styles.amountPrefix}>R$</Text>
              <TextInput accessibilityLabel="Valor do orçamento em reais" maxLength={LIMITS.amount}
                style={styles.amountInput}
                placeholder="0,00"
                placeholderTextColor={theme.inkFaint}
                keyboardType="number-pad"
                value={budgetAmount}
                onChangeText={(t) => setBudgetAmount(formatMoneyInput(t))}
              />
            </View>

            <AppPressable
              style={({ hovered }) => [styles.saveBtn, hovered && styles.saveBtnHover]}
              onPress={handleSaveBudget}
              disabled={budgetSaving}
            >
              {budgetSaving ? <ActivityIndicator color={theme.paper} /> : <Text style={styles.saveBtnText}>Salvar orçamento</Text>}
            </AppPressable>

            {editingBudget && (
              <AppPressable onPress={handleRemoveBudget}>
                <Text style={styles.removeBudgetText}>Remover orçamento</Text>
              </AppPressable>
            )}
        </Sheet>
      </AppModal>

      {/* Date Picker Modal */}
      <DatePickerModal
        visible={datePickerOpen}
        currentISO={billDueDate}
        title="Vencimento da conta"
        onClose={() => setDatePickerOpen(false)}
        onSelectDate={setBillDueDate}
      />

      {/* Category Picker Modal */}
      <CategoryPickerModal
        visible={catPickerOpen}
        tipo="out"
        currentCategory={catPickerTarget === 'bill' ? billCategory : budgetCategory}
        onClose={() => setCatPickerOpen(false)}
        onSelectCategory={(cat) => {
          if (catPickerTarget === 'bill') {
            setBillCategory(cat.name);
            setBillCatColor(cat.color);
          } else {
            setBudgetCategory(cat.name);
          }
        }}
      />

      {/* Item Action Sheet (Editar / Excluir) */}
      <EstadoIsolado de={acoes}>{({ aberta, tx }) => (
      <ItemActionSheet
        visible={aberta}
        title="Lançamento"
        onClose={() => setActionSheetOpen(false)}
        onEdit={() => {
          if (tx) openTxEdit(tx);
        }}
        onDelete={() => void handleDeleteSelectedTx(tx)}
      />
      )}</EstadoIsolado>

      {/* Paste Receipt Modal (também recebe a transcrição do lançamento por voz) */}
      <EstadoIsolado de={colar}>{(c) => (
      <PasteReceiptModal
        visible={c.aberta}
        initialText={c.texto}
        falaGuardada={c.falaGuardada}
        referenciaDaVoz={c.referencia}
        onClose={() => { setPasteModalOpen(false); setVoiceText(undefined); setFalaGuardadaDaRevisao(undefined); setReferenciaDaVoz(undefined); }}
        onSuccess={() => {
          triggerToast('Lançamento reconhecido e salvo');
          setVoiceText(undefined);
          setFalaGuardadaDaRevisao(undefined);
          load();
        }}
      />
      )}</EstadoIsolado>

      {/* Retrospectiva do mês fechado (abre sozinha uma vez por mês) */}
      <MonthlyWrappedModal
        visible={wrappedOpen}
        wrapped={wrapped}
        onClose={() => {
          setWrappedOpen(false);
          if (wrapped) marcarWrappedVisto(wrapped.chave);
        }}
        /* Para o PDF do último capítulo. A retrospectiva é gerada a partir da
           lista sem filtro de carteira (ver gerarMonthlyWrapped acima), então o
           documento também sai como Total: os dois precisam falar do mesmo
           recorte, senão o PDF contradiz a história que a pessoa acabou de ler. */
        transactions={transactions}
        bills={bills}
        carteira="Total"
      />

      {/* Foto da nota: valor total lido no aparelho (OCR). Na web, só na simulação de celular da landing. */}
      {fotoNotaDisponivel && (
        <EstadoIsolado de={janelas}>{({ foto }) => (
        <JanelaDaFoto
          visible={foto}
          onClose={() => setFotoNotaOpen(false)}
          onSuccess={() => {
            triggerToast('Nota fotografada e lançada');
            load();
          }}
        />
        )}</EstadoIsolado>
      )}

      {/* CSV Import Modal */}
      <EstadoIsolado de={janelas}>{({ csv }) => (
      <ImportarExtratoModal
        visible={csv}
        onClose={() => setCsvModalOpen(false)}
        onSuccess={() => {
          triggerToast('Lançamentos importados');
          load();
        }}
      />
      )}</EstadoIsolado>

      {/* Budget Templates Modal */}
      <EstadoIsolado de={janelas}>{({ orcamentos }) => (
      <BudgetTemplatesModal
        visible={orcamentos}
        onClose={() => setTemplatesModalOpen(false)}
        onSuccess={() => {
          triggerToast('Orçamento sugerido aplicado');
          carregarDadosLeves();
        }}
      />
      )}</EstadoIsolado>

      {/* Onboarding Diagnostic Modal */}
      <OnboardingModal
        visible={onboardingOpen}
        onClose={() => {
          setOnboardingOpen(false);
          markOnboardingSeen();
        }}
        onFinished={() => {
          triggerToast('Diagnóstico concluído');
          load();
          void carregarHomeLayout();
          markOnboardingSeen();
        }}
      />

      <HomeTourOverlay
        visible={tourOpen}
        steps={HOME_TOUR_STEPS}
        targets={tourTargets}
        onStepChange={aoMudarPassoTour}
        onFinish={() => {
          setTourOpen(false);
          marcarHomeTourVisto();
        }}
      />

      <DepositoCofrinho ref={depositoRef} onDepositar={handleDepositGoal} />

      <EstadoIsolado de={janelas}>{({ personalizar }) => (
      <HomeCustomizerModal
        key={session?.user.id}
        visible={personalizar}
        config={layoutNaTela}
        onChange={webLarga ? (novo) => handleModeloWebChange(modeloDoLayout(novo)) : handleLayoutChange}
        onClose={() => setCustomizerOpen(false)}
        onFalhaFechado={() => triggerToast('Não foi possível salvar a personalização')}
      />
      )}</EstadoIsolado>

      {/* Floating Animated Toast */}
      <EstadoIsolado de={toast}>{(t) => <Toast {...t} onHide={esconderToast} />}</EstadoIsolado>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: screenRhythm.padding, gap: screenRhythm.gap },
  center: { flex: 1, backgroundColor: theme.paper, alignItems: 'center', justifyContent: 'center' },
  demoFlag: {
    /* Era `fontFamily: 'monospace'` — a única violação da Only-Font Rule em
       todo o repositório, e VIVA: este é o badge "exemplo" (antes também "oculto") do
       cabeçalho da Início. A largura tabular da monoespaçada não fazia falta
       aqui: são duas palavras fixas, não número que atualiza.

       Esta correção já foi feita uma vez e se perdeu: um `git checkout --`
       para desfazer um script de entrelinha bugado levou junto a troca da
       fonte, e o relatório saiu afirmando que estava resolvido. Se for
       revertida de novo, a checagem que a pega está no corpus. */
    fontFamily: fonts.regular,
    fontSize: type.micro,
    lineHeight: lh(type.micro, 'apoio'),
    letterSpacing: tracking.pequeno,
    color: theme.inkFaint,
    borderWidth: 1,
    borderColor: theme.ruleStrong,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.icone,
    paddingVertical: 1,
  },
  customizeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.icone,
    paddingVertical: 10,
    marginTop: spacing.sm,
  },
  customizeBtnText: { color: theme.inkSoft, fontSize: type.acaoSecundaria, letterSpacing: tracking.rotulo, fontFamily: fonts.light },
  avatarBtn: { width: ALTURA_CABECALHO, height: ALTURA_CABECALHO, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, overflow: Platform.OS === 'android' ? 'hidden' : 'visible' },
  avatarImg: { width: ALTURA_CABECALHO, height: ALTURA_CABECALHO, borderRadius: radius.pill, borderWidth: 1, borderColor: theme.rule },
  errorText: { color: theme.danger, fontSize: type.apoio, letterSpacing: tracking.rotulo,
  lineHeight: lh(type.apoio, 'apoio'), fontFamily: fonts.regular },
  quickChipsSection: { gap: spacing.icone },
  quickChipsHeadRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  carouselArrow: { width: touchTarget, height: touchTarget, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  carouselArrowHover: { backgroundColor: theme.hover },
  quickChipsRow: { gap: spacing.sm, paddingVertical: spacing.xs },
  smartActionsGrid: { gap: spacing.sm, marginBottom: spacing.sm },
  /* Web larga: voz (secundário, contorno) e "Novo lançamento" (principal). */
  entradasCabecalho: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginLeft: spacing.sm },
  /* Par do HeaderAction: pílula de 36, contorno e fundo de bloco, texto Light. */
  vozCabecalho: {
    flexDirection: 'row', alignItems: 'center', gap: 4, height: 36,
    paddingHorizontal: spacing.md, borderRadius: radius.pill, borderWidth: 1, borderColor: theme.rule,
    backgroundColor: theme.paperRaised,
  },
  vozCabecalhoHover: { borderColor: theme.accent2 },
  vozCabecalhoTexto: { color: theme.inkSoft, fontSize: type.nota, letterSpacing: tracking.rotulo, fontFamily: fonts.light },
  // A coluna não depende do texto de voz. A altura reserva o ícone e uma linha.
  smartActionsGridRow: { flexDirection: 'row', gap: spacing.sm },
  smartActionCell: { flex: 1, flexBasis: 0, minWidth: 0 },
  smartActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.icone,
    minHeight: touchTarget,
    paddingVertical: spacing.xs,
    paddingHorizontal: cardTokens.padding,
    borderRadius: cardTokens.radius,
    backgroundColor: 'transparent',
    borderWidth: cardTokens.borderWidth,
    borderColor: 'transparent',
  },
  /* 360 a 390: a célula tem 153 a 168, e "Colar comprovante" a 12px pede 125 só de texto.
     Lado a lado com o ícone sobravam 111 e o rótulo cortava. Ícone em cima do rótulo
     devolve os 24 do ícone e do vão: o texto inteiro cabe na escala, sem reticências,
     e os três atalhos mudam juntos para continuarem iguais entre si. */
  smartActionBtnCompacto: { paddingHorizontal: spacing.fio, flexDirection: 'column', gap: spacing.fio },
  smartActionBtnHover: { backgroundColor: theme.hover },
  smartActionText: {
    color: theme.ink,
    fontSize: type.legenda, letterSpacing: tracking.pequeno,
    lineHeight: lh(type.legenda, 'apoio'),
    fontFamily: fonts.regular,
    textAlign: 'left',
    flexShrink: 1,
  },
  /* Zero de propósito: qualquer espaço a mais pode cortar "Colar comprovante" com fonte ampliada. */
  smartActionTextCompacto: { fontFamily: fonts.regular, fontSize: type.micro, letterSpacing: tracking.nenhum, lineHeight: lh(type.micro, 'apoio'), textAlign: 'center' },
  card: { backgroundColor: theme.paperRaised, borderRadius: cardTokens.radius, borderWidth: cardTokens.borderWidth, borderColor: theme.rule, padding: cardTokens.padding, gap: spacing.md },
  /* `flexWrap` + `rowGap`: nos cards de fluxo e de categoria o valor à
     direita (PrivacyValue/flowValue) é dinheiro real, sem limite de tamanho
     — "− R$ 123.456,78" some da mesma forma que o valor de contas.tsx
     colidia com a data ao lado. */
  cardHeadRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    rowGap: 2,
  },
  cardLabel: { ...textStyles.tituloBloco },
  flowValue: { color: theme.ink, fontSize: type.apoio, letterSpacing: tracking.rotulo,
  lineHeight: lh(type.apoio, 'apoio'), fontVariant: ['tabular-nums'], fontFamily: fonts.regular, flexShrink: 1, textAlign: 'right' },
  emptyText: { color: theme.inkFaint, fontSize: type.apoio, letterSpacing: tracking.rotulo, lineHeight: lh(type.apoio, 'corpo'), fontFamily: fonts.light },

  /* Densidade compacta da web larga (07/12/2026). Só entra com blocosEmCard;
     celular, tablet e janela média seguem com os estilos de cima. */
  contentCompacto: { paddingTop: spacing.lg, gap: screenRhythm.gap },
  /* Cada nível entre a célula da grade e a moldura cresce até a base da faixa. */
  cresceNaGrade: { flexGrow: 1 },
  /* Com 4 linhas ou mais, a sobra do cartão se divide entre elas; com menos,
     a lista fica junta no topo. */
  distribuiNaGrade: { flexGrow: 1, justifyContent: 'space-between' },
  /* Aviso de bloco vazio: no meio do cartão esticado, não preso no topo. */
  vazioNaGrade: { flexGrow: 1, alignItems: 'center', justifyContent: 'center' },
  cardCompacto: { flexGrow: 1, padding: spacing.xl, gap: spacing.sm },
  cardLabelCompacto: { ...textStyles.tituloBloco },
  flowValueCompacto: { fontSize: type.legenda, letterSpacing: tracking.pequeno, lineHeight: lh(type.legenda, 'apoio'), fontVariant: ['tabular-nums'], fontFamily: fonts.regular },
  textoMicro: { fontSize: type.micro, letterSpacing: tracking.pequeno, lineHeight: lh(type.micro, 'apoio'), fontFamily: fonts.light },
  textoMicroRegular: { fontSize: type.micro, letterSpacing: tracking.pequeno, lineHeight: lh(type.micro, 'apoio'), fontFamily: fonts.regular },
  textoLegenda: { fontSize: type.legenda, letterSpacing: tracking.pequeno, lineHeight: lh(type.legenda, 'apoio'), fontFamily: fonts.regular },
  textoLegendaValor: { fontSize: type.legenda, letterSpacing: tracking.pequeno, lineHeight: lh(type.legenda, 'valor'), fontVariant: ['tabular-nums'], fontFamily: fonts.regular },
  listaPadrao: { gap: spacing.sm },
  listaNoCartao: { marginHorizontal: -spacing.md },
  faixaChips: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: 10,
    paddingHorizontal: spacing.md,
  },
  faixaChipsRotulo: { flexShrink: 0 },
  faixaChipsTrilho: { flex: 1, minWidth: 0 },
  faixaChipsLinha: { gap: spacing.icone, alignItems: 'center' },
  dotFaixa: { width: 6, height: 6, borderRadius: 3 },
  carouselArrowFaixa: { width: 28, height: 28 },
  filtrosLadoALado: { flexDirection: 'row', alignItems: 'center' },
  /* Sem trilho nos seletores, o fio é o que separa um grupo do outro. */
  fioEntreFiltros: { width: 1, height: 16, marginHorizontal: spacing.lg, backgroundColor: theme.ruleStrong },
  pieLadoALado: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  legendaVertical: { flex: 1, minWidth: 0, gap: 4 },
  legendaVerticalLinha: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, paddingVertical: 2, paddingHorizontal: spacing.sm, marginHorizontal: -spacing.xs, borderRadius: radius.sm },
  legendaVerticalNome: { flexDirection: 'row', alignItems: 'center', gap: spacing.icone, flexShrink: 1, minWidth: 0 },
  legendaVerticalTexto: { color: theme.ink, fontSize: type.micro, letterSpacing: tracking.pequeno, lineHeight: lh(type.micro, 'apoio'), fontFamily: fonts.regular, flexShrink: 1 },
  legendaVerticalPct: { color: theme.inkFaint, fontSize: type.micro, letterSpacing: tracking.pequeno, lineHeight: lh(type.micro, 'apoio'), fontVariant: ['tabular-nums'], fontFamily: fonts.light },
  /* O vão menor e a margem devolvem o que o respiro de `budgetRow` somou: as
     linhas ficam na mesma posição e só o brilho cresce. */
  budgetLista: { gap: spacing.xs, marginVertical: -spacing.xs },
  budgetListaCompacta: { gap: 4 },
  budgetRowCompacta: { paddingVertical: 4, gap: 4, paddingHorizontal: spacing.sm, marginHorizontal: -spacing.sm },
  proximosRotulo: { marginTop: spacing.xs },
  /* Escondida até a grade da web larga ver que cabe (WidgetGrid). */
  opcionalGrade: { display: 'none', flexDirection: 'column' },
  divisorAcima: { borderTopWidth: 1, borderTopColor: theme.rule },
  budgetTrackCompacta: { height: 5 },
  dueRowCompacta: { paddingVertical: 5 },
  recentRowCompacta: { paddingVertical: spacing.sm },
  /* Linha única cada: entrelinha de título, para as cinco linhas caberem em ~260 px. */
  recentRowTitleCompacto: { fontSize: type.legenda, letterSpacing: tracking.pequeno, lineHeight: lh(type.legenda, 'titulo'), fontFamily: fonts.regular, flexShrink: 1 },
  recentRowSubCompacto: { fontSize: type.micro, letterSpacing: tracking.pequeno, lineHeight: lh(type.micro, 'titulo'), marginTop: 0, fontFamily: fonts.light, flexShrink: 1 },
  textoLegendaLight: { fontSize: type.legenda, letterSpacing: tracking.pequeno, lineHeight: lh(type.legenda, 'apoio'), fontFamily: fonts.light },
  recentIconCompacto: { width: 32, height: 32, borderRadius: 10 },
  recentTextoLinha: { flex: 1, minWidth: 0, gap: spacing.fio },

  contextoEstreito: { alignSelf: 'stretch', marginHorizontal: -spacing.icone },
  pieCompacta: { flexDirection: 'column', alignItems: 'center', gap: spacing.icone },
  legendaDupla: { alignSelf: 'stretch', flexDirection: 'row', gap: spacing.sm },
  legendaDuplaColuna: { flex: 1, minWidth: 0 },
  legendaUmaColuna: { flexDirection: 'column', gap: 0 },
  // flex: 0 na web vira base 0% e a coluna fica sem altura (as duas metades se sobrepunham).
  legendaColunaInteira: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', alignSelf: 'stretch' },
  /* Respiro de 12 dos dois lados em toda célula, não só na ativa: a pílula de
     destaque abraça a bolinha e o % com folga e o texto das outras linhas fica
     na mesma posição (pedido do Gabriel, 21/12/2026). */
  legendaDuplaCelula: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 36, paddingHorizontal: spacing.md, borderRadius: radius.pill },
  legendaDuplaAtiva: { backgroundColor: theme.paperSelected },
  legendaDuplaLinha: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', columnGap: spacing.sm },
  legendaDuplaNome: { flex: 1, minWidth: 0, color: theme.ink, fontFamily: fonts.regular },
  legendaDuplaPct: { flexShrink: 0, color: theme.inkSoft, fontVariant: ['tabular-nums'], fontFamily: fonts.light },
  focoCab: { flexDirection: 'row', alignItems: 'center', gap: spacing.icone, flexShrink: 1, minWidth: 0 },
  focoCabNome: { flexShrink: 1, minWidth: 0, fontFamily: fonts.regular, fontSize: type.nota, letterSpacing: tracking.rotulo, lineHeight: lh(type.nota, 'apoio') },
  focoCabValor: { flexShrink: 0, marginLeft: spacing.sm },
  categoryLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexShrink: 1 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  categoryName: { color: theme.ink, fontSize: type.nota, letterSpacing: tracking.rotulo,
  lineHeight: lh(type.nota, 'apoio'), fontFamily: fonts.regular },
  categoryAmount: { color: theme.inkFaint, fontSize: type.nota, letterSpacing: tracking.rotulo,
  lineHeight: lh(type.nota, 'valor'), fontVariant: ['tabular-nums'], fontFamily: fonts.light },
  templateBudgetText: { color: theme.inkFaint, fontSize: type.nota, letterSpacing: tracking.rotulo,
  lineHeight: lh(type.nota, 'apoio'), fontFamily: fonts.light },
  addBudgetText: { color: theme.inkSoft, fontSize: type.nota, letterSpacing: tracking.rotulo,
  lineHeight: lh(type.nota, 'apoio'), fontFamily: fonts.light },
  /* O fundo de hover cobre a linha com o mesmo recuo dos dois lados: o
     padding horizontal abre o respiro e a margem negativa devolve o texto
     ao alinhamento do título (item 18). Sem isso o fundo começava colado
     no ponto da categoria e parecia uma caixa torta só naquela linha. Vale
     em toda parte: no celular a onda do toque usa a mesma caixa (pedido do
     Gabriel, 22/12/2026). Sobram 4 até a borda do cartão, e o raio 12
     acompanha o 16 dele. */
  budgetRow: { gap: spacing.icone, paddingVertical: spacing.md, paddingHorizontal: spacing.md, marginHorizontal: -spacing.md, borderRadius: radius.md },
  budgetRowHover: { backgroundColor: theme.hover },
  /* Categoria (nome escolhido pelo usuário) de um lado e "gasto de limite"
     do outro — os dois crescem com o dado real (categoria longa, valores
     grandes, "· excedido") e sem `flexWrap`/`rowGap` colidiam em vez de o
     bloco de categoria quebrar pra linha de baixo. */
  budgetTopLine: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', gap: spacing.sm, rowGap: 2 },
  budgetAmountRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'baseline', flexShrink: 1, minWidth: 0, marginLeft: 'auto' },
  budgetAmountPar: { flexDirection: 'row', alignItems: 'baseline', flexShrink: 0 },
  budgetTrack: { height: 6, borderRadius: 3, backgroundColor: theme.paper, overflow: 'hidden' },
  sectionLabel: { ...textStyles.tituloBloco, marginTop: spacing.sm },
  /* Recuo `sm`: com `md` a pílula descia para baixo do título a 360 px. */
  seeAllPill: { flexDirection: 'row', alignItems: 'center', gap: spacing.fio, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radius.pill, borderWidth: 1, borderColor: theme.rule },
  seeAllText: { color: theme.inkSoft, fontSize: type.nota, letterSpacing: tracking.rotulo,
  lineHeight: lh(type.nota, 'apoio'), fontFamily: fonts.light },
  recentRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: theme.rule },
  semDivisor: { borderBottomWidth: 0 },
  recentIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  recentRowTitle: { color: theme.ink, fontSize: type.apoio, letterSpacing: tracking.rotulo,
  lineHeight: lh(type.apoio, 'apoio'), fontFamily: fonts.regular },
  recentRowSub: { color: theme.inkFaint, fontSize: type.legenda, letterSpacing: tracking.pequeno,
  lineHeight: lh(type.legenda, 'corpo'), marginTop: spacing.fio, fontFamily: fonts.light },
  recentRowAmount: { fontSize: type.apoio, letterSpacing: tracking.rotulo,
  lineHeight: lh(type.apoio, 'valor'), fontVariant: ['tabular-nums'], fontFamily: fonts.regular },
  recentAmountRow: { flexDirection: 'row', alignItems: 'baseline' },
  /* Mesma causa do `cardBottom` de contas.tsx: descrição do boleto (dado do
     usuário, pode ser longa) somada à data+valor não cabe numa linha só em
     tela estreita — sem `flexWrap`/`rowGap` os dois lados se sobrepunham em
     vez do bloco esquerdo quebrar pra linha de baixo. */
  dueRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', rowGap: 2, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: theme.rule },
  dueName: { color: theme.ink, fontSize: type.apoio, letterSpacing: tracking.rotulo,
  lineHeight: lh(type.apoio, 'apoio'), fontFamily: fonts.regular },
  dueDate: { color: theme.inkFaint, fontSize: type.legenda, letterSpacing: tracking.pequeno,
  lineHeight: lh(type.legenda, 'apoio'), marginTop: spacing.fio, fontFamily: fonts.light },
  dueAmount: { color: theme.ink, fontSize: type.apoio, letterSpacing: tracking.rotulo,
  lineHeight: lh(type.apoio, 'valor'), fontVariant: ['tabular-nums'], fontFamily: fonts.regular },
  sheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sheetTitle: { color: theme.ink, fontSize: type.titulo, letterSpacing: tracking.titulo,
  lineHeight: lh(type.titulo, 'titulo'), fontFamily: fonts.regular },
  typeRow: { flexDirection: 'row', gap: spacing.xs },
  typeBtn: { flex: 1, paddingVertical: spacing.sm, alignItems: 'center', borderRadius: radius.sm, backgroundColor: theme.paper },
  typeBtnOut: { backgroundColor: theme.saidaFundo, borderWidth: 1, borderColor: theme.saidaBorda },
  typeBtnIn: { backgroundColor: theme.entradaFundo, borderWidth: 1, borderColor: theme.entradaBorda },
  typeText: { color: theme.inkFaint, fontSize: type.nota, letterSpacing: tracking.rotulo,
  lineHeight: lh(type.nota, 'apoio'), fontFamily: fonts.light },
  typeTextOn: { color: theme.ink},
  descInput: { borderBottomWidth: 1, borderBottomColor: theme.rule, color: theme.ink, fontSize: type.corpo, letterSpacing: tracking.corpo, paddingVertical: spacing.sm, fontFamily: fonts.regular },
  amountRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.icone, borderBottomWidth: 1, borderBottomColor: theme.ruleStrong, paddingBottom: 10 },
  amountPrefix: { color: theme.inkFaint, fontSize: type.destaque, letterSpacing: tracking.titulo, fontFamily: fonts.light },
  amountInput: { color: theme.ink, fontSize: type.valor, letterSpacing: tracking.destaque, flex: 1, fontFamily: fonts.regular, fontVariant: ['tabular-nums'] },
  fieldRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: theme.rule },
  fieldKey: { color: theme.inkFaint, fontSize: type.apoio, letterSpacing: tracking.rotulo,
  lineHeight: lh(type.apoio, 'apoio'), fontFamily: fonts.light },
  fieldVal: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  fieldValText: { color: theme.ink, fontSize: type.apoio, letterSpacing: tracking.rotulo,
  lineHeight: lh(type.apoio, 'apoio'), fontFamily: fonts.regular },
  saveBtn: { backgroundColor: theme.ink, borderRadius: radius.md, paddingVertical: 14, alignItems: 'center', marginTop: spacing.xs },
  saveBtnHover: { opacity: 0.88 },
  saveBtnText: { color: theme.paper, fontSize: type.corpo, letterSpacing: tracking.corpo, fontFamily: fonts.regular },
  removeBudgetText: { color: theme.inkFaint, fontSize: type.apoio, letterSpacing: tracking.rotulo,
  lineHeight: lh(type.apoio, 'apoio'), textAlign: 'center', paddingVertical: spacing.icone, fontFamily: fonts.light },
  dateQuickRow: { flexDirection: 'row', gap: spacing.icone, marginTop: spacing.fio },
  dateQuickChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.icone,
    borderRadius: radius.sm,
    backgroundColor: theme.paper,
    borderWidth: 1,
    borderColor: theme.rule,
  },
  dateQuickChipActive: {
    backgroundColor: theme.ink + '15',
    borderColor: theme.ink,
  },
  dateQuickText: { color: theme.inkFaint, fontSize: type.legenda, letterSpacing: tracking.pequeno,
  lineHeight: lh(type.legenda, 'apoio'), fontFamily: fonts.light },
  dateQuickTextActive: { color: theme.ink},
});

type ControleDeposito = { abrir: (goal: Goal | null) => void };

/**
 * Janela de depósito do cofrinho com o próprio estado.
 *
 * Morava na Início (`depositTarget`), e cada abertura e fechamento redesenhava
 * a tela inteira: ~160 ms até o primeiro quadro ao tocar num cofrinho, medido
 * no Pixel 8 em produção (21/12/2026). Aqui só esta janela redesenha; a Início
 * entra só quando o depósito de fato muda os cofrinhos (`onDepositar`).
 */
function DepositoCofrinho({
  ref,
  onDepositar,
}: {
  ref: Ref<ControleDeposito>;
  onDepositar: (goal: Goal, delta: number, origem: OrigemCofrinho) => Promise<void>;
}) {
  const [alvo, setAlvo] = useState<Goal | null>(null);
  const [salvando, setSalvando] = useState(false);
  useImperativeHandle(ref, () => ({ abrir: setAlvo }), []);

  async function confirmar(delta: number, origem: OrigemCofrinho) {
    if (!alvo || salvando) return;
    setSalvando(true);
    try {
      await onDepositar(alvo, delta, origem);
      setAlvo(null);
    } catch {
      Alert.alert('Não foi possível movimentar o cofrinho', 'Confira o saldo e tente de novo.');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <GoalDepositModal
      visible={!!alvo}
      goal={alvo}
      saving={salvando}
      onClose={() => setAlvo(null)}
      onSubmit={confirmar}
    />
  );
}
