-- Banco de contatos da landing: aviso do app de iPhone (24/12/2026).
-- Proposta: marketing/Projetos/pacote-grana-openbot/Landing nova 2026-12-24/banco-de-contatos.md
-- Escopo aprovado pelo Gabriel: tabelas leads e leads_limite, função registrar_lead,
-- Edge Function registrar-lead e limpeza por pg_cron. Nada mais.
--
-- Ninguém além do service_role lê ou grava: sem policy, e grants retirados de
-- anon e authenticated. A única porta de escrita é a Edge Function, que chama
-- registrar_lead com a chave de serviço.
--
-- Prazo (decisão do Gabriel): quem pediu só o aviso sai 90 dias depois do
-- lançamento do app de iPhone ou 24 meses depois do cadastro, o que vier antes.
-- Quem aceitou novidades fica até pedir para sair. leads_limite: 2 dias.
-- A data de lançamento ainda não existe: o job chama leads_limpar(null), que só
-- aplica os 24 meses. Quando houver data, troca-se o comando do job para
-- leads_limpar('AAAA-MM-DD'::timestamptz) (ver o fim deste arquivo).
--
-- Reaplicável. Volta: supabase/volta/20261224140000_leads_aviso_iphone.volta.sql

create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (char_length(nome) between 2 and 80),
  email text not null check (char_length(email) <= 254 and email = lower(btrim(email))),
  celular text check (celular ~ '^[1-9]{2}9[0-9]{8}$'),
  interesse text not null default 'app_iphone' check (interesse in ('app_iphone')),
  origem text not null default 'landing' check (origem in ('landing')),
  utm jsonb not null default '{}'::jsonb check (jsonb_typeof(utm) = 'object' and pg_column_size(utm) <= 2048),
  sistema text not null default 'outro' check (sistema in ('iphone','android','computador','outro')),
  aviso_em timestamptz not null default now(),
  aviso_texto text not null,
  novidades boolean not null default false,
  novidades_em timestamptz,
  novidades_texto text,
  avisado_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint leads_email_interesse unique (email, interesse),
  constraint leads_novidades_prova check (not novidades or (novidades_em is not null and novidades_texto is not null))
);
create index if not exists leads_limpeza on public.leads (criado_em) where not novidades;

alter table public.leads enable row level security;
revoke all on public.leads from public, anon, authenticated;
grant select, insert, update, delete on public.leads to service_role;

-- Contador de envios por origem de rede. chave = HMAC do IP com o dia, feito na
-- Edge Function; o IP nunca chega ao banco. Prefixo 'h:' (hora) ou 'd:' (dia).
-- 'g:total' é o teto global do dia, somando todas as origens.
create table if not exists public.leads_limite (
  chave text not null check (chave ~ '^([hd]:[0-9a-f]{64}|g:total)$'),
  janela timestamptz not null,
  envios integer not null default 1,
  primary key (chave, janela)
);
create index if not exists leads_limite_janela on public.leads_limite (janela);

alter table public.leads_limite enable row level security;
revoke all on public.leads_limite from public, anon, authenticated;
grant select, insert, update, delete on public.leads_limite to service_role;

-- Conta o envio e grava ou atualiza o contato. Devolve 'ok' ou 'limite'.
-- A Edge Function responde igual para e-mail novo e repetido.
create or replace function public.registrar_lead(
  p_chave text,
  p_nome text,
  p_email text,
  p_celular text,
  p_novidades boolean,
  p_sistema text,
  p_utm jsonb,
  p_aviso_texto text,
  p_novidades_texto text
) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hora integer;
  v_dia integer;
  v_total integer;
  v_novidades boolean := coalesce(p_novidades, false);
begin
  if p_chave is null or p_chave !~ '^[0-9a-f]{64}$' then
    raise exception 'chave invalida' using errcode = '22023';
  end if;
  if p_aviso_texto is null or (v_novidades and p_novidades_texto is null) then
    raise exception 'versao do texto ausente' using errcode = '22023';
  end if;
  if btrim(coalesce(p_nome, '')) !~ '[[:alpha:]]' then
    raise exception 'nome invalido' using errcode = '22023';
  end if;

  insert into public.leads_limite as l (chave, janela)
  values ('h:' || p_chave, date_trunc('hour', now()))
  on conflict (chave, janela) do update set envios = l.envios + 1
  returning envios into v_hora;
  insert into public.leads_limite as l (chave, janela)
  values ('d:' || p_chave, date_trunc('day', now()))
  on conflict (chave, janela) do update set envios = l.envios + 1
  returning envios into v_dia;
  -- 30/hora e 100/dia por origem: folga para a rede compartilhada de operadora (CGNAT).
  if v_hora > 30 or v_dia > 100 then
    return 'limite';
  end if;
  -- Teto global (achado M1 do Auditor): mesmo trocando de rede, no máximo 1000
  -- cadastros por dia. Só conta o que passou do limite por origem.
  insert into public.leads_limite as l (chave, janela)
  values ('g:total', date_trunc('day', now()))
  on conflict (chave, janela) do update set envios = l.envios + 1
  returning envios into v_total;
  if v_total > 1000 then
    return 'limite';
  end if;

  insert into public.leads as l (
    nome, email, celular, utm, sistema, aviso_texto, novidades, novidades_em, novidades_texto
  ) values (
    btrim(p_nome),
    lower(btrim(p_email)),
    nullif(btrim(coalesce(p_celular, '')), ''),
    coalesce(p_utm, '{}'::jsonb),
    coalesce(p_sistema, 'outro'),
    p_aviso_texto,
    v_novidades,
    case when v_novidades then now() end,
    case when v_novidades then p_novidades_texto end
  )
  on conflict (email, interesse) do update set
    nome = excluded.nome,
    celular = coalesce(excluded.celular, l.celular),
    sistema = excluded.sistema,
    aviso_em = now(),
    aviso_texto = excluded.aviso_texto,
    -- Desmarcar não desliga: qualquer um pode digitar o e-mail de outra pessoa.
    novidades = l.novidades or excluded.novidades,
    novidades_em = case when l.novidades then l.novidades_em else excluded.novidades_em end,
    novidades_texto = case when l.novidades then l.novidades_texto else excluded.novidades_texto end,
    -- utm e origem ficam as do primeiro cadastro.
    atualizado_em = now();
  return 'ok';
end;
$$;

revoke all on function public.registrar_lead(text, text, text, text, boolean, text, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.registrar_lead(text, text, text, text, boolean, text, jsonb, text, text) to service_role;

-- Limpeza diária. Nunca apaga quem aceitou novidades.
create or replace function public.leads_limpar(p_lancamento_iphone timestamptz default null)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_leads integer;
  v_limite integer;
begin
  delete from public.leads
  where not novidades
    and (criado_em < now() - interval '24 months'
         or (p_lancamento_iphone is not null and now() >= p_lancamento_iphone + interval '90 days'));
  get diagnostics v_leads = row_count;
  delete from public.leads_limite where janela < now() - interval '2 days';
  get diagnostics v_limite = row_count;
  return jsonb_build_object('leads', v_leads, 'leads_limite', v_limite);
end;
$$;

revoke all on function public.leads_limpar(timestamptz) from public, anon, authenticated;

-- Job diário às 06:23 UTC (03:23 em Brasília). Reaplicável: desagenda só o próprio job.
-- PONTO DA DATA DE LANÇAMENTO: quando o app de iPhone sair, reagendar com
--   select cron.schedule('grana-limpa-leads', '23 6 * * *',
--     $c$select public.leads_limpar('AAAA-MM-DD'::timestamptz)$c$);
select cron.unschedule(jobid) from cron.job where jobname = 'grana-limpa-leads';
select cron.schedule('grana-limpa-leads', '23 6 * * *', $c$select public.leads_limpar(null)$c$);
