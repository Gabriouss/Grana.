/*
 * "Conta de luz" é conta a pagar, não carteira (achado B2, 26/09/2026).
 *
 *   node __tests__/paridade-conta-a-pagar-carteira.cjs
 *
 * Antes, `/\b(?:carteira|conta)\s+[\p{L}\d]/` casava "Conta de luz" como se a
 * pessoa citasse uma carteira chamada "de luz": a voz (app e widget) respondia
 * "Qual carteira?" e o Granabô "Não existe carteira com esse nome", para toda
 * conta dita como "conta de X". Agora as três entradas usam `citaCarteira` e
 * `matchWalletByText` (lib/heuristics.ts, espelhados no Deno).
 *
 * Módulos reais: núcleo da voz (`lib/widget-voz-task.ts`, com heurísticas e
 * trava de valor reais) com `source` app e widget, e o handler da Edge
 * Function `assistente-financeiro`. Só banco, rede e notificação são dublês.
 * Afirma QUAL escrita aconteceu (tipo de operação, valor, carteira, vencimento).
 */
require('./helpers/falha-com-duble-incompleto.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Module = require('node:module');
const ts = require('typescript');
const root = path.join(__dirname, '..');

const CARTEIRAS = [
  { id: 'p', name: 'Pessoal', is_default: true },
  { id: 'casa', name: 'Casa', is_default: false },
  { id: 'cc', name: 'Crédito Casa', is_default: false },
  { id: 'nu', name: 'Nubank', is_default: false },
];
const CARTOES = [{ id: 'c6', name: 'C6', bank: 'c6', wallet_id: 'p' }];
const CONTA = (amount, wallet_id) => ({ grava: true, kind: 'bill', amount, wallet_id });
const GASTO = (amount, wallet_id) => ({ grava: true, kind: 'transaction', amount, wallet_id });
/* Frase -> o que as três entradas fazem; `null` = não grava (revisão). */
const FRASES = {
  'conta de luz 180 reais vence dia 10': CONTA(180, 'p'),
  'conta de água 90 reais vence dia 5': CONTA(90, 'p'),
  'conta de internet 100 reais vence dia 15': CONTA(100, 'p'),
  'conta de luz 180 reais vence dia 10 na carteira Casa': CONTA(180, 'casa'),
  'mercado 34 reais na conta pessoal': GASTO(34, 'p'),
  'mercado 50 reais na conta Nubank': GASTO(50, 'nu'),
  'almoço 40 reais conta corrente Casa': GASTO(40, 'casa'),
  'almoço 40 reais na carteira Crédito Casa': GASTO(40, 'cc'),
  'hotel 500 reais carteira Viagem': null,
  'almoço 40 reais na conta do Inter': null,
};

const resumo = (kind, p) => p
  ? { grava: true, kind, amount: Number(p.amount), wallet_id: p.wallet_id }
  : { grava: false };

/* ── Voz: núcleo real ───────────────────────────────────────────────────── */
function carregarVm(arquivo, dubles = {}, cache = new Map()) {
  const abs = path.join(root, arquivo);
  if (cache.has(abs)) return cache.get(abs);
  const exports = {};
  cache.set(abs, exports);
  const js = ts.transpileModule(fs.readFileSync(abs, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  vm.runInNewContext(js, {
    exports, console, JSON, Date, String, Object, Array, Error, Promise, RegExp, Number, Math, Set, Map, Intl,
    setTimeout, clearTimeout, AbortController,
    require: (id) => {
      if (id in dubles) return dubles[id];
      if (id.startsWith('.')) {
        /* Módulos de subpasta (lib/avisos-banco) importam '../x': o dublê de './x' vale para eles. */
        const relativo = path.posix.join(path.posix.dirname(arquivo.split(path.sep).join('/')), id);
        const diretoDeLib = './' + path.posix.relative('lib', relativo);
        if (diretoDeLib in dubles) return dubles[diretoDeLib];
        const alvo = relativo + '.ts';
        if (fs.existsSync(path.join(root, alvo))) return carregarVm(alvo, dubles, cache);
      }
      throw new Error('import nao simulado em ' + arquivo + ': ' + id);
    },
  }, { filename: arquivo });
  return exports;
}

let transcricao = '';
let tarefa;
const gravadosVoz = [];
const revisoesVoz = [];
const dublesVoz = {
  'react-native': { Platform: { OS: 'android' }, AppRegistry: { registerHeadlessTask: (nome, factory) => { if (nome === 'GranaVoiceTask') tarefa = factory(); } } },
  './offline-cache': { isLikelyNetworkError: () => false },
  '@/modules/grana-voice-widget': { definirEstado: () => {} },
  './voz': { transcreverAudio: async () => ({ ok: true, transcript: transcricao }) },
  './widget-voz-notificacoes': {
    podeNotificar: async () => true, notificarConferenciaVoz: async () => {}, notificarFalha: async () => {},
    notificarPendenteOffline: async () => {}, notificarSucesso: async () => {}, notificarSalvoLocal: async () => {},
  },
  './data': { fetchCreditCards: async () => CARTOES, fetchApelidosCategoria: async () => [], fetchCategories: async () => [] },
  './wallets': { fetchWallets: async () => CARTEIRAS },
  './voice-operations': { desfechoDaOperacaoVoz: require('./desfecho-voz-real.cjs'),
    ehRecusaCartaoObrigatorio: () => false,
    registrarOperacaoVoz: async (_id, _fonte, entrada) => { gravadosVoz.push(entrada); return { status: 'committed', ids: ['tx'], operationId: 'op' }; },
  },
  './creditLimitAlert': { checarLimiteCartao: async () => {} },
  './supabase': { supabase: { auth: { getSession: async () => ({ data: { session: { user: { id: 'u-1' } } } }) } } },
  './sessao-offline': { sessaoEstaTravada: () => false, idDoUsuarioLocal: async () => 'u-1', lerSessaoDoDisco: async () => null },
  './widget-voz-pendentes': { adicionarVozPendente: async () => {}, listarVozesPendentes: async () => [], removerVozPendente: async () => {}, reservarFalaEmAndamento: async () => true, liberarFalaEmAndamento: async () => {} },
  './widgets-home-sync': { sincronizarResumoDosWidgets: async () => {} },
  '@react-native-async-storage/async-storage': (() => {
    const armazenamento = new Map();
    return { __esModule: true, default: {
      getItem: async (chave) => armazenamento.get(chave) ?? null,
      setItem: async (chave, valor) => { armazenamento.set(chave, valor); },
      removeItem: async (chave) => { armazenamento.delete(chave); },
    } };
  })(),
  'expo-file-system/legacy': { deleteAsync: async () => {} },
};
const cacheVoz = new Map();
carregarVm('lib/widget-voz-task.ts', dublesVoz, cacheVoz);

async function pelaVoz(frase, fonte) {
  transcricao = frase;
  const antes = gravadosVoz.length;
  const requestId = fonte + '-' + frase;
  await tarefa({ caminho: '/v.m4a', requestId, source: fonte });
  /* Desde 50bf909e a revisão de voz mora no sino (app e widget); é lá que se lê o título. */
  const caixa = carregarVm('lib/avisos-banco/caixa-voz.ts', dublesVoz, cacheVoz);
  for (const r of await caixa.listarRevisoesVoz('u-1')) if (r.requestId === requestId) revisoesVoz.push(r.titulo);
  assert.ok(gravadosVoz.length - antes <= 1, 'no máximo uma escrita por fala');
  const e = gravadosVoz[antes];
  return e ? resumo(e.kind, e) : { grava: false };
}

/* ── Granabô: handler real da Edge Function ─────────────────────────────── */
let handler, completions = [], respostas = [];
const escritasGranabo = [];
class Query {
  constructor(table) { this.table = table; }
  select() { return this; } order() { return this; } limit() { return this; } eq() { return this; }
  neq() { return this; } gte() { return this; } lte() { return this; } delete() { return this; }
  in() { return this; } like() { return this; }
  or(expr) { this.filtroOr = require('./helpers/postgrest-filtro.cjs').predicadoOr(expr); return this; }
  range(de, ate) { this.slice = [de, ate]; return this; }
  maybeSingle() { this.single = true; return this; }
  insert() { return Promise.resolve({ error: null }); }
  then(resolve, reject) {
    let rows = this.table === 'credit_cards' ? CARTOES : this.table === 'wallets' ? CARTEIRAS : [];
    if (this.filtroOr) rows = rows.filter(this.filtroOr);
    if (this.slice) rows = rows.slice(this.slice[0], this.slice[1] + 1);
    return Promise.resolve({ data: this.single ? rows[0] ?? null : rows, error: null }).then(resolve, reject);
  }
}
const client = {
  auth: { getUser: async () => ({ data: { user: { id: 'u-1' } }, error: null }) },
  from: (table) => new Query(table),
  rpc: async (name, args) => {
    if (name === 'tem_direito_acesso') return { data: true, error: null };
    if (name === 'consumir_cota_ia') return { data: [{ permitido: true, motivo: null, minuto_restante: 9, dia_restante: 119 }], error: null };
    if (name === 'registrar_operacao_voz') { escritasGranabo.push({ kind: args.p_kind, ...args.p_payload }); return { data: { status: 'committed', ids: ['tx'] }, error: null }; }
    return { data: [], error: null };
  },
};
const modulos = new Map();
function carregarDeno(file) {
  if (modulos.has(file)) return modulos.get(file).exports;
  const m = new Module(file, module); modulos.set(file, m);
  m.require = (name) => {
    if (name.startsWith('npm:') && name.endsWith('/cors')) return { corsHeaders: {} };
    if (name.startsWith('npm:')) return { createClient: () => client };
    if (name.endsWith('/seguranca.ts')) return { criarRateLimiter: () => () => false,
      fetchComTimeout: async (_, init) => {
        const ferramenta = JSON.parse(init.body).messages.filter((x) => x.role === 'tool').at(-1);
        if (ferramenta) respostas.push(ferramenta.content);
        return Response.json({ choices: [{ message: completions.shift() }] });
      } };
    return carregarDeno(path.resolve(path.dirname(file), name));
  };
  m._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, file);
  return m.exports;
}
global.Deno = { env: { get: () => 'test' }, serve: (fn) => { handler = fn; } };
carregarDeno(path.join(root, 'supabase/functions/assistente-financeiro/index.ts'));

async function peloGranabo(frase, esperado) {
  const ferramenta = { role: 'assistant', content: null, tool_calls: [{ id: '1', function: { name: 'criarLancamento', arguments: JSON.stringify({ texto: frase }) } }] };
  completions = [ferramenta, { content: 'ok' }];
  const antes = escritasGranabo.length;
  const res = await handler(new Request('http://local', { method: 'POST', headers: { Authorization: 'Bearer test', 'Content-Type': 'application/json' }, body: JSON.stringify({ mensagem: frase, historico: [] }) }));
  if (!esperado) {
    /* Desde a v63 (daa7b273, decisão da Gerência em 22/12/2026): carteira citada e
       inexistente é barrada antes do modelo, com 400 corpo_invalido e a mensagem
       que o app mostra. Nada é gravado e o modelo nem é chamado. */
    const corpo = await res.json();
    assert.equal(res.status, 400, `Granabô, "${frase}": carteira inexistente devolve 400`);
    assert.equal(corpo.code, 'corpo_invalido', `Granabô, "${frase}": code corpo_invalido`);
    assert.match(corpo.mensagem ?? '', /Não consegui identificar uma única carteira com esse nome/, `Granabô, "${frase}": mensagem pede a carteira`);
    assert.equal(escritasGranabo.length, antes, `Granabô, "${frase}": zero escrita`);
    assert.equal(completions.length, 2, `Granabô, "${frase}": o modelo não é chamado`);
    return { grava: false };
  }
  assert.equal(res.status, 200);
  assert.ok(escritasGranabo.length - antes <= 1, 'no máximo uma escrita por frase');
  const e = escritasGranabo[antes];
  return e ? resumo(e.kind, e) : { grava: false };
}

(async () => {
  let checagens = 0;
  for (const [frase, esperado] of Object.entries(FRASES)) {
    const granabo = await peloGranabo(frase, esperado);
    assert.deepEqual(granabo, esperado ?? { grava: false }, `Granabô, "${frase}": ${JSON.stringify(granabo)} | resposta: ${respostas.at(-1)}`);
    for (const fonte of ['app', 'widget']) {
      const antes = revisoesVoz.length;
      const voz = await pelaVoz(frase, fonte);
      assert.deepEqual(voz, granabo, `"${frase}": Granabô ${JSON.stringify(granabo)} x ${fonte} ${JSON.stringify(voz)} (revisão: ${revisoesVoz.slice(antes).join(', ')})`);
      if (!esperado) assert.deepEqual(revisoesVoz.slice(antes), ['Qual carteira?'], `${fonte}, "${frase}": carteira citada e inexistente pergunta a carteira`);
      checagens++;
    }
    console.log(`  ok  ${JSON.stringify(frase)} -> ${granabo.grava ? `${granabo.kind} ${granabo.amount} na carteira ${granabo.wallet_id}` : 'pergunta a carteira'} (Granabô, app e widget)`);
  }
  /* As telas de revisão (colar/voz, Contas, Crédito) usavam a regex antiga e
     deixavam a carteira em branco para "conta de luz". Nenhuma cópia dela
     pode voltar fora das heurísticas. */
  const copias = [];
  const varrer = (dir) => {
    for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const rel = path.join(dir, e.name);
      if (e.isDirectory()) varrer(rel);
      else if (/\.tsx?$/.test(e.name) && fs.readFileSync(path.join(root, rel), 'utf8').includes('(?:carteira|conta)\\s+[\\p{L}\\d]/')) copias.push(rel);
    }
  };
  ['app', 'components', 'lib', 'supabase/functions/assistente-financeiro'].forEach(varrer);
  assert.deepEqual(copias, [], 'regex antiga de carteira fora de citaCarteira');
  console.log(`OK conta a pagar x carteira: ${checagens} comparações Granabô x voz (app e widget); nenhuma tela com a regra antiga.`);
})().catch((e) => { console.error(e); process.exitCode = 1; });
