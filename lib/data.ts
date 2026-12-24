import type { EscritaDaConta } from './escrita-da-conta';
import { supabase } from './supabase';
import { atualizarTelaGuardada, comCacheOffline, herdarOrigem, invalidarRespostasAtrasadas, isLikelyNetworkError, lerTela } from './cache-de-tela';
import { idDoUsuarioLocal } from './sessao-offline';

/* Até 26/09/2026 cartões e categorias passavam por uma `referenciaLocal`, um
   SEGUNDO cache (`grana:voz:referencia:*`) por dentro do `comCacheOffline`: em
   falha de rede ela devolvia o disco dela como SUCESSO. O cache de fora então
   apagava a faixa offline e gravava o disco velho por cima do dele. Foi a
   causa raiz do N1 (cartão recém-criado sumindo). Agora o buscador só busca;
   quem serve o disco sem rede, e avisa, é `comCacheOffline`. As escritas
   abaixo mantêm o disco em dia com `atualizarTelaGuardada`. */
import { buscarTodasAsPaginas } from './paginacao';
import { deslocarMes, diasComRegistro, isoLocal, limitesDoMes } from './format';
import { CATEGORIES } from './types';
import { guardarIconeCategoria, sincronizarIconesCategoria } from './categorias-icones';
import { checarLimiteCartao } from './creditLimitAlert';
import { MENSAGEM_CREDITO_SEM_CARTAO, edicaoTiraCartaoDoCredito, exigirCartaoNoCredito, recusarEntradaNoCartao } from './transaction-rules';
import { notificarDadosDosWidgetsAlterados, observarDadosDosWidgets } from './widgets-home-events';
import { marcarLancamentosAlterados, versaoDosLancamentos } from './lancamentos-alterados';
import { entradasPendentesPorCarteira, juntarPendentes } from './fila-pendente';
import { juntarVozPendente } from './voz-pendente-na-lista';
import type { OcorrenciaFaltante } from './recorrencia';
import type {
  Bill,
  BillStatus,
  Budget,
  Category,
  CategoryType,
  CreditCard,
  CreditCardInvoicePayment,
  PaymentMethod,
  Transaction,
  TxType,
  WhatsappLink,
} from './types';

/**
 * Quem é o dono deste aparelho, para carimbar `user_id` no que vai ser
 * gravado.
 *
 * Usava `supabase.auth.getUser()`, que é ida à REDE — ele valida o token no
 * servidor. Sem internet isso falhava e `addTransaction` morria com "Usuário
 * não autenticado" ANTES de tentar gravar qualquer coisa, então o lançamento
 * não chegava nem à fila offline: sumia com um alerta. Visto em vídeo em
 * 11/09/2026, salvando uma saída pela Início em modo avião.
 *
 * O id vem do aparelho. A gravação logo abaixo continua exigindo credencial
 * válida e continua passando pelo RLS — o que muda é que a falha passa a ser
 * a falha REAL (sem rede), que quem chama sabe enfileirar, em vez de uma
 * mentira sobre a sessão.
 */
async function currentUserId(): Promise<string> {
  const id = await idDoUsuarioLocal();
  if (!id) throw new Error('Usuário não autenticado');
  return id;
}

/**
 * Recibo de diagnóstico para `42501 permission denied for function`.
 *
 * Visto em 19/09/2026 no emulador, em `saldos_por_carteira`, cinco dias depois
 * de a corrida de sessão de 14/09 ter sido dada por corrigida. Esse erro quer
 * dizer que a chamada chegou ao banco como `anon`: o supabase-js (2.112.3,
 * `fetchWithAuth`) manda a chave anônima como `Bearer` quando não consegue um
 * token de acesso — sessão ausente, ou renovação que falhou —, e o estado React
 * pode continuar dizendo que há sessão nesse instante. Isso é o MECANISMO
 * possível; a ocorrência foi uma só e não se sabe qual caminho a produziu.
 *
 * Por isso isto registra, sem nenhum token, o que a sessão local dizia no
 * momento da recusa. A próxima ocorrência responde à pergunta.
 */
async function diagnosticarChamadaAnonima(funcao: string): Promise<void> {
  try {
    const { data } = await supabase.auth.getSession();
    const sessao = data.session;
    const expiraEm = sessao?.expires_at ? sessao.expires_at * 1000 : null;
    console.error('[data] 42501: chamada chegou ao banco sem usuário', {
      funcao,
      temSessaoNoCliente: !!sessao,
      temTokenDeAcesso: !!sessao?.access_token,
      tokenVencido: expiraEm === null ? null : expiraEm <= Date.now(),
      segundosAteVencer: expiraEm === null ? null : Math.round((expiraEm - Date.now()) / 1000),
    });
  } catch (erro) {
    console.error('[data] 42501 e nem a sessão local pôde ser lida', funcao, erro);
  }
}

/* ---- transações ---- */

/**
 * `sinceDays`, quando informado, limita a busca a `occurred_on >= hoje -
 * sinceDays`. Sem ele, busca o histórico inteiro — o padrão de que telas com
 * navegação por mês (Início, Lançamentos) dependem. Existe para telas que só
 * precisam de uma janela recente (ex.: Desafios, que calcula streak e score
 * sobre no máximo os últimos 30 dias) evitarem escanear o histórico todo.
 */
async function buscar_fetchTransactions(opts?: { sinceDays?: number }): Promise<Transaction[]> {
  return buscarTodasAsPaginas<Transaction>((de, ate) => {
    let query = supabase
      .from('transactions')
      .select('*')
      .order('occurred_on', { ascending: false })
      .order('created_at', { ascending: false })
      /* Desempate estável: sem ele a paginação pode repetir uma linha e
         perder outra quando data e criação coincidem. */
      .order('id', { ascending: false })
      .range(de, ate);
    if (opts?.sinceDays) {
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - opts.sinceDays);
      query = query.gte('occurred_on', isoLocal(cutoff));
    }
    return query;
  });
}

/**
 * Lançamentos de uma janela de datas, inclusive nas duas pontas.
 *
 * Para telas que mostram um período de cada vez, como Lançamentos, que
 * navega mês a mês e deriva tudo do mês visível. Baixar o histórico inteiro
 * para exibir trinta dias é trabalho jogado fora, e cresce sem teto.
 *
 * ⚠ NÃO alimente `ocorrenciasFaltantes` com o resultado desta função. A
 * geração de recorrência decide o que CRIAR comparando os meses já ocupados
 * de cada série, então um recorte faz todo mês ausente parecer um mês a
 * preencher, e o estrago é lançamento duplicado no extrato de quem usa o app.
 * Para esse caso existe `fetchRecurrenceContext()`, logo abaixo, e o corpus
 * `__tests__/corpus-recorrencia.ts` guarda a armadilha com um caso próprio.
 */
async function buscar_fetchTransactionsDoPeriodo(inicioISO: string, fimISO: string): Promise<Transaction[]> {
  return buscarTodasAsPaginas<Transaction>((de, ate) =>
    supabase
      .from('transactions')
      .select('*')
      .gte('occurred_on', inicioISO)
      .lte('occurred_on', fimISO)
      .order('occurred_on', { ascending: false })
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(de, ate)
  );
}

/**
 * Saldo de cada carteira somado no banco, sem trazer lançamento nenhum.
 *
 * Devolve a variação (entradas menos saídas, ignorando crédito) por carteira,
 * com a chave `null` para o que não tem carteira definida. O saldo inicial
 * NÃO vem daqui: quem soma é `calcularSaldosWallets`, que também conhece a
 * carteira padrão para onde vão os lançamentos sem `wallet_id`.
 *
 * A função SQL `saldos_por_carteira()` foi conferida contra a regra do app
 * sobre os dados reais, usuário a usuário, e bate no centavo.
 */
async function buscar_fetchSaldosPorCarteira(): Promise<{ wallet_id: string | null; delta: number }[]> {
  const { data, error } = await supabase.rpc('saldos_por_carteira');
  if (error) {
    if ((error as { code?: string }).code === '42501') await diagnosticarChamadaAnonima('saldos_por_carteira');
    throw error;
  }
  return (data ?? []).map((linha: { wallet_id: string | null; delta: number | string }) => ({
    wallet_id: linha.wallet_id,
    delta: Number(linha.delta),
  }));
}

/**
 * Total de entradas de caixa por carteira, de todo o período (regra 20,
 * complemento de 24/09/2026): o seletor de carteira mostra isso, não saldo.
 * Aplicada em produção em 25/09 (`20260925000000_entradas_por_carteira.sql`).
 */
async function buscar_fetchEntradasPorCarteira(): Promise<{ wallet_id: string | null; entradas: number }[]> {
  const { data, error } = await supabase.rpc('entradas_por_carteira');
  if (error) {
    if ((error as { code?: string }).code === '42501') await diagnosticarChamadaAnonima('entradas_por_carteira');
    throw error;
  }
  return (data ?? []).map((linha: { wallet_id: string | null; entradas: number | string }) => ({
    wallet_id: linha.wallet_id,
    entradas: Number(linha.entradas),
  }));
}

/**
 * Insere uma linha; com `client_request_id`, repetir não grava de novo.
 *
 * Achado T22 do Sentinel (25/09/2026): três saídas salvas sem rede apareceram
 * duas vezes cada no banco depois da sincronização (confirmado em produção,
 * pares com ~1,5 s de diferença). Duas rodadas da fila liam os mesmos itens e
 * inseriam os dois. Com a chave, o banco (índice único `(user_id,
 * client_request_id)`, migration 20260924230000, aplicada) ignora a repetição:
 * `upsert` com `ignoreDuplicates` vira `INSERT ... ON CONFLICT DO NOTHING` e
 * não devolve linha, e aí a linha que já existe é lida pela chave. Nunca
 * `merge`: um reenvio sobrescreveria uma edição feita no meio-tempo.
 *
 * Sem chave (formulário com rede, APK antigo), é o insert de sempre.
 */
async function inserirIdempotente<T>(tabela: 'transactions' | 'bills', linha: Record<string, unknown>, conta: EscritaDaConta | null = null): Promise<T> {
  const autorizar = <T extends { setHeader(nome: string, valor: string): T }>(q: T) => conta ? conta.autorizar(q) : q;
  const chave = linha.client_request_id;
  if (!chave) {
    const { client_request_id: _semChave, ...semChave } = linha;
    const { data, error } = await autorizar(supabase.from(tabela).insert(semChave).select().single());
    if (error) throw error;
    return data as T;
  }
  const { data, error } = await autorizar(supabase
    .from(tabela)
    .upsert(linha, { onConflict: 'user_id,client_request_id', ignoreDuplicates: true })
    .select());
  if (error) throw error;
  const gravada = (data as T[] | null)?.[0];
  if (gravada) return gravada;
  const existente = await autorizar(supabase
    .from(tabela)
    .select('*')
    .eq('user_id', linha.user_id as string)
    .eq('client_request_id', chave as string)
    .single());
  if (existente.error) throw existente.error;
  return existente.data as T;
}

export async function addTransaction(input: {
  type: TxType;
  description: string;
  amount: number;
  category: string;
  color: string;
  occurred_on: string;
  recurring?: boolean;
  payment_method?: string;
  bank?: string;
  card_id?: string | null;
  installment_current?: number;
  installment_total?: number;
  wallet_id?: string | null;
  /** Chave de idempotência da fila offline (ver `inserirIdempotente`). */
  client_request_id?: string | null;
}, donoEsperado?: string): Promise<Transaction> {
  exigirCartaoNoCredito(input);
  recusarEntradaNoCartao(input);
  const conta = donoEsperado ? await (await import('./escrita-da-conta')).escritaDaConta(donoEsperado) : null;
  const user_id = conta?.userId ?? await currentUserId();
  const data = await inserirIdempotente<Transaction>('transactions', { ...input, user_id }, conta);

  /* Só saída no crédito — sem `await`/sem propagar erro: checarLimiteCartao
     é fire-and-forget de propósito, uma notificação de limite atrasada ou
     perdida não pode fazer o próprio lançamento falhar. Único ponto de
     entrada para os caminhos de tela do app (manual, comprovante, QR, voz e
     CSV). Widget de voz usa RPC atômica e chama a checagem após o commit;
     WhatsApp roda no servidor e não dispara notificação local. */
  if (input.type === 'out' && input.card_id) {
    checarLimiteCartao(input.card_id).catch(() => {});
  }

  marcarLancamentosAlterados();
  invalidarRespostasAtrasadas();
  notificarDadosDosWidgetsAlterados();

  return data;
}

/* ---- cartões de crédito ---- */

async function buscar_fetchCreditCards(): Promise<CreditCard[]> {
  const { data, error } = await supabase
    .from('credit_cards')
    .select('*')
    .order('created_at', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function addCreditCard(input: {
  name: string;
  bank: string;
  color: string;
  last_digits?: string;
  limit_amount: number;
  closing_day: number;
  due_day: number;
  wallet_id?: string | null;
}): Promise<CreditCard> {
  const user_id = await currentUserId();
  const { data, error } = await supabase
    .from('credit_cards')
    .insert({ ...input, user_id })
    .select()
    .single();
  if (error) throw error;
  await atualizarTelaGuardada<CreditCard[]>('cartoes', (lista) => [...lista.filter((c) => c.id !== data.id), data]);
  return data;
}

export async function updateCreditCard(
  id: string,
  input: Partial<Omit<CreditCard, 'id' | 'user_id' | 'created_at'>>
): Promise<CreditCard> {
  const user_id = await currentUserId();
  const { data, error } = await supabase
    .from('credit_cards')
    .update(input)
    .eq('id', id)
    .eq('user_id', user_id)
    .select()
    .single();
  if (error) throw error;
  await atualizarTelaGuardada<CreditCard[]>('cartoes', (lista) => lista.map((c) => (c.id === id ? data : c)));
  return data;
}

export async function deleteCreditCard(id: string): Promise<void> {
  const user_id = await currentUserId();
  const { error } = await supabase.from('credit_cards').delete().eq('id', id).eq('user_id', user_id);
  if (error) throw error;
  marcarLancamentosAlterados();
  invalidarRespostasAtrasadas();
  await atualizarTelaGuardada<CreditCard[]>('cartoes', (lista) => lista.filter((c) => c.id !== id));
}

/* ---- pagamento de fatura de cartão ---- */

async function buscar_fetchCardInvoicePayments(): Promise<CreditCardInvoicePayment[]> {
  /* Uma linha por fatura paga, por cartão, por mês: cresce devagar, mas
     cresce sem teto, então pagina como o resto. */
  return buscarTodasAsPaginas<CreditCardInvoicePayment>((de, ate) =>
    supabase.from('credit_card_invoices').select('*').order('id', { ascending: true }).range(de, ate)
  );
}

/**
 * Paga a fatura de um cartão: lança a saída real na carteira escolhida (como
 * payBill já faz para boletos) e guarda o registro de "paga" para aquele
 * card+ano+mês. payment_method fica de fora (não é 'credit') de propósito —
 * essa saída precisa continuar contando no saldo de caixa e nos totais do
 * mês, diferente da compra original que ela está quitando.
 */
export async function payCardInvoice(input: {
  card: CreditCard;
  year: number;
  month: number;
  amount: number;
  paid_on: string;
  wallet_id: string | null;
}): Promise<CreditCardInvoicePayment> {
  const { data, error } = await supabase
    .rpc('pagar_fatura_cartao', {
      p_card_id: input.card.id,
      p_year: input.year,
      p_month: input.month,
      p_amount: input.amount,
      p_paid_on: input.paid_on,
      p_wallet_id: input.wallet_id,
    });
  if (error) throw error;
  invalidarRespostasAtrasadas();
  notificarDadosDosWidgetsAlterados();
  return data as unknown as CreditCardInvoicePayment;
}

/**
 * Paga o que falta de uma fatura que já tem pagamento — quem pagou antes do
 * fechamento e depois comprou mais. `payCardInvoice` não serve para isso: com
 * a fatura já paga, ele devolve o registro existente sem lançar nada, de
 * propósito, contra toque duplo.
 *
 * O restante vira uma saída própria, com a data e a carteira deste pagamento.
 * `valorJaPago` é o que a tela via: se outro toque já somou, o servidor
 * devolve a fatura sem somar de novo, e quem chama compara o valor devolvido.
 */
export async function payCardInvoiceRemainder(input: {
  invoice: CreditCardInvoicePayment;
  amount: number;
  paid_on: string;
  wallet_id: string | null;
}): Promise<CreditCardInvoicePayment> {
  const { data, error } = await supabase.rpc('pagar_restante_fatura_cartao', {
    p_invoice_id: input.invoice.id,
    p_valor_ja_pago: Number(input.invoice.amount),
    p_amount: input.amount,
    p_paid_on: input.paid_on,
    p_wallet_id: input.wallet_id,
  });
  if (error) throw error;
  invalidarRespostasAtrasadas();
  notificarDadosDosWidgetsAlterados();
  return data as unknown as CreditCardInvoicePayment;
}

/**
 * Desfaz o pagamento de uma fatura: apaga a saída que payCardInvoice lançou,
 * as do restante (payCardInvoiceRemainder) e o próprio registro de "paga"
 * (mesmo raciocínio de reopenBill — sem isso, pagar de novo depois contaria
 * a despesa duas vezes).
 */
export async function reopenCardInvoice(invoice: CreditCardInvoicePayment): Promise<void> {
  const { error } = await supabase.rpc('reabrir_fatura_cartao', { p_invoice_id: invoice.id });
  if (error) throw error;
  invalidarRespostasAtrasadas();
  notificarDadosDosWidgetsAlterados();
}

/* O filtro por user_id é redundante com a RLS — e é de propósito. Se uma
   política for desabilitada por engano no painel do Supabase, estas chamadas
   continuam escopadas ao dono em vez de virarem IDOR na hora. */
export async function updateTransaction(id: string, changes: Partial<Transaction>): Promise<void> {
  if (edicaoTiraCartaoDoCredito(changes)) throw new Error(MENSAGEM_CREDITO_SEM_CARTAO);
  const user_id = await currentUserId();
  const { error } = await supabase.from('transactions').update(changes).eq('id', id).eq('user_id', user_id);
  if (error) throw error;
  marcarLancamentosAlterados();
  invalidarRespostasAtrasadas();
  notificarDadosDosWidgetsAlterados();
}

/** Importação interrompida depois de gravar parte (item 36). Os lotes anteriores já estão no banco; a
    tela mostra quantos e oferece reenviar, que com a mesma chave por linha não duplica. */
export class ImportacaoParcialError extends Error {
  constructor(readonly causa: unknown, readonly inseridos: number, readonly ignorados: number, readonly processados: number, readonly total: number) {
    super(`A importação parou depois de ${processados} de ${total} linhas.`);
    this.name = 'ImportacaoParcialError';
  }
}

export async function addTransactionsBatch(
  inputs: Array<{
    type: TxType;
    description: string;
    amount: number;
    category: string;
    color: string;
    occurred_on: string;
    recurring?: boolean;
    wallet_id?: string | null;
    payment_method?: PaymentMethod;
    card_id?: string | null;
    /** Identificador da transação no arquivo OFX. Ver `ignorarDuplicados`. */
    fitid?: string | null;
  }>,
  /**
   * Quando true, linhas cujo `(user_id, fitid)` já existe são DESCARTADAS em
   * vez de causar erro. É o que faz reimportar um extrato ser seguro: os
   * períodos que os bancos oferecem se sobrepõem, então a segunda importação
   * quase sempre repete parte da primeira.
   *
   * Depende do índice único `transactions_user_fitid_uniq`
   * (supabase/schema.sql), que precisa ser NÃO parcial: `ON CONFLICT` não
   * infere índice parcial sem repetir o predicado, e o PostgREST não emite
   * isso — com índice parcial este upsert falha com erro em vez de ignorar
   * duplicado. Ver o comentário longo na migração.
   */
  ignorarDuplicados = false,
  /** Chamado depois de cada lote, com o total já processado — a tela usa
      isto pra mostrar progresso numa importação de milhares de linhas, que
      agora pode levar alguns segundos em vez de ser instantânea. */
  onProgress?: (processados: number, total: number) => void
): Promise<{ inseridos: number; ignorados: number }> {
  if (inputs.length === 0) return { inseridos: 0, ignorados: 0 };
  // Nenhuma linha entra se alguma for crédito sem cartão: importar metade de uma fatura seria pior.
  inputs.forEach(exigirCartaoNoCredito);
  /* A tela de importação já separa as linhas de entrada no cartão e conta
     quantas ficaram de fora; esta é a guarda da camada de dados. */
  inputs.forEach(recusarEntradaNoCartao);
  const user_id = await currentUserId();
  const rows = inputs.map((item) => ({ ...item, user_id }));

  /* Uma migração de anos de histórico pode chegar a milhares de linhas —
     numa requisição só isso vira um payload grande e um risco de timeout.
     Em lotes sequenciais (nunca em paralelo: a ordem importa para o upsert
     abaixo enxergar, no lote seguinte, o que o lote anterior já gravou) cada
     requisição fica do tamanho que sempre foi. Uma falha de rede no meio do
     caminho perde só o que ainda não foi gravado — os lotes de antes já
     estão no banco, e por isso o dedup de `ignorarDuplicados` (que agora
     também cobre CSV, via chave sintética em gerarFitidSintetico) é o que
     torna seguro simplesmente tentar de novo. */
  const TAMANHO_LOTE = 500;
  let inseridos = 0;
  let ignorados = 0;
  let processados = 0;

  try {
  for (let inicio = 0; inicio < rows.length; inicio += TAMANHO_LOTE) {
    const lote = rows.slice(inicio, inicio + TAMANHO_LOTE);

    if (!ignorarDuplicados) {
      const { error } = await supabase.from('transactions').insert(lote);
      if (error) throw error;
      inseridos += lote.length;
    } else {
      /* `ignoreDuplicates` transforma o upsert num "insert ... on conflict do
         nothing". O `select()` devolve só o que entrou de fato, e a diferença
         para o total enviado é quanto o arquivo repetia. */
      const { data, error } = await supabase
        .from('transactions')
        .upsert(lote, { onConflict: 'user_id,fitid', ignoreDuplicates: true })
        .select('id');
      if (error) throw error;

      const inseridosNoLote = data?.length ?? 0;
      inseridos += inseridosNoLote;
      ignorados += lote.length - inseridosNoLote;
    }

    processados = Math.min(inicio + TAMANHO_LOTE, rows.length);
    onProgress?.(processados, rows.length);
  }
  } catch (erro) {
    // Nada confirmado: o erro de sempre. Com lote anterior gravado, a tela precisa saber o que já entrou.
    if (processados === 0) throw erro;
    throw new ImportacaoParcialError(erro, inseridos, ignorados, processados, rows.length);
  } finally {
    /* Também no lote parcial: o que já entrou tem de aparecer nas listas. */
    if (inseridos > 0) {
      marcarLancamentosAlterados();
      invalidarRespostasAtrasadas();
      notificarDadosDosWidgetsAlterados();
    }
  }
  return { inseridos, ignorados };
}

/**
 * Cria as ocorrências mensais que faltam para as séries recorrentes.
 *
 * Quem decide o que falta é `ocorrenciasFaltantes` em lib/recorrencia.ts —
 * aqui só se escreve. Devolve quantas linhas foram criadas, para a tela saber
 * se precisa recarregar (zero é o caso normal, várias vezes por dia).
 */
export async function criarOcorrenciasRecorrentes(faltantes: OcorrenciaFaltante[]): Promise<number> {
  if (faltantes.length === 0) return 0;
  const user_id = await currentUserId();
  const rows = faltantes.map(({ cabeca, occurred_on }) => ({
    user_id,
    type: cabeca.type,
    description: cabeca.description,
    amount: cabeca.amount,
    category: cabeca.category,
    color: cabeca.color,
    occurred_on,
    /* A ocorrência herda o "· recorrente" na lista, mas não vira cabeça de
       série nova: parent_id aponta pra original, e é isso que impede a
       geração de se multiplicar a cada mês. */
    recurring: true,
    parent_id: cabeca.id,
    payment_method: cabeca.payment_method,
    bank: cabeca.bank,
    card_id: cabeca.card_id,
    wallet_id: cabeca.wallet_id,
  }));
  const { data, error } = await supabase
    .from('transactions')
    .upsert(rows, {
      onConflict: 'user_id,parent_id,occurred_on',
      ignoreDuplicates: true,
    })
    .select('id');
  if (error) throw error;
  const criadas = data?.length ?? 0;
  if (criadas > 0) {
    invalidarRespostasAtrasadas();
    notificarDadosDosWidgetsAlterados();
  }
  return criadas;
}

/**
 * Apaga um lançamento.
 *
 * É um `delete` simples de propósito. Quando a linha apagada é a ocorrência de
 * uma série recorrente, QUEM marca o mês como "apagado de propósito" é o
 * banco, pelo gatilho `pular_mes_ao_apagar_ocorrencia` (migration
 * 20261001130000), na mesma transação do `delete`.
 *
 * Em 01/10/2026 esta função chegou a fazer isso ela mesma, chamando uma RPC
 * depois de apagar. Durou algumas horas: build antiga instalada não tem esse
 * código, então apagar pelo celular não marcava nada, e o celular ainda
 * recriava o que tinha sido apagado pela web. Regra que depende de todo
 * cliente estar atualizado não é regra. Não traga a chamada de volta.
 */
export async function deleteTransaction(id: string): Promise<void> {
  const user_id = await currentUserId();
  const { error } = await supabase.from('transactions').delete().eq('id', id).eq('user_id', user_id);
  if (error) throw error;
  marcarLancamentosAlterados();
  invalidarRespostasAtrasadas();
  notificarDadosDosWidgetsAlterados();
}

/**
 * Encerra uma série recorrente a partir de uma ocorrência: ela e as dos meses
 * seguintes saem, a repetição para, e os meses ANTERIORES ficam como estão.
 *
 * Pedido do autor em 01/10/2026, sobre a assinatura e o investimento que ele
 * tentava apagar: "A intenção é encerrar de vez, os lançamentos passados
 * permanecem". Até aqui o app não tinha como fazer isso a partir do lançamento
 * que a pessoa está vendo. O interruptor da série mora na ORIGEM, o primeiro
 * lançamento, lá no mês em que ela foi criada; desmarcar "repetir" numa
 * ocorrência não encerra nada, e apagar a origem leva todos os meses embora.
 *
 * A ordem dos dois passos é o que protege de uma falha no meio. Primeiro a
 * série para de repetir; depois os lançamentos saem. Se o segundo passo
 * falhar, o lançamento continua na lista e a pessoa repete o gesto. Na ordem
 * inversa, o lançamento sumiria com a série ainda viva, sem ter de onde
 * repetir: ela voltaria a gerar no mês seguinte e ninguém saberia por quê.
 *
 * Devolve quantos lançamentos saíram.
 */
export async function encerrarSerieAPartirDe(
  tx: Pick<Transaction, 'parent_id' | 'occurred_on' | 'installment_total'>
): Promise<number> {
  /* Parcela também usa `parent_id`. Sem esta guarda, "encerrar" numa parcela
     apagaria as parcelas seguintes de uma compra, que é outra operação
     (`deleteInstallmentPurchase`) com outra pergunta. */
  if (!tx.parent_id || (tx.installment_total ?? 1) > 1) {
    throw new Error('Este lançamento não faz parte de uma série que se repete.');
  }
  const user_id = await currentUserId();

  const { error: erroAoParar } = await supabase
    .from('transactions')
    .update({ recurring: false })
    .eq('id', tx.parent_id)
    .eq('user_id', user_id);
  if (erroAoParar) throw erroAoParar;
  /* O UPDATE já mudou o banco. Se o DELETE abaixo falhar, o erro sobe e as
     linhas do fim desta função não rodam: a resposta guardada antes da escrita
     continuaria elegível, com a série ainda "recorrente". */
  invalidarRespostasAtrasadas();

  const { data, error } = await supabase
    .from('transactions')
    .delete()
    .eq('user_id', user_id)
    .eq('parent_id', tx.parent_id)
    .gte('occurred_on', tx.occurred_on)
    .select('id');
  if (error) throw error;
  marcarLancamentosAlterados();
  invalidarRespostasAtrasadas();
  notificarDadosDosWidgetsAlterados();
  return data?.length ?? 0;
}

/**
 * Apaga a compra parcelada INTEIRA, a partir de qualquer uma das parcelas.
 *
 * Até 19/09/2026 só existia apagar parcela por parcela: tirar a "(2/3)" deixava
 * a 1/3 e a 3/3 cobrando nas outras faturas, e desfazer uma compra em 12x
 * pedia doze exclusões, cada uma numa fatura diferente.
 *
 * As duas rotas que criam parcelas (`adicionar_compra_parcelada` e
 * `registrar_operacao_voz`) gravam a primeira com `parent_id` nulo e as demais
 * apontando para ela, então a cabeça é `parent_id ?? id`. O filtro por
 * `installment_total > 1` não é enfeite: assinaturas também usam `parent_id`
 * para ligar as ocorrências à cabeça, e sem ele apagar uma parcela poderia
 * apagar os meses de uma assinatura que compartilhasse a cabeça.
 */
export async function deleteInstallmentPurchase(
  tx: Pick<Transaction, 'id' | 'parent_id' | 'installment_total'>
): Promise<number> {
  if (!tx.installment_total || tx.installment_total <= 1) {
    throw new Error('Este lançamento não é uma compra parcelada.');
  }
  const user_id = await currentUserId();
  const cabeca = tx.parent_id ?? tx.id;
  const { data, error } = await supabase
    .from('transactions')
    .delete()
    .eq('user_id', user_id)
    .gt('installment_total', 1)
    .or(`id.eq.${cabeca},parent_id.eq.${cabeca}`)
    .select('id');
  if (error) throw error;
  marcarLancamentosAlterados();
  invalidarRespostasAtrasadas();
  notificarDadosDosWidgetsAlterados();
  return data?.length ?? 0;
}

/**
 * Lança uma compra parcelada como N saídas mensais, uma por parcela — a
 * primeira na data informada, as demais um mês depois cada. O valor total é
 * dividido em partes iguais (2 casas decimais); a diferença de arredondamento
 * (ex: 100 / 3 = 33,33 repetindo) inteira vai pra última parcela, pra que a
 * soma bata exatamente com o total da compra.
 *
 * As parcelas ficam ligadas via `parent_id`, apontando todas para o id da
 * primeira — dá pra reconhecer o grupo depois sem precisar de uma tabela
 * nova (o campo já existia em `transactions` e não tinha uso ainda).
 */
export async function addInstallmentPurchase(input: {
  description: string;
  totalAmount: number;
  category: string;
  color: string;
  occurred_on: string;
  installments: number;
  /** Compra no cartão (aba Crédito) — se ausente, é uma parcela "solta" (cartão de outra loja, carnê, etc.). */
  payment_method?: string;
  bank?: string;
  card_id?: string | null;
  wallet_id?: string | null;
  /** Chave de idempotência da fila offline (ver `inserirIdempotente`): o
      reenvio da mesma compra parcelada devolve a série já gravada em vez de
      duplicá-la. */
  client_request_id?: string;
}, donoEsperado?: string): Promise<Transaction[]> {
  exigirCartaoNoCredito(input);
  const n = Math.max(2, Math.round(input.installments));
  const conta = donoEsperado ? await (await import('./escrita-da-conta')).escritaDaConta(donoEsperado) : null;
  const pedido = supabase.rpc('adicionar_compra_parcelada', {
    p_description: input.description || 'Compra parcelada',
    p_total_amount: input.totalAmount,
    p_category: input.category,
    p_color: input.color,
    p_occurred_on: input.occurred_on,
    p_installments: n,
    p_payment_method: input.payment_method ?? null,
    p_bank: input.bank ?? null,
    p_card_id: input.card_id ?? null,
    p_wallet_id: input.wallet_id ?? null,
    p_client_request_id: input.client_request_id ?? null,
  });
  const { data, error } = await (conta ? conta.autorizar(pedido) : pedido);
  if (error) throw error;
  const rows = (data ?? []) as Transaction[];

  // Mesmo gatilho de addTransaction — parcelamento não passa por lá (insere
  // direto, ver comentário no topo desta função), então precisa da própria
  // chamada. Só a PRIMEIRA parcela conta pro mês corrente na maioria dos
  // casos (as seguintes caem em meses futuros), mas checarLimiteCartao já
  // soma só o que é deste mês — chamar aqui cobre tanto uma compra à vista
  // quanto o efeito imediato da 1ª parcela.
  if (input.card_id) {
    checarLimiteCartao(input.card_id).catch(() => {});
  }

  marcarLancamentosAlterados();
  invalidarRespostasAtrasadas();
  notificarDadosDosWidgetsAlterados();

  return rows;
}

/* ---- conquistas ---- */

/**
 * Ids das medalhas que a pessoa já conquistou algum dia.
 *
 * As medalhas eram booleanos derivados do estado ATUAL, então podiam ser
 * RETIRADAS: "Hábito Inquebrável" sumia no primeiro dia perdido, "Mês Verde"
 * sumia quando um gasto virava o mês. Guardar o desbloqueio como evento é o
 * que faz conquista ser conquista.
 */
async function buscar_fetchConquistas(): Promise<string[]> {
  const linhas = await buscarTodasAsPaginas<{ badge_id: string }>((de, ate) =>
    supabase.from('user_achievements').select('badge_id').order('badge_id', { ascending: true }).range(de, ate)
  );
  return linhas.map((l) => l.badge_id);
}

/**
 * Grava conquistas novas. Idempotente pela chave primária composta
 * (user_id, badge_id): reavaliar as medalhas a cada carregamento tenta
 * inserir de novo e não duplica nada.
 */
export async function registrarConquistas(badgeIds: string[]): Promise<void> {
  if (badgeIds.length === 0) return;
  const user_id = await currentUserId();
  const { error } = await supabase
    .from('user_achievements')
    .upsert(badgeIds.map((badge_id) => ({ user_id, badge_id })), { onConflict: 'user_id,badge_id', ignoreDuplicates: true });
  if (error) throw error;
}

/* ---- contas a pagar ---- */

async function buscar_fetchBills(opts?: { status?: BillStatus }): Promise<Bill[]> {
  /* Paginado pelo mesmo motivo das transações: conta recorrente gera uma
     linha por mês e cresce sem teto ao longo dos anos. */
  return buscarTodasAsPaginas<Bill>((de, ate) => {
    let query = supabase
      .from('bills')
      .select('*')
      .order('due_date', { ascending: true })
      .order('id', { ascending: true })
      .range(de, ate);
    if (opts?.status) query = query.eq('status', opts.status);
    return query;
  });
}

/** Janela mensal indexável; evita baixar o histórico inteiro em faturas. */
async function buscar_fetchCreditTransactionsForMonth(year: number, month: number): Promise<Transaction[]> {
  const start = new Date(year, month, 1);
  const end = new Date(year, month + 1, 1);
  const iso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-01`;
  const { data, error } = await supabase
    .from('transactions')
    .select('*')
    .gte('occurred_on', iso(start))
    .lt('occurred_on', iso(end))
    .or('payment_method.eq.credit,card_id.not.is.null')
    .order('occurred_on', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data;
}

/**
 * Data da compra original (parcela 1) de cada parcelamento, pelo id dela.
 *
 * Com fechamento 29-31, a parcela k pertence à fatura da COMPRA + (k-1), e a
 * data gravada na parcela não basta (`lib/creditoFaturas.ts`,
 * `cicloDoLancamento`). A compra original costuma estar num mês que a tela
 * não carregou, então vem por esta consulta pequena, só com id e data.
 */
async function buscar_fetchDatasDeCompra(ids: string[]): Promise<Record<string, string>> {
  if (ids.length === 0) return {};
  const { data, error } = await supabase.from('transactions').select('id, occurred_on').in('id', ids);
  if (error) throw error;
  return Object.fromEntries((data ?? []).map((t: { id: string; occurred_on: string }) => [t.id, t.occurred_on]));
}

/**
 * Contexto limitado para catch-up de recorrências: cabeças ativas + filhos
 * dos últimos 24 meses (o mesmo teto aplicado por ocorrenciasFaltantes).
 */
export async function fetchRecurrenceContext(): Promise<Transaction[]> {
  const cutoff = new Date();
  cutoff.setMonth(cutoff.getMonth() - 24);
  const cutoffISO = cutoff.toISOString().slice(0, 10);
  /* As duas consultas paginam: a de filhos cobre 24 meses de recorrências e
     passa de 1000 linhas em quem tem muitas contas fixas. */
  const [heads, children] = await Promise.all([
    buscarTodasAsPaginas<Transaction>((de, ate) =>
      supabase
        .from('transactions')
        .select('*')
        .eq('recurring', true)
        .is('parent_id', null)
        .order('id', { ascending: true })
        .range(de, ate)
    ),
    buscarTodasAsPaginas<Transaction>((de, ate) =>
      supabase
        .from('transactions')
        .select('*')
        .not('parent_id', 'is', null)
        .gte('occurred_on', cutoffISO)
        .order('id', { ascending: true })
        .range(de, ate)
    ),
  ]);
  const byId = new Map<string, Transaction>();
  for (const tx of [...heads, ...children]) byId.set(tx.id, tx);
  return [...byId.values()];
}

export type GamificationHistoricalSummary = {
  transaction_count: number;
  income_count: number;
  expense_count: number;
  income_total: number;
  expense_category_count: number;
  paid_bill_count: number;
};

/** Agregados cumulativos calculados no Postgres, sem baixar toda a vida financeira. */
export async function fetchGamificationHistoricalSummary(): Promise<GamificationHistoricalSummary> {
  const { data, error } = await supabase.rpc('get_gamification_summary').single();
  if (error) throw error;
  const row = data as Record<string, number | string>;
  return {
    transaction_count: Number(row.transaction_count || 0),
    income_count: Number(row.income_count || 0),
    expense_count: Number(row.expense_count || 0),
    income_total: Number(row.income_total || 0),
    expense_category_count: Number(row.expense_category_count || 0),
    paid_bill_count: Number(row.paid_bill_count || 0),
  };
}

export async function addBill(input: {
  description: string;
  amount: number;
  category: string;
  color: string;
  due_date: string;
  recurring?: boolean;
  wallet_id?: string | null;
  /** Chave de idempotência da fila offline (ver `inserirIdempotente`). */
  client_request_id?: string | null;
}, donoEsperado?: string): Promise<Bill> {
  const conta = donoEsperado ? await (await import('./escrita-da-conta')).escritaDaConta(donoEsperado) : null;
  const user_id = conta?.userId ?? await currentUserId();
  const data = await inserirIdempotente<Bill>('bills', { ...input, user_id }, conta);
  invalidarRespostasAtrasadas();
  notificarDadosDosWidgetsAlterados();
  return data;
}

export async function updateBill(id: string, changes: Partial<Bill>): Promise<void> {
  const user_id = await currentUserId();
  const { error } = await supabase.from('bills').update(changes).eq('id', id).eq('user_id', user_id);
  if (error) throw error;
  invalidarRespostasAtrasadas();
  notificarDadosDosWidgetsAlterados();
}

/**
 * Marca a conta como paga e lança a saída correspondente em transactions, na
 * data do pagamento — sem isso, pagar um boleto não refletia no saldo do mês
 * nem nos gráficos até a pessoa lançar a mesma saída de novo à mão. O id da
 * saída criada fica salvo em `paid_transaction_id`, para reopenBill saber
 * exatamente qual desfazer se a conta for reaberta depois.
 */
export async function payBill(bill: Bill, paidOn: string): Promise<Bill> {
  const { data, error } = await supabase.rpc('pagar_conta', {
    p_bill_id: bill.id,
    p_paid_on: paidOn,
  });
  if (error) throw error;
  marcarLancamentosAlterados();
  invalidarRespostasAtrasadas();
  notificarDadosDosWidgetsAlterados();
  /* Conta paga não avisa mais, por qualquer caminho que pagou (tela Contas,
     avisos do banco): sem isto só a próxima carga da tela Contas cancelava. */
  cancelarLembretesDaConta(bill.id);
  return data as unknown as Bill;
}

function cancelarLembretesDaConta(billId: string): void {
  void import('./notifications')
    .then(({ cancelBillReminders }) => cancelBillReminders(billId))
    .catch((erro) => console.error('[contas] lembretes da conta não cancelados', erro));
}

/**
 * Reabre uma conta paga. Se ela tinha uma saída gerada por payBill, apaga
 * essa saída também — reabrir é desfazer o pagamento, e deixá-la no histórico
 * contaria a despesa duas vezes se a conta fosse paga de novo depois.
 */
export async function reopenBill(bill: Bill): Promise<Bill> {
  const { data, error } = await supabase.rpc('reabrir_conta', { p_bill_id: bill.id });
  if (error) throw error;
  marcarLancamentosAlterados();
  invalidarRespostasAtrasadas();
  notificarDadosDosWidgetsAlterados();
  return data as unknown as Bill;
}

export async function deleteBill(id: string): Promise<void> {
  const user_id = await currentUserId();
  const { error } = await supabase.from('bills').delete().eq('id', id).eq('user_id', user_id);
  if (error) throw error;
  invalidarRespostasAtrasadas();
  notificarDadosDosWidgetsAlterados();
  cancelarLembretesDaConta(id);
}

/* ---- orçamento por categoria ---- */

async function buscar_fetchBudgets(): Promise<Budget[]> {
  const { data, error } = await supabase.from('budgets').select('*');
  if (error) throw error;
  return data;
}

export async function upsertBudget(category: string, amount: number, color: string): Promise<void> {
  const user_id = await currentUserId();
  const { error } = await supabase
    .from('budgets')
    .upsert({ user_id, category, amount, color, updated_at: new Date().toISOString() });
  if (error) throw error;
  invalidarRespostasAtrasadas();
}

export async function upsertBudgetsBatch(
  items: Array<{ category: string; amount: number; color: string }>
): Promise<void> {
  if (items.length === 0) return;
  const user_id = await currentUserId();
  const now = new Date().toISOString();
  const rows = items.map((it) => ({
    user_id,
    category: it.category,
    amount: it.amount,
    color: it.color,
    updated_at: now,
  }));
  const { error } = await supabase.from('budgets').upsert(rows);
  if (error) throw error;
  invalidarRespostasAtrasadas();
}

export async function deleteBudget(category: string): Promise<void> {
  const user_id = await currentUserId();
  const { error } = await supabase.from('budgets').delete().eq('user_id', user_id).eq('category', category);
  if (error) throw error;
  invalidarRespostasAtrasadas();
}

/* ---- categorias ----
   lib/types.ts mantém as 8 categorias padrão como constante fixa — é o
   vocabulário que o diagnóstico financeiro e as heurísticas de texto usam por
   baixo, e não muda mesmo que o usuário edite sua cópia. Mas para que dar
   pra EDITAR e EXCLUIR as padrão de verdade (o pedido original), elas
   precisam existir como linhas de banco de verdade, não só como constante —
   por isso são semeadas (is_default = true) na primeira vez que o usuário
   abre o gerenciador de categorias. */

async function buscar_fetchCategories(): Promise<Category[]> {
  const { data, error } = await supabase.from('categories').select('*').order('created_at', { ascending: true });
  if (error) throw error;
  return data;
}

/* O comentário que morava aqui (17/08/2026) dizia que a semeadura rodava uma
   vez só por conta e que a pessoa podia excluir as padrão para sempre. Deixou
   de ser verdade no mesmo dia, quando o corte por `categorias_semeadas` saiu
   (comentário abaixo). Desde então as padrão SEMPRE voltam, e por isso o
   gerenciador não oferece mais excluí-las (CategoryPickerModal, 19/09/2026). */
/**
 * Roda sempre, mesmo para quem já tinha sido semeado antes — sem o antigo
 * corte por `categorias_semeadas`, uma categoria padrão nova adicionada a
 * CATEGORIES (ex: "Investimentos") nunca chegaria em quem já tinha aberto o
 * gerenciador de categorias uma vez. É seguro repetir porque o upsert com
 * `ignoreDuplicates` já não faz nada com as 8 categorias que a pessoa já tem.
 */
export async function seedDefaultCategories(): Promise<void> {
  /* Erro do getUser e erro do upsert eram descartados os dois — a função
     resolvia normalmente mesmo quando as 8 categorias padrão não tinham sido
     gravadas (achado do Codex, 19/09/2026, revisando o código). Sem sessão
     (userErr ausente, mas também sem usuário) continua não sendo erro: não
     há o que semear, e não é falha de ninguém. */
  const { data: userData, error: userErr } = await supabase.auth.getUser();
  if (userErr) throw userErr;
  if (!userData.user) return;

  const user_id = userData.user.id;
  const rows = CATEGORIES.map((c) => ({
    user_id,
    name: c.name,
    color: c.color,
    type: 'both' as const,
    is_default: true,
  }));

  // ignoreDuplicates: se por algum motivo já existir uma categoria com esse
  // nome (ex: criada manualmente antes desta migração), pula em vez de falhar
  // o lote inteiro por causa da constraint unique (user_id, name).
  const { error } = await supabase.from('categories').upsert(rows, { onConflict: 'user_id,name', ignoreDuplicates: true });
  if (error) throw error;
}

/* O ícone da categoria chegou ao app antes de chegar ao banco (21/12/2026).
   Só estes quatro códigos dizem "coluna ou assinatura ainda não existe":
   PGRST204 e 42703 na tabela, PGRST202 e 42883 na função. Neles a gravação se
   repete sem o ícone, que fica no aparelho. Qualquer outro erro continua
   subindo, e nenhum dos quatro chega a gravar nada na primeira tentativa. */
const BANCO_SEM_ICONE = new Set(['PGRST204', '42703', 'PGRST202', '42883']);

export async function addCategory(input: { name: string; color: string; icon?: string | null; type?: CategoryType }): Promise<Category> {
  const user_id = await currentUserId();
  const gravar = (extra: { icon?: string }) => supabase
    .from('categories')
    .insert({ name: input.name, color: input.color, type: input.type ?? 'both', user_id, ...extra })
    .select()
    .single();
  let { data, error } = await gravar(input.icon ? { icon: input.icon } : {});
  if (error && input.icon && BANCO_SEM_ICONE.has(error.code)) ({ data, error } = await gravar({}));
  if (error) throw error;
  const criada: Category = input.icon ? { ...data, icon: input.icon } : data;
  await atualizarTelaGuardada<Category[]>('categorias', (lista) => [...lista.filter((c) => c.id !== criada.id), criada]);
  await guardarIconeCategoria(user_id, criada.id, criada.name, input.icon);
  return criada;
}

/**
 * Renomeia/recolore uma categoria personalizada e propaga a mudança para todo
 * lançamento, conta e orçamento que já usava o nome antigo — sem isso, editar
 * uma categoria deixaria o histórico apontando para um nome que não existe
 * mais em nenhuma lista da interface.
 */
export async function updateCategory(
  id: string,
  oldName: string,
  changes: { name: string; color: string; icon?: string | null }
): Promise<void> {
  const user_id = await currentUserId();
  const gravar = (extra: { p_icon?: string }) => supabase.rpc('atualizar_categoria', {
    p_category_id: id,
    p_old_name: oldName,
    p_new_name: changes.name,
    p_color: changes.color,
    ...extra,
  });
  let { error } = await gravar(changes.icon ? { p_icon: changes.icon } : {});
  if (error && changes.icon && BANCO_SEM_ICONE.has(error.code)) ({ error } = await gravar({}));
  if (error) throw error;
  await atualizarTelaGuardada<Category[]>('categorias', (lista) =>
    lista.map((c) => (c.id === id ? { ...c, name: changes.name, color: changes.color, ...(changes.icon ? { icon: changes.icon } : {}) } : c))
  );
  await guardarIconeCategoria(user_id, id, changes.name, changes.icon, oldName);
}

/**
 * Exclui uma categoria personalizada. Lançamentos, contas e orçamentos que a
 * usavam são reclassificados para "Outros" antes da remoção — a alternativa
 * seria deixar histórico financeiro apontando para uma categoria que não
 * existe mais em lugar nenhum da lista.
 */
export async function deleteCategory(id: string, name: string): Promise<void> {
  const outros = CATEGORIES.find((c) => c.name === 'Outros')!;
  const { error } = await supabase.rpc('excluir_categoria', {
    p_category_id: id,
    p_name: name,
    p_fallback_name: outros.name,
    p_fallback_color: outros.color,
  });
  if (error) throw error;
  await atualizarTelaGuardada<Category[]>('categorias', (lista) => lista.filter((c) => c.id !== id));
}

/* ---- vínculo de WhatsApp ---- */

export async function fetchWhatsappLink(): Promise<WhatsappLink | null> {
  const user_id = await currentUserId();
  const { data, error } = await supabase.from('whatsapp_links').select('*').eq('user_id', user_id).maybeSingle();
  if (error) throw error;
  return data;
}

/**
 * Cria (ou substitui) o pedido de vínculo do usuário com um número de
 * WhatsApp, gerando um código de pareamento de 6 dígitos. A verificação em si
 * acontece do lado de fora do app: a pessoa manda esse código pelo WhatsApp
 * para o número do Grana., e supabase/functions/whatsapp-webhook marca
 * `verified = true` ao reconhecer o código.
 */
/* `phone` é opcional porque na prática ele nunca foi necessário: o webhook
   grava o número de quem mandou a mensagem por cima deste valor. Pedir o
   número antes só criava trabalho e duas formas de falhar — digitar errado, e
   esbarrar no `unique (phone)` com um número que outra conta já usou. Ver
   lib/whatsapp.ts. */
export async function createWhatsappPairing(phone?: string): Promise<WhatsappLink> {
  void phone;
  const { data, error } = await supabase.rpc('criar_pareamento_whatsapp');
  if (error) throw error;
  return data as unknown as WhatsappLink;
}

export async function unlinkWhatsapp(): Promise<void> {
  const user_id = await currentUserId();
  const { error } = await supabase.from('whatsapp_links').delete().eq('user_id', user_id);
  if (error) throw error;
}

/* ---- exclusão de conta (LGPD / Apple / Google Play) ---- */

/**
 * Confirma que quem está pedindo a ação é mesmo o dono da conta, revalidando a
 * senha contra o Supabase.
 *
 * Existe porque excluir a conta é irreversível e apaga todo o histórico
 * financeiro: sem isto, qualquer pessoa com o celular desbloqueado na mão
 * destrói a conta do cliente em dois toques. Ter sessão ativa prova posse do
 * aparelho, não identidade — e para uma ação destas a diferença importa.
 *
 * `signInWithPassword` com o e-mail da sessão atual é a forma suportada de
 * revalidar: se a senha estiver errada devolve erro sem mexer na sessão.
 */
export async function reauthenticate(password: string): Promise<{ ok: boolean; error?: string }> {
  const { data, error: userError } = await supabase.auth.getUser();
  const email = data?.user?.email;
  if (userError || !email) return { ok: false, error: semRespostaDoLogin(userError) ?? 'Sessão expirada. Entre novamente.' };

  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (!error) return { ok: true };
  /* Só a recusa da senha vira "Senha incorreta": sem rede, a frase mandava a
     pessoa procurar erro onde não havia. */
  if (error.code === 'invalid_credentials' || /invalid login credentials/i.test(error.message ?? '')) {
    return { ok: false, error: 'Senha incorreta.' };
  }
  if (error.status === 429) return { ok: false, error: 'Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente de novo.' };
  return { ok: false, error: semRespostaDoLogin(error) ?? 'Não foi possível confirmar sua senha agora. Tente de novo.' };
}

/** O login não respondeu (sem rede ou servidor fora): a frase certa, ou `null`
    quando ele respondeu e recusou. */
function semRespostaDoLogin(erro: { name?: string; status?: number } | null): string | null {
  if (!erro) return null;
  if ((erro.status ?? 0) >= 500) return 'O servidor não respondeu agora. Tente de novo em instantes.';
  if (erro.name === 'AuthRetryableFetchError' || isLikelyNetworkError(erro)) {
    return 'Sem conexão com a internet. Verifique e tente de novo.';
  }
  return null;
}

/**
 * A Edge Function confirma o JWT, exige um login recente e usa privilégio de
 * servidor para remover Storage e a própria linha de `auth.users`. O cliente
 * nunca recebe nem conhece a chave administrativa; em falha, a exceção sobe
 * para a tela em vez de fingir que a conta foi encerrada.
 */
export async function deleteUserAccount(): Promise<{ completo: boolean }> {
  const { data, error } = await supabase.functions.invoke('delete-account', { body: {} });
  if (error) throw error;
  /* O usuário Auth já foi removido no servidor. Encerrar só a sessão local
     evita transformar um logout remoto esperado em erro depois de uma
     exclusão que já terminou com sucesso. */
  await supabase.auth.signOut({ scope: 'local' });
  return { completo: data?.complete === true };
}

/* ── Cache offline ─────────────────────────────────────────────────────────
   Os buscadores acima viraram privados e saem daqui envolvidos: gravam o que
   trouxeram e devolvem o guardado quando a REDE falha. A assinatura não muda,
   então nenhum dos 43 pontos de chamada precisou ser tocado.

   Erro que NÃO é de rede continua estourando — ver o comentário longo em
   `lib/cache-de-tela.ts` sobre a regra 9 do AGENTS.md. */
const fetchTransactionsComCache = comCacheOffline('transacoes', buscar_fetchTransactions, (opts?) => String(opts?.sinceDays ?? 'tudo'));
const fetchTransactionsDoPeriodoComCache = comCacheOffline('transacoes-periodo', buscar_fetchTransactionsDoPeriodo, (inicio, fim) => `${inicio}..${fim}`);

/* Parcela pendente cuja série talvez já esteja no banco: primeiro o histórico no
   disco, depois o banco. A consulta tem prazo próprio, porque só decide uma soma
   de tela e roda depois de a leitura já ter esperado a rede. Sem resposta, a
   série fica sem reconhecer e o pendente aparece. */
const PRAZO_DA_SERIE_MS = 3_000;
async function buscarSeriesPelaChave(chaves: string[]): Promise<{ id: string; client_request_id?: string | null }[]> {
  const guardadas = (await lerTela<Transaction[]>('transacoes:tudo'))?.dados ?? [];
  const achadas = guardadas.filter((t) => t.client_request_id && chaves.includes(t.client_request_id));
  const faltam = chaves.filter((c) => !achadas.some((t) => t.client_request_id === c));
  if (faltam.length === 0) return achadas;
  let cortar: ReturnType<typeof setTimeout> | undefined;
  const resposta = await Promise.race([
    supabase.from('transactions').select('id, client_request_id').in('client_request_id', faltam),
    new Promise<null>((resolve) => { cortar = setTimeout(() => resolve(null), PRAZO_DA_SERIE_MS); }),
  ]);
  clearTimeout(cortar);
  if (resposta?.error) console.error('[data] consulta das séries pela chave falhou', resposta.error.code);
  return [...achadas, ...(resposta?.data ?? [])];
}

/* Os pendentes da fila offline entram DEPOIS do cache (T13, 23/09/2026): o
   disco guarda só o que veio do banco, e sem rede é ele que volta como
   resposta. Ver `juntarPendentes`. As falas de voz guardadas entram do
   mesmo jeito (`juntarVozPendente`, decisão do autor de 24/09/2026). */
export async function fetchTransactions(...args: Parameters<typeof buscar_fetchTransactions>): Promise<Transaction[]> {
  const base = await fetchTransactionsComCache(...args);
  return herdarOrigem(base, await juntarVozPendente(await juntarPendentes(base, undefined, undefined, undefined, buscarSeriesPelaChave)));
}
export async function fetchTransactionsDoPeriodo(inicioISO: string, fimISO: string): Promise<Transaction[]> {
  const base = await fetchTransactionsDoPeriodoComCache(inicioISO, fimISO);
  /* N1: a origem da lista (servidor ou disco) segue no array com os pendentes. */
  return herdarOrigem(base, await juntarVozPendente(await juntarPendentes(base, inicioISO, fimISO, undefined, buscarSeriesPelaChave), inicioISO, fimISO));
}
/* ── Dias com registro (Desafios, fase 2) ────────────────────────────────────
   Fonte única de sequência, "Constância no mês" e calendário: o dia LOCAL de
   `created_at`. NÃO filtra por `occurred_on`: um lançamento de data antiga
   registrado hoje conta como hoje. Traz só duas colunas, nunca a linha toda. */
/* `type` e `category` são a marca da sobra, que não conta como registro (A8). */
type LinhaDeRegistro = { created_at: string | null; occurred_on: string; type?: string; category?: string };

async function buscar_linhasDeRegistro(inicioISO: string, fimISO: string): Promise<LinhaDeRegistro[]> {
  return buscarTodasAsPaginas<LinhaDeRegistro>((de, ate) =>
    supabase
      .from('transactions')
      .select('created_at, occurred_on, type, category')
      .gte('created_at', inicioISO)
      .lt('created_at', fimISO)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(de, ate)
  );
}
const linhasDeRegistroComCache = comCacheOffline('dias-registro', buscar_linhasDeRegistro, (inicio, fim) => `${inicio}..${fim}`);

/** Mês FECHADO não muda de dia com registro; fica na memória até `limparDiasComRegistro()`. */
const diasDeMesFechado = new Map<string, Set<string>>();
let geracaoDias = 0;
export function limparDiasComRegistro(): void {
  geracaoDias++;
  diasDeMesFechado.clear();
}
/** Resposta de dias descartada em voo. `conta`: a sessão mudou, e quem vale é a
    carga da conta nova. `registros`: um dado mudou no meio (gravação, fila
    offline, sinal dos widgets), e repetir a consulta já lê o estado novo. */
export class ConsultaDeDiasInvalidada extends Error {
  readonly motivo: 'conta' | 'registros';
  constructor(motivo: 'conta' | 'registros') {
    super('A consulta de dias foi invalidada. A conta mudou ou os registros foram atualizados.');
    this.name = 'ConsultaDeDiasInvalidada';
    this.motivo = motivo;
  }
}
async function conferirDonoDosDias(userId: string, geracao: number): Promise<void> {
  if (await idDoUsuarioLocal() !== userId) throw new ConsultaDeDiasInvalidada('conta');
  if (geracao !== geracaoDias) throw new ConsultaDeDiasInvalidada('registros');
}
// O sinal cobre gravação, edição, exclusão e voz; a versão cobre a fila offline.
// A inscrição fica na primeira consulta para evitar ciclos de import.
let observaDias = false;
let versaoDias = -1;
function prepararCacheDeDias(): void {
  if (!observaDias) {
    observarDadosDosWidgets(limparDiasComRegistro);
    observaDias = true;
  }
  const versaoAtual = versaoDosLancamentos();
  if (versaoDias !== versaoAtual) {
    limparDiasComRegistro();
    versaoDias = versaoAtual;
  }
}

async function reunirDiasPendentes(doBanco: ReadonlySet<string>, prefixo?: string): Promise<Set<string>> {
  const dias = new Set(doBanco);
  // A fila continua viva: não guardar seus dias junto ao snapshot do banco.
  for (const dia of diasComRegistro(await juntarPendentes([]))) {
    if (!prefixo || dia.startsWith(prefixo)) dias.add(dia);
  }
  return dias;
}

async function diasEntre(inicioISO: string, fimISO: string, prefixo?: string): Promise<{ doBanco: Set<string>; comPendentes: Set<string> }> {
  prepararCacheDeDias();
  const geracao = geracaoDias;
  const userId = await currentUserId();
  const linhas = await linhasDeRegistroComCache(inicioISO, fimISO);
  const doBanco = diasComRegistro(linhas);
  /* Pendentes da fila offline entram como em `juntarPendentes`, mas pelo dia
     em que foram anotados (`criadoEm`), não pelo `occurred_on`. */
  const comPendentes = await reunirDiasPendentes(doBanco, prefixo);
  if (prefixo) {
    for (const d of [...comPendentes]) if (!d.startsWith(prefixo)) comPendentes.delete(d);
  }
  await conferirDonoDosDias(userId, geracao);
  return { doBanco, comPendentes };
}

/** Dias (ISO local) do mês com algum registro. `mes` é 0-indexado. */
export async function fetchDiasComRegistro(ano: number, mes: number): Promise<Set<string>> {
  prepararCacheDeDias();
  const geracao = geracaoDias;
  const userId = await currentUserId();
  await conferirDonoDosDias(userId, geracao);
  const chave = `${userId}:${ano}-${mes}`;
  const agora = new Date();
  const fechado = ano * 12 + mes < agora.getFullYear() * 12 + agora.getMonth();
  const prefixo = `${ano}-${String(mes + 1).padStart(2, '0')}-`;
  const guardado = fechado ? diasDeMesFechado.get(chave) : undefined;
  if (guardado) {
    const comPendentes = await reunirDiasPendentes(guardado, prefixo);
    await conferirDonoDosDias(userId, geracao);
    return comPendentes;
  }
  const { inicio, fim } = limitesDoMes(ano, mes);
  const { doBanco, comPendentes } = await diasEntre(inicio, fim, prefixo);
  await conferirDonoDosDias(userId, geracao);
  for (const d of [...doBanco]) if (!d.startsWith(prefixo)) doBanco.delete(d);
  /* Só o que veio do banco é guardado: o pendente pode mudar de dia quando sobe. */
  if (fechado) diasDeMesFechado.set(chave, doBanco);
  return comPendentes;
}

/** Dias com registro nos últimos `sinceDays` dias (inclui hoje), para a sequência e o Score. */
export async function fetchDiasComRegistroRecentes(sinceDays = 45): Promise<Set<string>> {
  const hoje = new Date();
  const inicio = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - sinceDays);
  const fim = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + 1);
  return (await diasEntre(inicio.toISOString(), fim.toISOString())).comPendentes;
}

/* Raiz (lembrete por push) e Início pedem os mesmos dias na abertura: quem
   chega com a busca ainda em voo espera a mesma, em vez de abrir mais 4
   consultas. Nada fica guardado depois que ela termina. */
let diasDeAtividadeEmVoo: Promise<Set<string>> | null = null;

/** Mesma janela para Desafios e lembretes: sequência, calendário e Mês completo. */
export function fetchDiasDeAtividade(): Promise<Set<string>> {
  if (diasDeAtividadeEmVoo) return diasDeAtividadeEmVoo;
  const pedido = buscarDiasDeAtividade().finally(() => {
    if (diasDeAtividadeEmVoo === pedido) diasDeAtividadeEmVoo = null;
  });
  diasDeAtividadeEmVoo = pedido;
  return pedido;
}

async function buscarDiasDeAtividade(): Promise<Set<string>> {
  const agora = new Date();
  const grupos = await Promise.all([
    fetchDiasComRegistroRecentes(),
    ...[0, -1, -2].map(delta => {
      const m = deslocarMes(agora.getFullYear(), agora.getMonth(), delta);
      return fetchDiasComRegistro(m.ano, m.mes);
    }),
  ]);
  return new Set(grupos.flatMap(d => [...d]));
}

export const fetchSaldosPorCarteira = comCacheOffline('saldos', buscar_fetchSaldosPorCarteira);
/** Existe algum lançamento na conta, em qualquer mês? Consulta de existência
    (1 linha, sem valor): só decide o texto da lista vazia, não entra em saldo. */
async function buscar_fetchTemLancamento(): Promise<boolean> {
  const { data, error } = await supabase.from('transactions').select('id').limit(1);
  if (error) throw error;
  return (data?.length ?? 0) > 0;
}
export const fetchTemLancamento = comCacheOffline('tem-lancamento', buscar_fetchTemLancamento);
const comCache_fetchEntradasPorCarteira = comCacheOffline('entradas-carteira', buscar_fetchEntradasPorCarteira);

/** `comCache_fetchEntradasPorCarteira` + o que ainda está na fila offline —
    senão uma entrada guardada sem rede (`salvarOuGuardarNoAparelho`) só
    apareceria no seletor de carteira depois de sincronizar. */
export async function fetchEntradasPorCarteira(): Promise<{ wallet_id: string | null; entradas: number }[]> {
  const base = await comCache_fetchEntradasPorCarteira();
  const pendentes = await entradasPendentesPorCarteira();
  return [...base, ...pendentes];
}
export const fetchCreditCards = comCacheOffline('cartoes', buscar_fetchCreditCards);
export const fetchCardInvoicePayments = comCacheOffline('pagamentos-fatura', buscar_fetchCardInvoicePayments);
export const fetchDatasDeCompra = comCacheOffline('datas-de-compra', buscar_fetchDatasDeCompra, (ids) => ids.join(','));
export const fetchConquistas = comCacheOffline('conquistas', buscar_fetchConquistas);
export const fetchBills = comCacheOffline('boletos', buscar_fetchBills, (opts?) => String(opts?.status ?? 'todos'));
const comCache_fetchCreditTransactionsForMonth = comCacheOffline('credito-mes', buscar_fetchCreditTransactionsForMonth, (ano, mes) => `${ano}-${mes}`);

/**
 * `buscar_fetchCreditTransactionsForMonth` filtra no banco por
 * `payment_method.eq.credit,card_id.not.is.null`; sem juntar a fila aqui, uma
 * compra no crédito guardada sem rede (`salvarOuGuardarParceladaNoAparelho`/
 * `salvarOuGuardarNoAparelho`) nunca aparecia na aba Crédito até sincronizar,
 * porque este é o único ponto de leitura que ela tem — diferente da Início e
 * de Lançamentos, que já passam por `juntarPendentes` dentro de
 * `fetchTransactions...`. O filtro evita que uma saída comum pendente (sem
 * cartão) entre na fatura por engano.
 */
export async function fetchCreditTransactionsForMonth(year: number, month: number): Promise<Transaction[]> {
  const base = await comCache_fetchCreditTransactionsForMonth(year, month);
  const inicio = `${year}-${String(month + 1).padStart(2, '0')}-01`;
  const fimDate = new Date(year, month + 1, 0);
  const fim = `${fimDate.getFullYear()}-${String(fimDate.getMonth() + 1).padStart(2, '0')}-${String(fimDate.getDate()).padStart(2, '0')}`;
  return juntarPendentes(base, inicio, fim, (input) => input.payment_method === 'credit' || !!input.card_id, buscarSeriesPelaChave);
}
export const fetchBudgets = comCacheOffline('orcamentos', buscar_fetchBudgets);
const lerCategorias = comCacheOffline('categorias', buscar_fetchCategories);
/** Toda leitura da lista, da rede ou do aparelho, também atualiza os ícones. */
export async function fetchCategories(): Promise<Category[]> {
  const lista = await lerCategorias();
  await sincronizarIconesCategoria(lista);
  return lista;
}

/* Apelidos de categoria ensinados no Granabô ("comida" = Alimentação), para a
   voz decidir igual ao chat (`categoriaPorApelido`, autor, 15/10/2026). A
   leitura é do próprio dono, pela policy "assistant_memory: dono le sempre". */
async function buscar_fetchApelidosCategoria(): Promise<{ chave: string; valor: string }[]> {
  const { data, error } = await supabase.from('assistant_memory').select('chave, valor').eq('tipo', 'vocabulario');
  if (error) throw error;
  return (data ?? []).filter((linha) => linha.chave.startsWith('categoria:'));
}
export const fetchApelidosCategoria = comCacheOffline('apelidos-categoria', buscar_fetchApelidosCategoria);
