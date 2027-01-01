'use strict';

// Somente Node e PostgreSQL em memória. Sem .env, Supabase real ou envio de mensagens.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const vm = require('node:vm');
const { PGlite } = require('@electric-sql/pglite');
const { carregar } = require('./request-body-limitado.cjs');
const sql = fs.readFileSync('supabase/migrations/20261228150000_seguranca_permissoes_whatsapp.sql', 'utf8');
let verificacoes = 0;
function conferir(atual, esperado, rotulo) {
  assert.deepEqual(atual, esperado, rotulo);
  verificacoes++;
}
let agora = 0;
class Relogio extends Date {
  static now() { return agora; }
}

function testarSeguranca() {
  let mapa;
  class Mapa extends Map {
    constructor(...args) { super(...args); mapa = this; }
  }
  const api = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('supabase/functions/_shared/seguranca.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { exports: api, Date: Relogio, Map: Mapa });
  const { criarRateLimiter, timingSafeEqual } = api;
  for (const a of ['', '\0', 'a', 'a\0', 'A', '\0a', 'ç', '🙂', 'a'.repeat(511), 'a'.repeat(512),
    'a'.repeat(513), 'a'.repeat(512) + 'b', 'a'.repeat(1025)]) {
    for (const b of ['', a, a + '\0', 'a', 'a'.repeat(513), a.slice(1), 'b' + a.slice(1)]) {
      conferir(timingSafeEqual(a, b), a === b, 'boolean síncrono com igualdade exata');
    }
  }
  const limitar = criarRateLimiter(100, 2, 2);
  conferir([limitar('a'), limitar('b'), limitar('a'), limitar('a')], [false, false, false, true]);
  conferir([...mapa.keys()], ['b', 'a']);
  agora = 10;
  conferir(limitar('c'), false);
  conferir([...mapa.keys()], ['a', 'c'], 'saiu a menos recente');
  for (let i = 0; i < 1000; i++) limitar('c');
  conferir(mapa.get('c').length, 2, 'tentativas recusadas também têm teto');
  agora = 100;
  conferir(limitar('c'), true);
  conferir([...mapa.keys()], ['c'], 'poda sem consultar a chave expirada');
  agora = 200;
  conferir(limitar('c'), false);
  const padrao = criarRateLimiter(60_000, 12);
  for (let i = 0; i < 2100; i++) padrao(String(i));
  conferir([mapa.size, mapa.has('51'), mapa.has('52')], [2048, false, true]);
  assert.throws(() => criarRateLimiter(100, 2, 0), /maxChaves/);
  verificacoes++;
}

// Sem pré-leitura do stream pelo próprio Node. Detecta até a aquisição de um leitor.
function corpoObservado(bytes) {
  const contagem = { leitores: 0, leituras: 0, cancelamentos: 0 };
  const body = new ReadableStream({
    pull(c) { contagem.leituras++; c.enqueue(new Uint8Array(bytes)); c.close(); },
    cancel() { contagem.cancelamentos++; },
  }, { highWaterMark: 0 });
  const req = new Request('https://local.invalid/', {
    method: 'POST', duplex: 'half', body,
    headers: { authorization: 'Bearer simulado', 'content-length': String(bytes), 'content-type': 'application/json' },
  });
  const original = req.body.getReader.bind(req.body);
  req.body.getReader = (...args) => { contagem.leitores++; return original(...args); };
  return { req, contagem };
}
const semLeitura = { leitores: 0, leituras: 0, cancelamentos: 1 };

async function testarVoz() {
  let usuario = 'primeiro';
  const cotas = [];
  const voz = carregar('processar-lancamento-voz', {
    Date: Relogio,
    client: {
      auth: { getUser: async () => ({ data: { user: { id: usuario } } }) },
      rpc: async (nome, params) => {
        cotas.push([nome, params.p_tipo]);
        return { data: { permitido: false, motivo: 'dia' }, error: null };
      },
    },
  });
  function upload(bytes, type = 'audio/m4a') {
    const form = new FormData();
    form.append('audio', new Blob([new Uint8Array(bytes)], { type }), 'voz.m4a');
    return new Request('https://local.invalid/', { method: 'POST', headers: { authorization: 'Bearer simulado' }, body: form });
  }
  for (let i = 0; i < 11; i++) conferir((await voz.call(upload(0))).status, 400);
  conferir((await voz.call(upload(5, 'text/plain'))).status, 415);
  const { req, contagem } = corpoObservado(2 * 1024 * 1024);
  const limite = await voz.call(req);
  conferir([limite.status, (await limite.json()).code, limite.headers.get('access-control-allow-origin')],
    [429, 'muitas_tentativas', '*']);
  conferir(contagem, semLeitura);
  conferir(cotas, [], 'nem falha de upload nem 429 local gasta cota');
  usuario = 'segundo';
  conferir((await voz.call(upload(1))).status, 429);
  conferir(cotas, [['consumir_cota_ia', 'voz']], 'outro usuário chega ao limite do banco');
  usuario = 'primeiro';
  agora += 60_000;
  conferir((await voz.call(upload(1))).status, 429);
  conferir(cotas.length, 2, 'voltou a validar o áudio após o minuto');
  conferir(voz.calls, [], 'não houve acesso ao provedor');
}

async function testarWhatsapp() {
  let responder;
  const chamadas = [], avisos = [];
  function canal(token) {
    return carregar('whatsapp-webhook', {
      Date: Relogio,
      getEnv: nome => nome === 'WHATSAPP_VERIFY_TOKEN' ? token : 'ficticio',
      console: { log() {}, warn: (...args) => avisos.push(args), error: (...args) => avisos.push(args) },
      client: {
        from(tabela) {
          const consulta = [tabela];
          chamadas.push(consulta);
          return {
            select(coluna) { consulta.push(coluna); return this; },
            eq(chave, valor) { consulta.push(chave, valor); return this; },
            abortSignal(sinal) { consulta.push(sinal instanceof AbortSignal); return this; },
            maybeSingle() { return responder(); },
          };
        },
      },
    });
  }
  function get(token) {
    const url = new URL('https://local.invalid/?hub.mode=subscribe&hub.challenge=resposta');
    if (token !== null) url.searchParams.set('hub.verify_token', token);
    return new Request(url);
  }
  const vazio = canal('');
  conferir((await vazio.call(get(''))).status, 403);
  const wa = canal('correto');
  for (const token of ['', null, 'erradoo', 'correto\0']) conferir((await wa.call(get(token))).status, 403);
  const permitido = await wa.call(get('correto'));
  conferir([permitido.status, await permitido.text(), chamadas.length], [200, 'resposta', 0]);
  async function bloqueado() {
    const { req, contagem } = corpoObservado(512 * 1024);
    const r = await wa.call(req);
    conferir([r.status, await r.json()], [503, { error: 'whatsapp_disabled' }]);
    conferir(contagem, semLeitura);
  }
  let liberar;
  responder = () => new Promise(resolve => { liberar = resolve; });
  const simultaneas = Array.from({ length: 6 }, bloqueado);
  conferir(chamadas, [['feature_flags', 'enabled', 'key', 'whatsapp', true]], 'só uma consulta em andamento');
  liberar({ data: { enabled: false }, error: null });
  await Promise.all(simultaneas);
  responder = async () => ({ data: { enabled: true }, error: null });
  agora += 59_999;
  await bloqueado();
  conferir(chamadas.length, 1);
  agora++;
  const aberto = corpoObservado(5);
  conferir((await wa.call(aberto.req)).status, 401, 'ligado exige assinatura da Meta');
  conferir([chamadas.length, aberto.contagem.leituras], [2, 1]);
  for (const resposta of [
    async () => { throw new Error('erro ficticio e reservado'); },
    async () => ({ data: { enabled: true }, error: { message: 'reservado' } }),
    async () => ({ data: null, error: null }),
    async () => ({ data: { enabled: 'true' }, error: null }),
  ]) {
    responder = resposta;
    agora += 60_000;
    await bloqueado();
    await bloqueado();
  }
  conferir(chamadas.length, 6);
  conferir(avisos, Array(2).fill(['[whatsapp-webhook] estado do canal indisponível']));
  conferir(wa.calls, [], 'não chamou Groq nem Meta');
}

const tabelas = [
  'app_release', 'assistant_memory', 'assistant_messages', 'bills', 'budgets', 'categories',
  'credit_card_invoices', 'credit_cards', 'feedbacks', 'goals', 'push_tokens', 'subscriptions',
  'transactions', 'user_achievements', 'user_gamification', 'wallets', 'whatsapp_links', 'whatsapp_pending',
];
const titular = '00000000-0000-4000-8000-000000000001';
const outro = '00000000-0000-4000-8000-000000000002';
const policy = '"usuário vê e grava só suas conquistas"';

async function testarBanco() {
  const { pgcrypto } = await import('@electric-sql/pglite/contrib/pgcrypto');
  // O administrador da instância descartável é diferente de postgres, como no serviço gerenciado.
  const db = new PGlite({ username: 'supabase_admin', initDbStartParams: ['--username=supabase_admin'],
    extensions: { pgcrypto } });
  const executar = texto => db.exec(texto);
  const ler = async texto => (await db.query(texto)).rows;
  async function recusar(texto) {
    await assert.rejects(executar(texto), erro => erro.code === '42501');
    verificacoes++;
  }
  const acl = async papel => (await ler(`
    select (select count(*)::int from unnest(array['${tabelas.join("','")}']) t
        where has_table_privilege('${papel}','public.'||t,'select')) as leitura_public,
      has_function_privilege('${papel}','public.criar_pareamento_whatsapp()','execute') as parear
  `))[0];
  // Tudo o que não é do schema public precisa sair da migration como entrou.
  const permissoesForaDePublic = () => ler(`
    select n.nspname as esquema, n.nspacl::text as do_esquema,
      (select string_agg(c.relname || coalesce(c.relacl::text,''), ' ' order by c.relname)
        from pg_class c where c.relnamespace=n.oid) as tabelas,
      (select string_agg(p.oid::regprocedure::text || coalesce(p.proacl::text,''), ' ' order by p.oid)
        from pg_proc p where p.pronamespace=n.oid) as funcoes
    from pg_namespace n where n.nspname in ('auth','cron','extensions') order by 1`);
  try {
    await executar(`
      create role postgres;
      create role anon;
      create role authenticated;
      create role service_role;
      create role visitante;
      create schema extensions;
      create extension pgcrypto schema extensions;
      create schema auth;
      create function auth.uid() returns uuid language sql as $$
        select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
      $$;
      grant usage on schema auth, extensions to postgres, authenticated, service_role;
      create schema cron;
      grant usage on schema cron to postgres with grant option;
      create table cron.job (id int, active boolean, username text);
      insert into cron.job select v, v <= 6, 'postgres' from generate_series(1,8) v;
      grant select on cron.job to postgres;
      grant create on schema public to postgres;
      set role postgres;
      create table public.feature_flags(key text primary key, enabled boolean);
      create table public.whatsapp_links(id uuid default gen_random_uuid(), user_id uuid, phone text,
        pairing_code text, verified boolean, pairing_expires_at timestamptz, updated_at timestamptz);
      insert into public.whatsapp_links(user_id,pairing_code) values ('${titular}','anterior'), ('${outro}','preservado');
      ${tabelas.filter(t => t !== 'whatsapp_links').map(t => 'create table public.' + t + '(user_id uuid);').join('\n      ')}
      grant select on all tables in schema public to anon, authenticated, service_role;
      revoke select on public.whatsapp_pending from authenticated;
      grant insert,update,delete on public.user_achievements to authenticated;
      alter table public.user_achievements enable row level security;
      create policy ${policy} on public.user_achievements for all to public
        using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
      create function public.criar_pareamento_whatsapp() returns jsonb
        language sql as $$ select '{}'::jsonb $$;
      revoke all on function public.criar_pareamento_whatsapp() from public, anon;
      grant execute on function public.criar_pareamento_whatsapp() to authenticated, service_role;
    `);
    conferir(await ler("select rolsuper, pg_has_role('postgres','supabase_admin','MEMBER') as membro_admin from pg_roles where rolname='postgres'"),
      [{ rolsuper: false, membro_admin: false }]);
    const antes = {
      postgres: await acl('postgres'),
      service_role: await acl('service_role'),
      anon: await acl('anon'),
      authenticated: await acl('authenticated'),
      visitante: await acl('visitante'),
    };
    conferir(antes.anon.leitura_public, 18);
    const jobs = await ler('select * from cron.job order by id');
    const foraDePublic = await permissoesForaDePublic();
    conferir(foraDePublic.length, 3);

    // A migration roda como postgres, sem superusuário, em 2 rodadas seguidas.
    for (let rodada = 1; rodada <= 2; rodada++) {
      await executar(sql);
      for (const papel of ['anon', 'authenticated', 'visitante']) {
        const autenticado = papel === 'authenticated';
        conferir(await acl(papel), {
          ...antes[papel],
          leitura_public: autenticado ? 17 : 0,
          parear: autenticado,
        }, 'migration como postgres para ' + papel + ' na rodada ' + rodada);
      }
      for (const papel of ['postgres', 'service_role']) conferir(await acl(papel), antes[papel]);
      conferir(await ler('select * from cron.job order by id'), jobs);
      conferir(await permissoesForaDePublic(), foraDePublic);
      conferir(await ler(`select policyname, roles::text as papeis, cmd from pg_policies
        where schemaname='public' and tablename='user_achievements'`),
      [{ policyname: policy.slice(1, -1), papeis: '{authenticated}', cmd: 'ALL' }]);
    }

    await executar('reset role');
    const parear = 'select public.criar_pareamento_whatsapp() as resultado';
    await executar('set role authenticated');
    await recusar(parear);
    await executar(`select set_config('request.jwt.claim.sub','${titular}', false)`);
    await recusar(parear); // flag ausente
    await executar("reset role; insert into public.feature_flags values ('whatsapp',false); set role authenticated");
    await recusar(parear);
    conferir(await ler(`select pairing_code from whatsapp_links where user_id='${titular}'`), [{ pairing_code: 'anterior' }]);
    await executar(`insert into public.user_achievements values ('${titular}')`);
    await recusar(`insert into public.user_achievements values ('${outro}')`);
    await executar(`reset role; insert into public.user_achievements values ('${outro}');
      update feature_flags set enabled=true; set role authenticated;`);
    conferir(await ler("select user_id from user_achievements"), [{ user_id: titular }]);
    const { resultado } = (await ler(parear))[0];
    conferir([resultado.user_id, resultado.verified, /^[0-9]{6}$/.test(resultado.pairing_code)], [titular, false, true]);
    conferir(Date.parse(resultado.pairing_expires_at) - Date.parse(resultado.created_at), 900000);
    await executar('reset role');
    conferir((await db.query(`select id, pairing_code = encode(extensions.digest($1::text,'sha256'),'hex') as valido
      from whatsapp_links where user_id=$2`, [resultado.pairing_code, titular])).rows, [{ id: resultado.id, valido: true }]);
    conferir(await ler(`select pairing_code from whatsapp_links where user_id='${outro}'`), [{ pairing_code: 'preservado' }]);
  } finally {
    await db.close();
  }
}

(async () => {
  testarSeguranca();
  await testarVoz();
  await testarWhatsapp();
  const node = verificacoes;
  await testarBanco();
  console.log('seguranca-hardening-servidor: ' + verificacoes + ' verificações (' + node + ' Node e ' +
    (verificacoes - node) + ' PGlite), sem rede.');
})().catch(e => { console.error(e); process.exitCode = 1; });
