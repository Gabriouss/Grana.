// Pedido do Gabriel, 22/12/2026: o Granabô responde pela carteira ativa.
// Executa components/Granachat.tsx e lib/assistente.ts REAIS (só React, relógio
// e rede são dublês) e confere o corpo que sai para a Edge Function, a troca de
// carteira com a pergunta no ar e o histórico enviado. No fim, cinco mutações:
// sem cada guarda, o teste tem que reprovar.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const caminhoHelper = require.resolve('./helpers/chat-cancelamento-p2.cjs');
const watchdog = setTimeout(() => { console.error('Harness não terminou'); process.exit(2); }, 30000);

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const RECIBO = /Não foi possível confirmar a resposta/;

function criarCasos({ ambiente, pendente, observar, flush, nodes, find, linhas, digitar }) {
  const montar = async (c) => { c.mount(); await flush(); c.render(); };
  const enviar = (c, texto) => { digitar(c, texto); const p = observar(find(c, 'Enviar mensagem').props.onPress()); c.render(); return p; };
  const corpo = (c, i = c.posts.length - 1) => JSON.parse(c.posts[i].options.body);
  const trocar = async (c, id) => { c.carteira = id; c.render(); await flush(); c.render(); };
  const responder = async (c, texto) => { c.body = () => Promise.resolve({ resposta: texto, ferramenta: null }); };

  return {
    async 'a carteira ativa vai no corpo como carteira_id'() {
      const c = ambiente(); c.carteira = A; await montar(c); enviar(c, 'quanto gastei?'); await flush();
      assert.deepEqual(corpo(c), { mensagem: 'quanto gastei?', historico: [], carteira_id: A });
      c.unmount();
    },
    async 'Total não manda o campo: corpo igual ao de antes'() {
      const c = ambiente(); await montar(c); enviar(c, 'quanto gastei?'); await flush();
      assert.equal(c.posts[0].options.body, JSON.stringify({ mensagem: 'quanto gastei?', historico: [] }));
      c.unmount();
    },
    async 'assinatura antiga e valores sem carteira real não mandam o campo'() {
      const c = ambiente();
      await c.api.enviarPergunta('oi');
      await c.api.enviarPergunta('oi', [], undefined, 'A');
      for (const v of [null, undefined, '', 'total', 'demo-wallet-1']) await c.api.enviarPergunta('oi', [], undefined, 'A', v);
      assert.equal(c.posts.length, 7);
      for (let i = 0; i < 7; i++) assert.deepEqual(Object.keys(corpo(c, i)), ['mensagem', 'historico']);
    },
    async 'troca com a pergunta no ar: a resposta antiga não aparece, fica o recibo'() {
      const c = ambiente(), espera = pendente(); c.carteira = A; c.body = () => espera.promise;
      await montar(c); enviar(c, 'pergunta da A'); await flush(); await trocar(c, B);
      assert.equal(c.posts[0].options.signal.aborted, true, 'o pedido antigo para');
      espera.resolve({ resposta: 'RESPOSTA-DA-A', ferramenta: null }); await flush(); c.render();
      assert.ok(!linhas(c).some(m => m.texto === 'RESPOSTA-DA-A'));
      assert.ok(linhas(c).some(m => RECIBO.test(m.texto) && !m.carregando), 'a bolha não fica pensando para sempre');
      assert.ok(find(c, 'Enviar mensagem'), 'o campo volta a aceitar pergunta');
      await responder(c, 'RESPOSTA-DA-B'); enviar(c, 'pergunta da B'); await flush(); c.render();
      assert.equal(corpo(c).carteira_id, B);
      assert.ok(linhas(c).some(m => m.texto === 'RESPOSTA-DA-B'));
      c.unmount();
    },
    async 'resposta que chega entre o desenho e o efeito da troca também é descartada'() {
      const c = ambiente(), espera = pendente(); c.carteira = A; c.body = () => espera.promise;
      await montar(c); enviar(c, 'pergunta da A'); await flush();
      c.carteira = B; c.render(false);
      espera.resolve({ resposta: 'RESPOSTA-DA-A', ferramenta: null }); await flush(); c.render(false);
      assert.ok(!linhas(c).some(m => m.texto === 'RESPOSTA-DA-A'));
      c.unmount();
    },
    async 'ir para outra carteira e voltar também descarta a resposta velha'() {
      const c = ambiente(), espera = pendente(); c.carteira = A; c.body = () => espera.promise;
      await montar(c); enviar(c, 'pergunta da A'); await flush();
      await trocar(c, 'total'); await trocar(c, A);
      espera.resolve({ resposta: 'VELHA', ferramenta: null }); await flush(); c.render();
      assert.ok(!linhas(c).some(m => m.texto === 'VELHA'));
      c.unmount();
    },
    async 'sem troca, redesenhar no meio do envio não derruba a resposta'() {
      const c = ambiente(), espera = pendente(); c.carteira = A; c.body = () => espera.promise;
      await montar(c); enviar(c, 'pergunta da A'); await flush(); c.render(); await flush(); c.render();
      espera.resolve({ resposta: 'RESPOSTA-DA-A', ferramenta: null }); await flush(); c.render();
      assert.ok(linhas(c).some(m => m.texto === 'RESPOSTA-DA-A'));
      c.unmount();
    },
    async 'histórico de outra carteira não vira contexto, mas continua na tela'() {
      const c = ambiente(); c.carteira = A; await responder(c, 'RESPOSTA-DA-A');
      await montar(c); enviar(c, 'pergunta da A'); await flush(); c.render(); await c.advance(1000);
      enviar(c, 'segunda da A'); await flush(); c.render();
      assert.deepEqual(corpo(c).historico.map(m => m.texto), ['pergunta da A', 'RESPOSTA-DA-A'], 'mesma carteira: contexto mantido');
      await c.advance(1000); await trocar(c, B); await c.advance(1000);
      enviar(c, 'primeira da B'); await flush(); c.render();
      assert.deepEqual(corpo(c).historico, []);
      assert.ok(linhas(c).some(m => m.texto === 'pergunta da A'), 'a conversa anterior não some da tela');
      await c.advance(1000); enviar(c, 'segunda da B'); await flush();
      assert.deepEqual(corpo(c).historico.map(m => m.texto), ['primeira da B', 'RESPOSTA-DA-A']);
      c.unmount();
    },
    async 'fechar, trocar e reabrir: o histórico relido do banco também fica fora do contexto'() {
      const c = ambiente(); c.carteira = A; await montar(c);
      c.visible = false; c.render(); await flush(); await c.advance(1000); await trocar(c, B);
      c.history = () => Promise.resolve({ data: [{ id: 'x', papel: 'usuario', texto: 'ANTIGA-DA-A', criado_em: '2026-11-11T12:00:00.000Z', ferramenta_usada: null }], error: null });
      c.visible = true; c.render(); await flush(); c.render(); await c.advance(1000);
      assert.ok(linhas(c).some(m => m.texto === 'ANTIGA-DA-A'));
      enviar(c, 'pergunta da B'); await flush();
      assert.deepEqual(corpo(c).historico, []); assert.equal(corpo(c).carteira_id, B);
      c.unmount();
    },
  };
}

const lerReal = fs.readFileSync;
async function rodar(arquivo, de, para) {
  delete require.cache[caminhoHelper];
  if (arquivo) {
    const alvo = path.resolve(__dirname, '..', arquivo).toLowerCase();
    fs.readFileSync = (f, ...r) => {
      const s = lerReal.call(fs, f, ...r);
      if (typeof f !== 'string' || path.resolve(f).toLowerCase() !== alvo) return s;
      assert.equal(s.split(de).length, 2, 'trecho da mutação presente uma vez: ' + de);
      return s.replace(de, () => para);
    };
  }
  const falhas = [];
  try {
    const casos = criarCasos(require(caminhoHelper));
    for (const [nome, fn] of Object.entries(casos)) {
      try { await fn(); if (!arquivo) console.log('OK ' + nome); }
      catch (e) { if (!arquivo || e.code !== 'ERR_ASSERTION') throw e; falhas.push(nome); }
    }
  } finally { fs.readFileSync = lerReal; }
  return falhas;
}

(async () => {
  await rodar();
  const chat = 'components/Granachat.tsx';
  const mutacoes = [
    ['lib/assistente.ts', '{ carteira_id: carteiraId }', '{}'],
    ['lib/assistente.ts', 'carteiraId && UUID.test(carteiraId)', 'carteiraId'],
    [chat, 'escopoCarteiraRef.current === escopoCarteira && ', ''],
    [chat, 'if (carteiraDoPedidoRef.current !== escopoCarteiraRef.current) interromperEnvio(true);', ''],
    [chat, 'Date.parse(m.criado_em) > escopoCarteira.desde', 'true'],
  ];
  for (const m of mutacoes) {
    const falhas = await rodar(...m);
    assert.ok(falhas.length > 0, 'mutação sobreviveu: ' + m[1]);
    console.log('mutação reprovada em ' + falhas.length + ' caso(s): ' + m[1].slice(0, 60));
  }
  console.log('granabo-carteira-ativa-cliente: ok');
})().then(() => clearTimeout(watchdog), (e) => { clearTimeout(watchdog); console.error(e); process.exitCode = 1; });
