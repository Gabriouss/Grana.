// Parte B do cofrinho, 22/12/2026: a chave do dia (AAAA-MM-DD) escrita pelo
// adaptador local tem de seguir a trava do servidor,
// greatest(0, reserva_dia + delta), e o Livre não pode tratar chave negativa
// como receita. Executa lib/cofrinho-origem.ts, o núcleo do Livre, o Granabô e
// o retrato do widget REAIS. Valores fictícios.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
function carregador(mutar = (_, s) => s) {
  const cache = new Map();
  return function load(relative) {
    const file = path.resolve(root, relative);
    if (cache.has(file)) return cache.get(file).exports;
    const m = new Module(file, module); cache.set(file, m);
    m.require = id => load(path.resolve(path.dirname(file), id.endsWith('.ts') ? id : id + '.ts'));
    const fonte = mutar(path.relative(root, file).replace(/\\/g, '/'), fs.readFileSync(file, 'utf8'));
    m._compile(ts.transpileModule(fonte, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, file);
    return m.exports;
  };
}
const MES = '2026-12', DIA = '2026-12-08', HOJE = new Date(2026, 11, 8, 12);

function conferir(load) {
  const cofre = load('lib/cofrinho-origem.ts');
  const app = load('lib/safe-to-spend.ts'), server = load('supabase/functions/_shared/caixa.ts');
  const widget = load('lib/widgets-home-snapshot.ts');
  const mover = (g, v, origem = 'mes', dia = DIA) => cofre.movimentarCofrinhoLocal(g, v, origem, MES, dia);
  const meta = (reservas = {}, atual = 300) => ({ id: 'g', title: 'Viagem', color: '#7BD8C0', current_amount: atual, target_amount: 1000, month_reserves: reservas });
  const tx = [{ id: 's', type: 'in', amount: 600, occurred_on: '2026-12-01', payment_method: 'pix', card_id: null }];
  const ctx = { cards: [], payments: [] };
  const livre = (metas, transacoes = tx) => {
    const a = app.calcularSafeToSpend(transacoes, metas, HOJE, ctx);
    assert.deepEqual(a, server.calcularLivreParaGastar(transacoes, metas, DIA, ctx), 'app e Granabô iguais');
    const w = widget.montarSnapshotWidgets({ userId: 'u', transactions: transacoes, goals: metas, bills: [], privacyHidden: false, hoje: HOJE, ...ctx }).safeToSpend;
    for (const k of ['livreTotal', 'livrePorDia']) { assert.equal(typeof w[k], 'number'); assert.equal(w[k], a[k], 'widget igual: ' + k); }
    return a;
  };

  // Aporte e resgate no mesmo dia: a chave zera e o Livre volta ao que era.
  const vazio = meta();
  const aportou = mover(vazio, 10);
  assert.deepEqual(aportou.month_reserves, { [MES]: 10, [DIA]: 10 });
  assert.equal(livre([aportou]).saidasHoje, 10);
  const voltou = mover(aportou, -10);
  assert.deepEqual(voltou.month_reserves, { [MES]: 0, [DIA]: 0 });
  assert.deepEqual(livre([voltou]), livre([vazio]));
  assert.deepEqual(vazio.month_reserves, {}, 'a meta original não muda');

  // Resgate de reserva do mês guardada em outro dia: sem chave negativa.
  const antiga = meta({ [MES]: 100 });
  const resgatou = mover(antiga, -40);
  assert.deepEqual(resgatou.month_reserves, { [MES]: 60, [DIA]: 0 });
  assert.equal(livre([resgatou]).saidasHoje, 0);
  // Misto: aporta 10 hoje e resgata 40; só o aporte de hoje some da chave.
  assert.deepEqual(mover(mover(antiga, 10), -40).month_reserves, { [MES]: 70, [DIA]: 0 });
  // Centavos sem resto de ponto flutuante.
  assert.equal(mover(mover(vazio, 0.1), 0.2).month_reserves[DIA], 0.3);

  // Dinheiro anterior ao mês não toca nas reservas; outro dia tem outra chave.
  assert.deepEqual(mover(antiga, 50, 'anterior').month_reserves, { [MES]: 100 });
  assert.deepEqual(mover(antiga, -50, 'anterior').month_reserves, { [MES]: 100 });
  assert.deepEqual(mover(aportou, 5, 'mes', '2026-12-09').month_reserves, { [MES]: 15, [DIA]: 10, '2026-12-09': 5 });

  // Chave negativa vinda de fora vale zero, inclusive com base zerada ou negativa.
  const negativa = meta({ [MES]: 60, [DIA]: -40 }), limpa = meta({ [MES]: 60, [DIA]: 0 });
  const saida = (v) => [...tx, { ...tx[0], id: 'o', type: 'out', amount: v, occurred_on: '2026-12-02' }];
  for (const t of [tx, saida(540), saida(900)]) assert.deepEqual(livre([negativa], t), livre([limpa], t));
  assert.equal(livre([negativa, { ...aportou, id: 'h' }]).saidasHoje, 10, 'não abate o aporte de outra meta');

  // Sem data informada, a chave é a de hoje, no mesmo formato que o Livre lê.
  assert.equal(cofre.diaDoCofrinho(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
  const agora = new Date(), padrao = cofre.movimentarCofrinhoLocal(vazio, 7, 'mes');
  assert.equal(app.calcularSafeToSpend([], [padrao], agora, ctx).saidasHoje, 7, 'o Livre de hoje enxerga o aporte de hoje');
}

conferir(carregador());
const mutacoes = [
  ['lib/cofrinho-origem.ts', 'reservas[dia] = Math.max(0, ', 'reservas[dia] = (0, '],
  ['supabase/functions/_shared/livre-para-gastar.ts', 's + Math.max(0, centavos(g.month_reserves', 's + (0, centavos(g.month_reserves'],
];
for (const [arquivo, de, para] of mutacoes) {
  let aplicou = 0;
  assert.throws(() => conferir(carregador((f, s) => {
    if (f !== arquivo) return s;
    aplicou += s.split(de).length - 1;
    return s.replace(de, () => para);
  })), { code: 'ERR_ASSERTION' }, 'mutação sobreviveu: ' + arquivo);
  assert.equal(aplicou, 1);
}
console.log('cofrinho-dia-local: ok (2 mutações reprovadas)');
