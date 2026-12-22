/*
 * Lote 8 (27/11/2026): a mesma frase decide a mesma categoria nas superfícies
 * reais do produto:
 *   1. Voz no botão do app (`lib/widget-voz-task.ts`, `source: 'app'`)
 *   2. Voz no widget (`GranaVoiceTask` headless)
 *   3. Texto colado (`components/PasteReceiptModal.tsx` real, colando no campo
 *      e tocando em "Reconhecer dados" após `fetchCategories()`)
 *   4. Avisos do banco (`lib/avisos-banco/decidir.ts`, `categoriaDoItem`)
 *   5. Espelho do Granabô (`supabase/functions/assistente-financeiro/index.ts`)
 *
 *   node __tests__/categoria-dita-superficies.cjs
 */
require('./helpers/falha-com-duble-incompleto.cjs');
process.env.TZ = 'America/Sao_Paulo';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Module = require('node:module');
const ts = require('typescript');

const root = path.join(__dirname, '..');
const CARTEIRAS = [{ id: 'w', name: 'Pessoal', is_default: true, color: '#0f0' }];
const EXTRAS_BANCO = [
  { id: 'c-pet', name: 'Pet', color: '#a35', is_default: false },
  { id: 'c-lua', name: 'Petiscos da Lua', color: '#123456', is_default: false },
  { id: 'c-sp', name: 'Saúde Pet', color: '#224466', is_default: false },
];
const EXTRAS = EXTRAS_BANCO.map(({ name, color }) => ({ name, color }));
const APELIDOS = [
  { chave: 'categoria:uber', valor: 'Lazer' },
];

class Clock extends Date {
  constructor(...v) { super(...(v.length ? v : [2026, 8, 30, 12])); }
  static now() { return new Clock().getTime(); }
}

function compilar(texto, jsx = false) {
  return ts.transpileModule(texto, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
      ...(jsx ? { jsx: ts.JsxEmit.ReactJSX } : {}),
    },
  }).outputText;
}

/* ── 1 e 2. Voz (botão do app e widget) + 4. Avisos do banco ────────────── */
function carregarVm(arquivo, dubles = {}, cache = new Map()) {
  const abs = path.join(root, arquivo);
  if (cache.has(abs)) return cache.get(abs);
  const exports = {};
  cache.set(abs, exports);
  const js = compilar(fs.readFileSync(abs, 'utf8'));
  vm.runInNewContext(js, {
    exports, console, JSON, Date: Clock, String, Object, Array, Error, Promise, RegExp, Number, Math, Set, Map, Intl,
    setTimeout, clearTimeout, AbortController,
    require: (id) => {
      if (id in dubles) return dubles[id];
      if (id.startsWith('.')) {
        const base = path.join(path.dirname(arquivo), id);
        for (const cand of [base + '.ts', path.join(base, 'index.ts')]) {
          const diretoDeLib = './' + path.relative('lib', cand).slice(0, -3).split(path.sep).join('/');
          if (diretoDeLib in dubles) return dubles[diretoDeLib];
          if (fs.existsSync(path.join(root, cand))) return carregarVm(cand, dubles, cache);
        }
      }
      if (id.startsWith('@/')) {
        const cand = id.slice(2) + '.ts';
        if (fs.existsSync(path.join(root, cand))) return carregarVm(cand, dubles, cache);
      }
      throw new Error('import nao simulado em ' + arquivo + ': ' + id);
    },
  }, { filename: arquivo });
  return exports;
}

let transcricao = '';
let tarefaHeadless;
let captura = 0;
const gravadosVoz = [];
const discoVoz = new Map();
const cacheVoz = new Map();
function recibosSilenciosos() {
  return {
    podeNotificar: async () => true,
    notificarConferenciaVoz: async () => {},
    notificarFalha: async () => {},
    notificarPendenteOffline: async () => {},
    notificarSucesso: async () => {},
    notificarSalvoLocal: async () => {},
  };
}
const bordasVoz = {
  'react-native': {
    Platform: { OS: 'android' },
    AppRegistry: { registerHeadlessTask: (nome, factory) => { if (nome === 'GranaVoiceTask') tarefaHeadless = factory(); } },
  },
  './offline-cache': { isLikelyNetworkError: () => false },
  '@/modules/grana-voice-widget': { definirEstado: () => {} },
  './voz': { transcreverAudio: async () => ({ ok: true, transcript: transcricao }) },
  './widget-voz-notificacoes': recibosSilenciosos(),
  './data': {
    fetchCreditCards: async () => [],
    fetchApelidosCategoria: async () => APELIDOS,
    fetchCategories: async () => EXTRAS_BANCO,
  },
  './wallets': { fetchWallets: async () => CARTEIRAS },
  './voice-operations': {
    desfechoDaOperacaoVoz: require('./desfecho-voz-real.cjs'),
    desfechoDoErroVoz: require('./desfecho-voz-real.cjs').desfechoDoErroVoz,
    ehRecusaCartaoObrigatorio: () => false,
    registrarOperacaoVoz: async (id, fonte, entrada) => {
      gravadosVoz.push({ id, fonte, entrada });
      return { status: 'committed', ids: ['tx'], operationId: 'op' };
    },
  },
  './creditLimitAlert': { checarLimiteCartao: async () => {} },
  './supabase': { supabase: { auth: { getUser: async () => ({ data: { user: { id: 'u-1' } } }) } } },
  './sessao-offline': { sessaoEstaTravada: () => false, idDoUsuarioLocal: async () => 'u-1', lerSessaoDoDisco: async () => null },
  './widget-voz-pendentes': {
    adicionarVozPendente: async () => {}, listarVozesPendentes: async () => [], removerVozPendente: async () => {},
    reservarFalaEmAndamento: async () => true, liberarFalaEmAndamento: async () => {},
  },
  './widgets-home-sync': { sincronizarWidgetsHome: async () => {} },
  '@react-native-async-storage/async-storage': {
    getItem: async (key) => discoVoz.get(key) ?? null,
    setItem: async (key, valor) => { discoVoz.set(key, valor); },
  },
  'expo-file-system/legacy': { deleteAsync: async () => {} },
};

const { executarTarefa } = carregarVm('lib/widget-voz-task.ts', bordasVoz, cacheVoz);
const { categoriaDoItem } = carregarVm('lib/avisos-banco/decidir.ts', {}, new Map());

async function pelaVoz(frase, fonte) {
  transcricao = frase;
  const antes = gravadosVoz.length;
  const payload = { caminho: '/v.m4a', requestId: `${fonte}-${++captura}`, source: fonte };
  if (fonte === 'app') await executarTarefa(payload, recibosSilenciosos());
  else await tarefaHeadless(payload);
  const escrita = gravadosVoz[antes];
  assert.ok(escrita, `esperava gravação na voz (${fonte}) para "${frase}"`);
  return (escrita.entrada.payload ?? escrita.entrada).category;
}

/* ── 3. Texto colado (`components/PasteReceiptModal.tsx` real) ──────────── */
const cacheLibPaste = new Map();
const libPaste = (nome) => carregarVm(`lib/${nome}.ts`, {}, cacheLibPaste);

function buscarNo(no, pred) {
  if (!no || typeof no !== 'object') return null;
  if (Array.isArray(no)) {
    for (const filho of no) {
      const achado = buscarNo(filho, pred);
      if (achado) return achado;
    }
    return null;
  }
  if (pred(no)) return no;
  return buscarNo(no.props?.children, pred);
}

async function peloTextoColado(frase) {
  const celulas = [];
  let cursor = 0;
  const react = {
    useState(v) {
      const k = cursor++;
      if (!(k in celulas)) celulas[k] = typeof v === 'function' ? v() : v;
      return [celulas[k], (novo) => { celulas[k] = typeof novo === 'function' ? novo(celulas[k]) : novo; }];
    },
    useRef(v) {
      const k = cursor++;
      if (!(k in celulas)) celulas[k] = { current: v };
      return celulas[k];
    },
    useEffect(fn, deps) {
      const k = cursor++;
      const ant = celulas[k];
      if (!ant || deps.some((d, i) => d !== ant[i])) {
        celulas[k] = deps;
        fn();
      }
    },
  };
  const gravadosPaste = [];
  const mods = {
    react,
    'react/jsx-runtime': { Fragment: 'Fragment', jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
    'react-native': { ActivityIndicator: 'ActivityIndicator', Text: 'Text', TextInput: 'TextInput', View: 'View', ScrollView: 'ScrollView', StyleSheet: { create: (s) => s } },
    './AppModal': 'AppModal',
    './AppPressable': 'AppPressable',
    './Sheet': 'Sheet',
    '@expo/vector-icons/Ionicons': 'Ionicons',
    '@/lib/theme': { tracking: {}, theme: {}, radius: {}, spacing: {}, type: {}, fonts: {}, hitSlopPara: () => 0, lh: () => 0 },
    '@/lib/heuristics': libPaste('heuristics'),
    '@/lib/format': libPaste('format'),
    '@/lib/data-da-fala': libPaste('data-da-fala'),
    '@/lib/nota-foto-parser': libPaste('nota-foto-parser'),
    '@/lib/voz-confiabilidade': libPaste('voz-confiabilidade'),
    '@/lib/limits': libPaste('limits'),
    '@/lib/data': { fetchApelidosCategoria: async () => APELIDOS, fetchCategories: async () => EXTRAS_BANCO },
    '@/lib/demo-context': { useDemo: () => ({ isDemoMode: false }) },
    '@/lib/wallet-context': { useWallet: () => ({ wallets: CARTEIRAS, activeWallet: CARTEIRAS[0] }) },
    '@/lib/modo-teste': { MODO_TESTE: false },
    '@/lib/lancamentos-teste': { adicionarLancamentoDeTeste() {} },
    '@/lib/alerta': { Alert: { alert: (...a) => { throw new Error('Alert inesperado: ' + a.join(' ')); } } },
    '@/lib/erros': { mensagemErro: (e) => String(e) },
    '@/lib/lancamentos-alterados': { marcarLancamentosAlterados() {} },
    'expo-crypto': { randomUUID: () => 'op-paste' },
    '@/lib/voz': { mensagemDeErroVoz: (v) => ({ titulo: v, texto: v }) },
    '@/lib/offline-cache': { salvarOuGuardarNoAparelho: async (v) => { gravadosPaste.push(v); return { guardado: false }; } },
    '@/lib/voice-operations': { desfechoDaOperacaoVoz: require('./desfecho-voz-real.cjs'), registrarOperacaoVoz: async () => ({ status: 'committed', operationId: 'op', ids: ['tx'], replayed: false }) },
  };
  mods['./TransactionSheet'] = require('./sheet-real.cjs')(mods, Clock);
  const exports = {};
  vm.runInNewContext(compilar(fs.readFileSync(path.join(root, 'components/PasteReceiptModal.tsx'), 'utf8'), true), {
    exports, Date: Clock, console,
    require: (id) => { assert.ok(id in mods, 'import nao simulado em PasteReceiptModal: ' + id); return mods[id]; },
  });
  const render = () => { cursor = 0; return exports.default({ visible: true, onClose() {}, onSuccess() {} }); };
  render();
  // Aguarda `fetchCategories()` carregar as categorias personalizadas.
  await new Promise(setImmediate);
  let arvore = render();
  const campo = buscarNo(arvore, (n) => n.type === 'TextInput' && n.props?.accessibilityLabel === 'Texto do comprovante');
  assert.ok(campo, 'campo de texto colado presente');
  campo.props.onChangeText(frase);
  arvore = render();
  const botaoReconhecer = buscarNo(arvore, (n) => n.type === 'AppPressable' && buscarNo(n.props?.children, (c) => c.type === 'Text' && c.props?.children === 'Reconhecer dados'));
  assert.ok(botaoReconhecer, 'botão Reconhecer dados presente');
  botaoReconhecer.props.onPress();
  const folha = render();
  const categoriaSugerida = folha.props.inicial.category;
  const arvoreFolha = folha.type(folha.props);
  const botaoSalvar = buscarNo(arvoreFolha, (n) => n.props?.onPress?.name === 'salvar');
  botaoSalvar.props.onPress();
  await new Promise(setImmediate);
  assert.equal(gravadosPaste.length, 1, `PasteReceiptModal deve salvar "${frase}"`);
  assert.equal(gravadosPaste[0].category, categoriaSugerida);
  return gravadosPaste[0].category;
}

/* ── 5. Granabô (`assistente-financeiro/index.ts` real) ─────────────────── */
let handlerGranabo;
const gravadosGranabo = [];
class QueryGranabo {
  constructor(table) { this.table = table; }
  select() { return this; } order() { return this; } limit() { return this; } eq() { return this; }
  neq() { return this; } gte() { return this; } lte() { return this; } in() { return this; } delete() { return this; }
  like() { return this; }
  or(expr) { this.filtroOr = require('./helpers/postgrest-filtro.cjs').predicadoOr(expr); return this; }
  range(de, ate) { this.slice = [de, ate]; return this; }
  maybeSingle() { this.single = true; return this; }
  insert() { return Promise.resolve({ error: null }); }
  then(resolve, reject) {
    let rows = this.table === 'wallets' ? CARTEIRAS
      : this.table === 'assistant_memory' ? APELIDOS
      : this.table === 'categories' ? EXTRAS_BANCO
      : [];
    if (this.filtroOr) rows = rows.filter(this.filtroOr);
    if (this.slice) rows = rows.slice(this.slice[0], this.slice[1] + 1);
    return Promise.resolve({ data: this.single ? rows[0] ?? null : rows, error: null }).then(resolve, reject);
  }
}
const clientGranabo = {
  auth: { getUser: async () => ({ data: { user: { id: 'u-1' } }, error: null }) },
  from: (t) => new QueryGranabo(t),
  rpc: async (name, args) => {
    if (name === 'tem_direito_acesso') return { data: true, error: null };
    if (name === 'consumir_cota_ia') return { data: [{ permitido: true, motivo: null, minuto_restante: 9, dia_restante: 119 }], error: null };
    if (name === 'registrar_operacao_voz') { gravadosGranabo.push(args.p_payload); return { data: { status: 'committed', ids: ['tx'] }, error: null }; }
    return { data: [], error: null };
  },
};
const modulosDeno = new Map();
let completions = [];
function carregarDeno(file) {
  if (modulosDeno.has(file)) return modulosDeno.get(file).exports;
  const m = new Module(file, module);
  modulosDeno.set(file, m);
  m.require = (name) => {
    if (name.startsWith('npm:') && name.endsWith('/cors')) return { corsHeaders: {} };
    if (name.startsWith('npm:')) return { createClient: () => clientGranabo };
    if (name.endsWith('/seguranca.ts')) return {
      criarRateLimiter: () => () => false,
      fetchComTimeout: async () => Response.json({ choices: [{ message: completions.shift() ?? { content: 'Pronto.' } }] }),
    };
    return carregarDeno(path.resolve(path.dirname(file), name));
  };
  m._compile(compilar(fs.readFileSync(file, 'utf8')), file);
  return m.exports;
}
global.Deno = { env: { get: () => 'test' }, serve: (fn) => { handlerGranabo = fn; } };
carregarDeno(path.join(root, 'supabase/functions/assistente-financeiro/index.ts'));

async function peloGranabo(frase) {
  gravadosGranabo.length = 0;
  completions = [
    { role: 'assistant', content: null, tool_calls: [{ id: '1', function: { name: 'criarLancamento', arguments: JSON.stringify({ texto: frase }) } }] },
    { content: 'Pronto.' },
  ];
  const res = await handlerGranabo(new Request('http://local', {
    method: 'POST',
    headers: { Authorization: 'Bearer test', 'Content-Type': 'application/json' },
    body: JSON.stringify({ mensagem: frase, historico: [] }),
  }));
  assert.equal(res.status, 200);
  await res.json();
  assert.equal(gravadosGranabo.length, 1, `Granabô deve gravar "${frase}"`);
  return gravadosGranabo[0].category;
}

function pelosAvisos(frase) {
  const cat = categoriaDoItem(
    { id: 'av-1', pacote: 'com.nu.production', postadoEm: Clock.now(), titulo: 'Compra', texto: frase, chave: 'k', tipo: 'lancamento', direcao: 'out', valor: 35, descricao: frase, forma: 'debit', digitos: null, parcelas: null, banco: 'Nubank' },
    APELIDOS,
    EXTRAS,
  );
  return cat?.name ?? null;
}

(async () => {
  const CASOS = [
    ['uber 35 reais pet', 'Pet'],
    ['uber 35 reais', 'Lazer'],
    ['mercado 35 reais outros', 'Outros'],
    ['Petiscos da Lua 18,99 no débito', 'Petiscos da Lua'],
    ['compra Mercado Livre 120 reais lazer', 'Lazer'],
    ['consulta 120 reais saude pet', 'Saúde Pet'],
  ];

  let total = 0;
  for (const [frase, esperada] of CASOS) {
    const vozApp = await pelaVoz(frase, 'app');
    const vozWidget = await pelaVoz(frase, 'widget');
    const textoColado = await peloTextoColado(frase);
    const avisoBanco = pelosAvisos(frase);
    const granabo = await peloGranabo(frase);

    assert.equal(vozApp, esperada, `voz (botão): "${frase}"`);
    assert.equal(vozWidget, esperada, `voz (widget): "${frase}"`);
    assert.equal(textoColado, esperada, `texto colado (PasteReceiptModal): "${frase}"`);
    assert.equal(avisoBanco, esperada, `avisos do banco (categoriaDoItem): "${frase}"`);
    assert.equal(granabo, esperada, `espelho do Granabô: "${frase}"`);
    total += 5;
  }

  const semCategoria = 'compra Mercado Livre 35 reais';
  assert.equal(libPaste('heuristics').categoriaReconhecida(semCategoria), null, 'Outros inferido continua sem categoria no Colar');
  assert.equal(pelosAvisos(semCategoria), null, 'Outros inferido continua sem categoria no aviso');

  console.log(`categoria-dita-superficies: ${total}/${total} verificacoes OK nas 5 superficies`);
})().catch((erro) => {
  console.error(erro);
  process.exit(1);
});
