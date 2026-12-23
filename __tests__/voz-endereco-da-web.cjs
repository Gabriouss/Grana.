/*
 * O endereço do áudio que o núcleo de voz manda transcrever (23/12/2026).
 *
 *   node __tests__/voz-endereco-da-web.cjs
 *
 * Na web o gravador devolve `blob:https://...`. O núcleo punha `file://` na
 * frente, o navegador não abria o endereço e nenhuma fala era gravada. E o
 * nome `widget.m4a` ia junto, embora o navegador grave outro formato.
 *
 * Módulos REAIS: `lib/widget-voz-task.ts` e `lib/voz.ts`, juntos, até o corpo
 * do envio. Dublês: disco, banco, sessão e rede (nenhuma chamada sai daqui).
 * Celular e widget têm de sair com o endereço, o nome e o tipo de sempre.
 */
require('./helpers/falha-com-duble-incompleto.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const root = path.join(__dirname, '..');
let checagens = 0;
const ok = (nome) => { checagens++; console.log('  ok  ' + nome); };

class FormGravado {
  partes = [];
  append(nome, valor, arquivo) { this.partes.push({ nome, valor, arquivo }); }
}

/** Uma fala completa, do endereço do gravador ao envio e à gravação. */
async function falar({ plataforma, caminho, source, tipoDoAudio = 'audio/webm' }) {
  const visto = { chamadas: [], abertos: [], envios: [], escritas: [], falhas: [], sucessos: 0 };
  const armazem = new Map();
  const cache = new Map();
  const AsyncStorage = {
    getItem: async (k) => armazem.get(k) ?? null,
    setItem: async (k, v) => { armazem.set(k, v); },
    removeItem: async (k) => { armazem.delete(k); },
    getAllKeys: async () => [...armazem.keys()],
    multiGet: async (ks) => ks.map((k) => [k, armazem.get(k) ?? null]),
  };
  const dubles = {
    'react-native': { Platform: { OS: plataforma }, AppRegistry: { registerHeadlessTask() {} } },
    '@react-native-async-storage/async-storage': { __esModule: true, default: AsyncStorage },
    'expo-file-system/legacy': {
      documentDirectory: 'file:///files/', makeDirectoryAsync: async () => {}, copyAsync: async () => {},
      deleteAsync: async () => {}, getInfoAsync: async () => ({ exists: false }), readDirectoryAsync: async () => [],
    },
    'expo-file-system': { File: class {
      constructor(uri) { visto.abertos.push(uri); }
      exists = true; size = 4; type = 'audio/mp4';
      async bytes() { return new Uint8Array([1, 2, 3, 4]); }
    } },
    'expo/fetch': { fetch: async (_url, init) => {
      visto.envios.push(init.body.partes.find((p) => p.nome === 'audio'));
      return Response.json({ status: 'ready', transcript: 'Mercado R$ 120 no débito.' });
    } },
    '@/modules/grana-voice-widget': { definirEstado() {} },
    './voz-local': { transcreverNoAparelho: async () => null },
    './offline-cache': { isLikelyNetworkError: () => false },
    './widget-voz-notificacoes': {},
    './sessao-offline': {
      sessaoEstaTravada: () => false, idDoUsuarioLocal: async () => 'u-1',
      lerSessaoDoDisco: async () => ({}), tokenDeAcessoLocal: async () => 'sessao-ficticia',
    },
    './data': { fetchApelidosCategoria: async () => [], fetchCategories: async () => [], fetchCreditCards: async () => [] },
    './wallets': { fetchWallets: async () => [{ id: 'pessoal', name: 'Pessoal', is_default: true }] },
    './voice-operations': {
      desfechoDaOperacaoVoz: require('./desfecho-voz-real.cjs'),
      registrarOperacaoVoz: async (requestId, origem, payload) => {
        visto.escritas.push({ requestId, origem, valor: payload.amount });
        return { status: 'committed', ids: ['tx-1'], operationId: 'op-1', kind: payload.kind };
      },
      ehRecusaCartaoObrigatorio: () => false,
    },
    './creditLimitAlert': { checarLimiteCartao: async () => {} },
    './supabase': { supabase: { auth: { getUser: async () => ({ data: { user: null } }) } } },
    './widgets-home-sync': { sincronizarWidgetsHome: async () => {} },
    './widgets-home-events': { notificarDadosDosWidgetsAlterados() {} },
  };
  function carregar(arquivo) {
    arquivo = arquivo.split(path.sep).join('/');
    if (cache.has(arquivo)) return cache.get(arquivo);
    const exports = {};
    cache.set(arquivo, exports);
    const js = ts.transpileModule(fs.readFileSync(path.join(root, arquivo), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText;
    vm.runInNewContext(js, {
      exports, __DEV__: false, FormData: FormGravado, Response, Blob, Uint8Array,
      process: { env: { EXPO_PUBLIC_SUPABASE_URL: 'https://example.invalid' } },
      console: { ...console, log() {}, warn() {}, error() {} },
      Promise, JSON, Object, Array, String, Number, Error, RegExp, Set, Map, Math, Date,
      AbortController, setTimeout, clearTimeout,
      /* Como o navegador: só abre o endereço `blob:` que o gravador criou. */
      fetch: async (uri) => {
        visto.abertos.push(uri);
        if (uri !== caminho) throw new TypeError('Failed to fetch');
        return { blob: async () => new Blob(['audio-web'], { type: tipoDoAudio }) };
      },
      require(id) {
        if (id in dubles) return dubles[id];
        if (!id.startsWith('.')) throw new Error(`import não simulado em ${arquivo}: ${id}`);
        const alvo = path.join(path.dirname(arquivo), id + '.ts');
        const diretoDeLib = './' + path.relative('lib', alvo).slice(0, -3).split(path.sep).join('/');
        return diretoDeLib in dubles ? dubles[diretoDeLib] : carregar(alvo);
      },
    }, { filename: arquivo });
    return exports;
  }

  const voz = carregar('lib/voz.ts');
  const { transcreverAudio } = voz;
  voz.transcreverAudio = (uri, opts) => { visto.chamadas.push({ uri, opts }); return transcreverAudio(uri, opts); };
  const inesperado = (nome) => async () => assert.fail('recibo inesperado: ' + nome);
  await carregar('lib/widget-voz-task.ts').executarTarefa({ caminho, requestId: 'req-1', source }, {
    podeNotificar: async () => true,
    notificarSucesso: async () => { visto.sucessos++; },
    notificarFalha: async (codigo) => { visto.falhas.push(codigo); },
    notificarRevisao: inesperado('revisão'),
    notificarSalvoLocal: inesperado('salvo local'),
    notificarPendenteOffline: inesperado('pendente'),
  });
  return visto;
}

(async () => {
  /* ── 1. Celular e widget: igual a antes ──────────────────────────────── */
  for (const [source, caminho, endereco] of [
    ['app', 'file:///cache/fala.m4a', 'file:///cache/fala.m4a'],
    ['widget', '/data/user/0/app/cache/fala.m4a', 'file:///data/user/0/app/cache/fala.m4a'],
    ['widget', 'file:///cache/fala.m4a', 'file:///cache/fala.m4a'],
  ]) {
    const v = await falar({ plataforma: 'android', caminho, source });
    assert.equal(v.chamadas.length, 1);
    assert.equal(v.chamadas[0].uri, endereco);
    assert.equal(v.chamadas[0].opts.nomeArquivo, 'widget.m4a');
    assert.equal(v.chamadas[0].opts.mimeType, 'audio/m4a');
    assert.equal(v.chamadas[0].opts.userId, 'u-1');
    assert.ok(v.chamadas[0].opts.controle, 'a trava de troca de conta continua indo junto');
    assert.deepEqual(v.abertos, [endereco]);
    assert.equal(v.envios.length, 1);
    assert.equal(v.envios[0].valor.name, 'widget.m4a');
    assert.equal(v.envios[0].valor.type, 'audio/m4a');
    assert.deepEqual(v.escritas, [{ requestId: 'req-1', origem: source, valor: 120 }]);
    ok(`Android, ${source}, ${caminho.slice(0, 7)}: mesmo endereço, nome e tipo de antes`);
  }

  /* ── 2. Web: o endereço do navegador vai inteiro ─────────────────────── */
  const blob = 'blob:https://example.invalid/0b7c';
  const web = await falar({ plataforma: 'web', caminho: blob, source: 'app' });
  assert.deepEqual(web.falhas, [], 'a fala da web não pode virar "não gravei"');
  assert.deepEqual(web.abertos, [blob], 'sem file:// na frente');
  assert.equal(web.chamadas[0].uri, blob);
  ok('web: o endereço blob: chega ao navegador sem file://');

  assert.ok(!('nomeArquivo' in web.chamadas[0].opts) && !('mimeType' in web.chamadas[0].opts),
    'nome e tipo ficam por conta de lib/voz.ts');
  assert.equal(web.chamadas[0].opts.userId, 'u-1');
  assert.ok(web.chamadas[0].opts.controle);
  assert.equal(web.envios.length, 1);
  assert.equal(web.envios[0].arquivo, 'lancamento.webm');
  assert.equal(web.envios[0].valor.type, 'audio/webm', 'o tipo é o do próprio áudio');
  ok('web: nome e tipo são os de lib/voz.ts, não os do widget');

  assert.deepEqual(web.escritas, [{ requestId: 'req-1', origem: 'app', valor: 120 }]);
  assert.equal(web.sucessos, 1);
  ok('web: a fala completa grava uma única vez, com um recibo');

  /* ── 3. Web: o nome segue o formato que o navegador gravou ───────────── */
  /* O Safari grava mp4, e o nome saía `.webm` com conteúdo mp4. */
  for (const [tipoDoAudio, nome] of [
    ['audio/mp4', 'lancamento.m4a'],
    ['audio/mp4;codecs=mp4a.40.2', 'lancamento.m4a'],
    ['audio/aac', 'lancamento.m4a'],
    ['audio/ogg;codecs=opus', 'lancamento.ogg'],
    ['audio/webm', 'lancamento.webm'],
    ['audio/webm;codecs=opus', 'lancamento.webm'],
    ['', 'lancamento.webm'],
  ]) {
    const v = await falar({ plataforma: 'web', caminho: blob, source: 'app', tipoDoAudio });
    assert.equal(v.envios.length, 1, tipoDoAudio);
    assert.equal(v.envios[0].arquivo, nome, `nome para "${tipoDoAudio}"`);
    assert.equal(v.envios[0].valor.type, tipoDoAudio, 'o tipo do áudio não é trocado');
    assert.equal(v.escritas.length, 1);
    ok(`web: áudio "${tipoDoAudio || 'sem tipo'}" sai como ${nome}`);
  }

  console.log(`\n${checagens}/${checagens} checagens do endereço do áudio passaram`);
})().catch((erro) => { console.error(erro); process.exitCode = 1; });
