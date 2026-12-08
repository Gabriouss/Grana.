import { Platform } from 'react-native';
import Constants, { AppOwnership } from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type * as NotificationsModule from 'expo-notifications';
import { obterProximaMensagem } from './notification-messages';
import { pushRemotoAtivo } from './push-state';
import {
  ehIdLembreteHabito,
  ID_HABITO_LEGADO,
  planejarLembretesHabito,
  normalizarHorarioHabito,
} from './notification-schedule';
import { formatMoney } from './format';
import { dataVencimentoFatura as vencimentoDoCiclo } from './faturaCiclo';
import type { Bill, CreditCard } from './types';
import type { EstadoAcesso } from './entitlement-context';
import { calcularAvisoAssinatura, formatarDataAssinatura } from './aviso-assinatura';

const CHANNEL_ID = 'lembretes-contas';

const isNotificationsSupported = Platform.OS !== 'web';

/* `appOwnership === 'expo'` é a única forma confiável de distinguir Expo Go
   de uma build com dev-client — `executionEnvironment` marca os dois como
   `storeClient`, mas só o Expo Go de verdade não tem o módulo nativo de push.
   O campo está com `@deprecated` na tipagem em favor de `executionEnvironment`,
   mas para ESTA distinção não existe substituto: é o único sinal que aponta
   "Expo Go" e não "storeClient" (que também cobre dev-client, que tem o
   módulo). Sem esta checagem, mesmo o `require('expo-notifications')' dentro
   do try/catch abaixo não bloqueia a queda: o pacote importa em cadeia um
   arquivo de efeito colateral (`DevicePushTokenAutoRegistration.fx.js`) que
   registra um listener de push token no carregamento do módulo, e é esse
   listener que lança o aviso de Expo Go sem suporte — de forma assíncrona,
   fora do escopo síncrono do try/catch que o chama. */
const isExpoGo = Constants.appOwnership === AppOwnership.Expo;

/**
 * O carregamento continua adiado para que uma limitação do ambiente de
 * execução nunca derrube a raiz do app. No Android, o Expo Go do SDK 57 não
 * suporta mais o módulo nativo de push nenhum — nem local, só remoto tinha
 * aviso documentado, mas o pacote inteiro carrega um listener que derruba o
 * app ao ser importado (ver `isExpoGo` acima). Fora do Expo Go (dev-client ou
 * build de release) o módulo carrega normalmente, local e remoto incluídos.
 */
let cached: typeof NotificationsModule | null = null;
let tentouCarregar = false;

export function getNotifications(): typeof NotificationsModule | null {
  if (!isNotificationsSupported || isExpoGo) return null;
  if (!tentouCarregar) {
    tentouCarregar = true;
    try {
      cached = require('expo-notifications');
    } catch (e) {
      cached = null;
    }
  }
  return cached;
}

try {
  const Notifications = getNotifications();
  if (Notifications) {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
  }
} catch (e) {
  // Ignora erro em ambientes restritos (Expo Go)
}

let channelReady = false;

async function ensureChannel(): Promise<void> {
  const Notifications = getNotifications();
  if (!Notifications || Platform.OS !== 'android' || channelReady) return;
  try {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Lembretes do Grana.',
      importance: Notifications.AndroidImportance.HIGH,
    });
    channelReady = true;
  } catch (e) {
    // Falha silenciosa se o canal não puder ser criado
  }
}

export async function requestNotificationPermission(): Promise<boolean> {
  const Notifications = getNotifications();
  if (!Notifications) return false;
  try {
    // Android 13 só mostra o pedido de permissão depois que existe um canal.
    await ensureChannel();
    const { status: existing } = await Notifications.getPermissionsAsync();
    if (existing === 'granted') return true;
    const { status } = await Notifications.requestPermissionsAsync();
    return status === 'granted';
  } catch (e) {
    return false;
  }
}

type Etapa = '7d' | '3d' | 'venc' | 'atraso';

/* offsetDias é relativo ao vencimento: negativo = antes, 0 = no dia, positivo
   = depois. Horário fixo às 9h, pra nenhum lembrete disparar de madrugada. */
const ETAPAS: { etapa: Etapa; offsetDias: number; titulo: string; corpo: (b: Bill) => string }[] = [
  { etapa: '7d', offsetDias: -7, titulo: 'Conta vence em 7 dias', corpo: (b) => `${b.description} vence em 7 dias.` },
  { etapa: '3d', offsetDias: -3, titulo: 'Conta vence em 3 dias', corpo: (b) => `${b.description} vence em 3 dias.` },
  { etapa: 'venc', offsetDias: 0, titulo: 'Conta vence hoje', corpo: (b) => `${b.description} vence hoje.` },
  { etapa: 'atraso', offsetDias: 1, titulo: 'Conta atrasada', corpo: (b) => `${b.description} está atrasada.` },
];

function idFor(billId: string, etapa: Etapa): string {
  return `conta-${billId}-${etapa}`;
}

/* ── Desligar os lembretes de contas (item 32, achado do Compass) ─────────
   Desligar no Perfil esperava quatro consultas ao servidor para saber QUAIS
   ids cancelar; sem rede, nada era cancelado e o controle dizia "desligado".
   Agora o desligamento varre a agenda local pelos prefixos determinísticos.
   E um agendamento que já estava em curso (Contas, Crédito, o próprio Perfil)
   não repõe o que foi desligado: cada agendamento confere a geração e a
   preferência antes, e desfaz o que o SDK concluiu depois do desligamento. */
const RE_ID_CONTA = /^conta-.+-(7d|3d|venc|atraso)$/;
let geracaoContas = 0;

async function agendarLembreteDeConta(
  Notifications: typeof NotificationsModule,
  pedido: NotificationsModule.NotificationRequestInput & { identifier: string },
  minha: number,
  aindaVale: () => boolean = () => true
): Promise<boolean> {
  if (minha !== geracaoContas || !aindaVale() || !(await carregarNotifPrefs()).lembretesContasAtivo) return false;
  /* A leitura das preferências também espera: uma ordem mais nova para esta
     conta (paga, excluída, reagendada) pode ter chegado nesse meio-tempo. */
  if (minha !== geracaoContas || !aindaVale()) return false;
  await Notifications.scheduleNotificationAsync(pedido);
  if (minha !== geracaoContas) {
    await Notifications.cancelScheduledNotificationAsync(pedido.identifier).catch(() => {});
    return false;
  }
  return true;
}

/** Cancela todo lembrete local de conta e de fatura, sem consultar o servidor.
    Lança se a agenda não puder ser lida ou algum cancelamento falhar, para a
    tela dar recibo. Devolve quantos foram cancelados. */
export async function desligarLembretesDeContas(): Promise<number> {
  geracaoContas++;
  const Notifications = getNotifications();
  if (!Notifications) return 0;
  const agendadas = await agendadorComPrazo(Notifications.getAllScheduledNotificationsAsync(), 'a lista de agendados');
  const ids = agendadas
    .map((item) => item.identifier)
    .filter((id) => RE_ID_CONTA.test(id) || cartaoDoLembreteDeFatura(id) !== null);
  const falhas = (await Promise.allSettled(
    ids.map((id) => agendadorComPrazo(Notifications.cancelScheduledNotificationAsync(id), 'o cancelamento do lembrete'))
  )).filter((r) => r.status === 'rejected');
  if (falhas.length) throw new Error(`${falhas.length} lembrete(s) de conta não foram cancelados`);
  return ids.length;
}

function dataComHora(iso: string, offsetDias: number): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d + offsetDias, 9, 0, 0, 0);
}

/**
 * Agenda (ou reagenda) os 4 lembretes de uma conta. Usa identificadores
 * determinísticos (`conta-<id>-<etapa>`) em vez dos ids aleatórios que
 * `scheduleNotificationAsync` geraria sozinho — assim cancelar ou substituir
 * um lembrete específico depois não exige guardar nada em banco, só
 * recalcular o mesmo id a partir da conta.
 *
 * Sempre cancela os lembretes antigos antes de agendar de novo: editar o
 * vencimento ou pagar a conta não pode deixar um lembrete velho ativo
 * apontando pra data ou estado errados. Datas que já passaram são puladas.
 */
export function scheduleBillReminders(bill: Bill): Promise<void> {
  const Notifications = getNotifications();
  if (!Notifications) return Promise.resolve();
  const minha = geracaoContas;
  return naFilaDaConta(bill.id, async (aindaVale) => {
    await cancelarIdsDaConta(Notifications, bill.id);
    if (bill.status === 'paid' || !aindaVale()) return;

    const granted = await requestNotificationPermission();
    if (!granted || !aindaVale()) return;

    await ensureChannel();

    const now = new Date();
    for (const { etapa, offsetDias, titulo, corpo } of ETAPAS) {
      const quando = dataComHora(bill.due_date, offsetDias);
      if (quando.getTime() <= now.getTime()) continue;
      try {
        if (!(await agendarLembreteDeConta(Notifications, {
          identifier: idFor(bill.id, etapa),
          content: {
            title: titulo,
            body: corpo(bill),
            data: { billId: bill.id },
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: quando,
            channelId: CHANNEL_ID,
          },
        }, minha, aindaVale))) return;
      } catch (e) {
        // Ignora erro se agendamento local falhar
      }
    }
  });
}

/**
 * Cancela os 4 lembretes da conta. Cancela JÁ e de novo na vez da fila: o
 * primeiro tira o aviso mesmo que um agendamento anterior esteja parado num
 * pedido de permissão; o segundo tira o que esse agendamento ainda concluir.
 */
export function cancelBillReminders(billId: string): Promise<void> {
  const Notifications = getNotifications();
  if (!Notifications) return Promise.resolve();
  const imediato = cancelarIdsDaConta(Notifications, billId);
  const naVez = naFilaDaConta(billId, () => cancelarIdsDaConta(Notifications, billId));
  return Promise.all([imediato, naVez]).then(() => {});
}

const ETAPAS_DA_CONTA: Etapa[] = ['7d', '3d', 'venc', 'atraso'];

async function cancelarIdsDaConta(Notifications: typeof NotificationsModule, billId: string): Promise<void> {
  await Promise.all(
    ETAPAS_DA_CONTA.map((etapa) => Notifications.cancelScheduledNotificationAsync(idFor(billId, etapa)).catch(() => {}))
  );
}

/* ── Uma ordem por vez em cada conta (feedback do Gabriel, 08/12/2026) ──────
   Pagar quatro contas em dois segundos na tela Contas dispara quatro `load()`.
   A primeira carga ainda vê as outras três em aberto e começa a reagendá-las;
   a carga seguinte, já com a conta paga, cancelava no meio desse caminho, e o
   agendamento velho terminava DEPOIS do cancelamento. Os lembretes de "vence
   hoje" e "atrasada" de contas pagas em 04/12 tocaram em 07/12 e 08/12.
   Agora cada conta tem uma fila: a ordem mais nova roda depois da anterior, e
   a anterior desiste assim que existe uma mais nova (`aindaVale`). O estado
   final é sempre o da última ordem dada para a conta. */
const filaDaConta = new Map<string, { versao: number; fim: Promise<void> }>();

function naFilaDaConta(billId: string, tarefa: (aindaVale: () => boolean) => Promise<void>): Promise<void> {
  const anterior = filaDaConta.get(billId);
  const versao = (anterior?.versao ?? 0) + 1;
  const aindaVale = () => filaDaConta.get(billId)?.versao === versao;
  const fim = (anterior?.fim ?? Promise.resolve())
    .catch(() => {})
    .then(() => (aindaVale() ? tarefa(aindaVale) : undefined));
  const registro = { versao, fim };
  filaDaConta.set(billId, registro);
  const limpar = () => { if (filaDaConta.get(billId) === registro) filaDaConta.delete(billId); };
  fim.then(limpar, limpar);
  return fim;
}

/**
 * Acerta a agenda local com a lista de contas, fora da tela Contas: conta paga
 * perde os lembretes, conta em aberto volta a tê-los (só se a permissão já foi
 * dada; abrir o app não pede permissão) e, se a lista veio do servidor, some o
 * lembrete de conta que não existe mais. Cobre a conta paga na web, em outro
 * aparelho ou por um caminho que não passou pela tela Contas.
 */
export async function reconciliarLembretesDeContas(
  bills: Bill[],
  opcoes: { listaDoServidor: boolean }
): Promise<{ cancelados: number }> {
  const Notifications = getNotifications();
  if (!Notifications) return { cancelados: 0 };
  const ativo = (await carregarNotifPrefs()).lembretesContasAtivo;
  const emAberto = new Set(bills.filter((b) => b.status !== 'paid').map((b) => b.id));
  const conhecidas = new Set(bills.map((b) => b.id));
  const contasParaCancelar = new Set<string>();
  try {
    for (const { identifier } of await Notifications.getAllScheduledNotificationsAsync()) {
      const billId = contaDoLembrete(identifier);
      if (!billId) continue;
      if (!ativo) { contasParaCancelar.add(billId); continue; }
      if (emAberto.has(billId)) continue;
      // Paga: sempre. Ausente da lista: só se a lista veio do servidor (cache pode estar velho).
      if (conhecidas.has(billId) || opcoes.listaDoServidor) contasParaCancelar.add(billId);
    }
  } catch (erro) {
    /* Agenda ilegível: cancela pelos ids da lista, sem varrer. */
    console.error('[notificacoes] não consegui listar os lembretes agendados', erro);
    for (const b of bills) if (b.status === 'paid' || !ativo) contasParaCancelar.add(b.id);
  }
  await Promise.all([...contasParaCancelar].map((id) => cancelBillReminders(id)));

  /* Reagendar só com a lista do servidor: a lista guardada no disco pode
     ainda mostrar em aberto uma conta já paga na web. */
  if (ativo && emAberto.size && opcoes.listaDoServidor) {
    let permitido = false;
    try {
      permitido = (await Notifications.getPermissionsAsync()).status === 'granted';
    } catch {
      permitido = false;
    }
    if (permitido) {
      await Promise.all(bills.filter((b) => emAberto.has(b.id)).map((b) => scheduleBillReminders(b).catch(() => {})));
    }
  }
  return { cancelados: contasParaCancelar.size };
}

/** O id da conta dentro do identificador do lembrete, ou null se não é lembrete de conta. */
export function contaDoLembrete(identificador: string): string | null {
  return /^conta-(.+)-(7d|3d|venc|atraso)$/.exec(identificador)?.[1] ?? null;
}

/* ---- lembretes de vencimento de fatura de cartão ---- */

type EtapaFatura = '3d' | 'venc' | 'atraso';

const ETAPAS_FATURA: { etapa: EtapaFatura; offsetDias: number; titulo: string }[] = [
  { etapa: '3d', offsetDias: -3, titulo: 'Fatura vence em 3 dias' },
  { etapa: 'venc', offsetDias: 0, titulo: 'Fatura vence hoje' },
  { etapa: 'atraso', offsetDias: 1, titulo: 'Fatura atrasada' },
];

function idForFatura(cardId: string, year: number, month: number, etapa: EtapaFatura): string {
  return `fatura-${cardId}-${year}-${month}-${etapa}`;
}

/**
 * O vencimento vem de `lib/faturaCiclo.ts`, a mesma conta da tela Crédito, às
 * 9h. Até 24/09/2026 este arquivo tinha a própria cópia, sem o limite de fim
 * de mês: com vencimento no dia 31, a fatura de setembro "vencia" em 1º de
 * outubro, e os três lembretes saíam um dia atrasados (o de atraso, dois).
 */
function dataVencimentoFatura(card: CreditCard, year: number, month: number): Date {
  const dia = vencimentoDoCiclo(year, month, card.due_day, card.closing_day);
  return new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), 9, 0, 0, 0);
}

export async function scheduleCardInvoiceReminders(
  card: CreditCard,
  year: number,
  month: number,
  amount: number
): Promise<void> {
  const Notifications = getNotifications();
  if (!Notifications) return;
  const minha = geracaoContas;
  await cancelCardInvoiceReminders(card.id, year, month);
  if (amount <= 0) return;

  const granted = await requestNotificationPermission();
  if (!granted) return;

  await ensureChannel();

  const vencimento = dataVencimentoFatura(card, year, month);
  const now = new Date();
  for (const { etapa, offsetDias, titulo } of ETAPAS_FATURA) {
    const quando = new Date(vencimento);
    quando.setDate(quando.getDate() + offsetDias);
    if (quando.getTime() <= now.getTime()) continue;
    try {
      if (!(await agendarLembreteDeConta(Notifications, {
        identifier: idForFatura(card.id, year, month, etapa),
        content: {
          title: titulo,
          body: `Fatura do ${card.name}.`,
          data: { cardId: card.id },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: quando,
          channelId: CHANNEL_ID,
        },
      }, minha))) return;
    } catch (e) {
      // Ignora erro se agendamento local falhar
    }
  }
}

export async function cancelCardInvoiceReminders(cardId: string, year: number, month: number): Promise<void> {
  const Notifications = getNotifications();
  if (!Notifications) return;
  const etapas: EtapaFatura[] = ['3d', 'venc', 'atraso'];
  await Promise.all(
    etapas.map((etapa) =>
      Notifications!.cancelScheduledNotificationAsync(idForFatura(cardId, year, month, etapa)).catch((erro) => {
        console.error('[notificacoes] não consegui cancelar lembrete de fatura', { cardId, year, month, etapa, erro });
      })
    )
  );
}

/* ── Lembretes de cartão que não existe mais ─────────────────────────────

   Achado C1-b do Sentinel (26/09/2026): excluir o cartão não cancelava os
   lembretes dele, e a reconciliação da tela Crédito só percorre os cartões
   que ainda existem. No aparelho ficaram 6 lembretes de cartões apagados
   enquanto a Início dizia "Nenhum cartão cadastrado". Cartão apagado em outro
   aparelho, na web ou direto no banco cai no mesmo buraco; por isso a
   reconciliação varre TUDO o que está agendado com o prefixo de fatura. */
const RE_ID_FATURA = /^fatura-(.+)-(\d{4})-(\d{1,2})-(3d|venc|atraso)$/;

/** O id do cartão dentro do identificador do lembrete (o cartão é uuid, com hífens). */
export function cartaoDoLembreteDeFatura(identificador: string): string | null {
  return RE_ID_FATURA.exec(identificador)?.[1] ?? null;
}

async function cancelarLembretesDeFaturaQueNao(manter: (cardId: string) => boolean): Promise<number> {
  const Notifications = getNotifications();
  if (!Notifications) return 0;
  let agendadas: NotificationsModule.NotificationRequest[];
  try {
    agendadas = await Notifications.getAllScheduledNotificationsAsync();
  } catch (erro) {
    console.error('[notificacoes] não consegui listar os lembretes agendados', erro);
    return 0;
  }
  const ids = agendadas
    .map((item) => item.identifier)
    .filter((id) => {
      const cardId = cartaoDoLembreteDeFatura(id);
      return cardId !== null && !manter(cardId);
    });
  await Promise.all(
    ids.map((id) =>
      Notifications.cancelScheduledNotificationAsync(id).catch((erro) => {
        console.error('[notificacoes] não consegui cancelar lembrete de fatura', { id, erro });
      })
    )
  );
  return ids.length;
}

/** Todos os lembretes de fatura deste cartão, de qualquer mês. Chamar ao excluir o cartão. */
export function cancelarLembretesDoCartao(cardId: string): Promise<number> {
  return cancelarLembretesDeFaturaQueNao((id) => id !== cardId);
}

/** Cancela todo lembrete de fatura cujo cartão não está em `idsExistentes`. */
export function cancelarLembretesDeCartoesRemovidos(idsExistentes: string[]): Promise<number> {
  const existentes = new Set(idsExistentes);
  return cancelarLembretesDeFaturaQueNao((id) => existentes.has(id));
}

/* ---- alerta de %-do-limite do cartão ---- */

/**
 * Notificação IMEDIATA — diferente de todos os lembretes acima (sempre
 * agendados por DATA futura), esta é orientada a EVENTO: dispara na hora em
 * que `checarLimiteCartao` (lib/creditLimitAlert.ts) detecta que um cartão
 * acabou de cruzar um degrau de 50/70/90/100% do limite, chamada de dentro
 * de `addTransaction` (lib/data.ts) logo depois de salvar um gasto no
 * crédito — só cobre lançamento feito PELO APP, de propósito (decisão do
 * autor: nada de notificação de limite pra gasto que entra pelo WhatsApp).
 *
 * `trigger: { seconds: 1, channelId }`, não `trigger: null`: o disparo
 * imediato "puro" do expo-notifications não aceita `channelId` junto (só os
 * gatilhos por tempo aceitam), e sem canal explícito o Android pode não
 * mostrar a notificação com a importância HIGH que `ensureChannel` configura.
 * Um segundo de atraso é imperceptível e continua sendo "na hora" pro que a
 * pessoa pediu — só não é usa o caminho sem canal, que arrisca não aparecer.
 */
export async function notifyCreditLimitThreshold(card: CreditCard, threshold: number, spent: number): Promise<void> {
  const Notifications = getNotifications();
  if (!Notifications) return;

  const granted = await requestNotificationPermission();
  if (!granted) return;

  await ensureChannel();

  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        /* Só a porcentagem, nunca o valor em R$: o corpo da notificação
           aparece na tela de bloqueio por padrão, sem exigir desbloqueio —
           "R$ 450 de R$ 1.000 gastos" ficava visível pra qualquer um que
           olhasse o aparelho de relance. A porcentagem já avisa sem expor
           quanto a pessoa gasta ou qual é o limite do cartão. */
        title: `${card.name} chegou a ${threshold}% do limite`,
        body: 'Fique de olho pra não estourar a fatura deste mês.',
        data: { cardId: card.id, threshold },
      },
      trigger: { seconds: 1, channelId: CHANNEL_ID } as any,
    });
  } catch (e) {
    // Ignora erro se a notificação local falhar
  }
}

/* ---- preferências de notificação ---- */

export type NotifPrefs = {
  lembreteDiarioAtivo: boolean;
  horario: { hour: number; minute: number };
  lembretesContasAtivo: boolean;
  /** Janela extra às 12h, dias úteis — horário fixo, não guardado aqui
      (ver docs/superpowers/specs/2026-09-05-janelas-notificacao-design.md). */
  almocoAtivo: boolean;
};

const PREFS_PADRAO: NotifPrefs = {
  lembreteDiarioAtivo: true,
  horario: { hour: 20, minute: 30 },
  lembretesContasAtivo: true,
  almocoAtivo: true,
};

/** Horário fixo da janela de almoço — não configurável, mesmo espírito dos
    lembretes de conta (fixos às 9h, sem escolha do usuário). */
const HORARIO_ALMOCO = { hour: 12, minute: 0 } as const;

const CHAVE_PREFS = '@grana_notif_prefs';

export async function carregarNotifPrefs(): Promise<NotifPrefs> {
  try {
    const raw = await AsyncStorage.getItem(CHAVE_PREFS);
    if (!raw) return PREFS_PADRAO;
    const prefs = JSON.parse(raw);
    return { ...PREFS_PADRAO, ...prefs, horario: normalizarHorarioHabito(prefs?.horario) };
  } catch {
    return PREFS_PADRAO;
  }
}

export async function salvarNotifPrefs(prefs: NotifPrefs): Promise<void> {
  await AsyncStorage.setItem(CHAVE_PREFS, JSON.stringify({ ...prefs, horario: normalizarHorarioHabito(prefs.horario) }));
}

/* ---- lembrete diário de hábito ---- */

const CHAVE_HORARIO_HABITO = '@grana_habit_schedule_time';
let filaHabito: Promise<void> = Promise.resolve();

/* Prazo de cada chamada do agendador do SDK dentro da fila do hábito (item 31,
   achado S6 do Sentinel). Uma consulta ou um agendamento pendurado segurava a
   fila, e com ela o cancelamento que a sincronização do push espera. Estourado,
   vale o mesmo caminho de uma chamada que falhou. */
const PRAZO_AGENDADOR_MS = 8_000;
function agendadorComPrazo<T>(trabalho: Promise<T>, oQue: string): Promise<T> {
  let corte: ReturnType<typeof setTimeout> | undefined;
  trabalho.catch(() => {});
  const estouro = new Promise<never>((_, rejeitar) => {
    corte = setTimeout(() => {
      console.warn(`[notificacoes] ${oQue} não respondeu no prazo`);
      rejeitar(new Error(`${oQue} não respondeu no prazo`));
    }, PRAZO_AGENDADOR_MS);
  });
  return Promise.race([trabalho, estouro]).finally(() => clearTimeout(corte));
}

function enfileirarHabito(operacao: () => Promise<void>): Promise<void> {
  const proxima = filaHabito.then(operacao, operacao);
  filaHabito = proxima.catch(() => {});
  return proxima;
}

type HabitoAgendado = { id: string; data: Record<string, unknown> | undefined };

async function habitoAgendados(Notifications: typeof NotificationsModule): Promise<HabitoAgendado[]> {
  try {
    const agendadas = await agendadorComPrazo(Notifications.getAllScheduledNotificationsAsync(), 'a lista de agendados');
    return agendadas
      .filter((item) => ehIdLembreteHabito(item.identifier))
      .map((item) => ({ id: item.identifier, data: item.content?.data as Record<string, unknown> | undefined }));
  } catch {
    return [];
  }
}

async function idsHabitoAgendados(Notifications: typeof NotificationsModule): Promise<string[]> {
  return (await habitoAgendados(Notifications)).map((item) => item.id);
}

/**
 * Um lembrete já agendado continua verdadeiro com o estado de agora?
 *
 * A janela tem sete dias à frente e é preservada entre aberturas, para não
 * gastar a rotação do catálogo. Só que duas categorias afirmam estado: a de
 * "uns dias sem registrar" e a que cita o número da sequência. Até 24/09/2026
 * elas ficavam congeladas como foram sorteadas: quem voltava a lançar ainda
 * recebia "faz um tempinho" nos dias seguintes, e a sequência saía com o
 * número velho. As outras categorias não afirmam estado e são mantidas.
 * Lembrete agendado antes desta versão não guarda o estado e é refeito uma vez.
 */
export function lembreteAindaFiel(
  data: Record<string, unknown> | undefined,
  agora: { streak: number; diasInativo: number }
): boolean {
  const categoria = data?.categoria;
  if (typeof categoria !== 'string') return false;
  if (categoria === 'saudade') return agora.diasInativo >= 2;
  if (categoria === 'streak_protecao') return agora.diasInativo < 2 && data?.streak === agora.streak;
  return true;
}

async function cancelarHabitoInterno(
  Notifications: typeof NotificationsModule,
  limparHorario: boolean
): Promise<void> {
  const ids = new Set([ID_HABITO_LEGADO, ...(await idsHabitoAgendados(Notifications))]);
  await Promise.all(
    [...ids].map((id) => agendadorComPrazo(Notifications.cancelScheduledNotificationAsync(id), 'o cancelamento do lembrete').catch(() => {}))
  );
  if (limparHorario) await AsyncStorage.removeItem(CHAVE_HORARIO_HABITO).catch(() => {});
}

/**
 * Mantém sete lembretes diários à frente, cada um com mensagem e id próprios.
 * Ao abrir a Home, preserva o que já estava agendado e só completa a janela;
 * assim a rotação das 48 mensagens não é consumida por sorteios descartados.
 *
 * Se já lançou algo hoje, silencia o lembrete de hoje e agenda direto para
 * amanhã — repetir o pedido no mesmo dia depois que a pessoa já fez o que
 * foi pedido só gera ruído.
 */
export async function scheduleDailyHabitReminder(opts: {
  hour: number;
  minute: number;
  jaLancouHoje: boolean;
  streak: number;
  diasInativo: number;
  /** Default `true` — quem nunca tocou no toggle novo ganha a janela de
      almoço junto, mesmo comportamento "ligado por padrão" do restante. */
  almocoAtivo?: boolean;
}): Promise<void> {
  return enfileirarHabito(async () => {
    const Notifications = getNotifications();
    if (!Notifications) return;

    if (await pushRemotoAtivo()) {
      await cancelarHabitoInterno(Notifications, true);
      return;
    }

    const granted = await requestNotificationPermission();
    if (!granted) return;

    const horario = normalizarHorarioHabito(opts);
    const chaveHorario = `${horario.hour}:${horario.minute}`;
    const horarioAnterior = await AsyncStorage.getItem(CHAVE_HORARIO_HABITO).catch(() => null);
    if (horarioAnterior !== chaveHorario) {
      await cancelarHabitoInterno(Notifications, false);
    }

    const agora = new Date();
    const agendadosAntes = await habitoAgendados(Notifications);
    const planejados = [
      ...planejarLembretesHabito({
        agora, ...horario, jaLancouHoje: opts.jaLancouHoje, janela: 'noite',
      }).map((p) => ({ ...p, janela: 'noite' as const })),
      // `almocoAtivo` por padrão true — só desliga se explicitamente false.
      // O mesmo toggle liga o meio-dia de sábado/domingo (decisão do autor,
      // "Sim", 25/09/2026): é a mesma ideia de lembrete de meio-dia, só que
      // no fim de semana em vez de dia útil — sem opção nova no Perfil.
      ...(opts.almocoAtivo === false ? [] : planejarLembretesHabito({
        agora, hour: HORARIO_ALMOCO.hour, minute: HORARIO_ALMOCO.minute, jaLancouHoje: opts.jaLancouHoje, janela: 'almoco',
      }).map((p) => ({ ...p, janela: 'almoco' as const }))),
      ...(opts.almocoAtivo === false ? [] : planejarLembretesHabito({
        agora, hour: HORARIO_ALMOCO.hour, minute: HORARIO_ALMOCO.minute, jaLancouHoje: opts.jaLancouHoje, janela: 'meio_dia_finde',
      }).map((p) => ({ ...p, janela: 'meio_dia_finde' as const }))),
    ];
    const contextoDoDia = (planejado: (typeof planejados)[number]) => ({
      streak: opts.streak,
      diasInativo: opts.diasInativo + planejado.diasDesdeHoje,
      diaSemana: planejado.quando.getDay(),
    });
    /* Desejado = planejado E ainda verdadeiro; o que deixou de ser verdadeiro
       é cancelado abaixo e sorteado de novo com o estado de agora. */
    const idsDesejados = new Set(
      planejados
        .filter((planejado) => {
          const agendado = agendadosAntes.find((item) => item.id === planejado.id);
          return !!agendado && lembreteAindaFiel(agendado.data, contextoDoDia(planejado));
        })
        .map((planejado) => planejado.id)
    );
    const existentes = agendadosAntes.map((item) => item.id);

    // Remove o id antigo e também o lembrete de hoje quando o lançamento do
    // dia já foi feito; notificações de contas/faturas ficam intocadas.
    // A mesma limpeza cuida de cancelar a janela de almoço quando o toggle
    // é desligado: os ids dela deixam de aparecer em `idsDesejados`.
    await Promise.all(
      existentes
        .filter((id) => !idsDesejados.has(id))
        .map((id) => agendadorComPrazo(Notifications.cancelScheduledNotificationAsync(id), 'o cancelamento do lembrete').catch(() => {}))
    );

    const aindaAgendados = new Set(existentes.filter((id) => idsDesejados.has(id)));
    for (const planejado of planejados) {
      if (aindaAgendados.has(planejado.id)) continue;

      const contexto = contextoDoDia(planejado);
      const mensagem = await obterProximaMensagem(contexto, planejado.janela);

      try {
        await agendadorComPrazo(Notifications.scheduleNotificationAsync({
          identifier: planejado.id,
          content: {
            title: mensagem.titulo,
            body: mensagem.texto.replace('{streak}', String(opts.streak)),
            data: {
              tipo: 'habito-diario',
              mensagemId: mensagem.id,
              janela: planejado.janela,
              /* Lido por `lembreteAindaFiel` no próximo reagendamento. */
              categoria: mensagem.categoria,
              streak: contexto.streak,
            },
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: planejado.quando,
            channelId: CHANNEL_ID,
          },
        }), 'o agendamento do lembrete');
      } catch {
        // A próxima abertura da Home tenta completar a ocorrência que faltou.
      }
    }

    await AsyncStorage.setItem(CHAVE_HORARIO_HABITO, chaveHorario).catch(() => {});
  });
}

export async function cancelDailyHabitReminder(): Promise<void> {
  return enfileirarHabito(async () => {
    const Notifications = getNotifications();
    if (!Notifications) return;
    await cancelarHabitoInterno(Notifications, true);
  });
}


/* ---- prazo da assinatura, isolado dos lembretes financeiros/hábito ---- */
const PREFIXO_ASSINATURA = 'assinatura-';
const chaveVencimentoAvisado = (userId: string) => `grana:assinatura:vencimento-avisado:${userId}`;
let filaAvisosAssinatura = Promise.resolve();
let revisaoAvisosAssinatura = 0;

/**
 * Só uma confirmação do servidor cria/replaneja lembretes. Sem `estado`, apenas
 * descarta avisos de OUTRA conta: a própria agenda sobrevive à abertura offline.
 * userId nulo cancela somente avisos de assinatura, nunca contas/faturas/hábito.
 */
export function sincronizarAvisosAssinatura(userId: string | null, estado?: EstadoAcesso | null, agora = Date.now()): Promise<void> {
  const revisao = ++revisaoAvisosAssinatura;
  filaAvisosAssinatura = filaAvisosAssinatura.then(async () => {
    try {
      const Notifications = getNotifications();
      if (!Notifications) return;
      const agendadas = (await Notifications.getAllScheduledNotificationsAsync()).filter(n => n.identifier.startsWith(PREFIXO_ASSINATURA));
      if (revisao !== revisaoAvisosAssinatura) return;
      const instante = Math.max(agora, Date.now());
      const cancelar = async (n: NotificationsModule.NotificationRequest) => {
        await Notifications.cancelScheduledNotificationAsync(n.identifier);
        const dados = n.content.data;
        // Um vencimento ainda listado no SO foi cancelado, não entregue.
        if (dados?.etapa === 'venceu' && typeof dados.usuarioId === 'string' && typeof dados.prazo === 'string') {
          await AsyncStorage.removeItem(chaveVencimentoAvisado(dados.usuarioId));
        }
      };
      if (estado === undefined) {
        for (const n of agendadas) {
          if (!userId || n.content.data?.usuarioId !== userId) await cancelar(n);
        }
        return;
      }
      const aviso = calcularAvisoAssinatura(estado, instante);
      const prazo = aviso.dataLimite?.toISOString() ?? null;
      const chave = userId ? chaveVencimentoAvisado(userId) : null;
      const jaAvisado = chave ? await AsyncStorage.getItem(chave) : null;
      if (revisao !== revisaoAvisosAssinatura) return;
      const desejadas: { id: string; tipo: string; quando: Date; titulo: string; corpo: string; assinaturaChave: string }[] = [];
      if (userId && prazo) for (const item of aviso.lembretes) {
        const id = `${PREFIXO_ASSINATURA}${userId}-${item.tipo}`;
        const assinaturaChave = `${userId}|${estado?.status}|${prazo}|${item.tipo}`;
        const futuro = item.quando.getTime() > instante;
        // Se já foi entregue, não emite de novo a cada recarga/reabertura.
        const pendente = agendadas.some(n => n.identifier === id && n.content.data?.assinaturaChave === assinaturaChave);
        if (!(futuro && estado?.allowed) && !(item.tipo === 'venceu' && !futuro && estado?.allowed === false && (jaAvisado !== prazo || pendente))) continue;
        const dias = item.tipo.replace('antes-', '');
        desejadas.push({ id, tipo: item.tipo, quando: item.quando, assinaturaChave,
          titulo: item.tipo === 'venceu' ? 'Sua assinatura venceu' : `Sua assinatura termina em ${dias} ${dias === '1' ? 'dia' : 'dias'}`,
          corpo: item.tipo === 'venceu' ? 'Seus dados continuam guardados.'
            : estado?.status === 'past_due' ? `O pagamento não foi confirmado. Atualize a cobrança até ${formatarDataAssinatura(aviso.dataLimite)}.`
              : 'Renove para continuar usando o Grana.' });
      }
      const igual = (n: NotificationsModule.NotificationRequest, d: typeof desejadas[number]) =>
        n.identifier === d.id && n.content.data?.assinaturaChave === d.assinaturaChave
        && n.content.title === d.titulo && n.content.body === d.corpo;
      for (const n of agendadas) {
        if (desejadas.some(d => igual(n, d))) continue;
        await cancelar(n);
      }
      if (!desejadas.length || revisao !== revisaoAvisosAssinatura) return;
      const novas = desejadas.filter(d => !agendadas.some(n => igual(n, d)));
      if (novas.length && !(await requestNotificationPermission())) {
        console.warn('[assinatura] lembretes sem permissão de notificações');
        return;
      }
      for (const d of desejadas) {
        if (revisao !== revisaoAvisosAssinatura) return;
        if (!agendadas.some(n => igual(n, d))) {
          const futura = d.quando.getTime() > Date.now();
          if (!futura && d.tipo !== 'venceu') continue;
          await Notifications.scheduleNotificationAsync({ identifier: d.id,
            content: { title: d.titulo, body: d.corpo, data: { tipo: 'assinatura', etapa: d.tipo, usuarioId: userId, prazo, assinaturaChave: d.assinaturaChave } },
            trigger: futura ? { type: Notifications.SchedulableTriggerInputTypes.DATE, date: d.quando, channelId: CHANNEL_ID }
              : { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 1, channelId: CHANNEL_ID },
          });
        }
        if (d.tipo === 'venceu' && chave) await AsyncStorage.setItem(chave, prazo!);
      }
    } catch {
      // Não muda acesso/cache por causa de uma falha no subsistema de notificações.
      console.warn('[assinatura] não foi possível reconciliar os lembretes locais');
    }
  });
  return filaAvisosAssinatura;
}
