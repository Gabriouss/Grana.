/*
 * Regressão permanente de `components/VoiceEntryButton.tsx` (patch Pixel 8):
 *   1. Com `getRecordingPermissionsAsync()` retornando `{ granted: true, status: 'granted' }`,
 *      `requestRecordingPermissionsAsync()` não é chamada e a gravação inicia
 *      (evita recriar `GrantPermissionsActivity` no Android, que levava o app a
 *      `background` e cancelava a abertura).
 *   2. Com `getRecordingPermissionsAsync()` não concedida (`{ granted: false, status: 'denied' }`
 *      ou `'undetermined'`), `requestRecordingPermissionsAsync()` continua sendo chamada.
 *   3. Em `notificarSucesso` sem `operationId` (ex.: `invoice_payment`),
 *      `Alert.alert` recebe apenas `[{ text: 'OK' }]` (sem `'Desfazer'`);
 *      com `operationId`, recebe `'OK'` e `'Desfazer'` acionável.
 *
 *   node __tests__/voz-botao-permissao-desfazer.cjs
 *   VOZ_BOTAO_ARQUIVO=<caminho> node __tests__/voz-botao-permissao-desfazer.cjs
 */
require('./helpers/falha-com-duble-incompleto.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const root = path.join(__dirname, '..');
const arquivoBotao = process.env.VOZ_BOTAO_ARQUIVO || path.join(root, 'components/VoiceEntryButton.tsx');

function carregar(arquivo, dependencias, globais = {}) {
  const caminhoReal = path.isAbsolute(arquivo) ? arquivo : path.join(root, arquivo);
  const fonte = fs.readFileSync(caminhoReal, 'utf8');
  const js = ts.transpileModule(fonte, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.React,
      esModuleInterop: true,
    },
  }).outputText;
  const modulo = { exports: {} };
  vm.runInNewContext(
    js,
    {
      exports: modulo.exports,
      module: modulo,
      console,
      Math,
      Number,
      Promise,
      Error,
      JSON,
      Object,
      Array,
      String,
      require(id) {
        if (dependencias && id in dependencias) return dependencias[id];
        if (id in require('./modulos-puros-reais.cjs')) return require('./modulos-puros-reais.cjs')[id];
        throw new Error('Import não simulado: ' + id);
      },
      ...globais,
    },
    { filename: caminhoReal },
  );
  return modulo.exports;
}

const captura = carregar('lib/voz-captura.ts');

function montar({
  consultaPermissao = { granted: true, status: 'granted' },
  pedidoPermissao = { granted: true },
  pedidoLevaAoBackground = false,
  aoExecutarTarefa = async () => {},
} = {}) {
  const reg = {
    consultasPermissao: 0,
    pedidosPermissao: 0,
    modosAudio: 0,
    prepares: 0,
    records: 0,
    stops: 0,
    tarefas: 0,
    haptics: 0,
    onSaved: 0,
    desfeitas: [],
    alertas: [],
    erros: [],
  };

  let estadoApp = 'active';
  const ouvintesApp = [];
  let relogio = 1_000_000;
  let proximoId = 1;
  const timers = [];

  const hooks = [];
  const efeitos = [];
  let posicao = 0;
  const React = {
    createElement: (type, props, ...children) => ({ type, props: { ...(props || {}), children } }),
    Fragment: 'Fragment',
  };
  const reactMod = {
    ...React,
    default: React,
    useState(inicial) {
      const i = posicao++;
      if (!(i in hooks)) hooks[i] = inicial;
      return [hooks[i], (v) => { hooks[i] = typeof v === 'function' ? v(hooks[i]) : v; }];
    },
    useRef(inicial) {
      const i = posicao++;
      if (!(i in hooks)) hooks[i] = { current: inicial };
      return hooks[i];
    },
    useEffect(fn, deps) {
      const i = posicao++;
      const antes = efeitos[i];
      const mudou = !antes || !deps || deps.length !== antes.deps.length || deps.some((d, k) => !Object.is(d, antes.deps[k]));
      if (mudou) efeitos[i] = { fn, deps: deps ?? [], limpar: antes?.limpar, pendente: true };
    },
  };

  const AppPressable = function AppPressable() {};
  const gravador = {
    uri: 'file:///cache/voz.m4a',
    async prepareToRecordAsync() { reg.prepares++; },
    record() { reg.records++; },
    async stop() { reg.stops++; },
    getStatus: () => ({ metering: -160 }),
  };

  const irPara = (novoEstado) => {
    estadoApp = novoEstado;
    for (const fn of [...ouvintesApp]) fn(novoEstado);
  };

  const deps = {
    react: reactMod,
    'expo-router': { useIsFocused: () => true },
    'react-native': {
      ActivityIndicator: 'ActivityIndicator',
      Text: 'Text',
      View: 'View',
      Platform: { OS: 'android' },
      StyleSheet: { create: (x) => x },
      AppState: {
        get currentState() { return estadoApp; },
        addEventListener: (_tipo, fn) => {
          ouvintesApp.push(fn);
          return { remove: () => ouvintesApp.splice(ouvintesApp.indexOf(fn), 1) };
        },
      },
    },
    '@/lib/alerta': {
      Alert: {
        alert: (titulo, texto, botoes) => {
          // Objetos literais criados dentro de `vm.runInNewContext` trazem o protótipo do realm interno.
          const botoesNormalizados = botoes
            ? Array.from(botoes, (btn) => ({ ...btn }))
            : undefined;
          reg.alertas.push({ titulo, texto, botoes: botoesNormalizados });
        },
      },
    },
    '@expo/vector-icons/Ionicons': 'Ionicons',
    'expo-audio': {
      AudioQuality: { MEDIUM: 0 },
      IOSOutputFormat: { MPEG4AAC: 0 },
      getRecordingPermissionsAsync: async () => {
        reg.consultasPermissao++;
        return typeof consultaPermissao === 'function' ? await consultaPermissao() : consultaPermissao;
      },
      requestRecordingPermissionsAsync: async () => {
        reg.pedidosPermissao++;
        if (pedidoLevaAoBackground) {
          irPara('background');
          irPara('active');
        }
        return typeof pedidoPermissao === 'function' ? await pedidoPermissao() : pedidoPermissao;
      },
      setAudioModeAsync: async () => { reg.modosAudio++; },
      useAudioRecorder: () => gravador,
    },
    '@/lib/theme': { tracking: {}, theme: {}, radius: {}, spacing: {}, fonts: {}, type: {} },
    '@/lib/haptics': { hapticSuccess: () => { reg.haptics++; } },
    // Parte 2A de motion: sem Animated aqui, o pulso de escuta fica parado.
    '@/lib/motion': { LOOP_SUAVE: [0.42, 0, 0.58, 1], TEMPO: { toque: 120 }, UI_OUT: [0.23, 1, 0.32, 1], useReducedMotion: () => true },
    '@/lib/voz': { MAX_SEGUNDOS_GRAVACAO: 20, mensagemDeErroVoz: (c) => ({ titulo: 'erro:' + c, texto: '' }) },
    '@/lib/voz-captura': captura,
    '@/modules/grana-voice-widget': {
      iniciarMonitoramentoCaptura() {},
      capturaSilenciada: () => false,
      pararMonitoramentoCaptura() {},
    },
    './AppPressable': { __esModule: true, default: AppPressable },
    './AppDialog': { __esModule: true, default: function AppDialog() {} },
    'expo-crypto': { randomUUID: () => 'req-p8-1' },
    '@/lib/widget-voz-task': {
      executarTarefa: async (payload, callbacks) => {
        reg.tarefas++;
        return await aoExecutarTarefa(payload, callbacks);
      },
    },
    '@/lib/voice-operations': {
      desfazerOperacaoVoz: async (operationId) => {
        reg.desfeitas.push(operationId);
      },
    },
    'expo-file-system': { File: class { get exists() { return true; } get size() { return 50_000; } } },
    'expo-file-system/legacy': { deleteAsync: async () => {} },
  };

  const { default: VoiceEntryButton } = carregar(arquivoBotao, deps, {
    setTimeout: (fn, ms) => { const id = proximoId++; timers.push({ id, fn, ms, vivo: true }); return id; },
    clearTimeout: (id) => { const t = timers.find((x) => x.id === id); if (t) t.vivo = false; },
    setInterval: (fn, ms) => { const id = proximoId++; timers.push({ id, fn, ms, vivo: true, repete: true }); return id; },
    clearInterval: (id) => { const t = timers.find((x) => x.id === id); if (t) t.vivo = false; },
    Date: { now: () => relogio },
    __DEV__: false,
    React,
  });

  function render() {
    posicao = 0;
    const arvore = VoiceEntryButton({
      onTranscribed() {},
      onSaved() { reg.onSaved++; },
      label: 'Voz',
    });
    for (const e of efeitos) {
      if (!e?.pendente) continue;
      e.pendente = false;
      if (typeof e.limpar === 'function') e.limpar();
      e.limpar = e.fn();
    }
    const achar = (no) => {
      if (!no || typeof no !== 'object') return null;
      if (no.type === AppPressable) return no;
      for (const filho of [].concat(no.props?.children ?? [])) {
        const r = achar(filho);
        if (r) return r;
      }
      return null;
    };
    return achar(arvore).props;
  }

  const esperar = async (n = 6) => {
    for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r));
  };

  render();

  return {
    reg,
    esperar,
    async tocar() {
      await render().onPress().catch((erro) => reg.erros.push(erro.message));
      await esperar();
    },
  };
}

const falhas = [];
let aprovadas = 0;
async function caso(nome, corpo) {
  try {
    await corpo();
    aprovadas++;
    console.log('  ok  ' + nome);
  } catch (e) {
    falhas.push(nome);
    console.log('  FALHOU  ' + nome + '\n          ' + (e && e.message));
  }
}

process.exitCode = 1;
(async () => {
  console.log('\nPatch Pixel 8: permissão já concedida e botão Desfazer (' + path.relative(root, arquivoBotao) + ')');

  await caso('permissão já concedida ({ granted: true, status: granted }): não chama requestRecordingPermissionsAsync e inicia gravação', async () => {
    const b = montar({
      consultaPermissao: { granted: true, status: 'granted' },
      pedidoLevaAoBackground: true,
    });
    await b.tocar();
    assert.equal(b.reg.consultasPermissao, 1, 'consulta getRecordingPermissionsAsync uma vez');
    assert.equal(b.reg.pedidosPermissao, 0, 'não repete requestRecordingPermissionsAsync quando já concedida');
    assert.equal(b.reg.modosAudio, 1);
    assert.equal(b.reg.prepares, 1);
    assert.equal(b.reg.records, 1, 'a gravação inicia sem passar pela GrantPermissionsActivity');
    assert.deepEqual(b.reg.alertas, []);
  });

  await caso('permissão negada ({ granted: false, status: denied }): chama requestRecordingPermissionsAsync e respeita recusa', async () => {
    const b = montar({
      consultaPermissao: { granted: false, status: 'denied' },
      pedidoPermissao: { granted: false },
    });
    await b.tocar();
    assert.equal(b.reg.consultasPermissao, 1);
    assert.equal(b.reg.pedidosPermissao, 1, 'pede permissão ao sistema quando não concedida');
    assert.equal(b.reg.records, 0);
    assert.equal(b.reg.alertas.length, 1);
    assert.equal(b.reg.alertas[0].titulo, 'Permissão de microfone');
  });

  await caso('permissão negada na consulta mas autorizada no pedido: chama requestRecordingPermissionsAsync e grava', async () => {
    const b = montar({
      consultaPermissao: { granted: false, status: 'denied' },
      pedidoPermissao: { granted: true },
    });
    await b.tocar();
    assert.equal(b.reg.consultasPermissao, 1);
    assert.equal(b.reg.pedidosPermissao, 1);
    assert.equal(b.reg.prepares, 1);
    assert.equal(b.reg.records, 1);
  });

  await caso('permissão undetermined: exibe aviso prévio e ao tocar Continuar chama requestRecordingPermissionsAsync', async () => {
    const b = montar({
      consultaPermissao: { granted: false, status: 'undetermined' },
      pedidoPermissao: { granted: true },
    });
    await b.tocar();
    assert.equal(b.reg.consultasPermissao, 1);
    assert.equal(b.reg.pedidosPermissao, 0, 'aguarda confirmação antes de pedir ao SO');
    assert.equal(b.reg.alertas.length, 1);
    assert.equal(b.reg.alertas[0].titulo, 'Use o microfone para lançar');
    const continuar = b.reg.alertas[0].botoes.find((btn) => btn.text === 'Continuar');
    assert.ok(continuar && typeof continuar.onPress === 'function');
    continuar.onPress();
    await b.esperar();
    assert.equal(b.reg.pedidosPermissao, 1, 'Continuar dispara requestRecordingPermissionsAsync');
    assert.equal(b.reg.records, 1);
  });

  await caso('notificarSucesso sem operationId (invoice_payment): Alert.alert recebe apenas [{ text: OK }] sem Desfazer', async () => {
    const b = montar({
      consultaPermissao: { granted: true, status: 'granted' },
      aoExecutarTarefa: async (_payload, callbacks) => {
        await callbacks.notificarSucesso({
          titulo: 'Fatura Nubank · R$ 150,00',
          texto: 'Fatura paga · Pessoal',
        });
        return { guardada: false };
      },
    });
    await b.tocar();
    await b.tocar();
    assert.equal(b.reg.tarefas, 1);
    assert.equal(b.reg.haptics, 1);
    assert.equal(b.reg.onSaved, 1);
    assert.equal(b.reg.alertas.length, 1);
    assert.deepEqual(
      b.reg.alertas[0].botoes,
      [{ text: 'OK' }],
      'sem operationId não deve oferecer botão Desfazer',
    );
  });

  await caso('notificarSucesso com operationId: Alert.alert recebe OK e Desfazer e aciona desfazerOperacaoVoz', async () => {
    const b = montar({
      consultaPermissao: { granted: true, status: 'granted' },
      aoExecutarTarefa: async (_payload, callbacks) => {
        await callbacks.notificarSucesso({
          titulo: 'Almoço · R$ 38,50',
          texto: 'Alimentação · Pix',
          operationId: 'op-voz-42',
        });
        return { guardada: false };
      },
    });
    await b.tocar();
    await b.tocar();
    assert.equal(b.reg.tarefas, 1);
    assert.equal(b.reg.alertas.length, 1);
    assert.deepEqual(
      b.reg.alertas[0].botoes.map((btn) => btn.text),
      ['OK', 'Desfazer'],
    );
    b.reg.alertas[0].botoes[1].onPress();
    await b.esperar();
    assert.deepEqual(b.reg.desfeitas, ['op-voz-42']);
    assert.equal(b.reg.onSaved, 2, 'onSaved roda ao salvar e novamente após desfazer');
  });

  if (falhas.length) {
    console.error('\n' + falhas.length + ' falha(s), ' + aprovadas + ' aprovada(s)\n');
    process.exit(1);
  }
  console.log('\n' + aprovadas + '/' + aprovadas + ' checagens de permissão e Desfazer passaram: 0 falhas\n');
  process.exitCode = 0;
})().catch((e) => {
  console.error('\nFALHOU: ' + ((e && e.stack) || e));
  process.exit(1);
});
