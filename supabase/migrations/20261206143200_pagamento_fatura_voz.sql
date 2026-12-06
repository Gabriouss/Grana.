create table if not exists public.voice_invoice_payments (
  user_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  source text not null check (source in ('app', 'widget')),
  payload jsonb not null,
  result jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id, request_id)
);
alter table public.voice_invoice_payments enable row level security;
revoke all on table public.voice_invoice_payments from public, anon, authenticated;

create or replace function public.pagar_fatura_voz(
  p_request_id uuid, p_source text, p_kind text, p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_card public.credit_cards;
  v_pago public.credit_card_invoices;
  v_existente public.voice_invoice_payments;
  v_resultado jsonb;
  v_data date;
  v_ciclo_aberto date;
  v_ciclo date;
  v_ciclos date[];
  v_totais numeric[];
  v_incerto boolean;
  v_ano integer;
  v_mes integer;
  v_valor numeric;
  v_total numeric;
  v_pago_antes numeric;
  v_wallet uuid;
  v_id uuid;
  v_cartao_unico boolean;
begin
  if v_user is null or not public.tem_direito_acesso() then
    raise exception 'Acesso não autorizado' using errcode = '42501';
  end if;
  if p_request_id is null or p_source is null or p_source not in ('app', 'widget')
     or p_kind is distinct from 'invoice_payment' or jsonb_typeof(p_payload) is distinct from 'object' then
    raise exception 'Operação de fatura inválida' using errcode = '22023', hint = 'conferir_fatura_voz';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user::text || ':fatura-voz:' || p_request_id::text, 0));
  select * into v_existente from public.voice_invoice_payments
    where user_id = v_user and request_id = p_request_id;
  if found then
    if v_existente.payload is distinct from p_payload then
      raise exception 'request_id ja pertence a outra operacao' using errcode = '22023';
    end if;
    return v_existente.result || jsonb_build_object('replayed', true);
  end if;

  v_valor := (p_payload ->> 'amount')::numeric;
  v_data := (p_payload ->> 'occurred_on')::date;
  v_wallet := (p_payload ->> 'wallet_id')::uuid;
  v_ano := (p_payload ->> 'year')::integer;
  v_mes := (p_payload ->> 'month')::integer;
  if v_valor is null or v_valor <= 0 or v_valor > 9999999999.99 or round(v_valor, 2) <> v_valor
     or v_data is null or v_data > (now() at time zone 'America/Sao_Paulo')::date
     or v_wallet is null or (v_ano is null) <> (v_mes is null)
     or v_mes not between 0 and 11 or v_ano not between 2000 and 2100 then
    raise exception 'Dados de fatura inválidos' using errcode = '22023', hint = 'conferir_fatura_voz';
  end if;
  select * into v_card from public.credit_cards
    where user_id = v_user and id = (p_payload ->> 'card_id')::uuid;
  if not found then
    raise exception 'Cartão não encontrado' using errcode = '22023', hint = 'conferir_fatura_voz';
  end if;
  if not exists (select 1 from public.wallets where id = v_wallet and user_id = v_user) then
    raise exception 'Carteira não encontrada' using errcode = '22023', hint = 'conferir_fatura_voz';
  end if;
  v_cartao_unico := not exists (
    select 1 from public.credit_cards where user_id = v_user and id <> v_card.id
  );
  -- Uma nova captura do mesmo pagamento não pode baixar OUTRO ciclo depois que
  -- o primeiro foi quitado. Antes de escolher o ciclo, procura a mesma saída
  -- (valor e data) em todas as faturas deste cartão, inclusive as quitadas; na
  -- dúvida, devolve para conferência. A trava por cartão serializa as capturas
  -- por voz do mesmo cartão até o fim da transação.
  perform pg_advisory_xact_lock(hashtextextended(v_user::text || ':fatura-voz-cartao:' || v_card.id::text, 0));
  if exists (
    select 1 from public.credit_card_invoices i
    join public.transactions t on t.user_id = v_user
      and (t.id = i.paid_transaction_id or t.id = any(i.extra_transaction_ids))
    where i.user_id = v_user and i.card_id = v_card.id
      and t.amount = v_valor and t.occurred_on = v_data
  ) then
    raise exception 'Há um pagamento com este valor e data neste cartão'
      using errcode = '22023', hint = 'conferir_fatura_voz';
  end if;

  v_ciclo_aberto := date_trunc('month', v_data)::date;
  if extract(day from v_data) >= least(v_card.closing_day,
      extract(day from v_ciclo_aberto + interval '1 month - 1 day')::integer) then
    v_ciclo_aberto := (v_ciclo_aberto + interval '1 month')::date;
  end if;

  -- Tal como em creditoFaturas.ts, a data da primeira compra decide o
  -- fechamento das parcelas seguintes quando o cartão fecha de 29 a 31.
  with compras as (
    select t.amount,
      case when v_card.closing_day >= 29 and t.installment_current > 1
        then pai.occurred_on else t.occurred_on end as origem,
      case when v_card.closing_day >= 29 and t.installment_current > 1
        then t.installment_current - 1 else 0 end as deslocamento
    from public.transactions t
    left join public.transactions pai on pai.id = t.parent_id and pai.user_id = v_user
    where t.user_id = v_user and t.type = 'out'
      and (t.card_id = v_card.id or (v_cartao_unico and t.card_id is null and t.payment_method = 'credit'))
  ), meses as (
    select amount, origem, date_trunc('month', origem)::date as mes, deslocamento
    from compras
  ), ciclos as (
    select amount, (mes + make_interval(months => deslocamento +
      case when extract(day from origem) >= least(v_card.closing_day,
        extract(day from mes + interval '1 month - 1 day')::integer) then 1 else 0 end))::date as ciclo
    from meses
  ), totais as (
    select ciclo, sum(round(amount, 2)) as total from ciclos group by ciclo
  ), candidatos as (
    select t.ciclo, t.total
    from totais t
    left join public.credit_card_invoices i
      on i.user_id = v_user and i.card_id = v_card.id
      and i.year = extract(year from t.ciclo) and i.month = extract(month from t.ciclo) - 1
    where t.ciclo <= v_ciclo_aberto and t.total > coalesce(i.amount, 0)
      and (v_ano is null or t.ciclo = make_date(v_ano, v_mes + 1, 1))
  )
  select array_agg(ciclo order by ciclo), array_agg(total order by ciclo),
    exists (select 1 from ciclos where ciclo is null)
  into v_ciclos, v_totais, v_incerto from candidatos;

  if v_incerto or coalesce(cardinality(v_ciclos), 0) <> 1 then
    raise exception 'Não foi possível determinar uma única fatura com saldo'
      using errcode = '22023', hint = 'conferir_fatura_voz';
  end if;
  v_ciclo := v_ciclos[1];
  v_total := v_totais[1];
  v_ano := extract(year from v_ciclo)::integer;
  v_mes := extract(month from v_ciclo)::integer - 1;

  -- Mesma chave da baixa inicial manual. Bloqueia também a linha que a
  -- baixa do restante manual usa, antes de comparar o saldo disponível.
  perform pg_advisory_xact_lock(hashtextextended(
    v_user::text || ':' || v_card.id::text || ':' || v_ano::text || ':' || v_mes::text, 0
  ));
  select * into v_pago from public.credit_card_invoices
    where user_id = v_user and card_id = v_card.id and year = v_ano and month = v_mes for update;
  -- Uma nova captura pode se referir a um pagamento já registrado por voz
  -- ou em Crédito. Só consulta as saídas ligadas a este cartão e ciclo.
  if exists (
    select 1 from public.transactions t
    where t.user_id = v_user
      and (t.id = v_pago.paid_transaction_id or t.id = any(v_pago.extra_transaction_ids))
      and t.amount = v_valor and t.occurred_on = v_data
  ) then
    raise exception 'Há um pagamento com este valor e data nesta fatura'
      using errcode = '22023', hint = 'conferir_fatura_voz';
  end if;
  v_pago_antes := coalesce(v_pago.amount, 0);
  if v_valor > v_total - v_pago_antes then
    raise exception 'Valor superior ao saldo da fatura' using errcode = '22023', hint = 'conferir_fatura_voz';
  end if;
  if v_pago.id is null then
    select * into v_pago from public.pagar_fatura_cartao(v_card.id, v_ano, v_mes, v_valor, v_data, v_wallet);
    v_id := v_pago.paid_transaction_id;
  else
    select * into v_pago from public.pagar_restante_fatura_cartao(v_pago.id, v_pago_antes, v_valor, v_data, v_wallet);
    v_id := v_pago.extra_transaction_ids[cardinality(v_pago.extra_transaction_ids)];
  end if;

  if v_id is null or v_pago.amount <> v_pago_antes + v_valor then
    raise exception 'Pagamento da fatura não confirmado' using errcode = '22023', hint = 'conferir_fatura_voz';
  end if;
  v_resultado := jsonb_build_object('status', 'committed', 'operation_id', p_request_id,
    'ids', jsonb_build_array(v_id), 'replayed', false,
    'fatura', jsonb_build_object('year', v_ano, 'month', v_mes, 'balance', v_total - v_pago.amount));
  insert into public.voice_invoice_payments (user_id, request_id, source, payload, result)
    values (v_user, p_request_id, p_source, p_payload, v_resultado);
  return v_resultado;
end;
$$;

revoke all on function public.pagar_fatura_voz(uuid, text, text, jsonb) from public, anon;
grant execute on function public.pagar_fatura_voz(uuid, text, text, jsonb) to authenticated;
