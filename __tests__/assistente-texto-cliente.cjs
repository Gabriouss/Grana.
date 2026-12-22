const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const fonte = fs.readFileSync('lib/assistente.ts', 'utf8');
const codigo = ts.transpileModule(fonte, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const original = 'Seu saldo: **R$ 500,00**.\n**Disponivel**: R$\u00a020,00 * 2.\nGasto: − R$ 35,90 e R$ **10**.\nSem par **fica.';
const esperado = 'Seu saldo: R$500,00.\nDisponivel: R$20,00 * 2.\nGasto: − R$35,90 e R$10.\nSem par **fica.';
const entrada = { id: 'u', papel: 'usuario', texto: '**minha mensagem**', ferramenta_usada: null, criado_em: new Date().toISOString() };
const resposta = { ...entrada, id: 'a', papel: 'assistente', texto: original };
const dados = [resposta, entrada];
let enviado;
const query = { select() { return this; }, gte() { return this; }, order() { return this; }, async limit() { return { data: dados, error: null }; } };
const mod = { exports: {} };
vm.runInNewContext(codigo, {
  exports: mod.exports, module: mod, console, AbortController, setTimeout, clearTimeout,
  process: { env: { EXPO_PUBLIC_SUPABASE_URL: 'https://teste.invalid' } },
  // Fora do modo teste da landing (lib/modo-teste.ts), que é o caminho que este teste cobre.
  require: (id) => { if (id === './modo-teste') return { MODO_TESTE: false }; if (id === './assistente-teste') return { respostaDoTeste: () => { throw Error('modo teste nao deveria responder aqui'); } }; assert.equal(id, './supabase'); return { supabase: { from: () => query, auth: {
    getSession: async () => ({ data: { session: { user: { id: 'usuario-sintetico' }, access_token: 'token-ficticio-teste' } } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
  } } }; },
  fetch: async (_url, opts) => { enviado = JSON.parse(opts.body); return { ok: true, json: async () => ({ resposta: original, ferramenta: 'consultar_saldo' }) }; },
});
(async () => {
  const historico = await mod.exports.fetchMensagens();
  assert.equal(historico[0].texto, entrada.texto, 'texto do usuario preservado');
  assert.equal(historico[1].texto, esperado, 'respostas antigas sem marcadores literais');
  assert.equal(resposta.texto, original, 'nao altera objeto recebido do banco');
  const nova = await mod.exports.enviarPergunta(entrada.texto, [entrada]);
  assert.equal(nova.resposta, esperado, 'resposta nova sem marcadores literais');
  assert.equal(nova.ferramenta, 'consultar_saldo');
  assert.equal(enviado.mensagem, entrada.texto);
  assert.deepEqual(enviado.historico, [entrada]);
  console.log('7/7 checagens do cliente real do assistente passaram');
})().catch((e) => { console.error(e); process.exitCode = 1; });
