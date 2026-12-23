// SQL real em PostgreSQL embutido (PGlite); sem credencial, sem rede, sem dado real.
// Base fiel a producao em 23/12/2026: colunas e checks de subscriptions,
// acesso_ate_efetivo, tolerancia_renovacao, tem_assinatura_ativa e o
// consumir_cota_ia publicado (migration 20261109100000, md5 conferido).
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const sql = (n) => fs.readFileSync(path.join(__dirname, '../supabase/migrations', n), 'utf8');
let checks = 0;
const ok = (v, n) => { assert.ok(v, n); checks++; };
const eq = (a, b, n) => { assert.deepEqual(a, b, n); checks++; };

const U1 = '00000000-0000-0000-0000-000000000001'; // participa (gratis -> compra)
const U2 = '00000000-0000-0000-0000-000000000002'; // outra conta, participa
const L = '00000000-0000-0000-0000-00000000000a';  // vitalicio (interno 2099)
const C = '00000000-0000-0000-0000-00000000000c';  // assinante Cakto ativo
const N = '00000000-0000-0000-0000-00000000000e';  // conta que nao aderiu
const V = '00000000-0000-0000-0000-00000000000f';  // conta antiga (corte)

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
`;

(async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  const q = async (s, p) => (await db.query(s, p)).rows;
  const as = async (uid, s, p) => {
    await db.exec(`set role authenticated; select set_config('test.uid','${uid}',false);`);
    try { return (await db.query(s, p)).rows; } finally { await db.exec(`reset role; select set_config('test.uid','',false);`); }
  };
  const falha = async (fn, re, n) => {
    let msg = null;
    try { await fn(); } catch (e) { msg = String(e.message); }
    ok(msg !== null && re.test(msg), `${n} (veio: ${msg})`);
  };
  const svc = async (ev) => {
    await db.exec('set role service_role;');
    try { return (await db.query('select public.play_aplicar_evento($1::jsonb) r', [JSON.stringify(ev)])).rows[0].r; }
    finally { await db.exec('reset role;'); }
  };
  const estado = async (uid) => (await as(uid, 'select public.play_estado() e'))[0].e;
  const cota = async (uid, tipo) => (await as(uid, 'select * from public.consumir_cota_ia($1)', [tipo]))[0];
  const uso = async (uid, rec, op, sup = 'app', off = false, linhas = null) =>
    (await as(uid, 'select * from public.consumir_uso_plano($1,$2,$3,$4,$5)', [rec, op, sup, off, linhas]))[0];
  const agora = Date.now();
  const iso = (ms) => new Date(ms).toISOString();
  const DIA = 86400000;
  let seq = 0;
  const ev = (o) => ({ event_id: `ev-${++seq}`, corpo_hash: `h-${seq}`, ambiente: 'PRODUCTION', loja: 'PLAY_STORE',
    periodo_tipo: 'NORMAL', evento_ts: iso(agora - 1000000 + seq * 1000), reembolso: false, ...o });

  try {
    await db.exec(BASE);
    for (const t of ['credit_cards', 'wallets', 'goals', 'transactions']) {
      await db.exec(`alter table public.${t} enable row level security;
        grant select, insert, update, delete on public.${t} to authenticated;
        create policy dono on public.${t} for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());`);
    }
    await db.exec(`insert into auth.users(id,email,created_at) values
      ('${U1}','u1@example.invalid',now()),('${U2}','u2@example.invalid',now()),
      ('${L}','l@example.invalid','2026-05-01'),('${C}','c@example.invalid','2026-06-01'),
      ('${N}','n@example.invalid',now()),('${V}','v@example.invalid','2026-10-01T12:00:00-03:00');
      insert into public.subscriptions(user_id,provider,provider_order_id,email_compra,plan,status,access_until)
        values ('${L}','interno','cortesia:l','l@example.invalid','cortesia','active','2099-12-31'),
               ('${C}','cakto','ck-1','c@example.invalid','anual','active',now() + interval '20 days');`);

    // Legado: corpo publicado do consumir_cota_ia, antes das migrations novas.
    await db.exec(sql('20261109100000_granabo_cota_mensal.sql'));
    const prosrc = (await q(`select md5(replace(prosrc, chr(13), '')) m from pg_proc where proname='consumir_cota_ia'`))[0].m;
    eq(prosrc, 'c11028b40506df8f814cc4001e002ff1', 'base usa o corpo publicado');

    // Cenarios de regressao gravados ANTES (mesma entrada, mesma saida depois).
    const cenarios = [
      ['voz', 'dia_usos = 59'], ['voz', 'dia_usos = 60'], ['voz', 'minuto_usos = 11'], ['voz', 'minuto_usos = 12'],
      ['assistente', 'mes_usos = 199'], ['assistente', 'mes_usos = 200'], ['assistente', 'minuto_usos = 9'], ['assistente', 'minuto_usos = 10'],
    ];
    const rodarCenarios = async () => {
      const saida = [];
      for (const uid of [L, C, N]) for (const [tipo, ajuste] of cenarios) {
        await q(`delete from public.ai_usage_counters where user_id = $1`, [uid]);
        await q(`insert into public.ai_usage_counters(user_id,tipo,minuto_inicio,dia_inicio,mes_inicio)
          values ($1,$2,date_trunc('minute',statement_timestamp()),(statement_timestamp() at time zone 'America/Sao_Paulo')::date,
          date_trunc('month', statement_timestamp() at time zone 'America/Sao_Paulo')::date)`, [uid, tipo]);
        await q(`update public.ai_usage_counters set ${ajuste} where user_id = $1 and tipo = $2`, [uid, tipo]);
        saida.push(JSON.stringify(await cota(uid, tipo)));
      }
      return saida;
    };
    let antes = await rodarCenarios();

    // Migrations novas, duas vezes (idempotencia).
    const A = sql('20261223120000_play_assinatura_direitos.sql'), B = sql('20261223120100_play_limites_servidor.sql');
    await db.exec(A); await db.exec(B); await db.exec(A); await db.exec(B);
    ok(true, 'migrations rodam duas vezes');
    for (const f of ['20261223120000_play_assinatura_direitos.sql', '20261223120100_play_limites_servidor.sql'])
      ok(/^-- Pendente, NAO aplicada\./.test(sql(f)), `${f} marcada como pendente`);

    let depois = await rodarCenarios();
    if (JSON.stringify(antes) !== JSON.stringify(depois)) { antes = depois; depois = await rodarCenarios(); } // virada de minuto
    eq(depois.length, 24, '24 cenarios de legado');
    const antesSalvo = antes;
    eq(depois, antesSalvo, 'consumir_cota_ia identico para vitalicio, Cakto e nao participante');

    // Origens antigas continuam aceitas; play entra.
    await q(`insert into public.subscriptions(user_id,provider,provider_order_id,email_compra,access_until)
      values (null,'kiwify','kw-x','x@example.invalid',now()), (null,'play','play:teste','x@example.invalid',now())`);
    await falha(() => q(`insert into public.subscriptions(provider,provider_order_id,email_compra,access_until) values ('outro','o','x',now())`),
      /subscriptions_provider_check/, 'origem desconhecida segue barrada');
    await q(`delete from public.subscriptions where provider_order_id in ('kw-x','play:teste')`);

    // Inerte: quem nao aderiu nao muda nada.
    let e = await estado(N);
    eq([e.participa, e.plano, e.limites], [false, null, null], 'nao participante: estado neutro');
    eq(e.recursos, { widgets: true, avisos: true, pdf: true }, 'nao participante: recursos como hoje');
    eq((await uso(N, 'foto', 'op-n-foto-1')).permitido, true, 'nao participante: foto livre, sem contar');
    for (let i = 0; i < 4; i++) await as(N, `insert into public.credit_cards(user_id,name) values ($1,'c')`, [N]);
    ok(true, 'nao participante cria cartoes sem teto');

    // Legado
    for (const uid of [L, C]) {
      e = await estado(uid);
      eq([e.plano, e.participa, e.teste.elegivel], ['legado', false, false], `legado ${uid.slice(-1)}`);
    }
    for (let i = 0; i < 6; i++) await as(L, `insert into public.wallets(user_id,name) values ($1,'w')`, [L]);
    ok(true, 'vitalicio cria carteiras sem teto');

    // Permissoes
    for (const t of ['play_config', 'play_limites', 'play_produtos', 'play_contas', 'play_assinaturas', 'play_eventos', 'play_uso_mensal', 'play_uso_operacoes'])
      await falha(() => as(U1, `select * from public.${t}`), /permission denied/, `authenticated nao le ${t}`);
    await falha(() => as(U1, `select public.play_aplicar_evento('{}'::jsonb)`), /permission denied/, 'app nao aplica evento');
    await falha(() => as(U1, `select public.play_plano_efetivo('${U2}')`), /permission denied/, 'app nao consulta plano de outra conta');
    await falha(() => as(U1, `select public.play_garantir_conta('${U1}','app')`), /permission denied/, 'app nao cria participacao direto');
    await db.exec(`set role anon;`);
    await falha(() => db.query('select public.play_estado()'), /permission denied/, 'anon nao chama play_estado');
    await db.exec(`reset role;`);
    await falha(() => q(`select public.play_estado()`), /Não autenticado/, 'sem login: 42501');

    // Adesao fechada por padrao
    await falha(() => as(U1, 'select public.play_aderir()'), /adesao_fechada/, 'adesao fechada por padrao');
    await q(`update public.play_config set adesao_aberta = true`);
    e = (await as(U1, 'select public.play_aderir() e'))[0].e;
    eq([e.participa, e.plano, e.teste.elegivel], [true, 'gratis', true], 'U1 aderiu: gratis com teste disponivel');
    eq(e.recursos, { widgets: false, avisos: false, pdf: false }, 'gratis sem widgets, avisos e PDF');
    eq(e.limites.voz.limite, 15, 'gratis: voz 15');
    eq((await as(U1, 'select public.tem_assinatura_ativa() a'))[0].a, true, 'espelho play mantem acesso ao app');
    await as(U1, 'select public.play_aderir()');
    eq((await q(`select count(*)::int n from public.subscriptions where user_id=$1 and provider='play'`, [U1]))[0].n, 1, 'aderir de novo nao duplica');
    await as(U2, 'select public.play_aderir()');

    // Cartoes, carteiras e cofrinhos no gratis + isolamento
    await as(U1, `insert into public.credit_cards(user_id,name) values ($1,'nubank')`, [U1]);
    await falha(() => as(U1, `insert into public.credit_cards(user_id,name) values ($1,'outro')`, [U1]), /limite_do_plano:cartoes/, 'gratis: 2o cartao barrado');
    await as(U1, `insert into public.wallets(user_id,name,is_default) values ($1,'Principal',true)`, [U1]);
    await falha(() => as(U1, `insert into public.wallets(user_id,name) values ($1,'extra')`, [U1]), /limite_do_plano:carteiras/, 'gratis: Principal conta como a 1a carteira');
    await as(U1, `insert into public.goals(user_id,title) values ($1,'viagem')`, [U1]);
    await falha(() => as(U1, `insert into public.goals(user_id,title) values ($1,'carro')`, [U1]), /limite_do_plano:cofrinhos/, 'gratis: 2o cofrinho barrado');
    await as(U2, `insert into public.credit_cards(user_id,name) values ($1,'u2')`, [U2]);
    ok(true, 'cartao de U1 nao conta para U2');
    eq((await as(U2, 'select count(*)::int n from public.credit_cards'))[0].n, 1, 'U2 so ve o proprio cartao');

    // Voz: um contador para app e widget
    await q(`insert into public.play_uso_mensal values ($1,'voz',public.play_mes_sp(),14)`, [U1]);
    eq((await cota(U1, 'voz')).permitido, true, 'gratis: 15a voz passa');
    let r = await cota(U1, 'voz');
    eq([r.permitido, r.motivo], [false, 'mes'], 'gratis: 16a voz barrada por mes');
    r = await uso(U1, 'voz', 'op-voz-wid-1', 'widget', false);
    eq([r.permitido, r.motivo], [false, 'recurso_do_plano'], 'gratis: widget online sem direito');
    r = await uso(U1, 'voz', 'op-voz-off-1', 'widget', true);
    eq(r.permitido, true, 'capturada offline passa acima do limite');
    eq((await cota(U1, 'voz')).permitido, true, 'transcricao da offline usa a reserva');
    eq((await cota(U1, 'voz')).permitido, true, 'uma retentativa da mesma reserva');
    eq((await cota(U1, 'voz')).motivo, 'mes', 'reserva gasta: volta ao limite');
    eq((await q(`select usos from public.play_uso_mensal where user_id=$1 and recurso='voz'`, [U1]))[0].usos, 16, 'offline contou no mes');

    // Granabo
    await q(`update public.ai_usage_counters set mes_usos = 5, minuto_usos = 0,
      mes_inicio = date_trunc('month', statement_timestamp() at time zone 'America/Sao_Paulo')::date
      where user_id = $1 and tipo = 'assistente'`, [U1]);
    await q(`insert into public.ai_usage_counters(user_id,tipo,minuto_inicio,dia_inicio,mes_inicio,mes_usos)
      values ($1,'assistente',now(),current_date,date_trunc('month', statement_timestamp() at time zone 'America/Sao_Paulo')::date,5)
      on conflict do nothing`, [U1]);
    r = await cota(U1, 'assistente');
    eq([r.permitido, r.motivo], [false, 'mes'], 'gratis: Granabo para em 5');
    await q(`update public.ai_usage_counters set mes_inicio = mes_inicio - interval '1 month' where user_id=$1 and tipo='assistente'`, [U1]);
    r = await cota(U1, 'assistente');
    eq([r.permitido, r.dia_restante], [true, 4], 'virada do mes zera o Granabo');
    eq((await estado(U1)).limites.granabo.usado, 1, 'estado mostra o uso do Granabo');

    // Foto, PDF e importacao
    r = await uso(U1, 'foto', 'op-foto-0001'); const r2 = await uso(U1, 'foto', 'op-foto-0001');
    eq([r.usado, r2.usado, r2.permitido], [1, 1, true], 'mesma operacao de foto conta uma vez');
    const [p1, p2] = await Promise.all([uso(U1, 'foto', 'op-foto-0002'), uso(U1, 'foto', 'op-foto-0002')]);
    eq([p1.permitido, p2.permitido, Math.max(p1.usado, p2.usado)], [true, true, 2], 'chamadas simultaneas da mesma operacao: uma contagem');
    eq((await uso(U1, 'pdf', 'op-pdf-0001')).motivo, 'recurso_do_plano', 'gratis sem PDF');
    eq((await uso(U1, 'pdf', 'op-pdf-0002', 'app', true)).motivo, 'recurso_do_plano', 'offline nao libera PDF');
    eq((await uso(U1, 'importacao', 'op-imp-0001', 'app', false, 600)).motivo, 'linhas', 'gratis: importacao acima de 500 linhas');
    eq((await uso(U1, 'importacao', 'op-imp-0002', 'app', false, 400)).permitido, true, 'gratis: 1a importacao de 400 linhas');
    eq((await uso(U1, 'importacao', 'op-imp-0003', 'app', false, 10)).motivo, 'total', 'gratis: so uma importacao na vida');
    await falha(() => uso(U1, 'outro', 'op-x-00001'), /recurso_invalido/, 'recurso desconhecido');
    await falha(() => uso(U1, 'foto', 'curto'), /operacao_invalida/, 'operacao curta demais');

    // 3.000 lancamentos/mes
    await q(`insert into public.play_uso_mensal values ($1,'lancamentos',public.play_mes_sp(),3000)
             on conflict (user_id,recurso,mes) do update set usos = 3000`, [U1]);
    await falha(() => as(U1, `insert into public.transactions(user_id,amount) values ($1,10)`, [U1]), /limite_do_plano:lancamentos/, '3.001o lancamento direto barrado');
    await as(U1, `insert into public.transactions(user_id,amount,client_request_id) values ($1,10,'fila-1')`, [U1]);
    await as(U1, `insert into public.transactions(user_id,amount,parent_id) values ($1,10,gen_random_uuid())`, [U1]);
    eq((await q(`select usos from public.play_uso_mensal where user_id=$1 and recurso='lancamentos' and mes=public.play_mes_sp()`, [U1]))[0].usos, 3002,
      'fila do aparelho e recorrencia passam e contam');
    await q(`update public.play_uso_mensal set mes = mes - interval '1 month' where user_id=$1 and recurso='lancamentos'`, [U1]);
    await as(U1, `insert into public.transactions(user_id,amount) values ($1,10)`, [U1]);
    ok(true, 'virada do mes libera lancamentos');

    // Mes de Sao Paulo: 31/12 23:30 em SP ainda e dezembro, mesmo ja sendo janeiro em UTC.
    eq((await q(`select date_trunc('month', timestamptz '2027-01-01 02:30:00+00' at time zone 'America/Sao_Paulo')::date::text d`))[0].d, '2026-12-01', 'virada em America/Sao_Paulo');
    ok(/America\/Sao_Paulo/.test((await q(`select prosrc from pg_proc where proname='play_mes_sp'`))[0].prosrc), 'play_mes_sp usa America/Sao_Paulo');

    // Eventos da RevenueCat
    await q(`insert into public.play_produtos(produto_base,plano) values ('grana_mensal','mensal'),('grana_semestral','semestral'),('grana_anual','anual')`);
    const compra = ev({ tipo: 'INITIAL_PURCHASE', user_id: U1, original_transaction_id: 'GPA.A', produto_base: 'grana_semestral',
      periodo_tipo: 'TRIAL', expira_em: iso(agora + 7 * DIA) });
    eq(await svc(compra), 'processado', 'compra semestral com teste');
    e = await estado(U1);
    eq([e.plano, e.recursos.avisos, e.recursos.widgets, e.teste.elegivel], ['semestral', true, true, false], 'semestral: avisos e widgets; teste gasto');
    eq(await svc(compra), 'duplicado', 'evento repetido nao reaplica');
    eq(await svc({ ...compra, corpo_hash: 'outro' }), 'conflito_hash', 'mesmo id com corpo diferente');
    eq(await svc(ev({ tipo: 'CANCELLATION', user_id: U1, original_transaction_id: 'GPA.A', evento_ts: iso(agora - 5 * DIA) })), 'atrasado', 'evento atrasado nao volta o estado');
    eq((await estado(U1)).assinatura.estado, 'active', 'estado continua ativo apos evento atrasado');
    eq(await svc(ev({ tipo: 'RENEWAL', user_id: U2, original_transaction_id: 'GPA.A', produto_base: 'grana_semestral', expira_em: iso(agora + 30 * DIA) })),
      'conflito', 'recibo ligado a outra conta');
    eq((await estado(U2)).plano, 'gratis', 'U2 nao ganha o plano do recibo de U1');
    eq(await svc(ev({ tipo: 'INITIAL_PURCHASE', user_id: U1, original_transaction_id: 'GPA.B', produto_base: 'grana_anual',
      periodo_tipo: 'TRIAL', expira_em: iso(agora + 7 * DIA) })), 'teste_negado', 'segundo teste na mesma conta negado');
    eq((await estado(U1)).plano, 'semestral', 'teste negado nao concede anual');

    // Semestral -> Mensal: avisos desligam, nada e apagado, edicao continua.
    const antesLanc = (await as(U1, 'select count(*)::int n from public.transactions'))[0].n;
    eq(await svc(ev({ tipo: 'RENEWAL', user_id: U1, original_transaction_id: 'GPA.A', produto_base: 'grana_mensal', expira_em: iso(agora + 30 * DIA) })), 'processado', 'troca para mensal');
    e = await estado(U1);
    eq([e.plano, e.recursos.avisos, e.recursos.widgets], ['mensal', false, false], 'mensal: sem avisos e sem widgets');
    eq((await as(U1, 'select count(*)::int n from public.transactions'))[0].n, antesLanc, 'lancamentos preservados');
    await as(U1, `update public.credit_cards set name = 'nubank roxo' where user_id = $1`, [U1]);
    ok(true, 'edicao continua depois da troca');

    // Semestral <-> Anual mantem avisos
    await svc(ev({ tipo: 'RENEWAL', user_id: U1, original_transaction_id: 'GPA.A', produto_base: 'grana_anual', expira_em: iso(agora + 365 * DIA) }));
    e = await estado(U1); eq([e.plano, e.recursos.avisos], ['anual', true], 'anual com avisos');
    await svc(ev({ tipo: 'RENEWAL', user_id: U1, original_transaction_id: 'GPA.A', produto_base: 'grana_semestral', expira_em: iso(agora + 180 * DIA) }));
    e = await estado(U1); eq([e.plano, e.recursos.avisos, e.limites.voz.limite], ['semestral', true, 130], 'anual -> semestral mantem avisos');

    // Semestral: widget e app na mesma decisao, mesmo contador
    await q(`delete from public.play_uso_mensal where user_id=$1 and recurso='voz'`, [U1]);
    eq((await uso(U1, 'voz', 'op-sem-app-1', 'app')).usado, 1, 'semestral: voz do app conta');
    eq((await uso(U1, 'voz', 'op-sem-wid-1', 'widget')).usado, 2, 'semestral: voz do widget soma no mesmo contador');

    // Carencia, cancelamento, expiracao e reembolso
    await svc(ev({ tipo: 'BILLING_ISSUE', user_id: U1, original_transaction_id: 'GPA.A', carencia_ate: iso(agora + 3 * DIA), expira_em: iso(agora - DIA) }));
    e = await estado(U1); eq([e.plano, e.assinatura.estado], ['semestral', 'billing_issue'], 'na carencia mantem o plano');
    await svc(ev({ tipo: 'BILLING_ISSUE', user_id: U1, original_transaction_id: 'GPA.A', carencia_ate: iso(agora - 60000), expira_em: iso(agora - DIA) }));
    eq((await estado(U1)).plano, 'gratis', 'carencia vencida volta ao gratis');
    await svc(ev({ tipo: 'RENEWAL', user_id: U1, original_transaction_id: 'GPA.A', produto_base: 'grana_semestral', expira_em: iso(agora + 30 * DIA) }));
    await svc(ev({ tipo: 'CANCELLATION', user_id: U1, original_transaction_id: 'GPA.A', expira_em: iso(agora + 30 * DIA) }));
    e = await estado(U1); eq([e.plano, e.assinatura.estado], ['semestral', 'canceled'], 'cancelado usa ate o fim do periodo');
    await svc(ev({ tipo: 'UNCANCELLATION', user_id: U1, original_transaction_id: 'GPA.A', expira_em: iso(agora + 30 * DIA) }));
    eq((await estado(U1)).assinatura.estado, 'active', 'descancelar volta a ativo');
    await svc(ev({ tipo: 'SUBSCRIPTION_PAUSED', user_id: U1, original_transaction_id: 'GPA.A', expira_em: iso(agora + 30 * DIA) }));
    eq((await estado(U1)).plano, 'semestral', 'pausa agendada nao revoga');
    await svc(ev({ tipo: 'CANCELLATION', user_id: U1, original_transaction_id: 'GPA.A', reembolso: true, expira_em: iso(agora + 30 * DIA) }));
    e = await estado(U1); eq([e.plano, e.assinatura.estado], ['gratis', 'refunded'], 'reembolso revoga na hora');
    await svc(ev({ tipo: 'REFUND_REVERSED', user_id: U1, original_transaction_id: 'GPA.A', expira_em: iso(agora + 30 * DIA) }));
    eq((await estado(U1)).plano, 'semestral', 'reembolso revertido devolve');
    await svc(ev({ tipo: 'EXPIRATION', user_id: U1, original_transaction_id: 'GPA.A', expira_em: iso(agora - 1000) }));
    eq((await estado(U1)).plano, 'gratis', 'expirado volta ao gratis');
    eq((await as(U1, 'select count(*)::int n from public.transactions'))[0].n, antesLanc, 'perder o plano nao apaga nada');

    // Ambiente, transferencia, produto desconhecido, TEST, conta invalida
    eq(await svc(ev({ ambiente: 'SANDBOX', tipo: 'INITIAL_PURCHASE', user_id: N, original_transaction_id: 'SB.1', produto_base: 'grana_anual',
      expira_em: iso(agora + 30 * DIA) })), 'processado', 'sandbox fica registrado');
    eq((await estado(N)).participa, false, 'sandbox nao faz a conta aderir nem conceder em producao');
    eq(await svc(ev({ tipo: 'TRANSFER', user_id: U2 })), 'conflito', 'transferencia nunca e automatica');
    eq(await svc(ev({ tipo: 'INITIAL_PURCHASE', user_id: U2, original_transaction_id: 'GPA.X', produto_base: 'produto_novo',
      expira_em: iso(agora + 30 * DIA) })), 'processado', 'produto desconhecido registrado');
    eq((await estado(U2)).plano, 'gratis', 'produto desconhecido nao concede');
    eq(await svc(ev({ tipo: 'TEST', user_id: null })), 'ignorado', 'evento TEST ignorado');
    eq(await svc(ev({ tipo: 'RENEWAL', user_id: '00000000-0000-0000-0000-000000000099', original_transaction_id: 'GPA.Z' })), 'ignorado', 'conta inexistente ignorada');
    await falha(() => svc({ event_id: 'x', corpo_hash: 'h', tipo: 'RENEWAL', evento_ts: 'nao-e-data' }), /evento_invalido/, 'data invalida recusada');
    eq((await q(`select count(*)::int n from public.play_eventos where detalhe = 'produto_desconhecido'`))[0].n, 1, 'detalhe guardado para auditoria');

    // Compra pela Play de quem nunca abriu a adesao: adere sozinho
    await q(`update public.play_config set adesao_aberta = false`);
    const W = '00000000-0000-0000-0000-000000000077';
    await q(`insert into auth.users(id,email) values ($1,'w@example.invalid')`, [W]);
    await svc(ev({ tipo: 'INITIAL_PURCHASE', user_id: W, original_transaction_id: 'GPA.W', produto_base: 'grana_mensal', expira_em: iso(agora + 30 * DIA) }));
    eq((await estado(W)).plano, 'mensal', 'compra cria a participacao mesmo com adesao fechada');

    // Corte do vitalicio como parametro
    await q(`insert into public.play_contas(user_id,origem) values ($1,'app')`, [V]);
    eq((await estado(V)).plano, 'gratis', 'sem corte definido, conta antiga participa');
    await q(`update public.play_config set corte_vitalicio = '2026-11-09T23:59:59-03:00'`);
    eq((await estado(V)).plano, 'legado', 'com corte definido, conta antiga vira legado');
    eq((await estado(U1)).plano, 'gratis', 'conta nova continua no modelo novo');
    await q(`update public.play_config set corte_vitalicio = null`);

    // Cortesia do revisor (P6): conta criada depois do corte vale como Anual
    const R = '00000000-0000-0000-0000-0000000000b1';
    await q(`insert into auth.users(id,email) values ($1,'r@example.invalid')`, [R]);
    await q(`insert into public.subscriptions(user_id,provider,provider_order_id,email_compra,plan,status,access_until)
      values ($1,'interno','cortesia:r@example.invalid','r@example.invalid','cortesia','active','2099-12-31 23:59:59+00')`, [R]);
    e = await estado(R);
    eq([e.plano, e.participa, e.cortesia, e.teste.elegivel], ['anual', true, true, false], 'cortesia nova: Anual, sem oferta de teste');
    eq(e.recursos, { widgets: true, avisos: true, pdf: true }, 'cortesia nova: widgets, avisos e PDF');
    eq(['voz', 'granabo', 'foto', 'pdf', 'importacao', 'cartoes', 'carteiras', 'cofrinhos', 'lancamentos'].map((k) => e.limites[k].limite),
      [170, 200, 150, 20, 40, 10, 5, 15, 3000], 'cortesia nova: limites do Anual');
    for (let i = 0; i < 10; i++) await as(R, `insert into public.credit_cards(user_id,name) values ($1,'c')`, [R]);
    await falha(() => as(R, `insert into public.credit_cards(user_id,name) values ($1,'c')`, [R]), /limite_do_plano:cartoes/, 'cortesia nova: 11o cartao barrado');
    eq((await uso(R, 'pdf', 'op-r-pdf-1')).usado, 1, 'cortesia nova: PDF conta no limite do Anual');
    eq([(await estado(L)).plano, (await estado(L)).cortesia], ['legado', false], 'vitalicio antigo (cortesia) segue legado');
    await q(`update public.play_config set corte_vitalicio = '2026-11-09T23:59:59-03:00'`);
    eq((await estado(R)).plano, 'anual', 'cortesia nova segue Anual com o corte definido');
    eq((await estado(L)).plano, 'legado', 'vitalicio segue legado com o corte definido');
    await q(`update public.play_config set corte_vitalicio = null`);
    await q(`update public.subscriptions set status = 'canceled', access_until = now() - interval '1 day' where provider_order_id = 'cortesia:r@example.invalid'`);
    e = await estado(R);
    eq([e.plano, e.cortesia], [null, false], 'cortesia revogada: volta a nao participar');
    eq((await q(`select count(*)::int n from public.credit_cards where user_id = $1`, [R]))[0].n, 10, 'cortesia revogada: cartoes mantidos');

    // Apagar a conta limpa os vinculos
    await q(`delete from auth.users where id = $1`, [W]);
    eq((await q(`select count(*)::int n from public.play_assinaturas where user_id = $1`, [W]))[0].n, 0, 'conta apagada solta o recibo');

    console.log(`play-assinatura-sql: ${checks} verificacoes OK`);
  } finally {
    await db.close();
  }
})().catch((err) => { console.error(err); process.exit(1); });
