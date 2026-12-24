-- Pendente, NAO aplicada. Depende de 20261223120000_play_assinatura_direitos.sql.
-- Limites do plano checados no servidor:
--   * Granabo e voz dentro de consumir_cota_ia (mesma RPC que o app e o widget
--     ja chamam pela processar-lancamento-voz e pelo assistente-financeiro;
--     nenhuma Edge Function muda).
--   * Cartoes, carteiras, cofrinhos e 3.000 lancamentos/mes por gatilho antes
--     do INSERT. So criacao: quem perde o plano continua vendo e editando.
--
-- Quem nao participa do modelo novo (play_plano_efetivo nulo ou 'legado')
-- segue byte a byte a regra de hoje: o corpo abaixo e o publicado
-- (md5(prosrc) c11028b40506df8f814cc4001e002ff1) com dois desvios que so
-- valem para a coorte: o teto mensal do Granabo vem do plano e a voz conta
-- no mes do plano.

create or replace function public.consumir_cota_ia(p_tipo text)
returns table (
  permitido boolean,
  motivo text,
  minuto_restante integer,
  dia_restante integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_minuto_inicio timestamptz := date_trunc('minute', statement_timestamp());
  v_dia_inicio date := (statement_timestamp() at time zone 'America/Sao_Paulo')::date;
  v_minuto_limite integer;
  v_dia_limite integer;
  -- Decisao 19: Anual vitalicio para as contas atuais. Unico limite mensal.
  c_assistente_mes constant integer := 200;
  v_assistente_mes integer := 200;
  v_mes_inicio date := date_trunc('month', statement_timestamp() at time zone 'America/Sao_Paulo')::date;
  v_mes_usos integer;
  v_linha public.ai_usage_counters;
  v_minuto_usos integer;
  v_dia_usos integer;
  v_plano text;
  v_coorte boolean;
  v_voz_limite integer;
  v_voz_usos integer;
  v_reserva record;
begin
  if v_user is null then
    raise exception 'Não autenticado' using errcode = '42501';
  end if;

  if p_tipo = 'assistente' then
    v_minuto_limite := 10;
    v_dia_limite := null; -- Granabo nao tem cota diaria.
  elsif p_tipo = 'voz' then
    v_minuto_limite := 12;
    v_dia_limite := 60;
  else
    raise exception 'Tipo de cota inválido' using errcode = '22023';
  end if;

  v_plano := public.play_plano_efetivo(v_user);
  v_coorte := coalesce(v_plano in ('gratis', 'mensal', 'semestral', 'anual'), false);
  if v_coorte and p_tipo = 'assistente' then
    v_assistente_mes := coalesce(public.play_limite_de(v_plano, 'granabo'), c_assistente_mes);
  end if;

  insert into public.ai_usage_counters (
    user_id, tipo, minuto_inicio, dia_inicio
  ) values (
    v_user, p_tipo, v_minuto_inicio, v_dia_inicio
  ) on conflict (user_id, tipo) do nothing;

  select * into v_linha
  from public.ai_usage_counters
  where user_id = v_user and tipo = p_tipo
  for update;

  v_minuto_usos := case
    when v_linha.minuto_inicio = v_minuto_inicio then v_linha.minuto_usos
    else 0
  end;
  if p_tipo = 'assistente' then
    v_mes_usos := case when v_linha.mes_inicio = v_mes_inicio then v_linha.mes_usos else 0 end;
    if v_mes_usos >= v_assistente_mes then
      return query select false, 'mes', greatest(v_minuto_limite - v_minuto_usos, 0), 0;
      return;
    end if;
    if v_minuto_usos >= v_minuto_limite then
      return query select false, 'minuto', 0, greatest(v_assistente_mes - v_mes_usos, 0);
      return;
    end if;
    update public.ai_usage_counters
    set minuto_inicio = v_minuto_inicio,
        minuto_usos = v_minuto_usos + 1,
        mes_inicio = v_mes_inicio,
        mes_usos = v_mes_usos + 1,
        atualizado_em = statement_timestamp()
    where user_id = v_user and tipo = p_tipo;
    -- Mantem a assinatura da RPC; o quarto campo legado e o saldo do mes no assistente.
    return query select true, null::text,
      greatest(v_minuto_limite - v_minuto_usos - 1, 0),
      greatest(v_assistente_mes - v_mes_usos - 1, 0);
    return;
  end if;

  v_dia_usos := case
    when v_linha.dia_inicio = v_dia_inicio then v_linha.dia_usos
    else 0
  end;

  if v_dia_usos >= v_dia_limite then
    update public.ai_usage_counters
    set minuto_inicio = v_minuto_inicio,
        minuto_usos = v_minuto_usos,
        dia_inicio = v_dia_inicio,
        dia_usos = v_dia_usos,
        atualizado_em = statement_timestamp()
    where user_id = v_user and tipo = p_tipo;
    return query select false, 'dia', greatest(v_minuto_limite - v_minuto_usos, 0), 0;
    return;
  end if;

  if v_minuto_usos >= v_minuto_limite then
    update public.ai_usage_counters
    set minuto_inicio = v_minuto_inicio,
        minuto_usos = v_minuto_usos,
        dia_inicio = v_dia_inicio,
        dia_usos = v_dia_usos,
        atualizado_em = statement_timestamp()
    where user_id = v_user and tipo = p_tipo;
    return query select false, 'minuto', 0, greatest(v_dia_limite - v_dia_usos, 0);
    return;
  end if;

  -- Coorte Play: um contador de voz para app e widget, mesma decisao nas duas
  -- entradas. Se o app reservou a operacao antes (consumir_uso_plano 'voz'),
  -- a reserva ja contou e libera ate 2 transcricoes (uma retentativa); a
  -- capturada offline vale por 7 dias e passa mesmo acima do limite.
  if v_coorte then
    select o.operacao_id into v_reserva
    from public.play_uso_operacoes o
    where o.user_id = v_user and o.recurso = 'voz' and o.transcricoes < 2
      and o.criado_em > statement_timestamp()
        - case when o.offline then interval '7 days' else interval '30 minutes' end
    order by o.criado_em
    limit 1
    for update;
    if found then
      update public.play_uso_operacoes set transcricoes = transcricoes + 1
      where user_id = v_user and recurso = 'voz' and operacao_id = v_reserva.operacao_id;
    else
      v_voz_limite := public.play_limite_de(v_plano, 'voz');
      insert into public.play_uso_mensal (user_id, recurso, mes, usos)
      values (v_user, 'voz', v_mes_inicio, 0)
      on conflict (user_id, recurso, mes) do nothing;
      select u.usos into v_voz_usos from public.play_uso_mensal u
      where u.user_id = v_user and u.recurso = 'voz' and u.mes = v_mes_inicio
      for update;
      if v_voz_limite is not null and v_voz_usos >= v_voz_limite then
        return query select false, 'mes', greatest(v_minuto_limite - v_minuto_usos, 0), 0;
        return;
      end if;
      update public.play_uso_mensal set usos = usos + 1
      where user_id = v_user and recurso = 'voz' and mes = v_mes_inicio;
    end if;
  end if;

  update public.ai_usage_counters
  set minuto_inicio = v_minuto_inicio,
      minuto_usos = v_minuto_usos + 1,
      dia_inicio = v_dia_inicio,
      dia_usos = v_dia_usos + 1,
      atualizado_em = statement_timestamp()
  where user_id = v_user and tipo = p_tipo;

  return query select true, null::text,
    greatest(v_minuto_limite - v_minuto_usos - 1, 0),
    greatest(v_dia_limite - v_dia_usos - 1, 0);
end;
$$;

revoke all on function public.consumir_cota_ia(text) from public, anon;
grant execute on function public.consumir_cota_ia(text) to authenticated;

-- Gatilho de criacao. Erro P0001 'limite_do_plano:<recurso>'.
create or replace function public.play_limitar_criacao()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plano text;
  v_recurso text;
  v_limite integer;
  v_qtd integer;
begin
  if new.user_id is null then return new; end if;
  v_plano := public.play_plano_efetivo(new.user_id);
  if v_plano is null or v_plano not in ('gratis', 'mensal', 'semestral', 'anual') then
    return new;
  end if;
  v_recurso := case tg_table_name
    when 'credit_cards' then 'cartoes'
    when 'wallets' then 'carteiras'
    when 'goals' then 'cofrinhos'
    when 'transactions' then 'lancamentos'
  end;
  v_limite := public.play_limite_de(v_plano, v_recurso);

  if tg_table_name = 'transactions' then
    -- So confere. A contagem fica no gatilho AFTER (play_contar_lancamento),
    -- que nao roda quando o upsert da fila cai no ON CONFLICT DO NOTHING (L5).
    -- Bloqueia so a criacao direta online: linha gerada por recorrencia
    -- (parent_id) ou vinda da fila do aparelho (client_request_id) passa
    -- mesmo acima do limite.
    if v_limite is null or new.parent_id is not null or new.client_request_id is not null then
      return new;
    end if;
    perform pg_advisory_xact_lock(hashtextextended(new.user_id::text || ':lancamentos', 0));
    select u.usos into v_qtd from public.play_uso_mensal u
    where u.user_id = new.user_id and u.recurso = 'lancamentos' and u.mes = public.play_mes_sp();
    if coalesce(v_qtd, 0) >= v_limite then
      raise exception 'limite_do_plano:lancamentos' using errcode = 'P0001';
    end if;
    return new;
  end if;

  -- A Principal e criada pelo proprio app; ela entra na conta, nunca e barrada.
  -- (if aninhado: o PL/pgSQL resolve new.is_default mesmo com a 1a condicao falsa)
  if tg_table_name = 'wallets' then
    if coalesce(new.is_default, false) then return new; end if;
  end if;
  if v_limite is null then return new; end if;

  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text || ':' || v_recurso, 0));
  execute format('select count(*) from public.%I where user_id = $1', tg_table_name)
    into v_qtd using new.user_id;
  if v_qtd >= v_limite then
    raise exception 'limite_do_plano:%', v_recurso using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke all on function public.play_limitar_criacao() from public, anon, authenticated;

drop trigger if exists play_limitar_criacao on public.credit_cards;
create trigger play_limitar_criacao before insert on public.credit_cards
  for each row execute function public.play_limitar_criacao();
drop trigger if exists play_limitar_criacao on public.wallets;
create trigger play_limitar_criacao before insert on public.wallets
  for each row execute function public.play_limitar_criacao();
drop trigger if exists play_limitar_criacao on public.goals;
create trigger play_limitar_criacao before insert on public.goals
  for each row execute function public.play_limitar_criacao();
drop trigger if exists play_limitar_criacao on public.transactions;
create trigger play_limitar_criacao before insert on public.transactions
  for each row execute function public.play_limitar_criacao();

-- Conta o lancamento so quando a linha entra de verdade (AFTER INSERT nao
-- dispara para linha descartada pelo ON CONFLICT DO NOTHING da fila).
create or replace function public.play_contar_lancamento()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.user_id is null then return null; end if;
  if coalesce(public.play_plano_efetivo(new.user_id), '') not in ('gratis', 'mensal', 'semestral', 'anual') then
    return null;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text || ':lancamentos', 0));
  insert into public.play_uso_mensal as u (user_id, recurso, mes, usos)
  values (new.user_id, 'lancamentos', public.play_mes_sp(), 1)
  on conflict (user_id, recurso, mes) do update set usos = u.usos + 1;
  return null;
end;
$$;

revoke all on function public.play_contar_lancamento() from public, anon, authenticated;

drop trigger if exists play_contar_lancamento on public.transactions;
create trigger play_contar_lancamento after insert on public.transactions
  for each row execute function public.play_contar_lancamento();
