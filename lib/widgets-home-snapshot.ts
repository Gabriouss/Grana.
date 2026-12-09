import { calcularSafeToSpend } from './safe-to-spend';
import type { Bill, Goal, Transaction, CreditCard, CreditCardInvoicePayment } from './types';

export type CompromissoDoWidget = {
  id: string;
  description: string;
  amount: number;
  dueDate: string;
  overdue: boolean;
  recurring: boolean;
  /** Já paga. Entra só quando vence no mês atual, como na tela Contas a pagar. */
  paid: boolean;
};

/** O widget mostra poucas linhas; o resto vira "+N contas". O teto só evita
    mandar uma lista longa para o armazenamento cifrado do widget. */
export const LIMITE_COMPROMISSOS = 12;

export type LivreDoWidgetNoDia = {
  dia: string;
  livrePorDia: number;
  saldoHoje: number;
  diasRestantes: number;
};

export type SnapshotWidgetsV1 = {
  version: 1;
  userId: string;
  updatedAt: string;
  privacyHidden: boolean;
  safeToSpend: {
    /** Cota do dia (fixa ao virar o dia). Builds antigos leem só este. */
    livrePorDia: number;
    livreTotal: number;
    diasRestantes: number;
    semSaldo: boolean;
    /** Dia local ("AAAA-MM-DD") em que a conta foi feita. */
    dia: string;
    /** Cota do dia − saídas de hoje; pode ser negativo (Gabriel, 08/12/2026). */
    saldoHoje: number;
    /** A mesma conta para cada dia de hoje até o fim do mês, feita pelo mesmo
        núcleo com os lançamentos de agora. O widget vira o dia sozinho lendo a
        linha do dia, sem refazer conta em Kotlin; dia fora da lista (mês novo)
        pede para abrir o app. */
    porDia: LivreDoWidgetNoDia[];
  };
  /** Mantido para o widget nativo de builds anteriores, que só lê este campo.
      É sempre o primeiro item de `commitments`. */
  nextCommitment: null | CompromissoDoWidget;
  /** Atrasados de qualquer mês e TODAS as contas que vencem no mês atual,
      pagas inclusive (pendentes primeiro). Sem nenhuma das duas, o próximo
      vencimento sozinho. Limitado a
      LIMITE_COMPROMISSOS; `commitmentsCount` diz quantos são ao todo. */
  commitments: CompromissoDoWidget[];
  commitmentsCount: number;
  goal: null | {
    id: string;
    title: string;
    currentAmount: number;
    targetAmount: number;
    progress: number;
    color: string;
    completed: boolean;
  };
};

function dataLocalISO(data: Date): string {
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, '0');
  const dia = String(data.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

function pendentesPorVencimento(bills: Bill[]): Bill[] {
  return bills
    .filter((bill) => bill.status === 'due')
    .slice()
    .sort((a, b) => a.due_date.localeCompare(b.due_date) || a.id.localeCompare(b.id));
}

function paraWidget(bill: Bill, hojeISO: string): CompromissoDoWidget {
  return {
    id: bill.id,
    description: bill.description.trim() || 'Conta',
    amount: Number(bill.amount),
    dueDate: bill.due_date,
    overdue: bill.status === 'due' && bill.due_date < hojeISO,
    recurring: !!bill.recurring,
    paid: bill.status === 'paid',
  };
}

/** Primeiro vencimento pendente. Atrasado continua vindo antes do futuro. */
export function selecionarProximoCompromisso(bills: Bill[], hoje: Date = new Date()): SnapshotWidgetsV1['nextCommitment'] {
  const proximo = pendentesPorVencimento(bills)[0];
  return proximo ? paraWidget(proximo, dataLocalISO(hoje)) : null;
}

/**
 * As contas que o widget lista: as ATRASADAS, de qualquer mês, e TODAS as que
 * vencem no mês atual, pagas inclusive. Pendentes primeiro, por vencimento;
 * as pagas depois, para não tomarem as poucas linhas do widget.
 *
 * As pagas entraram em 24/10/2026. O autor: "widget de contas a pagar não está
 * mostrando todas as contas do mês". A tela Contas a pagar lista o mês inteiro
 * com o estado de cada conta (`monthBills`, app/(app)/contas.tsx); o widget
 * escondia as pagas e, com o mês todo pago, mostrava só o próximo vencimento,
 * do mês seguinte, sob o título "Contas do mês".
 *
 * Pedido do autor em 19/09/2026: "se a gente tem um boleto de agosto atrasado,
 * esse boleto de agosto precisa aparecer junto com os boletos de setembro, e
 * vai aparecer como atrasado mesmo". Até então o widget mostrava UM
 * compromisso, o de vencimento mais antigo, e um único atrasado prendia o
 * widget nele: as contas do mês nunca apareciam.
 *
 * Mês sem conta nenhuma e sem atrasado: o próximo vencimento sozinho, para o
 * widget não dizer "nada pendente" no dia 30 com uma conta vencendo no dia 2.
 */
export function selecionarCompromissosDoMes(
  bills: Bill[],
  hoje: Date = new Date()
): { itens: CompromissoDoWidget[]; total: number } {
  const hojeISO = dataLocalISO(hoje);
  const mesAtual = hojeISO.slice(0, 7);
  const pendentes = pendentesPorVencimento(bills);
  const pendentesDoMes = pendentes.filter((bill) => bill.due_date < hojeISO || bill.due_date.slice(0, 7) === mesAtual);
  const pagasDoMes = bills
    .filter((bill) => bill.status === 'paid' && bill.due_date.slice(0, 7) === mesAtual)
    .sort((a, b) => a.due_date.localeCompare(b.due_date) || a.id.localeCompare(b.id));
  const doMes = [...pendentesDoMes, ...pagasDoMes];
  const escolhidas = doMes.length > 0 ? doMes : pendentes.slice(0, 1);
  return {
    itens: escolhidas.slice(0, LIMITE_COMPROMISSOS).map((bill) => paraWidget(bill, hojeISO)),
    total: escolhidas.length,
  };
}

/**
 * Prioriza o primeiro cofrinho ainda em andamento, na ordem estável recebida
 * de `fetchGoals`. Se todos terminaram, mantém o primeiro como conquista.
 */
export function selecionarCofrinho(goals: Goal[]): SnapshotWidgetsV1['goal'] {
  const escolhido = goals.find((goal) => Number(goal.current_amount) < Number(goal.target_amount)) ?? goals[0];
  if (!escolhido) return null;

  const atual = Math.max(0, Number(escolhido.current_amount));
  const alvo = Math.max(0, Number(escolhido.target_amount));
  const progresso = alvo > 0 ? Math.min(100, Math.max(0, Math.round((atual / alvo) * 100))) : 0;
  const cor = /^#[0-9a-f]{6}$/i.test(escolhido.color) ? escolhido.color : '#7BD8C0';

  return {
    id: escolhido.id,
    title: escolhido.title.trim() || 'Cofrinho',
    currentAmount: atual,
    targetAmount: alvo,
    progress: progresso,
    color: cor,
    completed: alvo > 0 && atual >= alvo,
  };
}

export function montarSnapshotWidgets(input: {
  userId: string;
  transactions: Transaction[];
  bills: Bill[];
  goals: Goal[];
  privacyHidden: boolean;
  cards?: CreditCard[];
  payments?: CreditCardInvoicePayment[];
  /** Sobra do mês anterior confirmada pela pessoa (zero sem confirmação). */
  sobraConfirmada?: number;
  hoje?: Date;
  updatedAt?: string;
}): SnapshotWidgetsV1 {
  const hoje = input.hoje ?? new Date();
  /* Mesma conta da Início (regra 20): só o caixa do mês vigente, sem saldo
     inicial. O widget é sempre a visão "Total". */
  const contexto = { cards: input.cards, payments: input.payments, sobraConfirmada: input.sobraConfirmada };
  const livre = calcularSafeToSpend(input.transactions, input.goals, hoje, contexto);
  const porDia: LivreDoWidgetNoDia[] = [];
  for (let d = 0; d < livre.diasRestantes; d++) {
    const dia = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + d, 12);
    const r = d === 0 ? livre : calcularSafeToSpend(input.transactions, input.goals, dia, contexto);
    porDia.push({ dia: dataLocalISO(dia), livrePorDia: r.livrePorDia, saldoHoje: r.saldoHoje, diasRestantes: r.diasRestantes });
  }
  const compromissos = selecionarCompromissosDoMes(input.bills, hoje);

  return {
    version: 1,
    userId: input.userId,
    updatedAt: input.updatedAt ?? new Date().toISOString(),
    privacyHidden: input.privacyHidden,
    safeToSpend: {
      livrePorDia: livre.livrePorDia,
      livreTotal: livre.livreTotal,
      diasRestantes: livre.diasRestantes,
      semSaldo: livre.semSaldo,
      dia: dataLocalISO(hoje),
      saldoHoje: livre.saldoHoje,
      porDia,
    },
    nextCommitment: selecionarProximoCompromisso(input.bills, hoje),
    commitments: compromissos.itens,
    commitmentsCount: compromissos.total,
    goal: selecionarCofrinho(input.goals),
  };
}
