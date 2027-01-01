'use strict';

// Somente leitura. Retorno 0 limpo, 2 divergência, 1 erro de consulta.
// Não importar o admin, persistir respostas ou mostrar IDs, URLs ou erros brutos.
const fs = require('node:fs');
const path = require('node:path');
const { parseEnv } = require('node:util');
const API = 'https://api.cakto.com.br/public_api';
const PEDIDOS = API + '/orders/';
const MAX_PAGINAS = 100;

// A primeira compra fica em provider_order_id mesmo após renovar.
// Se o webhook trouxe o pedido mais recente, uma compra antiga não basta.
const SQL = `begin read only;
with ativas as (
  select case when last_event_metadata ? 'order_id'
              then nullif(last_event_metadata->>'order_id', '')
              else nullif(nullif(provider_order_id, ''), provider_subscription_id) end as pedido,
         nullif(provider_subscription_id, '') as assinatura,
         nullif(last_event_id, '') as evento
    from public.subscriptions where provider = 'cakto' and status = 'active'
)
select json_build_object(
  'internos', (select count(*) from public.subscriptions where provider = 'interno'),
  'longas', (select count(*) from public.subscriptions
             where provider is distinct from 'interno' and access_until > now() + interval '400 days'),
  'enforce', (select enforce_subscriptions from public.app_backend_config where id = 1),
  'whatsapp', (select enabled from public.feature_flags where key = 'whatsapp'),
  'ativas', coalesce((select json_agg(json_build_object(
    'pedido', a.pedido, 'assinatura', a.assinatura, 'registrada', exists (
      select 1 from public.cobranca_eventos e
       where e.provider = 'cakto' and e.event_type in ('approved','renewed') and e.anonimizado_em is null
         and (a.evento is null or e.event_id = a.evento)
         and (a.assinatura is null or e.subscription_id is null or e.subscription_id = a.assinatura)
         and (e.order_id = a.pedido or (a.pedido is null and e.subscription_id = a.assinatura))
    )
  )) from ativas a), '[]'::json)
) as seguranca;
rollback;`;

function id(valor) {
  return typeof valor === 'string' && valor.trim() ? valor.trim() : null;
}

function avaliar(banco, lista) {
  const pagos = new Map();
  const assinaturasPagas = new Set();
  for (const p of lista.pedidos) {
    if (p.status !== 'paid') continue;
    const assinatura = id(p.subscription?.id ?? p.subscription);
    if (assinatura) assinaturasPagas.add(assinatura);
    for (const chave of [id(p.id), id(p.refId)]) if (chave) pagos.set(chave, assinatura);
  }
  const semEvento = banco.ativas.filter(a => a.registrada !== true).length;
  const semPagamento = banco.ativas.filter(a => {
    if (!a.pedido) return !a.assinatura || !assinaturasPagas.has(a.assinatura);
    if (!pagos.has(a.pedido)) return true;
    const assinatura = pagos.get(a.pedido);
    return Boolean(assinatura && a.assinatura && assinatura !== a.assinatura);
  }).length;
  const alertas = [];
  if (banco.internos !== 12) alertas.push('cortesias');
  if (banco.longas !== 0) alertas.push('acesso_maior_400_dias');
  if (banco.enforce !== true) alertas.push('exigencia_assinatura');
  if (banco.whatsapp !== false) alertas.push('canal_whatsapp');
  if (semEvento) alertas.push('sem_evento');
  if (semPagamento) alertas.push('sem_pagamento_confirmado');
  if (!lista.completa) alertas.push('paginacao_incompleta');
  return {
    internos: banco.internos, longas: banco.longas, exigenciaAtiva: banco.enforce === true,
    whatsappDesligado: banco.whatsapp === false, ativas: banco.ativas.length,
    pedidosLidos: lista.pedidos.length, paginas: lista.paginas, semEvento, semPagamento, alertas,
  };
}

async function listarPedidos(consultar, token) {
  const vistos = new Set();
  const ids = new Set();
  const lista = { pedidos: [], completa: false, paginas: 0 };
  let total;
  let proxima = PEDIDOS + '?limit=100&ordering=createdAt';
  while (lista.paginas < MAX_PAGINAS) {
    if (!id(proxima) || !URL.canParse(proxima, PEDIDOS)) return lista;
    const url = new URL(proxima, PEDIDOS);
    if (url.origin + url.pathname !== PEDIDOS || url.username || url.password || url.hash ||
        vistos.has(url.href)) return lista;
    vistos.add(url.href);
    const pagina = await consultar(url.href, { method: 'GET', headers: { Authorization: 'Bearer ' + token } });
    lista.paginas++;
    if (!Array.isArray(pagina?.results) || !Number.isSafeInteger(pagina.count) || pagina.count < 0) return lista;
    total ??= pagina.count;
    if (pagina.count !== total) return lista;
    for (const p of pagina.results) {
      const chave = id(p?.id) ?? id(p?.refId);
      if (!chave || ids.has(chave) || !id(p.status)) return lista;
      ids.add(chave);
      // Descartar todos os demais campos, inclusive os do comprador.
      lista.pedidos.push({ id: p.id, refId: p.refId, status: p.status, subscription: id(p.subscription?.id ?? p.subscription) });
    }
    if (pagina.next === null) {
      lista.completa = lista.pedidos.length === total;
      return lista;
    }
    if (!pagina.results.length || lista.pedidos.length >= total) return lista;
    proxima = pagina.next;
  }
  return lista;
}

async function executar({ env, requisicao, emitir }) {
  let etapa = 'configuracao';
  let http;
  async function consultar(url, opts) {
    const r = await requisicao(url, { ...opts, redirect: 'error', signal: AbortSignal.timeout(25_000) });
    if (!r.ok) {
      if (Number.isInteger(r.status) && r.status >= 100 && r.status <= 599) http = r.status;
      await r.body?.cancel();
      throw new Error('consulta');
    }
    return r.json();
  }
  try {
    const ref = /^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/.exec(env.EXPO_PUBLIC_SUPABASE_URL)?.[1];
    if (!ref || !env.SUPABASE_ACCESS_TOKEN || !env.CAKTO_CLIENT_ID || !env.CAKTO_CLIENT_SECRET) {
      throw new Error('configuracao');
    }
    etapa = 'supabase';
    const linhas = await consultar('https://api.supabase.com/v1/projects/' + ref + '/database/query', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + env.SUPABASE_ACCESS_TOKEN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: SQL, read_only: true }),
    });
    const banco = linhas?.[0]?.seguranca;
    if (linhas?.length !== 1 || !Array.isArray(banco?.ativas) ||
        !Number.isSafeInteger(banco.internos) || !Number.isSafeInteger(banco.longas)) throw new Error('formato');
    etapa = 'cakto_oauth';
    const auth = await consultar(API + '/token/', {
      method: 'POST', body: new URLSearchParams({ client_id: env.CAKTO_CLIENT_ID, client_secret: env.CAKTO_CLIENT_SECRET }),
    });
    if (!id(auth?.access_token)) throw new Error('token');
    etapa = 'cakto_pedidos';
    const lista = await listarPedidos(consultar, auth.access_token);
    const resumo = avaliar(banco, lista);
    emitir(JSON.stringify(resumo));
    return resumo.alertas.length ? 2 : 0;
  } catch {
    emitir(JSON.stringify({ erro: etapa, http }));
    return 1;
  }
}

module.exports = { SQL, avaliar, executar };
if (require.main === module) {
  try {
    const env = parseEnv(fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8'));
    executar({ env, requisicao: fetch, emitir: console.log }).then(codigo => { process.exitCode = codigo; });
  } catch {
    console.error('Falha ao carregar a configuração local.');
    process.exitCode = 1;
  }
}
