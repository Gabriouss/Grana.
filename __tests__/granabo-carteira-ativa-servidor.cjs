// Código real, banco/provedor simulados. Nenhuma chamada externa.
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const assert = require('node:assert/strict');
const P = '11111111-1111-4111-8111-111111111111';
const S = '22222222-2222-4222-8222-222222222222';
const A = '33333333-3333-4333-8333-333333333333';
const hoje = new Date().toISOString().slice(0, 10);
const db = {
  wallets: [{ id: P, name: 'Principal', is_default: true }, { id: S, name: 'Reserva', is_default: false }],
  credit_cards: [{ id: 'cp', name: 'Cartão Principal', wallet_id: null, closing_day: 15, due_day: 22, limit_amount: 1000 },
    { id: 'cs', name: 'Cartão Reserva', wallet_id: S, closing_day: 15, due_day: 22, limit_amount: 2000 }],
  transactions: [], bills: [], goals: [], credit_card_invoices: [], sobra_do_mes: [], budgets: [], assistant_memory: [],
};
let handler, quotas = 0, chamadas = 0, prompts = [], resposta = 'Resposta segura.', falharTabela;
const escritos = [];
let fila = [];
// Colunas reais de produção (information_schema, leitura em 22/12/2026). Coluna
// inexistente devolve 42703 como o PostgREST: budgets NÃO tem id (F1 do Auditor).
const SCHEMA = {
  budgets: 'user_id,category,amount,color,updated_at',
  sobra_do_mes: 'user_id,mes,valor,confirmado_em,transaction_id,convertida',
  assistant_memory: 'id,user_id,tipo,chave,valor,usos,criado_em,atualizado_em',
  wallets: 'id,user_id,name,initial_balance,color,icon,is_default,created_at',
  goals: 'id,user_id,title,target_amount,current_amount,color,icon,deadline,created_at,wallet_id,month_reserves',
  credit_card_invoices: 'id,user_id,card_id,year,month,amount,paid_on,wallet_id,paid_transaction_id,created_at,extra_transaction_ids',
};
class Query {
  constructor(table) { this.table = table; this.filters = []; }
  validar(colunas) {
    const reais = SCHEMA[this.table]?.split(',');
    if (!reais) return;
    for (const c of String(colunas).split(',').map((x) => x.trim())) {
      if (c && c !== '*' && !c.includes('(') && !reais.includes(c)) this.erro = { code: '42703', message: `column ${this.table}.${c} does not exist` };
    }
  }
  like(k, v) { this.filters.push((r) => String(r[k]).startsWith(v.replace(/%$/, ''))); return this; }
  select(colunas = '*') { this.colunas = colunas; this.validar(colunas); return this; }
  eq(k, v) { this.filters.push((r) => r[k] === v); return this; }
  neq(k, v) { this.filters.push((r) => r[k] !== v); return this; }
  gte(k, v) { this.filters.push((r) => r[k] >= v); return this; }
  lte(k, v) { this.filters.push((r) => r[k] <= v); return this; }
  gt(k, v) { this.filters.push((r) => r[k] > v); return this; }
  in(k, v) { this.filters.push((r) => v.includes(r[k])); return this; }
  is(k, v) { this.filters.push((r) => (r[k] ?? null) === v); return this; }
  ilike(k, v) { this.filters.push((r) => String(r[k]).toLowerCase().includes(v.replaceAll('%', '').toLowerCase())); return this; }
  or(condicao) {
    assert.ok(this.colunas || this.remover, 'PostgREST exige select/delete antes de or');
    if (condicao?.startsWith('chave.')) {
      const partes = condicao.split(',').map((c) => {
        const nega = c.startsWith('chave.not.like.');
        return { nega, p: c.slice(nega ? 'chave.not.like.'.length : 'chave.like.'.length).replace(/\*$/, '') };
      });
      this.filters.push((r) => partes.some(({ nega, p }) => String(r.chave).startsWith(p) !== nega));
    }
    return this;
  }
  order(coluna) { this.validar(coluna); return this; }
  limit(n) { this.limite = n; return this; }
  range(de, ate) { this.intervalo = [de, ate]; return this; }
  maybeSingle() { this.single = true; return this; }
  delete() { this.remover = true; return this; }
  insert() { return Promise.resolve({ data: null, error: null }); }
  then(ok, falha) {
    if (this.erro) return Promise.resolve({ data: null, error: this.erro }).then(ok, falha);
    if (this.table === falharTabela) return Promise.resolve({ data: null, error: { code: 'falha' } }).then(ok, falha);
    let rows = (db[this.table] ?? []).map((r) => ({ user_id: 'u', ...r })).filter((r) => this.filters.every((f) => f(r)));
    if (this.remover) db[this.table] = db[this.table].filter((r) => !rows.some((x) => x.chave === r.chave));
    if (this.intervalo) rows = rows.slice(this.intervalo[0], this.intervalo[1] + 1);
    if (this.limite !== undefined) rows = rows.slice(0, this.limite);
    if (this.colunas && this.colunas !== '*') rows = rows.map((r) => Object.fromEntries(this.colunas.split(',').map((k) => k.trim()).map((k) => [k, r[k]])));
    return Promise.resolve({ data: this.single ? rows[0] ?? null : rows, error: null }).then(ok, falha);
  }
}
const client = {
  auth: { getUser: async () => ({ data: { user: { id: 'u' } }, error: null }) },
  from: (t) => new Query(t),
  rpc: async (nome, args) => {
    if (nome === 'tem_direito_acesso') return { data: true, error: null };
    if (nome === 'consumir_cota_ia') { quotas++; return { data: [{ permitido: true }], error: null }; }
    if (nome === 'buscar_exemplos_similares') return { data: db.assistant_memory.filter((r) => r.tipo === 'exemplo'), error: null };
    if (nome === 'registrar_memoria_assistente') {
      const row = db.assistant_memory.find((r) => r.chave === args.p_chave);
      if (row) row.valor = args.p_valor;
      else db.assistant_memory.push({ user_id: args.p_user_id, tipo: args.p_tipo, chave: args.p_chave, valor: args.p_valor });
    }
    if (nome === 'registrar_operacao_voz') { escritos.push(args.p_payload); return { data: { status: 'committed' }, error: null }; }
    return { data: null, error: null };
  },
};
const modules = new Map();
function load(file) {
  if (modules.has(file)) return modules.get(file).exports;
  const m = new Module(file, module); modules.set(file, m);
  m.require = (name) => {
    if (name.startsWith('npm:') && name.endsWith('/cors')) return { corsHeaders: {} };
    if (name.startsWith('npm:')) return { createClient: () => client };
    if (name.endsWith('/seguranca.ts')) return { criarRateLimiter: () => () => false,
      fetchComTimeout: async (_, init) => { chamadas++; prompts.push(JSON.parse(init.body)); return Response.json({ choices: [{ message: fila.shift() ?? { content: resposta } }] }); } };
    return load(path.resolve(path.dirname(file), name));
  };
  let source = fs.readFileSync(file, 'utf8');
  if (file.endsWith(path.join('assistente-financeiro', 'index.ts'))) source += '\nexport { executarFerramenta };';
  m._compile(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, file);
  return m.exports;
}
global.Deno = { env: { get: () => 'test' }, serve: (fn) => { handler = fn; } };
const dir = path.resolve(__dirname, '../supabase/functions/assistente-financeiro');
const { executarFerramenta } = load(path.join(dir, 'index.ts'));
const { normalizarCarteira, resolverEscopo, pertenceACarteira, bancoDaCarteira, memoriaDaCarteira, incluiSobra } = load(path.join(dir, 'carteira.ts'));
async function ask(carteira, historico = [], mensagem = 'Mostre os dados.') {
  return handler(new Request('http://local', { method: 'POST', headers: { Authorization: 'Bearer test' },
    body: JSON.stringify({ mensagem, historico, ...(carteira === undefined ? {} : { carteira_id: carteira }) }) }));
}
(async () => {
  for (const entrada of [undefined, null, 'total']) assert.equal(normalizarCarteira(entrada), 'total');
  for (const invalido of ['', 1, {}, [], 'nao-uuid']) assert.throws(() => normalizarCarteira(invalido));
  for (const invalido of ['', 1, {}, 'nao-uuid', A]) {
    const antes = [quotas, chamadas]; assert.equal((await ask(invalido)).status, 400); assert.deepEqual([quotas, chamadas], antes);
  }
  db.wallets.push({ id: A, name: 'Outra pessoa', user_id: 'outro', is_default: true });
  assert.equal((await ask(A)).status, 400);
  db.wallets.pop();
  falharTabela = 'wallets'; const antes = quotas;
  assert.equal((await ask(S)).status, 400); assert.equal(quotas, antes); falharTabela = undefined;
  const principal = await resolverEscopo(client, 'u', P), secundaria = await resolverEscopo(client, 'u', S);
  const total = await resolverEscopo(client, 'u', null);
  const tx = [
    { id: '1', wallet_id: P, card_id: 'cs' }, { id: '2', wallet_id: S, card_id: 'cp' },
    { id: '3', wallet_id: S, card_id: 'excluido' }, { id: '4', wallet_id: null, card_id: null },
  ];
  assert.deepEqual(tx.filter((t) => pertenceACarteira(t, secundaria)).map((t) => t.id), ['1', '3']);
  assert.deepEqual(tx.filter((t) => pertenceACarteira(t, principal)).map((t) => t.id), ['2', '4']);
  assert.equal(pertenceACarteira(tx[3], { ...principal, principalId: null }), false);
  assert.deepEqual([incluiSobra(total), incluiSobra(principal), incluiSobra(secundaria)], [true, true, false]);
  // Mais de 1000 linhas fora do recorte antes da primeira linha dele.
  db.transactions = [...Array.from({ length: 1001 }, (_, i) => ({ id: `p${i}`, wallet_id: P, amount: 1 })),
    ...tx.map((t) => ({ ...t, amount: 3 }))];
  const scoped = bancoDaCarteira(client, 'u', secundaria);
  const linhas = await scoped.from('transactions').select('amount').eq('user_id', 'u').limit(1);
  assert.equal(linhas.data.length, 1); assert.equal(linhas.data[0].id, '1');
  assert.equal((await bancoDaCarteira(client, 'u', total).from('transactions').select('amount')).data.length, 1005);
  assert.equal((await scoped.from('transactions').select('amount').range(1, 1)).data[0].id, '3');
  // Cada fonte é filtrada antes de entrar em qualquer agregação.
  db.goals = [{ id: 'gp', wallet_id: null, title: 'Segredo Principal', current_amount: 990099, target_amount: 990099 },
    { id: 'gs', wallet_id: S, title: 'Meta Reserva', current_amount: 2, target_amount: 20 }];
  db.bills = [{ id: 'bp', wallet_id: null, description: 'Segredo Principal', amount: 990099, due_date: hoje, recurring: true, status: 'due' },
    { id: 'bs', wallet_id: S, description: 'Conta Reserva', amount: 2, due_date: hoje, recurring: true, status: 'due' }];
  db.transactions = tx.map((t) => ({ ...t, description: t.id === '2' ? 'Segredo Principal' : 'Compra Reserva',
    amount: t.id === '2' ? 990099 : 3, type: 'out', category: 'Alimentação', occurred_on: hoje,
    created_at: hoje + 'T12:00:00Z', payment_method: t.card_id ? 'credit' : 'pix', installment_total: 2, installment_current: 1, recurring: false }));
  const passado = new Date(); passado.setMonth(passado.getMonth() - 1, 15);
  const dataPassada = passado.toISOString().slice(0, 10);
  db.transactions.push(...db.transactions.map((t) => ({ ...t, id: 'antigo-' + t.id, occurred_on: dataPassada, created_at: dataPassada + 'T12:00:00Z' })));
  db.credit_card_invoices = [{ id: 'ip', card_id: 'cp', year: Number(hoje.slice(0, 4)), month: Number(hoje.slice(5, 7)), amount: 990099, paid_on: hoje },
    { id: 'is', card_id: 'cs', year: Number(hoje.slice(0, 4)), month: Number(hoje.slice(5, 7)), amount: 2, paid_on: hoje }];
  db.sobra_do_mes = [{ mes: hoje.slice(0, 7), valor: 990099 }];
  assert.equal((await scoped.from('sobra_do_mes').select('valor').maybeSingle()).data, null);
  assert.equal((await bancoDaCarteira(client, 'u', principal).from('sobra_do_mes').select('valor').maybeSingle()).data.valor, 990099);
  const ferramentas = ['livreParaGastar', 'resumoMes', 'gastoPorCategoria', 'consultarLancamentos', 'boletosAVencer',
    'resumoCredito', 'resumoMetas', 'comprometimentoFuturo', 'alertaDeLimiteCartao', 'perfilFinanceiro', 'resumoScoreERitmo', 'retrospectivaDoMes'];
  for (const nome of ferramentas) {
    const texto = await executarFerramenta(nome, {}, scoped, { id: 'u', user_metadata: { diagnostico: { arquetipoId: 'resgate' } } }, secundaria).catch((e) => { e.message = nome + ': ' + e.message; throw e; });
    assert.equal(typeof texto, 'string', nome);
    assert.doesNotMatch(texto, /990[.,]?099|Segredo Principal|Cartão Principal/, nome);
    if (nome === 'perfilFinanceiro') assert.match(texto, /diagnóstico global/);
    if (nome === 'resumoScoreERitmo') assert.match(texto, /não é o score global persistido/);
  }
  await executarFerramenta('criarLancamento', { texto: 'mercado 20 reais no pix' }, memoriaDaCarteira(client, secundaria), { id: 'u' }, secundaria);
  assert.equal(escritos.at(-1).wallet_id, S);
  const n = escritos.length;
  await executarFerramenta('criarLancamento', { texto: 'mercado 20 reais no crédito Cartão Principal' }, memoriaDaCarteira(client, secundaria), { id: 'u' }, secundaria);
  assert.equal(escritos.length, n);
  const memoriaS = memoriaDaCarteira(client, secundaria), memoriaP = memoriaDaCarteira(client, principal);
  for (const [tipo, chave] of [['fato', 'salario'], ['vocabulario', 'carteira:viagem'], ['exemplo', 'quanto tenho']]) {
    await memoriaS.rpc('registrar_memoria_assistente', { p_user_id: 'u', p_tipo: tipo, p_chave: chave, p_valor: 'somente reserva' });
  }
  assert.equal((await memoriaP.from('assistant_memory').select('chave,valor')).data.length, 0);
  assert.equal((await memoriaS.from('assistant_memory').select('chave,valor')).data.length, 3);
  assert.equal((await memoriaP.rpc('buscar_exemplos_similares', {})).data.length, 0);
  const contaminado = [{ papel: 'usuario', texto: 'Meu saldo é 990099' }, { papel: 'assistente', texto: 'Saldo 990099' }];
  for (const carteira of [undefined, null, 'total', S]) {
    assert.equal((await ask(carteira, contaminado)).status, 200);
    assert.equal(prompts.at(-1).messages.some((m) => m.content.includes('990099')), false);
  }
  resposta = 'Resposta da Reserva.';
  const res = await ask(S, [], 'Primeira pergunta'); const corpo = await res.json();
  const h = [{ papel: 'usuario', texto: 'Primeira pergunta' }, { papel: 'assistente', texto: corpo.resposta }];
  await ask(P, h, 'E agora?'); assert.equal(prompts.at(-1).messages.some((m) => m.content === 'Primeira pergunta'), false);
  await ask(S, h, 'E agora?'); assert.equal(prompts.at(-1).messages.some((m) => m.content === 'Primeira pergunta'), true);
  const tool = (args) => ({ role: 'assistant', content: null, tool_calls: [{ id: 'x', function: {
    name: 'consultarLancamentos', arguments: JSON.stringify({ operacao: 'contar', ...args }),
  } }] });
  fila = [tool({ carteira: 'Reserva' }), { content: 'Consultei os dados.' }];
  const explicita = await (await ask(P, [], 'Quantos registros na carteira Reserva?')).json();
  assert.match(explicita.resposta, /Carteira: Reserva/);
  assert.match(prompts.at(-1).messages.find((m) => m.role === 'tool').content, /Carteira: Reserva/);
  fila = [];
  const antesNomeInvalido = quotas;
  assert.equal((await ask(S, [], 'Consulte a carteira Inexistente')).status, 400);
  assert.equal(quotas, antesNomeInvalido);
  db.wallets.push({ id: A, name: 'Reserva', is_default: false });
  assert.equal((await ask(P, [], 'Consulte a carteira Reserva')).status, 400);
  db.wallets.pop();
  db.assistant_memory.push({ user_id: 'u', tipo: 'fato', chave: 'v3:' + S + ':fraude',
    valor: JSON.stringify({ versao: 3, escopo: P, conteudo: 'nao confiar' }) });
  assert.equal((await memoriaS.from('assistant_memory').select('chave,valor').eq('chave', 'fraude')).data.length, 0);
  // F1: retrospectiva lê budgets (chave real user_id+category) em todos os escopos,
  // inclusive no Total, que é o caminho do APK 1.10.12 sem carteira_id.
  db.budgets = [{ category: 'Alimentação', amount: 50, color: '#000000' }];
  for (const esc of [total, principal, secundaria]) {
    const texto = await executarFerramenta('retrospectivaDoMes', {}, bancoDaCarteira(client, 'u', esc), { id: 'u' }, esc);
    assert.equal(typeof texto, 'string');
  }
  const orcamentos = await bancoDaCarteira(client, 'u', total).from('budgets').select('category, amount');
  assert.equal(orcamentos.error, null); assert.equal(orcamentos.data.length, 1);
  assert.equal((await bancoDaCarteira(client, 'u', secundaria).from('budgets').select('category, amount')).data.length, 0);

  // F4: saldo do resumoMes igual à v62 e à Início nos dois estados da sobra.
  const mes = hoje.slice(0, 7);
  const saldoDe = (t) => t.match(/Saldo: R\$ ([\d.]+,\d{2})/)[1];
  const resumo = (esc) => executarFerramenta('resumoMes', {}, bancoDaCarteira(client, 'u', esc), { id: 'u' }, esc);
  const base = [
    { id: 'r1', wallet_id: P, card_id: null, type: 'in', amount: 1000, category: 'Salário', occurred_on: hoje, payment_method: 'pix' },
    { id: 'r2', wallet_id: P, card_id: null, type: 'out', amount: 200, category: 'Alimentação', occurred_on: hoje, payment_method: 'pix' },
    { id: 'r3', wallet_id: S, card_id: null, type: 'in', amount: 40, category: 'Outros', occurred_on: hoje, payment_method: 'pix' },
  ];
  // Estado 1 (produção desde 21/11): sobra virou lançamento, linha convertida com valor 0.
  db.transactions = [...base, { id: 'sobra', wallet_id: P, card_id: null, type: 'in', amount: 167.86, category: 'Sobra do mês', occurred_on: mes + '-01', payment_method: 'pix' }];
  db.sobra_do_mes = [{ mes, valor: 0, convertida: true, transaction_id: 'sobra' }];
  assert.equal(saldoDe(await resumo(total)), '1.007,86');
  assert.equal(saldoDe(await resumo(principal)), '967,86');
  assert.equal(saldoDe(await resumo(secundaria)), '40,00');
  // Estado 2 (linha legada só confirmada, sem lançamento): entra uma vez por fora, como sobraParaOLivre.
  db.transactions = base;
  db.sobra_do_mes = [{ mes, valor: 167.86, convertida: false, transaction_id: null }];
  assert.equal(saldoDe(await resumo(total)), '1.007,86');
  assert.equal(saldoDe(await resumo(principal)), '967,86');
  assert.equal(saldoDe(await resumo(secundaria)), '40,00');

  // F3: memória legada (sem escopo) aparece no Total e some nas carteiras específicas.
  db.assistant_memory = [
    { user_id: 'u', tipo: 'exemplo', chave: 'quanto gastei com mercado', valor: JSON.stringify({ versao: 2, plano: [] }) },
    { user_id: 'u', tipo: 'fato', chave: 'salario', valor: 'recebe dia 5' },
    { user_id: 'u', tipo: 'fato', chave: '__conversa', valor: JSON.stringify({ versao: 2 }) },
    { user_id: 'u', tipo: 'vocabulario', chave: 'categoria:mercadinho', valor: 'Alimentação' },
  ];
  const memT = memoriaDaCarteira(client, total);
  const visiveisT = (await memT.from('assistant_memory').select('chave,valor')).data.map((r) => r.chave).sort();
  assert.deepEqual(visiveisT, ['categoria:mercadinho', 'quanto gastei com mercado', 'salario']);
  for (const esc of [principal, secundaria]) {
    const m = memoriaDaCarteira(client, esc);
    assert.deepEqual((await m.from('assistant_memory').select('chave,valor')).data, []);
    // O vocabulário de categoria segue global (paridade com a voz).
    assert.deepEqual((await m.from('assistant_memory').select('chave,valor').eq('tipo', 'vocabulario')).data.map((r) => r.chave), ['categoria:mercadinho']);
    assert.equal((await m.from('assistant_memory').select('valor').eq('tipo', 'fato').eq('chave', 'salario').maybeSingle()).data, null);
    assert.equal((await m.rpc('buscar_exemplos_similares', { p_user_id: 'u', p_pergunta: 'quanto gastei com mercado' })).data.length, 0);
  }
  assert.equal((await memT.from('assistant_memory').select('valor').eq('tipo', 'fato').eq('chave', 'salario').maybeSingle()).data.valor, 'recebe dia 5');
  assert.equal((await memT.from('assistant_memory').select('valor').eq('tipo', 'fato').eq('chave', '__conversa').maybeSingle()).data, null);
  assert.equal((await memT.rpc('buscar_exemplos_similares', { p_user_id: 'u', p_pergunta: 'quanto gastei com mercado' })).data.length, 1);
  // Gravação nova no Total vai com escopo e passa a valer sobre a legada.
  await memT.rpc('registrar_memoria_assistente', { p_user_id: 'u', p_tipo: 'fato', p_chave: 'salario', p_valor: 'recebe dia 10' });
  assert.equal((await memT.from('assistant_memory').select('valor').eq('tipo', 'fato').eq('chave', 'salario').maybeSingle()).data.valor, 'recebe dia 10');
  assert.equal((await memT.from('assistant_memory').select('chave,valor').eq('tipo', 'fato')).data.filter((r) => r.chave === 'salario').length, 1);
  assert.equal((await memoriaDaCarteira(client, secundaria).from('assistant_memory').select('chave,valor').eq('tipo', 'fato')).data.length, 0);
  console.log('OK F1 budgets real, F4 sobra nos dois estados, F3 legado só no Total.');
  console.log('OK contrato, posse antes da cota, erro de banco, paridade cartão/legado, 13 ferramentas, sobra, >1000, limites após filtro, memória e histórico por escopo.');
})().catch((e) => { console.error(e); process.exitCode = 1; });
