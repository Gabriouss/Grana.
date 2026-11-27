/* Fila offline endurecida (parecer do Harbor, 24/09/2026).
 *
 *   node __tests__/fila-endurecida.cjs
 *
 * Decisão do autor: todo lançamento guardado sem rede sobe ao reconectar, "a
 * não ser que isso gere um perigo de segurança ao nosso sistema em caso de
 * ataque DDOS". O parecer achou o risco no próprio app: nova tentativa FIXA de
 * 30 s (manada sincronizada depois de uma queda do servidor), a fila inteira
 * de uma vez, erro permanente retentado para sempre sem recibo, nenhum teto, e
 * a voz percorrendo todos os itens mesmo sem rede.
 *
 * Módulos REAIS: lib/fila-pendente.ts, lib/offline-cache.ts, lib/data.ts e
 * lib/cache-de-tela.ts (fila de lançamentos) e lib/voice-operations.ts (voz,
 * núcleo único do app e do widget). As asserções contam QUAIS pedidos saíram.
 */
require('./helpers/falha-com-duble-incompleto.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.join(__dirname, '..');

let passou = 0;
const ok = (cond, nome) => { assert.ok(cond, nome); passou++; };
const igual = (a, b, nome) => { assert.equal(JSON.stringify(a), JSON.stringify(b), nome); passou++; };
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

/* ── Ambiente simulado ─────────────────────────────────────────────────── */
const estado = { falharNa: 0, metaNoBanco: false, discoCheio: false, rede: true, usuario: 'u-1', recusar: new Map(), falharRevisao: false, sorteio: 0.5, notificacoes: [] };
const gravacoes = [];
const metasCriadas = [];
const disco = new Map();
const AsyncStorage = {
  getItem: async (k) => (disco.has(k) ? disco.get(k) : null),
  setItem: async (k, v) => {
    if (estado.falharNa > 0 && k === 'grana:queue:transactions-pendentes' && --estado.falharNa === 0) throw new Error('sem espaço (n-ésima gravação)');
    if (estado.discoCheio && k === 'grana:queue:transactions-pendentes') throw new Error('sem espaço');
    if (estado.falharRevisao && k === 'grana:queue:precisa-de-revisao') throw new Error('disco cheio');
    disco.set(k, v);
  },
  removeItem: async (k) => { disco.delete(k); },
  multiRemove: async (ks) => { ks.forEach((k) => disco.delete(k)); },
  getAllKeys: async () => [...disco.keys()],
};
/* Linhas gravadas com chave: o índice único (user_id, client_request_id). */
const gravadasPorChave = new Map();
function consulta() {
  const q = { insercao: null, upsert: false, unico: false, chaveLida: null };
  for (const m of ['select', 'order', 'gte', 'lte', 'range', 'setHeader']) q[m] = () => q;
  q.eq = (c, v) => { if (c === 'client_request_id') q.chaveLida = v; return q; };
  q.insert = (linha) => { q.insercao = linha; return q; };
  q.upsert = (linha) => { q.insercao = linha; q.upsert = true; return q; };
  q.single = () => { q.unico = true; return q; };
  q.then = (res, rej) => Promise.resolve().then(() => {
    if (!estado.rede) return { data: null, error: { message: 'TypeError: Network request failed', code: '' } };
    if (q.insercao) {
      const k = q.insercao.client_request_id;
      if (q.upsert && k && gravadasPorChave.has(k)) return { data: [], error: null };
      const recusa = estado.recusar.get(q.insercao.description);
      gravacoes.push({ description: q.insercao.description, recusado: !!recusa });
      if (recusa) return { data: null, error: recusa };
      const linha = { id: `db-${gravacoes.length}`, ...q.insercao };
      if (k) gravadasPorChave.set(k, linha);
      return { data: q.upsert ? [linha] : linha, error: null };
    }
    if (q.unico && q.chaveLida) return { data: gravadasPorChave.get(q.chaveLida) ?? null, error: null };
    return { data: [], error: null };
  }).then(res, rej);
  return q;
}
const supabase = { from: () => consulta(), rpc: async () => ({ data: [], error: null }) };

const agendados = [];
const setTimeoutControlado = (fn, ms, ...a) => {
  if (ms >= 30_000) { const t = { fn, ms }; agendados.push(t); return t; }
  return setTimeout(fn, ms, ...a);
};
const MathControlado = Object.create(Math);
MathControlado.random = () => estado.sorteio;

const dubles = {
  '@react-native-async-storage/async-storage': { __esModule: true, default: AsyncStorage },
  './supabase': { supabase },
  './sessao-offline': { sessaoEstaTravada: () => false, idDoUsuarioLocal: async () => estado.usuario, lerSessaoDoDisco: async () => ({user:{id:estado.usuario},access_token:'AUDIT-local'}) },
  './widgets-home-events': { notificarDadosDosWidgetsAlterados() {} },
  './creditLimitAlert': { checarLimiteCartao: async () => {} },
  './goals': { createGoal: async (i) => { metasCriadas.push(i.title); }, metaJaGravada: async () => estado.metaNoBanco },
  './recorrencia': {},
  './notifications': { getNotifications: () => ({ scheduleNotificationAsync: async (n) => { estado.notificacoes.push(n); } }) },
};
const cache = new Map();
function carregar(arquivo, extras = {}) {
  const abs = path.join(root, arquivo);
  if (cache.has(abs)) return cache.get(abs);
  const exports = {};
  cache.set(abs, exports);
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(abs, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText, {
    exports, console: { ...console, error() {} }, JSON, Date, String, Object, Array, Error, TypeError, Promise, RegExp, Number,
    Math: MathControlado, Set, Map, Intl, AbortController, Uint8Array,
    /* Como no aparelho (react-native-get-random-values): a chave de
       idempotência sai do crypto, não do Math.random fixo deste teste. */
    crypto: globalThis.crypto,
    setTimeout: setTimeoutControlado, clearTimeout, __DEV__: false,
    require: (id) => {
      if (id in extras) return extras[id];
      if (id in dubles) return dubles[id];
      if (id.startsWith('.')) {
        /* Módulos de subpasta (lib/avisos-banco) importam '../x': o dublê de './x' vale para eles. */
        const relativo = path.posix.join(path.posix.dirname(arquivo.split(path.sep).join('/')), id);
        const diretoDeLib = './' + path.posix.relative('lib', relativo);
        if (diretoDeLib in extras) return extras[diretoDeLib];
        if (diretoDeLib in dubles) return dubles[diretoDeLib];
        const alvo = relativo + '.ts';
        if (fs.existsSync(path.join(root, alvo))) return carregar(alvo, extras);
      }
      throw new Error(`import não simulado em ${arquivo}: ${id}`);
    },
  }, { filename: arquivo });
  return exports;
}

const pendente = carregar('lib/fila-pendente.ts');
const fila = carregar('lib/offline-cache.ts');

const entrada = (d) => ({ type: 'out', description: d, amount: 10, category: 'Alimentação', color: '#fff', occurred_on: '2026-09-24' });
const QUEUE = 'grana:queue:transactions-pendentes';
const encherFila = (n, dono = 'u-1', prefixo = 'AUDIT') => {
  const itens = Array.from({ length: n }, (_, i) => ({ localId: `local-${prefixo}-${i}`, tipo: 'transacao', input: entrada(`${prefixo} ${i}`), userId: dono }));
  disco.set(QUEUE, JSON.stringify([...(JSON.parse(disco.get(QUEUE) ?? '[]')), ...itens]));
};
const naFila = async () => fila.getPendingCount();
/* Zera o disco e dispara o agendamento que sobrou com a fila vazia: o módulo
   mantém um agendamento por vez, e ele só se encerra rodando. */
const limpar = async () => {
  disco.clear();
  while (agendados.length) { agendados.shift().fn(); await esperar(20); }
  /* Uma rodada por vez (T22): espera a que estiver em voo terminar, para a
     próxima seção começar com a fila parada. */
  await fila.flushPendingQueue();
  while (agendados.length) { agendados.shift().fn(); await esperar(20); }
  await fila.flushPendingQueue();
  gravacoes.length = 0; estado.notificacoes.length = 0; estado.recusar.clear(); gravadasPorChave.clear();
};

const limpar8 = async () => { while (agendados.length) { agendados.shift().fn(); await esperar(20); } await fila.flushPendingQueue(); };

(async () => {
  /* ── 1. Espera crescente com sorteio ─────────────────────────────────── */
  const esperas = (s) => Array.from({ length: 8 }, (_, n) => pendente.proximaEspera(n, () => s));
  igual(esperas(1), [30000, 30000, 60000, 120000, 240000, 480000, 900000, 900000], 'sorteio máximo: 30 s, dobra a cada falha, teto de 15 min');
  ok(esperas(0).every((ms) => ms >= 30000), 'sorteio mínimo nunca desce de 30 s');
  igual(esperas(0).slice(2, 7), [30000, 60000, 120000, 240000, 450000], 'sorteio mínimo: metade do teto de cada degrau (equal jitter)');
  const faixa = new Set(Array.from({ length: 50 }, (_, i) => pendente.proximaEspera(5, () => i / 50)));
  ok(faixa.size > 40, 'aparelhos com a mesma falha sorteiam esperas diferentes (desfaz a manada)');

  /* ── 2. Na fila de lançamentos, a espera cresce a cada falha de rede ──── */
  await limpar();
  estado.rede = false;
  estado.sorteio = 1;
  await fila.queuePendingTransaction(entrada('AUDIT rede'));
  igual(agendados.map((a) => a.ms), [30000], 'guardar agenda a primeira tentativa em 30 s');
  const vistas = [];
  for (let i = 0; i < 5; i++) {
    agendados.shift().fn();
    await esperar(40);
    vistas.push(agendados[0]?.ms);
  }
  igual(vistas, [30000, 60000, 120000, 240000, 480000], 'cada falha de rede seguida espera mais');
  igual(gravacoes.length, 0, 'sem rede nada chegou ao banco');
  estado.rede = true;
  agendados.shift().fn();
  await esperar(40);
  igual(gravacoes.map((g) => g.description), ['AUDIT rede'], 'com a rede de volta, grava uma vez');
  igual(agendados.length, 0, 'fila vazia: nada mais agendado');
  estado.rede = false;
  await fila.queuePendingTransaction(entrada('AUDIT depois'));
  igual(agendados.map((a) => a.ms), [30000], 'depois de um sucesso, a espera volta à base');

  /* ── 3. No máximo 50 itens por rodada ────────────────────────────────── */
  await limpar();
  estado.rede = true;
  encherFila(120);
  const r1 = await fila.flushPendingQueue();
  igual(gravacoes.length, 50, 'uma rodada envia no máximo 50 itens');
  igual([r1.synced, r1.remaining], [50, 70], 'e deixa o resto para a próxima');
  igual(agendados.map((a) => a.ms), [30000], 'a próxima rodada vem na espera base');
  agendados.shift().fn();
  await esperar(40);
  igual(gravacoes.length, 100, 'segunda rodada: mais 50');

  /* ── 4. Erro permanente vai para revisão, com recibo, e não trava a fila ─ */
  await limpar();
  estado.rede = true;
  encherFila(3, 'u-1', 'P');
  estado.recusar.set('P 0', { code: '23514', message: 'new row violates check constraint' });
  const r2 = await fila.flushPendingQueue();
  igual(gravacoes.map((g) => g.description), ['P 0', 'P 1', 'P 2'], 'o recusado não trava os de trás');
  igual([r2.synced, r2.remaining, r2.emRevisao], [2, 0, 1], 'dois gravados, um em revisão, fila vazia');
  const revisao = await pendente.listarEmRevisao();
  igual(revisao.map((i) => [i.localId, i.motivo.code]), [['local-P-0', '23514']], 'o recusado está em "precisa de revisão", com o motivo');
  igual(estado.notificacoes.length, 1, 'recibo visível publicado');
  ok(/não foi salvo/.test(estado.notificacoes[0].content.title) && /P 0/.test(estado.notificacoes[0].content.body), 'o recibo diz o que não foi salvo');
  await fila.flushPendingQueue();
  igual(gravacoes.length, 3, 'o recusado não é retentado sozinho');
  estado.usuario = 'u-2';
  igual((await pendente.listarEmRevisao()).length, 0, 'outra conta não vê a revisão de u-1');
  estado.usuario = 'u-1';
  const devolvido = await pendente.tirarDaRevisao('local-P-0');
  ok(devolvido && (await pendente.listarEmRevisao()).length === 0, 'a tela pode tirar da revisão (devolver ou descartar por escolha)');

  /* ── 4b. "Tentar de novo" da tela de revisão (26/09/2026) ─────────────── */
  const revisar = async (desc, code) => {
    encherFila(1, 'u-1', desc);
    estado.recusar.set(`${desc} 0`, { code, message: 'recusado' });
    await fila.flushPendingQueue();
    return `local-${desc}-0`;
  };
  await limpar();
  const idR = await revisar('R', '23514');
  estado.notificacoes.length = 0;
  gravacoes.length = 0;
  igual(await fila.devolverDaRevisaoParaFila(idR), 'recusado', 'recusado de novo: a tela diz isso');
  igual([gravacoes.length, (await pendente.listarEmRevisao()).map((i) => i.localId), await naFila()], [1, [idR], 0],
    'uma tentativa só, e o item volta para a revisão, fora da fila');
  igual(estado.notificacoes.length, 1, 'com recibo, como qualquer recusa');
  const chaveAntes = (await pendente.listarEmRevisao())[0].clientRequestId;
  estado.recusar.clear();
  gravacoes.length = 0;
  igual(await fila.devolverDaRevisaoParaFila(idR), 'salvo', 'o banco aceitou: salvo');
  igual([gravacoes.map((g) => g.description), (await pendente.listarEmRevisao()).length, await naFila()], [['R 0'], 0, 0],
    'gravado uma vez, some da revisão e da fila');
  ok(chaveAntes && gravadasPorChave.has(chaveAntes), 'a chave de idempotência original foi mantida no reenvio');
  igual(await fila.devolverDaRevisaoParaFila(idR), null, 'item que já saiu da revisão: null, sem gravar nada');
  igual(gravacoes.length, 1, 'nenhum envio extra');

  await limpar();
  const idS = await revisar('W', '23503');
  estado.recusar.clear();
  estado.rede = false;
  gravacoes.length = 0;
  igual(await fila.devolverDaRevisaoParaFila(idS), 'aguardando', 'sem rede: aguardando');
  igual([(await pendente.listarEmRevisao()).length, await naFila()], [0, 1], 'o item está na fila e fora da revisão');
  estado.rede = true;

  await limpar();
  const idC = await revisar('C', '22023');
  estado.recusar.clear();
  estado.rede = false;
  encherFila(500);
  await assert.rejects(fila.devolverDaRevisaoParaFila(idC), (e) => e.name === 'FilaCheiaError');
  passou++;
  igual((await pendente.listarEmRevisao()).map((i) => [i.localId, i.motivo.code]), [[idC, '22023']],
    'fila cheia: o item volta para a revisão com o mesmo motivo');
  igual(await naFila(), 500, 'e a fila não passou do teto');
  estado.rede = true;

  /* O que a tela mostra de cada item. */
  const base = { localId: 'x', motivo: { code: '23503', message: 'fk' }, revisaoDesde: '2026-09-26T00:00:00Z' };
  igual(pendente.resumoDaRevisao({ ...base, input: entrada('Café') }),
    { titulo: 'Café', tipo: 'Saída', valor: 10, data: '2026-09-24', motivo: 'Um cartão, carteira ou categoria usado nele não existe mais.' },
    'transação: descrição, saída, valor e data');
  igual(pendente.resumoDaRevisao({ ...base, tipo: 'parcela', input: { ...entrada('TV'), amount: 900, installments: 3 } }).tipo,
    'Compra parcelada em 3x', 'parcela diz em quantas vezes');
  igual(pendente.resumoDaRevisao({ ...base, tipo: 'boleto', input: { description: 'Luz', amount: 80, due_date: '2026-10-05' } }),
    { titulo: 'Luz', tipo: 'Conta', valor: 80, data: '2026-10-05', motivo: 'Um cartão, carteira ou categoria usado nele não existe mais.' },
    'boleto usa o vencimento');
  igual(pendente.resumoDaRevisao({ ...base, tipo: 'meta', input: { title: 'Viagem', target_amount: 3000 } }),
    { titulo: 'Viagem', tipo: 'Meta', valor: 3000, data: null, motivo: 'Um cartão, carteira ou categoria usado nele não existe mais.' },
    'meta usa título e alvo');
  igual(['23505', '23514', '22P02', ''].map((code) => pendente.motivoDaRecusa({ code, message: '' })), [
    'Ele parece já ter sido salvo antes. Confira seus lançamentos antes de tentar de novo.',
    'Faltou um dado obrigatório, ou algum valor ficou fora do permitido.',
    'Algum valor ficou num formato que o Grana. não aceita.',
    'O Grana. recusou este lançamento.',
  ], 'motivo em frase de gente, por classe');
  const textos = [...['23505', '23503', '23514', '22P02', ''].map((code) => pendente.motivoDaRecusa({ code, message: '' }))];
  ok(textos.every((t) => !/[—–]/.test(t)), 'copy sem travessão');

  /* A mensagem da fila cheia chega inteira a toda tela que usa `mensagemErro`
     (Início, QR, foto da nota, colar comprovante): o teto de 180 caracteres
     de `lib/erros.ts` a trocaria pela frase genérica em silêncio. */
  const erros = carregar('lib/erros.ts');
  const cheia = new pendente.FilaCheiaError();
  igual(erros.mensagemErro(cheia), cheia.message, 'mensagemErro mostra a mensagem da fila cheia sem cortar');

  /* Se nem a revisão couber, o item fica na fila (perder é pior que retentar). */
  await limpar();
  encherFila(1, 'u-1', 'Q');
  estado.recusar.set('Q 0', { code: '22023', message: 'Parcelamento inválido' });
  estado.falharRevisao = true;
  const r3 = await fila.flushPendingQueue();
  igual([r3.synced, r3.remaining, r3.emRevisao], [0, 1, 0], 'revisão indisponível: o item fica na fila');
  igual(estado.notificacoes, [{ content: {
    title: 'O Grana. não conseguiu atualizar a fila',
    body: 'Seus lançamentos guardados estão a salvo, mas o aparelho está sem espaço para atualizar a fila. Libere espaço e abra o app.',
    data: { origem: 'fila', resultado: 'fila-presa' },
  }, trigger: null }], 'falha de persistência publica exatamente um recibo genérico de fila presa, sem dado do lançamento');
  igual(estado.notificacoes.filter(n => n.content.data?.resultado === 'revisar').length, 0, 'nenhum recibo afirma que o item foi movido para revisão');
  const origemPresa = JSON.parse(disco.get(QUEUE));
  const journalPreso = JSON.parse(disco.get('grana:queue:movimento'));
  igual(origemPresa.map(i => [i.localId, i.userId, i.input]), [['local-Q-0', 'u-1', entrada('Q 0')]], 'a origem permanece inteira no disco até a revisão caber');
  ok(!!origemPresa[0].clientRequestId, 'a origem conserva a chave persistida antes do envio');
  igual([journalPreso.destino, journalPreso.fila, journalPreso.revisao.map(i => [i.localId, i.userId, i.clientRequestId, i.motivo.code])],
    ['revisao', [], [['local-Q-0', 'u-1', origemPresa[0].clientRequestId, '22023']]], 'journal conserva o mesmo dono, item, chave e destino pendente');
  igual(JSON.parse(disco.get('grana:queue:precisa-de-revisao') ?? '[]'), [], 'o destino ainda não foi persistido');
  igual([gravacoes.map(g => [g.description, g.recusado]), gravadasPorChave.size], [[['Q 0', true]], 0], 'uma tentativa recusada, nenhuma gravação aceita');
  estado.falharRevisao = false;
  const recuperada = await fila.flushPendingQueue();
  igual([recuperada.synced, recuperada.remaining, gravacoes.length], [0, 0, 1], 'recuperar o journal conclui a movimentação sem reenviar o item');
  igual([JSON.parse(disco.get(QUEUE)), JSON.parse(disco.get('grana:queue:precisa-de-revisao')).map(i => [i.localId, i.clientRequestId]), disco.has('grana:queue:movimento')],
    [[], [['local-Q-0', origemPresa[0].clientRequestId]], false], 'destino confirmado antes de remover origem e journal, com a chave original');
  igual(estado.notificacoes.map(n => n.content.data), [{ origem: 'fila', resultado: 'fila-presa' }], 'a recuperação não repete recibo nem inventa outro resultado');

  /* Temporário do servidor (sem código de classe 22/23): fica e espera. */
  await limpar();
  encherFila(2, 'u-1', 'T');
  estado.recusar.set('T 0', { code: 'PGRST202', message: 'Could not find the function' });
  const r4 = await fila.flushPendingQueue();
  igual([gravacoes.length, r4.remaining, r4.emRevisao], [1, 2, 0], 'erro temporário do servidor para a rodada e mantém tudo');

  /* 42501 é temporário (25/09/2026): corrida de renovação do token ou
     assinatura vencida. O lançamento é legítimo: fica na fila, sem revisão
     nem recibo, espera mais a cada falha e sobe sozinho quando o acesso volta. */
  await limpar();
  estado.rede = true;
  estado.sorteio = 1;
  encherFila(2, 'u-1', 'S');
  estado.recusar.set('S 0', { code: '42501', message: 'permission denied for function' });
  const r5 = await fila.flushPendingQueue();
  igual([gravacoes.length, r5.remaining, r5.emRevisao], [1, 2, 0], '42501: para a rodada e mantém os itens na fila');
  igual((await pendente.listarEmRevisao()).length, 0, '42501: nada vai para revisão');
  igual(estado.notificacoes.length, 0, '42501: nenhum recibo de "não foi salvo"');
  igual(agendados.map((a) => a.ms), [30000], '42501: nova tentativa com espera (1ª falha: 30 s)');
  agendados.shift().fn();
  await esperar(40);
  igual(agendados.map((a) => a.ms), [60000], '42501 de novo: a espera cresce');
  estado.recusar.delete('S 0');
  agendados.shift().fn();
  await esperar(40);
  igual([await naFila(), gravacoes.filter((g) => !g.recusado).map((g) => g.description)], [0, ['S 0', 'S 1']],
    'com o acesso de volta, os dois sobem sozinhos');

  /* ── 5. Teto de 500 por conta, com aviso e sem descarte ──────────────── */
  await limpar();
  estado.rede = false;
  encherFila(500);
  await assert.rejects(fila.queuePendingTransaction(entrada('AUDIT 501')), (e) => e.name === 'FilaCheiaError' && /500 lançamentos/.test(e.message));
  passou++;
  igual(await naFila(), 500, 'nada foi descartado para abrir espaço');
  await assert.rejects(fila.enfileirarPendente('boleto', { description: 'x' }, { id: 'local-b' }), (e) => e.name === 'FilaCheiaError');
  passou++;
  estado.usuario = 'u-2';
  await fila.queuePendingTransaction(entrada('AUDIT outra conta'));
  igual(await naFila(), 1, 'o teto é por conta: outra conta ainda guarda');
  estado.usuario = 'u-1';

  /* ── 6. Voz: para no primeiro erro de rede, limita a rodada, revisa o recusado ─ */
  const vozDisco = new Map();
  /* Só a fila de voz; o sino divide o mesmo armazenamento desde 50bf909e. */
  const tamanhoDaFilaVoz = () => [...vozDisco.keys()].filter((k) => !k.startsWith('grana_avisos_voz:')).length;
  const rpcs = [];
  const revisoes = [];
  const confirmadas = [];
  const reconciliadas = [];
  const vozEstado = { rede: false, recusa: null, falharRecibo: false };
  const vozAsync = {
    getItem: async (k) => (vozDisco.has(k) ? vozDisco.get(k) : null),
    /* Desde 50bf909e a revisão mora no sino (grana_avisos_voz:*): recibo que falha é o sino não gravar. */
    setItem: async (k, v) => { if (vozEstado.falharRecibo && k.startsWith('grana_avisos_voz:')) throw new Error('sino indisponível'); vozDisco.set(k, v); },
    removeItem: async (k) => { vozDisco.delete(k); },
    getAllKeys: async () => [...vozDisco.keys()],
  };
  cache.clear();
  const voz = carregar('lib/voice-operations.ts', {
    '@react-native-async-storage/async-storage': { __esModule: true, default: vozAsync },
    /* Fronteira do recibo. Desde 60507f47 a sincronização confirma cada fala pela
       tarefa de voz, que carrega react-native. Sem este dublê o import lançava, e
       o catch lia isso como falha temporária: parava a rodada depois de gravar a
       primeira fala. O recibo real está em voz-sync-app-estado-widget.cjs. */
    './widget-voz-task': { confirmarOperacaoVozSincronizada: async (requestId, _dono, dados, resultado, _controle, peloApp) => {
      confirmadas.push([requestId, dados.description, resultado.status, peloApp]);
    } },
    './voz-retomada': { agendarVoz: async () => true, reconciliarVozConcluida: async (requestId) => { reconciliadas.push(requestId); } },
    './supabase': { supabase: { auth: { getSession: async () => ({ data: { session: { user: { id: estado.usuario }, access_token: 't' } } }) }, rpc: (_n, args) => ({ setHeader() { return this; }, abortSignal: async () => {
      rpcs.push(args.p_payload.description);
      if (!vozEstado.rede) return { error: { message: 'Network request failed' } };
      if (vozEstado.recusa && args.p_payload.description === vozEstado.recusa.alvo) return { error: vozEstado.recusa.erro };
      return { data: { status: 'committed', operation_id: args.p_request_id, ids: ['tx'], replayed: false } };
    } }) } },
    /* O aviso do widget só sai depois de o sino guardar a revisão. */
    './widget-voz-notificacoes': { podeNotificar: async () => true, notificarConferenciaVoz: async (titulo, texto) => {
      revisoes.push([titulo, texto]);
    } },
  });
  const falar = async (n, prefixo) => {
    for (let i = 0; i < n; i++) {
      await voz.registrarOperacaoVoz(`req-${prefixo}-${i}`, 'widget', { kind: 'transaction', type: 'out', amount: 5, description: `${prefixo} ${i}`, category: 'Alimentação', color: '#fff', occurred_on: '2026-09-24', wallet_id: 'w' });
    }
  };
  await falar(3, 'V');
  rpcs.length = 0;
  const s1 = await voz.sincronizarOperacoesVoz();
  igual(rpcs.length, 1, 'voz sem rede: um pedido só, para no primeiro erro (antes: um por item)');
  igual([s1.sincronizadas, tamanhoDaFilaVoz()], [0, 3], 'e nada sai da fila');

  vozEstado.rede = true;
  vozEstado.recusa = { alvo: 'V 0', erro: { code: '22023', message: 'Operacao de voz invalida' } };
  rpcs.length = 0;
  const s2 = await voz.sincronizarOperacoesVoz();
  igual(rpcs, ['V 0', 'V 1', 'V 2'], 'com rede, a recusa não trava os outros');
  igual(s2.sincronizadas, 2, 'dois gravados');
  igual(confirmadas, [['req-V-1', 'V 1', 'committed', true], ['req-V-2', 'V 2', 'committed', true]],
    'só os gravados recebem recibo, pelo caminho do app');
  igual(reconciliadas, ['req-V-1', 'req-V-2'], 'e o widget é reconciliado só para os gravados');
  igual(revisoes, [['Não consegui salvar', 'V 0 5']], 'o recusado vira revisão com recibo');
  igual(tamanhoDaFilaVoz(), 0, 'e só sai da fila depois do recibo publicado');

  vozEstado.falharRecibo = true;
  vozEstado.rede = false; // registrada sem rede: vai para a fila
  await falar(1, 'W');
  vozEstado.rede = true;
  vozEstado.recusa = { alvo: 'W 0', erro: { code: '23503', message: 'Carteira nao pertence ao usuario' } };
  await voz.sincronizarOperacoesVoz();
  igual(tamanhoDaFilaVoz(), 1, 'sem recibo publicado, a fala fica na fila');
  vozEstado.falharRecibo = false;
  vozEstado.recusa = null;
  vozDisco.clear();

  /* 42501 na fila da voz: temporário, a fala fica e ninguém recebe "revisar". */
  vozEstado.rede = false;
  await falar(2, 'S');
  vozEstado.rede = true;
  vozEstado.recusa = { alvo: 'S 0', erro: { code: '42501', message: 'permission denied' } };
  revisoes.length = 0;
  rpcs.length = 0;
  await voz.sincronizarOperacoesVoz();
  igual([rpcs.length, tamanhoDaFilaVoz(), revisoes.length], [1, 2, 0], 'voz com 42501: para no primeiro, mantém as duas falas, sem revisão');
  vozEstado.recusa = null;
  vozDisco.clear();

  vozEstado.rede = false;
  await falar(60, 'L');
  vozEstado.rede = true;
  rpcs.length = 0;
  const s3 = await voz.sincronizarOperacoesVoz();
  igual([rpcs.length, s3.sincronizadas, tamanhoDaFilaVoz()], [50, 50, 10], 'voz: no máximo 50 por sincronização');

  /* ── 7. A fila é a única cópia: gravação que falha sobe, leitura ilegível é preservada ─ */
  await limpar();
  encherFila(2, 'u-1', 'KEEP');
  estado.discoCheio = true;
  let recusou = null;
  estado.rede = false;
  try { await fila.queuePendingTransaction(entrada('NOVO'), undefined); } catch (e) { recusou = e; }
  estado.rede = true;
  ok(recusou && /sem espaço/.test(recusou.message), 'disco cheio: guardar sem rede LANÇA, em vez de dizer que guardou');
  estado.discoCheio = false;
  igual((await pendente.getQueue()).map((i) => i.input.description), ['KEEP 0', 'KEEP 1'], 'a falha não altera o que já estava na fila');

  await limpar();
  const quebrada = '[{"localId":"local-1","tipo":"transacao","input":{"description":"DINHEIRO"';
  disco.set(QUEUE, quebrada);
  igual(await pendente.getQueue(), [], 'fila ilegível devolve vazio');
  igual(disco.get('grana:queue:transactions-pendentes:corrompida'), quebrada, 'o bruto ilegível fica guardado à parte');
  estado.rede = false;
  await fila.queuePendingTransaction(entrada('DEPOIS'), undefined);
  estado.rede = true;
  igual(disco.get('grana:queue:transactions-pendentes:corrompida'), quebrada, 'a gravação seguinte não apaga o bruto preservado');
  disco.set(QUEUE, '{outra quebra');
  await pendente.getQueue();
  ok([...disco.keys()].filter((k) => k.startsWith('grana:queue:transactions-pendentes:corrompida')).length === 2, 'um segundo bruto ilegível não sobrescreve o primeiro');
  await limpar();

  /* ── 8. Gravação final da fila falha: nada lança, nada duplica, e há recibo ─ */
  await limpar();
  estado.metaNoBanco = false; metasCriadas.length = 0;
  const metaInput = { title: 'MetaX', target_amount: 100, color: '#fff', icon: 'star', deadline: null, wallet_id: null };
  await fila.enfileirarPendente('meta', metaInput, { id: 'local-meta-x' });
  estado.notificacoes.length = 0;
  estado.falharNa = 2; // 1ª: o carimbo da tentativa; 2ª: tirar o item da fila
  let r8 = null; let lancou = false;
  try { r8 = await fila.flushPendingQueue(); } catch { lancou = true; }
  ok(!lancou, 'falha ao tirar da fila não derruba quem chamou a rodada');
  igual(metasCriadas, ['MetaX'], 'a meta foi enviada uma vez');
  ok(r8.remaining === 0 && r8.synced === 1, 'o resultado conta o enviado');
  ok(estado.notificacoes.some((n) => /não conseguiu atualizar a fila/.test(n.content.title)), 'a falha deixa recibo visível');
  ok((await pendente.getQueue()).length === 1, 'o item continua na fila (disco não deixou tirar)');
  estado.falharNa = 0;
  estado.metaNoBanco = true; // a tentativa anterior chegou ao banco
  await limpar8();
  igual(metasCriadas, ['MetaX'], 'a repetição reconhece a meta já gravada e NÃO cria de novo');
  igual((await pendente.getQueue()).length, 0, 'e a fila esvazia');

  await limpar();
  metasCriadas.length = 0; estado.metaNoBanco = false;
  await fila.enfileirarPendente('meta', metaInput, { id: 'local-meta-y' });
  estado.falharNa = 1; // nem o carimbo cabe
  await fila.flushPendingQueue();
  igual(metasCriadas, [], 'sem poder gravar o carimbo, a meta não é enviada');
  estado.falharNa = 0;
  await limpar8();
  igual(metasCriadas, ['MetaX'], 'com o disco de volta, envia (uma vez)');

  console.log(`fila-endurecida: ${passou} checagens OK`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
