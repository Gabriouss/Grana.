-- Pareamento do WhatsApp só com o canal ligado, leitura das tabelas do app só
-- para quem está logado e conquistas restritas à própria pessoa logada.
begin;
set local lock_timeout = '3s';
set local search_path = pg_catalog;

-- Mesma RPC de produção. Verificar o canal antes de remover um vínculo anterior.
create or replace function public.criar_pareamento_whatsapp()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_bytes bytea;
  v_code text;
  v_hash text;
  v_id uuid;
  v_attempt integer := 0;
begin
  if v_user is null then
    raise exception 'Não autenticado' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.feature_flags f where f.key = 'whatsapp' and f.enabled = true
  ) then
    raise exception 'Canal indisponível' using errcode = '42501';
  end if;

  delete from public.whatsapp_links where user_id = v_user;

  loop
    v_attempt := v_attempt + 1;
    v_bytes := extensions.gen_random_bytes(4);
    v_code := lpad((
      100000 + (
        (
          get_byte(v_bytes, 0)::bigint * 16777216
          + get_byte(v_bytes, 1)::bigint * 65536
          + get_byte(v_bytes, 2)::bigint * 256
          + get_byte(v_bytes, 3)::bigint
        ) % 900000
      )
    )::text, 6, '0');
    v_hash := encode(extensions.digest(v_code, 'sha256'), 'hex');
    exit when not exists (
      select 1 from public.whatsapp_links l where l.pairing_code = v_hash
    );
    if v_attempt >= 8 then
      raise exception 'Não foi possível gerar código único';
    end if;
  end loop;

  insert into public.whatsapp_links (
    user_id, phone, pairing_code, verified, pairing_expires_at, updated_at
  ) values (
    v_user, null, v_hash, false,
    statement_timestamp() + interval '15 minutes', statement_timestamp()
  ) returning id into v_id;

  return jsonb_build_object(
    'id', v_id,
    'user_id', v_user,
    'phone', null,
    'pairing_code', v_code,
    'verified', false,
    'verified_at', null,
    'created_at', statement_timestamp(),
    'pairing_expires_at', statement_timestamp() + interval '15 minutes'
  );
end;
$$;
revoke all on function public.criar_pareamento_whatsapp() from public, anon;
grant execute on function public.criar_pareamento_whatsapp() to authenticated, service_role;

-- Lista fechada obtida do catálogo. Nenhuma leitura de authenticated é revogada.
revoke select on table
  public.app_release, public.assistant_memory, public.assistant_messages,
  public.bills, public.budgets, public.categories,
  public.credit_card_invoices, public.credit_cards, public.feedbacks,
  public.goals, public.push_tokens, public.subscriptions,
  public.transactions, public.user_achievements, public.user_gamification,
  public.wallets, public.whatsapp_links, public.whatsapp_pending
from anon;

drop policy if exists "usuário vê e grava só suas conquistas" on public.user_achievements;
create policy "usuário vê e grava só suas conquistas" on public.user_achievements
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
commit;
