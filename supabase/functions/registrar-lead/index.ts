// Publicar com verify_jwt DESLIGADO, só nesta função: quem chama é a landing,
// sem login. Comando: supabase functions deploy registrar-lead --no-verify-jwt
import { createClient } from 'npm:@supabase/supabase-js@2.112.3';
import { criarHandlerLead } from '../_shared/registrar-lead.ts';

const url = Deno.env.get('SUPABASE_URL') ?? '';
const chave = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const admin = createClient(url || 'http://invalido', chave || 'ausente', {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

Deno.serve(criarHandlerLead({
  segredo: chave,
  configurado: Boolean(url && chave),
  rpc: (args, signal) => admin.rpc('registrar_lead', args).abortSignal(signal),
  log: (linha) => console.log(linha),
}));
