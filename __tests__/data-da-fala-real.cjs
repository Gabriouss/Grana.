/*
 * O `lib/data-da-fala.ts` REAL, para os testes que executam uma função de
 * tela extraída do arquivo (as revisões de voz leem a data da fala nele,
 * data na voz, 30/09/2026). Carrega apenas os módulos puros locais de `lib/`.
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const cache = new Map();
function carregar(nome) {
  const arquivo = path.join(__dirname, '..', 'lib', `${nome}.ts`);
  if (cache.has(arquivo)) return cache.get(arquivo);
  const modulo = {};
  cache.set(arquivo, modulo);
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(arquivo, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText, {
    exports: modulo, Date, JSON, Number, String, Object, Array, RegExp, Math, Set, Map, Intl, Error,
    require: (id) => {
      if (id.startsWith('./')) return carregar(id.slice(2));
      throw new Error(`import inesperado em lib/${nome}.ts: ${id}`);
    },
  }, { filename: arquivo });
  return modulo;
}

const modulo = carregar('data-da-fala');
if (typeof modulo.dataDaFala !== 'function') throw new Error('lib/data-da-fala.ts não exporta dataDaFala');
module.exports = modulo;
