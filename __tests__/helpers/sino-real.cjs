/* O sino real da voz (`lib/avisos-banco/caixa-voz.ts` e `caixa-fila.ts`) para
 * os testes que carregam a tarefa ou a fila de voz com uma lista FECHADA de
 * dublês. Desde 50bf909e a revisão de voz é guardada no sino; um dublê dele
 * esconderia justamente a decisão que esses testes conferem.
 *
 * Recebe as fronteiras que o próprio teste já controla: o armazenamento do
 * aparelho, o dono local e, se o teste chegar à confirmação, as operações de
 * voz. `lib/limits` e `lib/data-da-fala` entram reais.
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const PUROS = require('../modulos-puros-reais.cjs');

const raiz = path.join(__dirname, '..', '..');

function sinoReal({ asyncStorage, sessaoOffline, voiceOperations } = {}) {
  if (!asyncStorage) throw new Error('sinoReal: informe o asyncStorage do teste');
  const cache = new Map();
  function carregar(relativo) {
    if (cache.has(relativo)) return cache.get(relativo);
    const exports = {};
    cache.set(relativo, exports);
    vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(raiz, relativo), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText, {
      exports, console, Date, JSON, Object, Array, String, Number, Error, Promise, Set, Map, Math, RegExp,
      setTimeout, clearTimeout, AbortController,
      require(id) {
        if (id === '@react-native-async-storage/async-storage') return asyncStorage;
        if (id in PUROS) return PUROS[id];
        if (id === '../sessao-offline' && sessaoOffline) return sessaoOffline;
        if (id === '../voice-operations' && voiceOperations) return voiceOperations;
        if (id === '../limits') return carregar('lib/limits.ts');
        if (id.startsWith('./')) return carregar(path.posix.join(path.posix.dirname(relativo), id) + '.ts');
        throw new Error(`sinoReal: import não simulado em ${relativo}: ${id}`);
      },
    }, { filename: relativo });
    return exports;
  }
  return carregar('lib/avisos-banco/caixa-voz.ts');
}

module.exports = { sinoReal };
