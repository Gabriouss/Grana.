type Tx = {
  id?: string; type: string; amount: number | string; occurred_on: string;
  card_id?: string | null; payment_method?: string | null;
  parent_id?: string | null; installment_current?: number; installment_total?: number;
  /** Momento em que o lançamento foi criado (coluna `created_at`, default
   *  now() no banco). Decide se uma saída de hoje já estava na base do dia. */
  created_at?: string | null;
};
type Meta = { current_amount: number | string; month_reserves?: Record<string, number | string> };
export type ContextoLivre = {
  cards?: Array<{ id: string; closing_day: number }>;
  payments?: Array<{ card_id: string; year: number; month: number; amount: number | string; paid_on?: string }>;
  /** Sobra do mês anterior CONFIRMADA pela pessoa para o mês de `hojeISO`
   *  (tabela `sobra_do_mes`). Ausente = zero: nunca se libera valor que a
   *  pessoa não confirmou (autor, 07/11/2026). Desde 21/11/2026 a sobra
   *  confirmada vira lançamento de entrada no dia 1 e já conta pelos
   *  lançamentos: aqui entra só a sobra LEGADA, linha de cliente antigo ainda
   *  não convertida (`valor` > 0 e `convertida` falso). Nunca as duas. */
  sobraConfirmada?: number | string | null;
};

/**
 * Entra no CAIXA do mês de `hojeISO`? Fonte única do "Saldo atual" (Início,
 * widgets e Granabô; `lib/safe-to-spend.ts` importa daqui). Desde 07/11/2026
 * o Livre usa `entraNoLivreDoMes`, abaixo, e não mais este predicado.
 *
 * Pedido expresso do autor em 01/11/2026 (regra 20): "Lançamento com data
 * futura precisa descontar do livre para gastar, mas apenas lançamentos dentro
 * do mesmo mês" e "Salário futuro no livre para gastar só entra após a data da
 * entrada". Então, dentro do mês e fora do crédito: SAÍDA com data futura
 * desconta desde já; ENTRADA só conta a partir do dia da data dela
 * (`occurred_on <= hojeISO`, dia local da pessoa, o dia inteiro).
 */
export function entraNoCaixaDoMes(
  t: { type: string; occurred_on: string; payment_method?: string | null; card_id?: string | null },
  hojeISO: string,
): boolean {
  if (t.payment_method === 'credit' || !!t.card_id) return false;
  if (typeof t.occurred_on !== 'string' || t.occurred_on.slice(0, 7) !== hojeISO.slice(0, 7)) return false;
  return t.type !== 'in' || t.occurred_on <= hojeISO;
}

/**
 * Entra no LIVRE do mês de `hojeISO`? Pedido expresso do autor em 07/11/2026
 * (regra 20, ordem do orquestrador de 07/11):
 * "estou com dinheiro em conta, utilizando o dinheiro e ele está como (zero
 * reais disponíveis para gastar)". Escolhas dele: "Salário futuro conta desde
 * o dia 1" e "Fatura só desconta ao pagar". Então, para o Livre, toda entrada
 * e toda saída de caixa do mês contam desde o dia 1, mesmo com data futura.
 * O "Saldo atual" NÃO muda: continua em `entraNoCaixaDoMes`.
 */
export function entraNoLivreDoMes(
  t: { occurred_on: string; payment_method?: string | null; card_id?: string | null },
  hojeISO: string,
): boolean {
  if (t.payment_method === 'credit' || !!t.card_id) return false;
  return typeof t.occurred_on === 'string' && t.occurred_on.slice(0, 7) === hojeISO.slice(0, 7);
}

/**
 * Dia (AAAA-MM-DD) do momento `created_at` no horário de São Paulo, ou null
 * quando falta ou não dá para ler. Fuso fixo UTC−3: o Brasil não tem horário
 * de verão desde 2019, e assim a conta não depende do Intl do aparelho
 * (Hermes) nem do fuso do servidor. Lê à mão o formato do Postgres
 * ("2026-12-05T13:00:00.123456+00:00", também com espaço no lugar do T).
 */
export function diaDeCriacaoEmSaoPaulo(createdAt: string | null | undefined): string | null {
  if (typeof createdAt !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(Z|[+-]\d{2}(?::?\d{2})?)?$/i.exec(createdAt.trim());
  if (!m) return null;
  let ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] ?? 0));
  const fuso = m[7];
  if (fuso && fuso.toUpperCase() !== 'Z') {
    const sinal = fuso[0] === '-' ? -1 : 1;
    const resto = fuso.slice(1).replace(':', '');
    ms -= sinal * (Number(resto.slice(0, 2)) * 60 + Number(resto.slice(2, 4) || 0)) * 60000;
  }
  if (!Number.isFinite(ms)) return null;
  return new Date(ms - 3 * 3600000).toISOString().slice(0, 10);
}

/** Regra 20, núcleo executável único: Início, widget e Granabô.
 *
 * Alteração expressa do autor em 07/11/2026, que substitui a de 17/10 no que
 * toca a crédito e a de 01/11 no que toca a entradas:
 * - entradas de caixa do mês contam desde o dia 1, inclusive as de data
 *   futura (`entradasPrevistas` mostra a parte que ainda não chegou);
 * - saídas de caixa do mês continuam contando desde já, inclusive futuras;
 * - compra no crédito e fatura aberta ou fechada NÃO reduzem o Livre: a
 *   fatura desconta quando é paga, porque `pagar_fatura_cartao` grava o
 *   pagamento como saída de caixa sem `card_id`, e só ali (conta uma vez);
 * - cofrinho: só o guardado do dinheiro deste mês reduz; o anterior fica fora.
 * Saldo atual = sobra confirmada + entradas do mês até hoje − saídas do mês
 * (rodada 2 do autor, 07/11/2026).
 * Livre = max(0, sobra confirmada + entradas do mês − saídas do mês −
 * guardado do mês) ÷ dias restantes (incluindo hoje). Sem `initial_balance`.
 * Mês anterior só entra pela sobra que a PESSOA confirmou (Adendo 2 do autor,
 * 07/11/2026); sem confirmação, zero.
 *
 * Cartões e pagamentos do `contexto` ficaram sem uso no cálculo desde 07/11;
 * continuam aceitos para não quebrar quem chama.
 *
 * Cota do dia (pedido do Gabriel, 08/12/2026): "Precisa haver a possibilidade
 * do saldo do dia ficar negativo e diminuir o gasto nos próximos dias." Antes
 * o "por dia" era o Livre de agora ÷ dias restantes, e um gasto de R$ 50 só
 * tirava R$ 50 ÷ 24 da cota de hoje. Agora:
 * - `livrePorDia` é a COTA DO DIA, fixa ao virar o dia: a mesma conta acima
 *   sem as saídas datadas de hoje (e sem o aporte líquido de hoje no
 *   cofrinho), ÷ dias restantes incluindo hoje. Gasto de hoje não a muda;
 * - `saldoHoje` = cota do dia − saídas de hoje, SEM piso: pode ficar negativo;
 * - amanhã a base já vem sem o excesso, que se espalha pelos dias restantes;
 * - o `max(0, …)` continua só na base do mês. Nada é guardado: lançamento
 *   editado ou apagado corrige o número na próxima conta.
 * Aporte de hoje no cofrinho: `month_reserves[AAAA-MM-DD]`, quando existir
 * (pedido-supabase-livre-cofrinho-do-dia.md). Sem a chave do dia, o aporte de
 * hoje fica na base, como antes, e se espalha pelos dias restantes.
 *
 * Saída com data futura lançada antes do dia dela (decisão do Gabriel,
 * 08/12/2026, ordem-livre-data-futura.md: "Não, já foi descontada."): ela
 * desconta do Livre desde o lançamento, então no começo do dia dela já está
 * na base. No dia dela NÃO entra em "saídas de hoje", senão sairia duas vezes
 * do saldo de hoje. Só entra a saída de hoje CRIADA hoje (dia de `created_at`
 * em São Paulo ≥ hoje). Sem `created_at` legível (item otimista ou pendente
 * sem horário), conta como criada hoje: é o caso de algo acabado de lançar.
 */
export function calcularLivre(
  transacoes: Tx[], metas: Meta[], hojeISO: string, contexto: ContextoLivre = {},
) {
  const centavos = (v: number | string) => Math.round(Number(v) * 100);
  const mes = hojeISO.slice(0, 7);
  const [ano, mesNumero, dia] = hojeISO.split('-').map(Number);
  const saldo = transacoes.filter(t => entraNoCaixaDoMes(t, hojeISO))
    .reduce((s, t) => s + (t.type === 'in' ? 1 : -1) * centavos(t.amount), 0);
  const entradasPrevistas = transacoes
    .filter(t => t.type === 'in' && entraNoLivreDoMes(t, hojeISO) && !entraNoCaixaDoMes(t, hojeISO))
    .reduce((s, t) => s + centavos(t.amount), 0);
  const reservado = metas.reduce((s, g) => s + centavos(g.month_reserves?.[mes] ?? 0), 0);
  const sobra = Math.max(0, centavos(contexto.sobraConfirmada ?? 0) || 0);
  const caixaDoLivre = sobra + saldo + entradasPrevistas;
  const diasRestantes = Math.max(1, new Date(Date.UTC(ano, mesNumero, 0)).getUTCDate() - dia + 1);
  const livreTotal = Math.max(0, caixaDoLivre - reservado) / 100;
  /* Saídas de hoje: as de caixa datadas de hoje e criadas hoje (pagamento de
     fatura incluso, compra no crédito fora) mais o aporte líquido de hoje no
     cofrinho. Saída de hoje lançada em dia anterior já está na base. */
  const criadaHoje = (t: Tx) => {
    const diaCriacao = diaDeCriacaoEmSaoPaulo(t.created_at);
    return diaCriacao === null || diaCriacao >= hojeISO;
  };
  const saidasDeCaixaHoje = transacoes
    .filter(t => t.type !== 'in' && t.occurred_on === hojeISO && entraNoLivreDoMes(t, hojeISO) && criadaHoje(t))
    .reduce((s, t) => s + centavos(t.amount), 0);
  /* Nunca negativo, meta a meta, como a trava do servidor: resgatar hoje uma
     reserva guardada em outro dia não é receita de hoje; o valor volta pela base. */
  const aporteHoje = metas.reduce((s, g) => s + Math.max(0, centavos(g.month_reserves?.[hojeISO] ?? 0) || 0), 0);
  const saidasHoje = saidasDeCaixaHoje + aporteHoje;
  const baseDoDia = Math.max(0, caixaDoLivre - reservado + saidasHoje);
  const cotaDoDia = baseDoDia / diasRestantes;
  return {
    /* Rodada 2 do autor (07/11/2026): "Somar só a sobra confirmada" no Saldo
       atual. Entradas futuras continuam fora dele até o dia delas. */
    saldoAtual: (saldo + sobra) / 100, sobraConfirmada: sobra / 100, entradasPrevistas: entradasPrevistas / 100, reservadoEmMetas: reservado / 100,
    semSaldo: caixaDoLivre <= 0, diasRestantes, livreTotal, livrePorDia: cotaDoDia / 100,
    /* Saldo de hoje em centavos inteiros: sem "− R$ 0,00" de fração de centavo. */
    saidasHoje: saidasHoje / 100, saldoHoje: Math.round(cotaDoDia - saidasHoje) / 100,
  };
}

/** Mês anterior ao de `hojeISO`, em "AAAA-MM". */
export function mesAnterior(hojeISO: string): string {
  const [ano, mes] = hojeISO.split('-').map(Number);
  return mes === 1 ? `${ano - 1}-12` : `${ano}-${String(mes - 1).padStart(2, '0')}`;
}

/** Valor que PREENCHE a pergunta "Quanto sobrou na sua conta do mês passado?"
 *  (Adendo 2 do autor, 07/11/2026). É só sugestão: não entra no Livre até a
 *  pessoa confirmar. Caixa do mês imediatamente anterior (entradas menos
 *  saídas fora do crédito, o mês inteiro) menos o guardado do dinheiro daquele
 *  mês, com piso zero. Sem recursão para meses mais antigos. */
export function sugerirSobraDoMesAnterior(transacoes: Tx[], metas: Meta[], hojeISO: string): number {
  const centavos = (v: number | string) => Math.round(Number(v) * 100);
  const anterior = mesAnterior(hojeISO);
  const caixa = transacoes
    .filter(t => t.payment_method !== 'credit' && !t.card_id && typeof t.occurred_on === 'string' && t.occurred_on.slice(0, 7) === anterior)
    .reduce((s, t) => s + (t.type === 'in' ? 1 : -1) * centavos(t.amount), 0);
  const guardado = metas.reduce((s, g) => s + centavos(g.month_reserves?.[anterior] ?? 0), 0);
  return Math.max(0, caixa - guardado) / 100;
}
