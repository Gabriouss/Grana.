const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const ts = require('typescript');
function carregar(file, deps) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { exports, require: (id) => { if (!(id in deps)) throw Error(id); return deps[id]; },
    console, setTimeout, clearTimeout, AbortController });
  return exports;
}
(async () => {
  const storage = new Map();
  let usuario = 'a', offline = true, envios = [], erroRpc = null, confirmadas = [], reconciliadas = [];
  const operacoes = carregar('lib/voice-operations.ts', {
    '@react-native-async-storage/async-storage': { __esModule: true, default: {
      getItem: async k => storage.get(k) ?? null,
      setItem: async (k, v) => storage.set(k, v),
      removeItem: async k => storage.delete(k),
      getAllKeys: async () => [...storage.keys()],
      multiGet: async keys => keys.map(k => [k, storage.get(k)]),
    } },
    './widgets-home-events': { notificarDadosDosWidgetsAlterados() {} },
    './cache-de-tela': { lancamentoGravado() {} },
    /* Limites e classificação de erro da fila (24/09/2026): módulo real. */
    './fila-pendente': carregar('lib/fila-pendente.ts', {
      '@react-native-async-storage/async-storage': { __esModule: true, default: {
        getItem: async k => storage.get(k) ?? null, setItem: async (k, v) => storage.set(k, v) } },
      './sessao-offline': { sessaoEstaTravada: () => false, idDoUsuarioLocal: async () => usuario ?? null },
    }),
    /* Dono da fila lido pelo aparelho desde 11/09/2026 — sem rede e com o
       token vencido, `getSession()` devolvia vazio e a fila RECUSAVA guardar
       a fala. Segue o mesmo `usuario` que este teste já troca para verificar
       o isolamento entre contas. */
    './sessao-offline': { sessaoEstaTravada: () => false, idDoUsuarioLocal: async () => usuario ?? null },
    /* Fronteira do recibo (desde 60507f47). O recibo real é coberto por
       voz-sync-app-estado-widget.cjs. */
    './widget-voz-task': { confirmarOperacaoVozSincronizada: async (requestId, _dono, _dados, _resultado, _controle, peloApp) => { confirmadas.push([requestId, peloApp]); } },
    './voz-retomada': { agendarVoz: async () => true, reconciliarVozConcluida: async (requestId) => { reconciliadas.push(requestId); } },
    /* Sino real (50bf909e): a fila consulta a revisão antes de reenviar. Mesmo armazenamento e dono. */
    './avisos-banco/caixa-voz': require('./helpers/sino-real.cjs').sinoReal({
      asyncStorage: { __esModule: true, default: {
        getItem: async k => storage.get(k) ?? null, setItem: async (k, v) => storage.set(k, v), removeItem: async k => storage.delete(k),
      } },
      sessaoOffline: { idDoUsuarioLocal: async () => usuario ?? null },
      /* O sino lê o desfecho do próprio módulo em teste (import circular real). */
      voiceOperations: new Proxy({}, { get: (_alvo, nome) => operacoes[nome] }),
    }),
    './supabase': { supabase: { auth: { getSession: async () => ({ data: { session: { user: { id: usuario }, access_token: 'token-' + usuario } } }) },
      rpc: (_, args) => ({ setHeader() { return this; }, abortSignal: async () => {
        envios.push(args);
        if (erroRpc) return { error: erroRpc };
        if (offline) return { error: { message: 'Network request failed' } };
        return { data: { status: 'committed', operation_id: args.p_request_id, ids: ['tx'], replayed: false } };
      } }),
    } },
  });
  const payload = { kind: 'transaction', type: 'out', amount: 25.17, description: 'Merenda', category: 'Alimentação', color: '#fff', occurred_on: '2026-09-07' };
  // Mesmos cenários nas duas entradas; origem persiste em todos os reenvios.
  for (const source of ['widget', 'app']) {
  storage.clear(); envios = []; usuario = 'a'; offline = true; erroRpc = null;
  assert.equal((await operacoes.registrarOperacaoVoz('id1', source, payload)).status, 'pending');
  assert.equal(storage.size, 1);
  usuario = 'b'; offline = false;
  await operacoes.sincronizarOperacoesVoz();
  assert.equal(envios.length, 1, 'outra conta não sincroniza o gasto');
  usuario = 'a';
  await operacoes.registrarOperacaoVoz('id1', source, { ...payload, amount: 100 });
  assert.equal(envios.at(-1).p_payload.amount, 25.17, 'retomada conserva valor original');
  assert.equal(storage.size, 0);
  await operacoes.sincronizarOperacoesVoz();
  assert.equal(envios.length, 2);

  offline = true;
  await operacoes.registrarOperacaoVoz('id2', source, payload);
  await operacoes.registrarOperacaoVoz('id3', source, payload);
  storage.set('grana:voz:operacao:a:corrompida', '{');
  offline = false;
  confirmadas = []; reconciliadas = [];
  const primeiraSync = operacoes.sincronizarOperacoesVoz();
  const segundaSync = operacoes.sincronizarOperacoesVoz();
  assert.equal(primeiraSync, segundaSync, 'toques simultâneos aguardam a mesma tentativa');
  const resumo = await primeiraSync;
  assert.equal(resumo.sincronizadas, 2, 'fila realmente sincroniza após retorno da rede');
  assert.deepEqual(confirmadas, [['id2', true], ['id3', true]], 'cada fala enviada recebe recibo, pelo caminho do app, nas duas origens');
  assert.deepEqual(reconciliadas, ['id2', 'id3'], 'e reconcilia o widget só depois de sair da fila');
  assert.equal(resumo.falhas, 1, 'item corrompido permanece recuperável');
  assert.equal(storage.size, 1, 'só remove operações confirmadas');
  assert.ok(!resumo.mensagem.includes('conexão'), 'erro local não é apresentado como falta de internet');

  // Regressão de 07/09/2026: a RPC não existia em produção e o PGRST202 era
  // exibido como "continua salvo no aparelho", indistinguível de espera de rede.
  storage.clear();
  erroRpc = { code: 'PGRST202', message: 'Could not find the function public.registrar_operacao_voz' };
  assert.equal((await operacoes.registrarOperacaoVoz('id4', source, payload)).status, 'pending');
  const permanente = await operacoes.sincronizarOperacoesVoz();
  assert.match(permanente.mensagem, /não se resolve sozinho/, 'objeto ausente no servidor não é fila de espera');
  assert.ok(!permanente.mensagem.includes('conexão'), 'RPC ausente não é apresentada como falta de internet');
  assert.equal(storage.size, 1, 'falha permanente não descarta o lançamento');
  erroRpc = null;
  storage.clear();
  assert.ok(envios.length > 0);
  for (const envio of envios) assert.equal(envio.p_source, source, 'origem mantida no envio e retomada');
  }

  const listeners = new Map();
  let installed = true, starts = 0;
  const local = carregar('lib/voz-local.ts', {
    '@/modules/grana-voice-widget': { prepararAudioLocal: async () => ({ uri: 'file:///voz.pcm', sampleRate: 44100, audioChannels: 1, audioEncoding: 2 }) },
    'expo-file-system/legacy': { deleteAsync: async uri => assert.equal(uri, 'file:///voz.pcm') },
    'react-native': { Platform: { OS: 'android', Version: 33 } },
    'expo-modules-core': { requireOptionalNativeModule: () => ({}) },
    'expo-speech-recognition': { ExpoSpeechRecognitionModule: {
      supportsOnDeviceRecognition: () => true,
      getSupportedLocales: async () => ({ installedLocales: installed ? ['pt-BR'] : [] }),
      addListener: (event, cb) => { listeners.set(event, cb); return { remove: () => listeners.delete(event) }; },
      abort() {}, start: opts => {
        starts++;
        assert.equal(opts.requiresOnDeviceRecognition, true);
        assert.equal(opts.audioSource.uri, 'file:///voz.pcm', 'não rotula M4A comprimido como PCM');
        listeners.get('result')({ isFinal: true, results: [{ transcript: 'Merenda 25,17' }] });
        listeners.get('end')();
      },
    } },
  });
  assert.equal(await local.transcreverNoAparelho('file:///voz.m4a'), 'Merenda 25,17');
  assert.equal(listeners.size, 0);
  installed = false;
  assert.equal(await local.transcreverNoAparelho('file:///voz.m4a'), null);
  assert.equal(starts, 1, 'sem modelo não abre reconhecimento remoto do sistema');
  console.log('OK: reconhecimento local obrigatório, idioma instalado, persistência offline, isolamento de conta e retomada imutável.');
})().catch(e => { console.error(e); process.exitCode = 1; });
