// Cargas de foco depois do primeiro quadro (21/12/2026): roda uma vez, depois do quadro, e o cancelamento vale em qualquer ponto.
const assert = require('node:assert/strict');
const fs = require('node:fs'); const path = require('node:path'); const vm = require('node:vm'); const ts = require('typescript');
const codigo = ts.transpileModule(fs.readFileSync(path.join(__dirname, '..', 'lib/depois-do-quadro.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
function carregar(env) { const exports = {}; vm.runInNewContext(codigo, { exports, ...env }); return exports.depoisDoQuadro; }
let checks = 0;
{ // Sem quadros (Node, testes): roda na hora, como antes.
  let n = 0; carregar({})(() => n++); assert.equal(n, 1); checks++;
}
function relogio() {
  const quadros = [], timers = [];
  return { quadros, timers, env: {
    requestAnimationFrame: fn => quadros.push(fn), cancelAnimationFrame: id => { quadros[id - 1] = null; },
    setTimeout: fn => timers.push(fn), clearTimeout: id => { timers[id - 1] = null; },
  }, quadro() { quadros.splice(0).forEach(f => f && f()); }, tarefas() { timers.splice(0).forEach(f => f && f()); } };
}
{ const r = relogio(); let n = 0; carregar(r.env)(() => n++);
  assert.equal(n, 0, 'não roda antes do quadro'); r.quadro(); assert.equal(n, 0, 'nem no próprio quadro'); r.tarefas(); assert.equal(n, 1, 'roda depois'); checks += 3; }
{ const r = relogio(); let n = 0; const cancelar = carregar(r.env)(() => n++); cancelar(); r.quadro(); r.tarefas(); assert.equal(n, 0, 'cancelado antes do quadro'); checks++; }
{ const r = relogio(); let n = 0; const cancelar = carregar(r.env)(() => n++); r.quadro(); cancelar(); r.tarefas(); assert.equal(n, 0, 'cancelado entre o quadro e a tarefa'); checks++; }
console.log(`depois-do-quadro: ${checks} verificações passaram`);
