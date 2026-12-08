/*
 * Conta paga não avisa mais "vence hoje" nem "atrasada" (feedback do Gabriel,
 * 08/12/2026).
 *
 *   node __tests__/lembrete-conta-paga.cjs
 *
 * "Paguei uma conta, coloquei que tá paga no aplicativo e ainda estou
 * recebendo notificação de que essa conta tava vencida." No banco: quatro
 * contas pagas na tela Contas em dois segundos (04/12, 10:35); três venciam em
 * 07/12 e tocaram "vence hoje" (07/12) e "atrasada" (08/12).
 *
 * Causa: cada toque recarrega a tela e reagenda TODAS as contas. A carga do
 * primeiro toque ainda via as outras em aberto e começava a reagendá-las; a
 * carga seguinte, com a conta já paga, cancelava no meio, e o agendamento
 * velho terminava depois. Fora da tela Contas (web, outro aparelho, avisos do
 * banco) nada cancelava.
 *
 * Módulos REAIS: `lib/notifications.ts` (agenda) e `payBill` de `lib/data.ts`.
 * Dublês: SDK de notificações, AsyncStorage, Supabase e o resto de data.ts.
 * Afirma o que ficou AGENDADO (regra 9).
 *
 * RED de base: RAIZ_DO_MODULO=<git archive do HEAD anterior> node __tests__/lembrete-conta-paga.cjs
 */
require('./helpers/falha-com-duble-incompleto.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const root = process.env.RAIZ_DO_MODULO || path.join(__dirname, '..');
let checagens = 0;
const ok = (nome) => { checagens++; console.log('  ok  ' + nome); };
const esperar = (ms = 30) => new Promise((r) => setTimeout(r, ms));

/* Dublê genérico para o que data.ts importa e este teste não exercita. */
function generico() {
  const f = function () {};
  return new Proxy(f, {
    get: (_alvo, p) => (p === 'then' || p === Symbol.toPrimitive || p === Symbol.iterator) ? undefined : (p === '__esModule' ? false : generico()),
    apply: () => generico(),
  });
}

function montar() {
  const retidas = new Map();
  const armar = (nome) => retidas.set(nome, { armada: true, pendentes: [] });
  const reter = (nome, executar) => {
    const r = retidas.get(nome);
    if (!r || !r.armada) return executar();
    r.armada = false;
    return new Promise((resolver, rejeitar) => r.pendentes.push(() => executar().then(resolver, rejeitar)));
  };
  const soltar = async () => { for (const r of retidas.values()) { r.armada = false; for (const p of r.pendentes.splice(0)) p(); } await esperar(); };

  const agendadas = new Map();
  const disco = new Map();
  const permissao = { status: 'granted', pedidos: 0 };
  const rpcs = [];
  const Notifications = {
    setNotificationHandler() {},
    setNotificationChannelAsync: async () => {},
    getPermissionsAsync: () => reter('permissao', async () => ({ status: permissao.status })),
    requestPermissionsAsync: async () => { permissao.pedidos++; return { status: permissao.status }; },
    AndroidImportance: { HIGH: 4 },
    SchedulableTriggerInputTypes: { DATE: 'date' },
    getAllScheduledNotificationsAsync: async () => [...agendadas.values()],
    scheduleNotificationAsync: async (req) => { agendadas.set(req.identifier, { identifier: req.identifier, content: req.content }); return req.identifier; },
    cancelScheduledNotificationAsync: async (id) => { agendadas.delete(id); },
  };
  const AsyncStorage = {
    getItem: async (k) => (disco.has(k) ? disco.get(k) : null),
    setItem: async (k, v) => { disco.set(k, v); },
    removeItem: async (k) => { disco.delete(k); },
  };
  const dubles = {
    'react-native': { Platform: { OS: 'android' } },
    'expo-constants': { __esModule: true, default: { appOwnership: 'standalone' }, AppOwnership: { Expo: 'expo' } },
    'expo-notifications': Notifications,
    '@react-native-async-storage/async-storage': { __esModule: true, default: AsyncStorage },
    './push-state': { pushRemotoAtivo: async () => false },
    './supabase': {
      supabase: {
        rpc: async (nome, args) => { rpcs.push({ nome, args }); return { data: { id: args.p_bill_id, status: 'paid' }, error: null }; },
      },
    },
    './cache-de-tela': {
      comCacheOffline: (_nome, buscar) => buscar,
      invalidarRespostasAtrasadas() {},
      atualizarTelaGuardada() {},
      herdarOrigem: (_de, para) => para,
      lerTela: async () => null,
    },
  };
  const reais = new Set(['lib/notifications.ts', 'lib/data.ts', 'lib/notification-schedule.ts', 'lib/notification-messages.ts', 'lib/format.ts', 'lib/faturaCiclo.ts', 'lib/aviso-assinatura.ts']);
  const cache = new Map();
  function carregar(arquivo) {
    const abs = path.join(root, arquivo);
    if (cache.has(abs)) return cache.get(abs);
    const exports = {};
    cache.set(abs, exports);
    const js = ts.transpileModule(fs.readFileSync(abs, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText;
    vm.runInNewContext(js, {
      exports, JSON, Date, String, Object, Array, Error, Promise, RegExp, Number, Math, Set, Map, WeakMap, Intl, Symbol, Proxy, Boolean,
      console: { ...console, log() {}, warn() {}, error() {} },
      setTimeout, clearTimeout, setInterval, clearInterval,
      require: (id) => {
        if (id in dubles) return dubles[id];
        if (id.startsWith('./')) {
          const alvo = path.join(path.dirname(arquivo), id.slice(2) + '.ts').replace(/\\/g, '/');
          if (reais.has(alvo) && fs.existsSync(path.join(root, alvo))) return carregar(alvo);
        }
        return generico();
      },
    }, { filename: arquivo });
    return exports;
  }
  const api = carregar('lib/notifications.ts');
  return { api, data: () => carregar('lib/data.ts'), agendadas, armar, soltar, permissao, rpcs };
}

const dia = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/* Vence hoje: "vence hoje" já pode ter passado das 9h, mas o "atrasada" de amanhã às 9h está agendado. */
const contaHoje = (id) => ({ id, description: 'AUDIT ' + id, due_date: dia(0), status: 'due', amount: 100, recurring: true });
const contaFutura = (id) => ({ id, description: 'AUDIT ' + id, due_date: dia(10), status: 'due', amount: 100, recurring: true });
const paga = (b) => ({ ...b, status: 'paid' });
const ligado = { lembreteDiarioAtivo: true, horario: { hour: 20, minute: 30 }, lembretesContasAtivo: true, almocoAtivo: true };
const daConta = (agendadas, id) => [...agendadas.keys()].filter((k) => k.startsWith(`conta-${id}-`)).sort();

const falhas = [];
async function caso(nome, corpo) {
  try { await corpo(montar()); }
  catch (erro) { falhas.push(`${nome}: ${erro.message}`); console.log('  FALHOU  ' + nome + '\n          ' + erro.message); }
}

/** Como `load()` da tela Contas reagenda: um disparo por conta, sem esperar. */
function cargaDaTelaContas(api, contas) {
  return contas.map((b) => api.scheduleBillReminders(b).catch(() => {}));
}

(async () => {
  await caso('toques em sequência na tela Contas', async ({ api, agendadas, armar, soltar }) => {
    await api.salvarNotifPrefs(ligado);
    const a = contaHoje('a'), b = contaHoje('b'), c = contaFutura('c');
    await Promise.all(cargaDaTelaContas(api, [a, b, c]));
    assert.ok(daConta(agendadas, 'b').includes('conta-b-atraso'), 'preparo: a conta b tem o aviso de atraso agendado');

    /* Toque em "a": a carga de depois ainda vê b e c em aberto e fica parada na permissão. */
    armar('permissao');
    const cargaDoToqueA = cargaDaTelaContas(api, [paga(a), b, c]);
    await esperar(5);
    /* Toque em "b" e "c": a carga de depois já vê as três pagas. */
    const cargaDoToqueB = cargaDaTelaContas(api, [paga(a), paga(b), paga(c)]);
    await soltar();
    await Promise.all([...cargaDoToqueA, ...cargaDoToqueB]);
    await esperar();
    assert.deepEqual([...daConta(agendadas, 'a'), ...daConta(agendadas, 'b'), ...daConta(agendadas, 'c')], [],
      'nenhuma das três contas pagas fica com aviso agendado');
    ok('pagar várias contas em sequência não deixa "vence hoje" nem "atrasada" agendados');
  });

  await caso('reabrir e pagar de novo segue a última ordem', async ({ api, agendadas, armar, soltar }) => {
    await api.salvarNotifPrefs(ligado);
    const b = contaFutura('b');
    await api.scheduleBillReminders(b);
    armar('permissao');
    const ordens = [api.scheduleBillReminders(b), api.cancelBillReminders(b.id), api.scheduleBillReminders(b)];
    await soltar();
    await Promise.all(ordens);
    assert.ok(daConta(agendadas, 'b').length >= 3, 'a última ordem (em aberto) vale: os lembretes voltam');
    armar('permissao');
    const outras = [api.scheduleBillReminders(b), api.scheduleBillReminders(paga(b))];
    await soltar();
    await Promise.all(outras);
    assert.deepEqual(daConta(agendadas, 'b'), [], 'a última ordem (paga) vale: nada agendado');
    ok('a agenda de cada conta termina no estado da última ordem dada');
  });

  await caso('payBill cancela por qualquer caminho', async ({ api, data, agendadas, rpcs }) => {
    await api.salvarNotifPrefs(ligado);
    const b = contaHoje('b');
    await api.scheduleBillReminders(b);
    assert.ok(daConta(agendadas, 'b').length > 0, 'preparo: a conta tem aviso agendado');
    /* Avisos do banco chamam payBill direto, sem recarregar a tela Contas. */
    await data().payBill(b, dia(0));
    await esperar();
    assert.equal(rpcs[0]?.nome, 'pagar_conta', 'preparo: pagou pela RPC');
    assert.deepEqual(daConta(agendadas, 'b'), [], 'depois de pagar, nenhum aviso da conta fica agendado');
    ok('payBill (tela Contas e avisos do banco) cancela os avisos da conta na hora');
  });

  await caso('conta paga fora do aparelho', async ({ api, agendadas, permissao }) => {
    await api.salvarNotifPrefs(ligado);
    const a = contaHoje('a'), b = contaFutura('b'), apagada = contaFutura('x');
    await Promise.all([api.scheduleBillReminders(a), api.scheduleBillReminders(b), api.scheduleBillReminders(apagada)]);
    assert.equal(typeof api.reconciliarLembretesDeContas, 'function', 'existe um acerto da agenda fora da tela Contas');
    /* Na web: "a" foi paga, "x" foi excluída; o app abre na Início. */
    const nova = contaFutura('n');
    await api.reconciliarLembretesDeContas([paga(a), b, nova], { listaDoServidor: true });
    await esperar();
    assert.deepEqual(daConta(agendadas, 'a'), [], 'paga na web: avisos cancelados ao abrir o app');
    assert.deepEqual(daConta(agendadas, 'x'), [], 'excluída na web: avisos cancelados (lista do servidor)');
    assert.ok(daConta(agendadas, 'b').length > 0 && daConta(agendadas, 'n').length > 0, 'em aberto: avisos mantidos e a conta nova agendada');
    assert.equal(permissao.pedidos, 0, 'abrir o app não pede permissão');
    ok('ao abrir o app, conta paga ou excluída em outro lugar perde os avisos');
  });

  await caso('lista do cache não apaga conta desconhecida', async ({ api, agendadas }) => {
    await api.salvarNotifPrefs(ligado);
    const a = contaFutura('a'), recente = contaFutura('r');
    await Promise.all([api.scheduleBillReminders(a), api.scheduleBillReminders(recente)]);
    const velha = contaFutura('v');
    await api.reconciliarLembretesDeContas([a, velha], { listaDoServidor: false });
    await esperar();
    assert.ok(daConta(agendadas, 'r').length > 0, 'lista velha do disco: a conta que ela não conhece fica com os avisos');
    assert.equal(daConta(agendadas, 'v').length, 0, 'lista velha do disco não reagenda: a conta pode já estar paga na web');
    ok('sem rede, o acerto não cancela conta que a lista guardada não conhece nem reagenda pela lista guardada');
  });

  await caso('sem permissão o acerto não pede nem agenda', async ({ api, agendadas, permissao }) => {
    await api.salvarNotifPrefs(ligado);
    permissao.status = 'undetermined';
    await api.reconciliarLembretesDeContas([contaFutura('n')], { listaDoServidor: true });
    await esperar();
    assert.equal(permissao.pedidos, 0, 'nenhum pedido de permissão ao abrir o app');
    assert.deepEqual(daConta(agendadas, 'n'), [], 'nada agendado sem permissão');
    ok('sem permissão dada, abrir o app não mostra o pedido');
  });

  await caso('lembretes desligados', async ({ api, agendadas }) => {
    await api.salvarNotifPrefs(ligado);
    const a = contaFutura('a');
    await api.scheduleBillReminders(a);
    await api.salvarNotifPrefs({ ...ligado, lembretesContasAtivo: false });
    await api.reconciliarLembretesDeContas([a], { listaDoServidor: true });
    await esperar();
    assert.deepEqual(daConta(agendadas, 'a'), [], 'com os lembretes de contas desligados, o acerto só cancela');
    ok('com os lembretes de contas desligados, o acerto não agenda nada');
  });

  if (falhas.length) {
    console.log(`\n${falhas.length} caso(s) falharam:\n- ${falhas.join('\n- ')}`);
    process.exit(1);
  }
  console.log(`\nlembrete-conta-paga: ${checagens} checagens ok`);
  process.exit(0);
})().catch((erro) => { console.error(erro); process.exit(1); });
