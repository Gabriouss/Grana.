/*
 * Retrato do Livre para gastar (22/12/2026): durante a recarga o card segue com
 * o último conjunto COMPLETO, e na abertura com rede lenta ele vem do aparelho.
 *
 *   node __tests__/retrato-livre.cjs
 *
 * Módulo, cache de tela e contas REAIS; a conta da Início sai do `safeToSpend`
 * escrito na tela. Só React, disco e sessão são dublês.
 *
 * O que fica preso:
 * 1. o retrato dá o MESMO número da Início, em toda carteira;
 * 2. só vale para a mesma conta, no mesmo mês, e nunca com linha de outro dono;
 * 3. lista nova nunca se junta a cofrinho antigo: a troca é inteira, no fim;
 * 4. falha de verdade joga o retrato fora (o card avisa);
 * 5. o disco não aparece antes de saber a carteira e se os valores estão ocultos.
 */
process.env.TZ = 'America/Sao_Paulo';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const root = path.join(__dirname, '..');
const ler = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const js = (c) => ts.transpileModule(c, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
const tick = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };
const limpo = (v) => JSON.parse(JSON.stringify(v));

const telaAst = ts.createSourceFile('i.tsx', ler('app/(app)/index.tsx'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let contaDaInicio;
(function achar(n) {
  if (ts.isVariableDeclaration(n) && n.name.getText(telaAst) === 'safeToSpend') contaDaInicio = n.initializer.getText(telaAst);
  ts.forEachChild(n, achar);
})(telaAst);
assert.ok(contaDaInicio, 'conta da Início encontrada');

function montar({ disco = new Map(), sessao = { id: 'u' } } = {}) {
  let slots = [], cursor = 0, efeitos = [], soltarPrivacidade;
  const mesmas = (a, b) => a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  const React = {
    useState(v) { const i = cursor++; slots[i] ??= { v }; return [slots[i].v, (n) => { slots[i].v = typeof n === 'function' ? n(slots[i].v) : n; }]; },
    useRef(v) { const i = cursor++; return (slots[i] ??= { current: v }); },
    useMemo(fn, deps) { const i = cursor++; if (!mesmas(slots[i]?.deps, deps)) slots[i] = { v: fn(), deps }; return slots[i].v; },
    useEffect(fn, deps) { const i = cursor++; if (!mesmas(slots[i]?.deps, deps)) { const s = (slots[i] ??= {}); s.deps = deps; efeitos.push(() => { s.fim?.(); s.fim = fn(); }); } },
  };
  const stubs = {
    react: React,
    '@react-native-async-storage/async-storage': { __esModule: true, default: {
      getItem: async (k) => disco.get(k) ?? null, setItem: async (k, v) => { disco.set(k, v); },
      getAllKeys: async () => [...disco.keys()], multiRemove: async (ks) => ks.forEach((k) => disco.delete(k)) } },
    './sessao-offline': { idDoUsuarioLocal: async () => sessao.id, sessaoEstaTravada: () => false },
    './privacy-context': { privacidadeConhecida: new Promise((r) => { soltarPrivacidade = r; }) },
    './supabase': { supabase: {} },
  };
  const modulos = new Map();
  function real(rel) {
    if (modulos.has(rel)) return modulos.get(rel);
    const exports = {}; modulos.set(rel, exports);
    vm.runInNewContext(js(ler(rel)), { exports, console, setTimeout, clearTimeout, require(id) {
      if (id in stubs) return stubs[id];
      const alvo = id.startsWith('@/') ? id.slice(2) : path.posix.join(path.posix.dirname(rel), id);
      return real(alvo + '.ts');
    } }, { filename: rel });
    return exports;
  }
  const m = real('lib/retrato-livre.ts');
  const contas = { ...real('lib/projections.ts'), ...real('lib/sobra-do-mes.ts'), ...real('lib/creditoFaturas.ts') };
  /** Um desenho da tela, com os efeitos dele. */
  const desenhar = (p) => { cursor = 0; efeitos = []; const r = m.useRetratoDoLivre(p); efeitos.forEach((e) => e()); return r; };
  const daInicio = (p) => {
    const exports = {};
    vm.runInNewContext(js(`exports.r = ${contaDaInicio};`), { exports, ...contas, useMemo: (f) => f(), Date, Math,
      transactions: p.transactions, creditCards: p.creditCards, activeWalletId: p.carteiraId, carteiraPrincipalId: p.principalId, invoicePayments: [],
      walletGoals: p.carteiraId === 'total' ? p.goals : p.goals.filter((g) => (g.wallet_id ?? p.principalId) === p.carteiraId),
      sobraDoMes: p.sobraDoMes, userId: p.dono, hojeDaSobra: p.hoje });
    return exports.r;
  };
  return { m, disco, sessao, desenhar, daInicio, soltar: () => soltarPrivacidade(), esquecer: real('lib/cache-de-tela.ts').esquecerTelas };
}

const tx = (id, type, amount, dia, extra = {}) => ({ id, user_id: 'u', type, amount, category: 'Outros', occurred_on: dia, wallet_id: 'p', created_at: `${dia}T12:00:00Z`, ...extra });
const base = {
  dono: 'u', hoje: '2026-12-22', carteiraId: 'total', carteiraConhecida: true, carregando: false, semFonte: false, principalId: 'p',
  transactions: [tx('a', 'in', 3000, '2026-12-05'), tx('b', 'out', 412.37, '2026-12-10'), tx('c', 'out', 40, '2026-12-22'),
    tx('d', 'in', 500, '2026-12-28'), tx('e', 'out', 90, '2026-12-11', { wallet_id: 'q' }), tx('f', 'in', 9999, '2026-11-30'),
    tx('g', 'out', 700, '2026-12-12', { credit_card_id: 'k', payment_method: 'credit' })],
  creditCards: [{ id: 'k', user_id: 'u', wallet_id: 'q' }],
  goals: [{ id: 'g1', user_id: 'u', wallet_id: null, month_reserves: { '2026-12': 150 }, saved_amount: 150 }, { id: 'g2', user_id: 'u', wallet_id: 'q', month_reserves: { '2026-12': 20 }, saved_amount: 20 }],
  sobraDoMes: { userId: 'u', estado: 'confirmada', mes: '2026-12', valor: 266 },
};
const recarga = { ...base, carregando: true };

(async () => {
  // 1. Paridade com a Início.
  for (const carteiraId of ['total', 'p', 'q']) for (const sobraDoMes of [base.sobraDoMes, { userId: 'u', estado: 'pendente', mes: '2026-12' }]) {
    const t = montar(), p = { ...base, carteiraId, sobraDoMes };
    assert.deepEqual(limpo(t.m.livreDoRetrato(t.m.tirarRetrato({ ...p, mes: '2026-12' }), 'u', carteiraId, p.hoje)), limpo(t.daInicio(p)), `paridade em ${carteiraId}`);
  }
  console.log('ok: retrato dá o mesmo número da Início em toda carteira');

  // 3. Recarga: segue o conjunto anterior inteiro, mesmo com a lista nova já na tela.
  let t = montar(); t.soltar();
  assert.equal(t.desenhar(base), null, 'fora da recarga vale a conta da tela');
  const antigo = limpo(t.daInicio(base));
  const novos = { transactions: [...base.transactions, tx('n', 'out', 100, '2026-12-22')] };
  assert.deepEqual(limpo(t.desenhar({ ...recarga, ...novos })), antigo, 'lista nova não se junta ao cofrinho antigo');
  assert.equal(t.desenhar({ ...base, ...novos }), null);
  assert.deepEqual(limpo(t.desenhar({ ...recarga, ...novos })), limpo(t.daInicio({ ...base, ...novos })), 'a próxima recarga já parte do conjunto novo');
  assert.deepEqual(limpo(t.desenhar({ ...recarga, ...novos, carteiraId: 'q' })), limpo(t.daInicio({ ...base, ...novos, carteiraId: 'q' })), 'trocar de carteira refaz a conta');
  console.log('ok: recarga mantém o último conjunto completo');

  // 4. Falha de verdade.
  t.desenhar({ ...base, ...novos, semFonte: true });
  assert.equal(t.desenhar(recarga), null, 'depois da falha não sobra número antigo');
  console.log('ok: falha descarta o retrato');

  // 2. Conta, mês e linhas de outro dono.
  t = montar(); t.soltar(); t.desenhar(base);
  assert.equal(t.desenhar({ ...recarga, dono: 'outra' }), null, 'outra conta não vê o retrato');
  assert.equal(t.desenhar({ ...recarga, dono: undefined }), null, 'nem os dados de exemplo');
  assert.equal(t.desenhar({ ...recarga, hoje: '2027-01-01' }), null, 'nem o mês seguinte');
  for (const troca of [{ transactions: [tx('z', 'in', 1, '2026-12-01', { user_id: 'outra' })] }, { goals: [{ ...base.goals[0], user_id: 'demo' }] }]) {
    assert.equal(t.m.tirarRetrato({ ...base, ...troca, mes: '2026-12' }), null, 'linha de outro dono não vira retrato');
  }
  assert.ok(t.m.tirarRetrato({ ...base, mes: '2026-12', transactions: [tx('l', 'out', 1, '2026-12-01', { user_id: 'local' })] }), 'pendente do aparelho conta');
  assert.ok(!JSON.stringify(t.m.tirarRetrato({ ...base, mes: '2026-12' })).includes('2026-11-30'), 'o histórico não vai para o disco');
  console.log('ok: retrato é da conta e do mês');

  // 5. Abertura com rede lenta, do disco.
  await tick();
  const disco = t.disco;
  assert.equal(disco.size, 1, 'retrato guardado no aparelho');
  t = montar({ disco });
  const vazio = { ...recarga, transactions: [], creditCards: [], goals: [], sobraDoMes: null, principalId: null };
  t.desenhar(vazio); await tick();
  assert.equal(t.desenhar(vazio), null, 'espera saber se os valores estão ocultos');
  t.soltar(); await tick();
  assert.equal(t.desenhar({ ...vazio, carteiraConhecida: false }), null, 'espera saber a carteira escolhida');
  assert.deepEqual(limpo(t.desenhar(vazio)), antigo, 'Livre aparece antes de a rede responder');
  t = montar({ disco, sessao: { id: 'outra' } }); t.soltar();
  t.desenhar({ ...vazio, dono: 'outra' }); await tick();
  assert.equal(t.desenhar({ ...vazio, dono: 'outra' }), null, 'outra conta no mesmo aparelho não lê o retrato');
  // Rodada que fecha antes da leitura do disco: o disco chega tarde e não vale.
  t = montar({ disco: new Map(disco) }); t.desenhar(vazio); t.desenhar({ ...base, ...novos }); t.soltar(); await tick();
  assert.deepEqual(limpo(t.desenhar({ ...recarga, ...novos })), limpo(t.daInicio({ ...base, ...novos })), 'disco atrasado não substitui a rodada fechada');
  await t.esquecer();
  assert.equal(t.disco.size, 0, 'sair da conta apaga o retrato');
  console.log('ok: abertura usa o retrato do aparelho, isolado por conta');
})().catch((e) => { console.error(e); process.exitCode = 1; });
