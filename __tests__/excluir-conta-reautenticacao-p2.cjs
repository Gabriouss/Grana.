'use strict';
const assert = require('node:assert/strict');
const { runtime, pending, flush } = require('./helpers/auth-ui-runtime.cjs');
const file = 'components/ExcluirContaSheet.tsx';
function form(options = {}, valid = true) {
  const r = runtime(file, options); if (valid) r.field('Sua senha', 'SenhaFicticia19'); return r;
}
function freed(r) { r.render(); assert.equal(r.busy, false); assert.equal(r.submit().props.disabled, false); }
function untouched(r) {
  assert.equal(r.count('deleteUserAccount'), 0, 'zero exclusao quando identidade nao foi confirmada');
  assert.equal(r.count('signOut'), 0, 'zero saida em falha de reautenticacao');
  assert.equal(r.count('onClose'), 0); assert.equal(r.routes.length, 0); assert.equal(r.alerts.length, 0);
}
const cases = [];
const test = (name, body) => cases.push([name, body]);
for (const [label, value] of [['Error', Error('falha-sintetica')], ['null', null]]) {
  test(`reautenticacao rejeitada (${label}) nao apaga e libera UI`, async () => {
    const r = form({ reauthenticate: async () => { throw value; } });
    const outcome = await Promise.resolve(r.send()).then(() => ({ rejected: false }), () => ({ rejected: true }));
    untouched(r); assert.equal(r.count('reauthenticate'), 1);
    assert.equal(outcome.rejected, false, 'rejeicao deve ser capturada pelo componente'); freed(r);
    assert.ok(r.text.includes('falha-sintetica') || r.text.includes('Não foi possível excluir agora'));
    assert.equal(r.logs.length, 1); assert.equal(r.logs[0].length, 1, 'aviso fixo sem senha/erro bruto');
    assert.doesNotMatch(JSON.stringify(r.logs), /SenhaFicticia/);
  });
}
test('reautenticacao recusada por retorno preserva mensagem e zero efeitos destrutivos', async () => {
  const r = form({ reauthenticate: async () => ({ ok: false, error: 'Senha recusada de teste.' }) });
  await r.send(); untouched(r); freed(r); assert.match(r.text, /Senha recusada de teste/);
});
test('reautenticacao recusada sem texto preserva fallback', async () => {
  const r = form({ reauthenticate: async () => ({ ok: false }) });
  await r.send(); untouched(r); freed(r); assert.match(r.text, /confirmar sua identidade/);
});
test('senha vazia nao chama sequer reautenticacao', async () => {
  const r = form({}, false); await r.send(); untouched(r); freed(r);
  assert.equal(r.count('reauthenticate'), 0); assert.match(r.text, /Digite sua senha/);
});
test('reautenticacao pendente e depois rejeitada nunca inicia exclusao', async () => {
  const d = pending(); const r = form({ reauthenticate: () => d.promise });
  const outcome = Promise.resolve(r.send()).then(() => null, e => e);
  await flush(); r.render(); assert.equal(r.busy, true); untouched(r);
  d.reject(Error('falha-sintetica')); const error = await outcome;
  untouched(r); assert.equal(error, null, 'falha tardia deve ser capturada'); freed(r);
});
test('nova tentativa explicita depois da rejeicao so apaga apos identidade confirmada', async () => {
  let attempt = 0;
  const r = form({ reauthenticate: async () => { if (++attempt === 1) throw Error('falha-sintetica'); return { ok: true }; } });
  const outcome = await Promise.resolve(r.send()).then(() => null, e => e);
  untouched(r); assert.equal(outcome, null); freed(r);
  await r.send(); freed(r);
  assert.equal(r.count('reauthenticate'), 2); assert.equal(r.count('deleteUserAccount'), 1); assert.equal(r.count('signOut'), 1);
  assert.deepEqual(r.calls.map(c => c.name), ['reauthenticate', 'reauthenticate', 'deleteUserAccount', 'signOut']);
  assert.deepEqual(r.routes, ['/sign-in']);
});
test('sucesso completo preserva ordem e redirecionamento', async () => {
  const r = form(); await r.send(); freed(r);
  assert.deepEqual(r.calls.map(c => c.name), ['reauthenticate', 'deleteUserAccount', 'signOut']);
  assert.deepEqual(r.routes, ['/sign-in']); assert.equal(r.alerts.length, 0);
});
test('sucesso parcial preserva alerta antes de redirecionar', async () => {
  const r = form({ deleteUserAccount: async () => ({ completo: false }) });
  await r.send(); freed(r); assert.equal(r.count('deleteUserAccount'), 1); assert.equal(r.count('signOut'), 1);
  assert.equal(r.alerts.length, 1); assert.equal(r.alerts[0][0], 'Dados apagados'); assert.equal(r.routes.length, 0);
  r.alerts[0][2][0].onPress(); assert.deepEqual(r.routes, ['/sign-in']);
});
test('falha de exclusao mantem recibo, libera e nao sai', async () => {
  const r = form({ deleteUserAccount: async () => { throw Error('falha-exclusao-sintetica'); } });
  await r.send(); freed(r); assert.equal(r.count('reauthenticate'), 1); assert.equal(r.count('deleteUserAccount'), 1);
  assert.equal(r.count('signOut'), 0); assert.equal(r.routes.length, 0); assert.match(r.text, /falha-exclusao-sintetica/);
});
test('falha na saida apos exclusao mantem erro visivel e nao redireciona', async () => {
  const r = form({ signOut: async () => { throw Error('falha-saida-sintetica'); } });
  await r.send(); freed(r); assert.equal(r.count('deleteUserAccount'), 1); assert.equal(r.count('signOut'), 1);
  assert.equal(r.routes.length, 0); assert.match(r.text, /falha-saida-sintetica/);
});
/* `reauthenticate` real, recortada de lib/data.ts: só o SDK é dublê. */
function reautenticar(getUser, signIn) {
  const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript');
  const cwd = path.resolve(__dirname, '..'), base = process.env.AUTH_UI_BASE;
  const ler = f => (base ? require('node:child_process').execFileSync('git', ['show', `${base}:${f}`], { cwd, encoding: 'utf8' }) : fs.readFileSync(path.join(cwd, f), 'utf8')).replace(/\r\n/g, '\n');
  const data = ler('lib/data.ts'), inicio = data.indexOf('export async function reauthenticate');
  const recorte = data.slice(inicio, data.indexOf('export async function deleteUserAccount'));
  const rede = ler('lib/cache-de-tela.ts').match(/export function isLikelyNetworkError[\s\S]*?\n}\n/)[0];
  const exports = {};
  vm.runInNewContext(ts.transpileModule(rede + recorte, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText,
    { exports, supabase: { auth: { getUser, signInWithPassword: signIn } } });
  return exports.reauthenticate('SenhaFicticia19');
}
const logado = async () => ({ data: { user: { email: 'teste@fixture.invalid' } }, error: null });
const semRede = { name: 'AuthRetryableFetchError', message: 'Network request failed', status: 0 };
test('sem rede nao diz sessao expirada nem senha incorreta', async () => {
  const antes = await reautenticar(async () => ({ data: { user: null }, error: semRede }), () => { throw Error('nao chama'); });
  const depois = await reautenticar(logado, async () => ({ error: semRede }));
  for (const r of [antes, depois]) { assert.equal(r.ok, false); assert.match(r.error, /Sem conexão com a internet/); }
});
test('cada recusa do login tem a sua frase', async () => {
  const com = error => reautenticar(logado, async () => ({ error }));
  assert.equal((await com({ code: 'invalid_credentials', status: 400, message: 'Invalid login credentials' })).error, 'Senha incorreta.');
  assert.match((await com({ status: 429, message: 'rate' })).error, /Muitas tentativas/);
  assert.match((await com({ name: 'AuthRetryableFetchError', status: 503, message: '{}' })).error, /servidor não respondeu/);
  assert.match((await com({ status: 400, message: 'captcha protection' })).error, /confirmar sua senha agora/);
  assert.equal((await com(null)).ok, true);
  const expirada = await reautenticar(async () => ({ data: { user: null }, error: { name: 'AuthSessionMissingError', status: 400, message: 'Auth session missing!' } }), null);
  assert.match(expirada.error, /Sessão expirada/);
});
(async () => {
  let failed = 0;
  for (const [name, body] of cases) { try { await body(); console.log('OK', name); } catch (e) { failed++; console.log('FAIL', name, e.message); } }
  console.log(JSON.stringify({ suite: 'excluir-conta-reautenticacao-p2', total: cases.length, passed: cases.length - failed, failed, base: process.env.AUTH_UI_BASE ?? 'working-tree' }));
  process.exitCode = failed ? 1 : 0;
})();
