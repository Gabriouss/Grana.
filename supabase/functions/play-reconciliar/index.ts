// Reconciliacao da assinatura pela Google Play (M1 da revisao de 24/12/2026).
// Quem comprou ou restaurou antes do logIn pode ficar sem plano: o webhook
// chega so com o id anonimo da RevenueCat. O app chama esta funcao depois do
// logIn (e no "Restaurar compras"); ela le na RevenueCat, com chave secreta,
// as assinaturas da conta do JWT e manda a foto para play_reconciliar.
// O app nunca informa plano, recibo nem conta: so o JWT.
//
// Publicar COM verificacao de JWT. Segredo proprio:
// REVENUECAT_SUBSCRIBER_READ_KEY (chave secreta v1 da RevenueCat, so leitura
// de assinante). Sem ela responde 503 e nada muda. Pendente, nao publicada.
import { createClient } from 'npm:@supabase/supabase-js@2.112.3';
import { corsHeaders } from 'npm:@supabase/supabase-js@2.112.3/cors';
import { fotoDoAssinante } from '../_shared/revenuecat.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const REVENUECAT_SUBSCRIBER_READ_KEY = Deno.env.get('REVENUECAT_SUBSCRIBER_READ_KEY') ?? '';
const RC_URL = 'https://api.revenuecat.com/v1/subscribers/';
const RC_TIMEOUT_MS = 8000;

const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function json(body: Record<string, unknown>, status = 200): Response {
  return Response.json(body, { status, headers: { ...corsHeaders, 'Cache-Control': 'no-store' } });
}

function bearer(req: Request): string | null {
  const match = (req.headers.get('authorization') ?? '').match(/^Bearer\s+(.+)$/i);
  return match?.[1] ?? null;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  void req.body?.cancel().catch(() => {});
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    console.error('[play-reconciliar] configuração obrigatória ausente');
    return json({ error: 'not_configured' }, 500);
  }
  if (!REVENUECAT_SUBSCRIBER_READ_KEY) return json({ error: 'reconciliacao_desligada' }, 503);

  const token = bearer(req);
  if (!token) return json({ error: 'unauthorized' }, 401);
  const { data: userData, error: authError } = await admin.auth.getUser(token);
  const uid = userData?.user?.id;
  if (authError || !uid) return json({ error: 'unauthorized' }, 401);

  const reserva = await admin.rpc('play_reconciliar_reservar', { p_user: uid });
  if (reserva.error) {
    console.error('[play-reconciliar] falha no freio', { code: reserva.error.code ?? 'db_error' });
    return json({ error: 'db_error' }, 500);
  }
  if (reserva.data !== true) return json({ error: 'aguarde' }, 429);

  let corpo: unknown;
  try {
    const resp = await fetch(RC_URL + encodeURIComponent(uid), {
      headers: { Authorization: `Bearer ${REVENUECAT_SUBSCRIBER_READ_KEY}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(RC_TIMEOUT_MS),
    });
    if (resp.status === 404) return json({ ok: true, processadas: 0 });
    if (!resp.ok) {
      console.error('[play-reconciliar] RevenueCat respondeu erro', { status: resp.status });
      return json({ error: 'revenuecat_indisponivel' }, 502);
    }
    corpo = await resp.json();
  } catch {
    console.error('[play-reconciliar] RevenueCat sem resposta');
    return json({ error: 'revenuecat_indisponivel' }, 502);
  }

  const foto = fotoDoAssinante(corpo, new Date());
  if (!foto.ok) return json({ error: foto.motivo }, 502);
  if (foto.foto.assinaturas.length === 0) return json({ ok: true, processadas: 0 });

  const { data, error } = await admin.rpc('play_reconciliar', { p_user: uid, p_foto: foto.foto });
  if (error) {
    console.error('[play-reconciliar] falha ao reconciliar', { code: error.code ?? 'db_error' });
    return json({ error: 'db_error' }, 500);
  }
  const r = (data ?? {}) as Record<string, unknown>;
  return json({
    ok: true,
    processadas: r.processadas ?? 0,
    conflitos: r.conflitos ?? 0,
    atrasadas: r.atrasadas ?? 0,
    plano: r.plano ?? null,
  });
});
