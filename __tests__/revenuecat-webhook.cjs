// Testa o revenuecat-webhook real (TS transpilado), sem rede e sem segredo real.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const ts = require('typescript'), Module = require('node:module');
const FN = path.join(__dirname, '../supabase/functions');
let checks = 0;
const eq = (a, b, n) => { assert.deepEqual(a, b, n); checks++; };

const cache = new Map();
function carregar(arquivo, stubs) {
  const abs = path.resolve(arquivo);
  if (cache.has(abs)) return cache.get(abs);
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
  cache.set(abs, m.exports);
  return m.exports;
}

const SEGREDO = 'segredo-de-teste-0000';
const chamadas = [];
let falharBanco = false;
let handler = null;
globalThis.Deno = {
  env: { get: (k) => ({ SUPABASE_URL: 'http://local.invalid', SUPABASE_SERVICE_ROLE_KEY: 'chave-de-teste', REVENUECAT_WEBHOOK_SECRET: SEGREDO })[k] },
  serve: (h) => { handler = h; },
};
const stubs = {
  'npm:@supabase/supabase-js@2.112.3': {
    createClient: () => ({
      rpc: async (nome, args) => {
        chamadas.push({ nome, args });
        return falharBanco ? { data: null, error: { code: 'XX000' } } : { data: 'processado', error: null };
      },
    }),
  },
};

(async () => {
  const rc = carregar(path.join(FN, '_shared/revenuecat.ts'), stubs);
  carregar(path.join(FN, 'revenuecat-webhook/index.ts'), stubs);
  assert.ok(handler, 'Deno.serve registrado');

  const UID = '3f1c2b9a-1111-4a2b-8c3d-000000000001';
  const base = {
    api_version: '1.0',
    event: {
      id: 'EVT-1', type: 'INITIAL_PURCHASE', event_timestamp_ms: 1798000000000,
      app_user_id: '$RCAnonymousID:abc', original_app_user_id: '$RCAnonymousID:abc', aliases: ['$RCAnonymousID:abc', UID.toUpperCase()],
      product_id: 'grana_semestral:p6m', period_type: 'TRIAL', environment: 'PRODUCTION', store: 'PLAY_STORE',
      original_transaction_id: 'GPA.1234', transaction_id: 'GPA.1234..0', purchased_at_ms: 1798000000000,
      expiration_at_ms: 1798604800000, price: 0, currency: 'BRL', entitlement_ids: ['grana_pro', 'widgets'],
    },
  };

  // Normalizador puro
  let n = rc.normalizarEventoRevenueCat(base, 'h1');
  eq(n.ok, true, 'evento valido');
  eq([n.evento.user_id, n.evento.produto_base, n.evento.periodo_tipo, n.evento.ambiente],
    [UID, 'grana_semestral', 'TRIAL', 'PRODUCTION'], 'conta pelo alias uuid, produto sem sufixo');
  eq(n.evento.expira_em, new Date(1798604800000).toISOString(), 'ms vira ISO');
  eq('currency' in n.evento || 'price' in n.evento || 'entitlement_ids' in n.evento, false, 'nao repassa preco nem moeda');
  const ref = (o) => rc.normalizarEventoRevenueCat({ event: { ...base.event, type: 'CANCELLATION', ...o } }, 'h').evento.reembolso;
  eq([ref({ price: -54.9 }), ref({ price: 54.9, cancel_reason: 'UNSUBSCRIBE' }), ref({ price: undefined, cancel_reason: 'CUSTOMER_SUPPORT' })],
    [true, false, true], 'reembolso so com preco negativo ou suporte sem preco');
  eq(rc.normalizarEventoRevenueCat({ event: { ...base.event, type: 'TRANSFER', transferred_to: [UID], app_user_id: 'x' } }, 'h').evento.user_id,
    UID, 'transferencia usa o destino');
  eq(rc.normalizarEventoRevenueCat({ event: { ...base.event, aliases: [], app_user_id: 'nao-uuid' } }, 'h').evento.user_id, null, 'sem uuid: sem conta');
  eq(n.evento.ids_rc, ['$RCAnonymousID:abc', UID], 'ids da RevenueCat para ligar compra feita antes do logIn (M1)');
  const tr = rc.normalizarEventoRevenueCat({ event: { ...base.event, type: 'TRANSFER', transferred_from: ['$RCAnonymousID:abc'],
    transferred_to: [UID.toUpperCase()] } }, 'h').evento;
  eq([tr.user_id, tr.transferido_de], [UID, ['$RCAnonymousID:abc']], 'TRANSFER leva os ids de origem');
  eq(n.evento.transferido_de, [], 'fora do TRANSFER nao ha origem');
  eq(rc.normalizarEventoRevenueCat({ event: { type: 'RENEWAL' } }, 'h').ok, false, 'sem id: recusa');
  eq(rc.normalizarEventoRevenueCat(null, 'h').ok, false, 'corpo vazio: recusa');
  const igual = (a, b) => a === b;
  eq([rc.autorizacaoConfere(SEGREDO, SEGREDO, igual), rc.autorizacaoConfere(`Bearer ${SEGREDO}`, SEGREDO, igual),
      rc.autorizacaoConfere('errado', SEGREDO, igual), rc.autorizacaoConfere('', '', igual)],
    [true, true, false, false], 'autorizacao: valor puro ou Bearer; vazio nunca passa');

  // Handler
  const pedir = (corpo, auth = SEGREDO, metodo = 'POST') => handler(new Request('http://local.invalid/revenuecat-webhook', {
    method: metodo, headers: { 'content-type': 'application/json', ...(auth === null ? {} : { authorization: auth }) },
    body: metodo === 'POST' ? (typeof corpo === 'string' ? corpo : JSON.stringify(corpo)) : undefined,
  }));
  eq((await pedir(base, 'Bearer errado')).status, 401, 'segredo errado: 401');
  eq((await pedir(base, null)).status, 401, 'sem Authorization: 401');
  eq((await pedir(null, SEGREDO, 'GET')).status, 405, 'GET: 405');
  eq((await pedir('{quebrado', SEGREDO)).status, 400, 'JSON quebrado: 400');
  eq((await pedir('x'.repeat(70 * 1024), SEGREDO)).status, 413, 'corpo grande: 413');
  eq(chamadas.length, 0, 'nada chega ao banco sem passar pelas guardas');
  let r = await pedir(base);
  eq([r.status, await r.text()], [200, 'processado'], 'evento valido: 200');
  eq(chamadas[0].nome, 'play_aplicar_evento', 'chama a RPC certa');
  eq(/^[0-9a-f]{64}$/.test(chamadas[0].args.p_evento.corpo_hash), true, 'hash sha-256 do corpo');
  await pedir(base);
  eq(chamadas[1].args.p_evento.corpo_hash, chamadas[0].args.p_evento.corpo_hash, 'retentativa tem o mesmo hash (idempotencia no banco)');
  falharBanco = true;
  eq((await pedir(base)).status, 500, 'falha do banco: 500 para a RevenueCat tentar de novo');

  // Segredo nao aparece no codigo publicado nem em log.
  const fonte = fs.readFileSync(path.join(FN, 'revenuecat-webhook/index.ts'), 'utf8');
  eq(/console\.[a-z]+\([^)]*SECRET/.test(fonte), false, 'segredo nunca vai para log');

  console.log(`revenuecat-webhook: ${checks} verificacoes OK`);
})().catch((err) => { console.error(err); process.exit(1); });
