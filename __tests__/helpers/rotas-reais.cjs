const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');

/* O destino passa pelo resolvedor REAL do expo-router, com a árvore de app/, e
   a rota encontrada tem de estar aberta pelas guardas REAIS de app/_layout.tsx.
   Comparar só o texto não pegou o defeito: '/' existe, mas resolve para a
   landing (`index`), fechada com sessão, e o roteador ignora a ida calado. */
function criarRoteador() {
  const Module = require('node:module');
  const carregar = Module._load;
  const oco = new Proxy({ __esModule: true, Platform: { OS: 'web', select: o => o.web ?? o.default } }, {
    get: (alvo, chave) => chave in alvo ? alvo[chave] : Object.assign(() => ({}), { create: x => x, get: () => ({}) }),
  });
  Module._load = function (id, ...resto) {
    return /^(react-native|expo-constants|expo-linking|expo-modules-core|expo)($|\/)/.test(id) ? oco : carregar.call(this, id, ...resto);
  };
  try {
    const base = path.join(root, 'node_modules/expo-router/build');
    const { getRoutes } = require(path.join(base, 'getRoutes'));
    const { getReactNavigationConfig } = require(path.join(base, 'getReactNavigationConfig'));
    const { getStateFromPath } = require(path.join(base, 'fork/getStateFromPath'));
    const arquivos = fs.readdirSync(path.join(root, 'app'), { recursive: true }).map(f => './' + String(f).replace(/\\/g, '/'))
      .filter(f => f.endsWith('.tsx') && !/^\.\/\+(html|native-intent)/.test(f));
    const contexto = Object.assign(() => ({ default: () => null }), { keys: () => arquivos, resolve: x => x, id: 'app' });
    const config = getReactNavigationConfig(getRoutes(contexto), true);
    return href => getStateFromPath.call({}, href, config).routes[0].name;
  } finally { Module._load = carregar; }
}
function rotasAbertas(session, emRecuperacao, estadoAcesso) {
  const layout = fs.readFileSync(path.join(root, 'app/_layout.tsx'), 'utf8');
  const abertas = [];
  const nomes = trecho => [...trecho.matchAll(/<Stack\.Screen name="([^"]+)"/g)].map(m => m[1]);
  const grupo = /<Stack\.Protected guard=\{([^}]+)\}>([\s\S]*?)<\/Stack\.Protected>/g;
  assert.equal([...layout.matchAll(grupo)].length, 4, 'as guardas do layout mudaram: reveja lib/destino-da-sessao.ts');
  for (const [, guarda, telas] of layout.matchAll(grupo)) {
    if (vm.runInNewContext(guarda, { session, emRecuperacao, estadoAcesso })) abertas.push(...nomes(telas));
  }
  return [...abertas, ...nomes(layout.replace(grupo, ''))];
}

module.exports = { criarRoteador, rotasAbertas };
