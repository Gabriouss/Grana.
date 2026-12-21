import { casaComBusca } from '@/lib/filtro-compras';
import EstadoLancamento from '@/components/EstadoLancamento';
import IconeCategoria from '@/components/IconeCategoria';
import CampoBusca from '@/components/CampoBusca';
import ChipsCategoria from '@/components/ChipsCategoria';
import { useCategorias } from '@/lib/use-categorias';
import { linhasDaCategoria } from '@/lib/categorias-cliente';
import CategoriasContexto from '@/components/CategoriasContexto';
import { type Ref, useImperativeHandle, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { depoisDoQuadro } from '@/lib/depois-do-quadro';
import { manterSeIgual } from '@/lib/mesmo-valor';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useAberturaPorParametro } from '@/lib/abertura-por-parametro';
import {
  ActivityIndicator,
  Animated,
  AppState,
  FlatList,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFabRolagem } from '@/lib/useFabRolagem';
import { Alert } from '@/lib/alerta';
import SafeAreaView from '@/components/SafeAreaViewComFaixa';
import { useTabBarInset } from '@/lib/tab-bar';
import { colunaLista, useBreakpoint, useReguas, useWebLarga } from '@/lib/breakpoints';
import { textoDaFaixaOffline, useModoOffline, useMotivoOffline, useRecarregarAoChegarDadoNovo } from '@/components/FaixaOffline';
import Ionicons from '@expo/vector-icons/Ionicons';
import EntradaUI from '@/components/EntradaUI';
import AppPressable from '@/components/AppPressable';
import ScreenHeader from '@/components/ScreenHeader';
import HeaderAction from '@/components/HeaderAction';
import ExportPdfButton from '@/components/ExportPdfButton';
import WalletPill from '@/components/WalletPill';
import ItemActionSheet from '@/components/ItemActionSheet';
import Toast from '@/components/Toast';
import PrivacyValue from '@/components/PrivacyValue';
import { usePrivacy } from '@/lib/privacy-context';
import Sheet from '@/components/Sheet';
import TransactionSheet, { type ValoresLancamento } from '@/components/TransactionSheet';
import SegmentedTabs from '@/components/SegmentedTabs';
import MenuNovoLancamento from '@/components/MenuNovoLancamento';
import FabButton from '@/components/FabButton';
import MonthSelector from '@/components/MonthSelector';
import TransicaoMes from '@/components/TransicaoMes';
import EsqueletoRecarga, { EsqueletoBarra } from '@/components/EsqueletoRecarga';
import {
  criarOcorrenciasRecorrentes,
  deleteTransaction,
  deleteInstallmentPurchase,
  encerrarSerieAPartirDe,
  fetchBills,
  fetchRecurrenceContext,
  fetchTransactionsDoPeriodo,
  fetchTemLancamento,
  updateTransaction,
} from '@/lib/data';
import { ocorrenciasFaltantes } from '@/lib/recorrencia';
import { confirmarExclusaoDeLancamento, conferirContaPaga } from '@/lib/excluir-lancamento';
import {
  flushPendingQueue,
  getCachedTransactions,
  getPendingCount,
  isLikelyNetworkError,
  salvarOuGuardarNoAparelho,
  salvarOuGuardarParceladaNoAparelho,
  setCachedTransactions,
} from '@/lib/offline-cache';
import { marcarLancamentosAlterados } from '@/lib/lancamentos-alterados';
import { hapticDelete, hapticSuccess } from '@/lib/haptics';
import { formatBRL, addMonthsToISO, formatDateLabel, formatDateLabelInteira, formatMoney, isSameMonth, isCreditTx, parseAmount, todayISO } from '@/lib/format';
import { theme, radius, spacing, screenRhythm, fonts, type, lh, hitSlopPara, tracking } from '@/lib/theme';
import { linhaLista } from '@/lib/linhaLista';
import { CATEGORIES } from '@/lib/types';
import { useDemo } from '@/lib/demo-context';
import { useWallet } from '@/lib/wallet-context';
import { useSession } from '@/lib/auth-context';
import { carteiraPrincipalDaSobra, sobraNoSaldoDoMes } from '@/lib/sobra-do-mes';
import { useSobraDoMes } from '@/lib/use-sobra-do-mes';
import { DEMO_TRANSACTIONS } from '@/lib/demo-data';
import { guardarLancamentosDeExemplo, lancamentosDeExemplo } from '@/lib/lancamentos-teste';
import type { Transaction, TxType } from '@/lib/types';
import { textoDaListaVazia } from '@/lib/lancamentos-vazio';

/**
 * Uma linha da lista, memorizada.
 *
 * O `renderItem` era uma função criada dentro do render, na mesma tela onde
 * moram `search` e `categoryFilter`. Cada caractere digitado na busca
 * recriava a função e redesenhava TODAS as linhas montadas, num aparelho
 * modesto com histórico grande. Com a linha memorizada e o `renderItem`
 * estável, só as linhas cujo lançamento mudou são redesenhadas.
 */
const LinhaLancamento = memo(function LinhaLancamento({
  item,
  aoAbrirAcoes,
}: {
  item: Transaction;
  aoAbrirAcoes: (tx: Transaction) => void;
}) {
  const abrir = () => aoAbrirAcoes(item);
  return (
    <AppPressable
      style={({ hovered }) => [styles.row, linhaLista.recuo, linhaLista.quebraValor, hovered && linhaLista.hover]}
      /* Toque simples abre a folha, e o toque longo continua como atalho.
         Antes só existia o toque longo: um gesto que leitor de tela não expõe,
         teclado não alcança e, no computador, ninguém descobre. Editar ou
         apagar um lançamento errado é tarefa central deste app, não pode morar
         num gesto invisível. */
      onPress={abrir}
      onLongPress={abrir}
      accessibilityHint="Abre as opções de editar e excluir este lançamento."
    >
      <View style={[styles.icon, { backgroundColor: item.color + '25' }]}>
        <IconeCategoria nome={item.category} />
      </View>
      <View style={linhaLista.textoQuebra}>
        {/* Nome do lançamento em destaque principal */}
        <Text style={styles.rowTitle} numberOfLines={1}>
          {item.description && item.description.trim() ? item.description : item.category}
        </Text>
        {/* Ver o comentário equivalente na Início: a cor da categoria
            reprovava no contraste AA como texto de 12px, então o nome fica em
            cor de tinta e quem carrega a identidade é o avatar. */}
        <Text style={styles.rowSub}>
          {item.category} · {formatDateLabelInteira(item.occurred_on)}
        </Text>
        {((item.parent_id && (item.installment_total ?? 1) <= 1) || item.recurring) && (
          <EstadoLancamento>Recorrente</EstadoLancamento>
        )}
        {item.id.startsWith('local-') && <EstadoLancamento>aguardando envio</EstadoLancamento>}
      </View>
      <View style={[styles.rowAmountWrap, linhaLista.valorQuebra]}>
        <Text style={[styles.rowAmount, { color: item.type === 'in' ? theme.up : theme.down }]}>
          {item.type === 'in' ? '+ ' : '− '}
        </Text>
        <PrivacyValue>
          <Text style={[styles.rowAmount, { color: item.type === 'in' ? theme.up : theme.down }]}>
            {`R$${formatMoney(Number(item.amount))}`}
          </Text>
        </PrivacyValue>
      </View>
    </AppPressable>
  );
});

// A seleção e a saída da janela não precisam redesenhar a lista.
function AcoesDaLinha({ abrir, editar, excluir }: {
  abrir: Ref<(tx: Transaction) => void>;
  editar: (tx: Transaction) => void;
  excluir: (tx: Transaction) => void;
}) {
  const [item, selecionar] = useState<Transaction | null>(null);
  const [aberta, mostrar] = useState(false);
  useImperativeHandle(abrir, () => tx => { selecionar(tx); mostrar(true); }, []);
  return (
    <ItemActionSheet
      visible={aberta}
      title={item ? `${item.description} · ${formatBRL(Number(item.amount))}` : 'Lançamento'}
      onClose={() => mostrar(false)}
      onEdit={() => { if (item) editar(item); }}
      onDelete={() => { if (item) excluir(item); }}
    />
  );
}

export default function LancamentosScreen() {
  const router = useRouter();
  const { novoLancamento, origem, modo, categoria, inicio, fim } = useLocalSearchParams<{ novoLancamento?: string; origem?: string; modo?: string; categoria?: string; inicio?: string; fim?: string; forma?: string }>();
  const voltarAoInicioDepoisDeSalvar = useRef(false);
  const { paddingConteudo, paddingConteudoComFab, medirFab } = useTabBarInset();
  const fabRolagem = useFabRolagem();
  const { ehCompacto } = useBreakpoint();
  const resumoVertical = Platform.OS === 'web' && ehCompacto;
  /* Web larga: filtro de tipo na barra compacta (30 px), como na Início. */
  const webLarga = useWebLarga();
  const reguas = useReguas();
  const { isDemoMode } = useDemo();
  const { activeWalletId, activeWallet, activeWalletName, wallets } = useWallet();
  /* Sobra confirmada do mês anterior: a MESMA fonte do Livre na Início (autor,
     20/11/2026), para o "Saldo do mês" daqui fechar com o "Saldo atual". */
  const { session } = useSession();
  const userId = session?.user.id;
  const carteiraPrincipalId = useMemo(() => carteiraPrincipalDaSobra(wallets, userId), [wallets, userId]);
  const { hidden, toggle: togglePrivacy } = usePrivacy();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  /* Teste da landing: o que se lança ou edita aqui vale também nas outras telas
     (lib/lancamentos-teste.ts). Fora do teste, isto não guarda nada. */
  useEffect(() => {
    if (isDemoMode && transactions.length) guardarLancamentosDeExemplo(transactions);
  }, [isDemoMode, transactions]);
  const [filter, setFilter] = useState<'tudo' | TxType>('tudo');
  const [search, setSearch] = useState('');
  const [modoCategoria, setModoCategoria] = useState(false);
  const [intervaloCategoria, setIntervaloCategoria] = useState<{ inicio: string; fim: string } | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);

  // Cache offline: true quando a última tentativa de buscar caiu pra cache local.
  /* O sinal agora vem do buscador, não deste `catch`.
     Desde que `fetchTransactions` passou a cair para o cache por dentro
     (`lib/cache-de-tela.ts`), o `catch` abaixo praticamente não dispara mais —
     e sem isto a faixa "sem conexão" tinha deixado de aparecer justamente na
     tela onde ela nasceu. `setOffline` continua existindo para o caminho em
     que esta tela lê o próprio cache de união de meses, que é dela e não passa
     pelo buscador. */
  const offlineGlobal = useModoOffline();
  const motivoOffline = useMotivoOffline();
  const [offlineLocal, setOffline] = useState(false);
  const offline = offlineGlobal || offlineLocal;
  const [pendingCount, setPendingCount] = useState(0);
  const [temHistorico, setTemHistorico] = useState(false);

  // Mês e Ano Selecionados (inicializa com o mês atual)
  const now = new Date();
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth());
  /* A lista é só do mês visível: fora do mês atual ela não diz nada sobre a sobra.
     `load` nasce abaixo; a sobra chama a versão atual depois de lançar (A4). */
  const loadRef = useRef<(() => Promise<void>) | null>(null);
  const vendoMesAtual = selectedYear === now.getFullYear() && selectedMonth === now.getMonth();
  const { hoje: hojeDaSobra, sobraDoMes, sobraForaDaLista, carregando: carregandoSobra, erro: erroSobra, semConexao: sobraSemConexao } = useSobraDoMes(userId, !isDemoMode, {
    usarCacheOffline: true,
    aoLancar: () => loadRef.current?.(),
    lancamentos: loading || !vendoMesAtual ? undefined : transactions,
  });


  // New / Edit Transaction Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTxId, setEditingTxId] = useState<string | null>(null);
  const [type, setType] = useState<TxType>('out');
  const [desc, setDesc] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState(CATEGORIES[0].name);
  const [catColor, setCatColor] = useState(CATEGORIES[0].color);
  const [occurredOn, setOccurredOn] = useState(todayISO());
  const [recurring, setRecurring] = useState(false);
  const [installment, setInstallment] = useState(false);
  const [installmentCount, setInstallmentCount] = useState('2');
  const [saving, setSaving] = useState(false);

  // Aux Modals

  // Action Sheet
  const abrirAcoes = useRef<((tx: Transaction) => void) | null>(null);
  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);

  // Toast
  const [toastMsg, setToastMsg] = useState('');
  const [toastVisible, setToastVisible] = useState(false);

  function triggerToast(msg: string) {
    setToastMsg(msg);
    setToastVisible(true);
  }

  /* Limites do mês visível, no formato de data do banco. `0` no dia do mês
     seguinte devolve o último dia deste — inclusive em fevereiro bissexto. */
  const pad = (n: number) => String(n).padStart(2, '0');
  const inicioDoMes = `${selectedYear}-${pad(selectedMonth + 1)}-01`;
  const fimDoMes = `${selectedYear}-${pad(selectedMonth + 1)}-${pad(new Date(selectedYear, selectedMonth + 1, 0).getDate())}`;
  const consultaCategoria = useCategorias(intervaloCategoria?.inicio ?? inicioDoMes, intervaloCategoria?.fim ?? fimDoMes, isDemoMode, DEMO_TRANSACTIONS, modoCategoria);
  useAberturaPorParametro(modo === 'categoria', () => {
    setModoCategoria(true); setCategoryFilter(categoria ?? null); setFilter('out');
    if (inicio && fim && /^\d{4}-\d{2}-\d{2}$/.test(inicio) && /^\d{4}-\d{2}-\d{2}$/.test(fim)) {
      setIntervaloCategoria({ inicio, fim });
      const [ano, mes] = inicio.split('-').map(Number); setSelectedYear(ano); setSelectedMonth(mes - 1);
    }
    router.setParams({ modo: undefined, categoria: undefined, inicio: undefined, fim: undefined, forma: undefined });
  });


  /* O cache é a UNIÃO dos meses já baixados, não só o último. Sem isso,
     navegar para outro mês apagaria da memória offline o mês anterior. */
  const guardarNoCache = useCallback(async (doMes: Transaction[]) => {
    const anterior = (await getCachedTransactions()) ?? [];
    const porId = new Map(anterior.map((t) => [t.id, t]));
    /* O mês recém-baixado é a verdade para o período dele: remove o que sumiu
       (excluído em outro aparelho) antes de reinserir o que veio agora. */
    for (const t of anterior) {
      if (t.occurred_on >= inicioDoMes && t.occurred_on <= fimDoMes) porId.delete(t.id);
    }
    for (const t of doMes) porId.set(t.id, t);
    await setCachedTransactions([...porId.values()]);
  }, [inicioDoMes, fimDoMes]);

  const cargaAtual = useRef(0);
  const periodoCarregadoRef = useRef(`${inicioDoMes}:${activeWalletId}`);

  useEffect(() => {
    const chave = `${inicioDoMes}:${activeWalletId}`;
    if (!isDemoMode && periodoCarregadoRef.current !== chave) {
      periodoCarregadoRef.current = chave;
      setLoading(true);
    }
  }, [activeWalletId, inicioDoMes, isDemoMode]);

  const load = useCallback(async () => {
    /* Uma carga mais nova (outro mês, outro foco, modo demo) invalida esta. Os
       passos de fundo abaixo terminam depois que a lista já apareceu, e sem
       esta marca uma carga velha poderia trocar a lista pelo mês que a pessoa
       já deixou. */
    const minhaCarga = ++cargaAtual.current;
    const vigente = () => minhaCarga === cargaAtual.current;

    if (isDemoMode) {
      setTransactions(lancamentosDeExemplo());
      setOffline(false);
      setPendingCount(0);
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      /* Só o mês visível. A tela deriva TUDO de `monthTransactions`: totais,
         chips de categoria, busca e filtro. Baixar o histórico inteiro para
         mostrar trinta dias era trabalho jogado fora que crescia sem teto. */
      let tx = await fetchTransactionsDoPeriodo(inicioDoMes, fimDoMes);
      if (!vigente()) return;
      setOffline(false);
      await guardarNoCache(tx);
      /* `guardarNoCache` e `getPendingCount` também são awaits: uma carga mais
         nova pode ter começado enquanto eles rodavam. Checar só antes deles
         (achado do Codex, 19/09/2026) deixava a resposta velha ainda escrever
         por cima da lista do mês que a pessoa já tinha trocado. */
      if (!vigente()) return;
      setTransactions(manterSeIgual(tx));
      /* Só decide o texto do mês vazio; falhar aqui não pode derrubar a lista. */
      fetchTemLancamento().then((tem) => { if (vigente()) setTemHistorico(tem); }).catch((erro) => {
        if (!isLikelyNetworkError(erro)) console.error('[lancamentos] consulta de historico falhou', erro);
      });
      const pendentes = await getPendingCount();
      if (!vigente()) return;
      setPendingCount(pendentes);
      /* A lista já está certa. Sincronizar a fila e acertar assinaturas é
         trabalho de fundo e não pode prender o carregamento: até 19/09/2026
         `fetchRecurrenceContext`, a única busca daqui sem cache, segurava a
         tela inteira em rede lenta, e sem rede derrubava a carga para o
         `catch`, que acendia a faixa offline com o mês já baixado na mão. */
      setLoading(false);
      setRefreshing(false);

      // A rede respondeu — aproveita pra tentar sincronizar o que ficou pendente offline.
      try {
        const { synced } = await flushPendingQueue();
        if (synced > 0) {
          tx = await fetchTransactionsDoPeriodo(inicioDoMes, fimDoMes);
          await guardarNoCache(tx);
          if (!vigente()) return;
          setTransactions(manterSeIgual(tx));
          const pendentesAposSync = await getPendingCount();
          if (!vigente()) return;
          setPendingCount(pendentesAposSync);
          triggerToast(synced === 1 ? '1 lançamento sincronizado' : `${synced} lançamentos sincronizados`);
        }
      } catch (erro) {
        if (!isLikelyNetworkError(erro)) console.error('[lancamentos] sincronizar a fila falhou', erro);
      }

      /* Assinaturas ("repetir mensalmente") só existem no mês seguinte se
         alguém as criar — é aqui que isso acontece.

         O contexto vem de `fetchRecurrenceContext()`, e NÃO do mês carregado
         acima: a decisão de criar compara os meses já ocupados de cada série,
         então alimentar isto com um recorte faria todo mês ausente parecer um
         mês a preencher, e o estrago seria lançamento duplicado no extrato.
         `__tests__/corpus-recorrencia.ts` guarda exatamente esse caso.

         Sem rede, o acerto fica para a próxima abertura com rede: nada se
         perde, porque `ocorrenciasFaltantes` olha a série inteira de novo. */
      try {
        const faltantes = ocorrenciasFaltantes(await fetchRecurrenceContext(), todayISO());
        if (faltantes.length > 0) {
          await criarOcorrenciasRecorrentes(faltantes);
          tx = await fetchTransactionsDoPeriodo(inicioDoMes, fimDoMes);
          await guardarNoCache(tx);
          if (!vigente()) return;
          setTransactions(manterSeIgual(tx));
        }
      } catch (erro) {
        if (!isLikelyNetworkError(erro)) console.error('[lancamentos] acerto de recorrências falhou', erro);
      }
    } catch (e: any) {
      if (!vigente()) return;
      const cached = await getCachedTransactions();
      if (cached) {
        /* O cache guarda a união dos meses já visitados, então offline ainda
           dá para navegar entre os meses que a pessoa abriu com rede. */
        setTransactions(manterSeIgual(cached));
        setOffline(true);
        setPendingCount(await getPendingCount());
      } else {
        Alert.alert('Erro ao carregar lançamentos', e.message);
      }
    } finally {
      if (vigente()) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [isDemoMode, inicioDoMes, fimDoMes, guardarNoCache]);
  loadRef.current = load;

  useFocusEffect(useCallback(() => depoisDoQuadro(() => { void load(); }), [load]));
  useRecarregarAoChegarDadoNovo(() => { void load(); });

  /* Estáveis entre renders: é o que permite ao `memo` da linha funcionar. */
  const abrirAcoesDoLancamento = useCallback((tx: Transaction) => {
    abrirAcoes.current?.(tx);
  }, []);
  const renderizarLinha = useCallback(
    ({ item, index }: { item: Transaction; index: number }) => (
      <EntradaUI tipo="lancamento" indice={index}>
        <LinhaLancamento item={item} aoAbrirAcoes={abrirAcoesDoLancamento} />
      </EntradaUI>
    ),
    [abrirAcoesDoLancamento]
  );

  /* Chegando pelo FAB da Início (?novoLancamento=in|out): abre o mesmo
     formulário do "+" desta tela, já com o tipo escolhido lá. Ver o hook para
     as duas armadilhas que ele resolve. */
  useAberturaPorParametro(novoLancamento === 'in' || novoLancamento === 'out', () => {
    voltarAoInicioDepoisDeSalvar.current = origem === 'inicio';
    openNewModal(novoLancamento as TxType);
    router.setParams({ novoLancamento: undefined, origem: undefined });
  });

  // Sem um detector de conectividade nativo, reagir a "voltar ao app" (ex: depois
  // de reconectar o Wi-Fi em segundo plano) é o gatilho mais próximo disponível
  // de uma sincronização automática assim que a rede volta.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') load();
    });
    return () => sub.remove();
  }, [load]);

  function openNewModal(kind: TxType, prefillCat?: string) {
    setSelectedTx(null);
    setEditingTxId(null);
    setType(kind);
    setDesc('');
    setAmount('');
    /* Só a categoria pedida de propósito; sem ela, o formulário abre sem
       nenhuma e pergunta ao salvar. Nunca uma padrão. */
    const catObj = prefillCat ? CATEGORIES.find((c) => c.name === prefillCat) : undefined;
    setCategory(catObj?.name ?? '');
    setCatColor(catObj?.color ?? '');

    const isCurrent = selectedYear === now.getFullYear() && selectedMonth === now.getMonth();
    const pad = (n: number) => String(n).padStart(2, '0');
    const initialDate = isCurrent ? todayISO() : `${selectedYear}-${pad(selectedMonth + 1)}-01`;
    setOccurredOn(initialDate);

    setRecurring(false);
    setInstallment(false);
    setInstallmentCount('2');
    setModalOpen(true);
  }


  function openEditModal(tx: Transaction) {
    if (isCreditTx(tx)) {
      router.push({ pathname: '/(app)/credito', params: { editarCompra: tx.id, compraData: tx.occurred_on } });
      return;
    }
    setSelectedTx(tx);
    setEditingTxId(tx.id);
    setType(tx.type);
    setDesc(tx.description);
    setAmount(formatMoney(Number(tx.amount)));
    setCategory(tx.category);
    setCatColor(tx.color);
    setOccurredOn(tx.occurred_on);
    setRecurring(!!tx.recurring);
    // Parcelamento só se aplica à criação — editar uma parcela já existente edita só ela mesma.
    setInstallment(false);
    setInstallmentCount('2');
    setModalOpen(true);
  }

  async function handleSave(v: ValoresLancamento) {
    const value = parseAmount(v.amount);
    if (!value || value <= 0) {
      Alert.alert('Informe um valor válido');
      return;
    }

    // Só faz sentido parcelar uma saída nova (não uma edição, nem uma entrada).
    const parcelas = Math.max(2, v.installments);
    const isInstallmentSave = v.installments > 1 && !editingTxId && v.type === 'out';

    if (isDemoMode) {
      // Modo de exemplo é só uma "lente" de exploração — nunca deve tocar o banco real.
      if (editingTxId) {
        setTransactions((prev) =>
          prev.map((t) =>
            t.id === editingTxId
              ? { ...t, type: v.type, description: v.description.trim() || 'Sem descrição', amount: value, category: v.category, color: v.color, occurred_on: v.occurred_on, recurring: v.recurring }
              : t
          )
        );
        triggerToast('Lançamento atualizado (exemplo)');
      } else if (isInstallmentSave) {
        const baseDesc = v.description.trim() || 'Compra parcelada';
        const base = Math.round((value / parcelas) * 100) / 100;
        const last = Math.round((value - base * (parcelas - 1)) * 100) / 100;
        let parentId: string | null = null;
        const novas: Transaction[] = [];
        for (let i = 0; i < parcelas; i++) {
          const id = `demo-local-${Date.now()}-${i}`;
          if (i === 0) parentId = id;
          novas.push({
            id,
            user_id: 'demo',
            type: 'out',
            description: `${baseDesc} (${i + 1}/${parcelas})`,
            amount: i === parcelas - 1 ? last : base,
            category: v.category,
            color: v.color,
            occurred_on: addMonthsToISO(v.occurred_on, i),
            recurring: false,
            parent_id: i === 0 ? null : parentId,
            created_at: new Date().toISOString(),
          });
        }
        setTransactions((prev) => [...novas, ...prev]);
        triggerToast(`Compra parcelada em ${parcelas}x (exemplo)`);
      } else {
        setTransactions((prev) => [
          {
            id: `demo-local-${Date.now()}`,
            user_id: 'demo',
            type: v.type,
            description: v.description.trim() || (v.type === 'in' ? 'Entrada' : 'Saída'),
            amount: value,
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
      setModalOpen(false);
      if (!editingTxId && voltarAoInicioDepoisDeSalvar.current) {
        voltarAoInicioDepoisDeSalvar.current = false;
        router.replace('/(app)/');
      }
      return;
    }

    setSaving(true);
    try {
      if (editingTxId) {
        await updateTransaction(editingTxId, {
          type: v.type,
          description: v.description.trim() || 'Sem descrição',
          amount: value,
          category: v.category,
          color: v.color,
          occurred_on: v.occurred_on,
          recurring: v.recurring,
          wallet_id: v.wallet_id,
        });
        triggerToast('Lançamento atualizado');
      } else if (isInstallmentSave) {
        const { guardado } = await salvarOuGuardarParceladaNoAparelho({
          type: 'out',
          description: v.description.trim(),
          amount: value,
          category: v.category,
          color: v.color,
          occurred_on: v.occurred_on,
          installments: parcelas,
          wallet_id: v.wallet_id,
        });
        if (guardado) {
          setPendingCount(await getPendingCount());
          marcarLancamentosAlterados();
        }
        triggerToast(guardado ? 'Sem conexão. Compra parcelada salva no aparelho' : `Compra parcelada em ${parcelas}x`);
      } else {
        const input = {
          type: v.type,
          description: v.description.trim() || (v.type === 'in' ? 'Entrada' : 'Saída'),
          amount: value,
          category: v.category,
          color: v.color,
          occurred_on: v.occurred_on,
          recurring: v.recurring,
          wallet_id: v.wallet_id,
        };
        const { guardado } = await salvarOuGuardarNoAparelho(input);
        if (guardado) {
          setPendingCount(await getPendingCount());
          /* A fila não passa por `addTransaction`, então nada marcou a lista
             como alterada. Sem isto, voltar à Início pelo "+" caía na carga
             leve e o item guardado não aparecia lá (T2 + T13). */
          marcarLancamentosAlterados();
        }
        triggerToast(guardado ? 'Sem conexão. Lançamento salvo no aparelho' : 'Lançamento salvo');
      }
      hapticSuccess();
      setModalOpen(false);
      if (!editingTxId && voltarAoInicioDepoisDeSalvar.current) {
        voltarAoInicioDepoisDeSalvar.current = false;
        router.replace('/(app)/');
      } else {
        load();
      }
    } catch (e: any) {
      Alert.alert('Erro ao salvar', e.message);
    } finally {
      setSaving(false);
    }
  }

  /* Pergunta antes de apagar. Até 19/09/2026 esta tela apagava no primeiro
     toque em "Excluir" da folha de ações, sem confirmação e sem desfazer,
     enquanto a de Crédito perguntava. A pergunta mora em
     lib/excluir-lancamento.ts para as duas dizerem o mesmo. */
  async function handleDeleteSelectedTx(tx: Transaction) {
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

  // Só a carteira ativa — "Total" mantém tudo. Mesmo filtro usado em index.tsx e graficos.tsx.
  // Compra no crédito não aparece aqui — só na aba Crédito — até a fatura ser
  // paga, quando vira uma saída de caixa de verdade (ver lib/data.ts::payCardInvoice).
  /* Toda esta cadeia era recalculada a cada render — e o render mais frequente
     desta tela é o da BUSCA, que dispara a cada tecla. Digitar "mercado"
     refazia sete vezes o filtro de carteira, o filtro de mês, as duas somas e
     a montagem do mapa de categorias, sobre o histórico inteiro, para produzir
     resultados idênticos: nada disso depende do texto buscado, só `visible`
     depende. Agora cada elo tem as dependências que realmente o mudam, e uma
     tecla só reexecuta o último. */
  const walletTransactions = useMemo(
    () =>
      // Legado sem carteira pertence à Principal (autor, 08/11/2026), como na Início.
      (activeWalletId === 'total' ? transactions : transactions.filter((t) => (t.wallet_id ?? carteiraPrincipalId) === activeWalletId)).filter(
        (t) => !isCreditTx(t)
      ),
    [activeWalletId, transactions, carteiraPrincipalId]
  );

  // Transações estritamente do mês selecionado
  const monthTransactions = useMemo(
    () => modoCategoria ? (consultaCategoria.resultado ? linhasDaCategoria(consultaCategoria.resultado, categoryFilter, 'avista') : []) : walletTransactions.filter((t) => isSameMonth(t.occurred_on, selectedYear, selectedMonth)),
    [selectedMonth, selectedYear, walletTransactions, modoCategoria, consultaCategoria.resultado, categoryFilter]
  );

  /* A19: o resumo acompanha a busca e a categoria visíveis, em vez de
     continuar somando o mês inteiro quando a lista está vazia. */
  const transacoesDoResumo = useMemo(() => {
    return monthTransactions.filter((t) => {
      if (!modoCategoria && categoryFilter && t.category !== categoryFilter) return false;
      return casaComBusca(t, search);
    });
  }, [categoryFilter, monthTransactions, search, modoCategoria]);

  const { monthIn, monthOut } = useMemo(() => {
    let entrada = 0;
    let saida = 0;
    /* Uma passada só. Eram três (dois filter + dois reduce) sobre a mesma
       lista para chegar nos mesmos dois números. */
    for (const t of transacoesDoResumo) {
      if (t.type === 'in') entrada += Number(t.amount);
      else saida += Number(t.amount);
    }
    return { monthIn: entrada, monthOut: saida };
  }, [transacoesDoResumo]);
  /* "Saldo do mês" = entradas − saídas. A sobra lançada já está nas Entradas;
     por fora entra só a que a lista ainda não traz (legada, ou convertida com
     a lista a caminho). Sem valor conhecido, a faixa avisa (A5). */
  const mesSelecionado = `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}`;
  const sobraDoSaldo = sobraNoSaldoDoMes({
    estado: sobraDoMes, userId, mes: mesSelecionado, mesAtual: hojeDaSobra.slice(0, 7),
    carteiraId: activeWalletId, principalId: carteiraPrincipalId,
    filtrado: !!(search.trim() || categoryFilter), carregando: carregandoSobra, erro: erroSobra, semConexao: sobraSemConexao,
    foraDaLista: sobraForaDaLista, listaOffline: offline,
  });
  /* Na faixa que a tela já tem, com os textos dela: o resumo segue com as três colunas. */
  const avisoDaSobra = loading || modoCategoria ? null
    : sobraDoSaldo.situacao === 'sem-conexao' ? 'sem-rede'
      : sobraDoSaldo.situacao === 'indisponivel' ? 'falha'
        : sobraDoSaldo.situacao === 'atualizando' ? 'lento' : null;
  const monthBalance = sobraDoSaldo.valor + monthIn - monthOut;

  // Categorias presentes no mês selecionado, pro filtro por categoria (cada uma com a cor do próprio lançamento).
  // Nunca depende de categoryFilter: o próximo chip não consulta as linhas do anterior.
  const baseDasCategorias = useMemo(
    () => modoCategoria && consultaCategoria.resultado
      ? linhasDaCategoria(consultaCategoria.resultado, null, 'avista')
      : walletTransactions.filter(t => isSameMonth(t.occurred_on, selectedYear, selectedMonth)),
    [modoCategoria, consultaCategoria.resultado, walletTransactions, selectedYear, selectedMonth]
  );
  const categoryOptions = useMemo(
    () =>
      Array.from(
        baseDasCategorias.filter(t => filter === 'tudo' || t.type === filter).reduce((map, t) => (map.has(t.category) ? map : map.set(t.category, t.color)), new Map<string, string>())
      ).sort((a, b) => a[0].localeCompare(b[0], 'pt-BR')),
    [baseDasCategorias, filter]
  );

  // Filtrado por tipo, categoria e busca textual (descrição ou categoria) — todos dentro do mês selecionado.
  const searchQuery = search.trim().toLowerCase();
  /* Separado do filtro de TIPO de propósito: é o que a aba "Tudo" mostraria
     agora, e portanto o número que o rótulo dela precisa dizer. Contar o mês
     inteiro fazia o chip anunciar "Tudo (6)" com um resultado de busca de um
     item na tela (achado U3 da varredura de 17/09/2026). */
  const semFiltroDeTipo = useMemo(
    () =>
      monthTransactions.filter((t) => {
        if (!modoCategoria && categoryFilter && t.category !== categoryFilter) return false;
        if (!casaComBusca(t, searchQuery)) return false;
        return true;
      }),
    [categoryFilter, monthTransactions, searchQuery, modoCategoria]
  );
  const visible = useMemo(
    () => semFiltroDeTipo.filter((t) => filter === 'tudo' || t.type === filter),
    [filter, semFiltroDeTipo]
  );

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <ScreenHeader
        coluna={colunaLista}
        title="Lançamentos"
        right={
          <>
            <HeaderAction
              icon={hidden ? 'eye-off-outline' : 'eye-outline'}
              onPress={() => {
                togglePrivacy();
                triggerToast(hidden ? 'Valores visíveis' : 'Valores ocultos');
              }}
              accessibilityLabel={hidden ? 'Mostrar valores' : 'Ocultar valores'}
            />
            <WalletPill />
            {Platform.OS === 'web' && (
              <MenuNovoLancamento compacto={!webLarga} itens={[
                { chave: 'entrada', rotulo: 'Entrada', icone: 'arrow-up-circle-outline', cor: theme.up, onPress: () => openNewModal('in') },
                { chave: 'saida', rotulo: 'Saída', icone: 'arrow-down-circle-outline', cor: theme.down, onPress: () => openNewModal('out') },
              ]} />
            )}
          </>
        }
      />

      {/* Filtros, resumo e seletor de mês ficam ABAIXO da borda do cabeçalho,
          não dentro dele. O cabeçalho é só eyebrow + título + ações — mesmo
          arranjo de Crédito, que é o padrão das telas. */}
      <View style={[styles.filtrosWrap, reguas.lista]}>
        {(offline || avisoDaSobra || pendingCount > 0) && (
          <View style={styles.offlineBanner}>
            <Ionicons name="cloud-offline-outline" size={13} color={theme.inkFaint} />
            <Text style={styles.offlineBannerText} numberOfLines={2}>
              {offline || avisoDaSobra
                ? textoDaFaixaOffline(offline ? motivoOffline : avisoDaSobra)
                : `${pendingCount} lançamento${pendingCount > 1 ? 's' : ''} aguardando conexão para sincronizar`}
            </Text>
          </View>
        )}

        <MonthSelector
          year={selectedYear}
          month={selectedMonth}
          onChange={(y, m) => {
            setSelectedYear(y);
            setSelectedMonth(m);
            setCategoryFilter(null); setIntervaloCategoria(null); setModoCategoria(false);
          }}
        />

        {/* Resumo Rápido do Mês Selecionado.

            `loading` gateava só a lista lá embaixo, então enquanto o mês não
            chegava este cartão somava um array vazio e exibia R$ 0,00 nas três
            colunas, com "Tudo (0)" logo abaixo. Sem rede isso dura o tempo do
            cache responder, e foi filmado em 11/09/2026: a tela afirmando
            saldo zero para quem tem R$ 1.322,79, com a faixa de "mostrando
            dados salvos no aparelho" acesa por cima. Número velho é útil;
            número INVENTADO não — enquanto não há dado, mostra-se travessão. */}
        {modoCategoria ? <View style={[styles.monthSummaryCard, styles.categorySummaryCard]}>
          <Text style={styles.monthSummaryLabel}>Gastos na categoria</Text>
          <PrivacyValue><Text style={[styles.monthSummaryVal, { color: theme.down }]}>{consultaCategoria.resultado ? formatBRL(monthOut) : 'Indisponível agora'}</Text></PrivacyValue>
        </View> : <>
        <View style={[styles.monthSummaryCard, styles.monthSummaryPilha]}>
        <View style={[styles.monthSummaryLinha, resumoVertical && styles.resumoVertical]}>
          <View style={resumoVertical ? styles.resumoPar : styles.monthSummaryCol}>
            <Text style={styles.monthSummaryLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>Entradas</Text>
            <PrivacyValue style={{ alignItems: 'center' }}>
              {loading ? (
                <EsqueletoBarra largura={72} altura={18} />
              ) : (
                <Text style={[styles.monthSummaryVal, ehCompacto && styles.monthSummaryValCompacto, { color: theme.up }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                  {formatBRL(monthIn, monthIn === 0 ? undefined : '+')}
                </Text>
              )}
            </PrivacyValue>
          </View>
          <View style={[styles.monthSummaryDivider, resumoVertical && styles.divisorHorizontal]} />
          <View style={resumoVertical ? styles.resumoPar : styles.monthSummaryCol}>
            <Text style={styles.monthSummaryLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>Saídas</Text>
            <PrivacyValue style={{ alignItems: 'center' }}>
              {loading ? (
                <EsqueletoBarra largura={72} altura={18} />
              ) : (
                <Text style={[styles.monthSummaryVal, ehCompacto && styles.monthSummaryValCompacto, { color: theme.down }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                  {formatBRL(monthOut, monthOut === 0 ? undefined : '−')}
                </Text>
              )}
            </PrivacyValue>
          </View>
          <View style={[styles.monthSummaryDivider, resumoVertical && styles.divisorHorizontal]} />
          <View style={resumoVertical ? styles.resumoPar : styles.monthSummaryCol}>
            <Text style={styles.monthSummaryLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>Saldo do mês</Text>
            <PrivacyValue style={{ alignItems: 'center' }}>
              {loading ? (
                <EsqueletoBarra largura={72} altura={18} />
              ) : (
                <Text
                  style={[styles.monthSummaryVal, ehCompacto && styles.monthSummaryValCompacto, { color: monthBalance >= 0 ? theme.ink : theme.down }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                >
                  {formatBRL(Math.abs(monthBalance), monthBalance === 0 ? undefined : monthBalance > 0 ? '+' : '−')}
                </Text>
              )}
            </PrivacyValue>
          </View>
        </View>
        {/* Sem a linha "Inclui sobra" (autor, 21/11/2026: "Horrível, tira isso
            daí"). A sobra vai virar lançamento de verdade na lista, em plano
            próprio; até lá o resumo mostra só as três colunas. */}
        </View>
        </>}

        <SegmentedTabs
          options={[
            { key: 'tudo', label: loading || semFiltroDeTipo.length === 0 ? 'Tudo' : `Tudo (${semFiltroDeTipo.length})` },
            { key: 'in', label: 'Entradas' },
            { key: 'out', label: 'Saídas' },
          ]}
          value={filter}
          onChange={(f) => { setFilter(f as 'tudo' | TxType); setModoCategoria(f !== 'in' && !!categoryFilter && baseDasCategorias.some(t => t.type === 'out' && t.category === categoryFilter)); }}
        />

        <CampoBusca value={search} onChangeText={setSearch} />

        {modoCategoria && <CategoriasContexto mostrarSeletor={false} mostrarPeriodo visao="avista" onChange={() => {}} resultado={consultaCategoria.resultado} erro={consultaCategoria.erro} carregar={consultaCategoria.carregar} />}

        <ChipsCategoria opcoes={categoryOptions} selecionada={categoryFilter}
          onTodas={() => { setCategoryFilter(null); setModoCategoria(false); setIntervaloCategoria(null); }}
          onSelect={categoria => { setCategoryFilter(categoria); setModoCategoria(categoria !== null && filter !== 'in' && baseDasCategorias.some(t => t.type === 'out' && t.category === categoria)); if (categoria === null) setIntervaloCategoria(null); }} />
      </View>

      <TransicaoMes ano={selectedYear} mes={selectedMonth} style={{ flex: 1 }}>
      {loading ? (
        <EsqueletoRecarga variante="lista" estilo={reguas.lista} />
      ) : (
        <FlatList onScroll={fabRolagem.onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={!reguas.ativa}
          data={visible}
          keyExtractor={(t) => t.id}
          contentContainerStyle={[styles.listContent, reguas.lista, { paddingBottom: Platform.OS === 'web' ? paddingConteudo : paddingConteudoComFab }]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); void consultaCategoria.carregar(); }} tintColor={theme.ink} />}
          ListEmptyComponent={
            <Text style={styles.emptyText}>
              {textoDaListaVazia(!!(search || categoryFilter), temHistorico || walletTransactions.length > 0)}
            </Text>
          }
          renderItem={renderizarLinha}
          /* Mesmo par que `credito.tsx` usa: monta o suficiente pra primeira
             tela e mantém uma janela curta de linhas vivas. Importa mais aqui
             do que nas outras listas porque a importação de extrato aceita 10
             mil lançamentos de uma vez.
             Sem `getItemLayout` de propósito: ele exige altura constante, e
             `rowSub` não tem `numberOfLines` — em tela estreita a linha quebra
             em duas. Altura declarada errada não deixa a lista mais lenta,
             deixa a rolagem pulando pro lugar errado. */
          initialNumToRender={8}
          windowSize={5}
          ListFooterComponent={
            monthTransactions.length > 0 ? (
              <View style={styles.exportWrap}>
                <ExportPdfButton
                  ano={selectedYear}
                  mes={selectedMonth}
                  transactions={monthTransactions}
                  carteira={activeWalletName}
                />
              </View>
            ) : null
          }
        />
      )}
      </TransicaoMes>


      {/* FAB — mesmo componente da Home, só sem a opção Boleto (isso fica em Contas) */}
      {Platform.OS !== 'web' && (
        <Animated.View {...fabRolagem.props} style={[StyleSheet.absoluteFill, fabRolagem.props.style]}>
          <FabButton medirFab={medirFab} onAddIncome={() => openNewModal('in')} onAddExpense={() => openNewModal('out')} />
        </Animated.View>
      )}

      {/* Sheet de lançamento — mesmo componente da tela de Crédito. */}
      <TransactionSheet
        visible={modalOpen}
        onClose={() => setModalOpen(false)}
        modo="carteira"
        editando={!!editingTxId}
        salvando={saving}
        carteiras={wallets}
        inicial={{
          type,
          description: desc,
          amount,
          category,
          color: catColor,
          occurred_on: occurredOn,
          recurring,
          installments: installment ? Math.max(2, Math.round(Number(installmentCount) || 2)) : 1,
          card_id: null,
          wallet_id: selectedTx?.wallet_id ?? activeWallet?.id ?? wallets.find((w) => w.is_default)?.id ?? wallets[0]?.id ?? '',
        }}
        onSalvar={handleSave}

      />
      {/* Item Action Sheet (Editar / Excluir) */}
      <AcoesDaLinha abrir={abrirAcoes} editar={openEditModal} excluir={handleDeleteSelectedTx} />

      {/* Toast */}
      <Toast message={toastMsg} visible={toastVisible} onHide={() => setToastVisible(false)} />

    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  /* Bloco de filtros do corpo da tela: reproduz o espaçamento que o
     ScreenHeader dava quando eles moravam dentro dele. */
  /* `paddingBottom`: os chips ficam fixos e a lista rola por baixo. Sem esse
     respiro a borda de corte da lista encostava nos chips e o título do item
     que subia parecia escondido sob eles (pedido do Gabriel, 21/12/2026). */
  /* Respiro entre os chips e a lista (autor, 21/12/2026: "margem invisível aqui, levemente entre a lista de gastos e as categorias"). A lista rola por baixo dos chips fixos e era cortada 8dp abaixo deles; agora o corte fica 12dp abaixo, e o topo da lista desce 4dp a menos para o primeiro item ficar onde estava. */
  filtrosWrap: { paddingHorizontal: screenRhythm.padding, paddingTop: screenRhythm.padding, paddingBottom: spacing.md, gap: screenRhythm.gap },
  /* paddingBottom vem do useTabBarInset() no JSX — depende da barra flutuante. */
  listContent: { paddingHorizontal: screenRhythm.padding, paddingTop: spacing.md },
  exportWrap: { marginTop: spacing.xl },
  emptyText: { color: theme.inkFaint, fontSize: type.apoio, letterSpacing: tracking.rotulo, textAlign: 'center', marginTop: spacing.xxl, lineHeight: lh(type.apoio, 'corpo'), fontFamily: fonts.light },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: theme.rule },
  icon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  /* `lineHeight` explícito: sem ele a Neue Machina entrega o leading
     intrínseco dela, curto, e a descendente do título encostava na linha de
     baixo — o que fazia a lista inteira parecer emendada. */
  rowTitle: { color: theme.ink, fontSize: type.apoio, letterSpacing: tracking.rotulo, lineHeight: lh(type.apoio, 'apoio'), fontFamily: fonts.regular },
  rowSub: { color: theme.inkSoft, fontSize: type.legenda, letterSpacing: tracking.pequeno, lineHeight: lh(type.legenda, 'apoio'), marginTop: spacing.fio, fontFamily: fonts.light },
  rowAmount: { fontSize: type.apoio, letterSpacing: tracking.rotulo,
  lineHeight: lh(type.apoio, 'valor'), fontVariant: ['tabular-nums'], fontFamily: fonts.regular },
  rowAmountWrap: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'flex-end', flexShrink: 0 },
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
  dot: { width: 8, height: 8, borderRadius: 4 },
  saveBtn: { backgroundColor: theme.ink, borderRadius: radius.md, paddingVertical: 14, alignItems: 'center', marginTop: spacing.xs },
  saveBtnHover: { opacity: 0.88 },
  saveBtnText: { color: theme.paper, fontSize: type.corpo, letterSpacing: tracking.corpo, fontFamily: fonts.regular },
  categorySummaryCard: { flexWrap: 'wrap', gap: spacing.sm },
  monthSummaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: theme.paperRaised,
    borderRadius: radius.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: theme.rule,
  },
  /* `minWidth: 0` deixa a coluna encolher abaixo do texto (padrão do flex é
     não encolher além do conteúdo, e sem isso as três colunas empurram umas
     às outras até os valores se encostarem). O padding garante que, mesmo no
     limite, sobre respiro antes do divisor. */
  monthSummaryCol: { flex: 1, minWidth: 0, alignItems: 'center', paddingHorizontal: spacing.xs },
  /* Rótulo em uma linha só, encolhendo se faltar coluna (achado 51-A, 21/11/2026).
     Medido com a Neue Machina Light: em fonte do sistema 1,3, "Saldo do mês" pede
     115 dp e a coluna tem 109 dp a 411 dp de tela e 92 dp a 360 dp. Quebrando,
     "mês" ficava viúva (regra 29) e o valor descia em relação aos vizinhos. */
  monthSummaryLabel: { color: theme.inkFaint, fontSize: type.legenda,
  lineHeight: lh(type.legenda, 'apoio'), marginBottom: spacing.fio, letterSpacing: tracking.pequeno, fontFamily: fonts.light },
  /* `type.nota` e não `type.apoio`: são TRÊS quantias lado a lado numa tela
     de 390px, e a 16px "+ R$ 7.050,00" encostava na vizinha. O
     `adjustsFontSizeToFit` do JSX cobre o caso extremo, mas só existe em
     iOS/Android — na web ele é ignorado, então o tamanho base precisa caber
     por conta própria. */
  monthSummaryVal: { fontSize: type.nota, letterSpacing: tracking.rotulo,
  lineHeight: lh(type.nota, 'apoio'), fontVariant: ['tabular-nums'], fontFamily: fonts.regular },
  /* Um degrau a menos em tela estreita. Medido: três quantias de ~13
     caracteres dividem ~100px de coluna num aparelho de 390px, e a 15px elas
     encostam no divisor. A 14px sobra respiro. É a mesma razão de o valor já
     ter caído de `apoio` pra `nota`; aqui a conta simplesmente não fecha em
     tela pequena. */
  monthSummaryValCompacto: { fontSize: type.legenda, letterSpacing: tracking.pequeno, lineHeight: lh(type.legenda, 'apoio') },
  monthSummaryDivider: { width: 1, height: 24, backgroundColor: theme.rule },
  /* O cartão em pilha ficou da linha da sobra, tirada em 21/11/2026; com uma
     fileira só ele desenha igual ao cartão em linha. */
  monthSummaryPilha: { flexDirection: 'column', alignItems: 'stretch', justifyContent: 'flex-start', gap: spacing.xs },
  resumoVertical: { flexDirection: 'column', alignItems: 'stretch', gap: spacing.xs },
  resumoPar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.xs },
  divisorHorizontal: { width: '100%', height: 1 },
  monthSummaryLinha: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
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
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.icone,
    backgroundColor: theme.paperRaised,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: theme.rule,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.icone,
  },
  offlineBannerText: { color: theme.inkFaint, fontSize: type.legenda, letterSpacing: tracking.pequeno,
  lineHeight: lh(type.legenda, 'apoio'), flexShrink: 1, fontFamily: fonts.light },

});

