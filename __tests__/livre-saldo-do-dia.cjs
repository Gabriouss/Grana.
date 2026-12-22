// Pedido do Gabriel, 08/12/2026 (ordem-livre-para-gastar.md):
// "Se coloco que gastei R$ 50, o saldo do dia não fica negativo, e deveria
// ficar negativo porque gastei além do que deveria num dia inteiro. [...]
// Precisa haver a possibilidade do saldo do dia ficar negativo e diminuir o
// gasto nos próximos dias."
// Regra: cota do dia fixa ao virar o dia (base da regra 20 sem as saídas de
// hoje ÷ dias restantes incluindo hoje); saldo de hoje = cota − saídas de hoje,
// sem piso; amanhã a base já vem sem o excesso. Executa os módulos reais (app,
// Granabô e snapshot do widget) e confere o fonte Kotlin do widget.
// Decisão do Gabriel, 08/12/2026 (ordem-livre-data-futura.md): saída com data
// futura lançada antes do dia dela "já foi descontada": no dia dela não entra
// em "saídas de hoje". Vale o `created_at` (dia em São Paulo).
// RAIZ_DO_MODULO=<pasta> roda contra outra cópia (prova vermelha na base).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const root = path.resolve(process.env.RAIZ_DO_MODULO || path.join(__dirname, '..'));
const cache = new Map();
function load(relative) {
  const file = path.resolve(root, relative);
  if (cache.has(file)) return cache.get(file).exports;
  const m = new Module(file, module); cache.set(file, m);
  m.require = id => {
    if (id.startsWith('.')) return load(path.resolve(path.dirname(file), id.endsWith('.ts') ? id : id + '.ts'));
    throw Error('Import inesperado: ' + id);
  };
  m._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, file);
  return m.exports;
}
const app = load('lib/safe-to-spend.ts');
const server = load('supabase/functions/_shared/caixa.ts');
const widget = load('lib/widgets-home-snapshot.ts');

let checagens = 0;
const igual = (a, b, msg) => { checagens++; assert.equal(a, b, msg); };
const centavos = (v) => Math.round(Number(v) * 100);
const dia = (iso) => new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)), 12);
const tx = (id, type, amount, occurred_on, extra = {}) => ({ id, type, amount, occurred_on, payment_method: 'pix', card_id: null, ...extra });

/* Exemplo ilustrativo da ordem (não é dado real): R$ 522 de base no começo de
   08/12, 24 dias (08 a 31) → cota R$ 21,75. */
const BASE = [tx('salario', 'in', 600, '2026-12-01'), tx('mercado', 'out', 78, '2026-12-03')];
const HOJE = '2026-12-08';

/** Mesma conta no app, no Granabô e no widget; devolve a do app. */
function conta(transacoes, metas = [], hojeISO = HOJE, contexto = {}) {
  const a = app.calcularSafeToSpend(transacoes, metas, dia(hojeISO), contexto);
  const b = server.calcularLivreParaGastar(transacoes, metas, hojeISO, contexto);
  checagens++; assert.deepEqual(a, b, `${hojeISO}: app e Granabô com o mesmo núcleo`);
  const w = widget.montarSnapshotWidgets({ userId: 'u', transactions: transacoes, goals: metas, bills: [], privacyHidden: false, hoje: dia(hojeISO), ...contexto }).safeToSpend;
  igual(w.dia, hojeISO, 'snapshot marca o dia da conta');
  igual(w.livrePorDia, a.livrePorDia, 'widget e Início: mesma cota');
  igual(w.saldoHoje, a.saldoHoje, 'widget e Início: mesmo saldo de hoje');
  igual(w.livreTotal, a.livreTotal, 'widget e Início: mesmo livre no total');
  igual(w.porDia.length, a.diasRestantes, 'uma linha por dia até o fim do mês');
  igual(w.porDia[0].dia, hojeISO, 'a primeira linha é hoje');
  igual(w.porDia[0].saldoHoje, a.saldoHoje, 'a linha de hoje repete o saldo de hoje');
  /* Virada do dia no widget: cada linha é a conta da Início naquele dia, com
     os mesmos lançamentos. */
  for (const linha of w.porDia) {
    const r = app.calcularSafeToSpend(transacoes, metas, dia(linha.dia), contexto);
    igual(linha.livrePorDia, r.livrePorDia, `${linha.dia}: cota do widget = Início`);
    igual(linha.saldoHoje, r.saldoHoje, `${linha.dia}: saldo do widget = Início`);
    igual(linha.diasRestantes, r.diasRestantes, `${linha.dia}: dias do widget = Início`);
  }
  igual(w.porDia[w.porDia.length - 1].dia.slice(0, 7), hojeISO.slice(0, 7), 'o widget não inventa dia de outro mês');
  return a;
}
const cota = (r) => centavos(r.livrePorDia);
const saldo = (r) => centavos(r.saldoHoje);

// 1. Sem gasto hoje: saldo = cota.
{
  const r = conta(BASE);
  igual(r.diasRestantes, 24, '1: 24 dias de 08 a 31/12');
  igual(cota(r), 2175, '1: 522 ÷ 24 = 21,75');
  igual(saldo(r), 2175, '1: sem gasto, saldo de hoje = cota');
  igual(centavos(r.saidasHoje), 0, '1: nenhuma saída hoje');
}
// 2. Gasto abaixo da cota: a cota não encolhe; o saldo cai o valor inteiro.
{
  const r = conta([...BASE, tx('cafe', 'out', 10, HOJE)]);
  igual(cota(r), 2175, '2: gasto de hoje não muda a cota');
  igual(saldo(r), 1175, '2: 21,75 − 10 = 11,75');
  igual(centavos(r.livreTotal), 51200, '2: livre no total já sem o gasto');
}
// 3. Gasto acima da cota: saldo negativo (o pedido do Gabriel).
{
  const r = conta([...BASE, tx('jantar', 'out', 50, HOJE)]);
  igual(cota(r), 2175, '3: cota continua 21,75');
  igual(saldo(r), -2825, '3: 21,75 − 50 = −28,25, sem piso');
  igual(r.semSaldo, false, '3: o mês ainda tem saldo');
}
// 4. Virada do dia: o excesso se espalha pelos dias restantes.
{
  const r = conta([...BASE, tx('jantar', 'out', 50, HOJE)], [], '2026-12-09');
  igual(r.diasRestantes, 23, '4: 23 dias de 09 a 31/12');
  igual(cota(r), 2052, '4: (522 − 50) ÷ 23 = 20,52');
  igual(saldo(r), 2052, '4: dia novo sem gasto, saldo = cota');
}
// 5. Entrada futura: conta desde o dia 1 (regra 20) e não mexe no saldo de hoje;
//    no dia em que chega, a cota não pula.
{
  const comEntrada = [...BASE, tx('freela', 'in', 240, '2026-12-20')];
  const r = conta(comEntrada);
  igual(cota(r), Math.round(76200 / 24), '5: (522 + 240) ÷ 24 já hoje');
  igual(saldo(r), cota(r), '5: entrada não é saída de hoje');
  const naVespera = conta(comEntrada, [], '2026-12-19');
  const noDia = conta(comEntrada, [], '2026-12-20');
  igual(cota(naVespera), Math.round(76200 / 13), '5: véspera, 13 dias');
  igual(cota(noDia), Math.round(76200 / 12), '5: no dia da entrada, só os dias mudam');
  const entradaHoje = conta([...BASE, tx('pix-recebido', 'in', 24, HOJE)]);
  igual(saldo(entradaHoje), Math.round(54600 / 24), '5: entrada com data de hoje soma na cota, não vira saída');
}
// 6. Crédito: compra no cartão não pesa hoje; pagar a fatura hoje pesa.
{
  const compra = tx('tenis', 'out', 100, HOJE, { payment_method: 'credit', card_id: 'c1' });
  const r = conta([...BASE, compra], [], HOJE, { cards: [{ id: 'c1', closing_day: 5 }], payments: [] });
  igual(saldo(r), 2175, '6: compra no crédito fora do saldo de hoje');
  const fatura = tx('fatura', 'out', 100, HOJE, { payment_method: 'pix', card_id: null });
  const pago = conta([...BASE, compra, fatura], [], HOJE, { cards: [{ id: 'c1', closing_day: 5 }], payments: [] });
  igual(cota(pago), 2175, '6: pagar fatura hoje não muda a cota');
  igual(saldo(pago), -7825, '6: fatura paga hoje é saída de hoje: 21,75 − 100');
}
// 7. Cofrinho: aporte líquido de hoje conta como saída de hoje quando o
//    servidor registra o dia (month_reserves["AAAA-MM-DD"]).
{
  const meta = (mes, diaHoje) => [{ id: 'g', title: 'Viagem', color: '#7BD8C0', current_amount: 300, target_amount: 1000,
    month_reserves: diaHoje === undefined ? { '2026-12': mes } : { '2026-12': mes, [HOJE]: diaHoje } }];
  const r = conta(BASE, meta(30, 30));
  igual(cota(r), 2175, '7: aporte de hoje não muda a cota');
  igual(saldo(r), -825, '7: 21,75 − 30 guardados hoje');
  igual(centavos(r.reservadoEmMetas), 3000, '7: a chave do dia não soma duas vezes no guardado do mês');
  igual(centavos(r.livreTotal), 49200, '7: livre no total sem o guardado');
  const resgate = conta(BASE, meta(20, -10));
  /* 22/12/2026 (Parte B com trava): chave negativa de cliente antigo vale zero.
     O resgate volta pela base: (522 − 20) ÷ 24, e não como receita de hoje. */
  igual(cota(resgate), Math.round(50200 / 24), '7: resgate de reserva antiga volta pela base');
  igual(saldo(resgate), cota(resgate), '7: e não vira receita de hoje');
  const misto = conta(BASE, [...meta(20, -10), ...meta(30, 30)]);
  igual(centavos(misto.saidasHoje), 3000, '7: chave negativa de uma meta não abate o aporte de outra');
  const semChave = conta(BASE, meta(30));
  igual(cota(semChave), 2050, '7: sem a chave do dia, o aporte fica na base (492 ÷ 24)');
  igual(saldo(semChave), 2050, '7: sem a chave do dia, nada vira saída de hoje');
}
// 8. Lançamento apagado ou editado: nada guardado, o número volta sozinho.
{
  const jantar = tx('jantar', 'out', 50, HOJE);
  igual(saldo(conta([...BASE, jantar])), -2825, '8: antes de apagar');
  igual(saldo(conta(BASE)), 2175, '8: apagado, saldo volta a 21,75');
  igual(saldo(conta([...BASE, { ...jantar, amount: 20 }])), 175, '8: editado para 20, saldo 1,75');
  igual(cota(conta(BASE, [], '2026-12-09')), Math.round(52200 / 23), '8: apagado, a cota de amanhã volta');
}
// 9. Piso só na base do mês: mês no vermelho com gasto hoje mostra o negativo.
{
  const r = conta([tx('salario', 'in', 100, '2026-12-01'), tx('aluguel', 'out', 150, '2026-12-03'), tx('pao', 'out', 10, HOJE)]);
  igual(cota(r), 0, '9: base negativa vira cota zero');
  igual(saldo(r), -1000, '9: saldo de hoje sem piso');
  igual(r.semSaldo, true, '9: o mês continua sem saldo');
}
// 10. Saída com data futura no mês, lançada hoje: desconta desde já (regra
//     20) e, no dia dela, já está na base: não vira saída daquele dia.
{
  const futura = [...BASE, tx('dentista', 'out', 24, '2026-12-15', { created_at: '2026-12-08T14:00:00.123456+00:00' })];
  igual(cota(conta(futura)), Math.round(49800 / 24), '10: hoje a base já sem os 24');
  const noDia = conta(futura, [], '2026-12-15');
  igual(cota(noDia), Math.round(49800 / 17), '10: no dia dela, a base continua sem os 24');
  igual(saldo(noDia), Math.round(49800 / 17), '10: e o saldo daquele dia não a desconta de novo');
}

// 12. Exemplo da ordem: aluguel de R$ 1.000 com data 20, lançado no dia 5.
//     No dia 20 o saldo de hoje é só a cota menos o gasto novo do dia.
const SALARIO = [tx('salario', 'in', 3000, '2026-12-01', { created_at: '2026-12-01T12:00:00Z' }), tx('mercado', 'out', 78, '2026-12-03', { created_at: '2026-12-03T20:00:00Z' })];
{
  const aluguel = tx('aluguel', 'out', 1000, '2026-12-20', { created_at: '2026-12-05T13:00:00.123456+00:00' });
  const cafe = tx('cafe', 'out', 30, '2026-12-20', { created_at: '2026-12-20T11:00:00.000Z' });
  const no5 = conta([...SALARIO, aluguel], [], '2026-12-05');
  igual(cota(no5), Math.round(192200 / 27), '12: no dia 5 a base já sem o aluguel (regra 20)');
  igual(saldo(no5), cota(no5), '12: no dia 5 o aluguel não é saída de hoje (data 20)');
  const no20 = conta([...SALARIO, aluguel], [], '2026-12-20');
  igual(no20.diasRestantes, 12, '12: 12 dias de 20 a 31/12');
  igual(cota(no20), Math.round(192200 / 12), '12: dia 20, cota sobre a base que já não tinha o aluguel');
  igual(saldo(no20), cota(no20), '12: dia 20 sem gasto novo, saldo = cota (aluguel não sai de novo)');
  igual(centavos(no20.saidasHoje), 0, '12: aluguel lançado no dia 5 fora das saídas de hoje');
  const comCafe = conta([...SALARIO, aluguel, cafe], [], '2026-12-20');
  igual(cota(comCafe), Math.round(192200 / 12), '12: café do dia não muda a cota');
  igual(saldo(comCafe), Math.round(192200 / 12 - 3000), '12: saldo = cota − só o gasto novo do dia');
  igual(centavos(comCafe.saidasHoje), 3000, '12: só o café é saída de hoje');
  /* O mesmo aluguel lançado no próprio dia 20: entra no saldo de hoje. */
  const lancadoNoDia = { ...aluguel, created_at: '2026-12-20T12:00:00.000000+00:00' };
  const mesmoDia = conta([...SALARIO, lancadoNoDia], [], '2026-12-20');
  igual(cota(mesmoDia), Math.round(292200 / 12), '12: lançado no dia 20, a cota do dia 20 ainda o tinha na base');
  igual(saldo(mesmoDia), Math.round(292200 / 12 - 100000), '12: lançado no dia 20, sai do saldo de hoje');
  /* Virada em São Paulo, não em UTC: 23h30 do dia 19 (02h30 UTC do dia 20)
     ainda é véspera; 00h00 do dia 20 (03h00 UTC) já é o dia. */
  const vespera = conta([...SALARIO, { ...aluguel, created_at: '2026-12-20T02:30:00+00:00' }], [], '2026-12-20');
  igual(saldo(vespera), Math.round(192200 / 12), '12: 23h30 de 19/12 em SP é véspera: já na base');
  const meiaNoite = conta([...SALARIO, { ...aluguel, created_at: '2026-12-20T03:00:00Z' }], [], '2026-12-20');
  igual(saldo(meiaNoite), Math.round(292200 / 12 - 100000), '12: 00h00 de 20/12 em SP já é o dia: entra');
  const comFusoLocal = conta([...SALARIO, { ...aluguel, created_at: '2026-12-19T22:00:00-03:00' }], [], '2026-12-20');
  igual(saldo(comFusoLocal), Math.round(192200 / 12), '12: horário com −03:00 lido no fuso certo');
}
// 13. Conta a pagar paga no dia do vencimento (pagar_conta grava a saída com
//     a data do pagamento e created_at = agora): entra no saldo de hoje.
{
  const luz = tx('luz', 'out', 120, HOJE, { created_at: '2026-12-08T15:42:10.551203+00:00' });
  const r = conta([...BASE, luz]);
  igual(cota(r), 2175, '13: pagar no vencimento não muda a cota');
  igual(saldo(r), 2175 - 12000, '13: conta paga hoje sai do saldo de hoje');
  /* Paga com antecedência (dia 5, data do pagamento dia 5): não é de hoje. */
  const antes = conta([...BASE, tx('luz', 'out', 120, '2026-12-05', { created_at: '2026-12-05T15:00:00Z' })]);
  igual(saldo(antes), Math.round(40200 / 24), '13: paga no dia 5, hoje só pesa na base');
}
// 14. Sem created_at legível (item otimista ou pendente): conta como de hoje.
{
  for (const created_at of [undefined, null, '', 'ontem']) {
    const r = conta([...BASE, tx('pao', 'out', 10, HOJE, { created_at })]);
    igual(saldo(r), 1175, `14: created_at ${JSON.stringify(created_at)} conta como lançado hoje`);
  }
  const { diaDeCriacaoEmSaoPaulo: diaSP } = load('supabase/functions/_shared/livre-para-gastar.ts');
  igual(diaSP('2026-12-05 01:00:00+00'), '2026-12-04', '14: formato texto do Postgres, offset curto');
  igual(diaSP('2026-12-05T13:00:00.123456+00:00'), '2026-12-05', '14: formato JSON do PostgREST');
  igual(diaSP('2026-12-05T13:00:00.000Z'), '2026-12-05', '14: toISOString do aparelho');
  igual(diaSP('2026-12-05T23:30:00-03:00'), '2026-12-05', '14: horário de São Paulo com offset');
  igual(diaSP('2026-01-01T02:59:59Z'), '2025-12-31', '14: virada de ano em SP');
  igual(diaSP('lixo'), null, '14: texto ilegível vira null');
}
// 15. Granabô busca o created_at que a regra usa.
{
  const fonte = fs.readFileSync(path.join(root, 'supabase/functions/assistente-financeiro/index.ts'), 'utf8');
  const sel = /\.from\('transactions'\)\s*\.select\('([^']*)'\)\s*\.eq\('user_id', userId\)\s*\.lte\('occurred_on', fimMes\)/.exec(fonte);
  checagens++; assert.ok(sel, '15: consulta do Livre no Granabô encontrada');
  checagens++; assert.match(sel[1], /\bcreated_at\b/, '15: Granabô traz created_at para o Livre');
}

// 11. Widget Kotlin: lê a linha do dia, não refaz conta, e usa o texto da Início.
{
  const dir = path.join(root, 'modules/grana-voice-widget/android/src/main/java/com/gabriouss/grana/voicewidget/');
  const provider = fs.readFileSync(dir + 'LivreParaGastarWidgetProvider.kt', 'utf8');
  const texto = fs.readFileSync(dir + 'WidgetText.kt', 'utf8');
  const store = fs.readFileSync(dir + 'WidgetSnapshotStore.kt', 'utf8');
  checagens++; assert.match(store, /livre\.optJSONArray\("porDia"\)/, 'o widget lê porDia do snapshot');
  checagens++; assert.match(store, /saldoHoje = numero\(d, "saldoHoje"\)/, 'o widget lê o saldo de cada dia');
  checagens++; assert.match(provider, /livre\?\.doDia\(WidgetText\.hojeISO\(\)\)/, 'o widget procura a linha de hoje');
  checagens++; assert.match(provider, /WidgetText\.saldoDoDia\(it\.saldoHoje, privado\)/, 'o widget mostra o saldo de hoje');
  checagens++; assert.match(provider, /livre\.porDia\.isNotEmpty\(\) && doDia == null/, 'mês novo sem linha pede para abrir o app');
  checagens++; assert.ok(!/livreTotal\s*\/\s*/.test(provider), 'o widget não divide nada sozinho');
  checagens++; assert.match(texto, /"\$\{saldo\(valor, privado\)\} acima da cota de hoje"/, 'texto do negativo');
  checagens++; assert.match(texto, /"\$\{saldo\(valor, privado\)\} livre hoje"/, 'texto do positivo');
  checagens++; assert.match(texto, /valor < -0\.004 -> "− \$\{dinheiro\(-valor\)\}"/, 'sinal tipográfico antes do R$, como formatBRLSaldo');
}

console.log(`livre-saldo-do-dia: ${checagens} checagens OK (núcleo, Granabô e widget, 15 cenários)`);
