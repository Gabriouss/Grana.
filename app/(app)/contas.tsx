import IconeGrana from '@/components/IconeGrana';
import SuperficieVidro from '@/components/SuperficieVidro';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { depoisDoQuadro } from '@/lib/depois-do-quadro';
import { manterSeIgual } from '@/lib/mesmo-valor';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useRef } from 'react';
import { randomUUID } from 'expo-crypto';
import { desfechoDaOperacaoVoz, registrarOperacaoVoz } from '@/lib/voice-operations';
import { mensagemDeErroVoz } from '@/lib/voz';
import { valorSeguroParaRevisaoVoz } from '@/lib/voz-confiabilidade';
import { useAberturaPorParametro } from '@/lib/abertura-por-parametro';
import {
  ActivityIndicator,
  Animated,
  FlatList,
  Platform,
  Modal,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFabRolagem } from '@/lib/useFabRolagem';
import { Alert } from '@/lib/alerta';
import SafeAreaView from '@/components/SafeAreaViewComFaixa';
import { useTabBarInset } from '@/lib/tab-bar';
import { colunaLista, useColunaLateral, useReguas, useWebLarga } from '@/lib/breakpoints';
import Ionicons from '@expo/vector-icons/Ionicons';
import EntradaUI from '@/components/EntradaUI';
import AppPressable from '@/components/AppPressable';
import FaixaOffline, { useRecarregarAoChegarDadoNovo } from '@/components/FaixaOffline';
import ScreenHeader from '@/components/ScreenHeader';
import BotaoPrivacidade from '@/components/BotaoPrivacidade';
import HeaderAction from '@/components/HeaderAction';
import WalletPill from '@/components/WalletPill';
import ItemActionSheet from '@/components/ItemActionSheet';
import BotaoOpcoesItem from '@/components/BotaoOpcoesItem';
import EstadoIsolado, { useEstadoIsolado, useToastIsolado } from '@/components/EstadoIsolado';
import TransactionSheet, { type ValoresLancamento } from '@/components/TransactionSheet';
import Toast from '@/components/Toast';
import PrivacyValue from '@/components/PrivacyValue';
import Sheet from '@/components/Sheet';
import AppDialog from '@/components/AppDialog';
import MonthSelector from '@/components/MonthSelector';
import TransicaoMes from '@/components/TransicaoMes';
import EsqueletoRecarga from '@/components/EsqueletoRecarga';
import { addBill, deleteBill, fetchBills, fetchCategories, payBill, reopenBill, updateBill } from '@/lib/data';
import { enfileirarPendente, isLikelyNetworkError, novoIdLocal } from '@/lib/offline-cache';
import { mensagemExcluirBoleto } from '@/lib/excluir-boleto';
import { guessAmountFromText, categoriaReconhecida, guessDescFromText, parseDiaVencimento, parseRecorrencia, matchWalletByText, limparReferenciaCarteira, citaCarteira } from '@/lib/heuristics';
import { scheduleBillReminders, cancelBillReminders, carregarNotifPrefs } from '@/lib/notifications';
import { hapticSuccess, hapticTap, hapticDelete } from '@/lib/haptics';
import { addMonthsToISO, formatDateLabel, formatBRL, formatMoney, isSameMonth, parseAmount, todayISO, formatMoneyInput } from '@/lib/format';
import { theme, radius, spacing, screenRhythm, fonts, type, lh, touchTarget, tracking } from '@/lib/theme';
import { CATEGORIES } from '@/lib/types';
import { useDemo } from '@/lib/demo-context';
import { useWallet } from '@/lib/wallet-context';
import { DEMO_BILLS } from '@/lib/demo-data';
import type { Bill, BillStatus } from '@/lib/types';
import { LIMITS } from '@/lib/limits';
import { TEMPO, UI_OUT, UI_OUT_CSS, useReducedMotion } from '@/lib/motion';
import type { ReactNode } from 'react';

/**
 * Card de uma conta a pagar. Na web larga o hover pinta a MOLDURA inteira
 * (fundo e borda), não só o corpo clicável: antes só o `AppPressable` de
 * dentro ganhava fundo, um retângulo menor que a borda e cortado antes do
 * botão de opções. O botão de opções segue irmão do corpo, nunca filho
 * (`<button>` dentro de `<button>` é inválido). O hover vem do contêiner,
 * que cobre os dois, e só existe na web larga, com mouse.
 */
function CardConta({ webLarga, corpo, opcoes, onPress, onLongPress, accessibilityHint, ocupado = false }: {
  webLarga: boolean;
  corpo: ReactNode;
  opcoes: ReactNode;
  onPress: () => void;
  onLongPress: () => void;
  accessibilityHint: string;
  ocupado?: boolean;
}) {
  const [sobre, setSobre] = useState(false);
  const reduzirMovimento = useReducedMotion();
  const ouvintes = webLarga
    ? ({ onMouseEnter: () => setSobre(window.matchMedia?.('(hover: hover) and (pointer: fine)').matches === true), onMouseLeave: () => setSobre(false) } as object)
    : null;
  return (
    <SuperficieVidro semPadding variante="cartao"
      {...ouvintes}
      style={[styles.card, webLarga && sobre && styles.cardHover, webLarga && !reduzirMovimento && styles.cardTransicao]}
    >
      <AppPressable
        style={styles.cardCorpo}
        onPress={onPress}
        onLongPress={onLongPress}
        disabled={ocupado}
        accessibilityState={{ busy: ocupado, disabled: ocupado }}
        accessibilityHint={accessibilityHint}
      >
        {corpo}
      </AppPressable>
      {opcoes}
    </SuperficieVidro>
  );
}

export default function ContasScreen() {
  const operacaoVoz = useRef<string | null>(null);
  const router = useRouter();
  const { novaConta, texto, falaGuardada } = useLocalSearchParams<{ novaConta?: string; texto?: string; falaGuardada?: string }>();
  /* Fala da fila de áudios em revisão: o salvamento a tira da fila. */
  const falaGuardadaDaRevisao = useRef<string | undefined>(undefined);
  const { paddingConteudo, paddingConteudoComFab, medirFab, total: tabBarTotal } = useTabBarInset();
  const fabRolagem = useFabRolagem();
  const { isDemoMode } = useDemo();
  const { activeWalletId, activeWallet, wallets } = useWallet();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [bills, setBills] = useState<Bill[]>([]);

  // Mês e Ano Selecionados (filtra as contas pelo vencimento, não pela criação)
  const now = new Date();
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth());

  // Bill Sheet State
  const formulario = useEstadoIsolado(() => ({
    aberto: false,
    editandoId: null as string | null,
    salvando: false,
    desc: '',
    falaOuvida: undefined as string | undefined,
    amount: '',
    category: '',
    catColor: '',
    dueDate: todayISO(),
    recurring: false,
    vozWalletId: null as string | null,
  }));
  const setModalOpen = formulario.campo('aberto');
  const setEditingBillId = formulario.campo('editandoId');
  const setSaving = formulario.campo('salvando');
  const setDesc = formulario.campo('desc');
  const setFalaOuvida = formulario.campo('falaOuvida');
  const setAmount = formulario.campo('amount');
  const setCategory = formulario.campo('category');
  const setCatColor = formulario.campo('catColor');
  const setDueDate = formulario.campo('dueDate');
  const setRecurring = formulario.campo('recurring');
  const setVozWalletId = formulario.campo('vozWalletId');
  /* Categorias criadas pela pessoa. Só servem ao caminho de VOZ desta tela —
     sem elas, "boleto do pet shop 80, categoria Pet" caía em "Outros",
     enquanto a mesma frase pelo WhatsApp acertava. */
  const [categoriasExtras, setCategoriasExtras] = useState<{ name: string; color: string }[]>([]);

  // Aux Pickers & Sheets
  const acoes = useEstadoIsolado(() => ({ aberta: false, conta: null as Bill | null }));
  const setActionSheetOpen = acoes.campo('aberta');
  const setSelectedBill = acoes.campo('conta');
  const [deleteTarget, setDeleteTarget] = useState<Bill | null>(null);

  // Toast
  const { toast, triggerToast, esconderToast } = useToastIsolado();

  const cargaAtualBoletos = useRef(0);
  /* Pagar/reabrir em fila por conta: o segundo toque espera a resposta do
     primeiro, para estado e recibo finais seguirem a ordem dos toques (item 49). */
  const filaPorConta = useRef(new Map<string, Promise<boolean>>());
  const [estadoConta, setEstadoConta] = useState<Record<string, 'enviando' | 'confirmado' | undefined>>({});
  const timersConfirmacao = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  useEffect(() => () => {
    Object.values(timersConfirmacao.current).forEach((t) => clearTimeout(t));
  }, []);

  const load = useCallback(async () => {
    /* Foco, "dado novo chegou" e o refresh manual podem disparar `load()` de
       novo antes do anterior terminar. Sem marcar qual é a carga vigente, uma
       resposta mais VELHA pode sobrescrever `bills` por cima de uma conta que
       acabou de ser paga ou excluída (achado do Codex, 19/09/2026). */
    const minhaCarga = ++cargaAtualBoletos.current;
    const vigente = () => minhaCarga === cargaAtualBoletos.current;

    if (isDemoMode) {
      setBills(DEMO_BILLS);
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      const b = await fetchBills();
      if (!vigente()) return;
      setBills(manterSeIgual(b));
      /* Reagenda os lembretes de cada conta a cada carregamento — os ids são
         determinísticos, então isso só substitui o que já existia (ou
         cancela, se a conta estiver paga). Mantém os lembretes corretos
         mesmo depois de reinstalar o app ou editar uma conta fora desta tela. */
      const { lembretesContasAtivo } = await carregarNotifPrefs();
      if (!vigente()) return;
      b.forEach((bill) => {
        if (lembretesContasAtivo) scheduleBillReminders(bill).catch(() => {});
        else cancelBillReminders(bill.id).catch(() => {});
      });
    } catch (e: any) {
      if (!vigente()) return;
      Alert.alert('Erro ao carregar contas', e.message);
    } finally {
      if (vigente()) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [isDemoMode]);

  useFocusEffect(useCallback(() => depoisDoQuadro(() => { void load(); }), [load]));
  useRecarregarAoChegarDadoNovo(() => { void load(); });

  useEffect(() => {
    if (isDemoMode) return;
    return depoisDoQuadro(() => {
      fetchCategories()
        .then((cats) => setCategoriasExtras(manterSeIgual<{ name: string; color: string }[]>(cats.filter((c) => !c.is_default))))
        /* Mesmo raciocínio de app/(app)/credito.tsx: sem categorias extras, o
           parser de voz/texto cai nas padrão sem aviso, e RLS negada não pode
           se parecer com "esta conta não tem categoria personalizada" (achado
           do Codex, 19/09/2026). */
        .catch((erro) => {
          if (!isLikelyNetworkError(erro)) console.error('[contas] fetchCategories falhou', erro);
        });
    });
  }, [isDemoMode]);

  /* Chegando pelo FAB da Início (?novaConta=1): abre o mesmo formulário do
     "+" desta tela. Ver o hook para as duas armadilhas que ele resolve. */
  useAberturaPorParametro(novaConta === '1', () => {
    if (texto) {
      abrirNovaContaDoTexto(texto);
      falaGuardadaDaRevisao.current = falaGuardada;
    } else {
      openNewModal();
    }
    router.setParams({ novaConta: undefined, texto: undefined, falaGuardada: undefined });
  });

  function openNewModal() {
    setFalaOuvida(undefined);
    setVozWalletId(null);
    operacaoVoz.current = null;
    falaGuardadaDaRevisao.current = undefined;
    setEditingBillId(null);
    setDesc('');
    setAmount('');
    // Sem categoria padrão: o formulário pergunta ao salvar.
    setCategory('');
    setCatColor('');
    setDueDate(todayISO());
    setRecurring(false);
    setModalOpen(true);
  }

  /* Abrir o sheet preenchido a partir de uma fala reconhecida por voz (Início
     ou Lançamentos, quando ehIntencaoBoleto detecta "boleto"/"vence dia
     X"/"conta a pagar" e navega pra cá em vez de abrir o modal de colar
     comprovante ou a caixa do crédito). Mesmo extrator do modal de crédito
     pra valor/descrição/categoria; a data de vencimento vem de
     parseDiaVencimento — mesmo motor do bot do WhatsApp. */
  function abrirNovaContaDoTexto(texto: string) {
    setFalaOuvida(texto);
    operacaoVoz.current = randomUUID();
    setEditingBillId(null);
    const carteira = matchWalletByText(texto, wallets);
    const financeiro = carteira ? limparReferenciaCarteira(texto, carteira.name) : texto;
    const vencimento = parseDiaVencimento(financeiro);
    if (!vencimento) {
      Alert.alert('Confirme o vencimento', 'Não reconheci uma data de vencimento válida. Repita o vencimento da conta.');
      return;
    }
    setVozWalletId(carteira?.id ?? (citaCarteira(texto) ? '' : null));
    const guessedAmount = valorSeguroParaRevisaoVoz(financeiro);
    const guessedCat = categoriaReconhecida(financeiro, categoriasExtras);
    const guessedDesc = guessDescFromText(financeiro, 'out');
    setDesc(guessedDesc);
    setAmount(guessedAmount != null && guessedAmount > 0 ? formatMoney(guessedAmount) : '');
    setCategory(guessedCat?.name ?? '');
    setCatColor(guessedCat?.color ?? '');
    setDueDate(vencimento);
    /* Era `false` fixo: "internet 99 vence dia 15 todo mês" virava um boleto
       único, e no mês seguinte a conta não existia mais. */
    setRecurring(parseRecorrencia(financeiro));
    setModalOpen(true);
  }

  function openEditModal(bill: Bill) {
    setFalaOuvida(undefined);
    setVozWalletId(null);
    setEditingBillId(bill.id);
    setDesc(bill.description);
    setAmount(formatMoney(Number(bill.amount)));
    setCategory(bill.category);
    setCatColor(bill.color);
    setDueDate(bill.due_date);
    setRecurring(!!bill.recurring);
    setModalOpen(true);
  }

  function addOneMonth(iso: string): string {
    return addMonthsToISO(iso, 1);
  }

  async function handleSave(v: ValoresLancamento, editingBillId: string | null) {
    const value = parseAmount(v.amount);
    if (!value || value <= 0) {
      Alert.alert('Informe um valor válido');
      return;
    }
    setSaving(true);
    try {
      if (editingBillId) {
        await updateBill(editingBillId, {
          description: v.description.trim() || 'Sem descrição',
          amount: value,
          category: v.category,
          color: v.color,
          due_date: v.occurred_on,
          recurring: v.recurring,
          wallet_id: v.wallet_id,
        });
        // updateBill não devolve a linha atualizada — remonta localmente pra reagendar os lembretes.
        const original = bills.find((b) => b.id === editingBillId);
        if (original) {
          scheduleBillReminders({
            ...original,
            description: v.description.trim() || 'Sem descrição',
            amount: value,
            category: v.category,
            color: v.color,
            due_date: v.occurred_on,
            recurring: v.recurring,
          }).catch(() => {});
        }
        hapticSuccess();
        triggerToast('Conta atualizada');
      } else {
        if (operacaoVoz.current) {
          const resultado = await registrarOperacaoVoz(operacaoVoz.current, 'app', {
            kind: 'bill', description: v.description.trim() || 'Sem descrição',
            amount: value, category: v.category, color: v.color,
            due_date: v.occurred_on, recurring: v.recurring, wallet_id: v.wallet_id,
          }, undefined, falaGuardadaDaRevisao.current);
          operacaoVoz.current = null;
          falaGuardadaDaRevisao.current = undefined;
          const desfecho = desfechoDaOperacaoVoz(resultado);
          if (desfecho === 'nova' || desfecho === 'pendente') {
            hapticSuccess();
            triggerToast(desfecho === 'pendente' ? 'Conta salva no aparelho; sincronização pendente' : 'Conta salva');
          }
          else { const m = mensagemDeErroVoz(desfecho); Alert.alert(m.titulo, m.texto); }
        } else {
        const entrada = {
          description: v.description.trim() || 'Sem descrição',
          amount: value,
          category: v.category,
          color: v.color,
          due_date: v.occurred_on,
          recurring: v.recurring,
          wallet_id: v.wallet_id,
        };
        try {
          const created = await addBill(entrada);
          scheduleBillReminders(created).catch(() => {});
          hapticSuccess();
          triggerToast('Conta salva');
        } catch (erroInterno) {
          /* Sem rede o boleto ia embora com um Alert, e o que a pessoa digitou
             se perdia. Agora entra na fila e aparece na lista na hora, com o
             mesmo tratamento que o lançamento já tinha. */
          if (!isLikelyNetworkError(erroInterno)) throw erroInterno;
          await enfileirarPendente<Bill>('boleto', entrada, {
            id: novoIdLocal(),
            user_id: 'local',
            description: entrada.description,
            amount: entrada.amount,
            category: entrada.category,
            color: entrada.color,
            due_date: entrada.due_date,
            status: 'due',
            recurring: !!entrada.recurring,
            paid_transaction_id: null,
            wallet_id: entrada.wallet_id ?? null,
            created_at: new Date().toISOString(),
          });
          hapticSuccess();
          triggerToast('Sem conexão. Conta salva no aparelho');
        }
        }
      }
      setModalOpen(false);
      load();
    } catch (e: any) {
      Alert.alert('Erro ao salvar', e.message);
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(bill: Bill) {
    const newStatus: BillStatus = bill.status === 'paid' ? 'due' : 'paid';
    /* Só gera a próxima fatura ao PAGAR uma conta recorrente — reabrir (paid
       -> due) é uma correção do usuário, não deveria duplicar a próxima. */
    const gerarProxima = newStatus === 'paid' && bill.recurring;
    const proximaData = gerarProxima ? addOneMonth(bill.due_date) : null;

    if (isDemoMode) {
      setBills((prev): Bill[] => {
        const atualizado: Bill[] = prev.map((b) => (b.id === bill.id ? { ...b, status: newStatus } : b));
        if (!proximaData) return atualizado;
        const proxima: Bill = {
          ...bill,
          id: `demo-local-${Date.now()}`,
          status: 'due',
          due_date: proximaData,
          paid_transaction_id: null,
          created_at: new Date().toISOString(),
        };
        return [...atualizado, proxima];
      });
      if (newStatus === 'paid') hapticSuccess(); else hapticTap();
      triggerToast(proximaData ? `Conta paga. Próxima fatura em ${formatDateLabel(proximaData)}` : newStatus === 'paid' ? 'Conta marcada como paga' : 'Conta reaberta');
      return;
    }

    /* Otimista, antes de qualquer rede: sem isto, o pill "paga"/"em aberto"
       só mudava depois de DOIS round-trips em sequência (a RPC de
       pagar/reabrir, depois o load() inteiro refazendo fetchBills()) — o
       toque não dava pista nenhuma de que funcionou nesse meio-tempo, e
       parecia não ter registrado. Um segundo toque então acertava por
       coincidência de tempo, ou desfazia o que o primeiro já tinha feito.
       Se a rede falhar, o catch abaixo devolve pro status anterior. */
    setBills((prev) => prev.map((b) => (b.id === bill.id ? { ...b, status: newStatus } : b)));
    if (newStatus === 'paid') hapticSuccess(); else hapticTap();

    const fila = filaPorConta.current;
    const vez = (fila.get(bill.id) ?? Promise.resolve(true)).then(async (anteriorOk) => {
      // Se o toque anterior falhou, o catch dele já devolveu o status: esta intenção cai.
      if (!anteriorOk) return false;
      try {
        if (newStatus === 'paid') {
          // payBill já lança a saída correspondente em transactions, na data de hoje.
          await payBill(bill, todayISO());
          triggerToast(
            proximaData
              ? `Conta paga. Próxima fatura em ${formatDateLabel(proximaData)}`
              : 'Conta paga. Saída lançada em Lançamentos'
          );
        } else {
          // reopenBill desfaz a saída lançada quando a conta foi paga, se houver.
          await reopenBill(bill);
          triggerToast('Conta reaberta');
        }
        return true;
      } catch (e: any) {
        setBills((prev) => prev.map((b) => (b.id === bill.id ? { ...b, status: bill.status } : b)));
        Alert.alert('Erro ao atualizar', e.message);
        return false;
      }
    });
    fila.set(bill.id, vez);
    await vez;
    // Só o último toque da fila recarrega: um load no meio traria um status intermediário.
    if (fila.get(bill.id) !== vez) return;
    fila.delete(bill.id);
    load();
  }

  async function acionarConta(bill: Bill) {
    if (estadoConta[bill.id] === 'enviando') return;
    const pagando = bill.status !== 'paid';
    if (timersConfirmacao.current[bill.id]) clearTimeout(timersConfirmacao.current[bill.id]);
    if (!isDemoMode) setEstadoConta((prev) => ({ ...prev, [bill.id]: 'enviando' }));
    await toggleStatus(bill);
    if (pagando) {
      setEstadoConta((prev) => ({ ...prev, [bill.id]: 'confirmado' }));
      timersConfirmacao.current[bill.id] = setTimeout(() => {
        setEstadoConta((prev) => ({ ...prev, [bill.id]: undefined }));
        delete timersConfirmacao.current[bill.id];
      }, TEMPO?.recibo ?? 240);
    } else {
      setEstadoConta((prev) => ({ ...prev, [bill.id]: undefined }));
    }
  }

  /* O nome e a confirmação deixam claro que a ação exclui este boleto. */
  function handleDeleteSelectedBill(conta: Bill | null) {
    if (!conta) return;
    setDeleteTarget(conta);
  }

  async function excluirConta(selectedBill: Bill) {
    if (isDemoMode) {
      setBills((prev) => prev.filter((b) => b.id !== selectedBill.id));
      hapticDelete();
      triggerToast('Boleto excluído');
      return;
    }

    try {
      await deleteBill(selectedBill.id);
      // load() só resincroniza lembretes de contas que ainda existem — a excluída precisa ser cancelada à parte.
      cancelBillReminders(selectedBill.id).catch(() => {});
      hapticDelete();
      triggerToast('Boleto excluído');
      load();
    } catch (e: any) {
      Alert.alert('Erro ao excluir', e.message);
    }
  }

  function statusInfo(bill: Bill): { text: string; style: object } {
    if (bill.status === 'paid') return { text: 'paga', style: styles.pillOk };
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const diffDays = Math.round((new Date(bill.due_date + 'T00:00:00').getTime() - today.getTime()) / 86400000);
    if (diffDays < 0) return { text: 'atrasada', style: styles.pillLate };
    if (diffDays === 0) return { text: 'vence hoje', style: styles.pillWarn };
    return { text: `vence em ${diffDays}d`, style: styles.pillWarn };
  }

  // Só a carteira ativa — "Total" mantém tudo. Mesmo filtro usado em index.tsx, lancamentos.tsx e graficos.tsx.
  const walletBills = useMemo(
    () => (activeWalletId === 'total' ? bills : bills.filter((b) => b.wallet_id === activeWalletId)),
    [activeWalletId, bills]
  );

  // Contas cujo VENCIMENTO cai no mês selecionado — cada boleto pertence ao mês em que vence, não em que foi criado.
  const monthBills = useMemo(
    () => walletBills
      .filter((b) => isSameMonth(b.due_date, selectedYear, selectedMonth))
      .sort((a, b) => {
        const atrasada = (bill: Bill) => bill.status !== 'paid' && bill.due_date < todayISO();
        const ordemAtraso = Number(atrasada(b)) - Number(atrasada(a));
        if (ordemAtraso !== 0) return ordemAtraso;
        return a.due_date.localeCompare(b.due_date);
      }),
    [selectedMonth, selectedYear, walletBills]
  );
  /* Uma passada só, em vez de filter + reduce encadeados: a lista já é
     percorrida por inteiro nas duas versões, mas a anterior alocava um array
     intermediário a cada render só pra somar. */
  const openTotal = useMemo(
    () => monthBills.reduce((s, b) => (b.status !== 'paid' ? s + Number(b.amount) : s), 0),
    [monthBills]
  );

  const reguas = useReguas();
  /* Web larga: mouse, não dedo. "Toque" vira "clique", e a lista vazia ganha
     a ação ali mesmo em vez de mandar procurar o "+" no canto. */
  const webLarga = useWebLarga();

  /* Web com barra lateral: o mês vai para a faixa do topo, e o total em aberto
     vai junto quando a janela é larga. */
  const cabecalhoLateral = useColunaLateral() > 0;
  const totalNoCabecalho = cabecalhoLateral && webLarga;
  const totalEmAberto = (
    <View style={styles.subtitleRow}>
      <PrivacyValue>
        <Text style={styles.subtitle}>{formatBRL(openTotal)}</Text>
      </PrivacyValue>
      <Text style={styles.subtitle}> em aberto neste mês</Text>
    </View>
  );
  const seletorDeMes = (
    <MonthSelector
      fixo
      noCabecalho={cabecalhoLateral}
      year={selectedYear}
      month={selectedMonth}
      onChange={(y, m) => {
        setSelectedYear(y);
        setSelectedMonth(m);
      }}
    />
  );

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <ScreenHeader
        coluna={colunaLista}
        eyebrow="Pagamentos"
        title="Contas a pagar"
        mes={cabecalhoLateral ? seletorDeMes : undefined}
        complemento={totalNoCabecalho ? totalEmAberto : undefined}
        right={
          <>
            <BotaoPrivacidade onAviso={triggerToast} />
            <WalletPill />
            {Platform.OS === 'web' && (
              <HeaderAction destaque icon="add" label={webLarga ? "Boleto" : undefined} accessibilityLabel="Nova conta a pagar" onPress={openNewModal} />
            )}
          </>
        }
      />
      <FaixaOffline estilo={[reguas.lista, { marginTop: spacing.sm }]} />

      {/* Resumo e seletor de mês ficam ABAIXO da borda do cabeçalho, não
          dentro dele — mesmo arranjo de Crédito, que é o padrão das telas. */}
      {!totalNoCabecalho && <View style={[styles.filtrosWrap, reguas.lista]}>
        {totalEmAberto}

        {!cabecalhoLateral && seletorDeMes}
      </View>}

      <TransicaoMes ano={selectedYear} mes={selectedMonth} style={{ flex: 1 }}>
      {loading ? (
        <EsqueletoRecarga variante="lista" estilo={reguas.lista} />
      ) : (
        <FlatList onScroll={fabRolagem.onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={!reguas.ativa}
          data={monthBills}
          keyExtractor={(b) => b.id}
          initialNumToRender={12}
          maxToRenderPerBatch={12}
          windowSize={7}
          contentContainerStyle={[styles.listContent, reguas.lista, { paddingBottom: Platform.OS === 'web' ? paddingConteudo : paddingConteudoComFab }]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={theme.ink} />}
          ListEmptyComponent={webLarga ? (
            <View style={styles.vazioLargo}>
              <Text style={styles.emptyText}>Nenhuma conta vencendo neste mês.</Text>
              <AppPressable
                onPress={openNewModal}
                accessibilityRole="button"
                scaleOnPress={false}
                style={({ hovered }) => [styles.vazioBotao, hovered && styles.vazioBotaoHover]}
              >
                <IconeGrana nome="novo" tamanho={18} cor={theme.ink} />
                <Text style={styles.vazioBotaoTexto}>Registrar conta</Text>
              </AppPressable>
            </View>
          ) : <Text style={styles.emptyText}>Nenhuma conta vencendo neste mês. Toque no botão "+" para registrar.</Text>}
          renderItem={({ item, index }) => {
            const info = statusInfo(item);
            const microEstado = estadoConta[item.id];
            return (
              <EntradaUI tipo="conta" indice={index}>
                <CardConta
                  webLarga={webLarga}
                  ocupado={microEstado === 'enviando'}
                  onPress={() => void acionarConta(item)}
                  accessibilityHint="Alterna entre paga e em aberto. Para editar ou excluir, use o botão de opções."
                  onLongPress={() => {
                    setSelectedBill(item);
                    setActionSheetOpen(true);
                  }}
                  // O botão de opções é IRMÃO do card pressionável, nunca filho: o
                  // `AppPressable` (com onPress) vira um `<button>` de verdade na web
                  // (react-native-web mapeia accessibilityRole="button" pra a tag
                  // nativa), e um `BotaoOpcoesItem` (também `<button>`) dentro dele
                  // seria `<button><button>...` inválido, o navegador fecha o de fora
                  // antes da hora e o toque quebra de verdade. Em vez de flutuar por
                  // cima com medida copiada à mão, os dois dividem a MESMA fileira
                  // dentro da moldura do card: o texto ocupa o que sobra (`flex:1`) e
                  // o botão ocupa o próprio tamanho, em qualquer largura e escala de fonte.
                  opcoes={
                    <BotaoOpcoesItem
                      accessibilityLabel={`Opções de ${item.description}`}
                      onPress={() => {
                        setSelectedBill(item);
                        setActionSheetOpen(true);
                      }}
                    />
                  }
                  corpo={<>
                    <View style={styles.cardTop}>
                      <View style={{ flexShrink: 1 }}>
                        <View style={styles.cardNameRow}>
                          <Text style={styles.cardName}>{item.description}</Text>
                          {item.recurring && (
                            <IconeGrana nome="repetir" tamanho={12} cor={theme.inkFaint} style={{ marginLeft: spacing.xs }} />
                          )}
                        </View>
                        <Text style={styles.cardCat}>{item.category}</Text>
                      </View>
                      <View style={[styles.pill, styles.pillRow, info.style]}>
                        {microEstado === 'enviando' ? (
                          <ActivityIndicator size={10} color={info.style === styles.pillLate ? theme.paper : theme.inkSoft} />
                        ) : microEstado === 'confirmado' && item.status === 'paid' ? (
                          <IconeGrana nome="ok" tamanho={11} cor={theme.accent2} />
                        ) : null}
                        <Text style={[styles.pillText, info.style === styles.pillLate && styles.pillLateText]}>
                          {microEstado === 'enviando' ? 'salvando…' : info.text}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.cardBottom}>
                      <PrivacyValue>
                        <Text style={styles.cardAmount}>{`R$${formatMoney(Number(item.amount))}`}</Text>
                      </PrivacyValue>
                      <Text style={styles.cardDue} numberOfLines={1}>
                        {`Vence ${formatDateLabel(item.due_date)}`}
                      </Text>
                    </View>
                    <Text style={styles.cardAcao}>{`${webLarga ? 'clique' : 'toque'} para ${item.status === 'paid' ? 'reabrir' : 'pagar'}`}</Text>
                  </>}
                />
              </EntradaUI>
            );
          }}
        />
      )}
      </TransicaoMes>

      {Platform.OS !== 'web' && (
        <Animated.View {...fabRolagem.props} style={[StyleSheet.absoluteFill, fabRolagem.props.style]}>
          <AppPressable
            onLayout={medirFab}
            style={({ hovered }) => [styles.fab, { bottom: tabBarTotal + spacing.md }, hovered && styles.fabHover]}
            onPress={openNewModal}
            tatil="toque"
            acaoNoToque
            accessibilityLabel="Nova conta a pagar"
          >
            <IconeGrana nome="novo" tamanho={24} cor={theme.paper} />
          </AppPressable>
        </Animated.View>
      )}

      {/* Sheet da conta a pagar — mesmo componente das outras telas. */}
      <EstadoIsolado de={formulario}>{(f) => (
      <TransactionSheet
        visible={f.aberto}
        onClose={() => setModalOpen(false)}
        modo="boleto"
        falaOuvida={f.falaOuvida}
        focoNoValor={!!f.falaOuvida}
        acaoSecundaria={f.falaOuvida ? { rotulo: 'Gravar de novo', onPress: () => setModalOpen(false) } : undefined}
        editando={!!f.editandoId}
        salvando={f.salvando}
        carteiras={wallets}
        inicial={{
          type: 'out',
          description: f.desc,
          amount: f.amount,
          category: f.category,
          color: f.catColor,
          occurred_on: f.dueDate,
          recurring: f.recurring,
          installments: 1,
          card_id: null,
          wallet_id: f.vozWalletId ?? bills.find((b) => b.id === f.editandoId)?.wallet_id ?? activeWallet?.id ?? wallets.find((w) => w.is_default)?.id ?? wallets[0]?.id ?? '',
        }}
        onSalvar={(v) => handleSave(v, f.editandoId)}
      />
      )}</EstadoIsolado>

      {/* Item Action Sheet (Editar / Excluir) */}
      <EstadoIsolado de={acoes}>{({ aberta, conta }) => (
      <ItemActionSheet
        visible={aberta}
        title={conta?.description ?? 'Conta a pagar'}
        valor={conta ? formatBRL(Number(conta.amount)) : undefined}
        onClose={() => setActionSheetOpen(false)}
        onEdit={() => {
          if (conta) openEditModal(conta);
        }}
        onDelete={() => handleDeleteSelectedBill(conta)}
      />
      )}</EstadoIsolado>

      <AppDialog
        visible={!!deleteTarget}
        title="Excluir boleto?"
        message={deleteTarget ? mensagemExcluirBoleto(deleteTarget) : ''}
        confirmLabel="Excluir boleto"
        destructive
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => { if (deleteTarget) void excluirConta(deleteTarget); }}
      />

      {/* Toast */}
      <EstadoIsolado de={toast}>{(t) => <Toast {...t} onHide={esconderToast} />}</EstadoIsolado>

    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  subtitle: { color: theme.inkFaint, fontSize: type.apoio, letterSpacing: tracking.rotulo,
  lineHeight: lh(type.apoio, 'corpo'), fontFamily: fonts.light },
  subtitleRow: { flexDirection: 'row', alignItems: 'baseline' },
  /* Bloco do corpo da tela: reproduz o espaçamento que o ScreenHeader dava
     quando o resumo e o seletor de mês moravam dentro dele. */
  filtrosWrap: { paddingHorizontal: screenRhythm.padding, paddingTop: screenRhythm.padding, gap: screenRhythm.gap },
  /* paddingBottom vem do useTabBarInset() no JSX — depende da barra flutuante. */
  listContent: { paddingHorizontal: screenRhythm.padding, paddingTop: screenRhythm.gap, gap: screenRhythm.gap },
  emptyText: { color: theme.inkFaint, fontSize: type.apoio, letterSpacing: tracking.rotulo, textAlign: 'center', marginTop: spacing.xxl, lineHeight: lh(type.apoio, 'corpo'), fontFamily: fonts.light },
  vazioLargo: { alignItems: 'center', gap: spacing.lg },
  vazioBotao: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: touchTarget,
    paddingHorizontal: spacing.lg, borderRadius: radius.md, borderWidth: 1, borderColor: theme.ruleStrong,
  },
  vazioBotaoHover: { backgroundColor: theme.hover },
  vazioBotaoTexto: { color: theme.ink, fontSize: type.corpo, letterSpacing: tracking.corpo, fontFamily: fonts.regular },
  /* Sem marginBottom aqui: o espaço entre itens já vem do `gap` de
     styles.listContent — somar os dois dobraria a distância entre um card e
     o próximo em relação à distância do primeiro card até o filtro acima. */
  card: { flexDirection: 'row', alignItems: 'flex-start', borderWidth: 1, borderColor: theme.rule, borderRadius: radius.lg, padding: spacing.md, gap: spacing.xs },
  /* `minWidth: 0` deixa o texto ceder ao botão de opções, que mora na mesma fileira. */
  /* A margem negativa devolve o texto ao lugar: a onda do toque ganha 8 de folga. */
  cardCorpo: { flex: 1, minWidth: 0, gap: spacing.sm, padding: spacing.sm, margin: -spacing.sm, borderRadius: radius.md },
  /* A moldura inteira acende (CardConta); o corpo fica transparente. */
  cardHover: { backgroundColor: theme.paperRaised, borderColor: theme.ruleStrong },
  cardTransicao: {
    transitionProperty: 'background-color, border-color',
    transitionDuration: `${TEMPO?.menu ?? 150}ms`,
    transitionTimingFunction: UI_OUT_CSS ?? `cubic-bezier(${UI_OUT.join(', ')})`,
  } as object,
  /* Descrição da conta (dado do usuário, pode ser longa) some contra a
     pílula de status sem espaço pra ceder — mesma causa do `cardBottom`
     logo abaixo, só que no bloco de cima do card. */
  cardTop: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', rowGap: 2 },
  cardNameRow: { flexDirection: 'row', alignItems: 'center' },
  cardName: { color: theme.ink, fontSize: type.corpo, letterSpacing: tracking.corpo,
  lineHeight: lh(type.corpo, 'corpo'), fontFamily: fonts.regular },
  cardCat: { color: theme.inkFaint, fontSize: type.legenda, letterSpacing: tracking.pequeno,
  lineHeight: lh(type.legenda, 'apoio'), marginTop: spacing.fio, fontFamily: fonts.light },
  /* `flexWrap` + `flexShrink` na data: valor grande ("R$ 1.340,55") somado à
     data+status ("22 set 2026 · toque para pagar") não cabe numa linha só em
     telas estreitas — sem isso os dois textos se sobrepunham em vez de a
     data quebrar pra linha de baixo. Achado num print da landing que mostrava
     o card real do app. */
  cardBottom: { flexWrap: 'wrap', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', columnGap: spacing.sm },
  cardAmount: { color: theme.ink, fontSize: type.corpo, letterSpacing: tracking.corpo,
  lineHeight: lh(type.corpo, 'valor'), fontVariant: ['tabular-nums'], fontFamily: fonts.regular },
  cardAcao: { color: theme.inkFaint, fontSize: type.legenda, letterSpacing: tracking.pequeno, lineHeight: lh(type.legenda, 'apoio'), fontFamily: fonts.light },
  cardDue: { fontVariant: ['tabular-nums'], color: theme.inkFaint, fontSize: type.legenda, letterSpacing: tracking.pequeno,
  lineHeight: lh(type.legenda, 'apoio'), fontFamily: fonts.light, flex: 1, minWidth: 0, textAlign: 'right' },
  pill: { paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radius.pill },
  pillRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  pillOk: { backgroundColor: theme.rule },
  pillWarn: { borderWidth: 1, borderColor: theme.ruleStrong },
  pillLate: { backgroundColor: theme.ink },
  pillText: { color: theme.inkSoft, fontSize: type.micro, letterSpacing: tracking.pequeno,
  lineHeight: lh(type.micro, 'apoio'), fontFamily: fonts.light },
  // pillLate usa fundo claro (theme.ink) — precisa de texto escuro em vez do
  // pillText claro padrão, senão fica ilegível (claro sobre quase-branco).
  pillLateText: { color: theme.paper},
  /* `bottom` vem do useTabBarInset() no JSX, pra ficar acima da barra
     flutuante — mesma posição do FabButton usado nas outras telas. */
  fab: { position: 'absolute', right: spacing.xl, width: 52, height: 52, borderRadius: 26, backgroundColor: theme.ink, alignItems: 'center', justifyContent: 'center' },
  fabHover: { opacity: 0.85 },
  sheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sheetTitle: { color: theme.ink, fontSize: type.titulo, letterSpacing: tracking.titulo,
  lineHeight: lh(type.titulo, 'titulo'), fontFamily: fonts.regular },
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
});
