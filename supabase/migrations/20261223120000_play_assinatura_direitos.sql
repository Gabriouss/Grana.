-- Pendente, NAO aplicada. Pedido: recibos/pedido-supabase-play-assinatura.md.
-- Assinatura pela Google Play (via RevenueCat): planos, direitos, catalogo de
-- limites, eventos recebidos e vinculo do recibo com a conta.
--
-- Inerte por construcao: sem linha em play_contas, play_plano_efetivo devolve
-- nulo (ou 'legado') e nada muda para ninguem. A adesao pelo app fica fechada
-- (play_config.adesao_aberta = false) ate o Gabriel abrir.
--
-- Depende de objetos que existem em producao e nao estao no schema.sql deste
-- clone: public.acesso_ate_efetivo(subscriptions) e public.tolerancia_renovacao().
-- Idempotente: pode rodar duas vezes.

-- 1. Play como origem aceita, sem mexer em kiwify, cakto e interno.
alter table public.subscriptions drop constraint if exists subscriptions_provider_check;
alter table public.subscriptions add constraint subscriptions_provider_check
  check (provider in ('kiwify', 'cakto', 'interno', 'play'));

-- 2. Parametros. corte_vitalicio = "a confirmar" (decisao 19: contas ate
-- 09/11/2026). Nulo = ninguem vira legado pela data; so pela assinatura atual.
create table if not exists public.play_config (
  id smallint primary key default 1 check (id = 1),
  adesao_aberta boolean not null default false,
  -- Sem chave global de ambiente (revisao 24/12, L3): producao vale sempre;
  -- Sandbox vale so para quem esta em play_testadores.
  corte_vitalicio timestamptz,
  -- Teto da captura offline declarada pelo aparelho (revisao 24/12, L4):
  -- limite + maior entre pct% do limite e o minimo. Gratis voz: 15 + 10.
  offline_extra_pct smallint not null default 50 check (offline_extra_pct between 0 and 1000),
  offline_extra_min smallint not null default 10 check (offline_extra_min between 0 and 1000),
  -- Cortesia (provider interno, plano cortesia) em conta criada DEPOIS desta
  -- data vale como Anual, com os limites do Anual (P6: conta do revisor da
  -- Google Play). Conta criada ate a data segue legado, como os vitalicios.
  -- Mesma data proposta para o corte (09/11/2026, horario de Brasilia).
  cortesia_anual_apos timestamptz not null default timestamptz '2026-11-09 23:59:59.999-03',
  atualizado_em timestamptz not null default now()
);
insert into public.play_config (id) values (1) on conflict (id) do nothing;

-- 3. Catalogo de limites (decisoes 2d e 20). limite nulo = sem teto;
-- 0 = sem direito. periodo: mes (mes de America/Sao_Paulo), total (vida da
-- conta), vez (por operacao), flag (1 = tem o recurso).
create table if not exists public.play_limites (
  plano text not null check (plano in ('gratis', 'mensal', 'semestral', 'anual')),
  recurso text not null check (recurso in (
    'voz', 'granabo', 'foto', 'pdf', 'importacao', 'importacao_linhas', 'lancamentos',
    'cartoes', 'carteiras', 'cofrinhos', 'widgets', 'avisos')),
  limite integer check (limite is null or limite >= 0),
  periodo text not null check (periodo in ('mes', 'total', 'vez', 'flag')),
  primary key (plano, recurso)
);
insert into public.play_limites (plano, recurso, limite, periodo) values
  ('gratis','voz',15,'mes'),       ('mensal','voz',90,'mes'),       ('semestral','voz',130,'mes'),       ('anual','voz',170,'mes'),
  ('gratis','granabo',5,'mes'),    ('mensal','granabo',50,'mes'),   ('semestral','granabo',100,'mes'),   ('anual','granabo',200,'mes'),
  ('gratis','foto',10,'mes'),      ('mensal','foto',25,'mes'),      ('semestral','foto',60,'mes'),       ('anual','foto',150,'mes'),
  ('gratis','pdf',0,'mes'),        ('mensal','pdf',0,'mes'),        ('semestral','pdf',5,'mes'),         ('anual','pdf',20,'mes'),
  ('gratis','importacao',1,'total'),('mensal','importacao',5,'mes'),('semestral','importacao',15,'mes'), ('anual','importacao',40,'mes'),
  ('gratis','importacao_linhas',500,'vez'),
  ('gratis','lancamentos',3000,'mes'),('mensal','lancamentos',3000,'mes'),('semestral','lancamentos',3000,'mes'),('anual','lancamentos',3000,'mes'),
  ('gratis','cartoes',1,'total'),  ('mensal','cartoes',2,'total'),  ('semestral','cartoes',5,'total'),   ('anual','cartoes',10,'total'),
  ('gratis','carteiras',1,'total'),('mensal','carteiras',1,'total'),('semestral','carteiras',3,'total'), ('anual','carteiras',5,'total'),
  ('gratis','cofrinhos',1,'total'),('mensal','cofrinhos',2,'total'),('semestral','cofrinhos',5,'total'), ('anual','cofrinhos',15,'total'),
  ('gratis','widgets',0,'flag'),   ('mensal','widgets',0,'flag'),   ('semestral','widgets',1,'flag'),    ('anual','widgets',1,'flag'),
  -- Decisao 20 (23/12/2026): leitura de notificacao tambem no Semestral.
  ('gratis','avisos',0,'flag'),    ('mensal','avisos',0,'flag'),    ('semestral','avisos',1,'flag'),     ('anual','avisos',1,'flag')
on conflict (plano, recurso) do update set limite = excluded.limite, periodo = excluded.periodo;

-- 4. Produto da Play -> plano. Vazio de proposito: os IDs reais da Play ainda
-- nao existem. Casa pelo product_id antes do ':' (ex.: 'grana_mensal:p1m').
-- Produto fora da tabela nunca concede plano.
create table if not exists public.play_produtos (
  produto_base text primary key check (length(produto_base) between 1 and 200),
  plano text not null check (plano in ('mensal', 'semestral', 'anual')),
  criado_em timestamptz not null default now()
);

-- 5. Quem participa do modelo novo. teste_* guarda os 7 dias gratis, uma vez
-- por conta (nao por conta Google).
create table if not exists public.play_contas (
  user_id uuid primary key references auth.users(id) on delete cascade,
  aderiu_em timestamptz not null default now(),
  origem text not null check (origem in ('app', 'compra')),
  teste_usado_em timestamptz,
  teste_plano text check (teste_plano in ('mensal', 'semestral', 'anual')),
  teste_recibo text
);

-- 6. Vinculo do recibo com a conta: um recibo (original_transaction_id) por
-- ambiente pertence a uma conta so. Sandbox e producao nunca se misturam.
create table if not exists public.play_assinaturas (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  ambiente text not null check (ambiente in ('PRODUCTION', 'SANDBOX')),
  loja text,
  original_transaction_id text not null check (length(original_transaction_id) between 1 and 300),
  produto_id text,
  plano text check (plano in ('mensal', 'semestral', 'anual')),
  estado text not null check (estado in (
    'active', 'canceled', 'billing_issue', 'paused', 'expired', 'refunded', 'teste_negado')),
  periodo_tipo text,
  expira_em timestamptz,
  carencia_ate timestamptz,
  ultimo_evento_ts timestamptz not null,
  ultimo_evento_id text not null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (ambiente, original_transaction_id)
);
create index if not exists play_assinaturas_user_idx on public.play_assinaturas (user_id, ambiente);

-- 7. Eventos recebidos (idempotencia). Sem corpo bruto: so hash e campos de auditoria.
-- pendente: compra ou restauracao feita antes do logIn (so ids anonimos da
-- RevenueCat). Guarda o evento normalizado ate a conta aparecer num evento
-- posterior (alias ou TRANSFER) ou na reconciliacao; depois volta a nulo.
create table if not exists public.play_eventos (
  event_id text primary key check (length(event_id) between 1 and 200),
  corpo_hash text not null,
  tipo text not null,
  ambiente text,
  user_id uuid,
  original_transaction_id text,
  evento_ts timestamptz,
  estado text not null check (estado in (
    'recebido', 'processado', 'ignorado', 'atrasado', 'conflito', 'teste_negado',
    'pendente', 'reconciliado')),
  detalhe text,
  ids_rc text[],
  pendente jsonb,
  recebido_em timestamptz not null default now()
);
create index if not exists play_eventos_pendente_ids_idx on public.play_eventos
  using gin (ids_rc) where estado = 'pendente';
create index if not exists play_eventos_pendente_tx_idx on public.play_eventos
  (ambiente, original_transaction_id) where estado = 'pendente';

-- 7b. Contas de teste da Play (Sandbox). So o servico escreve (painel SQL).
create table if not exists public.play_testadores (
  user_id uuid primary key references auth.users(id) on delete cascade,
  criado_em timestamptz not null default now()
);

-- 7c. Ultima reconciliacao pedida por conta (freio da play-reconciliar).
create table if not exists public.play_reconciliacoes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  ultima_em timestamptz not null default now()
);

-- 8. Contadores. mes = primeiro dia do mes em America/Sao_Paulo;
-- periodo 'total' usa 2000-01-01 como mes fixo.
create table if not exists public.play_uso_mensal (
  user_id uuid not null references auth.users(id) on delete cascade,
  recurso text not null,
  mes date not null,
  usos integer not null default 0 check (usos >= 0),
  primary key (user_id, recurso, mes)
);

create table if not exists public.play_uso_operacoes (
  user_id uuid not null references auth.users(id) on delete cascade,
  recurso text not null,
  operacao_id text not null check (length(operacao_id) between 8 and 200),
  offline boolean not null default false,
  superficie text not null default 'app' check (superficie in ('app', 'widget')),
  transcricoes integer not null default 0 check (transcricoes >= 0),
  criado_em timestamptz not null default now(),
  primary key (user_id, recurso, operacao_id)
);

-- Tudo fechado para anon/authenticated: so as funcoes abaixo leem e escrevem.
do $$
declare t text;
begin
  foreach t in array array['play_config','play_limites','play_produtos','play_contas',
                           'play_assinaturas','play_eventos','play_uso_mensal','play_uso_operacoes',
                           'play_testadores','play_reconciliacoes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Funcoes internas
-- ---------------------------------------------------------------------------

create or replace function public.play_mes_sp()
returns date language sql stable set search_path = '' as $$
  select date_trunc('month', statement_timestamp() at time zone 'America/Sao_Paulo')::date
$$;

create or replace function public.play_limite_de(p_plano text, p_recurso text)
returns integer language sql stable security definer set search_path = '' as $$
  select l.limite from public.play_limites l where l.plano = p_plano and l.recurso = p_recurso
$$;

-- Producao vale para todos; Sandbox so para conta em play_testadores.
create or replace function public.play_ambiente_vale(p_user uuid, p_amb text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(p_amb = 'PRODUCTION', false)
      or (p_amb = 'SANDBOX' and exists (select 1 from public.play_testadores t where t.user_id = p_user))
$$;

-- Tipo de evento da RevenueCat -> estado da assinatura (nulo = informativo).
create or replace function public.play_estado_do_tipo(p_tipo text, p_reembolso boolean)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_tipo in ('INITIAL_PURCHASE', 'RENEWAL', 'UNCANCELLATION', 'NON_RENEWING_PURCHASE',
                    'SUBSCRIPTION_EXTENDED', 'REFUND_REVERSED', 'TEMPORARY_ENTITLEMENT_GRANT') then 'active'
    when p_tipo = 'CANCELLATION' then case when coalesce(p_reembolso, false) then 'refunded' else 'canceled' end
    when p_tipo = 'BILLING_ISSUE' then 'billing_issue'
    when p_tipo = 'SUBSCRIPTION_PAUSED' then 'paused'
    when p_tipo = 'EXPIRATION' then 'expired'
  end
$$;

-- Cortesia em conta nova (depois de cortesia_anual_apos) vale como Anual.
create or replace function public.play_cortesia_anual(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.subscriptions s
    join auth.users u on u.id = s.user_id
    cross join public.play_config c
    where c.id = 1 and s.user_id = p_user
      and s.provider = 'interno' and s.plan = 'cortesia'
      and public.acesso_ate_efetivo(s) >= statement_timestamp()
      and u.created_at > c.cortesia_anual_apos
      and (c.corte_vitalicio is null or u.created_at > c.corte_vitalicio)
  )
$$;

-- 'legado' | 'gratis' | 'mensal' | 'semestral' | 'anual' | nulo (nao participa).
-- Cortesia em conta nova vem primeiro (Anual com limites). Depois o legado
-- vence tudo: vitalicio, Cakto ativo e quem entrou ate o corte.
create or replace function public.play_plano_efetivo(p_user uuid)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  v_cfg public.play_config;
  v_plano text;
begin
  if p_user is null then return null; end if;
  select * into v_cfg from public.play_config where id = 1;

  if public.play_cortesia_anual(p_user) then
    return 'anual';
  end if;
  if exists (
    select 1 from public.subscriptions s
    where s.user_id = p_user and s.provider <> 'play'
      and public.acesso_ate_efetivo(s) >= statement_timestamp()
  ) then
    return 'legado';
  end if;
  if v_cfg.corte_vitalicio is not null and exists (
    select 1 from auth.users u where u.id = p_user and u.created_at <= v_cfg.corte_vitalicio
  ) then
    return 'legado';
  end if;
  if not exists (select 1 from public.play_contas c where c.user_id = p_user) then
    return null;
  end if;

  select a.plano into v_plano
  from public.play_assinaturas a
  where a.user_id = p_user
    and public.play_ambiente_vale(p_user, a.ambiente)
    and a.plano is not null
    and (
      (a.estado in ('active', 'canceled', 'paused')
        and coalesce(a.expira_em, 'infinity'::timestamptz) > statement_timestamp())
      or (a.estado = 'billing_issue'
        and coalesce(a.carencia_ate, a.expira_em, 'infinity'::timestamptz) > statement_timestamp())
    )
  order by case a.plano when 'anual' then 3 when 'semestral' then 2 else 1 end desc
  limit 1;

  return coalesce(v_plano, 'gratis');
end;
$$;

-- Cria a participacao e o espelho em subscriptions (provider 'play', acesso
-- aberto) para o app, o APK e tem_direito_acesso seguirem como hoje.
create or replace function public.play_garantir_conta(p_user uuid, p_origem text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.play_contas (user_id, origem) values (p_user, p_origem)
  on conflict (user_id) do nothing;

  insert into public.subscriptions (user_id, provider, provider_order_id, email_compra, plan, status, access_until)
  select p_user, 'play', 'play:' || p_user::text, coalesce(u.email, ''), 'play', 'active',
         timestamptz '2099-12-31 23:59:59+00'
  from auth.users u where u.id = p_user
  on conflict (provider, provider_order_id) do nothing;
end;
$$;

create or replace function public.play_uso_atual(p_user uuid, p_plano text, p_recurso text)
returns integer language plpgsql stable security definer set search_path = '' as $$
declare
  v_mes date := public.play_mes_sp();
  v_periodo text;
  v_n integer;
begin
  select l.periodo into v_periodo from public.play_limites l where l.plano = p_plano and l.recurso = p_recurso;
  if p_recurso = 'granabo' then
    select case when c.mes_inicio = v_mes then c.mes_usos else 0 end into v_n
    from public.ai_usage_counters c where c.user_id = p_user and c.tipo = 'assistente';
  elsif p_recurso = 'cartoes' then
    select count(*) into v_n from public.credit_cards where user_id = p_user;
  elsif p_recurso = 'carteiras' then
    select count(*) into v_n from public.wallets where user_id = p_user;
  elsif p_recurso = 'cofrinhos' then
    select count(*) into v_n from public.goals where user_id = p_user;
  else
    select u.usos into v_n from public.play_uso_mensal u
    where u.user_id = p_user and u.recurso = p_recurso
      and u.mes = case when v_periodo = 'total' then date '2000-01-01' else v_mes end;
  end if;
  return coalesce(v_n, 0);
end;
$$;

-- ---------------------------------------------------------------------------
-- RPCs do app (authenticated)
-- ---------------------------------------------------------------------------

create or replace function public.play_estado()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_cfg public.play_config;
  v_plano text;
  v_participa boolean;
  v_conta public.play_contas;
  v_ass public.play_assinaturas;
  v_limites jsonb := null;
  v_rec text;
  v_lim integer;
  v_per text;
  v_usado integer;
begin
  if v_user is null then
    raise exception 'Não autenticado' using errcode = '42501';
  end if;
  select * into v_cfg from public.play_config where id = 1;
  v_plano := public.play_plano_efetivo(v_user);
  v_participa := coalesce(v_plano in ('gratis', 'mensal', 'semestral', 'anual'), false);
  select * into v_conta from public.play_contas where user_id = v_user;
  select * into v_ass from public.play_assinaturas
  where user_id = v_user and public.play_ambiente_vale(v_user, ambiente)
  order by ultimo_evento_ts desc limit 1;

  if v_participa then
    v_limites := '{}'::jsonb;
    foreach v_rec in array array['voz','granabo','foto','pdf','importacao','lancamentos','cartoes','carteiras','cofrinhos'] loop
      select l.limite, l.periodo into v_lim, v_per from public.play_limites l
      where l.plano = v_plano and l.recurso = v_rec;
      v_usado := public.play_uso_atual(v_user, v_plano, v_rec);
      v_limites := v_limites || jsonb_build_object(v_rec, jsonb_build_object(
        'limite', v_lim, 'periodo', v_per, 'usado', v_usado,
        'restante', case when v_lim is null then null else greatest(v_lim - v_usado, 0) end));
    end loop;
    v_limites := v_limites || jsonb_build_object('importacao_linhas',
      public.play_limite_de(v_plano, 'importacao_linhas'));
  end if;

  return jsonb_build_object(
    'participa', v_participa,
    'plano', v_plano,
    'cortesia', public.play_cortesia_anual(v_user),
    'adesao_aberta', coalesce(v_cfg.adesao_aberta, false),
    'recursos', case when v_participa then jsonb_build_object(
        'widgets', coalesce(public.play_limite_de(v_plano, 'widgets'), 0) > 0,
        'avisos', coalesce(public.play_limite_de(v_plano, 'avisos'), 0) > 0,
        'pdf', coalesce(public.play_limite_de(v_plano, 'pdf'), 0) > 0)
      else jsonb_build_object('widgets', true, 'avisos', true, 'pdf', true) end,
    'limites', v_limites,
    'renova_em', (public.play_mes_sp() + interval '1 month')::date,
    'teste', jsonb_build_object(
      'elegivel', coalesce(v_plano, '') <> 'legado' and v_conta.teste_usado_em is null
        and not public.play_cortesia_anual(v_user),
      'usado_em', v_conta.teste_usado_em,
      'plano', v_conta.teste_plano),
    'assinatura', case when v_ass.id is null then null else jsonb_build_object(
      'plano', v_ass.plano, 'estado', v_ass.estado, 'periodo_tipo', v_ass.periodo_tipo,
      'expira_em', v_ass.expira_em, 'carencia_ate', v_ass.carencia_ate) end
  );
end;
$$;

create or replace function public.play_aderir()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
begin
  if v_user is null then
    raise exception 'Não autenticado' using errcode = '42501';
  end if;
  if not coalesce((select c.adesao_aberta from public.play_config c where c.id = 1), false) then
    raise exception 'adesao_fechada' using errcode = 'P0001';
  end if;
  perform public.play_garantir_conta(v_user, 'app');
  return public.play_estado();
end;
$$;

-- Reserva/consumo de recurso medido. Idempotente por operacao. Offline (voz e
-- foto) passa acima do limite ate o teto offline, e conta. Legado e nao participante:
-- permitido, sem contar.
create or replace function public.consumir_uso_plano(
  p_recurso text,
  p_operacao_id text,
  p_superficie text default 'app',
  p_capturado_offline boolean default false,
  p_linhas integer default null
)
returns table (permitido boolean, motivo text, limite integer, usado integer, restante integer)
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_plano text;
  v_lim integer;
  v_per text;
  v_mes date;
  v_usado integer;
  v_offline boolean := coalesce(p_capturado_offline, false) and p_recurso in ('voz', 'foto');
  v_linhas_max integer;
  v_teto integer;
begin
  if v_user is null then
    raise exception 'Não autenticado' using errcode = '42501';
  end if;
  if p_recurso is null or p_recurso not in ('voz', 'foto', 'pdf', 'importacao') then
    raise exception 'recurso_invalido' using errcode = '22023';
  end if;
  if p_operacao_id is null or length(p_operacao_id) not between 8 and 200 then
    raise exception 'operacao_invalida' using errcode = '22023';
  end if;
  if coalesce(p_superficie, 'app') not in ('app', 'widget') then
    raise exception 'superficie_invalida' using errcode = '22023';
  end if;

  v_plano := public.play_plano_efetivo(v_user);
  if v_plano is null or v_plano = 'legado' then
    return query select true, null::text, null::integer, null::integer, null::integer;
    return;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_user::text || ':' || p_recurso, 0));

  select l.limite, l.periodo into v_lim, v_per from public.play_limites l
  where l.plano = v_plano and l.recurso = p_recurso;
  v_mes := case when v_per = 'total' then date '2000-01-01' else public.play_mes_sp() end;
  select u.usos into v_usado from public.play_uso_mensal u
  where u.user_id = v_user and u.recurso = p_recurso and u.mes = v_mes;
  v_usado := coalesce(v_usado, 0);

  -- Repeticao da mesma operacao: devolve o mesmo sim, sem contar de novo.
  if exists (select 1 from public.play_uso_operacoes o
             where o.user_id = v_user and o.recurso = p_recurso and o.operacao_id = p_operacao_id) then
    return query select true, null::text, v_lim, v_usado,
      case when v_lim is null then null else greatest(v_lim - v_usado, 0) end;
    return;
  end if;

  if p_recurso = 'voz' and coalesce(p_superficie, 'app') = 'widget' and not v_offline
     and coalesce(public.play_limite_de(v_plano, 'widgets'), 0) = 0 then
    return query select false, 'recurso_do_plano', v_lim, v_usado, 0;
    return;
  end if;
  if v_lim = 0 and not v_offline then
    return query select false, 'recurso_do_plano', v_lim, v_usado, 0;
    return;
  end if;
  if p_recurso = 'importacao' then
    v_linhas_max := public.play_limite_de(v_plano, 'importacao_linhas');
    if v_linhas_max is not null and coalesce(p_linhas, 0) > v_linhas_max then
      return query select false, 'linhas', v_lim, v_usado,
        case when v_lim is null then null else greatest(v_lim - v_usado, 0) end;
      return;
    end if;
  end if;
  if v_lim is not null and v_usado >= v_lim and not v_offline then
    return query select false, case when v_per = 'total' then 'total' else 'mes' end, v_lim, v_usado, 0;
    return;
  end if;
  -- Offline e declarado pelo aparelho: passa acima do limite so ate o teto
  -- (L4). Acima dele o app guarda a captura como rascunho para lancar a mao;
  -- o lancamento em si nunca e barrado por aqui.
  if v_offline and v_lim is not null then
    select v_lim + greatest(ceil(v_lim * c.offline_extra_pct / 100.0)::integer, c.offline_extra_min::integer)
      into v_teto from public.play_config c where c.id = 1;
    if v_usado >= coalesce(v_teto, v_lim) then
      return query select false, 'offline_teto', v_lim, v_usado, 0;
      return;
    end if;
  end if;

  insert into public.play_uso_mensal as u (user_id, recurso, mes, usos)
  values (v_user, p_recurso, v_mes, 1)
  on conflict (user_id, recurso, mes) do update set usos = u.usos + 1;
  insert into public.play_uso_operacoes (user_id, recurso, operacao_id, offline, superficie)
  values (v_user, p_recurso, p_operacao_id, v_offline, coalesce(p_superficie, 'app'));

  v_usado := v_usado + 1;
  return query select true, null::text, v_lim, v_usado,
    case when v_lim is null then null else greatest(v_lim - v_usado, 0) end;
end;
$$;

-- ---------------------------------------------------------------------------
-- Eventos da RevenueCat e reconciliacao (so service_role)
-- ---------------------------------------------------------------------------

-- Nucleo: aplica um evento (ou uma linha da foto da API) a uma conta que
-- existe. Devolve {resultado, detalhe}. Usado pelo webhook, pela vinculacao
-- de pendentes e por play_reconciliar. Regras: recibo de outra conta e
-- conflito; evento mais antigo que o ultimo e atrasado (mas o teste de 7
-- dias ainda fica marcado); Sandbox so vale para testador.
create or replace function public.play_processar_evento(p_evento jsonb, p_user uuid)
returns text[] language plpgsql security definer set search_path = '' as $$
declare
  v_id text := p_evento ->> 'event_id';
  v_tipo text := p_evento ->> 'tipo';
  v_amb text := p_evento ->> 'ambiente';
  v_tx text := nullif(p_evento ->> 'original_transaction_id', '');
  v_prod text := nullif(p_evento ->> 'produto_base', '');
  v_periodo text := nullif(p_evento ->> 'periodo_tipo', '');
  v_loja text := nullif(p_evento ->> 'loja', '');
  v_ts timestamptz := (p_evento ->> 'evento_ts')::timestamptz;
  v_expira timestamptz := nullif(p_evento ->> 'expira_em', '')::timestamptz;
  v_carencia timestamptz := nullif(p_evento ->> 'carencia_ate', '')::timestamptz;
  v_estado text;
  v_plano text;
  v_linha public.play_assinaturas;
  v_achou boolean;
  v_conta public.play_contas;
  v_res text := 'processado';
  v_det text;
begin
  v_estado := coalesce(nullif(p_evento ->> 'estado', ''),
    public.play_estado_do_tipo(v_tipo, coalesce((p_evento ->> 'reembolso')::boolean, false)));

  if not public.play_ambiente_vale(p_user, v_amb) then
    return array['ignorado', 'sandbox_fora_da_lista'];
  elsif v_estado is null then
    return array['ignorado', 'informativo'];
  elsif v_tx is null then
    return array['ignorado', 'sem_recibo'];
  end if;

  if v_prod is not null then
    select p.plano into v_plano from public.play_produtos p where p.produto_base = v_prod;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('play_recibo:' || v_amb || ':' || v_tx, 0));
  select * into v_linha from public.play_assinaturas a
  where a.ambiente = v_amb and a.original_transaction_id = v_tx
  for update;
  v_achou := found;

  if v_achou and v_linha.user_id <> p_user then
    return array['conflito', 'recibo_de_outra_conta'];
  end if;

  if v_achou and v_linha.ultimo_evento_ts > v_ts then
    -- Teste que chega depois da renovacao continua contando como usado (L5).
    if v_estado = 'active' and v_periodo = 'TRIAL' then
      update public.play_contas
      set teste_usado_em = v_ts, teste_plano = v_plano, teste_recibo = v_tx
      where user_id = p_user and teste_usado_em is null;
    end if;
    return array['atrasado', 'evento_mais_antigo_que_o_ultimo'];
  end if;

  if v_prod is not null and v_plano is null then v_det := 'produto_desconhecido'; end if;
  perform public.play_garantir_conta(p_user, 'compra');

  -- 7 dias gratis: uma vez por conta do Grana.
  if v_estado = 'active' and v_periodo = 'TRIAL' then
    select * into v_conta from public.play_contas where user_id = p_user for update;
    if v_conta.teste_usado_em is not null and v_conta.teste_recibo is distinct from v_tx then
      v_estado := 'teste_negado'; v_res := 'teste_negado'; v_det := 'teste_ja_usado';
    else
      update public.play_contas
      set teste_usado_em = coalesce(teste_usado_em, v_ts),
          teste_plano = coalesce(teste_plano, v_plano),
          teste_recibo = coalesce(teste_recibo, v_tx)
      where user_id = p_user;
    end if;
  elsif v_achou and v_linha.estado = 'teste_negado' and v_estado in ('canceled', 'paused')
        and coalesce(v_periodo, v_linha.periodo_tipo) = 'TRIAL' then
    v_estado := 'teste_negado';
  end if;

  if not v_achou then
    insert into public.play_assinaturas (
      user_id, ambiente, loja, original_transaction_id, produto_id, plano, estado,
      periodo_tipo, expira_em, carencia_ate, ultimo_evento_ts, ultimo_evento_id)
    values (
      p_user, v_amb, v_loja, v_tx, v_prod, v_plano, v_estado, v_periodo, v_expira,
      case when v_estado = 'billing_issue' then coalesce(v_carencia, v_expira) end,
      v_ts, v_id);
  else
    update public.play_assinaturas set
      loja = coalesce(v_loja, loja),
      produto_id = coalesce(v_prod, produto_id),
      plano = case when v_prod is not null then v_plano else plano end,
      estado = v_estado,
      periodo_tipo = coalesce(v_periodo, periodo_tipo),
      expira_em = coalesce(v_expira, expira_em),
      carencia_ate = case when v_estado = 'billing_issue' then coalesce(v_carencia, v_expira, expira_em) end,
      ultimo_evento_ts = v_ts,
      ultimo_evento_id = v_id,
      atualizado_em = now()
    where id = v_linha.id;
  end if;
  return array[v_res, v_det];
end;
$$;

-- Reaplica, em ordem de evento_ts, os pendentes que a RevenueCat liga a esta
-- conta: mesmo id anonimo (alias ou transferred_from) ou mesmo recibo.
-- Devolve {vinculados, conflitos}.
create or replace function public.play_vincular_pendentes(p_user uuid, p_ids text[], p_amb text, p_tx text)
returns integer[] language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_r text[];
  v_n integer := 0;
  v_c integer := 0;
begin
  for r in
    select e.event_id, e.pendente from public.play_eventos e
    where e.estado = 'pendente'
      and ((cardinality(coalesce(p_ids, '{}')) > 0 and e.ids_rc && p_ids)
        or (p_tx is not null and e.ambiente = p_amb and e.original_transaction_id = p_tx))
    order by e.evento_ts, e.event_id
    for update
  loop
    v_r := public.play_processar_evento(r.pendente, p_user);
    v_n := v_n + 1;
    if v_r[1] = 'conflito' then
      -- Recibo de outra conta: segue pendente para o dono (mesmo recibo) ou a
      -- reconciliacao dele; a conta que tentou vincular nao ganha nada.
      v_c := v_c + 1;
      update public.play_eventos set detalhe = 'conflito_ao_vincular' where event_id = r.event_id;
    else
      update public.play_eventos
      set estado = v_r[1], detalhe = coalesce(v_r[2], 'pendente_vinculado'),
          user_id = p_user, pendente = null, ids_rc = null
      where event_id = r.event_id;
    end if;
  end loop;
  return array[v_n, v_c];
end;
$$;

create or replace function public.play_aplicar_evento(p_evento jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_id text := p_evento ->> 'event_id';
  v_hash text := p_evento ->> 'corpo_hash';
  v_tipo text := p_evento ->> 'tipo';
  v_amb text := p_evento ->> 'ambiente';
  v_tx text := nullif(p_evento ->> 'original_transaction_id', '');
  v_ts timestamptz;
  v_user uuid;
  v_ids text[] := '{}';
  v_de text[] := '{}';
  v_hash_antigo text;
  v_r text[];
  v_v integer[];
  v_res text;
  v_det text;
begin
  begin
    v_ts := (p_evento ->> 'evento_ts')::timestamptz;
    perform nullif(p_evento ->> 'expira_em', '')::timestamptz, nullif(p_evento ->> 'carencia_ate', '')::timestamptz;
    v_user := nullif(p_evento ->> 'user_id', '')::uuid;
    if jsonb_typeof(p_evento -> 'ids_rc') = 'array' then
      select coalesce(array_agg(distinct x), '{}') into v_ids
      from jsonb_array_elements_text(p_evento -> 'ids_rc') x where length(x) between 1 and 300;
    end if;
    if jsonb_typeof(p_evento -> 'transferido_de') = 'array' then
      select coalesce(array_agg(distinct x), '{}') into v_de
      from jsonb_array_elements_text(p_evento -> 'transferido_de') x where length(x) between 1 and 300;
    end if;
  exception when others then
    raise exception 'evento_invalido' using errcode = '22023';
  end;
  if v_id is null or length(v_id) not between 1 and 200 or v_hash is null or v_tipo is null or v_ts is null
     or cardinality(v_ids) > 50 or cardinality(v_de) > 50 then
    raise exception 'evento_invalido' using errcode = '22023';
  end if;

  -- Idempotencia: o mesmo id chega de novo nas retentativas.
  insert into public.play_eventos (event_id, corpo_hash, tipo, ambiente, user_id, original_transaction_id, evento_ts, estado)
  values (v_id, v_hash, v_tipo, v_amb, v_user, v_tx, v_ts, 'recebido')
  on conflict (event_id) do nothing;
  if not found then
    select e.corpo_hash into v_hash_antigo from public.play_eventos e where e.event_id = v_id;
    return case when v_hash_antigo = v_hash then 'duplicado' else 'conflito_hash' end;
  end if;

  if v_tipo = 'TEST' then
    v_res := 'ignorado'; v_det := 'evento_de_teste';
  elsif v_amb is null or v_amb not in ('PRODUCTION', 'SANDBOX') then
    v_res := 'ignorado'; v_det := 'ambiente_desconhecido';
  elsif v_user is null then
    -- Compra ou restauracao antes do logIn (M1): fica guardada, sem dar plano,
    -- ate a conta aparecer. Nunca vira plano so por pedido do app.
    if v_tipo <> 'TRANSFER' and v_tx is not null and cardinality(v_ids) > 0
       and public.play_estado_do_tipo(v_tipo, coalesce((p_evento ->> 'reembolso')::boolean, false)) is not null then
      update public.play_eventos set estado = 'pendente', detalhe = 'aguardando_conta',
        ids_rc = v_ids, pendente = p_evento - 'estado'
      where event_id = v_id;
      return 'pendente';
    end if;
    v_res := 'ignorado'; v_det := 'sem_conta';
  elsif not exists (select 1 from auth.users u where u.id = v_user) then
    v_res := 'ignorado'; v_det := 'sem_conta';
  elsif v_tipo = 'TRANSFER' then
    -- Recibo nunca muda de conta sozinho: so os pendentes dos ids de origem
    -- (sem dono ainda) vao para a conta de destino.
    v_v := public.play_vincular_pendentes(v_user, v_de, null, null);
    if v_v[1] = 0 then
      v_res := 'conflito'; v_det := 'transferencia_nao_automatica';
    elsif v_v[2] > 0 then
      v_res := 'conflito'; v_det := 'recibo_de_outra_conta';
    else
      v_res := 'processado'; v_det := 'pendentes_vinculados';
    end if;
  else
    perform public.play_vincular_pendentes(v_user, array_remove(v_ids, v_user::text), v_amb, v_tx);
    v_r := public.play_processar_evento(p_evento - 'estado', v_user);
    v_res := v_r[1]; v_det := v_r[2];
  end if;

  update public.play_eventos set estado = v_res, detalhe = v_det where event_id = v_id;
  return v_res;
end;
$$;

-- Freio da play-reconciliar: no maximo uma consulta a RevenueCat por conta
-- a cada 60 s. true = pode consultar agora.
create or replace function public.play_reconciliar_reservar(p_user uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_user is null then return false; end if;
  insert into public.play_reconciliacoes as r (user_id, ultima_em) values (p_user, now())
  on conflict (user_id) do update set ultima_em = excluded.ultima_em
  where r.ultima_em < now() - interval '60 seconds';
  return found;
end;
$$;

-- Reconciliacao (M1): a Edge Function play-reconciliar le, com chave secreta,
-- as assinaturas da conta na RevenueCat (o uid vem do JWT, nunca do corpo) e
-- manda a foto. Mesmas regras do webhook: recibo de outra conta e conflito,
-- foto mais antiga que o ultimo evento nao desfaz nada.
-- p_foto: {consultado_em, assinaturas: [{original_transaction_id, produto_base,
--   ambiente, loja, periodo_tipo, estado, expira_em, carencia_ate}]}
create or replace function public.play_reconciliar(p_user uuid, p_foto jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_ts timestamptz;
  a jsonb;
  v_r text[];
  v_p integer := 0;
  v_c integer := 0;
  v_a integer := 0;
  v_i integer := 0;
begin
  if p_user is null or not exists (select 1 from auth.users u where u.id = p_user) then
    raise exception 'conta_invalida' using errcode = '22023';
  end if;
  begin
    v_ts := (p_foto ->> 'consultado_em')::timestamptz;
  exception when others then
    raise exception 'foto_invalida' using errcode = '22023';
  end;
  if v_ts is null or v_ts > statement_timestamp() + interval '5 minutes'
     or jsonb_typeof(p_foto -> 'assinaturas') is distinct from 'array'
     or jsonb_array_length(p_foto -> 'assinaturas') > 50 then
    raise exception 'foto_invalida' using errcode = '22023';
  end if;

  -- Valida tudo antes de aplicar qualquer linha.
  for a in select x from jsonb_array_elements(p_foto -> 'assinaturas') x loop
    if jsonb_typeof(a) is distinct from 'object'
       or coalesce(a ->> 'estado', '') not in ('active', 'canceled', 'billing_issue', 'paused', 'expired', 'refunded')
       or coalesce(a ->> 'ambiente', '') not in ('PRODUCTION', 'SANDBOX')
       or length(coalesce(a ->> 'original_transaction_id', '')) not between 1 and 300 then
      raise exception 'assinatura_invalida' using errcode = '22023';
    end if;
    begin
      perform nullif(a ->> 'expira_em', '')::timestamptz, nullif(a ->> 'carencia_ate', '')::timestamptz;
    exception when others then
      raise exception 'assinatura_invalida' using errcode = '22023';
    end;
  end loop;

  for a in select x from jsonb_array_elements(p_foto -> 'assinaturas') x loop
    v_r := public.play_processar_evento(jsonb_build_object(
      'event_id', 'reconciliacao:' || v_ts::text,
      'tipo', 'RECONCILIACAO',
      'estado', a ->> 'estado',
      'ambiente', a ->> 'ambiente',
      'loja', a ->> 'loja',
      'original_transaction_id', a ->> 'original_transaction_id',
      'produto_base', a ->> 'produto_base',
      'periodo_tipo', a ->> 'periodo_tipo',
      'evento_ts', v_ts,
      'expira_em', a ->> 'expira_em',
      'carencia_ate', a ->> 'carencia_ate'), p_user);
    if v_r[1] in ('processado', 'teste_negado', 'atrasado') then
      if v_r[1] = 'atrasado' then v_a := v_a + 1; else v_p := v_p + 1; end if;
      -- O recibo e desta conta: pendentes dele ficam resolvidos.
      update public.play_eventos
      set estado = 'reconciliado', detalhe = 'reconciliado_pela_api', user_id = p_user, pendente = null, ids_rc = null
      where estado = 'pendente' and ambiente = a ->> 'ambiente'
        and original_transaction_id = a ->> 'original_transaction_id';
    elsif v_r[1] = 'conflito' then
      v_c := v_c + 1;
    else
      v_i := v_i + 1;
    end if;
  end loop;

  return jsonb_build_object('processadas', v_p, 'conflitos', v_c, 'atrasadas', v_a, 'ignoradas', v_i,
    'plano', public.play_plano_efetivo(p_user));
end;
$$;

-- Permissoes: interno fechado; app so nas tres RPCs; servico no webhook e na reconciliacao.
revoke all on function public.play_mes_sp() from public, anon;
revoke all on function public.play_limite_de(text, text) from public, anon, authenticated;
revoke all on function public.play_ambiente_vale(uuid, text) from public, anon, authenticated;
revoke all on function public.play_estado_do_tipo(text, boolean) from public, anon, authenticated;
revoke all on function public.play_plano_efetivo(uuid) from public, anon, authenticated;
revoke all on function public.play_cortesia_anual(uuid) from public, anon, authenticated;
revoke all on function public.play_garantir_conta(uuid, text) from public, anon, authenticated;
revoke all on function public.play_uso_atual(uuid, text, text) from public, anon, authenticated;
revoke all on function public.play_estado() from public, anon;
revoke all on function public.play_aderir() from public, anon;
revoke all on function public.consumir_uso_plano(text, text, text, boolean, integer) from public, anon;
revoke all on function public.play_processar_evento(jsonb, uuid) from public, anon, authenticated;
revoke all on function public.play_vincular_pendentes(uuid, text[], text, text) from public, anon, authenticated;
revoke all on function public.play_aplicar_evento(jsonb) from public, anon, authenticated;
revoke all on function public.play_reconciliar_reservar(uuid) from public, anon, authenticated;
revoke all on function public.play_reconciliar(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.play_mes_sp() to authenticated, service_role;
grant execute on function public.play_estado() to authenticated;
grant execute on function public.play_aderir() to authenticated;
grant execute on function public.consumir_uso_plano(text, text, text, boolean, integer) to authenticated;
grant execute on function public.play_aplicar_evento(jsonb) to service_role;
grant execute on function public.play_reconciliar_reservar(uuid) to service_role;
grant execute on function public.play_reconciliar(uuid, jsonb) to service_role;
