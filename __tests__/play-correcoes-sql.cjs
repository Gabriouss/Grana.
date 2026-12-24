// Correcoes da revisao do Auditor (24/12/2026) no servidor da assinatura Play.
// SQL real em PGlite, sem rede e sem dado real. Cada bloco cobre um achado:
// M1 compra antes do logIn, L3 Sandbox, L4 teto offline, L5 fila e teste atrasado.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { BASE } = require('./helpers/play-base.cjs');
const sql = (n) => fs.readFileSync(path.join(__dirname, '../supabase/migrations', n), 'utf8');
let checks = 0;
const ok = (v, n) => { assert.ok(v, n); checks++; };
const eq = (a, b, n) => { assert.deepEqual(a, b, n); checks++; };

const U = '00000000-0000-0000-0000-0000000000c1';  // comprou antes do logIn
const U2 = '00000000-0000-0000-0000-0000000000c2'; // reconcilia pela API
const U3 = '00000000-0000-0000-0000-0000000000c3'; // outra conta
const P = '00000000-0000-0000-0000-0000000000c4';  // pagante de producao
const T = '00000000-0000-0000-0000-0000000000c5';  // testador Sandbox
const G = '00000000-0000-0000-0000-0000000000c6';  // Gratis (offline, fila)
const ANON = '$RCAnonymousID:0a1b2c3d4e5f';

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
  const comoServico = async (s, p) => {
    await db.exec('set role service_role;');
    try { return (await db.query(s, p)).rows; } finally { await db.exec('reset role;'); }
  };
  const svc = async (ev) => (await comoServico('select public.play_aplicar_evento($1::jsonb) r', [JSON.stringify(ev)]))[0].r;
  const reconciliar = async (uid, foto) =>
    (await comoServico('select public.play_reconciliar($1::uuid, $2::jsonb) r', [uid, JSON.stringify(foto)]))[0].r;
  const estado = async (uid) => (await as(uid, 'select public.play_estado() e'))[0].e;
  const uso = async (uid, rec, op, off = false) =>
    (await as(uid, 'select * from public.consumir_uso_plano($1,$2,$3,$4,$5)', [rec, op, 'app', off, null]))[0];
  const evEstado = async (id) => (await q('select estado, detalhe from public.play_eventos where event_id = $1', [id]))[0];
  const agora = Date.now();
  const iso = (ms) => new Date(ms).toISOString();
  const DIA = 86400000;
  let seq = 0;
  const ev = (o) => ({ event_id: `cv-${++seq}`, corpo_hash: `h-${seq}`, ambiente: 'PRODUCTION', loja: 'PLAY_STORE',
    periodo_tipo: 'NORMAL', evento_ts: iso(agora - 1000000 + seq * 1000), reembolso: false, ids_rc: [], ...o });

  try {
    await db.exec(BASE);
    for (const t of ['credit_cards', 'wallets', 'goals', 'transactions']) {
      await db.exec(`alter table public.${t} enable row level security;
        grant select, insert, update, delete on public.${t} to authenticated;
        create policy dono on public.${t} for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());`);
    }
    await db.exec(sql('20261109100000_granabo_cota_mensal.sql'));
    await db.exec(sql('20261223120000_play_assinatura_direitos.sql'));
    await db.exec(sql('20261223120100_play_limites_servidor.sql'));
    for (const [id, e] of [[U, 'cu'], [U2, 'cu2'], [U3, 'cu3'], [P, 'cp'], [T, 'ct'], [G, 'cg']])
      await q(`insert into auth.users(id,email) values ($1,$2)`, [id, `${e}@example.invalid`]);
    await q(`insert into public.play_produtos(produto_base,plano) values ('grana_anual','anual'),('grana_mensal','mensal'),('grana_semestral','semestral')`);

    // ---- M1: compra ou restauracao antes do logIn ----
    const comprado = ev({ tipo: 'INITIAL_PURCHASE', user_id: null, ids_rc: [ANON], original_transaction_id: 'GPA.M1',
      produto_base: 'grana_anual', expira_em: iso(agora + 365 * DIA) });
    eq(await svc(comprado), 'pendente', 'M1: compra sem conta fica pendente, nao ignorada');
    eq(await svc(comprado), 'duplicado', 'M1: retentativa continua idempotente');
    eq((await q(`select count(*)::int n from public.play_assinaturas where original_transaction_id = 'GPA.M1'`))[0].n, 0,
      'M1: pendente nao da plano a ninguem');
    // Depois do logIn, a RevenueCat manda TRANSFER do id anonimo para o uid.
    eq(await svc(ev({ tipo: 'TRANSFER', user_id: U, ids_rc: [ANON, U], transferido_de: [ANON], original_transaction_id: null })),
      'processado', 'M1: TRANSFER do anonimo para a conta vincula o pendente');
    eq((await estado(U)).plano, 'anual', 'M1: quem pagou antes do logIn fica com o plano');
    eq((await evEstado(comprado.event_id)).estado, 'processado', 'M1: evento pendente reprocessado');

    // Mesmo caminho por alias: evento posterior com o uid e o id anonimo nos aliases.
    const ANON2 = '$RCAnonymousID:ffeeddccbbaa';
    const comprado2 = ev({ tipo: 'INITIAL_PURCHASE', user_id: null, ids_rc: [ANON2], original_transaction_id: 'GPA.M1A',
      produto_base: 'grana_semestral', periodo_tipo: 'TRIAL', expira_em: iso(agora + 7 * DIA) });
    eq(await svc(comprado2), 'pendente', 'M1: teste antes do logIn fica pendente');
    eq(await svc(ev({ tipo: 'BILLING_ISSUE', user_id: U3, ids_rc: [U3, ANON2], original_transaction_id: 'GPA.OUTRO',
      produto_base: 'grana_mensal', expira_em: iso(agora + 3 * DIA) })), 'processado', 'M1: evento com alias');
    const e3 = await estado(U3);
    eq([e3.plano, e3.teste.elegivel], ['semestral', false], 'M1: alias vincula o teste pendente e marca o teste como usado');

    // Recibo pendente que ja pertence a outra conta nao muda de dono.
    const roubo = ev({ tipo: 'RENEWAL', user_id: null, ids_rc: ['$RCAnonymousID:999'], original_transaction_id: 'GPA.M1',
      produto_base: 'grana_anual', expira_em: iso(agora + 400 * DIA) });
    eq(await svc(roubo), 'pendente', 'M1: renovacao sem conta tambem fica pendente');
    eq(await svc(ev({ tipo: 'TRANSFER', user_id: U2, ids_rc: ['$RCAnonymousID:999', U2], transferido_de: ['$RCAnonymousID:999'] })),
      'conflito', 'M1: TRANSFER de recibo que ja tem dono continua conflito');
    eq((await estado(U2)).plano, null, 'M1: conta de destino nao ganha o recibo alheio');

    // Reconciliacao pela API da RevenueCat (so servico): o app nao se da plano.
    await falha(() => as(U2, `select public.play_reconciliar($1::uuid, '{}'::jsonb)`, [U2]), /permission denied/,
      'M1: app nao chama a reconciliacao');
    const pend3 = ev({ tipo: 'INITIAL_PURCHASE', user_id: null, ids_rc: ['$RCAnonymousID:777'], original_transaction_id: 'GPA.M1B',
      produto_base: 'grana_mensal', expira_em: iso(agora + 30 * DIA) });
    eq(await svc(pend3), 'pendente', 'M1: outra compra pendente');
    let r = await reconciliar(U2, { consultado_em: iso(agora), assinaturas: [
      { original_transaction_id: 'GPA.M1B', produto_base: 'grana_mensal', ambiente: 'PRODUCTION', loja: 'PLAY_STORE',
        periodo_tipo: 'NORMAL', estado: 'active', expira_em: iso(agora + 30 * DIA), carencia_ate: null }] });
    eq([r.processadas, r.conflitos], [1, 0], 'M1: reconciliacao aplica a assinatura da API');
    eq((await estado(U2)).plano, 'mensal', 'M1: reconciliacao da o plano');
    eq((await evEstado(pend3.event_id)).estado, 'reconciliado', 'M1: pendente do mesmo recibo marcado');
    r = await reconciliar(U2, { consultado_em: iso(agora), assinaturas: [
      { original_transaction_id: 'GPA.M1', produto_base: 'grana_anual', ambiente: 'PRODUCTION', loja: 'PLAY_STORE',
        periodo_tipo: 'NORMAL', estado: 'active', expira_em: iso(agora + 365 * DIA), carencia_ate: null }] });
    eq([r.processadas, r.conflitos], [0, 1], 'M1: reconciliacao nao toma recibo de outra conta');
    eq((await estado(U2)).plano, 'mensal', 'M1: plano segue o da conta');
    r = await reconciliar(U2, { consultado_em: iso(agora - 5 * DIA), assinaturas: [
      { original_transaction_id: 'GPA.M1B', produto_base: 'grana_mensal', ambiente: 'PRODUCTION', loja: 'PLAY_STORE',
        periodo_tipo: 'NORMAL', estado: 'expired', expira_em: iso(agora - 5 * DIA), carencia_ate: null }] });
    eq(r.atrasadas, 1, 'M1: foto antiga da API nao desfaz estado mais novo');
    await falha(() => reconciliar(U2, { consultado_em: iso(agora), assinaturas: [{ original_transaction_id: 'x', estado: 'qualquer' }] }),
      /assinatura_invalida/, 'M1: estado fora da lista recusado');

    const reservar = async (uid) => (await comoServico('select public.play_reconciliar_reservar($1::uuid) r', [uid]))[0].r;
    eq([await reservar(U2), await reservar(U2)], [true, false], 'M1: freio de uma consulta por minuto por conta');
    await falha(() => as(U2, 'select public.play_reconciliar_reservar($1::uuid)', [U2]), /permission denied/, 'M1: app nao mexe no freio');
    eq((await q(`select count(*)::int n from public.play_eventos where estado = 'pendente' and pendente is not null`))[0].n, 1,
      'M1: so o pendente em conflito segue guardado');
    eq(await svc(ev({ tipo: 'UNCANCELLATION', user_id: U, ids_rc: [U], original_transaction_id: 'GPA.M1', produto_base: 'grana_anual' })),
      'processado', 'M1: evento do dono no mesmo recibo');
    eq((await evEstado(roubo.event_id)).estado, 'processado', 'M1: o dono recebe a renovacao que estava pendente');

    // ---- L3: Sandbox nao derruba quem paga em producao ----
    await svc(ev({ tipo: 'INITIAL_PURCHASE', user_id: P, ids_rc: [P], original_transaction_id: 'GPA.P', produto_base: 'grana_anual',
      expira_em: iso(agora + 365 * DIA) }));
    const sb = ev({ tipo: 'INITIAL_PURCHASE', ambiente: 'SANDBOX', user_id: P, ids_rc: [P], original_transaction_id: 'SB.P',
      produto_base: 'grana_mensal', expira_em: iso(agora + 5 * DIA) });
    eq(await svc(sb), 'ignorado', 'L3: Sandbox de conta comum fica ignorado');
    eq((await evEstado(sb.event_id)).detalhe, 'sandbox_fora_da_lista', 'L3: motivo registrado');
    eq((await q(`select count(*)::int n from public.play_assinaturas where ambiente = 'SANDBOX'`))[0].n, 0, 'L3: nada gravado do Sandbox');
    await q(`insert into public.play_testadores(user_id) values ($1)`, [T]);
    eq(await svc(ev({ tipo: 'INITIAL_PURCHASE', ambiente: 'SANDBOX', user_id: T, ids_rc: [T], original_transaction_id: 'SB.T',
      produto_base: 'grana_semestral', expira_em: iso(agora + 5 * DIA) })), 'processado', 'L3: Sandbox do testador vale');
    eq((await estado(T)).plano, 'semestral', 'L3: testador ganha o plano do Sandbox');
    eq((await estado(P)).plano, 'anual', 'L3: pagante de producao segue Anual');
    await falha(() => as(T, `select * from public.play_testadores`), /permission denied/, 'L3: app nao le a lista de testadores');

    // ---- L4: teto para a captura offline declarada ----
    await q(`insert into public.play_contas(user_id,origem) values ($1,'app')`, [G]);
    for (let i = 0; i < 15; i++) await uso(G, 'voz', `voz-g-on-${String(i).padStart(3, '0')}`);
    eq((await uso(G, 'voz', 'voz-g-on-999')).motivo, 'mes', 'L4: online para no limite');
    let ultimo;
    for (let i = 0; i < 10; i++) ultimo = await uso(G, 'voz', `voz-g-off-${String(i).padStart(3, '0')}`, true);
    eq(ultimo.permitido, true, 'L4: offline passa acima do limite ate o teto');
    const barrado = await uso(G, 'voz', 'voz-g-off-999', true);
    eq([barrado.permitido, barrado.motivo], [false, 'offline_teto'], 'L4: offline acima do teto barrado');
    eq((await uso(G, 'voz', 'voz-g-off-000', true)).permitido, true, 'L4: retentativa da mesma captura segue liberada');

    // ---- L5a: fila offline repetida conta uma vez ----
    const crid = '11111111-2222-3333-4444-555555555555';
    for (let i = 0; i < 3; i++)
      await as(G, `insert into public.transactions(user_id,amount,client_request_id) values ($1,1,$2)
        on conflict (user_id, client_request_id) do nothing`, [G, crid]);
    eq((await estado(G)).limites.lancamentos.usado, 1, 'L5: upsert repetido da fila conta uma vez');

    // ---- L5b: teste de 7 dias que chega atrasado fica marcado ----
    await q(`insert into public.play_contas(user_id,origem) values ($1,'app') on conflict do nothing`, [U3]);
    const W = '00000000-0000-0000-0000-0000000000c7';
    await q(`insert into auth.users(id,email) values ($1,'cw@example.invalid')`, [W]);
    const novo = ev({ tipo: 'RENEWAL', user_id: W, ids_rc: [W], original_transaction_id: 'GPA.L5', produto_base: 'grana_anual',
      expira_em: iso(agora + 365 * DIA), evento_ts: iso(agora - 1000) });
    const velho = ev({ tipo: 'INITIAL_PURCHASE', user_id: W, ids_rc: [W], original_transaction_id: 'GPA.L5', produto_base: 'grana_anual',
      periodo_tipo: 'TRIAL', expira_em: iso(agora - 300 * DIA), evento_ts: iso(agora - 8 * DIA) });
    eq(await svc(novo), 'processado', 'L5: renovacao chega primeiro');
    eq(await svc(velho), 'atrasado', 'L5: teste chega atrasado');
    const ew = await estado(W);
    eq([ew.plano, ew.teste.elegivel, ew.teste.plano], ['anual', false, 'anual'], 'L5: teste atrasado fica marcado como usado');

    console.log(`play-correcoes-sql: ${checks} verificacoes OK`);
  } finally {
    await db.close();
  }
})().catch((err) => { console.error(err.message || err); process.exit(1); });
