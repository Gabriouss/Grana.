// Normaliza o corpo do webhook da RevenueCat para a RPC play_aplicar_evento.
// Puro (sem rede, sem Deno): testado por __tests__/revenuecat-webhook.cjs.
// Nunca devolve o corpo bruto nem campos de preco/moeda alem do sinal do reembolso.

export type EventoPlay = {
  event_id: string;
  corpo_hash: string;
  tipo: string;
  ambiente: string | null;
  loja: string | null;
  user_id: string | null;
  original_transaction_id: string | null;
  produto_base: string | null;
  periodo_tipo: string | null;
  evento_ts: string;
  expira_em: string | null;
  carencia_ate: string | null;
  reembolso: boolean;
  /* Todos os ids da RevenueCat no evento (uuid em minusculas e ids anonimos).
     Com eles o banco liga a compra feita antes do logIn a conta (M1). */
  ids_rc: string[];
  /* TRANSFER: ids de origem (transferred_from). */
  transferido_de: string[];
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function texto(v: unknown, max = 300): string | null {
  return typeof v === 'string' && v.length > 0 && v.length <= max ? v : null;
}

function data(ms: unknown): string | null {
  return typeof ms === 'number' && Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : null;
}

/* A conta do Grana entra como app_user_id (o app chama Purchases.logIn com o
   id do Supabase). Id anonimo da RevenueCat ($RCAnonymousID:...) nao serve:
   procura o primeiro uuid entre app_user_id, original_app_user_id e aliases.
   TRANSFER manda o destino em transferred_to. */
function contaDoEvento(e: Record<string, unknown>): string | null {
  const candidatos: unknown[] = [];
  if (e.type === 'TRANSFER' && Array.isArray(e.transferred_to)) candidatos.push(...e.transferred_to);
  candidatos.push(e.app_user_id, e.original_app_user_id);
  if (Array.isArray(e.aliases)) candidatos.push(...e.aliases);
  for (const c of candidatos) if (typeof c === 'string' && UUID.test(c)) return c.toLowerCase();
  return null;
}

function idRc(v: unknown): string | null {
  const t = texto(v);
  if (!t) return null;
  return UUID.test(t) ? t.toLowerCase() : t;
}

function listaIds(...fontes: unknown[]): string[] {
  const ids = new Set<string>();
  for (const f of fontes) {
    for (const v of Array.isArray(f) ? f : [f]) {
      const id = idRc(v);
      if (id && ids.size < 50) ids.add(id);
    }
  }
  return [...ids];
}

export function normalizarEventoRevenueCat(
  corpo: unknown,
  corpoHash: string,
): { ok: true; evento: EventoPlay } | { ok: false; motivo: string } {
  if (!corpo || typeof corpo !== 'object') return { ok: false, motivo: 'corpo_invalido' };
  const e = (corpo as { event?: unknown }).event;
  if (!e || typeof e !== 'object') return { ok: false, motivo: 'sem_evento' };
  const ev = e as Record<string, unknown>;

  const id = texto(ev.id, 200);
  const tipo = texto(ev.type, 60);
  const ts = data(ev.event_timestamp_ms);
  if (!id || !tipo || !ts) return { ok: false, motivo: 'campos_obrigatorios' };

  const produto = texto(ev.product_id);
  const preco = typeof ev.price === 'number' ? ev.price : null;
  const motivoCancelamento = texto(ev.cancel_reason, 60);
  const reembolso = tipo === 'CANCELLATION'
    && ((preco !== null && preco < 0) || (motivoCancelamento === 'CUSTOMER_SUPPORT' && preco === null));

  return {
    ok: true,
    evento: {
      event_id: id,
      corpo_hash: corpoHash,
      tipo,
      ambiente: texto(ev.environment, 20),
      loja: texto(ev.store, 40),
      user_id: contaDoEvento(ev),
      original_transaction_id: texto(ev.original_transaction_id) ?? texto(ev.transaction_id),
      produto_base: produto ? produto.split(':')[0] : null,
      periodo_tipo: texto(ev.period_type, 20),
      evento_ts: ts,
      expira_em: data(ev.expiration_at_ms),
      carencia_ate: data(ev.grace_period_expiration_at_ms),
      reembolso,
      ids_rc: listaIds(ev.app_user_id, ev.original_app_user_id, ev.aliases, ev.transferred_from, ev.transferred_to),
      transferido_de: tipo === 'TRANSFER' ? listaIds(ev.transferred_from) : [],
    },
  };
}

export type AssinaturaFoto = {
  original_transaction_id: string;
  produto_base: string;
  ambiente: 'PRODUCTION' | 'SANDBOX';
  loja: 'PLAY_STORE';
  periodo_tipo: string | null;
  estado: 'active' | 'canceled' | 'billing_issue' | 'expired' | 'refunded';
  expira_em: string | null;
  carencia_ate: string | null;
};

function dataIso(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > 40) return null;
  const ms = Date.parse(v);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

/* Foto das assinaturas da Play de uma conta, a partir da resposta de
   GET /v1/subscribers/{app_user_id} da RevenueCat (play-reconciliar).
   So loja Play. O recibo e o store_transaction_id sem o sufixo "..N" da
   renovacao (GPA.1234..5 -> GPA.1234), que deve bater com o
   original_transaction_id dos webhooks: A CONFERIR com uma compra de teste. */
export function fotoDoAssinante(
  corpo: unknown,
  agora: Date,
): { ok: true; foto: { consultado_em: string; assinaturas: AssinaturaFoto[] } } | { ok: false; motivo: string } {
  if (!corpo || typeof corpo !== 'object') return { ok: false, motivo: 'corpo_invalido' };
  const sub = (corpo as { subscriber?: unknown }).subscriber;
  if (!sub || typeof sub !== 'object') return { ok: false, motivo: 'sem_assinante' };
  const lista = (sub as { subscriptions?: unknown }).subscriptions;
  const assinaturas: AssinaturaFoto[] = [];
  if (lista && typeof lista === 'object') {
    for (const [produto, bruto] of Object.entries(lista as Record<string, unknown>)) {
      if (!bruto || typeof bruto !== 'object' || assinaturas.length >= 50) continue;
      const a = bruto as Record<string, unknown>;
      if (String(a.store ?? '').toLowerCase() !== 'play_store') continue;
      const recibo = texto(a.store_transaction_id)?.replace(/\.\.\d+$/, '');
      const base = texto(produto, 200)?.split(':')[0];
      if (!recibo || !base) continue;
      const expira = dataIso(a.expires_date);
      const carencia = dataIso(a.grace_period_expires_date);
      const vivo = (iso: string | null) => iso === null || Date.parse(iso) > agora.getTime();
      let estado: AssinaturaFoto['estado'];
      if (dataIso(a.refunded_at)) estado = 'refunded';
      else if (dataIso(a.billing_issues_detected_at) && vivo(carencia ?? expira)) estado = 'billing_issue';
      else if (!vivo(expira)) estado = 'expired';
      else if (dataIso(a.unsubscribe_detected_at)) estado = 'canceled';
      else estado = 'active';
      const periodo = texto(a.period_type, 20);
      assinaturas.push({
        original_transaction_id: recibo,
        produto_base: base,
        ambiente: a.is_sandbox === true ? 'SANDBOX' : 'PRODUCTION',
        loja: 'PLAY_STORE',
        periodo_tipo: periodo ? periodo.toUpperCase() : null,
        estado,
        expira_em: expira,
        carencia_ate: carencia,
      });
    }
  }
  const consultado = dataIso((corpo as { request_date?: unknown }).request_date);
  const consultadoMs = consultado ? Math.min(Date.parse(consultado), agora.getTime()) : agora.getTime();
  return { ok: true, foto: { consultado_em: new Date(consultadoMs).toISOString(), assinaturas } };
}

/* Authorization configurado no painel da RevenueCat. Aceita o valor puro ou
   com "Bearer ". Comparacao em tempo constante para o mesmo tamanho. */
export function autorizacaoConfere(
  cabecalho: string,
  segredo: string,
  igual: (a: string, b: string) => boolean,
): boolean {
  if (!segredo || !cabecalho) return false;
  const a = igual(cabecalho, segredo);
  const b = igual(cabecalho, `Bearer ${segredo}`);
  return a || b;
}
