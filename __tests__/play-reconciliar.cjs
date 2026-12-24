// Testa a play-reconciliar real (TS transpilado) e a foto da RevenueCat, sem
// rede e sem segredo real. O app so manda o JWT; conta, recibo e plano vem
// do servidor.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const ts = require('typescript'), Module = require('node:module');
const FN = path.join(__dirname, '../supabase/functions');
let checks = 0;
const eq = (a, b, n) => { assert.deepEqual(a, b, n); checks++; };

function carregar(arquivo, stubs) {
  const abs = path.resolve(arquivo);
  const out = ts.transpileModule(fs.readFileSync(abs, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const m = new Module(abs);
  m.filename = abs;
  m.require = (id) => {
    if (stubs[id]) return stubs[id];
    if (id.startsWith('.')) return carregar(path.resolve(path.dirname(abs), id), stubs);
    return require(id);
  };
  m._compile(out, abs);
  return m.exports;
}

const UID = '3f1c2b9a-1111-4a2b-8c3d-000000000001';
let env = { SUPABASE_URL: 'http://local.invalid', SUPABASE_SERVICE_ROLE_KEY: 'chave-de-teste', REVENUECAT_SUBSCRIBER_READ_KEY: 'rc-teste' };
let handler = null;
globalThis.Deno = { env: { get: (k) => env[k] }, serve: (h) => { handler = h; } };
const rpcs = [];
let reservaOk = true;
const stubs = {
  'npm:@supabase/supabase-js@2.112.3': {
    createClient: () => ({
      auth: { getUser: async (t) => (t === 'jwt-bom' ? { data: { user: { id: UID } }, error: null } : { data: { user: null }, error: { status: 401 } }) },
      rpc: async (nome, args) => {
        rpcs.push({ nome, args });
        if (nome === 'play_reconciliar_reservar') return { data: reservaOk, error: null };
        return { data: { processadas: 1, conflitos: 0, atrasadas: 0, plano: 'anual' }, error: null };
      },
    }),
  },
  'npm:@supabase/supabase-js@2.112.3/cors': { corsHeaders: { 'Access-Control-Allow-Origin': '*' } },
};
const fetches = [];
let respostaRc = null;
globalThis.fetch = async (url, init) => {
  fetches.push({ url: String(url), auth: init?.headers?.Authorization });
  return respostaRc;
};

(async () => {
  const rc = carregar(path.join(FN, '_shared/revenuecat.ts'), stubs);
  const agora = new Date('2027-01-10T12:00:00Z');
  const assinante = {
    request_date: '2027-01-10T11:59:58Z',
    subscriber: { subscriptions: {
      'grana_anual:p1y': { store: 'play_store', is_sandbox: false, period_type: 'normal', store_transaction_id: 'GPA.1111-2222..3',
        expires_date: '2027-12-01T00:00:00Z', unsubscribe_detected_at: null, billing_issues_detected_at: null, refunded_at: null },
      'grana_mensal:p1m': { store: 'play_store', is_sandbox: true, period_type: 'trial', store_transaction_id: 'GPA.3333',
        expires_date: '2027-01-15T00:00:00Z', unsubscribe_detected_at: '2027-01-09T00:00:00Z' },
      'grana_semestral:p6m': { store: 'play_store', store_transaction_id: 'GPA.4444', expires_date: '2027-01-09T00:00:00Z',
        billing_issues_detected_at: '2027-01-08T00:00:00Z', grace_period_expires_date: '2027-01-12T00:00:00Z' },
      'grana_velho': { store: 'play_store', store_transaction_id: 'GPA.5555', expires_date: '2026-01-01T00:00:00Z' },
      'reembolsado': { store: 'play_store', store_transaction_id: 'GPA.6666', expires_date: '2027-06-01T00:00:00Z', refunded_at: '2027-01-02T00:00:00Z' },
      'ios_produto': { store: 'app_store', store_transaction_id: '1000000', expires_date: '2027-12-01T00:00:00Z' },
    } },
  };

  // Foto pura
  const f = rc.fotoDoAssinante(assinante, agora);
  eq(f.ok, true, 'foto valida');
  const por = Object.fromEntries(f.foto.assinaturas.map((a) => [a.original_transaction_id, a]));
  eq(Object.keys(por).sort(), ['GPA.1111-2222', 'GPA.3333', 'GPA.4444', 'GPA.5555', 'GPA.6666'], 'so Play; recibo sem o sufixo ..N');
  eq([por['GPA.1111-2222'].estado, por['GPA.1111-2222'].produto_base, por['GPA.1111-2222'].ambiente], ['active', 'grana_anual', 'PRODUCTION'], 'ativa');
  eq([por['GPA.3333'].estado, por['GPA.3333'].ambiente, por['GPA.3333'].periodo_tipo], ['canceled', 'SANDBOX', 'TRIAL'], 'cancelada, Sandbox, teste');
  eq(por['GPA.4444'].estado, 'billing_issue', 'vencida dentro da carencia');
  eq([por['GPA.5555'].estado, por['GPA.6666'].estado], ['expired', 'refunded'], 'expirada e reembolsada');
  eq(f.foto.consultado_em, '2027-01-10T11:59:58.000Z', 'hora da consulta da RevenueCat');
  eq(rc.fotoDoAssinante({ request_date: '2099-01-01T00:00:00Z', subscriber: {} }, agora).foto.consultado_em, agora.toISOString(),
    'hora futura nao passa da hora local');
  eq(rc.fotoDoAssinante({}, agora).ok, false, 'sem assinante: recusa');

  // Handler
  carregar(path.join(FN, 'play-reconciliar/index.ts'), stubs);
  assert.ok(handler, 'Deno.serve registrado');
  const pedir = (jwt, metodo = 'POST', corpo = '{}') => handler(new Request('http://local.invalid/play-reconciliar', {
    method: metodo, headers: jwt ? { authorization: `Bearer ${jwt}` } : {}, body: metodo === 'POST' ? corpo : undefined,
  }));
  eq((await pedir('jwt-bom', 'GET')).status, 405, 'GET: 405');
  eq((await pedir(null)).status, 401, 'sem JWT: 401');
  eq((await pedir('jwt-ruim')).status, 401, 'JWT invalido: 401');
  eq([rpcs.length, fetches.length], [0, 0], 'nada sai antes do JWT');

  respostaRc = new Response(JSON.stringify(assinante), { status: 200 });
  const r = await pedir('jwt-bom', 'POST', JSON.stringify({ user_id: '00000000-0000-0000-0000-000000000666', plano: 'anual' }));
  eq(r.status, 200, 'reconcilia');
  eq(fetches[0].url, `https://api.revenuecat.com/v1/subscribers/${UID}`, 'consulta a conta do JWT, nunca a do corpo');
  eq(fetches[0].auth, 'Bearer rc-teste', 'chave secreta so no servidor');
  const chamada = rpcs.find((x) => x.nome === 'play_reconciliar');
  eq(chamada.args.p_user, UID, 'RPC recebe o uid do JWT');
  eq(chamada.args.p_foto.assinaturas.length, 5, 'RPC recebe a foto normalizada');
  eq((await r.json()).plano, 'anual', 'devolve o plano do servidor');

  reservaOk = false;
  eq((await pedir('jwt-bom')).status, 429, 'freio: uma consulta por minuto');
  reservaOk = true;
  respostaRc = new Response('x', { status: 500 });
  eq((await pedir('jwt-bom')).status, 502, 'RevenueCat fora: 502, nada muda');
  env = { ...env, REVENUECAT_SUBSCRIBER_READ_KEY: '' };
  carregar(path.join(FN, 'play-reconciliar/index.ts'), stubs);
  eq((await pedir('jwt-bom')).status, 503, 'sem a chave: desligada');

  const fonte = fs.readFileSync(path.join(FN, 'play-reconciliar/index.ts'), 'utf8');
  eq(/console\.[a-z]+\([^)]*(KEY|token)/.test(fonte), false, 'chave e token nunca vao para log');

  console.log(`play-reconciliar: ${checks} verificacoes OK`);
})().catch((err) => { console.error(err); process.exit(1); });
