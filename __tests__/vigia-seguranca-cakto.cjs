'use strict';

// Sem .env, rede, contas ou pedidos reais.
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
const { SQL, avaliar, executar } = require('../scripts/vigia-seguranca-cakto.cjs');
let verificacoes = 0;
function conferir(atual, esperado) {
  assert.deepEqual(atual, esperado);
  verificacoes++;
}

const env = {
  EXPO_PUBLIC_SUPABASE_URL: 'https://' + 'x'.repeat(20) + '.supabase.co',
  SUPABASE_ACCESS_TOKEN: 'teste-banco', CAKTO_CLIENT_ID: 'teste-cliente', CAKTO_CLIENT_SECRET: 'teste-chave',
};
const token = 'teste-oauth';
const compra = {
  id: 'pedido-simulado', refId: 'referencia-simulada', status: 'paid', subscription: 'assinatura-simulada',
  customer: { name: 'Cliente Ficticio', email: 'teste@example.invalid', phone: '00000000000', doc: '99999999999' },
};
const ativa = { pedido: compra.id, assinatura: compra.subscription, registrada: true };
const banco = { internos: 12, longas: 0, enforce: true, whatsapp: false, ativas: [ativa] };
const pagina = { count: 1, next: null, results: [compra] };
const base = 'https://api.cakto.com.br/public_api/';
const primeira = base + 'orders/?limit=100&ordering=createdAt';
const segunda = base + 'orders/?offset=1';
const privados = [...Object.values(env), token, compra.id, compra.refId, compra.subscription, ...Object.values(compra.customer)];

async function rodar({ dados = banco, paginas = [pagina], falha, credenciais = env } = {}) {
  const chamadas = [], saida = [];
  const codigo = await executar({
    env: credenciais,
    emitir: linha => saida.push(linha),
    requisicao: async (url, op) => {
      chamadas.push({ url, op });
      if (falha && chamadas.length === falha.etapa) return falha.resposta();
      if (chamadas.length === 1) return Response.json([{ seguranca: dados }]);
      if (chamadas.length === 2) return Response.json({ access_token: token });
      return Response.json(paginas[chamadas.length - 3]);
    },
  });
  conferir(saida.length, 1);
  conferir(privados.some(x => saida[0].includes(x)), false);
  conferir(chamadas.every(c => c.op.redirect === 'error' && c.op.signal instanceof AbortSignal), true);
  return { codigo, resumo: JSON.parse(saida[0]), chamadas };
}

async function provarConsultas() {
  const { codigo, resumo, chamadas } = await rodar();
  conferir(codigo, 0);
  conferir(resumo.alertas, []);
  conferir(chamadas.map(c => [c.url, c.op.method]), [
    ['https://api.supabase.com/v1/projects/' + 'x'.repeat(20) + '/database/query', 'POST'],
    [base + 'token/', 'POST'], [primeira, 'GET'],
  ]);
  conferir(JSON.parse(chamadas[0].op.body), { query: SQL, read_only: true });
  conferir(/^begin read only;[\s\S]+;\nrollback;$/.test(SQL), true);
  conferir(/\b(insert|update|delete|truncate|drop|commit|execute|call|copy)\b/i.test(SQL), false);
  conferir(chamadas[0].op.headers.Authorization, 'Bearer ' + env.SUPABASE_ACCESS_TOKEN);
  conferir(Object.fromEntries(chamadas[1].op.body), { client_id: env.CAKTO_CLIENT_ID, client_secret: env.CAKTO_CLIENT_SECRET });
  conferir(chamadas[2].op.headers.Authorization, 'Bearer ' + token);
  for (const [mudanca, alerta] of [
    [{ internos: 13 }, 'cortesias'], [{ internos: 11 }, 'cortesias'], [{ longas: 1 }, 'acesso_maior_400_dias'],
    [{ enforce: false }, 'exigencia_assinatura'], [{ enforce: null }, 'exigencia_assinatura'],
    [{ whatsapp: true }, 'canal_whatsapp'], [{ whatsapp: null }, 'canal_whatsapp'],
    [{ ativas: [{ ...ativa, registrada: false }] }, 'sem_evento'],
    [{ ativas: [{ ...ativa, pedido: 'pedido-outro' }] }, 'sem_pagamento_confirmado'],
    [{ ativas: [{ ...ativa, assinatura: 'outra' }] }, 'sem_pagamento_confirmado'],
    [{ ativas: [{ ...ativa, assinatura: null, pedido: null }] }, 'sem_pagamento_confirmado'],
  ]) {
    const r = await rodar({ dados: { ...banco, ...mudanca } });
    conferir([r.codigo, r.resumo.alertas], [2, [alerta]]);
  }
  for (const status of ['refunded', 'waiting_payment', 'chargeback', 'canceled']) {
    const r = await rodar({ paginas: [{ ...pagina, results: [{ ...compra, status }] }] });
    conferir([r.codigo, r.resumo.semPagamento], [2, 1]);
  }
  const semPedidos = { count: 0, next: null, results: [] };
  conferir((await rodar({ dados: { ...banco, ativas: [] }, paginas: [semPedidos] })).codigo, 0);
  conferir((await rodar({ paginas: [semPedidos] })).codigo, 2);
  const antigas = { ...compra, id: 'antiga', refId: 'primeira' };
  const dupla = await rodar({ paginas: [
    { count: 2, next: segunda, results: [antigas] },
    { count: 2, next: null, results: [{ ...compra, subscription: { id: compra.subscription } }] },
  ] });
  conferir([dupla.codigo, dupla.resumo.pedidosLidos, dupla.resumo.paginas], [0, 2, 2]);
  conferir([dupla.chamadas[3].url, dupla.chamadas[3].op.method], [segunda, 'GET']);
  for (const pedido of [compra.refId, null]) {
    conferir((await rodar({ dados: { ...banco, ativas: [{ ...ativa, pedido }] } })).codigo, 0);
  }
  for (const next of [null, undefined, '', primeira, 'https://outro.invalid/', base + 'token/',
    'http://api.cakto.com.br/public_api/orders/', 'https://x@api.cakto.com.br/public_api/orders/', 'https://[']) {
    const r = await rodar({ paginas: [{ ...pagina, count: 2, next }] });
    conferir([r.codigo, r.chamadas.length, r.resumo.alertas], [2, 3, ['paginacao_incompleta']]);
  }
  for (const paginas of [
    [{ ...pagina, count: 2, next: segunda }, { ...pagina, count: 2 }],
    [{ ...pagina, count: 2, next: segunda }, { ...pagina, count: 3 }],
    [{ ...pagina, count: undefined }], [{ ...pagina, results: null }], [{ ...pagina, next: segunda }],
    [{ ...pagina, count: 0 }], [{ ...pagina, results: [{}] }],
    Array.from({ length: 100 }, (_, i) => ({
      count: 101, next: base + 'orders/?offset=' + (i + 1), results: [{ ...compra, id: 'ordem' + i, refId: 'ref' + i }],
    })),
  ]) {
    const r = await rodar({ paginas });
    conferir([r.codigo, r.resumo.alertas.includes('paginacao_incompleta')], [2, true]);
    conferir(r.chamadas.length <= 102, true);
  }
  for (const etapa of [1, 2, 3]) {
    for (const resposta of [
      () => { throw Error(privados.join(' ')); },
      () => new Response(privados.join(' '), { status: 403 }),
      () => new Response(privados.join(' ')),
    ]) {
      const r = await rodar({ falha: { etapa, resposta } });
      conferir([r.codigo, r.chamadas.length, r.resumo.erro], [1, etapa, ['supabase', 'cakto_oauth', 'cakto_pedidos'][etapa - 1]]);
    }
  }
  const ausente = await rodar({ credenciais: {} });
  conferir([ausente.codigo, ausente.chamadas.length], [1, 0]);
}

async function provarSQL() {
  const db = new PGlite();
  async function ler() {
    const resultado = await db.exec(SQL);
    return resultado[1].rows[0].seguranca;
  }
  try {
    await db.exec(`
      create table subscriptions (provider text, status text, access_until timestamptz, provider_order_id text,
        provider_subscription_id text, last_event_id text, last_event_metadata jsonb);
      create table cobranca_eventos (provider text, event_id text, event_type text, order_id text, subscription_id text,
        anonimizado_em timestamptz);
      create table app_backend_config (id smallint, enforce_subscriptions boolean);
      create table feature_flags (key text, enabled boolean);
      insert into app_backend_config values (1, true);
      insert into feature_flags values ('whatsapp', false);
      insert into subscriptions select 'interno', 'active', now()+interval '5 years' from generate_series(1,12);
      insert into subscriptions values
        ('cakto','canceled',now()+interval '400 days','outro',null,null,null),
        ('cakto','active',now()+interval '365 days','antiga','sub','recente','{"order_id":"nova"}');
      insert into cobranca_eventos values
        ('cakto','antigo','approved','antiga','sub',null),
        ('kiwify','recente','approved','nova','sub',null),
        ('cakto','recente','renewed','nova','sub',now());
    `);
    const inicial = await ler();
    conferir(inicial, { ...banco, ativas: [{ pedido: 'nova', assinatura: 'sub', registrada: false }] });
    conferir(avaliar(inicial, { pedidos: [{ id: 'antiga', status: 'paid', subscription: 'sub' }], completa: true }).semPagamento, 1);
    await db.exec("update cobranca_eventos set anonimizado_em = null, subscription_id = 'outra' where event_id = 'recente'");
    conferir((await ler()).ativas[0].registrada, false);
    await db.exec("update cobranca_eventos set subscription_id = 'sub', event_type = 'refunded' where event_id = 'recente'");
    conferir((await ler()).ativas[0].registrada, false);
    await db.exec("update cobranca_eventos set event_type = 'renewed' where event_id = 'recente'");
    conferir((await ler()).ativas[0].registrada, true);
    await db.exec(`update subscriptions set access_until = now()+interval '401 days',
      provider_order_id='sub', last_event_metadata=null where provider='cakto' and status='active';
      delete from app_backend_config; delete from feature_flags;`);
    conferir(await ler(), { ...banco, longas: 1, whatsapp: null, enforce: null,
      ativas: [{ pedido: null, assinatura: 'sub', registrada: true }] });
  } finally {
    await db.close();
  }
}

(async () => {
  await provarConsultas();
  await provarSQL();
  console.log('vigia-seguranca-cakto: ' + verificacoes + ' verificações, SQL real no PGlite e APIs simuladas.');
})().catch(e => { console.error(e); process.exitCode = 1; });
