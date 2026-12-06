import { readFileSync } from 'fs';
import path from 'path';

function ler(relativo: string): string {
  return readFileSync(path.join(__dirname, '..', relativo), 'utf8');
}

const task = ler('lib/widget-voz-task.ts');
const operacoes = ler('lib/voice-operations.ts');
const notificacoes = ler('lib/widget-voz-notificacoes.ts');
const resposta = ler('components/RespostaVozWidget.tsx');
const manifest = ler('modules/grana-voice-widget/android/src/main/AndroidManifest.xml');
const push = ler('supabase/functions/enviar-lembretes-habito/index.ts');
const fatura = ler('supabase/migrations/20261206143200_pagamento_fatura_voz.sql').replace(/\r\n/g, '\n');

let total = 0;
let falhas = 0;
function checar(nome: string, condicao: boolean) {
  total++;
  if (!condicao) {
    falhas++;
    console.error(`FALHOU: ${nome}`);
  }
}

checar('a tarefa exige requestId antes de transcrever', /if \(!requestId\) throw/.test(task));
// Aceita argumentos extras depois do requestId (o `contexto` entrou em 81758a6):
// a guarda existe para o requestId chegar ao processamento, não para fixar a aridade.
checar('o requestId chega ao processamento financeiro', /processar\(caminho, requestId[,)]/.test(task));
checar('nenhuma escrita financeira da voz usa insert direto do cliente',
  !/data\.add(?:Bill|Transaction|InstallmentPurchase)\(/.test(task));
/* Desde o pagamento de fatura por voz (deb3255f) são cinco escritas: conta, transação,
   parcelamento e transação no crédito, mais a fatura. Todas passam pela RPC com o
   requestId da fala; nenhuma pode sair dela nem perder o requestId. */
checar('conta, transação, parcelamento e fatura usam a RPC idempotente',
  (task.match(/registrarOperacaoVoz\(requestId/g) ?? []).length === 5
  && (task.match(/registrarOperacaoVoz\(/g) ?? []).length === 6
  && /registrarOperacaoVoz\(requestId, payload\.source \?\? 'widget', pagamento, original\)/.test(task));
checar('o recibo carrega operationId', /operationId: resultado\.operationId/.test(task)
  && /operationId\?: string/.test(notificacoes));
checar('desfazer novo usa uma única RPC atômica', /await desfazerOperacaoVoz\(dados\.operationId\)/.test(resposta));
checar('notificações antigas preservam o fallback local', /for \(const id of dados\.ids\)/.test(resposta));
/* A fatura tem RPC própria (`pagar_fatura_voz`); as outras seguem em `registrar_operacao_voz`.
   As duas recebem o mesmo requestId, e a da fatura mantém a idempotência no servidor:
   chave (user_id, request_id), trava pelo requestId e replay do resultado gravado. */
checar('cliente chama registro, fatura e undo pelos nomes públicos corretos',
  /rpc\(kind === 'invoice_payment' \? 'pagar_fatura_voz' : 'registrar_operacao_voz', \{\s*p_request_id: requestId,/.test(operacoes)
  && (operacoes.match(/rpc\(/g) ?? []).length === 2
  && /rpc\('desfazer_operacao_voz'/.test(operacoes));
checar('pagar_fatura_voz é idempotente pelo requestId',
  /primary key \(user_id, request_id\)/.test(fatura)
  && /pg_advisory_xact_lock\(hashtextextended\(v_user::text \|\| ':fatura-voz:' \|\| p_request_id::text, 0\)\)/.test(fatura)
  && /where user_id = v_user and request_id = p_request_id;\s*if found then\s*if v_existente\.payload is distinct from p_payload then/.test(fatura)
  && /return v_existente\.result \|\| jsonb_build_object\('replayed', true\)/.test(fatura)
  && /insert into public\.voice_invoice_payments \(user_id, request_id, source, payload, result\)/.test(fatura));
checar('nenhum receiver de widget fica exportado', !/android:exported="true"/.test(manifest));
checar('push remoto leva collapseId', /collapseId: chave/.test(push));
checar('push Android leva tag de substituição', /plataforma === 'android'[\s\S]*tag: chave/.test(push));

console.log(`${total - falhas}/${total} guardas de idempotência da voz passaram`);
if (falhas > 0) process.exit(1);
