/*
 * Regressão permanente dos 4 desvios de voz do corte 34677bd4 (paridade app x widget, regra 13):
 *   1. Pagamento de fatura por voz (`lib/voz-fatura.ts`, `lib/voice-operations.ts`, `lib/voz.ts`,
 *      `lib/widget-voz-task.ts`, `lib/voz-recibos-da-fila.ts`, `lib/widget-voz-notificacoes.ts`)
 *   2. Direção de devolução/estorno Pix: recebida (`in`), enviada (`out`) e incerta (revisão)
 *   3. Numeral cortado no início com vírgula ou pausa (`nto, e...`, `e, ...`, `tecentos, reais...`)
 *   4. Carteira "Boleto" ausente não vira conta a pagar com vencimento; pede "Qual carteira?"
 *
 *   node __tests__/voz-fatura-pix-numeral-boleto.cjs
 *
 * Módulos REAIS compilados em memória (regra 9); dublês apenas nas bordas do SO/rede.
 */
require('./helpers/falha-com-duble-incompleto.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');
const { rodar } = require('./voz-transcricao-sem-relacao.cjs');

const RAIZ = path.join(__dirname, '..');
const CARTEIRA_UNICA = [{ id: 'w', name: 'Pessoal', is_default: true }];
const CARTOES = [
  { id: 'nu', name: 'Nubank', bank: 'nubank', wallet_id: 'w', color: '#662255' },
  { id: 'c250', name: 'C250', bank: 'C250', wallet_id: 'w', color: '#667755' },
];
const OPCOES_CAPTURA = { dataCaptura: '2026-12-06' };

async function executarFala(source, fala, extra = {}) {
  const { e, desfecho } = await rodar(
    source,
    (x) => ({
      servidor: x.servidorDiz(fala),
      carteiras: CARTEIRA_UNICA,
      cartoes: CARTOES,
      reserva: true,
      ...extra,
    }),
    OPCOES_CAPTURA,
  );
  assert.equal(e.erros.length, 0, `${source} gerou erro inesperado: ${JSON.stringify(e.erros)}`);
  return { e, desfecho };
}

function instantaneoParidade({ e, desfecho }) {
  // Cada execução roda em seu próprio contexto `vm`; serializar remove só a identidade de protótipo entre contextos.
  return JSON.parse(JSON.stringify({
    salvos: e.salvos,
    falhas: e.falhas,
    revisoes: e.revisoes.map(({ titulo, transcricao, rascunho }) => ({ titulo, transcricao, rascunho })),
    guardada: desfecho.guardada,
  }));
}

function montarPilhaCompletaFatura(disco = new Map()) {
  const eventos = {
    notificacoesAgendadas: [],
    categoriasCriadas: [],
    rpcs: [],
    rpcResposta: null,
    rpcErro: null,
    widgetsInvalidados: 0,
  };
  const asyncStorage = {
    getItem: async (k) => disco.get(k) ?? null,
    setItem: async (k, v) => { disco.set(k, String(v)); },
    removeItem: async (k) => { disco.delete(k); },
    getAllKeys: async () => [...disco.keys()],
    multiGet: async (ks) => ks.map((k) => [k, disco.has(k) ? disco.get(k) : null]),
    multiSet: async (kv) => { for (const [k, v] of kv) disco.set(k, String(v)); },
    multiRemove: async (ks) => { for (const k of ks) disco.delete(k); },
  };
  const cache = new Map();
  const bordas = {
    'react-native': { Platform: { OS: 'android' }, AppRegistry: { registerHeadlessTask() {} } },
    'expo/fetch': { fetch: async () => { throw new Error('fetch nao esperado'); } },
    'expo-file-system': { File: class { get exists() { return true; } get size() { return 4; } async bytes() { return new Uint8Array(4); } } },
    './voz-local': { transcreverNoAparelho: async () => null },
    '@/modules/grana-avisos': { lerDiarioAvisos: async () => ({ itens: [], ilegiveis: 0 }) },
    '@react-native-async-storage/async-storage': { __esModule: true, default: asyncStorage, ...asyncStorage },
    './notifications': {
      getNotifications: () => ({
        AndroidImportance: { DEFAULT: 3 },
        getPermissionsAsync: async () => ({ status: 'granted' }),
        setNotificationChannelAsync: async () => {},
        setNotificationCategoryAsync: async (id) => { eventos.categoriasCriadas.push(id); },
        scheduleNotificationAsync: async (req) => { eventos.notificacoesAgendadas.push(req); },
        dismissNotificationAsync: async () => {},
      }),
    },
    './sessao-offline': {
      tokenDeAcessoLocal: async () => 'tok',
      sessaoEstaTravada: () => false,
      idDoUsuarioLocal: async () => 'u1',
      lerSessaoDoDisco: async () => ({ access_token: 'tok', user: { id: 'u1' } }),
    },
    './offline-cache': { isLikelyNetworkError: (x) => /network/i.test(String(x?.message ?? x)) },
    './widgets-home-events': { notificarDadosDosWidgetsAlterados: () => { eventos.widgetsInvalidados++; } },
    './widgets-home-sync': { sincronizarWidgetsHome: async () => {} },
    './voz-retomada': { agendarVoz: async () => {}, reconciliarVozConcluida: async () => {} },
    './widget-voz-pendentes': { concluirVozRevisada: async () => {} },
    '@/modules/grana-voice-widget': {
      definirEstado() {},
      definirEstadoDaRetomada() {},
      concluirRetomadaVoz: async () => {},
    },
    './supabase': {
      supabase: {
        auth: {
          getUser: async () => ({ data: { user: { id: 'u1' } } }),
          getSession: async () => ({ data: { session: { user: { id: 'u1' }, access_token: 'tok' } } }),
        },
        rpc: (nome, args) => {
          eventos.rpcs.push({ nome, args });
          const resp = eventos.rpcErro
            ? { data: null, error: eventos.rpcErro }
            : { data: eventos.rpcResposta, error: null };
          const p = Promise.resolve(resp);
          p.abortSignal = () => p;
          p.setHeader = () => p;
          return p;
        },
      },
    },
  };

  function real(arquivo) {
    if (cache.has(arquivo)) return cache.get(arquivo);
    const exports = {};
    const mod = { exports };
    cache.set(arquivo, exports);
    const caminho = path.join(RAIZ, arquivo);
    const { outputText } = ts.transpileModule(fs.readFileSync(caminho, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    });
    vm.runInNewContext(
      outputText,
      {
        exports,
        module: mod,
        console: { ...console, warn() {}, error() {} },
        JSON, Date, String, Object, Array, Boolean, Error, TypeError, Promise, RegExp, Number, Math, Set, Map, Intl, Uint8Array,
        FormData: class { append() {} },
        AbortController,
        setTimeout,
        clearTimeout,
        __DEV__: false,
        process: { env: { EXPO_PUBLIC_SUPABASE_URL: 'https://example.invalid' } },
        require: (id) => {
          if (id in bordas) return bordas[id];
          if (id.startsWith('.')) {
            const relativo = path.posix.join(path.posix.dirname(arquivo), id);
            const diretoDeLib = './' + path.posix.relative('lib', relativo);
            if (diretoDeLib in bordas) return bordas[diretoDeLib];
            if (fs.existsSync(path.join(RAIZ, relativo + '.ts'))) return real(relativo + '.ts');
          }
          const puros = require('./modulos-puros-reais.cjs');
          if (id in puros) return puros[id];
          throw new Error(`import nao simulado em ${arquivo}: ${id}`);
        },
      },
      { filename: arquivo },
    );
    cache.set(arquivo, mod.exports);
    return mod.exports;
  }

  return { real, eventos, disco };
}

test('1. Fatura por voz: paridade app x widget, interpretação segura, RPC dedicada e recibos sem desfazer genérico', async () => {
  for (const fala of [
    'Paguei parcialmente 150 reais da fatura do Nubank no pix outros',
    'Paguei 150 reais da fatura de 11/2026 do Nubank no pix',
    'Quitei 250 reais da fatura de novembro do cartão C250',
    'Paguei parcialmente 150 reais da fatura no pix outros',
    'Paguei a fatura atual do Nubank 150 reais',
    'Paguei a fatura dia 5 de dezembro do Nubank 150 reais',
    'Paguei a fatura do cartão C250 hoje',
  ]) {
    const app = await executarFala('app', fala);
    const widget = await executarFala('widget', fala);
    assert.deepEqual(instantaneoParidade(app), instantaneoParidade(widget), `paridade app x widget em: ${fala}`);
  }

  const parcial = await executarFala('app', 'Paguei parcialmente 150 reais da fatura do Nubank no pix outros');
  assert.equal(parcial.e.salvos.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(parcial.e.salvos[0])), {
    kind: 'invoice_payment',
    description: 'Pagamento da fatura Nubank',
    category: 'Cartão de crédito',
    color: '#662255',
    card_id: 'nu',
    wallet_id: 'w',
    amount: 150,
    occurred_on: '2026-12-06',
  });

  const comMesExplicito = await executarFala('widget', 'Quitei 250 reais da fatura de novembro do cartão C250');
  assert.equal(comMesExplicito.e.salvos.length, 1);
  assert.equal(comMesExplicito.e.salvos[0].kind, 'invoice_payment');
  assert.equal(comMesExplicito.e.salvos[0].card_id, 'c250');
  assert.equal(comMesExplicito.e.salvos[0].amount, 250);
  assert.equal(comMesExplicito.e.salvos[0].year, 2026);
  assert.equal(comMesExplicito.e.salvos[0].month, 10);

  for (const ambigua of [
    'Paguei parcialmente 150 reais da fatura no pix outros',
    'Paguei a fatura atual do Nubank 150 reais',
    'Paguei a fatura dia 5 de dezembro do Nubank 150 reais',
    'Paguei a fatura do cartão C250 hoje',
  ]) {
    const recusada = await executarFala('widget', ambigua);
    assert.equal(recusada.e.salvos.length, 0, `não deve salvar fatura ambígua: ${ambigua}`);
    assert.deepEqual(recusada.e.falhas, ['fatura_conferir'], `deve orientar conferência em Crédito: ${ambigua}`);
  }

  // Pilha real de voice-operations + voz-fatura + voz-recibos-da-fila + widget-voz-notificacoes + widget-voz-task
  const m = montarPilhaCompletaFatura();
  const vozFatura = m.real('lib/voz-fatura.ts');
  assert.equal(vozFatura.textoDoPagamentoDaFatura({ year: 2026, month: 11, balance: 350 }), 'Fatura 12/2026 · restam R$ 350,00');
  assert.equal(vozFatura.textoDoPagamentoDaFatura({ year: 2026, month: 11, balance: 1250.5 }), 'Fatura 12/2026 · restam R$ 1.250,50');
  assert.equal(vozFatura.textoDoPagamentoDaFatura({ year: 2026, month: 11, balance: 0 }), 'Fatura 12/2026 quitada');
  assert.equal(vozFatura.textoDoPagamentoDaFatura(undefined), 'Registro de pagamento no cartão.');

  const voz = m.real('lib/voz.ts');
  assert.deepEqual(JSON.parse(JSON.stringify(voz.mensagemDeErroVoz('fatura_conferir'))), {
    titulo: 'Confira o pagamento da fatura',
    texto: 'Abra Crédito para conferir o cartão, o ciclo e o valor antes de registrar o pagamento.',
  });

  const ops = m.real('lib/voice-operations.ts');
  m.eventos.rpcResposta = {
    status: 'committed',
    operation_id: 'req-fatura-1',
    ids: ['tx-fatura-1'],
    replayed: false,
    fatura: { year: 2026, month: 11, balance: 350 },
  };
  const payloadFatura = parcial.e.salvos[0];
  const gravada = await ops.registrarOperacaoVoz('req-fatura-1', 'widget', payloadFatura, 'Paguei 150 reais da fatura do Nubank');
  assert.equal(m.eventos.rpcs.length, 1);
  assert.equal(m.eventos.rpcs[0].nome, 'pagar_fatura_voz');
  assert.equal(m.eventos.rpcs[0].args.p_kind, 'invoice_payment');
  assert.deepEqual(JSON.parse(JSON.stringify(gravada.fatura)), { year: 2026, month: 11, balance: 350 });

  // Resposta inválida sem objeto `fatura` nunca confirma como salva (fica pendente para retomada)
  m.eventos.rpcResposta = { status: 'committed', operation_id: 'req-fatura-2', ids: ['tx-2'], replayed: false };
  const semObjetoFatura = await ops.registrarOperacaoVoz('req-fatura-2', 'app', payloadFatura, 'Paguei 150 reais da fatura do Nubank');
  assert.equal(semObjetoFatura.status, 'pending');
  m.disco.delete('grana:voz:operacao:u1:req-fatura-2');

  // Recusa definitiva do servidor (22023 + conferir_fatura_voz) propaga o erro e limpa a fila local
  m.eventos.rpcErro = { code: '22023', hint: 'conferir_fatura_voz', message: 'Há um pagamento com este valor e data nesta fatura' };
  await assert.rejects(
    ops.registrarOperacaoVoz('req-fatura-recusada', 'widget', payloadFatura, 'Paguei 150 reais da fatura do Nubank'),
    (e) => e.hint === 'conferir_fatura_voz',
  );
  assert.equal(m.disco.has('grana:voz:operacao:u1:req-fatura-recusada'), false);
  m.eventos.rpcErro = null;

  // Confirmar operação sincronizada de fatura publica notificação SEM operationId e SEM botão Desfazer genérico
  const tarefa = m.real('lib/widget-voz-task.ts');
  m.eventos.notificacoesAgendadas.length = 0;
  m.eventos.categoriasCriadas.length = 0;
  await tarefa.confirmarOperacaoVozSincronizada('req-fatura-1', 'u1', payloadFatura, gravada, undefined, true);
  assert.equal(m.eventos.notificacoesAgendadas.length, 1);
  const notif = m.eventos.notificacoesAgendadas[0];
  assert.equal(notif.content.title, 'Pagamento da fatura Nubank · R$ 150,00');
  assert.equal(notif.content.body, 'Fatura 12/2026 · restam R$ 350,00. Salvo no Grana.');
  assert.equal(notif.content.categoryIdentifier, undefined, 'pagamento de fatura não expõe ação Desfazer genérica');
  assert.equal('operationId' in notif.content.data, false);
  assert.equal(m.eventos.categoriasCriadas.length, 0);

  // Fila offline: se uma intenção invoice_payment salva offline receber recusa 23514 no reenvio,
  // encaminha para fatura_conferir em vez de publicar revisão genérica de despesa
  const chaveFila = 'grana:voz:operacao:u1:req-fatura-offline';
  m.disco.set(chaveFila, JSON.stringify({
    requestId: 'req-fatura-offline',
    source: 'widget',
    payload: payloadFatura,
    transcricao: 'Paguei 150 reais da fatura do Nubank',
  }));
  m.eventos.rpcErro = { code: '23514', hint: 'cartao_obrigatorio', message: 'recusa' };
  m.eventos.notificacoesAgendadas.length = 0;
  await ops.sincronizarOperacoesVoz();
  assert.equal(m.disco.has(chaveFila), false, 'intenção recusada sai da fila local após recibo de conferência');
  const recibosTela = await m.real('lib/voz-recibos-da-fila.ts').listarRecibosDaFila('u1');
  assert.equal(recibosTela.some((r) => r.id === 'req-fatura-offline' && r.titulo === 'Confira o pagamento da fatura'), true);
  const revisoesSino = await m.real('lib/avisos-banco/caixa-voz.ts').listarRevisoesVoz('u1');
  assert.equal(revisoesSino.length, 0, 'fatura nunca vira revisão genérica de despesa no sino');
});

test('2. Devolução Pix recebida, enviada e incerta: paridade app x widget', async () => {
  for (const fala of [
    'recebi devolução de 40 reais da compra no pix outros',
    'a papelaria me devolveu 40 reais no pix outros',
    'enviei devolução de 40 reais pra papelaria no pix outros',
    'devolução de 40 reais da compra no pix outros',
    'não recebi devolução de 40 reais da compra no pix outros',
  ]) {
    const app = await executarFala('app', fala);
    const widget = await executarFala('widget', fala);
    assert.deepEqual(instantaneoParidade(app), instantaneoParidade(widget), `paridade Pix em: ${fala}`);
  }

  for (const source of ['app', 'widget']) {
    for (const fala of [
      'recebi devolução de 40 reais da compra no pix outros',
      'a papelaria me devolveu 40 reais no pix outros',
    ]) {
      const { e } = await executarFala(source, fala);
      assert.equal(e.salvos.length, 1);
      assert.equal(e.salvos[0].type, 'in');
      assert.equal(e.salvos[0].amount, 40);
      assert.equal(e.salvos[0].payment_method, 'pix');
    }

    const enviado = await executarFala(source, 'enviei devolução de 40 reais pra papelaria no pix outros');
    assert.equal(enviado.e.salvos.length, 1);
    assert.equal(enviado.e.salvos[0].type, 'out');
    assert.equal(enviado.e.salvos[0].amount, 40);
    assert.equal(enviado.e.salvos[0].payment_method, 'pix');

    for (const ambigua of [
      'devolução de 40 reais da compra no pix outros',
      'não recebi devolução de 40 reais da compra no pix outros',
    ]) {
      const incerto = await executarFala(source, ambigua);
      assert.equal(incerto.e.salvos.length, 0);
      assert.equal(incerto.e.revisoes[0]?.titulo, 'Confirme se o Pix entrou ou saiu');
      assert.equal(incerto.e.revisoes[0]?.rascunho.tipo, undefined);
    }
  }
});

test('3. Numeral cortado no início com vírgula ou acento decomposto pede confirmação de valor (app x widget)', async () => {
  const fragmentos = [
    'nto, e cinquenta e seis reais',
    'e, cinquenta e seis reais',
    'tecentos, reais e noventa e três centavos',
    'tecentos, reais e noventa e tre\u0302s centavos',
  ];
  for (const fragmento of fragmentos) {
    const fala = `${fragmento} no mercado no pix alimentação`;
    const app = await executarFala('app', fala);
    const widget = await executarFala('widget', fala);
    assert.deepEqual(instantaneoParidade(app), instantaneoParidade(widget), `paridade numeral cortado em: ${fala}`);
    for (const lado of [app, widget]) {
      assert.equal(lado.e.salvos.length, 0);
      assert.equal(lado.e.revisoes[0]?.titulo, 'Confirme o valor que ouvi');
      assert.equal(lado.e.revisoes[0]?.rascunho.valor, undefined);
    }
  }
});

test('4. Carteira "Boleto" ausente pede carteira em vez de criar conta a pagar (app x widget)', async () => {
  const falaComum = 'mercado 34,57 no pix alimentação na carteira Boleto';
  const app = await executarFala('app', falaComum);
  const widget = await executarFala('widget', falaComum);
  assert.deepEqual(instantaneoParidade(app), instantaneoParidade(widget));

  for (const lado of [app, widget]) {
    assert.equal(lado.e.salvos.length, 0);
    assert.equal(lado.e.revisoes[0]?.titulo, 'Qual carteira?');
    assert.equal(lado.e.revisoes[0]?.rascunho.modo, 'carteira');
    assert.equal(lado.e.revisoes[0]?.rascunho.vencimento, undefined);
    assert.equal(lado.e.revisoes[0]?.rascunho.valor, 34.57);
  }
});

test('5. Boleto com dia sem mês segue o próximo vencimento no app e widget', async (t) => {
  // parseDiaVencimento consulta o dia local. Apenas este cenário controla o relógio.
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 11, 6, 12) });
  // Controle: boleto real fora da referência de carteira continua sendo boleto com vencimento
  const falaBoletoReal = 'boleto de luz 120 reais vence dia 15 casa na carteira Boleto';
  for (const [dia, esperado] of [
    [6, '2026-12-15'],
    [15, '2026-12-15'],
    [16, '2027-01-15'],
    [31, '2027-01-15'],
  ]) {
    t.mock.timers.setTime(new Date(2026, 11, dia, 12).getTime());
    const appBoleto = await executarFala('app', falaBoletoReal);
    const widgetBoleto = await executarFala('widget', falaBoletoReal);
    assert.deepEqual(instantaneoParidade(appBoleto), instantaneoParidade(widgetBoleto));
    assert.equal(appBoleto.e.salvos.length, 0);
    assert.equal(appBoleto.e.revisoes[0]?.titulo, 'Qual carteira?');
    assert.equal(appBoleto.e.revisoes[0]?.rascunho.modo, 'boleto');
    assert.equal(appBoleto.e.revisoes[0]?.rascunho.vencimento, esperado);
  }
});
