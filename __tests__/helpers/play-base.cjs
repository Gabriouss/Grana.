// Base fiel a producao para os testes da assinatura Play (PGlite).
// Colunas e checks de subscriptions, acesso_ate_efetivo, tolerancia_renovacao,
// tem_assinatura_ativa e as tabelas que os gatilhos de limite tocam.
const BASE = `
create role anon; create role authenticated; create role service_role bypassrls;
grant usage on schema public to anon, authenticated, service_role;
create schema auth; grant usage on schema auth to authenticated, service_role;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
create table auth.users(id uuid primary key, email text, created_at timestamptz not null default now());
create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  provider text not null default 'kiwify' check (provider in ('kiwify','cakto','interno')),
  provider_order_id text not null, email_compra text not null, plan text,
  status text not null default 'active' check (status in ('active','past_due','canceled','refunded','chargeback','expired')),
  access_until timestamptz not null, grace_until timestamptz,
  activation_token text not null default md5(random()::text), activated_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  provider_subscription_id text, last_event_at timestamptz, last_event_id text, last_event_metadata jsonb,
  activation_token_hash text, activation_expires_at timestamptz, cobranca_vinculo_encerrado_em timestamptz,
  unique (provider, provider_order_id));
alter table public.subscriptions enable row level security;
create function public.tolerancia_renovacao() returns interval language sql immutable set search_path to '' as $$ select interval '72 hours' $$;
create function public.acesso_ate_efetivo(s public.subscriptions) returns timestamptz language sql stable set search_path to '' as $$
  select greatest(s.access_until,
    case when s.status = 'past_due' then s.grace_until end,
    case when s.status = 'active' and s.provider = 'cakto' and s.provider_subscription_id is not null
      then s.access_until + public.tolerancia_renovacao() end) $$;
create function public.tem_assinatura_ativa() returns boolean language sql stable security definer set search_path to '' as $$
  select (select auth.uid()) is not null and exists (select 1 from public.subscriptions s
    where s.user_id = (select auth.uid()) and public.acesso_ate_efetivo(s) >= statement_timestamp()) $$;
grant execute on function public.tem_assinatura_ativa() to authenticated;
create table public.ai_usage_counters (user_id uuid not null, tipo text not null check (tipo in ('assistente','voz')),
  minuto_inicio timestamptz not null, minuto_usos integer not null default 0,
  dia_inicio date not null, dia_usos integer not null default 0,
  atualizado_em timestamptz not null default now(), primary key (user_id, tipo));
create table public.credit_cards (id uuid primary key default gen_random_uuid(), user_id uuid not null, name text not null);
create table public.wallets (id uuid primary key default gen_random_uuid(), user_id uuid not null, name text not null, is_default boolean not null default false);
create table public.goals (id uuid primary key default gen_random_uuid(), user_id uuid not null, title text not null);
create table public.transactions (id uuid primary key default gen_random_uuid(), user_id uuid not null, amount numeric not null,
  parent_id uuid, client_request_id text, created_at timestamptz not null default now());
create unique index transactions_user_client_request_uidx on public.transactions (user_id, client_request_id);
`;

module.exports = { BASE };
