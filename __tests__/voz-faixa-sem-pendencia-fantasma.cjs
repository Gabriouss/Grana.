/*
 * Faixa do topo sem pendência fantasma depois de um lançamento por voz
 * (07/12/2026, build 35).
 *
 *   node __tests__/voz-faixa-sem-pendencia-fantasma.cjs
 *
 * O Gabriel lançou "Merenda R$ 54,87" pelo botão de voz do app: a janela
 * dizia "Salvo no Grana." e a faixa do topo, ao mesmo tempo, "1 lançamento
 * guardado no aparelho / Tentar sincronizar". Causa: a fala nova fica
 * RESERVADA na fila de áudios enquanto a tarefa processa; o contador da faixa
 * contava a reserva; o envio ao servidor avisava a faixa com a reserva ainda
 * lá; a reserva saía no fim da tarefa sem avisar ninguém. A faixa ficava no
 * retrato do meio do envio.
 *
 * Módulos REAIS: a tarefa da voz (`lib/widget-voz-task.ts`), a gravação
 * (`lib/voice-operations.ts`), a fila de áudios (`widget-voz-pendentes`), o
 * contador da faixa (`voz-pendente-na-lista`) e o sinal que a faixa escuta
 * (`widgets-home-events`). A faixa é reproduzida como ela é: relê
 * `listarOperacoesVozLocais().length + contarFalasAguardandoConexao()` a cada
 * aviso. Dublês: disco, AsyncStorage, transcrição, sessão e o servidor, que é
 * idempotente por `request_id` como `registrar_operacao_voz` (replay com o
 * mesmo conteúdo, 22023 com outro).
 *
 * Nas duas entradas (regra 13):
 *  1. sucesso não deixa pendência na faixa;
 *  2. falha de rede deixa pendência visível (no envio e na transcrição);
 *  3. "Tentar sincronizar" depois não duplica, nem no pior caso (a fala
 *     voltou à fila com a reserva vencida);
 *  4. reserva válida não conta; reserva vencida (tarefa morta) conta.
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

/* ── Dublês ─────────────────────────────────────────────────────────────── */
const armazem = new Map();
const AsyncStorage = {
  getItem: async (k) => (armazem.has(k) ? armazem.get(k) : null),
  setItem: async (k, v) => { armazem.set(k, v); },
  removeItem: async (k) => { armazem.delete(k); },
  multiRemove: async (ks) => { ks.forEach((k) => armazem.delete(k)); },
  getAllKeys: async () => [...armazem.keys()],
  multiGet: async (ks) => ks.map((k) => [k, armazem.has(k) ? armazem.get(k) : null]),
};
const disco = new Map();
const fsDuble = {
  documentDirectory: 'file:///files/',
  makeDirectoryAsync: async () => {},
  copyAsync: async ({ from, to }) => { disco.set(to, disco.get(from)); },
  deleteAsync: async (uri) => { disco.delete(uri); },
  getInfoAsync: async () => ({ exists: false }),
  readDirectoryAsync: async () => [],
};

const estado = { rede: true };
const semRede = () => ({ data: null, error: { message: 'TypeError: Network request failed', code: '' } });
/* O servidor: uma operação por request_id (migrations de registrar_operacao_voz). */
const servidor = new Map();
const linhas = [];
const chamadasRpc = [];
function rpc(nome, args) {
  const responder = () => Promise.resolve().then(() => {
    chamadasRpc.push({ nome, requestId: args?.p_request_id });
    if (!estado.rede) return semRede();
    if (nome !== 'registrar_operacao_voz') return { data: [], error: null };
    const conteudo = JSON.stringify(args.p_payload);
    const existente = servidor.get(args.p_request_id);
    if (existente && existente.conteudo !== conteudo) {
      return { data: null, error: { code: '22023', message: 'request_id ja pertence a outra operacao' } };
    }
    if (existente) return { data: { status: 'committed', operation_id: existente.op, ids: existente.ids, replayed: true }, error: null };
    const op = 'op-' + args.p_request_id;
    const ids = ['tx-' + args.p_request_id];
    servidor.set(args.p_request_id, { conteudo, op, ids });
    linhas.push({ requestId: args.p_request_id, source: args.p_source, payload: args.p_payload });
    return { data: { status: 'committed', operation_id: op, ids, replayed: false }, error: null };
  });
  return { setHeader() { return this; }, abortSignal: responder, then: (res, rej) => responder().then(res, rej) };
}
const supabase = {
  rpc,
  auth: {
    getSession: async () => ({ data: { session: { user: { id: 'u-1' }, access_token: 't' } }, error: null }),
    getUser: async () => ({ data: { user: null } }),
  },
};

let transcricoes = {};
const recibosDoWidget = [];
const notificacoesDoWidget = {
  podeNotificar: async () => true,
  notificarConferenciaVoz: async (...a) => { recibosDoWidget.push(['revisao', ...a]); },
  notificarSucesso: async (dados) => { recibosDoWidget.push(['sucesso', dados]); },
  notificarFalha: async (codigo) => { recibosDoWidget.push(['falha', codigo]); },
  notificarSalvoLocal: async () => { recibosDoWidget.push(['salvoLocal']); },
  notificarPendenteOffline: async () => { recibosDoWidget.push(['pendenteOffline']); },
};

const cache = new Map();
function carregar(arquivo) {
  arquivo = arquivo.split(path.sep).join('/');
  if (cache.has(arquivo)) return cache.get(arquivo);
  const exports = {};
  cache.set(arquivo, exports);
  const dubles = {
    'react-native': { Platform: { OS: 'android' }, AppRegistry: { registerHeadlessTask() {} } },
    '@react-native-async-storage/async-storage': { __esModule: true, default: AsyncStorage },
    'expo-file-system/legacy': fsDuble,
    '@/modules/grana-voice-widget': { definirEstado() {}, definirEstadoDaRetomada() {} },
    './offline-cache': { isLikelyNetworkError: (e) => /network request failed/i.test(String(e?.message ?? e)) },
    './widget-voz-notificacoes': notificacoesDoWidget,
    './sessao-offline': { sessaoEstaTravada: () => false, idDoUsuarioLocal: async () => 'u-1', lerSessaoDoDisco: async () => null },
    './voz': {
      transcreverAudio: async (uri) => {
        const r = transcricoes[uri];
        assert.ok(r, 'transcrição não preparada para ' + uri);
        return r;
      },
      mensagemDeErroVoz: (codigo) => ({ titulo: 'Erro ' + codigo, texto: 'Texto ' + codigo }),
    },
    './data': { fetchApelidosCategoria: async () => [], fetchCategories: async () => [], fetchCreditCards: async () => [] },
    './wallets': { fetchWallets: async () => [{ id: 'pessoal', name: 'Pessoal', is_default: true }] },
    './voz-retomada': { agendarVoz: async () => true, reconciliarVozConcluida: async () => {} },
    './creditLimitAlert': { checarLimiteCartao: async () => {} },
    './supabase': { supabase },
    './widgets-home-sync': { sincronizarWidgetsHome: async () => {} },
    './cache-de-tela': { lancamentoGravado() {} },
  };
  const js = ts.transpileModule(fs.readFileSync(path.join(root, arquivo), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  vm.runInNewContext(js, {
    exports,
    console: { ...console, log() {}, warn: (...a) => { if (process.env.DEBUG) console.warn(...a); }, error: (...a) => { if (process.env.DEBUG) console.error(...a); } },
    Promise, JSON, Object, Array, String, Number, Error, TypeError, RegExp, Set, Map, WeakSet, Math, Date, Intl, AbortController,
    setTimeout: (fn, ms, ...a) => (ms >= 10_000 ? { unref() {} } : setTimeout(fn, ms, ...a)),
    clearTimeout: (t) => (t && t.unref && !t.hasRef ? undefined : clearTimeout(t)),
    __DEV__: false,
    require(id) {
      if (id in dubles) return dubles[id];
      if (id.startsWith('.')) {
        const alvo = path.join(path.dirname(arquivo), id + '.ts');
        const diretoDeLib = './' + path.relative('lib', alvo).slice(0, -3).split(path.sep).join('/');
        if (diretoDeLib in dubles) return dubles[diretoDeLib];
        return carregar(alvo);
      }
      throw new Error(`import não simulado em ${arquivo}: ${id}`);
    },
  }, { filename: arquivo });
  return exports;
}

const tarefa = carregar('lib/widget-voz-task.ts');
const fila = carregar('lib/widget-voz-pendentes.ts');
const operacoes = carregar('lib/voice-operations.ts');
const lista = carregar('lib/voz-pendente-na-lista.ts');
const eventos = carregar('lib/widgets-home-events.ts');

/* ── A faixa, como components/VozesSalvasLocalmente.tsx a monta ─────────── */
const leituras = [];
eventos.observarDadosDosWidgets(() => {
  leituras.push(Promise.all([operacoes.listarOperacoesVozLocais(), lista.contarFalasAguardandoConexao()])
    .then(([itens, audios]) => itens.length + audios));
});
/** O que a faixa mostra agora: a última releitura disparada por um aviso. */
async function faixa() {
  const todas = await Promise.all(leituras);
  return todas.length ? todas[todas.length - 1] : 0;
}
const fonteFaixa = fs.readFileSync(path.join(root, 'components/VozesSalvasLocalmente.tsx'), 'utf8');
assert.match(fonteFaixa, /listarOperacoesVozLocais\(\)\.then\(setItens\)/, 'a faixa lê as operações guardadas');
assert.match(fonteFaixa, /contarFalasAguardandoConexao\(\)\.then\(setAudios\)/, 'a faixa conta os áudios guardados');
assert.match(fonteFaixa, /const pendencias = itens\.length \+ audios;/, 'a faixa soma as duas filas');
assert.match(fonteFaixa, /observarDadosDosWidgets\(\(\) => \{ void carregar\(\); \}\)/, 'a faixa relê a cada aviso');

const FALA = 'Mercado R$ 120 no débito.';
function captura(requestId) {
  const caminho = `file:///cache/${requestId}.m4a`;
  disco.set(caminho, 'AUDIO');
  return caminho;
}
function reciboDoApp() {
  const r = { eventos: [] };
  r.recibo = {
    podeNotificar: async () => true,
    notificarRevisao: async (...a) => { r.eventos.push(['revisao', ...a]); },
    notificarSucesso: async (dados) => { r.eventos.push(['sucesso', dados]); },
    notificarFalha: async (codigo) => { r.eventos.push(['falha', codigo]); },
    notificarSalvoLocal: async () => { r.eventos.push(['salvoLocal']); },
    notificarPendenteOffline: async () => { r.eventos.push(['pendenteOffline']); },
  };
  return r;
}
/** Uma fala ao vivo: o botão do app (com recibo na tela) ou o widget. */
async function falar(source, requestId, transcricao = { ok: true, transcript: FALA }) {
  const caminho = captura(requestId);
  transcricoes[caminho] = transcricao;
  transcricoes[`file:///files/voz-pendente/${requestId}.m4a`] = transcricao;
  const app = source === 'app' ? reciboDoApp() : null;
  const desfecho = await tarefa.executarTarefa({ caminho, requestId, source }, app?.recibo);
  return { desfecho, eventos: app ? app.eventos : recibosDoWidget.splice(0) };
}
/** O toque em "Tentar sincronizar" (VozesSalvasLocalmente.tsx). */
async function tentarSincronizar() {
  await Promise.all([operacoes.sincronizarOperacoesVoz(), tarefa.tentarVozesPendentes()]);
  eventos.notificarDadosDosWidgetsAlterados(); // o `carregar()` do próprio botão
}
const doRequest = (id) => linhas.filter((l) => l.requestId === id).length;

(async () => {
  /* ── 1. Sucesso: nenhuma pendência na faixa, nas duas entradas ───────── */
  for (const source of ['app', 'widget']) {
    const id = `ok-${source}`;
    const { eventos: rec } = await falar(source, id);
    assert.equal(rec[0]?.[0], 'sucesso', `${source}: recibo de sucesso ("Salvo no Grana.")`);
    assert.equal(doRequest(id), 1, `${source}: gravado uma vez no servidor`);
    assert.ok(leituras.length > 0, `${source}: a faixa foi avisada durante o envio`);
    assert.equal(await faixa(), 0, `${source}: a faixa não pode ficar com "1 lançamento guardado no aparelho" depois do sucesso`);
    assert.equal(await lista.contarFalasAguardandoConexao(), 0, `${source}: nenhum áudio guardado`);
    assert.equal((await operacoes.listarOperacoesVozLocais()).length, 0, `${source}: nenhuma operação guardada`);
    assert.equal((await fila.listarVozesPendentes()).length, 0, `${source}: a fila de áudios ficou vazia`);
  }
  ok('sucesso pelo botão do app e pelo widget: faixa sem pendência');

  /* ── 2. "Tentar sincronizar" logo depois: nada é reenviado ───────────── */
  const rpcAntes = chamadasRpc.length;
  await tentarSincronizar();
  assert.equal(chamadasRpc.length, rpcAntes, 'nenhuma chamada ao servidor');
  assert.equal(doRequest('ok-app') + doRequest('ok-widget'), 2, 'sem lançamento a mais');
  assert.equal(await faixa(), 0);
  ok('"Tentar sincronizar" depois do sucesso não envia nada e não duplica');

  /* ── 3. Falha de rede no ENVIO: pendência visível, sobe uma vez ──────── */
  for (const source of ['app', 'widget']) {
    const id = `envio-${source}`;
    estado.rede = false;
    const { desfecho } = await falar(source, id);
    assert.equal(desfecho.guardada, false, `${source}: o áudio não fica, a fala interpretada fica guardada`);
    assert.equal(doRequest(id), 0, `${source}: nada chegou ao servidor`);
    assert.equal(await faixa(), 1, `${source}: a faixa mostra a pendência`);
    estado.rede = true;
    await tentarSincronizar();
    assert.equal(doRequest(id), 1, `${source}: subiu uma vez`);
    assert.equal(await faixa(), 0, `${source}: a pendência sai da faixa`);
    await tentarSincronizar();
    assert.equal(doRequest(id), 1, `${source}: o segundo toque não duplica`);
  }
  ok('sem rede no envio: faixa mostra 1, "Tentar sincronizar" sobe uma vez e não duplica, nas duas entradas');

  /* ── 4. Falha de rede na TRANSCRIÇÃO: o áudio fica e aparece na faixa ── */
  for (const source of ['app', 'widget']) {
    const id = `audio-${source}`;
    const { desfecho } = await falar(source, id, { ok: false, codigo: 'sem_rede' });
    assert.equal(desfecho.guardada, true, `${source}: o áudio fica guardado`);
    assert.equal(await lista.contarFalasAguardandoConexao(), 1, `${source}: contado como aguardando conexão`);
    assert.equal(await faixa(), 1, `${source}: a faixa é avisada e mostra a pendência na hora`);
    transcricoes[`file:///files/voz-pendente/${id}.m4a`] = { ok: true, transcript: FALA };
    await tentarSincronizar();
    assert.equal(doRequest(id), 1, `${source}: subiu uma vez`);
    assert.equal(await faixa(), 0, `${source}: a pendência sai da faixa`);
    await tentarSincronizar();
    assert.equal(doRequest(id), 1, `${source}: o segundo toque não duplica`);
  }
  ok('sem rede na transcrição: áudio guardado aparece na faixa, sobe uma vez e não duplica, nas duas entradas');

  /* ── 5. Reserva: válida não conta, vencida conta ─────────────────────── */
  const CHAVE = 'grana:queue:widget-voz-pendente-v1';
  armazem.set(CHAVE, JSON.stringify([
    { caminho: 'file:///files/voz-pendente/r1.m4a', requestId: 'r1', userId: 'u-1', criadoEm: 1, source: 'app', emAndamentoDesde: Date.now() },
    { caminho: 'file:///files/voz-pendente/r2.m4a', requestId: 'r2', userId: 'u-1', criadoEm: 2, source: 'widget', emAndamentoDesde: Date.now() },
  ]));
  assert.equal(await lista.contarFalasAguardandoConexao(), 0, 'fala em processamento não é "guardada no aparelho"');
  assert.equal((await fila.listarVozesPendentes()).length, 0, 'e a retomada também não a vê: a faixa nunca promete o que o botão não tenta');
  armazem.set(CHAVE, JSON.stringify([
    { caminho: 'file:///files/voz-pendente/r1.m4a', requestId: 'r1', userId: 'u-1', criadoEm: 1, source: 'app', emAndamentoDesde: Date.now() - fila.PRAZO_RESERVA_MS - 1 },
  ]));
  assert.equal(await lista.contarFalasAguardandoConexao(), 1, 'reserva vencida (tarefa morta) volta a contar');
  armazem.delete(CHAVE);
  ok('reserva em andamento fica fora da faixa; reserva vencida volta a contar');

  /* ── 6. Pior caso: a fala lançada volta à fila (limpeza falhou e a
         reserva venceu). "Tentar sincronizar" reprocessa com o MESMO
         request_id e o servidor devolve o que já existe ──────────────── */
  const pior = 'ok-app';
  disco.set(`file:///files/voz-pendente/${pior}.m4a`, 'AUDIO');
  transcricoes[`file:///files/voz-pendente/${pior}.m4a`] = { ok: true, transcript: FALA };
  armazem.set(CHAVE, JSON.stringify([
    { caminho: `file:///files/voz-pendente/${pior}.m4a`, requestId: pior, userId: 'u-1', criadoEm: 1, source: 'app', emAndamentoDesde: Date.now() - fila.PRAZO_RESERVA_MS - 1 },
  ]));
  assert.equal(await lista.contarFalasAguardandoConexao(), 1, 'pré-condição: a faixa mostra a fala que voltou');
  const linhasAntes = linhas.length;
  await tentarSincronizar();
  assert.ok(chamadasRpc.some((c) => c.requestId === pior && c.nome === 'registrar_operacao_voz'), 'reenviada com o mesmo request_id');
  assert.equal(linhas.length, linhasAntes, 'o servidor não cria um segundo lançamento');
  assert.equal(doRequest(pior), 1);
  assert.equal(await faixa(), 0, 'e a fala sai da faixa');
  ok('pior caso: reenvio com o mesmo request_id vira replay no servidor, sem duplicar');

  console.log(`\n${checagens}/${checagens} checagens da faixa sem pendência fantasma passaram`);
})().catch((erro) => { console.error(erro); process.exitCode = 1; });
