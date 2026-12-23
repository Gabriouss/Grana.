// Webhook da RevenueCat (assinatura pela Google Play). Publicar com
// --no-verify-jwt: quem chama e a RevenueCat, nao um usuario logado.
// Segredo proprio: REVENUECAT_WEBHOOK_SECRET (mesmo valor do campo
// Authorization no painel da RevenueCat). Pendente, nao publicada.
//
// Entrega "pelo menos uma vez": retentativas reusam o mesmo event.id, e a RPC
// play_aplicar_evento faz o resto (idempotencia, ordem por event_timestamp,
// recibo ligado a outra conta, ambiente aceito). Responde rapido e so pede
// nova tentativa (500) quando o banco falha.
import { createClient } from 'npm:@supabase/supabase-js@2.112.3';
import { lerCorpoLimitado } from '../_shared/request-body.ts';
import { timingSafeEqual } from '../_shared/seguranca.ts';
import { autorizacaoConfere, normalizarEventoRevenueCat } from '../_shared/revenuecat.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const REVENUECAT_WEBHOOK_SECRET = Deno.env.get('REVENUECAT_WEBHOOK_SECRET') ?? '';
const MAX_BODY_BYTES = 64 * 1024;

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function sha256Hex(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  if (!REVENUECAT_WEBHOOK_SECRET || !SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    console.error('[revenuecat-webhook] configuração obrigatória ausente');
    return new Response('Not configured', { status: 500 });
  }

  if (!autorizacaoConfere(req.headers.get('authorization') ?? '', REVENUECAT_WEBHOOK_SECRET, timingSafeEqual)) {
    void req.body?.cancel().catch(() => {});
    return new Response('Unauthorized', { status: 401 });
  }

  const lido = await lerCorpoLimitado(req, MAX_BODY_BYTES);
  if (!lido.ok) return Response.json({ error: 'request_body_rejected' }, { status: lido.status });

  let corpo: unknown;
  try {
    corpo = JSON.parse(new TextDecoder().decode(lido.bytes));
  } catch {
    return new Response('Invalid JSON', { status: 400 });
  }

  const normalizado = normalizarEventoRevenueCat(corpo, await sha256Hex(lido.bytes));
  if (!normalizado.ok) return new Response(normalizado.motivo, { status: 400 });

  const { data, error } = await supabase.rpc('play_aplicar_evento', { p_evento: normalizado.evento });
  if (error) {
    console.error('[revenuecat-webhook] falha ao aplicar evento', {
      code: error.code ?? 'db_error',
      tipo: normalizado.evento.tipo,
    });
    return new Response('db error', { status: 500 });
  }
  return new Response(String(data ?? 'ok'), { status: 200 });
});
