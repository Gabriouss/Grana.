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
    },
  };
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
