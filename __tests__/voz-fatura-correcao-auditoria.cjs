/*
 * Regressão permanente dos achados P1/P2 de fala do Auditor Grana sobre o patch
 * Pixel 8 na play-store (parecer de 06/12/2026, commits deb3255f + 492ca764).
 * Paridade app x widget em todos os casos (regra 13): as duas origens chamam o
 * mesmo `executarTarefa`, só muda `source`.
 *
 *   1. P1 voz-fatura: saldo restante ("faltam 200 reais") não vira valor pago;
 *      duas quantias soltas vão para conferência sem gravar.
 *   2. P1 voz-fatura: "de novembro do ano passado" resolve o ano dito; ano fora
 *      do período não tem ciclo seguro e vai para conferência.
 *   3. P1 widget-voz-task: "não me reembolsou/estornou" e "não reembolsei/estornei"
 *      no Pix não gravam nada; pedem a direção.
 *   4. P2 widget-voz-task: "fatura da internet" (conta de serviço) volta ao fluxo
 *      normal de despesa; fatura de cartão segue na rota de fatura.
 *   5. P2 widget-voz-task: RPC aceita e bandeja falhou deixa recibo guardado na
 *      tela e o widget em atenção (fatura e lançamento comum).
 *
 *   node __tests__/voz-fatura-correcao-auditoria.cjs
 *
 * Módulos REAIS (voz.ts, voz-fatura.ts, voz-confiabilidade.ts, heuristics.ts,
 * widget-voz-task.ts) pelo harness de `voz-transcricao-sem-relacao.cjs`; dublês
 * só nas bordas (rede, disco, notificação, banco).
 */
require('./helpers/falha-com-duble-incompleto.cjs');
const assert = require('node:assert/strict');
const test = require('node:test');
const { rodar } = require('./voz-transcricao-sem-relacao.cjs');

const CARTEIRA_UNICA = [{ id: 'w', name: 'Pessoal', is_default: true }];
const CARTOES = [
  { id: 'nu', name: 'Nubank', bank: 'nubank', wallet_id: 'w', color: '#662255' },
  { id: 'c250', name: 'C250', bank: 'C250', wallet_id: 'w', color: '#667755' },
];
const CAPTURA = { dataCaptura: '2026-12-06' };

async function executar(source, fala, extra = {}) {
  const { e, desfecho } = await rodar(source, (x) => ({
    servidor: x.servidorDiz(fala), carteiras: CARTEIRA_UNICA, cartoes: CARTOES, reserva: true, ...extra,
  }), CAPTURA);
  return { e, desfecho };
}

function visto({ e, desfecho }) {
  return JSON.parse(JSON.stringify({
    salvos: e.salvos,
    falhas: e.falhas,
    // O requestId difere por origem (r-app / r-widget); o resto do recibo precisa ser igual.
    recibos: e.recibos.map((r) => (typeof r === 'object' ? { ...r, id: '<requestId>' } : r)),
    revisoes: e.revisoes.map(({ titulo, transcricao, rascunho }) => ({ titulo, transcricao, rascunho })),
    guardada: desfecho.guardada,
  }));
}

/** Roda nas duas origens, exige paridade e devolve o resultado do widget (e o do app). */
async function nasDuasOrigens(fala, extra) {
  const app = await executar('app', fala, extra);
  const widget = await executar('widget', fala, extra);
  assert.deepEqual(visto(app), visto(widget), `paridade app x widget em: ${fala}`);
  return { app, widget };
}

test('1. P1 saldo restante e duas quantias não viram valor pago da fatura', async () => {
  for (const fala of [
    'paguei 150 da fatura do Nubank no pix, faltam 200 reais',
    'paguei 150 reais da fatura do Nubank no pix, faltam 200',
    'paguei 150 reais da fatura do Nubank no pix e ainda resta 200 reais',
    'paguei 150 reais da fatura do Nubank no pix, sobrou 200 reais',
    'paguei 150 reais e 200 da fatura do Nubank via pix',
  ]) {
    const { widget } = await nasDuasOrigens(fala);
    assert.equal(widget.e.salvos.length, 0, `não grava: ${fala}`);
    assert.deepEqual(widget.e.falhas, ['fatura_conferir'], `vai para conferência: ${fala}`);
  }
  // Controle: uma quantia só continua gravando o valor pago.
  const { widget } = await nasDuasOrigens('Paguei parcialmente 150 reais da fatura do Nubank no pix outros');
  assert.equal(widget.e.salvos.length, 1);
  assert.equal(widget.e.salvos[0].kind, 'invoice_payment');
  assert.equal(widget.e.salvos[0].amount, 150);
});

test('2. P1 ano dito junto do mês decide o ciclo; ano solto vai para conferência', async () => {
  for (const [fala, year, month] of [
    ['paguei 150 reais da fatura do Nubank de novembro do ano passado no pix', 2025, 10],
    ['paguei 150 reais da fatura do Nubank de novembro deste ano no pix', 2026, 10],
    ['paguei 150 reais da fatura do Nubank de novembro de 2025 no pix', 2025, 10],
    ['paguei 150 reais da fatura do Nubank de dezembro no pix', 2026, 11],
  ]) {
    const { widget } = await nasDuasOrigens(fala);
    assert.equal(widget.e.salvos.length, 1, `grava: ${fala}`);
    assert.equal(widget.e.salvos[0].kind, 'invoice_payment');
    assert.deepEqual([widget.e.salvos[0].year, widget.e.salvos[0].month], [year, month], `ciclo de: ${fala}`);
  }
  for (const fala of [
    'ano passado paguei 150 reais da fatura do Nubank de novembro no pix',
    'paguei 150 reais da fatura do Nubank do ano passado no pix',
  ]) {
    const { widget } = await nasDuasOrigens(fala);
    assert.equal(widget.e.salvos.length, 0, `não grava: ${fala}`);
    assert.deepEqual(widget.e.falhas, ['fatura_conferir']);
  }
});

test('3. P1 negação de reembolso e estorno no Pix não grava nada', async () => {
  for (const fala of [
    'não me reembolsou 40 reais da compra no pix outros',
    'não me estornou 40 reais da compra no pix outros',
    'não reembolsei 40 reais da compra no pix outros',
    'não estornei 40 reais da compra no pix outros',
  ]) {
    const { app, widget } = await nasDuasOrigens(fala);
    for (const lado of [app, widget]) {
      assert.equal(lado.e.salvos.length, 0, `não grava: ${fala}`);
      assert.equal(lado.e.revisoes[0]?.titulo, 'Confirme se o Pix entrou ou saiu', `pede a direção: ${fala}`);
      assert.equal(lado.e.revisoes[0]?.rascunho.tipo, undefined);
    }
  }
  // Controles: a afirmação continua decidindo a direção.
  const recebido = await nasDuasOrigens('a papelaria me reembolsou 40 reais no pix outros');
  assert.equal(recebido.widget.e.salvos[0]?.type, 'in');
  const enviado = await nasDuasOrigens('enviei devolução de 40 reais pra papelaria no pix outros');
  assert.equal(enviado.widget.e.salvos[0]?.type, 'out');
});

test('4. P2 fatura de serviço segue o fluxo normal de despesa; fatura de cartão segue na rota de fatura', async () => {
  for (const fala of [
    'paguei 100 reais da fatura da internet no pix outros',
    'paguei 100 reais da fatura da Escola no pix outros',
  ]) {
    const { widget } = await nasDuasOrigens(fala);
    assert.deepEqual(widget.e.falhas, [], `não vai à conferência de cartão: ${fala}`);
    assert.equal(widget.e.salvos.length, 1, `grava a despesa: ${fala}`);
    assert.equal(widget.e.salvos[0].kind, 'transaction');
    assert.equal(widget.e.salvos[0].type, 'out');
    assert.equal(widget.e.salvos[0].amount, 100);
    assert.equal(widget.e.salvos[0].payment_method, 'pix');
  }
  const cartao = await nasDuasOrigens('paguei 150 reais da fatura do Nubank no pix');
  assert.equal(cartao.widget.e.salvos[0]?.kind, 'invoice_payment');
  for (const fala of [
    'Paguei parcialmente 150 reais da fatura no pix outros',
    'paguei 150 reais da fatura do cartão no pix',
    'paguei 150 reais da fatura de novembro no pix',
  ]) {
    const { widget } = await nasDuasOrigens(fala);
    assert.equal(widget.e.salvos.length, 0, `fatura sem dono fica na rota de cartão: ${fala}`);
    assert.deepEqual(widget.e.falhas, ['fatura_conferir']);
  }
});

test('5. P2 RPC aceita e bandeja falhou: recibo guardado na tela e widget em atenção', async () => {
  const fatura = await nasDuasOrigens('Paguei 150 reais da fatura do Nubank no Pix', { falhaSucesso: true });
  for (const [origem, lado] of [['app', fatura.app], ['widget', fatura.widget]]) {
    assert.equal(lado.e.salvos.length, 1, `${origem}: a RPC foi chamada uma vez`);
    const recibo = lado.e.recibos.find((r) => typeof r === 'object');
    assert.ok(recibo, `${origem}: há recibo persistente`);
    assert.equal(recibo.tipo, 'sucesso');
    assert.equal(recibo.id, 'r-' + origem);
    assert.equal(recibo.dono, 'u1');
    assert.match(recibo.titulo, /^Pagamento da fatura Nubank · R\$\s150,00$/);
    assert.equal('operationId' in recibo, false, `${origem}: recibo da fatura sem Desfazer genérico`);
  }
  assert.equal(fatura.widget.e.estados.at(-1), 'atencao', 'widget não volta ao repouso calado');

  const comum = await nasDuasOrigens('recebi devolução de 40 reais da compra no pix outros', { falhaSucesso: true });
  const recibo = comum.widget.e.recibos.find((r) => typeof r === 'object');
  assert.equal(comum.widget.e.salvos.length, 1);
  assert.equal(recibo?.tipo, 'sucesso');
  assert.equal(recibo?.operationId, 'op', 'lançamento comum mantém o Desfazer no recibo guardado');
  assert.equal(comum.widget.e.estados.at(-1), 'atencao');

  // Controle: bandeja funcionando não grava recibo extra e o widget volta ao repouso.
  const normal = await nasDuasOrigens('Paguei 150 reais da fatura do Nubank no Pix');
  assert.deepEqual(normal.widget.e.recibos, ['sucesso']);
  assert.equal(normal.widget.e.estados.at(-1), 'ocioso');
});

test('6. P1 re-auditoria: o dono da fatura decide antes do banco no resto da fala (igual à base 9e6b7af9)', async () => {
  const CARTOES_NU_C6 = [
    { id: 'nu', name: 'Nubank', bank: 'nubank', wallet_id: 'w', color: '#662255' },
    { id: 'c6', name: 'C6', bank: 'C6', wallet_id: 'w', color: '#333333' },
  ];
  const COM_CARTEIRAS = [...CARTEIRA_UNICA, { id: 'inter', name: 'Inter', is_default: false }, { id: 'wnu', name: 'Nubank', is_default: false }];
  const comBanco = { cartoes: CARTOES_NU_C6 };
  const comCarteiras = { cartoes: CARTOES_NU_C6, carteiras: COM_CARTEIRAS };

  // Banco ou carteira é meio de pagamento quando o dono é internet, luz ou escola: grava despesa como a base.
  for (const [fala, extra, carteira, forma] of [
    ['paguei 100 reais da fatura da internet no pix do Nubank', comBanco, 'w', 'pix'],
    ['paguei 100 reais da fatura da luz pelo Nubank', comBanco, 'w', undefined],
    ['paguei 100 reais da fatura da internet no pix do Inter', comCarteiras, 'w', 'pix'],
    ['paguei 100 reais da fatura da luz na carteira Nubank', comCarteiras, 'wnu', undefined],
  ]) {
    const { widget } = await nasDuasOrigens(fala, extra);
    assert.deepEqual(widget.e.falhas, [], `não vai à conferência de fatura: ${fala}`);
    assert.equal(widget.e.salvos.length, 1, `grava a despesa: ${fala}`);
    const [salvo] = widget.e.salvos;
    assert.equal(salvo.kind, 'transaction', `não baixa fatura de cartão: ${fala}`);
    assert.equal(salvo.type, 'out');
    assert.equal(salvo.amount, 100);
    assert.equal(salvo.card_id, undefined);
    assert.equal(salvo.wallet_id, carteira);
    assert.equal(salvo.payment_method, forma);
  }
  // Como na base, "escola" sem categoria reconhecida pede a categoria e não grava.
  const escola = await nasDuasOrigens('paguei 100 reais da fatura da escola no pix do C6', comBanco);
  assert.equal(escola.widget.e.salvos.length, 0);
  assert.deepEqual(escola.widget.e.falhas, []);
  assert.equal(escola.widget.e.revisoes[0]?.titulo, 'Qual categoria?');

  // Controles: o dono é cartão, banco ou período, ou não foi dito: segue na rota de fatura de cartão.
  for (const [fala, extra, cartao] of [
    ['paguei 150 reais da fatura do Nubank no pix', comBanco, 'nu'],
    ['paguei 150 reais da fatura do C6 no pix', comBanco, 'c6'],
    ['paguei 150 reais da fatura do meu Nubank no pix', comBanco, 'nu'],
    ['paguei 150 reais da fatura de novembro do Nubank no pix', comBanco, 'nu'],
    ['paguei 150 reais da fatura do Nubank na carteira Inter', comCarteiras, 'nu'],
    /* Desde a re-auditoria de 8534a094 o cartão sai só do dono: "do cartão C6" paga o C6
       mesmo pago "no pix do Nubank" (antes ia à conferência por ver dois bancos na fala). */
    ['paguei 150 reais da fatura do cartão C6 no pix do Nubank', comBanco, 'c6'],
  ]) {
    const { widget } = await nasDuasOrigens(fala, extra);
    assert.equal(widget.e.salvos[0]?.kind, 'invoice_payment', `fatura de cartão: ${fala}`);
    assert.equal(widget.e.salvos[0]?.card_id, cartao);
  }
  for (const fala of [
    'paguei 150 reais da fatura do cartão no pix',
    'paguei 150 reais da fatura no pix outros',
  ]) {
    const { widget } = await nasDuasOrigens(fala, comBanco);
    assert.equal(widget.e.salvos.length, 0, `fica na rota de cartão sem gravar: ${fala}`);
    assert.deepEqual(widget.e.falhas, ['fatura_conferir']);
  }
});
test('7. P1 re-auditoria de 8534a094: dono lido depois de adjetivo ou período; cartão só do trecho do dono', async () => {
  const CARTOES_NU_C6 = [
    { id: 'nu', name: 'Nubank', bank: 'nubank', wallet_id: 'w', color: '#662255' },
    { id: 'c6', name: 'C6', bank: 'C6', wallet_id: 'w', color: '#333333' },
  ];
  const comBanco = { cartoes: CARTOES_NU_C6 };
  const naoBaixaCartao = (lado, fala) => {
    assert.equal(lado.e.salvos.some((s) => s.kind === 'invoice_payment'), false, `não baixa fatura de cartão: ${fala}`);
    assert.equal(lado.e.salvos.some((s) => s.card_id), false, `nenhum cartão recebe o lançamento: ${fala}`);
  };

  // P1-A: adjetivo (sem lista fechada) ou período antes do prestador; o banco é só o meio de pagamento.
  for (const fala of [
    'paguei 100 reais da fatura atrasada da internet no pix do Nubank',
    'paguei 100 reais da fatura vencida da internet no pix do Nubank',
    'paguei 100 reais da fatura em atraso da internet no pix do Nubank',
    'paguei 100 reais da fatura de novembro da internet no pix do Nubank',
    'paguei 100 reais da fatura de outubro da luz pelo Nubank',
    'paguei 100 reais da fatura da minha internet no pix do Nubank',
  ]) {
    const { app, widget } = await nasDuasOrigens(fala, comBanco);
    for (const lado of [app, widget]) {
      naoBaixaCartao(lado, fala);
      assert.deepEqual(lado.e.falhas, [], `serviço não vai à conferência de fatura: ${fala}`);
      assert.equal(lado.e.salvos.length, 1, `grava a despesa: ${fala}`);
      assert.equal(lado.e.salvos[0].kind, 'transaction');
      assert.equal(lado.e.salvos[0].amount, 100);
    }
  }
  // "do mês passado" antes do prestador: nunca baixa o cartão (a data pode pedir revisão).
  const mesPassado = await nasDuasOrigens('paguei 100 reais da fatura do mês passado da internet no pix do Nubank', comBanco);
  naoBaixaCartao(mesPassado.widget, 'mês passado');
  assert.deepEqual(mesPassado.widget.e.falhas, []);

  // P1-B: emissor ou cartão não cadastrado como dono, outro banco no pagamento: conferência sem gravar.
  for (const fala of [
    'paguei 100 reais da fatura do Inter no pix do Nubank',
    'paguei 100 reais da fatura do cartão Inter no pix do Nubank',
    'paguei 100 reais da fatura da Porto Seguro no pix do Nubank',
    'paguei 100 reais da fatura do Itaú pelo Nubank',
    'paguei 100 reais da fatura atrasada do Bradesco no pix do C6',
    'paguei 100 reais da fatura do cartão XPTO no pix do Nubank',
  ]) {
    const { app, widget } = await nasDuasOrigens(fala, comBanco);
    for (const lado of [app, widget]) {
      assert.equal(lado.e.salvos.length, 0, `não grava: ${fala}`);
      assert.deepEqual(lado.e.falhas, ['fatura_conferir'], `vai à conferência: ${fala}`);
    }
  }

  // Controles: o dono decide o cartão, mesmo com outro banco no meio de pagamento.
  for (const [fala, cartao, mes] of [
    ['paguei 100 reais da fatura atrasada do Nubank no pix', 'nu'],
    ['paguei 100 reais da fatura do Nubank no pix do C6', 'nu'],
    ['paguei 100 reais da fatura do Nubank no pix do Inter', 'nu'],
    ['paguei 100 reais da fatura do cartão Nubank no pix do C6', 'nu'],
    ['paguei 100 reais da fatura do meu cartão Nubank no pix', 'nu'],
    ['paguei 100 reais da fatura do C6 pelo Nubank', 'c6'],
    ['paguei 100 reais da fatura de novembro do Nubank no pix', 'nu', 10],
  ]) {
    const { widget } = await nasDuasOrigens(fala, comBanco);
    assert.equal(widget.e.salvos.length, 1, `grava: ${fala}`);
    assert.equal(widget.e.salvos[0].kind, 'invoice_payment');
    assert.equal(widget.e.salvos[0].card_id, cartao, `cartão do dono: ${fala}`);
    if (mes !== undefined) assert.equal(widget.e.salvos[0].month, mes);
  }
});
/*
 * 8. Re-auditoria de 61f3b70f (4ª reprovação): as 41 falas da sonda-variacoes.cjs do
 * Auditor, com os mesmos cartões e carteiras. Regra: baixa automática só com exatamente
 * um cartão cadastrado no dono, por nome exato (hífen preservado), sem outro banco fora
 * do meio de pagamento marcado e sem cartão com nome de período citado; na dúvida,
 * conferência sem gravar. App e widget precisam dar o mesmo resultado.
 */
test('8. P1/P2 re-auditoria de 61f3b70f: 41 falas da sonda do Auditor, baixa só sem dúvida', async () => {
  const BASE = [
    { id: 'nu', name: 'Nubank', bank: 'Nubank', wallet_id: 'w', color: '#662255' },
    { id: 'c6', name: 'C6', bank: 'C6', wallet_id: 'w', color: '#333333' },
  ];
  const CARTEIRAS = [{ id: 'w', name: 'Pessoal', is_default: true }, { id: 'wi', name: 'Inter', is_default: false }];
  const com = (id, name, bank) => [...BASE, { id, name, bank, wallet_id: 'w', color: '#113355' }];
  const PARECIDOS = [
    { id: 'nome-hifen', name: 'Nubank-Pessoal', bank: 'Nubank', wallet_id: 'w', color: '#662255' },
    { id: 'nome-espaco', name: 'Nubank Pessoal', bank: 'Nubank', wallet_id: 'w', color: '#333333' },
  ];
  const NOVEMBRO = com('nov', 'Novembro', 'Itaú');
  const cartoesDa = (fala) => {
    if (/Nubank[- ]Pessoal/.test(fala)) return PARECIDOS;
    if (/novembro/i.test(fala)) return NOVEMBRO;
    if (/Banco do Brasil/.test(fala)) return com('bb-ouro', 'Ourocard', 'Banco do Brasil');
    if (/Ourocard/.test(fala)) return com('bb-ouro', 'Ourocard Fácil', 'Banco do Brasil');
    if (/Azul-Top/.test(fala)) return com('azul', 'Azul-Top', 'Itaú');
    if (/Mercado Pago/.test(fala)) return com('mp', 'Mercado Pago', 'Mercado Pago');
    return BASE;
  };
  const casos = [
    ["paguei 100 reais da fatura do Nubank-Pessoal no pix", { kind: 'invoice_payment', card_id: 'nome-hifen' }],
    ["paguei 100 reais da fatura do Nubank Pessoal no pix", { kind: 'invoice_payment', card_id: 'nome-espaco' }],
    ["paguei 100 reais da fatura do cartão Inter por pix do Nubank", 'conferir'],
    ["paguei 100 reais da fatura do Inter por pix do Nubank", 'conferir'],
    ["paguei 100 reais da fatura do Inter através do pix do Nubank", 'conferir'],
    ["paguei 100 reais da fatura do Inter transferindo do Nubank", 'conferir'],
    ["paguei 100 reais da fatura do Inter no cartão Nubank", 'conferir'],
    ["paguei 100 reais da fatura da Porto Seguro no cartão Nubank", 'conferir'],
    ["paguei 100 reais da fatura do cartão XPTO no cartão Nubank", 'conferir'],
    ["paguei 100 reais da fatura do Inter em pix do Nubank", 'conferir'],
    ["paguei 100 reais da fatura do Inter, por pix do Nubank", 'conferir'],
    ["paguei 100 reais da fatura internet no pix do Nubank", 'conferir'],
    ["paguei 100 reais da fatura Nubank no pix", { kind: 'invoice_payment', card_id: 'nu' }],
    ["paguei 100 reais da fatura cartão C6 no pix Nubank", { kind: 'invoice_payment', card_id: 'c6' }],
    ["paguei 100 reais da fatura do cartão C6 no pix do Nubank", { kind: 'invoice_payment', card_id: 'c6' }],
    ["paguei 100 reais da fatura do Nubank por pix do C6", { kind: 'invoice_payment', card_id: 'nu' }],
    ["paguei 100 reais da fatura do Nubank de novembro no pix", 'conferir'],
    ["paguei 100 reais da fatura do Inter de novembro no pix", 'conferir'],
    ["paguei 100 reais da fatura do cartão Inter de novembro no pix do Nubank", 'conferir'],
    ["paguei 100 reais da fatura do cartão XPTO de novembro no pix do Nubank", 'conferir'],
    ["paguei 100 reais da fatura de novembro do Inter no pix do Nubank", 'conferir'],
    ["paguei 100 reais da fatura da internet no cartão Nubank", { kind: 'transaction', card_id: 'nu' }],
    ["paguei 100 reais da fatura do meu cartão C6, no pix do Nubank", { kind: 'invoice_payment', card_id: 'c6' }],
    ["paguei 100 reais da fatura, do Nubank, no pix", { kind: 'invoice_payment', card_id: 'nu' }],
    ["paguei 100 reais da fatura do mês passado da luz no pix do Nubank", { revisao: 'Qual foi a data?' }],
    ["paguei 100 reais da fatura de outubro da luz no pix do Nubank", { kind: 'transaction', card_id: undefined }],
    ["paguei 100 reais da fatura do Inter, no pix do Nubank", 'conferir'],
    ["paguei 100 reais da fatura do Banco do Brasil no pix do Nubank", 'conferir'],
    ["paguei 100 reais da fatura do Meu Ourocard fácil no pix do Nubank", { kind: 'invoice_payment', card_id: 'bb-ouro' }],
    ["paguei 100 reais da fatura do Azul-Top no pix do Nubank", { kind: 'invoice_payment', card_id: 'azul' }],
    ["paguei 100 reais da fatura do Azul-Top no pix", { kind: 'invoice_payment', card_id: 'azul' }],
    ["paguei 100 reais da fatura do Mercado Pago no pix do Nubank", { kind: 'invoice_payment', card_id: 'mp' }],
    ["paguei 100 reais da fatura do cartão XPTO no pix do Nubank", 'conferir'],
    ["paguei 100 reais da fatura do cartão Inter e do Nubank no pix", 'conferir'],
    ["paguei 100 reais da fatura do C6 e do Nubank no pix", 'conferir'],
    ["paguei 100 reais da fatura das mensalidades da internet no pix do Nubank", { kind: 'transaction', card_id: undefined }],
    ["paguei 100 reais da fatura em aberto do Nubank no pix do C6", { kind: 'invoice_payment', card_id: 'nu' }],
    ["paguei 100 reais da fatura no cartão Nubank", 'conferir'],
    ["paguei 100 reais da fatura, internet no pix do Nubank", 'conferir'],
    ["no pix do Nubank paguei 100 reais da fatura da internet", { kind: 'transaction', card_id: undefined }],
    ["no pix do Nubank paguei 100 reais da fatura do C6", 'conferir'],
  ];
  assert.equal(casos.length, 41, 'as 41 falas da sonda do Auditor');
  for (const [fala, esperado] of casos) {
    const { app, widget } = await nasDuasOrigens(fala, { cartoes: cartoesDa(fala), carteiras: CARTEIRAS });
    for (const [origem, lado] of [['app', app], ['widget', widget]]) {
      const salvos = lado.e.salvos;
      if (esperado === 'conferir') {
        assert.equal(salvos.length, 0, origem + ': não grava: ' + fala);
        assert.deepEqual(lado.e.falhas, ['fatura_conferir'], origem + ': conferência: ' + fala);
      } else if (esperado.revisao) {
        assert.equal(salvos.length, 0, origem + ': não grava: ' + fala);
        assert.equal(lado.e.revisoes[0]?.titulo, esperado.revisao, origem + ': revisão: ' + fala);
      } else {
        assert.equal(salvos.length, 1, origem + ': grava um: ' + fala);
        assert.equal(salvos[0].kind, esperado.kind, origem + ': tipo: ' + fala);
        assert.equal(salvos[0].card_id, esperado.card_id, origem + ': cartão: ' + fala);
      }
      // Nunca baixa um cartão que não é o do dono.
      if (salvos[0]?.kind === 'invoice_payment') assert.equal(salvos[0].card_id, esperado.card_id);
    }
  }
});