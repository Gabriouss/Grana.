import { Animated as FabAnimado } from 'react-native';
import { useFabRolagem } from '@/lib/useFabRolagem';
import IconeGrana from '@/components/IconeGrana';
import SuperficieVidro from '@/components/SuperficieVidro';
import { bancoDoCartao, corParaSalvar, escolhaDaCor, type EscolhaCorCartao } from '@/lib/cartaoCor';
import { paletaCartao } from '@/lib/theme';
import CartaoCredito, { LARGURA_CARTAO_CARROSSEL, LARGURA_CARTAO_GRADE } from '@/components/CartaoCredito';
import CampoBusca from '@/components/CampoBusca';
import RotuloQueEmpilha from '@/components/RotuloQueEmpilha';
import ChipsCategoria from '@/components/ChipsCategoria';
import CategoriasContexto from '@/components/CategoriasContexto';
import { useCategorias } from '@/lib/use-categorias';
import { linhasDaCategoria } from '@/lib/categorias-cliente';
import { filtrarCompras, mostrarComprasFiltradas, opcoesDeCategoria } from '@/lib/filtro-compras';
import { useKeyboardHeight } from '@/lib/teclado';
import { semViuva } from '@/lib/sem-viuva';
import { isCreditTx } from '@/lib/transaction-rules';
import { fetchTransactionsDoPeriodo } from '@/lib/data';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { randomUUID } from 'expo-crypto';
import { desfechoDaOperacaoVoz, registrarOperacaoVoz } from '@/lib/voice-operations';
import { mensagemDeErroVoz } from '@/lib/voz';
import { depoisDoQuadro } from '@/lib/depois-do-quadro';
import { manterSeIgual } from '@/lib/mesmo-valor';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useAberturaPorParametro } from '@/lib/abertura-por-parametro';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  RefreshControl,
  SectionList,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import AppModal from '@/components/AppModal';
import AppDialog from '@/components/AppDialog';
import FaixaOffline, { useRecarregarAoChegarDadoNovo } from '@/components/FaixaOffline';
import { isLikelyNetworkError } from '@/lib/cache-de-tela';
import { salvarOuGuardarNoAparelho, salvarOuGuardarParceladaNoAparelho } from '@/lib/offline-cache';
import { marcarLancamentosAlterados } from '@/lib/lancamentos-alterados';
import { confirmarExclusaoDeLancamento } from '@/lib/excluir-lancamento';
import { Alert } from '@/lib/alerta';
import SafeAreaView from '@/components/SafeAreaViewComFaixa';
import { useTabBarInset } from '@/lib/tab-bar';
import { useBreakpoint, useColunaLateral, useReguas, useWebLarga } from '@/lib/breakpoints';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  addCreditCard,
  deleteCreditCard,
  updateCreditCard,
  deleteTransaction,
  deleteInstallmentPurchase,
  encerrarSerieAPartirDe,
  fetchCreditTransactionsForMonth,
  fetchCreditCards,
  fetchCategories,
  fetchRecurrenceContext,
  fetchCardInvoicePayments,
  fetchDatasDeCompra,
  payCardInvoice,
  payCardInvoiceRemainder,
  reopenCardInvoice,
  updateTransaction,
  criarOcorrenciasRecorrentes,
} from '@/lib/data';
import { formatBRL, formatDateLabel, formatMoney, formatMonthYear, parseAmount, todayISO, formatMoneyInput } from '@/lib/format';
import { dataInicialDaRevisao, referenciaDosParametros, type ReferenciaDaFala } from '@/lib/data-da-fala';
import { cicloRelativo, mesFaturaDoLancamento, dataVencimentoFatura, rotuloPeriodoFatura } from '@/lib/faturaCiclo';
import {
  agruparLancamentosPorCartao,
  comprasOriginaisAusentes,
  lancamentosDaCarteira,
  selecaoAposTrocarCarteira,
  faturaParaExibir,
  faturaAtualDeTodosOsCartoes,
  faturaTemParcelaIncerta,
  filtrarLancamentosDaFatura,
  lembretesDeFatura,
  mesesCivisDasFaturas,
  situacaoDaFatura,
  somaDaFatura,
  type DatasDasCompras,
  type FaturaAtualDoCartao,
  type StatusDaFatura,
  ordenarLancamentosRecentesPrimeiro,
} from '@/lib/creditoFaturas';
import { descricaoDoLancamento, guessAmountFromText, categoriaReconhecida, matchCardByText, matchWalletByText, citaCarteira, limparReferenciaCarteira, limparReferenciaCartao, parseParcelas, parseRecorrencia } from '@/lib/heuristics';
import { valorSeguroParaRevisaoVoz } from '@/lib/voz-confiabilidade';
import { ocorrenciasFaltantes } from '@/lib/recorrencia';
import { hapticDelete, hapticSuccess, hapticTap } from '@/lib/haptics';
import { scheduleCardInvoiceReminders, cancelCardInvoiceReminders, cancelarLembretesDeCartoesRemovidos, cancelarLembretesDoCartao, carregarNotifPrefs } from '@/lib/notifications';
import { fonts, radius, spacing, theme, screenRhythm, card as cardTokens, type, lh, touchTarget, hitSlopPara, tracking } from '@/lib/theme';
import { linhaLista } from '@/lib/linhaLista';
import { BANKS, CATEGORIES, type BankInfo, type CreditCard, type CreditCardInvoicePayment, type Transaction } from '@/lib/types';
import { useDemo } from '@/lib/demo-context';
import { useSession } from '@/lib/auth-context';
import { identidadeDaSessao } from '@/lib/sessao-offline';
import { supabase } from '@/lib/supabase';
import { useWallet } from '@/lib/wallet-context';
import { DEMO_CREDIT_CARDS, DEMO_TRANSACTIONS } from '@/lib/demo-data';
import { lancamentosDeExemplo } from '@/lib/lancamentos-teste';
import { LIMITS } from '@/lib/limits';
import EntradaUI from '@/components/EntradaUI';
import AppPressable from '@/components/AppPressable';
import ScreenHeader from '@/components/ScreenHeader';
import BotaoPrivacidade from '@/components/BotaoPrivacidade';
import HeaderAction from '@/components/HeaderAction';
import WalletPickerModal from '@/components/WalletPickerModal';
import WalletPill from '@/components/WalletPill';
import PrivacyValue from '@/components/PrivacyValue';
import ComPrivacidade from '@/components/ComPrivacidade';
import MonthSelector from '@/components/MonthSelector';
import DatePickerModal from '@/components/DatePickerModal';
import EstadoIsolado, { useEstadoIsolado, useToastIsolado } from '@/components/EstadoIsolado';
import TransactionSheet, { type ValoresLancamento } from '@/components/TransactionSheet';
import ItemActionSheet from '@/components/ItemActionSheet';
import BotaoOpcoesItem from '@/components/BotaoOpcoesItem';
import Toast from '@/components/Toast';
import Sheet from '@/components/Sheet';
import FadeIn from '@/components/FadeIn';
import TransicaoMes from '@/components/TransicaoMes';
import EsqueletoRecarga from '@/components/EsqueletoRecarga';

const DIAMETRO_TOM = 34;
const GAP_TONS = 10;

function corDoCheck(hex: string) {
  // Luminância relativa em sRGB linear, com margem para o check escuro translúcido.
  const [r, g, b] = [1, 3, 5].map(i => {
    const canal = parseInt(hex.slice(i, i + 2), 16) / 255;
    return canal <= 0.04045 ? canal / 12.92 : ((canal + 0.055) / 1.055) ** 2.4;
  });
  const luminancia = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminancia > 0.22 ? 'rgba(5,34,41,0.85)' : theme.ink;
}

export default function CreditoScreen() {
  const operacaoVoz = useRef<string | null>(null);
  const { paddingConteudo, paddingConteudoComFab, medirFab, total: tabBarTotal } = useTabBarInset();
  const fabRolagem = useFabRolagem();
  const alturaTeclado = useKeyboardHeight();
  const tecladoAberto = Platform.OS !== 'web' && alturaTeclado > 0;
  const listaRef = useRef<SectionList<Transaction, any>>(null);
  const campoBuscaY = useRef(0);
  const campoFocado = useRef(false);
  const { ehCompacto, largura } = useBreakpoint();
  /* Web larga: corpo na régua larga de 1200, centralizada como o cabeçalho, e
     cartões em grade de três (antes, dois cartões de 240 px e 690 px vazios ao lado). */
  const reguas = useReguas();
  const cabecalhoLateral = useColunaLateral() > 0;
  const gradeCartoes = reguas.ativa;
  /* Mouse e teclado: a dica do leitor de tela diz "clique", não "toque" (auditoria M6a). */
  const webLarga = useWebLarga();
  /* Largura fixa nos dois: o cartão mantém a proporção de um cartão de verdade
     e, na grade, os que não cabem descem para a linha de baixo. */
  const larguraCartao = gradeCartoes ? LARGURA_CARTAO_GRADE : LARGURA_CARTAO_CARROSSEL;
  const router = useRouter();
  const { novaCompra, texto, falaGuardada, referencia, aproximada, editarCompra, compraData, modo, categoria, inicio, fim } = useLocalSearchParams<{ novaCompra?: string; texto?: string; falaGuardada?: string; referencia?: string; aproximada?: string; editarCompra?: string; compraData?: string; modo?: string; categoria?: string; inicio?: string; fim?: string }>();
  /* Fala da fila de áudios em revisão: o salvamento a tira da fila. */
  const falaGuardadaDaRevisao = useRef<string | undefined>(undefined);
  const { isDemoMode } = useDemo();
  const { session } = useSession();
  const { activeWalletId, activeWallet, wallets } = useWallet();
  const carteiras = useEstadoIsolado(() => ({ aberta: false }));
  const setWalletModalOpen = carteiras.campo('aberta');

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  /* Separa "não tem cartão" de "não consegui saber". Ver o `catch` de loadData. */
  const [erroCarga, setErroCarga] = useState<string | null>(null);
  /* Sem rede, um mês sem nada guardado entra como vazio para a tela não cair
     inteira (S51). Mas uma fatura a menos é dinheiro a menos na conta de quem
     lê, então isso NÃO pode passar calado: calar seria trocar "não consegui
     carregar" por um total errado com cara de certo. */
  const [faturaIncompleta, setFaturaIncompleta] = useState(false);
  /* Data da compra original de parcelas cujo pai não veio nos meses buscados
     (só cartões com fechamento 29-31; ver `cicloDoLancamento`). */
  const [datasDasCompras, setDatasDasCompras] = useState<DatasDasCompras>(new Map());
  const [cards, setCards] = useState<CreditCard[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [selectedCardId, setSelectedCardId] = useState<string | 'all'>('all');

  // Mês e ano de FECHAMENTO selecionados na visão Total. Cada lançamento é
  // resolvido pelo ciclo do próprio cartão antes de entrar nesse agrupamento.
  const now = new Date();
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth());

  /* Cursor de fatura, só quando um cartão específico está selecionado — eixo
     DIFERENTE do mês civil acima, nunca reciclado de um pro outro (ver
     efeito abaixo, perto de `walletCards`). `null` até o efeito rodar pela
     primeira vez; nesse meio-tempo `viewYear`/`viewMonth` caem no mês civil,
     o que não chega a aparecer porque `selectedCardId` só sai de 'all'
     depois de um toque do usuário, e o efeito já roda antes do próximo
     paint. */
  const [faturaCardYear, setFaturaCardYear] = useState<number | null>(null);
  const [faturaCardMonth, setFaturaCardMonth] = useState<number | null>(null);

  /* O que está de fato navegado agora: mês de fechamento agregado na visão
     Total ou ciclo de fatura daquele cartão quando um está selecionado. */
  const viewYear = selectedCardId === 'all' ? selectedYear : faturaCardYear ?? selectedYear;
  const viewMonth = selectedCardId === 'all' ? selectedMonth : faturaCardMonth ?? selectedMonth;

  // Toast
  const { toast, triggerToast, esconderToast } = useToastIsolado();
  // Modais de Cadastro de Cartão
  const [newCardOpen, setNewCardOpen] = useState(false);
  const jaAbriuCartao = useRef(false);
  if (newCardOpen) jaAbriuCartao.current = true;
  /* Mesmo sheet serve pra criar e pra editar — quando isto tem id, o salvar
     atualiza aquele cartão em vez de criar um novo. Mesmo padrão do sheet de
     lançamento (editingTxId) e do de carteira. */
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [cardName, setCardName] = useState('');
  const [corCartao, setCorCartao] = useState<EscolhaCorCartao>('banco');
  const [tomEmFoco, setTomEmFoco] = useState<EscolhaCorCartao | null>(null);
  const [cardBank, setCardBank] = useState<string>(BANKS[0].id);
  const tonsCartao = [{ id: 'banco' as const, nome: 'Cor do banco', cor: bancoDoCartao(cardBank).color }, ...paletaCartao];
  const [cardDigits, setCardDigits] = useState('');
  const [cardLimit, setCardLimit] = useState('');
  const [cardClosingDay, setCardClosingDay] = useState('15');
  const [cardDueDay, setCardDueDay] = useState('22');
  const [cardSaving, setCardSaving] = useState(false);
  const [cardFormError, setCardFormError] = useState<string | null>(null);

  // Menu de ação do cartão (Editar/Excluir) — mesmo componente e gesto dos
  // lançamentos: toque no botão de opções ou toque longo no card abrem o
  // mesmo menu.
  const acoesDoCartao = useEstadoIsolado(() => ({ aberta: false, cartao: null as CreditCard | null }));
  const setCardActionSheetOpen = acoesDoCartao.campo('aberta');
  const setSelectedCardForAction = acoesDoCartao.campo('cartao');

  // Modais de Lançamento no Crédito
  const compra = useEstadoIsolado(() => ({
    aberta: false,
    /* Mesmo sheet serve pra criar e pra editar — quando isto tem id, o salvar
       atualiza aquele lançamento em vez de criar um novo. */
    editandoId: null as string | null,
    salvando: false,
    desc: '',
    falaOuvida: undefined as string | undefined,
    dicaDaData: null as string | null,
    amount: '',
    cardId: '',
    walletId: '',
    category: '',
    catColor: '',
    date: todayISO(),
    installments: '1',
    recurring: false,
  }));
  const setNewTxOpen = compra.campo('aberta');
  const setEditingTxId = compra.campo('editandoId');
  const setTxSaving = compra.campo('salvando');
  const setTxDesc = compra.campo('desc');
  const setFalaOuvida = compra.campo('falaOuvida');
  const setDicaDaDataVoz = compra.campo('dicaDaData');
  const setTxAmount = compra.campo('amount');
  const setTxCardId = compra.campo('cardId');
  const setTxWalletId = compra.campo('walletId');
  const setTxCategory = compra.campo('category');
  const setTxCatColor = compra.campo('catColor');
  const setTxDate = compra.campo('date');
  const setTxInstallments = compra.campo('installments');
  const setTxRecurring = compra.campo('recurring');
  /* Categorias criadas pela pessoa. Só servem ao caminho de VOZ desta tela —
     sem elas, "ração 80 no crédito, categoria Pet" caía em "Outros", enquanto
     a mesma frase pelo WhatsApp acertava. O seletor da tela já enxerga as
     custom sozinho (CategoryPickerModal lê do banco); quem não enxergava era
     o reconhecimento do texto. */
  const [categoriasExtras, setCategoriasExtras] = useState<{ name: string; color: string }[]>([]);

  useEffect(() => {
    if (isDemoMode) return;
    return depoisDoQuadro(() => {
      fetchCategories()
        .then((cats) => setCategoriasExtras(manterSeIgual<{ name: string; color: string }[]>(cats.filter((c) => !c.is_default))))
        /* Sem categorias extras, quem fala/cola um texto mencionando uma
           categoria própria cai nas padrão (ou em "Outros") sem aviso nenhum —
           RLS negada ou erro de servidor não pode se parecer com "esta conta
           não tem categoria personalizada" (achado do Codex, 19/09/2026). Rede
           cai à parte: nesse caso a próxima tentativa resolve sozinha. */
        .catch((erro) => {
          if (!isLikelyNetworkError(erro)) console.error('[credito] fetchCategories falhou', erro);
        });
    });
  }, [isDemoMode]);

  /* Menu de ação da linha — mesmo componente e mesmo gesto das outras telas:
     tocar edita, segurar abre "Editar / Excluir". Antes daqui, segurar
     excluía direto, sem passar por menu nenhum. */
  const acoesDaCompra = useEstadoIsolado(() => ({ aberta: false, compra: null as Transaction | null }));
  const setActionSheetOpen = acoesDaCompra.campo('aberta');
  const setSelectedTx = acoesDaCompra.campo('compra');
  const [buscaCompra, setBuscaCompra] = useState('');
  const [categoriaCompra, setCategoriaCompra] = useState<string | null>(null);
  const [intervaloCategoria, setIntervaloCategoria] = useState<{ inicio: string; fim: string } | null>(null);
  const consultaCategoria = useCategorias(intervaloCategoria?.inicio ?? '', intervaloCategoria?.fim ?? '', isDemoMode, DEMO_TRANSACTIONS, !!intervaloCategoria);
  useAberturaPorParametro(modo === 'categoria', () => {
    if (inicio && fim && /^\d{4}-\d{2}-\d{2}$/.test(inicio) && /^\d{4}-\d{2}-\d{2}$/.test(fim) && inicio <= fim) {
      setIntervaloCategoria({ inicio, fim }); setCategoriaCompra(categoria ?? null); setBuscaCompra(''); setSelectedCardId('all');
      const [ano, mes] = inicio.split('-').map(Number); setSelectedYear(ano); setSelectedMonth(mes - 1);
    } else {
      Alert.alert('Período indisponível', 'Abra a categoria novamente pelo Início ou pelos Gráficos.');
    }
    router.setParams({ modo: undefined, categoria: undefined, inicio: undefined, fim: undefined });
  });
  const abrirAcoesCompra = useCallback((tx: Transaction) => {
    setSelectedTx(tx); setActionSheetOpen(true);
  }, [setSelectedTx, setActionSheetOpen]);
  const renderCompra = useCallback(({ item, index }: { item: Transaction; index: number }) => (
    <EntradaUI tipo="compra" indice={index}>
      <CreditTransactionRow tx={item} onAbrirAcoes={abrirAcoesCompra} />
    </EntradaUI>
  ), [abrirAcoesCompra]);


  // Pagamento de fatura
  const [invoicePayments, setInvoicePayments] = useState<CreditCardInvoicePayment[]>([]);
  /* Pagamento cuja reabertura está sendo confirmada. A confirmação usa o
     AppDialog, como Boletos e voz (T3): o alerta nativo cinza fugia do padrão
     das outras janelas do app. */
  const [desfazerAlvo, setDesfazerAlvo] = useState<{ pagamento: CreditCardInvoicePayment; saidas: (string | null)[] } | null>(null);
  const [payInvoiceOpen, setPayInvoiceOpen] = useState(false);
  const jaAbriuFatura = useRef(false);
  if (payInvoiceOpen) jaAbriuFatura.current = true;
  const [payWalletId, setPayWalletId] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(todayISO());
  const [payDatePickerOpen, setPayDatePickerOpen] = useState(false);
  const [paySaving, setPaySaving] = useState(false);

  const cargaAtualCredito = useRef(0);
  const pagamentoEmCurso = useRef<number | null>(null);
  const montadoCredito = useRef(false);
  const identidade = identidadeDaSessao(session);
  const contextoCredito = useRef({ tela: identidade, auth: identidade, demo: isDemoMode, geracao: 0 });
  if (contextoCredito.current.tela !== identidade || contextoCredito.current.demo !== isDemoMode) {
    contextoCredito.current = { tela: identidade, auth: identidade, demo: isDemoMode, geracao: contextoCredito.current.geracao + 1 };
    cargaAtualCredito.current++;
  }
  useEffect(() => {
    montadoCredito.current = true;
    const { data } = supabase.auth.onAuthStateChange((_evento, novaSessao) => {
      const novaIdentidade = identidadeDaSessao(novaSessao);
      if (novaIdentidade !== contextoCredito.current.auth) {
        contextoCredito.current.geracao++;
        cargaAtualCredito.current++;
        setPaySaving(false);
        setPayInvoiceOpen(false);
        esconderToast();
      }
      contextoCredito.current.auth = novaIdentidade;
    });
    return () => {
      montadoCredito.current = false;
      contextoCredito.current.geracao++;
      cargaAtualCredito.current++;
      data.subscription.unsubscribe();
    };
  }, []);
  useEffect(() => {
    setPaySaving(false);
    setPayInvoiceOpen(false);
    esconderToast();
  }, [identidade, isDemoMode]);

  const loadData = useCallback(async () => {
    /* Trocar de mês/cartão, focar a tela de novo ou uma mutação (pagar,
       excluir) disparam `loadData()` de novo antes da anterior terminar.
       Sem uma marca de qual é a carga vigente, a resposta mais VELHA podia
       escrever por cima da mais nova em `cards`, `transactions` e
       `invoicePayments` (achado do Codex, 19/09/2026, revisando o código). */
    const minhaCarga = ++cargaAtualCredito.current;
    const geracao = contextoCredito.current.geracao;
    const vigente = () => montadoCredito.current && minhaCarga === cargaAtualCredito.current && geracao === contextoCredito.current.geracao;
    /* Ligada quando algum mês (ou os pagamentos) não pôde ser lido por falta
       de rede e entrou vazio. Vira aviso na tela, nunca silêncio. */
    let faltouAlgumMes = false;

    if (isDemoMode) {
      setCards(DEMO_CREDIT_CARDS);
      setTransactions(lancamentosDeExemplo());
      setInvoicePayments([]);
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      /* Uma fatura nunca cobre mais que o mês civil dela mesma e o anterior
         (ver lib/faturaCiclo.ts — o corte é sempre um dia dentro desse par),
         então 2 meses civis bastam pra cobrir qualquer closing_day de 1 a
         31, seja qual for o cartão. Busca os dois pares — o mês NAVEGADO e
         o mês de HOJE — porque o carrossel mostra "Fatura atual" de TODOS
         os cartões ao mesmo tempo, não só do selecionado: sem o par de
         hoje, um cartão que não é o navegado ficaria com a fatura atual
         incompleta sempre que a tela estivesse navegada pra outro mês/
         fatura. Os dois pares se sobrepõem no caso comum (navegando perto
         de hoje) — dedup por id abaixo. */
      /* `fetchRecurrenceContext` NÃO entra aqui, e isso não é descuido. Ela é
         a única destas buscas sem cache offline (o acerto de recorrências
         ESCREVE, então servir contexto velho a ela criaria lançamento em cima
         de dado desatualizado). Até 19/09/2026 ela morava neste Promise.all:
         sem rede, ela rejeitava, levava as outras seis junto, e o `catch` vazio
         deixava `cards` em `[]`. A tela afirmava "Nenhum cartão cadastrado" a
         quem tinha cartão com fatura de R$ 300. Em rede pendurada, ela ainda
         segurava a tela inteira no carregamento até o tempo do sistema. */
      /* Tudo-ou-nada era o defeito, não a solução. Cada uma destas buscas tem
         cache próprio, por CHAVE: `cartoes`, `credito-mes:2026-8`,
         `credito-mes:2026-7`... Num `Promise.all`, basta UMA chave sem nada
         guardado — um mês que a pessoa nunca abriu com rede — para a rejeição
         derrubar as outras cinco, inclusive a dos cartões, que estava no disco
         inteirinha. A tela então dizia "ainda não há cartões salvos neste
         aparelho" a quem tinha cartão e fatura. É o achado S51 da auditoria de
         22/09, e é a MESMA forma do defeito que o `fetchRecurrenceContext`
         causava até 19/09 (comentário logo acima): a diferença é que lá havia
         uma busca culpada e aqui a culpa é da estrutura.

         Agora só os CARTÕES são obrigatórios — sem saber quais cartões
         existem, não há tela. O resto é best-effort: o que veio, entra. */
      const c = await fetchCreditCards();
      if (!vigente()) return;

      const opcional = async <T,>(promessa: Promise<T>, vazio: T): Promise<T> => {
        try {
          return await promessa;
        } catch (erro) {
          if (!isLikelyNetworkError(erro)) throw erro;
          faltouAlgumMes = true;
          return vazio;
        }
      };

      /* Meses civis que cobrem a fatura navegada e, de cada cartão, a aberta
         hoje e a anterior (carrossel e faixa de fechadas). A fatura aberta de
         um cartão que fecha dia 14, vista em 23/09, é 14/09 a 13/10: sem o
         mês de outubro, uma parcela futura dela ficava de fora. */
      const hojeCarga = todayISO();
      const mesesABuscar = mesesCivisDasFaturas(
        [
          { year: viewYear, month: viewMonth },
          ...c.flatMap((cartao) => [cicloRelativo(hojeCarga, cartao.closing_day, 0), cicloRelativo(hojeCarga, cartao.closing_day, -1)]),
        ],
        c
      );
      const buscarMeses = (tolerante: boolean) =>
        Promise.all(
          mesesABuscar.map((m) =>
            tolerante
              ? opcional(fetchCreditTransactionsForMonth(m.year, m.month), [] as Transaction[])
              : fetchCreditTransactionsForMonth(m.year, m.month)
          )
        );
      const [porMes, p] = await Promise.all([
        buscarMeses(true),
        opcional(fetchCardInvoicePayments(), [] as CreditCardInvoicePayment[]),
      ]);

      if (!vigente()) return;
      /* Cada mês civil chega em ordem decrescente, mas os meses vêm um depois
         do outro: numa fatura que atravessa dois meses (14/09 a 13/10), os
         lançamentos de outubro caíam depois dos de setembro. Reordena do mais
         recente para o mais antigo, como a busca de cada mês já faz. */
      const dedup = (txs: Transaction[]) =>
        ordenarLancamentosRecentesPrimeiro(Array.from(new Map(txs.map((t) => [t.id, t])).values()));

      let selectedTransactions = dedup(porMes.flat());
      /* Compra original de parcela em cartão 29-31 fora dos meses buscados.
         Sem ela a parcela fica "incerta" e a fatura se declara incompleta. */
      const ausentes = comprasOriginaisAusentes(selectedTransactions, c);
      let datas: DatasDasCompras = new Map();
      try {
        datas = new Map(Object.entries(await fetchDatasDeCompra(ausentes)));
      } catch (erro) {
        /* Sem as datas, as parcelas ficam "incertas" e a faixa de fatura
           incompleta aparece: é o recibo na tela. Este é o recibo no log. */
        console.error('[credito] não consegui buscar a compra original de parcelas', erro);
      }
      if (!vigente()) return;
      setFaturaIncompleta(faltouAlgumMes);
      setDatasDasCompras(manterSeIgual(datas));
      setCards(manterSeIgual(c));
      setTransactions(manterSeIgual(selectedTransactions));
      setInvoicePayments(manterSeIgual(p));
      setErroCarga(null);
      /* O que a pessoa veio ver já está na tela. Daqui para baixo é trabalho
         de fundo, e ele não pode prender o indicador de carregamento. */
      setLoading(false);

      /* Assinaturas no cartão ("repete a cada mês") só entram na fatura do mês
         novo se alguém criar a ocorrência — é aqui que isso acontece, tanto
         pras compras no crédito quanto pras saídas da carteira.

         Sem rede, o acerto fica para a próxima abertura com rede: nada se
         perde, porque `ocorrenciasFaltantes` olha a série inteira de novo. Erro
         que NÃO é de rede fica no log e também não apaga a tela: a fatura
         mostrada continua certa, só sem a ocorrência que faltava criar. */
      try {
        const contexto = await fetchRecurrenceContext();
        if (!vigente()) return;
        const faltantes = ocorrenciasFaltantes(contexto, todayISO());
        if (faltantes.length > 0) {
          await criarOcorrenciasRecorrentes(faltantes);
          const recarregados = await buscarMeses(false);
          if (!vigente()) return;
          selectedTransactions = dedup(recarregados.flat());
          setTransactions(manterSeIgual(selectedTransactions));
        }
      } catch (erro) {
        if (!isLikelyNetworkError(erro)) {
          console.error('[credito] acerto de recorrências falhou', erro);
        }
      }
      if (!vigente()) return;

      /* Lembretes de vencimento da fatura EM ABERTO agora, cartão por
         cartão — não do mês navegado na tela, e não mais do mês civil
         corrente (uma fatura que fechou dia 19 e ainda não venceu continua
         "em aberto" mesmo depois do calendário virar de mês). O par de mês
         de hoje já buscado acima cobre qualquer cartão — mas só faz sentido
         agendar/cancelar lembrete com base numa carga que ainda é a atual. */
      const { lembretesContasAtivo } = await carregarNotifPrefs();
      if (!vigente()) return;
      // Pagamento parcial continua lembrando, com o valor que falta.
      for (const { cartao, year, month, restante } of lembretesDeFatura(selectedTransactions, c, p, todayISO(), datas)) {
        if (lembretesContasAtivo && restante > 0) {
          scheduleCardInvoiceReminders(cartao, year, month, restante).catch((erro) => {
            console.error('[credito] não consegui agendar lembrete de fatura', erro);
          });
        } else {
          cancelCardInvoiceReminders(cartao.id, year, month).catch((erro) => {
            console.error('[credito] não consegui cancelar lembrete de fatura', erro);
          });
        }
      }
      /* Cartão apagado aqui, em outro aparelho, na web ou no banco: os
         lembretes dele não passam pelo laço acima (achado C1-b, 26/09/2026). */
      cancelarLembretesDeCartoesRemovidos(c.map((cartao) => cartao.id)).catch((erro) => {
        console.error('[credito] não consegui limpar lembretes de cartões removidos', erro);
      });
    } catch (erro) {
      if (!vigente()) return;
      /* As buscas acima têm cache offline, então chegar aqui quer dizer falha
         permanente, ou falta de rede sem nada guardado no aparelho. Nos dois
         casos a tela não sabe quais cartões existem, e dizer "Nenhum cartão
         cadastrado" seria afirmar uma coisa falsa sobre o dinheiro da pessoa. */
      console.error('[credito] não consegui carregar os cartões', erro);
      setErroCarga(
        isLikelyNetworkError(erro)
          ? 'Sem conexão, e ainda não há cartões salvos neste aparelho.'
          : 'Não consegui carregar seus cartões agora.'
      );
    } finally {
      if (vigente()) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [isDemoMode, viewYear, viewMonth, identidade]);

  useRecarregarAoChegarDadoNovo(() => { void loadData(); });
  useFocusEffect(
    useCallback(() => depoisDoQuadro(() => { void loadData(); }), [loadData])
  );

  // Só a carteira ativa — "Total" mantém tudo. Mesmo filtro usado nas outras telas principais.
  const walletCards = useMemo(
    () => (activeWalletId === 'total' ? cards : cards.filter((c) => c.wallet_id === activeWalletId)),
    [activeWalletId, cards]
  );
  const colunasCartoes = Math.max(2, walletCards.length);
  const carteiraSemCartao = activeWalletId !== 'total' && cards.length > 0 && walletCards.length === 0;
  /* Crédito segue a carteira do CARTÃO, não o wallet_id gravado no
     lançamento (P11; ver `lancamentosDaCarteira`). */
  const walletTransactions = useMemo(
    () => lancamentosDaCarteira(transactions, cards, activeWalletId),
    [activeWalletId, transactions, cards]
  );
  /* Trocar de carteira com um cartão de outra selecionado deixava a lista
     vazia, sem cartão destacado. Volta para "todos" (`selecaoAposTrocarCarteira`). */
  useEffect(() => {
    setSelectedCardId((atual) => selecaoAposTrocarCarteira(atual, walletCards));
  }, [walletCards]);

  /* "Trocar de 'Total' para um cartão abre direto na fatura em aberto agora
     (calculada a partir de hoje), não recicla o índice do mês civil que
     estava selecionado" — decisão do design.

     A fatura atual também muda sem troca de cartão, e até 16/09/2026 a tela
     não percebia: quando o dia de fechamento é EDITADO, ou quando o dia do
     fechamento chega com a aba já aberta (as abas ficam montadas). O autor
     corrigiu o fechamento do C6 de 17 para 14 e a tela seguiu na fatura de
     setembro, fechada e paga, em vez de ir para outubro. A regra de quando
     acompanhar e quando respeitar a navegação manual está em
     `faturaParaExibir`.

     As dependências são primitivas de propósito. `walletCards` troca de
     referência a cada `loadData()`, e usá-lo aqui reabriria a fatura atual em
     toda recarga, descartando a navegação da pessoa para uma fatura passada.
     `closingDaySelecionado` só muda quando o fechamento muda de verdade, e
     `hojeISO` só quando o dia vira — a tela re-renderiza ao ganhar foco,
     porque o foco dispara `loadData()`. */
  const closingDaySelecionado =
    selectedCardId === 'all'
      ? null
      : walletCards.find((c) => c.id === selectedCardId)?.closing_day ?? null;
  const hojeISO = todayISO();
  const faturaAtualAnterior = useRef<FaturaAtualDoCartao | null>(null);
  /* A21: a faixa precisa abrir o ciclo fechado escolhido, sem o efeito de
     acompanhamento da fatura atual sobrescrevê-lo. */
  const faturaForcada = useRef<{ cardId: string; year: number; month: number } | null>(null);
  const faturaVista = useRef<{ year: number; month: number } | null>(null);
  faturaVista.current =
    faturaCardYear !== null && faturaCardMonth !== null
      ? { year: faturaCardYear, month: faturaCardMonth }
      : null;

  useEffect(() => {
    if (selectedCardId === 'all') {
      faturaAtualAnterior.current = null;
      return;
    }
    if (closingDaySelecionado === null) return;
    const ciclo = mesFaturaDoLancamento(hojeISO, closingDaySelecionado);
    const atual = { cartaoId: selectedCardId, year: ciclo.year, month: ciclo.month };
    const forçada = faturaForcada.current;
    if (forçada?.cardId === selectedCardId) {
      faturaForcada.current = null;
      faturaAtualAnterior.current = atual;
      setFaturaCardYear(forçada.year);
      setFaturaCardMonth(forçada.month);
      return;
    }
    const destino = faturaParaExibir(atual, faturaAtualAnterior.current, faturaVista.current);
    faturaAtualAnterior.current = atual;
    if (destino) {
      setFaturaCardYear(destino.year);
      setFaturaCardMonth(destino.month);
    }
  }, [selectedCardId, closingDaySelecionado, hojeISO]);

  /* A visão Total tem o MESMO eixo das outras: fatura, não mês civil. Ela
     agrupa cada compra pelo ciclo do cartão dela, mas abria no mês do
     calendário e carimbava esse mês de "Atual" — o que fazia a tela afirmar
     duas coisas contrárias ao mesmo tempo, com o cartão dizendo "Fatura atual
     R$ 300,00" logo acima de um total de R$ 0,00. Ver
     `faturaAtualDeTodosOsCartoes`, que devolve `null` quando os cartões
     discordam, caso em que não existe fatura atual única e nada é afirmado.

     A chave é primitiva pelo mesmo motivo do efeito acima: `walletCards`
     troca de referência a cada `loadData()` e reabriria a fatura atual em
     toda recarga, jogando fora a navegação da pessoa. */
  const fechamentosDosCartoes = walletCards
    .map((c) => c.closing_day)
    .sort((a, b) => a - b)
    .join(',');
  const faturaAtualTotal = useMemo(
    () => faturaAtualDeTodosOsCartoes(walletCards, hojeISO),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fechamentosDosCartoes, hojeISO]
  );
  const totalAtualAnterior = useRef<FaturaAtualDoCartao | null>(null);
  useEffect(() => {
    if (selectedCardId !== 'all') {
      totalAtualAnterior.current = null;
      return;
    }
    if (!faturaAtualTotal) return;
    const atual = { cartaoId: 'all', ...faturaAtualTotal };
    const destino = faturaParaExibir(atual, totalAtualAnterior.current, {
      year: selectedYear,
      month: selectedMonth,
    });
    totalAtualAnterior.current = atual;
    if (destino) {
      setSelectedYear(destino.year);
      setSelectedMonth(destino.month);
    }
    // `selectedYear`/`selectedMonth` de propósito fora: são o que o efeito
    // ESCREVE, e reagir a eles desfaria a navegação da pessoa a cada toque.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCardId, faturaAtualTotal]);

  /* Chegando aqui via FabButton da Início (?novaCompra=1): abre o mesmo
     modal do botão "Lançar no Crédito" — mas só depois que os cartões
     carregarem, senão o seletor de cartão do modal abriria vazio.
     `router.setParams` limpa o parâmetro depois de abrir, pra não reabrir
     sozinho numa navegação de volta a esta tela. */
  /* Chegando pelo FAB da Início (?novaCompra=1). Espera `loading` acabar
     porque, diferente das outras duas telas, aqui o formulário tem um seletor
     de cartão que abriria vazio antes dos cartões chegarem. Ver o hook para as
     duas armadilhas que ele resolve. */
  useAberturaPorParametro(novaCompra === '1' && !loading, () => {
    if (texto) {
      abrirNovaCompraDoTexto(texto, referenciaDosParametros({ referencia, aproximada }, todayISO()));
      falaGuardadaDaRevisao.current = falaGuardada;
    } else {
      abrirNovaCompra();
    }
    router.setParams({ novaCompra: undefined, texto: undefined, falaGuardada: undefined, referencia: undefined, aproximada: undefined });
  });

  useAberturaPorParametro(!!editarCompra && !loading, () => {
    router.setParams({ editarCompra: undefined, compraData: undefined });
    void (async () => {
      try {
        const local = transactions.find(t => t.id === editarCompra);
        const tx = local ?? (compraData && /^\d{4}-\d{2}-\d{2}$/.test(compraData) ? (await fetchTransactionsDoPeriodo(compraData, compraData)).find(t => t.id === editarCompra) : undefined);
        if (!tx || !isCreditTx(tx)) { Alert.alert('Compra indisponível', 'Atualize os lançamentos e tente novamente.'); return; }
        abrirEdicaoCompra(tx);
      } catch (e) {
        console.error('[credito] abertura da compra por categoria falhou', e);
        Alert.alert('Compra indisponível', 'Não foi possível abrir a compra. Tente novamente.');
      }
    })();
  });

  /* Esta tela renderiza um carrossel de cartões e uma FlatList de compras;
     qualquer toque que mexa em estado (selecionar cartão, abrir folha, digitar
     no modal) refazia esta cadeia inteira sobre o histórico. Ela só muda de
     verdade quando muda a carteira, o mês ou o cartão selecionado. */
  // Vencimento/status só fazem sentido para um cartão específico — "Total"
  // agrega cartões com dias de vencimento diferentes.
  const selectedCard = selectedCardId === 'all' ? null : walletCards.find((c) => c.id === selectedCardId) ?? null;

  const creditTransactions = useMemo(
    () => ordenarLancamentosRecentesPrimeiro(
      filtrarLancamentosDaFatura(walletTransactions, walletCards, selectedCardId, viewYear, viewMonth, datasDasCompras)
    ),
    [walletTransactions, walletCards, selectedCardId, viewYear, viewMonth, datasDasCompras]
  );
  /* Parcela de cartão 29-31 cuja compra original não foi achada: o total
     desta fatura pode estar errado, e a tela diz isso. */
  const parcelaIncerta = useMemo(
    () => faturaTemParcelaIncerta(walletTransactions, walletCards, selectedCardId, viewYear, viewMonth, datasDasCompras),
    [walletTransactions, walletCards, selectedCardId, viewYear, viewMonth, datasDasCompras]
  );

  // O gráfico usa data de compra; fatura mantém seu eixo próprio e seu pagamento intactos.
  const baseDasCompras = useMemo(() => intervaloCategoria
    ? (consultaCategoria.resultado ? linhasDaCategoria(consultaCategoria.resultado, null, 'credito') : [])
    : creditTransactions, [intervaloCategoria, consultaCategoria.resultado, creditTransactions]);
  const categoriasCompras = useMemo(() => opcoesDeCategoria(baseDasCompras), [baseDasCompras]);
  const categoriaEfetiva = intervaloCategoria || categoriasCompras.some(([nome]) => nome === categoriaCompra) ? categoriaCompra : null;
  const comprasVisiveis = useMemo(() => intervaloCategoria
    ? filtrarCompras(baseDasCompras.filter(t => !categoriaEfetiva || t.category === categoriaEfetiva), buscaCompra, null)
    : filtrarCompras(baseDasCompras, buscaCompra, categoriaEfetiva), [baseDasCompras, buscaCompra, categoriaEfetiva, intervaloCategoria]);
  const filtroCompraAtivo = !!buscaCompra.trim() || categoriaEfetiva !== null;
  const subtotalFiltrado = useMemo(() => somaDaFatura(comprasVisiveis), [comprasVisiveis]);
  /* Busca sem ver o resultado não serve: ao abrir o teclado, a lista rola até o
     campo ficar perto do topo. Só na abertura, nunca a cada letra. O Y vem do
     onLayout do bloco de busca, que é o primeiro filho do cabeçalho, então a
     posição no conteúdo é o respiro do topo mais ele. */
  const rolarAteCampoBusca = useCallback(() => {
    const y = Math.max(0, screenRhythm.padding + campoBuscaY.current - spacing.md);
    setTimeout(() => listaRef.current?.getScrollResponder()?.scrollTo({ y, animated: true }), 120);
  }, []);
  useEffect(() => {
    if (alturaTeclado > 0 && campoFocado.current) rolarAteCampoBusca();
  }, [alturaTeclado, rolarAteCampoBusca]);

  const secoesDeLancamentos = useMemo(() => {
    if (intervaloCategoria || selectedCardId === 'all') return agruparLancamentosPorCartao(comprasVisiveis, intervaloCategoria ? cards : walletCards);
    if (!selectedCard || comprasVisiveis.length === 0) return [];
    return [{
      chave: selectedCard.id,
      titulo: selectedCard.name,
      cor: selectedCard.color,
      cartao: selectedCard,
      data: comprasVisiveis,
      subtotal: somaDaFatura(comprasVisiveis),
    }];
  }, [selectedCardId, selectedCard, comprasVisiveis, walletCards, cards, intervaloCategoria]);

  const totalInvoice = useMemo(
    () => somaDaFatura(creditTransactions),
    [creditTransactions]
  );

  const currentInvoicePayment = selectedCard
    ? invoicePayments.find(
        (inv) => inv.card_id === selectedCard.id && inv.year === viewYear && inv.month === viewMonth
      ) ?? null
    : null;
  const invoiceDueDate = selectedCard
    ? dataVencimentoFatura(viewYear, viewMonth, selectedCard.due_day, selectedCard.closing_day)
    : null;
  /* "Paga" só quando o que foi pago cobre o total. Até 16/09/2026 qualquer
     pagamento valia como quitação — ver `situacaoDaFatura`. */
  const invoiceSituacao = selectedCard ? situacaoDaFatura(totalInvoice, currentInvoicePayment, invoiceDueDate) : null;
  const invoiceStatus: StatusDaFatura | null = invoiceSituacao?.status ?? null;
  const INVOICE_STATUS_LABEL: Record<StatusDaFatura, { texto: string; cor: string }> = {
    paga: { texto: 'Paga ✓', cor: theme.up },
    parcial: { texto: `Falta R$${formatMoney(invoiceSituacao?.restante ?? 0)}`, cor: theme.accent2 },
    atrasada: { texto: 'Atrasada', cor: theme.danger },
    'vence-hoje': { texto: 'Vence hoje', cor: theme.accent2 },
    /* A23: "aberta" no vocabulário de cartão é a fatura que ainda recebe
       compras; aqui o estado quer dizer só "ainda não paga". */
    aberta: { texto: 'A pagar', cor: theme.inkFaint },
  };
  /* Com parte paga, o botão paga o que falta — e não a fatura inteira de novo. */
  const pagandoRestante = !!currentInvoicePayment && invoiceStatus !== 'paga';

  const faturasFechadasPendentes = useMemo(() => walletCards.flatMap((card) => {
    const atual = mesFaturaDoLancamento(hojeISO, card.closing_day);
    const fechamento = new Date(atual.year, atual.month - 1, 1);
    const year = fechamento.getFullYear();
    const month = fechamento.getMonth();
    const total = somaDaFatura(filtrarLancamentosDaFatura(walletTransactions, walletCards, card.id, year, month, datasDasCompras));
    const pagamento = invoicePayments.find(
      (inv) => inv.card_id === card.id && inv.year === year && inv.month === month
    ) ?? null;
    const situacao = situacaoDaFatura(
      total,
      pagamento,
      dataVencimentoFatura(year, month, card.due_day, card.closing_day),
    );
    return situacao.restante > 0 ? [{ card, year, month, restante: situacao.restante }] : [];
  }), [hojeISO, invoicePayments, walletCards, walletTransactions, datasDasCompras]);

  const temFaturaFechada = faturasFechadasPendentes.length > 0;
  const pagouFaturaNestaAbertura = useRef(false);

  function abrirPagarFatura() {
    if (!selectedCard) return;
    hapticTap();
    pagouFaturaNestaAbertura.current = false;
    setPayWalletId(selectedCard.wallet_id ?? activeWallet?.id ?? wallets[0]?.id ?? null);
    setPayAmount(formatMoney(pagandoRestante ? invoiceSituacao?.restante ?? 0 : totalInvoice));
    setPayDate(todayISO());
    setPayInvoiceOpen(true);
  }

  async function handlePayInvoice() {
    if (!selectedCard || pagamentoEmCurso.current === contextoCredito.current.geracao || !montadoCredito.current) return;
    const amount = parseAmount(payAmount);
    if (!amount || amount <= 0) {
      Alert.alert('Valor inválido', 'Informe o valor pago da fatura.');
      return;
    }
    if (!isDemoMode && (!session || selectedCard.user_id !== session.user.id || contextoCredito.current.auth !== identidade)) {
      Alert.alert('Pagamento não iniciado', 'A conta mudou. Abra a fatura novamente na conta atual.');
      return;
    }
    const geracao = contextoCredito.current.geracao;
    const vigente = () => montadoCredito.current && geracao === contextoCredito.current.geracao;
    let recarregar = false;
    let enviado = false;
    pagamentoEmCurso.current = geracao;
    setPaySaving(true);
    try {
      if (isDemoMode && pagandoRestante && currentInvoicePayment) {
        const fakeTx: Transaction = {
          id: `tx-${Date.now()}`,
          user_id: 'demo',
          type: 'out',
          description: `Pagamento da fatura ${selectedCard.name} (${formatMonthYear(viewYear, viewMonth)}), restante`,
          amount,
          category: 'Cartão de crédito',
          color: selectedCard.color,
          occurred_on: payDate,
          recurring: false,
          parent_id: null,
          wallet_id: payWalletId,
          created_at: new Date().toISOString(),
        };
        setTransactions((prev) => [fakeTx, ...prev]);
        setInvoicePayments((prev) => prev.map((inv) => inv.id !== currentInvoicePayment.id ? inv : {
          ...inv,
          amount: Number(inv.amount) + amount,
          extra_transaction_ids: [...(inv.extra_transaction_ids ?? []), fakeTx.id],
        }));
      } else if (pagandoRestante && currentInvoicePayment) {
        enviado = true;
        const registro = await payCardInvoiceRemainder({
          invoice: currentInvoicePayment,
          amount,
          paid_on: payDate,
          wallet_id: payWalletId,
        });
        if (!vigente()) return;
        if (registro.user_id !== session?.user.id) {
          Alert.alert('Confira o pagamento', 'A conta mudou. Confira o histórico da conta de origem antes de qualquer novo pagamento.');
          return;
        }
        recarregar = true;
        setInvoicePayments(prev => [...prev.filter(p => p.id !== registro.id), registro]);
        /* O servidor não soma de novo se outro toque já tinha somado: o valor
           devolvido diz se ESTE pedido entrou. */
        if (Math.round(Number(registro.amount) * 100) !== Math.round((Number(currentInvoicePayment.amount) + amount) * 100)) {
          setPayInvoiceOpen(false);
          Alert.alert('Pagamento não lançado', 'O valor pago desta fatura mudou antes deste pagamento. Confira a fatura atualizada e tente de novo, se ainda faltar algo.');
          return;
        }
      } else if (isDemoMode) {
        const fakeTx: Transaction = {
          id: `tx-${Date.now()}`,
          user_id: 'demo',
          type: 'out',
          description: `Pagamento da fatura ${selectedCard.name} (${formatMonthYear(viewYear, viewMonth)})`,
          amount,
          category: 'Cartão de crédito',
          color: selectedCard.color,
          occurred_on: payDate,
          recurring: false,
          parent_id: null,
          wallet_id: payWalletId,
          created_at: new Date().toISOString(),
        };
        const fakePayment: CreditCardInvoicePayment = {
          id: `inv-${Date.now()}`,
          user_id: 'demo',
          card_id: selectedCard.id,
          year: viewYear,
          month: viewMonth,
          amount,
          paid_on: payDate,
          wallet_id: payWalletId,
          paid_transaction_id: fakeTx.id,
          created_at: new Date().toISOString(),
        };
        setTransactions((prev) => [fakeTx, ...prev]);
        setInvoicePayments((prev) => [...prev, fakePayment]);
      } else {
        enviado = true;
        const registro = await payCardInvoice({
          card: selectedCard,
          year: viewYear,
          month: viewMonth,
          amount,
          paid_on: payDate,
          wallet_id: payWalletId,
        });
        if (!vigente()) return;
        if (registro.user_id !== session?.user.id) {
          Alert.alert('Confira o pagamento', 'A conta mudou. Confira o histórico da conta de origem antes de qualquer novo pagamento.');
          return;
        }
        recarregar = true;
        setInvoicePayments(prev => [...prev.filter(p => p.id !== registro.id), registro]);
        /* Com a fatura já paga em outro aparelho, o servidor devolve o
           pagamento existente sem lançar nada. Dizer "Fatura paga" ali seria
           mentira. */
        if (Math.round(Number(registro.amount) * 100) !== Math.round(amount * 100)) {
          setPayInvoiceOpen(false);
          Alert.alert('Essa fatura já tinha um pagamento', 'Nada novo foi lançado. Confira a fatura atualizada e, se ainda faltar algo, use "Pagar restante".');
          return;
        }
      }
      const faltava = pagandoRestante ? invoiceSituacao?.restante ?? 0 : totalInvoice;
      const quitou = Math.round(amount * 100) >= Math.round(faltava * 100);
      pagouFaturaNestaAbertura.current = true;
      hapticSuccess();
      triggerToast(quitou ? 'Fatura paga' : 'Pagamento registrado');
      setPayInvoiceOpen(false);
    } catch (e: any) {
      if (vigente()) Alert.alert('Erro ao pagar fatura', e.message);
    } finally {
      if (pagamentoEmCurso.current === geracao) pagamentoEmCurso.current = null;
      if (vigente()) {
        setPaySaving(false);
        // A RPC já decidiu o pagamento; recorrências/notificações não seguram o recibo.
        if (recarregar) void loadData().catch(() => {
          if (vigente()) console.warn('[credito] atualização secundária do pagamento indisponível.');
        });
      } else if (enviado && montadoCredito.current) {
        /* O pedido saiu e a conta mudou antes da resposta. Sem valor nem cartão:
           quem lê pode já ser outra pessoa. */
        Alert.alert('Confira o pagamento', 'O acesso à conta mudou durante o pagamento. Confira o histórico da conta de origem antes de qualquer novo pagamento.');
      }
    }
  }

  function confirmReopenInvoice() {
    if (!currentInvoicePayment) return;
    const saidas = [currentInvoicePayment.paid_transaction_id, ...(currentInvoicePayment.extra_transaction_ids ?? [])];
    setDesfazerAlvo({ pagamento: currentInvoicePayment, saidas });
  }

  async function desfazerPagamento(pagamento: CreditCardInvoicePayment, saidas: (string | null)[]) {
    if (isDemoMode) {
      setTransactions((prev) => prev.filter((t) => !saidas.includes(t.id)));
      setInvoicePayments((prev) => prev.filter((inv) => inv.id !== pagamento.id));
      triggerToast('Pagamento desfeito (exemplo)');
      return;
    }
    try {
      await reopenCardInvoice(pagamento);
      triggerToast('Pagamento desfeito');
      await loadData();
    } catch (e: any) {
      Alert.alert('Erro ao desfazer pagamento', e.message);
    }
  }

  /* Abre o sheet em branco, pra criar. Limpa campo por campo porque o mesmo
     sheet pode ter acabado de servir pra editar um cartão existente. */
  function abrirNovoCartao() {
    setEditingCardId(null);
    setCardName('');
    setCorCartao('banco');
    setCardBank(BANKS[0].id);
    setCardDigits('');
    setCardLimit('');
    setCardClosingDay('15');
    setCardDueDay('22');
    setCardFormError(null);
    setNewCardOpen(true);
  }

  /* Abre o sheet preenchido com um cartão já cadastrado. */
  function abrirEdicaoCartao(card: CreditCard) {
    setEditingCardId(card.id);
    setCardName(card.name);
    setCorCartao(escolhaDaCor(card.color));
    setCardBank(card.bank);
    setCardDigits(card.last_digits ?? '');
    setCardLimit(formatMoneyInput(String(Math.round(Number(card.limit_amount || 0) * 100))));
    setCardClosingDay(String(card.closing_day));
    setCardDueDay(String(card.due_day));
    setCardFormError(null);
    setNewCardOpen(true);
  }

  // Salvar cartão (criação ou edição)
  async function handleSaveCard() {
    if (!cardName.trim()) {
      setCardFormError('Informe um nome para identificar o cartão.');
      return;
    }
    const limit = parseAmount(cardLimit);
    if (!limit || limit <= 0) {
      setCardFormError('Informe um limite total maior que zero.');
      return;
    }
    setCardFormError(null);

    setCardSaving(true);
    try {
      if (editingCardId) {
        const alteracoes = {
          name: cardName.trim(),
          bank: cardBank,
          color: corParaSalvar(corCartao, cardBank),
          last_digits: cardDigits.trim() || undefined,
          limit_amount: limit,
          closing_day: Number(cardClosingDay) || 15,
          due_day: Number(cardDueDay) || 22,
        };
        if (isDemoMode) {
          setCards((prev) => prev.map((c) => (c.id === editingCardId ? { ...c, ...alteracoes } : c)));
        } else {
          /* Atualiza a lista com a própria linha que o banco devolveu, em vez
             de pedir `loadData()` de novo: `fetchCreditCards` (via
             `comCacheOffline`) pode, numa falha de rede rápida bem no
             instante seguinte, devolver o disco de ANTES da edição sem
             avisar ninguém (achado N1, confirmado em 26/09 com 3 cartões
             "AUDIT" criados de verdade no banco e nunca vistos em nenhuma
             sessão de QA). A linha que voltou do próprio `update`/`insert`
             já é a fonte de verdade — não precisa ser buscada de novo. */
          const atualizado = await updateCreditCard(editingCardId, alteracoes);
          setCards((prev) => prev.map((c) => (c.id === editingCardId ? atualizado : c)));
        }
        hapticSuccess();
        triggerToast('Cartão atualizado');
      } else if (isDemoMode) {
        const fakeCard: CreditCard = {
          id: `card-${Date.now()}`,
          user_id: 'demo',
          name: cardName.trim(),
          bank: cardBank,
          color: corParaSalvar(corCartao, cardBank),
          last_digits: cardDigits.trim() || undefined,
          limit_amount: limit,
          closing_day: Number(cardClosingDay) || 15,
          due_day: Number(cardDueDay) || 22,
          created_at: new Date().toISOString(),
        };
        setCards((prev) => [...prev, fakeCard]);
        hapticSuccess();
        triggerToast('Cartão cadastrado com sucesso');
      } else {
        /* Mesmo motivo do ramo de edição acima: a lista ganha a linha que o
           `insert` devolveu, sem depender de um `loadData()` que pode voltar
           com o disco de antes do cartão existir. */
        const criado = await addCreditCard({
          name: cardName.trim(),
          bank: cardBank,
          color: corParaSalvar(corCartao, cardBank),
          last_digits: cardDigits.trim() || undefined,
          limit_amount: limit,
          closing_day: Number(cardClosingDay) || 15,
          due_day: Number(cardDueDay) || 22,
          wallet_id: activeWallet?.id ?? wallets.find((w) => w.is_default)?.id ?? wallets[0]?.id ?? null,
        });
        setCards((prev) => [...prev, criado]);
        hapticSuccess();
        triggerToast('Cartão cadastrado com sucesso');
      }
      setNewCardOpen(false);
      setEditingCardId(null);
      setCardName('');
      setCardDigits('');
      setCardLimit('');
    } catch (e: any) {
      Alert.alert('Erro ao salvar cartão', e.message);
    } finally {
      setCardSaving(false);
    }
  }

  /* Abrir o sheet em branco. Precisa limpar campo por campo porque o mesmo
     sheet pode ter acabado de ser usado pra editar — sem isto, "Lançar no
     Crédito" abriria com os dados do último lançamento aberto. */
  function abrirNovaCompra() {
    setFalaOuvida(undefined);
    setDicaDaDataVoz(null);
    operacaoVoz.current = null;
    falaGuardadaDaRevisao.current = undefined;
    setEditingTxId(null);
    setTxDesc('');
    setTxAmount('');
    setTxInstallments('1');
    setTxRecurring(false);
    setTxDate(todayISO());
    // Sem categoria padrão: o formulário pergunta ao salvar.
    setTxCategory('');
    setTxCatColor('');
    setTxCardId(cartaoPadraoDoFormulario());
    setNewTxOpen(true);
  }

  /* Abrir o sheet preenchido a partir de uma fala reconhecida por voz (Início
     ou Lançamentos, quando ehIntencaoCredito detecta "no crédito"/parcelamento
     e navega pra cá em vez de abrir o modal de colar comprovante). Mesmo
     extrator do modal (valor/descrição/categoria); o cartão é casado pelo
     nome/banco citado (matchCardByText). Sem cartão casado, o formulário só
     vem preenchido quando não há escolha (ver cartaoPadraoDoFormulario). */
  function abrirNovaCompraDoTexto(textoDaFala: string, ref: ReferenciaDaFala = { referencia: todayISO(), aproximada: true }) {
    setFalaOuvida(textoDaFala);
    operacaoVoz.current = randomUUID();
    setEditingTxId(null);
    /* A data dita na fala, pela MESMA função da tarefa do app e do widget
       (data na voz, 30/09/2026; regra 13). Valor e descrição leem o texto
       sem ela. Data duvidosa deixa o campo vazio: a pessoa escolhe. */
    const inicial = dataInicialDaRevisao(textoDaFala, ref);
    const texto = inicial.textoSemData;
    const carteiraCasada = matchWalletByText(texto, wallets);
    const textoFinanceiro = carteiraCasada ? limparReferenciaCarteira(texto, carteiraCasada.name) : texto;
    if (/\bparcel(?:as?|ado|ada|ei|ar)\b|\b\d+\s*(?:x|vezes)\b/i.test(textoFinanceiro) && parseParcelas(textoFinanceiro) === null) {
      Alert.alert('Confirme o parcelamento', 'Não reconheci uma quantidade válida de 2 a 36 parcelas. Repita a compra com a quantidade correta.');
      return;
    }
    const guessedAmount = valorSeguroParaRevisaoVoz(textoFinanceiro);
    const cartoesElegiveis = carteiraCasada ? cards.filter((c) => c.wallet_id === carteiraCasada.id) : walletCards;
    const cartaoCasado = matchCardByText(textoFinanceiro, cartoesElegiveis);
    // Com o cartão já casado, para "crédito C6" não virar parte do nome.
    const guessedDesc = descricaoDoLancamento(textoFinanceiro, 'out', cartaoCasado);
    const guessedCat = categoriaReconhecida(cartaoCasado ? limparReferenciaCartao(textoFinanceiro, cartaoCasado) : textoFinanceiro, categoriasExtras);
    const carteiraMencionada = citaCarteira(texto);
    setTxWalletId(carteiraCasada?.id ?? (carteiraMencionada ? '' : activeWallet?.id ?? wallets.find((w) => w.is_default)?.id ?? wallets[0]?.id ?? ''));
    setTxDesc(guessedDesc);
    setTxAmount(guessedAmount != null && guessedAmount > 0 ? formatMoney(guessedAmount) : '');
    setTxCategory(guessedCat?.name ?? '');
    setTxCatColor(guessedCat?.color ?? '');
    setTxCardId(cartaoCasado?.id || '');
    setTxInstallments(String(parseParcelas(textoFinanceiro) ?? 1));
    /* Era `false` fixo: "Netflix 39,90 no crédito todo mês" abria como compra
       avulsa e a assinatura sumia do mês seguinte. `parseRecorrencia` já
       devolve false sozinha quando há parcelamento na frase — as duas coisas
       são contraditórias e o parcelamento vence. */
    setTxRecurring(parseRecorrencia(textoFinanceiro));
    setTxDate(inicial.data ?? '');
    setNewTxOpen(true);
    /* Campo vazio precisa de explicação: a dica do núcleo, a mesma do Colar,
       cita a data que a fala indicou, sem pré-selecioná-la. Ela aparece na
       própria janela, abaixo da data (janela única, 08/10/2026); sem dica do
       núcleo, um texto de reserva, para o campo vazio nunca ficar mudo. */
    setDicaDaDataVoz(inicial.data ? inicial.dica : inicial.dica ?? 'A data da fala não ficou clara. Escolha a data.');
  }

  /* Crédito nunca grava sem a pessoa escolher o cartão (decisão do autor,
     23/09/2026). O formulário só vem preenchido quando não há escolha a fazer:
     o cartão aberto na tela, ou o único da carteira. Com dois ou mais, fica
     vazio e a folha pede o cartão. Antes caía no primeiro da lista. */
  function cartaoPadraoDoFormulario(): string {
    if (selectedCard) return selectedCard.id;
    return walletCards.length === 1 ? walletCards[0].id : '';
  }

  /* Abrir o sheet já preenchido com um lançamento existente. */
  function abrirEdicaoCompra(tx: Transaction) {
    setFalaOuvida(undefined);
    setDicaDaDataVoz(null);
    setEditingTxId(tx.id);
    setTxDesc(tx.description);
    setTxAmount(formatMoney(Number(tx.amount)));
    setTxCardId(tx.card_id || cartaoPadraoDoFormulario());
    setTxCategory(tx.category);
    setTxCatColor(tx.color);
    setTxDate(tx.occurred_on);
    setTxInstallments('1');
    setTxRecurring(!!tx.recurring);
    setNewTxOpen(true);
  }

  // Salvar compra no cartão (criação ou edição — o sheet devolve os valores)
  async function handleSaveCreditTx(valores: ValoresLancamento, editingTxId: string | null = null) {
    if (!valores.description.trim()) {
      Alert.alert('Descrição obrigatória', 'Informe onde o gasto foi feito.');
      return;
    }
    const amount = parseAmount(valores.amount);
    if (!amount || amount <= 0) {
      Alert.alert('Valor inválido', 'Informe o valor da compra.');
      return;
    }


    const targetCard = cards.find((c) => c.id === valores.card_id);
    if (!targetCard || (targetCard.wallet_id && targetCard.wallet_id !== valores.wallet_id)) {
      Alert.alert('Escolha o cartão', 'Selecione um cartão da carteira escolhida.');
      return;
    }
    const totalInst = Math.max(1, valores.installments);

    setTxSaving(true);
    try {
      if (editingTxId) {
        /* Editar não mexe em parcelamento: alterar o número de parcelas de
           uma compra já lançada significaria apagar e recriar N linhas, e
           cada parcela é uma transação própria. Aqui edita-se só a linha
           aberta — mesma regra que o Lançamentos já aplica. */
        const alteracoes = {
          description: valores.description.trim(),
          amount,
          category: valores.category,
          color: valores.color,
          occurred_on: valores.occurred_on,
          card_id: targetCard?.id,
          bank: targetCard?.bank || 'outro',
          /* Desligar aqui encerra a série: a geração olha `recurring` da
             cabeça, então o mês que vem simplesmente não nasce — sem apagar
             nada do que já foi cobrado. */
          recurring: valores.recurring,
          wallet_id: valores.wallet_id,
        };
        if (isDemoMode) {
          setTransactions((prev) =>
            prev.map((t) => (t.id === editingTxId ? { ...t, ...alteracoes } : t))
          );
        } else {
          await updateTransaction(editingTxId, alteracoes);
          await loadData();
        }
        hapticSuccess();
        triggerToast('Lançamento atualizado');
        setNewTxOpen(false);
        setEditingTxId(null);
        setTxDesc('');
        setTxAmount('');
        setTxInstallments('1');
        return;
      }

      if (isDemoMode) {
        /* Mesmo critério do caminho real: parcelado vira N lançamentos, um
           por mês, cada um com a fração do valor — senão a fatura do mês da
           compra mostraria o valor total de uma compra de 10x inteiro. */
        const n = Math.max(1, totalInst);
        const base = Math.round((amount / n) * 100) / 100;
        const lastAmount = Math.round((amount - base * (n - 1)) * 100) / 100;
        const fakeRows: Transaction[] = Array.from({ length: n }, (_, i) => {
          const d = new Date(valores.occurred_on + 'T00:00:00');
          d.setMonth(d.getMonth() + i);
          const pad = (v: number) => String(v).padStart(2, '0');
          return {
            id: `tx-${Date.now()}-${i}`,
            user_id: 'demo',
            type: 'out',
            description: n > 1 ? `${valores.description.trim()} (${i + 1}/${n})` : valores.description.trim(),
            amount: i === n - 1 ? lastAmount : base,
            category: valores.category,
            color: valores.color,
            occurred_on: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
            recurring: n > 1 ? false : valores.recurring,
            parent_id: null,
            payment_method: 'credit',
            bank: targetCard?.bank || 'outro',
            card_id: targetCard?.id,
            installment_current: i + 1,
            installment_total: n,
            created_at: new Date().toISOString(),
          };
        });
        setTransactions((prev) => [...fakeRows, ...prev]);
      } else if (operacaoVoz.current && targetCard) {
        const base = {
          type: 'out' as const, description: valores.description.trim(), amount,
          category: valores.category, color: valores.color,
          occurred_on: valores.occurred_on, payment_method: 'credit' as const,
          card_id: targetCard.id,
          wallet_id: valores.wallet_id,
        };
        const resultado = await registrarOperacaoVoz(operacaoVoz.current, 'app',
          totalInst > 1 ? { ...base, kind: 'installment', installments: totalInst }
            : { ...base, kind: 'transaction', recurring: valores.recurring },
          undefined, falaGuardadaDaRevisao.current);
        const desfecho = desfechoDaOperacaoVoz(resultado);
        if (desfecho === 'pendente') Alert.alert('Salvo no aparelho', 'A compra será sincronizada quando houver conexão.');
        else if (desfecho !== 'nova') { const m = mensagemDeErroVoz(desfecho); Alert.alert(m.titulo, m.texto); }
        operacaoVoz.current = null;
        falaGuardadaDaRevisao.current = undefined;
        if (resultado.status !== 'pending') await loadData();
      } else if (totalInst > 1) {
        const { guardado } = await salvarOuGuardarParceladaNoAparelho({
          type: 'out',
          description: valores.description.trim(),
          amount,
          category: valores.category,
          color: valores.color,
          occurred_on: valores.occurred_on,
          installments: totalInst,
          payment_method: 'credit',
          bank: targetCard?.bank || 'outro',
          card_id: targetCard?.id,
          wallet_id: valores.wallet_id,
        });
        if (guardado) marcarLancamentosAlterados();
        await loadData();
        triggerToast(guardado ? 'Sem conexão. Compra parcelada salva no aparelho' : 'Gasto no crédito registrado');
      } else {
        const { guardado } = await salvarOuGuardarNoAparelho({
          type: 'out',
          description: valores.description.trim(),
          amount,
          category: valores.category,
          color: valores.color,
          occurred_on: valores.occurred_on,
          recurring: valores.recurring,
          payment_method: 'credit',
          bank: targetCard?.bank || 'outro',
          card_id: targetCard?.id,
          wallet_id: valores.wallet_id,
        });
        if (guardado) marcarLancamentosAlterados();
        await loadData();
        triggerToast(guardado ? 'Sem conexão. Gasto no crédito salvo no aparelho' : 'Gasto no crédito registrado');
      }
      hapticSuccess();
      setNewTxOpen(false);
      setTxDesc('');
      setTxAmount('');
      setTxInstallments('1');
    } catch (e: any) {
      Alert.alert('Erro ao salvar compra', e.message);
    } finally {
      setTxSaving(false);
    }
  }

  function confirmDeleteCard(card: CreditCard) {
    Alert.alert('Excluir cartão', `Remover "${card.name}"? As compras já feitas nele continuam no histórico, só perdem o vínculo com o cartão.`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Excluir',
        style: 'destructive',
        onPress: async () => {
          if (isDemoMode) {
            setCards((prev) => prev.filter((c) => c.id !== card.id));
            if (selectedCardId === card.id) setSelectedCardId('all');
            triggerToast('Cartão removido (exemplo)');
            return;
          }
          try {
            await deleteCreditCard(card.id);
            /* Os lembretes de fatura do cartão iam ficar tocando para um
               cartão que não existe (achado C1-b, 26/09/2026). */
            cancelarLembretesDoCartao(card.id).catch((erro) => {
              console.error('[credito] não consegui cancelar os lembretes do cartão excluído', erro);
            });
            /* Sem `loadData()`: o mesmo risco do achado N1 (comentário na
               edição/criação, acima), só que ao contrário — um `fetchCreditCards`
               que voltasse com o disco de ANTES da exclusão traria o cartão
               apagado de volta pra lista. */
            setCards((prev) => prev.filter((c) => c.id !== card.id));
            if (selectedCardId === card.id) setSelectedCardId('all');
            triggerToast('Cartão removido');
          } catch (e: any) {
            Alert.alert('Erro ao excluir cartão', e.message);
          }
        },
      },
    ]);
  }

  async function confirmDeleteTx(tx: Transaction) {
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
          await loadData();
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
          await loadData();
        } catch (e: any) {
          Alert.alert('Erro ao excluir', e.message);
        }
      },
      /* "Este e os próximos": encerra a cobrança recorrente e mantém as dos
         meses anteriores. */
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
          await loadData();
        } catch (e: any) {
          Alert.alert('Erro ao encerrar a repetição', e.message);
        }
      },
    });
  }

  /* Web com barra lateral: o mês mora na faixa do topo, que já aparece
     enquanto a tela carrega para a linha não piscar. */
  const seletorDeMes = (
    <MonthSelector
      noCabecalho={cabecalhoLateral}
      year={viewYear}
      month={viewMonth}
      mode="invoice"
      /* Na visão Total quem diz o que é "atual" é o ciclo dos cartões, não
         o calendário — e quando eles discordam, ninguém diz. */
      currentYear={
        selectedCard
          ? mesFaturaDoLancamento(todayISO(), selectedCard.closing_day).year
          : faturaAtualTotal?.year
      }
      currentMonth={
        selectedCard
          ? mesFaturaDoLancamento(todayISO(), selectedCard.closing_day).month
          : faturaAtualTotal?.month
      }
      onChange={(y, m) => {
        if (selectedCardId === 'all') {
          setSelectedYear(y);
          setSelectedMonth(m);
        } else {
          setFaturaCardYear(y);
          setFaturaCardMonth(m);
        }
      }}
      /* Ritmo de 16 entre os blocos no celular. Com cartões e sem o aviso
         de faturas fechadas, quem faz os 16 é o recuo do carrossel (que
         também dá folga à sombra e ao cartão selecionado, que sobe 2);
         nos outros casos é a margem do seletor. */
      margemInferiorSetas={walletCards.length > 0 && !temFaturaFechada ? 0 : screenRhythm.gap}
    />
  );

  if (loading) {
    return (
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.screen}>
        {cabecalhoLateral && <ScreenHeader title="Crédito" mes={seletorDeMes} />}
        <EsqueletoRecarga variante="inicio" estilo={reguas.conteudo} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.screen}>
      <ScreenHeader
        title="Crédito"
        mes={cabecalhoLateral && !intervaloCategoria ? seletorDeMes : undefined}
        right={
          <>
            <HeaderAction
              icon="card-outline"
              label={largura < 420 ? undefined : "+ Cartão"}
              accessibilityLabel="Cadastrar cartão"
              onPress={abrirNovoCartao}
            />
            <BotaoPrivacidade onAviso={triggerToast} />
            <WalletPill />
            {Platform.OS === 'web' && (
              <HeaderAction destaque icon="add" label={webLarga ? "Compra" : undefined} accessibilityLabel="Lançar compra no crédito" onPress={abrirNovaCompra} />
            )}
          </>
        }
      />
      <FaixaOffline estilo={[reguas.conteudo, { marginTop: spacing.sm }]} />

      {/* A faixa acima diz "estou mostrando dado salvo"; esta diz outra coisa,
          mais grave: parte do dado NÃO existe no aparelho, e o total na tela é
          menor que o de verdade. Duas frases, porque são dois fatos. */}
      {!intervaloCategoria && parcelaIncerta && (
        <View style={[styles.avisoIncompleto, reguas.conteudo]} accessibilityRole="alert">
          <IconeGrana nome="aviso" tamanho={16} cor={theme.danger} aria-hidden />
          <Text style={styles.avisoIncompletoTexto}>
            Não achei a compra original de uma parcela desta fatura, então o total pode estar
            errado. Conecte para conferir.
          </Text>
        </View>
      )}
      {!intervaloCategoria && faturaIncompleta && (
        <View style={[styles.avisoIncompleto, reguas.conteudo]} accessibilityRole="alert">
          <IconeGrana nome="aviso" tamanho={16} cor={theme.danger} aria-hidden />
          <Text style={styles.avisoIncompletoTexto}>
            Falta um mês que nunca foi aberto com internet, então o total pode estar menor que o
            real. Conecte para ver a fatura completa.
          </Text>
        </View>
      )}

      <SectionList onScroll={fabRolagem.onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={!reguas.ativa}
        ref={listaRef}
        style={styles.scroll}
        sections={secoesDeLancamentos}
        keyExtractor={(tx) => tx.id}
        initialNumToRender={12}
        maxToRenderPerBatch={12}
        windowSize={7}
        removeClippedSubviews={Platform.OS === 'android'}
        keyboardShouldPersistTaps="handled"
        renderItem={renderCompra}
        renderSectionHeader={({ section }) => selectedCardId === 'all' ? (
          /* Mesmo recuo das compras abaixo: sem ele o subtotal terminava 12 dp
             à direita do "− R$" das linhas e a coluna de valores não alinhava. */
          <View style={[styles.cardSectionHeader, linhaLista.recuo]}>
            <View style={styles.cardSectionIdentity}>
              <View style={[styles.cardSectionDot, { backgroundColor: section.cor ?? theme.inkFaint }]} />
              <View style={styles.cardSectionText}>
                <Text style={styles.cardSectionTitle}>{section.titulo}</Text>
                <Text style={styles.cardSectionPeriod}>
                  {intervaloCategoria
                    ? semViuva(`${formatDateLabel(intervaloCategoria.inicio)} a ${formatDateLabel(intervaloCategoria.fim)}`)
                    : section.cartao
                    ? `Ciclo ${rotuloPeriodoFatura(viewYear, viewMonth, section.cartao.closing_day)}`
                    : 'Sem ciclo definido'}
                </Text>
              </View>
            </View>
            <PrivacyValue>
              <Text style={styles.cardSectionSubtotal}>{`R$${formatMoney(section.subtotal)}`}</Text>
            </PrivacyValue>
          </View>
        ) : null}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={[styles.content, reguas.conteudo, { paddingBottom: Platform.OS === 'web' ? paddingConteudo : tecladoAberto ? paddingConteudo + alturaTeclado : paddingConteudoComFab }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadData();
              void consultaCategoria.carregar();
            }}
            tintColor={theme.ink}
          />
        }
        ListHeaderComponent={
          <>
        {intervaloCategoria ? <CategoriasContexto mostrarSeletor={false} mostrarPeriodo visao="credito" onChange={() => {}} resultado={consultaCategoria.resultado} erro={consultaCategoria.erro} carregar={consultaCategoria.carregar} /> : <>
        {/* Seletor do mês de fechamento — agregado na visão Total e fatura a
            fatura quando um cartão está selecionado. */}
        {!cabecalhoLateral && seletorDeMes}

        {/* Carrossel de Cartões */}
        {temFaturaFechada && (
          <View style={[styles.invoicesDueBanner, webLarga && styles.invoicesDueBannerLargo]} accessibilityRole="alert">
            <Text style={styles.invoicesDueTitle}>Faturas fechadas aguardando pagamento</Text>
            {faturasFechadasPendentes.map(({ card, year, month, restante }) => (
              <ComPrivacidade key={`${card.id}-${year}-${month}`}>{(oculto) => (
              <AppPressable
                style={styles.invoiceDueRow}
                onPress={() => {
                  hapticTap();
                  faturaForcada.current = { cardId: card.id, year, month };
                  setFaturaCardYear(year);
                  setFaturaCardMonth(month);
                  setSelectedCardId(card.id);
                }}
                accessibilityLabel={oculto ? `Abrir fatura de ${card.name}, valor oculto` : `Abrir fatura de ${card.name}, falta ${formatBRL(restante)}`}
              >
                <RotuloQueEmpilha rotulo={card.name} rotuloStyle={styles.invoiceDueCardName} style={styles.invoiceDueLinha}>
                  <View style={styles.invoiceDueValor}>
                    <PrivacyValue><Text numberOfLines={1} style={styles.invoiceDueAmount}>{`Falta\u00A0${formatBRL(restante)}`}</Text></PrivacyValue>
                    <IconeGrana nome="avancar" tamanho={16} cor={theme.accent2} />
                  </View>
                </RotuloQueEmpilha>
              </AppPressable>
              )}</ComPrivacidade>
            ))}
          </View>
        )}

        {walletCards.length > 0 ? (
          /* Uma fileira só, que quebra onde a largura acaba. O FlatList pede 2 ou
             mais colunas para aceitar o estilo da fileira. */
          <FlatList
            key={gradeCartoes ? `grade-${colunasCartoes}` : 'faixa'}
            horizontal={!gradeCartoes}
            numColumns={gradeCartoes ? colunasCartoes : undefined}
            columnWrapperStyle={gradeCartoes ? styles.cardsGradeLinha : undefined}
            data={walletCards}
            keyExtractor={(card) => card.id}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={[
              styles.cardsRow,
              !gradeCartoes && styles.cardsFaixa,
              gradeCartoes && styles.cardsGrade,
              !gradeCartoes && temFaturaFechada && styles.aposFaturas,
            ]}
            style={gradeCartoes ? [styles.cardsGradeLista, temFaturaFechada && styles.aposFaturas] : undefined}
            scrollEnabled={!gradeCartoes}
            initialNumToRender={4}
            windowSize={5}
            renderItem={({ item: card }) => {
              /* "Fatura atual" de CADA cartão do carrossel, sempre pelo ciclo
                 DAQUELE cartão (mesFaturaDoLancamento com o closing_day dele)
                 — nunca por mês civil, senão um lançamento no fim do ciclo
                 (ex.: dia 25 com fechamento dia 20) contava no mês civil
                 errado e parecia não ter "se juntado" com o resto da fatura.
                 O cartão que está com o painel de detalhe aberto embaixo
                 acompanha o ciclo NAVEGADO ali (evita a pílula do carrossel
                 mostrar um valor e o painel de baixo mostrar outro pro mesmo
                 cartão); os demais mostram a fatura REAL em aberto agora. */
              const cicloDoCard =
                selectedCardId === 'all' || selectedCardId === card.id
                  ? { year: viewYear, month: viewMonth }
                  : mesFaturaDoLancamento(todayISO(), card.closing_day);
              const cicloAtualDoCard = mesFaturaDoLancamento(todayISO(), card.closing_day);
              const ehCicloAtual = cicloDoCard.year === cicloAtualDoCard.year && cicloDoCard.month === cicloAtualDoCard.month;
              const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
              const cardSpent = somaDaFatura(filtrarLancamentosDaFatura(
                walletTransactions,
                walletCards,
                card.id,
                cicloDoCard.year,
                cicloDoCard.month,
                datasDasCompras
              ));
              /* O que já foi pago devolve limite, como no banco. O valor exibido
                 continua sendo o total da fatura, igual ao painel abaixo. */
              const pagamentoDoCard = invoicePayments.find(
                (inv) => inv.card_id === card.id && inv.year === cicloDoCard.year && inv.month === cicloDoCard.month
              );
              const limiteUsado = situacaoDaFatura(cardSpent, pagamentoDoCard, null).restante;
              const vence = dataVencimentoFatura(cicloDoCard.year, cicloDoCard.month, card.due_day, card.closing_day);
              const limitPct = Math.min(1, limiteUsado / (card.limit_amount || 1));

              return (
                // Mesmo motivo do card de conta em contas.tsx: `BotaoOpcoesItem`
                // é `<button>` de verdade na web (react-native-web mapeia
                // accessibilityRole="button" pra a tag nativa), e não pode
                // morar DENTRO de outro `<button>` (esta `AppPressable` do
                // cartão). Vira irmão, posicionado por cima.
                <View key={card.id} style={{ position: 'relative', width: larguraCartao }}>
                  <CartaoCredito
                    largura={larguraCartao} reservarOpcoes nome={card.name} bankId={card.bank}
                    cor={card.color} ultimosDigitos={card.last_digits}
                    rotuloFatura={ehCicloAtual ? 'Fatura atual' : `Fatura de ${formatMonthYear(cicloDoCard.year, cicloDoCard.month)}`}
                    valorFatura={cardSpent} disponivel={Math.max(0, card.limit_amount - limiteUsado)}
                    vence={`${String(vence.getDate()).padStart(2, '0')}/${MESES[vence.getMonth()]}`}
                    usoDoLimite={limitPct} selecionado={selectedCardId === card.id}
                    apagado={selectedCardId !== 'all' && selectedCardId !== card.id}
                    onPress={() => {
                      hapticTap();
                      setSelectedCardId((curr) => (curr === card.id ? 'all' : card.id));
                    }}
                    accessibilityHint={`Filtra as compras por este cartão. ${webLarga ? 'Clique' : 'Toque'} de novo para ver todas.`}
                    onLongPress={() => {
                      setSelectedCardForAction(card);
                      setCardActionSheetOpen(true);
                    }}
                  />
                  {/* Editar/excluir moravam só no toque longo (e excluir
                      direto, sem menu nenhum) — o mesmo defeito das linhas de
                      lançamento, com agravante: era a ÚNICA forma de mexer
                      num cartão já cadastrado em todo o app. Gesto invisível
                      pra leitor de tela e teclado. Agora abre o mesmo menu
                      Editar/Excluir que lançamentos e contas já usam. */}
                  <View style={styles.botaoOpcoesFlutuanteCartao}>
                    <BotaoOpcoesItem
                      accessibilityLabel={`Opções de ${card.name}`}
                      onPress={() => {
                        setSelectedCardForAction(card);
                        setCardActionSheetOpen(true);
                      }}
                    />
                  </View>
                </View>
              );
            }}
          />
        ) : erroCarga ? (
          <SuperficieVidro semPadding variante="cartao" style={styles.emptyCardsCard} accessibilityRole="alert">
            <Ionicons name="cloud-offline-outline" size={32} color={theme.inkFaint} />
            <Text style={styles.emptyCardsTitle}>{erroCarga}</Text>
            <Text style={styles.emptyCardsSub}>
              Nada foi apagado. Seus cartões continuam salvos na sua conta.
            </Text>
            <AppPressable
              style={styles.emptyCardActionBtn}
              onPress={() => {
                setRefreshing(true);
                loadData();
              }}
            >
              <Text style={styles.emptyCardActionText}>Tentar de novo</Text>
            </AppPressable>
          </SuperficieVidro>
        ) : (
          <SuperficieVidro semPadding variante="cartao" style={styles.emptyCardsCard}>
            <IconeGrana nome="credito" tamanho={32} cor={theme.inkFaint} />
            <Text style={styles.emptyCardsTitle}>
              {carteiraSemCartao ? 'Nenhum cartão nesta carteira' : 'Nenhum cartão cadastrado'}
            </Text>
            <Text style={styles.emptyCardsSub}>
              {carteiraSemCartao
                ? 'Cadastre um cartão nesta carteira para acompanhar faturas e limites.'
                : 'Cadastre seus cartões (Nubank, Itaú, Inter, etc.) para acompanhar faturas e limites em tempo real.'}
            </Text>
            <AppPressable
              style={styles.emptyCardActionBtn}
              onPress={() => abrirNovoCartao()}
            >
              <Text style={styles.emptyCardActionText}>
                {carteiraSemCartao ? '+ Cadastrar cartão aqui' : '+ Cadastrar primeiro cartão'}
              </Text>
            </AppPressable>
            {carteiraSemCartao && (
              <AppPressable
                style={styles.emptyCardSwitchBtn}
                onPress={() => setWalletModalOpen(true)}
                accessibilityRole="button"
                accessibilityLabel="Trocar de carteira"
              >
                <Text style={styles.emptyCardSwitchText}>Trocar de carteira</Text>
              </AppPressable>
            )}
          </SuperficieVidro>
        )}

        {/* Resumo da Fatura Consolidada */}
        <SuperficieVidro semPadding variante="cartao" style={styles.invoiceSummaryCard}>
          <View style={[styles.invoiceHeadRow, ehCompacto && styles.invoiceHeadRowCompact]}>
            <View style={[styles.invoiceInfo, ehCompacto && styles.invoiceInfoCompact]}>
              <Text style={styles.invoiceLabel}>
                {selectedCardId === 'all'
                  ? activeWalletId === 'total'
                    ? 'Total das faturas (todos os cartões)'
                    : 'Total das faturas (cartões desta carteira)'
                  : 'Fatura do cartão selecionado'}
              </Text>
              <PrivacyValue>
                <Text style={styles.invoiceTotal}>{`R$${formatMoney(totalInvoice)}`}</Text>
              </PrivacyValue>
              {/* Parte paga: o total continua sendo o da fatura, e esta linha
                  diz quanto já foi e quanto falta. */}
              {invoiceSituacao && invoiceSituacao.pago > 0 && invoiceSituacao.restante > 0 && (
                <PrivacyValue>
                  <Text style={styles.invoiceClosingText}>
                    {`Pago R$${formatMoney(invoiceSituacao.pago)} · falta R$${formatMoney(invoiceSituacao.restante)}`}
                  </Text>
                </PrivacyValue>
              )}
              {selectedCard && invoiceDueDate && invoiceStatus && (
                <>
                  {/* Linha própria, fora da fileira com o selo: colada no
                      "Vence em" (que já tinha marcado o limite de largura
                      certo pro selo ao lado), "Fecha dia X · Vence em ..."
                      ficava comprida demais em telas estreitas, quebrava
                      linha e o selo sobrepunha o texto. Sem isso, "Setembro
                      2026" no seletor de mês acima parece mês civil por
                      engano — é o mês de FECHAMENTO da fatura, que pode ter
                      começado em agosto se o cartão fecha depois do dia 1. */}
                  <Text style={styles.invoiceClosingText}>
                    {`Ciclo ${rotuloPeriodoFatura(viewYear, viewMonth, selectedCard.closing_day)} · fecha dia ${selectedCard.closing_day}`}
                  </Text>
                  <View style={styles.invoiceStatusRow}>
                    <Text style={styles.invoiceDueText}>{`Vence em ${formatDateLabel(
                      `${invoiceDueDate.getFullYear()}-${String(invoiceDueDate.getMonth() + 1).padStart(2, '0')}-${String(
                        invoiceDueDate.getDate()
                      ).padStart(2, '0')}`
                    )}`}</Text>
                    <View style={[styles.invoiceStatusBadge, { borderColor: INVOICE_STATUS_LABEL[invoiceStatus].cor }]}>
                      {/* O selo "Falta R$…" é o único com valor: com o olho fechado diz só "Paga em parte". */}
                      <ComPrivacidade>{(oculto) => (
                      <Text style={[styles.invoiceStatusText, { color: INVOICE_STATUS_LABEL[invoiceStatus].cor }]}>
                        {oculto && invoiceStatus === 'parcial' ? 'Paga em parte' : INVOICE_STATUS_LABEL[invoiceStatus].texto}
                      </Text>
                      )}</ComPrivacidade>
                    </View>
                  </View>
                </>
              )}
            </View>
          </View>

          {/* Com saldo a pagar, o botão principal; com qualquer pagamento, o
              desfazer — inclusive numa fatura que ficou sem compra depois de
              paga, que antes escondia os dois botões. */}
          {selectedCard && invoiceStatus !== 'paga' && (invoiceSituacao?.restante ?? 0) > 0 && (
            <AppPressable style={styles.payInvoiceBtn} onPress={abrirPagarFatura}>
              <IconeGrana nome="pago" tamanho={16} cor={theme.paper} />
              <Text style={styles.payInvoiceBtnText}>{pagandoRestante ? 'Pagar restante' : 'Pagar fatura'}</Text>
            </AppPressable>
          )}
          {selectedCard && currentInvoicePayment && (
            <AppPressable style={styles.undoPayBtn} onPress={confirmReopenInvoice}>
              <Text style={styles.undoPayBtnText}>Desfazer pagamento</Text>
            </AppPressable>
          )}
        </SuperficieVidro>

        </>}
        {/* Lista de Compras no Crédito */}
        {(baseDasCompras.length > 0 || intervaloCategoria) && <View style={styles.buscaBloco} onLayout={(e) => { campoBuscaY.current = e.nativeEvent.layout.y; }}>
          <CampoBusca value={buscaCompra} onChangeText={setBuscaCompra} onFocus={() => { campoFocado.current = true; if (tecladoAberto) rolarAteCampoBusca(); }} onBlur={() => { campoFocado.current = false; }} />
          <ChipsCategoria opcoes={categoriasCompras} selecionada={categoriaEfetiva} onTodas={() => { setCategoriaCompra(null); setIntervaloCategoria(null); }} onSelect={categoria => { setCategoriaCompra(categoria); if (categoria === null) setIntervaloCategoria(null); }} keyboardShouldPersistTaps="handled" />
          {(categoriaEfetiva || intervaloCategoria || mostrarComprasFiltradas({ filtroAtivo: filtroCompraAtivo, comprasVisiveis: comprasVisiveis.length, cartaoSelecionado: selectedCardId !== 'all', cartoesNaLista: secoesDeLancamentos.length })) && <SuperficieVidro semPadding variante="cartao" style={styles.filteredSummaryCard}>
            <Text style={styles.filteredSummaryLabel}>{semViuva(categoriaEfetiva ? 'Gastos na categoria' : intervaloCategoria ? 'Gastos no crédito' : 'Compras filtradas')}</Text>
            <PrivacyValue><Text style={[styles.filteredSummaryVal, { color: theme.down }]}>{intervaloCategoria && !consultaCategoria.resultado ? 'Indisponível agora' : formatBRL(subtotalFiltrado)}</Text></PrivacyValue>
          </SuperficieVidro>}
          {comprasVisiveis.length === 0 && (!intervaloCategoria || consultaCategoria.resultado) && <Text style={styles.emptyText}>{semViuva('Nenhuma compra nesta busca.')}</Text>}
        </View>}
        {!intervaloCategoria && creditTransactions.length === 0 ? (
          <Text style={styles.emptyText}>Nenhuma compra no crédito nesta fatura.</Text>
        ) : null}
          </>
        }
        ListFooterComponent={<View style={{ height: 100 }} />}
      />

      {/* Lançar compra no crédito.

          Era um botão em linha ("Lançar no Crédito") dentro do cabeçalho do
          resumo da fatura, dividindo a linha com o total. Com o tamanho de
          exibição do Android aumentado, o total fica mais largo, a linha
          estoura e o botão saía PELA BORDA DIREITA da tela: filmado em
          12/09/2026, sobrava dele uma lasca de menta grudada na margem. O
          autor pediu o botão flutuante padrão no lugar.

          Flutuante resolve a classe inteira do problema, não só este caso: ele
          não divide espaço com texto nenhum, então nenhuma escala de fonte ou
          resolução consegue espremê-lo. É a mesma posição, o mesmo tamanho e o
          mesmo alvo de toque de `contas.tsx`. */}
      {Platform.OS !== 'web' && !tecladoAberto && <FabAnimado.View {...fabRolagem.props} style={[StyleSheet.absoluteFill, fabRolagem.props.style]}>
      <AppPressable
        onLayout={medirFab}
        style={({ hovered }) => [styles.fab, { bottom: tabBarTotal + spacing.md }, hovered && styles.fabHover]}
        tatil="toque"
        acaoNoToque
        onPress={abrirNovaCompra}
        accessibilityLabel="Lançar compra no crédito"
      >
        <IconeGrana nome="novo" tamanho={24} cor={theme.paper} />
      </AppPressable></FabAnimado.View>}

      {/* Modal: Novo/Editar Cartão de Crédito */}
      {jaAbriuCartao.current && <AppModal visible={newCardOpen} transparent onRequestClose={() => setNewCardOpen(false)}>
        <Sheet onClose={() => setNewCardOpen(false)}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle} accessibilityRole="header">{editingCardId ? 'Editar cartão de crédito' : 'Novo cartão de crédito'}</Text>
            <AppPressable onPress={() => setNewCardOpen(false)} hitSlop={hitSlopPara(22)} accessibilityRole="button" accessibilityLabel="Fechar">
              <IconeGrana nome="fechar" tamanho={22} cor={theme.inkFaint} />
            </AppPressable>
          </View>

          <View style={{ alignItems: 'center' }}>
            <CartaoCredito previa nome={cardName.trim() || bancoDoCartao(cardBank).name}
              bankId={cardBank} cor={corParaSalvar(corCartao, cardBank)} ultimosDigitos={cardDigits}
              rotuloFatura="Prévia da fatura" valorFatura={0} usoDoLimite={0}
              disponivel={parseAmount(cardLimit) || 0} />
          </View>

          <TextInput
            accessibilityLabel="Nome do cartão"
            maxLength={LIMITS.cardName}
            style={styles.input}
            placeholder="Nome do cartão (ex.: Nubank Black)"
            placeholderTextColor={theme.inkFaint}
            value={cardName}
            onChangeText={setCardName}
          />

          <Text style={styles.inputLabel}>Banco emissor</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.banksRow}>
            {BANKS.map((b) => (
              <AppPressable
                key={b.id}
                style={[
                  styles.bankChip,
                  cardBank === b.id && { borderColor: b.color, backgroundColor: theme.paperSelected },
                ]}
                onPress={() => setCardBank(b.id)}
              >
                <View style={[styles.bankChipDot, { backgroundColor: b.color }]} />
                <Text style={[styles.bankChipText, cardBank === b.id && { color: theme.ink}]}>
                  {b.name}
                </Text>
              </AppPressable>
            ))}
          </ScrollView>

          <Text style={[styles.inputLabel, { fontFamily: fonts.light }]}>
            Cor do cartão · {tonsCartao.find(tom => tom.id === corCartao)?.nome}
          </Text>
          <View style={styles.tonsCartao} accessibilityRole="radiogroup" accessibilityLabel="Cor do cartão">
            {tonsCartao.map(tom => (
              <AppPressable key={tom.id} accessibilityRole="radio" accessibilityLabel={tom.nome}
                accessibilityState={{ checked: corCartao === tom.id }} onPress={() => setCorCartao(tom.id)}
                style={styles.alvoTomCartao}
                onHoverIn={() => setTomEmFoco(tom.id)} onHoverOut={() => setTomEmFoco(null)}>

                <View style={[
                  styles.tomCartao, { backgroundColor: tom.cor },
                  tomEmFoco === tom.id && { borderColor: theme.ruleStrong },
                  corCartao === tom.id && { borderColor: theme.ink },
                ]}>
                  {corCartao === tom.id && <Ionicons name="checkmark" size={16} color={corDoCheck(tom.cor)} />}
                </View>
              </AppPressable>
            ))}
          </View>

          <View style={styles.row2Cols}>
            <View style={{ flex: 1 }}>
              <Text style={styles.inputLabel}>Últimos 4 dígitos</Text>
              <TextInput
                accessibilityLabel="Últimos 4 dígitos do cartão"
                maxLength={4}
                style={styles.input}
                placeholder="4092"
                placeholderTextColor={theme.inkFaint}
                keyboardType="number-pad"
                value={cardDigits}
                onChangeText={setCardDigits}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.inputLabel}>Limite total (R$)</Text>
              <TextInput
                accessibilityLabel="Limite total do cartão em reais"
                maxLength={LIMITS.amount}
                style={styles.input}
                placeholder="5.000,00"
                placeholderTextColor={theme.inkFaint}
                keyboardType="number-pad"
                value={cardLimit}
                onChangeText={(t) => setCardLimit(formatMoneyInput(t))}
              />
            </View>
          </View>

          <View style={styles.row2Cols}>
            <View style={{ flex: 1 }}>
              <Text style={styles.inputLabel}>Fechamento (dia)</Text>
              <TextInput
                accessibilityLabel="Dia de fechamento da fatura"
                maxLength={2}
                style={styles.input}
                placeholder="15"
                placeholderTextColor={theme.inkFaint}
                keyboardType="number-pad"
                value={cardClosingDay}
                onChangeText={setCardClosingDay}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.inputLabel}>Vencimento (dia)</Text>
              <TextInput
                accessibilityLabel="Dia de vencimento da fatura"
                maxLength={2}
                style={styles.input}
                placeholder="22"
                placeholderTextColor={theme.inkFaint}
                keyboardType="number-pad"
                value={cardDueDay}
                onChangeText={setCardDueDay}
              />
            </View>
          </View>

          <AppPressable
            style={({ hovered }) => [styles.saveBtn, hovered && styles.saveBtnHover]}
            onPress={handleSaveCard}
            disabled={cardSaving}
          >
            {cardSaving ? (
              <ActivityIndicator color={theme.paper} />
            ) : (
              <Text style={styles.saveBtnText}>{editingCardId ? 'Salvar alterações' : 'Salvar cartão'}</Text>
            )}
          </AppPressable>
          {cardFormError && (
            <Text style={styles.formError} role="alert" accessibilityLiveRegion="assertive">
              {cardFormError}
            </Text>
          )}
        </Sheet>
      </AppModal>}

      <EstadoIsolado de={acoesDaCompra}>{({ aberta, compra: selectedTx }) => (
      <ItemActionSheet
        visible={aberta}
        title={selectedTx?.description ?? 'Compra'}
        valor={selectedTx ? formatBRL(Number(selectedTx.amount)) : undefined}
        onClose={() => setActionSheetOpen(false)}
        onEdit={() => {
          if (selectedTx) abrirEdicaoCompra(selectedTx);
        }}
        /* Excluir daqui mantém a confirmação que a tela já tinha: o menu
           aproxima os dois botões, então a pergunta continua valendo. */
        onDelete={() => {
          if (selectedTx) confirmDeleteTx(selectedTx);
        }}
      />
      )}</EstadoIsolado>

      <EstadoIsolado de={acoesDoCartao}>{({ aberta, cartao: selectedCardForAction }) => (
      <ItemActionSheet
        visible={aberta}
        title={selectedCardForAction ? selectedCardForAction.name : 'Cartão'}
        onClose={() => setCardActionSheetOpen(false)}
        onEdit={() => {
          if (selectedCardForAction) abrirEdicaoCartao(selectedCardForAction);
        }}
        onDelete={() => {
          if (selectedCardForAction) confirmDeleteCard(selectedCardForAction);
        }}
      />
      )}</EstadoIsolado>

      {/* Sheet de lançamento — mesmo componente da tela de Lançamentos. */}
      <EstadoIsolado de={compra}>{(c) => (
      <TransactionSheet
        visible={c.aberta}
        onClose={() => setNewTxOpen(false)}
        modo="credito"
        editando={!!c.editandoId}
        cartoes={cards}
        carteiras={wallets}
        salvando={c.salvando}
        inicial={{
          type: 'out',
          description: c.desc,
          amount: c.amount,
          category: c.category,
          color: c.catColor,
          occurred_on: c.date,
          recurring: c.recurring,
          installments: Math.max(1, parseInt(c.installments, 10) || 1),
          card_id: c.cardId || cartaoPadraoDoFormulario() || null,
          wallet_id: c.walletId || cards.find((cartao) => cartao.id === c.cardId)?.wallet_id || activeWallet?.id || wallets.find((w) => w.is_default)?.id || wallets[0]?.id || '',
        }}
        onSalvar={(v) => handleSaveCreditTx(v, c.editandoId)}
        semDataFutura={!!operacaoVoz.current}
        falaOuvida={c.falaOuvida}
        dicaDaData={c.dicaDaData}
        focoNoValor={!!c.falaOuvida}
        acaoSecundaria={c.falaOuvida ? { rotulo: 'Gravar de novo', onPress: () => setNewTxOpen(false) } : undefined}
      />
      )}</EstadoIsolado>

      {/* Modal: Pagar Fatura */}
      {jaAbriuFatura.current && <AppModal visible={payInvoiceOpen} transparent onRequestClose={() => setPayInvoiceOpen(false)}>
        <Sheet centered onClose={() => setPayInvoiceOpen(false)}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle} accessibilityRole="header">{pagandoRestante ? 'Pagar restante' : 'Pagar fatura'}</Text>
            <AppPressable onPress={() => setPayInvoiceOpen(false)} hitSlop={hitSlopPara(22)} accessibilityRole="button" accessibilityLabel="Fechar">
              <IconeGrana nome="fechar" tamanho={22} cor={theme.inkFaint} />
            </AppPressable>
          </View>

          {selectedCard && (
            <Text style={styles.inputLabel}>
              {`${selectedCard.name} · ${formatMonthYear(viewYear, viewMonth)}`}
            </Text>
          )}

          <View style={styles.amountRow}>
            <Text style={styles.amountPrefix}>R$</Text>
            <TextInput
              accessibilityLabel="Valor do pagamento da fatura em reais"
              maxLength={LIMITS.amount}
              style={styles.amountInput}
              placeholder="0,00"
              placeholderTextColor={theme.inkFaint}
              keyboardType="number-pad"
              value={payAmount}
              onChangeText={(t) => setPayAmount(formatMoneyInput(t))}
            />
          </View>

          {wallets.length > 0 && (
            <View style={{ gap: spacing.xs, marginTop: spacing.xs }}>
              <Text style={styles.inputLabel}>Pagar com a carteira</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.banksRow}>
                {wallets.map((w) => (
                  <AppPressable
                    key={w.id}
                    style={[
                      styles.bankChip,
                      payWalletId === w.id && { borderColor: w.color, backgroundColor: theme.paperSelected },
                    ]}
                    onPress={() => setPayWalletId(w.id)}
                  >
                    <View style={[styles.bankChipDot, { backgroundColor: w.color }]} />
                    <Text style={[styles.bankChipText, payWalletId === w.id && { color: theme.ink}]}>
                      {w.name}
                    </Text>
                  </AppPressable>
                ))}
              </ScrollView>
            </View>
          )}

          <AppPressable style={styles.fieldRow} onPress={() => setPayDatePickerOpen(true)}>
            <Text style={styles.fieldKey}>Data do pagamento</Text>
            <Text style={styles.fieldValText}>{formatDateLabel(payDate)}</Text>
          </AppPressable>

          <AppPressable
            style={({ hovered }) => [styles.saveBtn, hovered && styles.saveBtnHover]}
            onPress={handlePayInvoice}
            disabled={paySaving}
            accessibilityState={{ busy: paySaving, disabled: paySaving }}
          >
            {paySaving ? (
              <View style={styles.savingRow}>
                <ActivityIndicator size="small" color={theme.paper} />
                <Text style={styles.saveBtnText}>Registrando…</Text>
              </View>
            ) : !payInvoiceOpen && pagouFaturaNestaAbertura.current ? (
              <View style={styles.savingRow} importantForAccessibility="no-hide-descendants" aria-hidden>
                <IconeGrana nome="ok" tamanho={18} cor={theme.paper} />
                <Text style={styles.saveBtnText}>Confirmado</Text>
              </View>
            ) : (
              <Text style={styles.saveBtnText}>Confirmar pagamento</Text>
            )}
          </AppPressable>
        </Sheet>
      </AppModal>}

      <DatePickerModal
        visible={payDatePickerOpen}
        currentISO={payDate}
        title="Data do pagamento"
        onClose={() => setPayDatePickerOpen(false)}
        onSelectDate={(iso) => {
          setPayDate(iso);
          setPayDatePickerOpen(false);
        }}
      />

      <AppDialog
        visible={!!desfazerAlvo}
        title="Desfazer pagamento?"
        message={desfazerAlvo && desfazerAlvo.saidas.length > 1
          ? 'As saídas lançadas para essa fatura, inclusive a do restante, serão removidas.'
          : 'A saída lançada para essa fatura será removida.'}
        confirmLabel="Desfazer pagamento"
        destructive
        onClose={() => setDesfazerAlvo(null)}
        onConfirm={() => { if (desfazerAlvo) void desfazerPagamento(desfazerAlvo.pagamento, desfazerAlvo.saidas); }}
      />

      <EstadoIsolado de={toast}>{(t) => <Toast {...t} onHide={esconderToast} />}</EstadoIsolado>

      <EstadoIsolado de={carteiras}>{({ aberta }) => (
        <WalletPickerModal visible={aberta} onClose={() => setWalletModalOpen(false)} />
      )}</EstadoIsolado>
    </SafeAreaView>
  );
}

const CreditTransactionRow = memo(function CreditTransactionRow({
  tx,
  onAbrirAcoes,
}: {
  tx: Transaction;
  /** Abre a folha de ações do lançamento. Ligada ao toque simples E ao longo:
   *  o gesto longo sozinho não é exposto a leitor de tela nem ao teclado. */
  onAbrirAcoes: (tx: Transaction) => void;
}) {
  const abrir = () => onAbrirAcoes(tx);
  return (
    <AppPressable
      style={({ hovered }) => [styles.txRow, linhaLista.recuo, hovered && linhaLista.hover]}
      onPress={abrir}
      onLongPress={abrir}
    >
      <View style={styles.txInfo}>
        <View style={styles.txDescricaoLinha}>
          <Text style={styles.txDesc}>{tx.description}</Text>
          {tx.installment_total && tx.installment_total > 1 && !/\(\d+\/\d+\)\s*$/.test(tx.description) ? (
            <View style={styles.instBadge}>
              <Text style={styles.instBadgeText}>{`${tx.installment_current || 1}/${tx.installment_total}x`}</Text>
            </View>
          ) : null}
          {tx.recurring ? (
            <IconeGrana nome="repetir" tamanho={13} cor={theme.inkFaint} accessibilityLabel="Cobrança recorrente" />
          ) : null}
        </View>
        <Text style={styles.txDate}>{`${formatDateLabel(tx.occurred_on)} • ${tx.category}`}</Text>
      </View>
      <PrivacyValue>
        {/* Entrada no cartão não se cria mais (26/09/2026); linha antiga desse
            tipo abate a fatura e aparece com sinal de mais. */}
        <Text style={styles.txAmount}>{`${tx.type === 'in' ? '+' : '−'} R$${formatMoney(Number(tx.amount))}`}</Text>
      </PrivacyValue>
    </AppPressable>
  );
});

const styles = StyleSheet.create({
  filteredSummaryCard: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: theme.paperRaised,
    borderRadius: radius.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: theme.rule,
  },
  filteredSummaryLabel: { color: theme.inkFaint, fontSize: type.legenda,
  lineHeight: lh(type.legenda, 'apoio'), marginBottom: spacing.fio, letterSpacing: tracking.pequeno, fontFamily: fonts.light },
  filteredSummaryVal: { fontSize: type.nota, letterSpacing: tracking.rotulo,
  lineHeight: lh(type.nota, 'apoio'), fontVariant: ['tabular-nums'], fontFamily: fonts.regular },
  screen: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.paper },
  addCardBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: 10,
    paddingVertical: spacing.icone,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(174,255,227,0.1)',
    borderWidth: 1,
    borderColor: theme.rule,
  },
  addCardBtnHover: {
    borderColor: theme.accent2,
  },
  addCardBtnText: {
    fontFamily: fonts.regular,
    fontSize: type.corpo, letterSpacing: tracking.corpo,
    color: theme.accent2,
  },
  scroll: { flex: 1 },
  content: { padding: screenRhythm.padding, gap: screenRhythm.gap },
  /* O cabeçalho da SectionList é uma View só, sem o `gap` de `content`:
     sem esta margem a busca encostava no cartão "Total das faturas"
     (pedido do autor de 09/11/2026). */
  buscaBloco: { gap: screenRhythm.gap, marginTop: screenRhythm.gap },
  /* A grade vertical aninhada vira View na web e ignora contentContainerStyle.
     No carrossel, substitua apenas o recuo superior, sem somar ao paddingVertical. */
  aposFaturas: { paddingTop: screenRhythm.gap },
  cardsRow: { gap: spacing.md, paddingVertical: spacing.md },
  /* Carrossel do celular: 16 acima e abaixo, o mesmo ritmo dos outros blocos
     (eram 12, e o total ficava a 12 dos cartões no Android, 20/12/2026). */
  cardsFaixa: { paddingVertical: screenRhythm.gap },
  cardsGradeLinha: { flexWrap: 'wrap', gap: spacing.md, marginBottom: spacing.md },
  /* Em grade, o FlatList não é rolagem horizontal e a folga de baixo some
     entre a moldura do cartão e o total: devolve os 12 px. */
  cardsGrade: { paddingBottom: spacing.xl },
  /* A lista em grade não rola (a página já rola) e não pode ficar mais baixa
     que o conteúdo: sem isso a folga de baixo era cortada e os cartões
     encostavam no total (visto nas capturas da fase 2, 07/12/2026). */
  cardsGradeLista: { flexGrow: 0, flexShrink: 0, marginBottom: spacing.md },
  botaoOpcoesFlutuanteCartao: { position: 'absolute', top: spacing.md, right: spacing.md, pointerEvents: 'box-none' },
  avisoIncompleto: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    marginTop: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: theme.danger,
    backgroundColor: theme.paperRaised,
  },
  avisoIncompletoTexto: {
    flex: 1,
    color: theme.inkSoft,
    fontSize: type.nota, letterSpacing: tracking.rotulo,
    lineHeight: lh(type.nota, 'corpo'),
    fontFamily: fonts.light,
  },
  emptyCardsCard: {
    backgroundColor: theme.paperRaised,
    borderRadius: cardTokens.radius,
    padding: cardTokens.padding,
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: cardTokens.borderWidth,
    borderColor: theme.rule,
  },
  emptyCardsTitle: {
    fontFamily: fonts.regular,
    fontSize: type.corpo, letterSpacing: tracking.corpo,
    lineHeight: lh(type.corpo, 'corpo'),
    color: theme.ink,
  },
  emptyCardsSub: {
    fontFamily: fonts.regular,
    fontSize: type.legenda, letterSpacing: tracking.pequeno,
    color: theme.inkFaint,
    textAlign: 'center',
    /* Texto de estado vazio quebra em duas linhas de verdade — entra em
       `corpo`, não em `apoio`. Era `16` fixo, que na web (legenda = 14) dava
       1,14×. */
    lineHeight: lh(type.legenda, 'corpo'),
  },
  emptyCardActionBtn: {
    marginTop: spacing.xs,
    backgroundColor: 'rgba(174,255,227,0.1)',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
  },
  emptyCardActionText: {
    fontFamily: fonts.regular,
    fontSize: type.legenda, letterSpacing: tracking.pequeno,
    color: theme.accent2,
  },
  emptyCardSwitchBtn: {
    minHeight: touchTarget,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
  },
  emptyCardSwitchText: {
    fontFamily: fonts.light,
    fontSize: type.legenda, letterSpacing: tracking.pequeno,
    color: theme.inkSoft,
  },
  invoiceSummaryCard: {
    backgroundColor: theme.paperRaised,
    borderRadius: cardTokens.radius,
    padding: cardTokens.padding,
    borderWidth: cardTokens.borderWidth,
    borderColor: theme.rule,
  },
  invoicesDueBanner: {
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: theme.accent2,
    backgroundColor: 'rgba(232, 180, 76, 0.08)',
  },
  invoicesDueBannerLargo: { padding: spacing.xl },
  invoicesDueTitle: { color: theme.ink, fontSize: type.corpo, letterSpacing: tracking.corpo, fontFamily: fonts.regular },
  /* Nome do cartão inteiro numa linha; sem largura, o valor desce como bloco
     (20/12/2026: "Cartão / Principal" quebrava a 130% com espaço sobrando). */
  invoiceDueRow: { flexDirection: 'row', alignItems: 'center', minHeight: 40 },
  invoiceDueLinha: { columnGap: spacing.sm },
  invoiceDueCardName: { flexGrow: 1, flexShrink: 1, flexBasis: 'auto', color: theme.ink, fontSize: type.corpo, letterSpacing: tracking.corpo, fontFamily: fonts.regular },
  invoiceDueValor: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  invoiceDueAmount: { fontVariant: ['tabular-nums'], color: theme.accent2, fontSize: type.nota, letterSpacing: tracking.rotulo, fontFamily: fonts.regular },
  invoiceHeadRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  invoiceHeadRowCompact: {
    flexDirection: 'column',
    alignItems: 'stretch',
  },
  /* `gap` porque o rótulo e o valor estavam encostados: "Total em Faturas
     (Todos os Cartões)" quebra em duas linhas e a segunda ficava colada no
     "R$ 0,00" logo abaixo. Todo outro bloco empilhado da tela já tem folga
     (cardIdentidade 2, cardMidRow 2, cardBottomRow 4); este era o único sem. */
  invoiceInfo: { flex: 1, minWidth: 168, gap: spacing.fio },
  invoiceInfoCompact: { width: '100%', minWidth: 0 },
  invoiceLabel: {
    fontFamily: fonts.regular,
    fontSize: type.legenda, letterSpacing: tracking.pequeno,
    lineHeight: lh(type.legenda, 'corpo'),
    color: theme.inkFaint,
  },
  invoiceTotal: {
    fontFamily: fonts.regular,
    fontSize: type.destaque, letterSpacing: tracking.titulo,
    lineHeight: lh(type.destaque, 'valor'),
    color: theme.down,
  },
  invoiceClosingText: {
    fontFamily: fonts.regular,
    fontSize: type.legenda, letterSpacing: tracking.pequeno,
    lineHeight: lh(type.legenda, 'apoio'),
    color: theme.inkFaint,
    marginTop: spacing.xs,
  },
  invoiceStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.icone,
    marginTop: spacing.fio,
  },
  invoiceDueText: {
    fontFamily: fonts.regular,
    fontSize: type.legenda, letterSpacing: tracking.pequeno,
    lineHeight: lh(type.legenda, 'apoio'),
    color: theme.inkFaint,
  },
  invoiceStatusBadge: {
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.fio,
  },
  invoiceStatusText: {
    fontFamily: fonts.regular,
    fontSize: type.micro, letterSpacing: tracking.pequeno,
    lineHeight: lh(type.micro, 'apoio'),
  },
  payInvoiceBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.icone,
    backgroundColor: theme.ink,
    borderRadius: radius.md,
    paddingVertical: 11,
    marginTop: spacing.sm,
  },
  payInvoiceBtnText: {
    fontFamily: fonts.regular,
    fontSize: type.corpo, letterSpacing: tracking.corpo,
    color: theme.paper,
  },
  undoPayBtn: {
    alignItems: 'center',
    paddingVertical: 10,
    marginTop: spacing.sm,
  },
  undoPayBtnText: {
    fontFamily: fonts.regular,
    fontSize: type.acaoSecundaria, letterSpacing: tracking.rotulo,
    color: theme.inkFaint,
    textDecorationLine: 'underline',
  },
  /* Mesma medida e posição do flutuante de `contas.tsx`, de propósito: é o
     mesmo gesto em telas diferentes. O `bottom` vem do inset da barra de
     abas, calculado em tempo de execução. */
  fab: {
    position: 'absolute',
    right: spacing.xl,
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: theme.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fabHover: { opacity: 0.85 },
  cardSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingTop: spacing.md,
    paddingBottom: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: theme.ruleStrong,
  },
  cardSectionIdentity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.icone,
    flexShrink: 1,
  },
  cardSectionText: {
    flexShrink: 1,
    gap: spacing.fio,
  },
  cardSectionDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  cardSectionTitle: {
    fontFamily: fonts.regular,
    fontSize: type.corpo, letterSpacing: tracking.corpo,
    lineHeight: lh(type.corpo, 'titulo'),
    color: theme.ink,
    flexShrink: 1,
  },
  cardSectionPeriod: {
    fontFamily: fonts.regular,
    fontSize: type.micro, letterSpacing: tracking.pequeno,
    lineHeight: lh(type.micro, 'apoio'),
    color: theme.inkFaint,
  },
  cardSectionSubtotal: {
    fontFamily: fonts.regular,
    fontSize: type.apoio, letterSpacing: tracking.rotulo,
    lineHeight: lh(type.apoio, 'valor'),
    fontVariant: ['tabular-nums'],
    color: theme.down,
  },
  emptyText: {
    fontFamily: fonts.regular,
    fontSize: type.nota, letterSpacing: tracking.rotulo,
    lineHeight: lh(type.nota, 'corpo'),
    color: theme.inkFaint,
    paddingVertical: spacing.md,
  },
  txRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: theme.rule,
  },
  txInfo: { flex: 1, minWidth: 0, gap: spacing.fio },
  txDescricaoLinha: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: spacing.icone,
    rowGap: spacing.fio,
  },
  txDesc: {
    fontFamily: fonts.regular,
    fontSize: type.apoio, letterSpacing: tracking.rotulo,
    lineHeight: lh(type.apoio, 'corpo'),
    color: theme.ink,
    flexShrink: 1,
  },
  instBadge: {
    backgroundColor: 'rgba(174,255,227,0.12)',
    paddingHorizontal: spacing.icone,
    paddingVertical: 1,
    borderRadius: 4,
  },
  instBadgeText: {
    fontFamily: fonts.regular,
    fontSize: type.micro, letterSpacing: tracking.pequeno,
    lineHeight: lh(type.micro, 'apoio'),
    color: theme.accent2,
  },
  txDate: {
    fontFamily: fonts.regular,
    fontSize: type.legenda, letterSpacing: tracking.pequeno,
    lineHeight: lh(type.legenda, 'apoio'),
    color: theme.inkFaint,
  },
  txAmount: { fontVariant: ['tabular-nums'],
    fontFamily: fonts.regular,
    fontSize: type.apoio, letterSpacing: tracking.rotulo,
    lineHeight: lh(type.apoio, 'valor'),
    color: theme.down,
    flexShrink: 0,
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  sheetTitle: {
    fontFamily: fonts.regular,
    fontSize: type.titulo, letterSpacing: tracking.titulo,
    lineHeight: lh(type.titulo, 'titulo'),
    color: theme.ink,
  },
  input: {
    borderBottomWidth: 1,
    borderBottomColor: theme.rule,
    color: theme.ink,
    fontSize: type.apoio, letterSpacing: tracking.rotulo,
    paddingVertical: spacing.sm,
    fontFamily: fonts.regular,
  },
  inputLabel: {
    fontFamily: fonts.regular,
    fontSize: type.legenda, letterSpacing: tracking.pequeno,
    lineHeight: lh(type.legenda, 'apoio'),
    color: theme.inkFaint,
    marginTop: spacing.xs,
  },
  tonsCartao: {
    flexDirection: 'row', flexWrap: 'nowrap',
  },
  alvoTomCartao: {
    flex: 1, minWidth: 0, maxWidth: DIAMETRO_TOM + GAP_TONS, height: DIAMETRO_TOM + GAP_TONS,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3,
  },
  tomCartao: {
    width: '100%', maxWidth: DIAMETRO_TOM, aspectRatio: 1, borderRadius: DIAMETRO_TOM / 2,
    borderWidth: 2, borderColor: 'transparent',
    alignItems: 'center', justifyContent: 'center',
  },
  banksRow: {
    flexDirection: 'row',
    gap: spacing.icone,
    paddingVertical: spacing.xs,
  },
  bankChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.icone,
    paddingHorizontal: 10,
    paddingVertical: spacing.icone,
    borderRadius: radius.pill,
    backgroundColor: theme.paper,
    borderWidth: 1,
    borderColor: theme.rule,
  },
  /* Sem o `marginTop` do `bankDot`, que existe para o topo do cartão do
     carrossel (alinhado em flex-start). No chip quem centraliza é o
     `alignItems: 'center'` da fileira (pedido do autor de 09/11/2026). */
  bankChipDot: { width: 8, height: 8, borderRadius: 4 },
  bankChipText: {
    fontFamily: fonts.regular,
    fontSize: type.apoio, letterSpacing: tracking.rotulo,
    lineHeight: lh(type.apoio, 'apoio'),
    color: theme.inkSoft,
  },
  row2Cols: {
    flexDirection: 'row',
    gap: spacing.md,
    alignItems: 'center',
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.icone,
    borderBottomWidth: 1,
    borderBottomColor: theme.ruleStrong,
    paddingBottom: spacing.icone,
  },
  amountPrefix: {
    color: theme.inkFaint,
    fontSize: type.destaque, letterSpacing: tracking.titulo,
    fontFamily: fonts.regular,
  },
  amountInput: {
    color: theme.ink,
    fontSize: type.marca, letterSpacing: tracking.destaque,
    flex: 1,
    fontFamily: fonts.regular,
    fontVariant: ['tabular-nums'],
  },
  fieldRow: {
    flex: 1,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: theme.rule,
    gap: spacing.fio,
  },
  fieldKey: {
    fontFamily: fonts.regular,
    fontSize: type.legenda, letterSpacing: tracking.pequeno,
    lineHeight: lh(type.legenda, 'apoio'),
    color: theme.inkFaint,
  },
  fieldVal: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.icone,
  },
  fieldValText: {
    fontFamily: fonts.regular,
    fontSize: type.nota, letterSpacing: tracking.rotulo,
    lineHeight: lh(type.nota, 'apoio'),
    color: theme.ink,
  },
  saveBtn: {
    backgroundColor: theme.ink,
    borderRadius: radius.md,
    minHeight: 50,
    paddingVertical: 12,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.sm,
  },
  savingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  saveBtnHover: {
    opacity: 0.88,
  },
  saveBtnText: {
    color: theme.paper,
    fontFamily: fonts.regular,
    fontSize: type.corpo, letterSpacing: tracking.corpo,
  },
  formError: { color: theme.danger, fontFamily: fonts.regular, fontSize: type.legenda, letterSpacing: tracking.pequeno, marginTop: spacing.xs },
});
