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
    // Spec itens 3 e 5 (matriz do Auditor): sem "da" o serviço continua serviço (era conferência).
    ["paguei 100 reais da fatura internet no pix do Nubank", { kind: 'transaction', card_id: undefined }],
    ["paguei 100 reais da fatura Nubank no pix", { kind: 'invoice_payment', card_id: 'nu' }],
    ["paguei 100 reais da fatura cartão C6 no pix Nubank", { kind: 'invoice_payment', card_id: 'c6' }],
    ["paguei 100 reais da fatura do cartão C6 no pix do Nubank", { kind: 'invoice_payment', card_id: 'c6' }],
    ["paguei 100 reais da fatura do Nubank por pix do C6", { kind: 'invoice_payment', card_id: 'nu' }],
    // Spec item 4: um mês sozinho nunca é cartão; "de novembro" depois do dono é o ciclo (era conferência).
    ["paguei 100 reais da fatura do Nubank de novembro no pix", { kind: 'invoice_payment', card_id: 'nu' }],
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
    // 5ª rodada, regra d: o banco de um único cartão cadastrado vale como dono (era conferência).
    ["paguei 100 reais da fatura do Banco do Brasil no pix do Nubank", { kind: 'invoice_payment', card_id: 'bb-ouro' }],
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
    // Spec item 3: vírgula não muda o dono; serviço segue despesa (era conferência).
    ["paguei 100 reais da fatura, internet no pix do Nubank", { kind: 'transaction', card_id: undefined }],
    ["no pix do Nubank paguei 100 reais da fatura da internet", { kind: 'transaction', card_id: undefined }],
    // Spec item 3: a posição do meio não muda o dono (era conferência).
    ["no pix do Nubank paguei 100 reais da fatura do C6", { kind: 'invoice_payment', card_id: 'c6' }],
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
/*
 * 9. Re-auditoria de e13480ef (5ª reprovação): as 43 falas de
 * sonda-fronteiras-e-cadastro.cjs do Auditor, com os mesmos cartões e carteiras.
 * Regra: só baixa o cartão cujo nome completo cadastrado foi dito como dono (o mais
 * longo vence, com "Cartão", "Crédito", "Meu" e mês), ou o banco de um único cartão;
 * meio de pagamento depois de vírgula nunca é dono; traço tipográfico é hífen.
 */
const fazer = (id, name, bank) => ({ id, name, bank, wallet_id: 'w', color: '#662255' });
const CARTEIRAS_COM_INTER = [{ id: 'w', name: 'Pessoal', is_default: true }, { id: 'wi', name: 'Inter', is_default: false }];

/** Compara o resultado nas duas origens com 'conferir', 'despesa' ou { card, month }. */
async function confere(fala, cartoes, esperado, rotulo = fala) {
  const { app, widget } = await nasDuasOrigens(fala, { cartoes, carteiras: CARTEIRAS_COM_INTER });
  for (const [origem, lado] of [['app', app], ['widget', widget]]) {
    const salvos = lado.e.salvos;
    const pagos = salvos.filter((s) => s.kind === 'invoice_payment');
    if (esperado === 'conferir') {
      assert.equal(salvos.length, 0, `${origem}: não grava: ${rotulo}`);
      assert.deepEqual(lado.e.falhas, ['fatura_conferir'], `${origem}: conferência: ${rotulo}`);
    } else if (esperado === 'servico') {
      // Fluxo normal de despesa: grava a saída ou pede a revisão usual, nunca a conferência de fatura.
      assert.equal(pagos.length, 0, `${origem}: nunca baixa fatura: ${rotulo}`);
      assert.ok(!lado.e.falhas.includes('fatura_conferir'), `${origem}: não é conferência de fatura: ${rotulo}`);
    } else if (esperado === 'despesa') {
      assert.equal(pagos.length, 0, `${origem}: nunca baixa fatura: ${rotulo}`);
      assert.equal(salvos.length, 1, `${origem}: grava a despesa: ${rotulo}`);
      assert.equal(salvos[0].kind, 'transaction', `${origem}: despesa: ${rotulo}`);
    } else {
      assert.equal(salvos.length, 1, `${origem}: grava um: ${rotulo}`);
      assert.equal(salvos[0].kind, 'invoice_payment', `${origem}: baixa: ${rotulo}`);
      assert.equal(salvos[0].card_id, esperado.card, `${origem}: cartão: ${rotulo}`);
      assert.equal(salvos[0].month, esperado.month, `${origem}: ciclo: ${rotulo}`);
    }
  }
}

test('9. P1/P2 re-auditoria de e13480ef: 43 falas de fronteira e cadastro do Auditor', async () => {
  const nubank = fazer('nu', 'Nubank', 'nubank');
  const c6 = fazer('c6', 'C6', 'c6');
  const comuns = [nubank, c6];
  const comApelido = [fazer('nu-rox', 'Roxinho', 'nubank'), c6];
  const comBlack = [fazer('nu-black', 'Nubank Black', 'nubank'), c6];
  const comNovembro = [nubank, fazer('nu-nov', 'Nubank de Novembro', 'nubank'), c6];
  const comNovembroIsolado = [...comuns, fazer('nov', 'Novembro', 'itau')];
  const comNomeHifen = [nubank, fazer('nu-hifen', 'Nubank-Pessoal', 'nubank'), c6];
  const comNomeComposto = [nubank, fazer('nu-composto', 'Nubank Pessoal', 'nubank'), c6];
  const comNomePontuado = [nubank, fazer('nu-pontuado', 'Nubank: Pessoal', 'nubank'), c6];
  const comConflito = [fazer('p-1', 'Cartão Pessoal', 'nubank'), fazer('p-2', 'Cartao Pessoal', 'itau')];
  const prefixos = [nubank, fazer('nu-cartao', 'Cartão Nubank', 'nubank'), fazer('nu-meu', 'Meu Nubank', 'nubank'), fazer('nu-credito', 'Crédito Nubank', 'nubank')];
  const c = (card, month) => ({ card, month });
  const casos = [
    ['paguei 100 reais da fatura do Cartão Nubank no Pix', prefixos, c('nu-cartao')],
    ['paguei 100 reais da fatura do Meu Nubank no Pix', prefixos, c('nu-meu')],
    ['paguei 100 reais da fatura do Crédito Nubank no Pix', prefixos, c('nu-credito')],
    // Decisão do Gabriel: nome igual ao banco com vários cartões do banco pede conferência.
    ['paguei 100 reais da fatura do Nubank no Pix', prefixos, 'conferir'],
    ['paguei 100 reais da fatura, Pix do Nubank', comuns, 'conferir'],
    ['paguei 100 reais da fatura, Pix Nubank', comuns, 'conferir'],
    ['paguei 100 reais da fatura no Pix do Nubank', comuns, 'conferir'],
    ['paguei 100 reais da fatura, transferência do Nubank', comuns, 'conferir'],
    ['paguei 100 reais da fatura, dinheiro do Nubank', comuns, 'conferir'],
    ['paguei 100 reais da fatura, débito do Nubank', comuns, 'conferir'],
    ['paguei 100 reais da fatura, saiu do Nubank', comuns, 'conferir'],
    ['no Pix do Nubank paguei 100 reais da fatura', comuns, 'conferir'],
    ['paguei 100 reais da fatura internet, débitada do Nubank', comuns, 'servico'],
    ['paguei 100 reais da fatura da internet, debitada do Nubank', comuns, 'despesa'],
    ['paguei 100 reais da fatura internet, Pix do Nubank', comuns, 'servico'],
    ['paguei 100 reais da fatura da internet, Pix do Nubank', comuns, 'despesa'],
    ['paguei 100 reais da fatura do Inter, saiu do Nubank', comuns, 'conferir'],
    ['paguei 100 reais da fatura do Inter debitada do Nubank', comuns, 'conferir'],
    ['paguei 100 reais da fatura do Inter pelo aplicativo Nubank', comuns, 'conferir'],
    ['paguei 100 reais da fatura do C6 com débito em conta do Nubank', comuns, c('c6')],
    ['paguei 100 reais da fatura do C6, Nubank, em dinheiro', comuns, 'conferir'],
    ['paguei 100 reais da fatura do C6 no cartão Nubank', comuns, 'conferir'],
    ['paguei 100 reais da fatura do C6 via Nubank', comuns, c('c6')],
    ['paguei 100 reais da fatura do C6 referente ao Inter no Pix', comuns, 'conferir'],
    ['paguei 100 reais da fatura do Inter de novembro no Pix', comNovembroIsolado, 'conferir'],
    ['paguei 100 reais da fatura do Nubank de Novembro no Pix', comNovembro, c('nu-nov')],
    ['paguei 100 reais da fatura do cartão Nubank de Novembro no Pix', comNovembro, c('nu-nov')],
    ['paguei 100 reais da fatura do Nubank de Novembro no Pix', [comNovembro[1], c6], c('nu-nov')],
    ['paguei 100 reais da fatura do Nubank de Novembro no Pix', comuns, c('nu', 10)],
    ['paguei 100 reais da fatura do Nubank-Pessoal no Pix', comNomeHifen, c('nu-hifen')],
    ['paguei 100 reais da fatura do Nubank\u2011Pessoal no Pix', comNomeHifen, c('nu-hifen')],
    ['paguei 100 reais da fatura do Nubank\u2013Pessoal no Pix', comNomeHifen, c('nu-hifen')],
    ['paguei 100 reais da fatura do Nubank: Pessoal no Pix', comNomePontuado, c('nu-pontuado')],
    ['paguei 100 reais da fatura do Nubank Pessoal no Pix', comNomeComposto, c('nu-composto')],
    ['paguei 100 reais da fatura do Nubank Ultravioleta no Pix', comuns, 'conferir'],
    ['paguei 100 reais da fatura do meu Cartão Pessoal no Pix', comConflito, 'conferir'],
    ['paguei 100 reais da fatura do Nubank no Pix', comuns, c('nu')],
    ['paguei 100 reais da fatura do Nubank no Pix', comApelido, c('nu-rox')],
    ['paguei 100 reais da fatura do Roxinho no Pix', comApelido, c('nu-rox')],
    ['paguei 100 reais da fatura do Nubank no Pix', comBlack, c('nu-black')],
    ['paguei 100 reais da fatura do Nubank Black no Pix', comBlack, c('nu-black')],
    ['paguei a fatura do Nubank', comuns, 'conferir'],
    // Spec item 3: a posição do meio não muda o dono.
    ['no Pix do Nubank paguei 100 reais da fatura do C6', comuns, c('c6')],
  ];
  assert.equal(casos.length, 43, 'as 43 falas da sonda do Auditor');
  for (const [fala, cartoes, esperado] of casos) await confere(fala, cartoes, esperado);
});

/*
 * 10. Teste gerado: cadastro x dono dito x prefixo x meio de pagamento. O oráculo é a
 * regra escrita (spec-dono-da-fatura.md), independente do código: o termo dito como
 * dono (inteiro; depois sem "meu"; depois sem "cartão/crédito") precisa designar
 * exatamente um cartão, pelo nome completo ou pelo banco. "Nubank" com dois cartões do
 * Nubank é conferência (decisão do Gabriel); "de Novembro" que sobra depois do nome é o
 * ciclo; qualquer outro caso, conferência. Sem dono (só o meio) é sempre conferência.
 */
const TRACOS_TIPOGRAFICOS = ['\u2010', '\u2011', '\u2012', '\u2013', '\u2014', '\u2212'];
const normalizarOraculo = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/[\u2010-\u2015\u2212]/gu, '-').replace(/\s+/gu, ' ').trim();
const SO_MES = /^(?:janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)$/u;

function oraculo(dito, cartoes) {
  const designados = (termo) => {
    const t = normalizarOraculo(termo);
    return cartoes.filter((c) => normalizarOraculo(c.name) === t || normalizarOraculo(c.bank) === t);
  };
  const decidir = (lista) => (lista.length === 1 && !SO_MES.test(normalizarOraculo(lista[0].name))
    ? { card: lista[0].id, month: undefined } : 'conferir');
  const semMeu = dito.replace(/^(?:meu|minha)\s+/iu, '');
  const semCartao = semMeu.replace(/^(?:cart[aã]o|cr[eé]dito)\s+/iu, '');
  for (const termo of [...new Set([dito, semMeu, semCartao])]) {
    const lista = designados(termo);
    if (lista.length) return decidir(lista);
  }
  const comMes = /^(.*) de novembro$/iu.exec(dito);
  if (comMes) { const r = oraculo(comMes[1], cartoes); return r === 'conferir' ? r : { ...r, month: 10 }; }
  return 'conferir';
}

test('10. Gerado: só baixa o cartão cujo nome completo foi dito como dono', async () => {
  const c6 = fazer('c6', 'C6', 'c6');
  const nu = fazer('nu', 'Nubank', 'nubank');
  const cadastros = {
    simples: [nu, c6],
    hifen: [nu, fazer('nu-hifen', 'Nubank-Pessoal', 'nubank'), c6],
    composto: [nu, fazer('nu-composto', 'Nubank Pessoal', 'nubank'), c6],
    cartao: [nu, fazer('nu-cartao', 'Cartão Nubank', 'nubank'), c6],
    credito: [nu, fazer('nu-credito', 'Crédito Nubank', 'nubank'), c6],
    meu: [nu, fazer('nu-meu', 'Meu Nubank', 'nubank'), c6],
    mes: [nu, fazer('nu-nov', 'Nubank de Novembro', 'nubank'), c6],
    apelido: [fazer('nu-rox', 'Roxinho', 'nubank'), c6],
    exemplo: [fazer('nu-black', 'Nubank Black', 'nubank'), c6],
    soCartao: [fazer('nu-cartao', 'Cartão Nubank', 'nubank'), c6],
    doisDoBanco: [fazer('nu-rox', 'Roxinho', 'nubank'), fazer('nu-black', 'Nubank Black', 'nubank'), c6],
  };
  const ditos = ['Nubank', 'Nubank-Pessoal', ...TRACOS_TIPOGRAFICOS.map((t) => `Nubank${t}Pessoal`), 'Nubank Pessoal',
    'Cartão Nubank', 'cartão Nubank', 'Crédito Nubank', 'Meu Nubank', 'meu cartão Nubank', 'Nubank de Novembro',
    'Roxinho', 'Nubank Black', 'Black', 'Nubank Ultravioleta', 'Nubank-Ultravioleta'];
  const prefixos = ['fatura do', 'fatura atrasada do', 'fatura, do'];
  // Meio depois do dono: marcado, o dono vale; "no cartão C6" põe outro cartão em dúvida.
  const meiosDepois = [['', true], [' no pix do C6', true], [', pix do C6', true], [', saiu do C6', true],
    [' pelo C6', true], [' via C6', true], [' no cartão C6', false]];
  // Meio no lugar do dono: nunca é dono.
  const semDono = [(x) => `fatura no pix do ${x}`, (x) => `fatura, pix do ${x}`, (x) => `fatura, saiu do ${x}`,
    (x) => `fatura pelo ${x}`, (x) => `fatura via ${x}`, (x) => `fatura no cartão ${x}`, (x) => `fatura, transferi do ${x}`];
  let combinacoes = 0;
  const resumo = { baixa: 0, conferir: 0 };
  for (const [nomeDoCadastro, cartoes] of Object.entries(cadastros)) {
    for (const dito of ditos) {
      const esperadoDoDono = oraculo(dito, cartoes);
      for (const prefixo of prefixos) {
        for (const [meio, donoVale] of meiosDepois) {
          if (prefixo !== 'fatura do' && !['', ' no pix do C6'].includes(meio)) continue;
          const fala = `paguei 100 reais da ${prefixo} ${dito}${meio}`;
          const esperado = donoVale ? esperadoDoDono : 'conferir';
          await confere(fala, cartoes, esperado, `[${nomeDoCadastro}] ${fala}`);
          combinacoes++;
          resumo[typeof esperado === 'object' ? 'baixa' : esperado]++;
        }
      }
      for (const prefixoSemDono of ['', ' atrasada']) {
        for (const meio of semDono) {
          const fala = `paguei 100 reais da ${meio(dito).replace(/^fatura/u, `fatura${prefixoSemDono}`)}`;
          await confere(fala, cartoes, 'conferir', `[${nomeDoCadastro}] ${fala}`);
          combinacoes++;
          resumo.conferir++;
        }
      }
    }
  }
  console.log(`# teste gerado: ${combinacoes} combinações (${resumo.baixa} baixas, ${resumo.conferir} conferências), app e widget`);
  assert.ok(combinacoes > 1000, 'a combinação cobre mais de mil falas');
});

/*
 * 11. Sonda livre fechada sobre 744c93f6 (6 P1 e 1 P2, decisão do Gabriel), com os
 * mesmos cadastros de sonda-livre-final.cjs. App e widget precisam dar o mesmo efeito.
 *   1. o nome da carteira sai da fala antes de ler valor, ciclo e data;
 *   2. sem "do/da/de", meio de pagamento não é dono ("fatura no Pix");
 *   3. "saiu da conta do", "via conta do", "débito em/da conta do" e duas carteiras;
 *   4. ciclo relativo junto de mês explícito;
 *   5. falha, estorno, devolução, recusa e dúvida desfazem o "paguei";
 *   6. serviços comuns no Brasil seguem despesa, mesmo com cartão homônimo;
 *   7. qualificador entre vírgulas antes do dono.
 */
test('11. Sonda livre fechada: carteira, meio, ciclo relativo, cláusulas, serviços e vírgulas', async () => {
  const cartao = (id, name, bank) => ({ id, name, bank, wallet_id: 'w', color: '#123456' });
  const comuns = [cartao('nu', 'Nubank', 'nubank'), cartao('c6', 'C6', 'c6')];
  const com = (id, name) => [...comuns, cartao(id, name, 'outro')];
  const carteiras = [
    { id: 'w', name: 'Pessoal', is_default: true }, { id: 'wi', name: 'Inter', is_default: false },
    { id: 'wn', name: 'Nubank', is_default: false }, { id: 'wc', name: 'Casa', is_default: false },
    { id: 'wd', name: 'Dia 5', is_default: false }, { id: 'wm', name: 'Reserva de Novembro', is_default: false },
    { id: 'wv', name: 'Reserva de 100 reais', is_default: false },
  ];
  const baixa = (card, wallet, extra = {}) => ({ card, wallet, data: '2026-12-06', ...extra });
  const casos = [
    // 1. Nome da carteira não é quantia, ciclo nem data.
    ['paguei a fatura do C6 pela conta da Reserva de 100 reais', comuns, 'conferir'],
    ['paguei a fatura do C6 na carteira Reserva de 100 reais', comuns, 'conferir'],
    ['paguei 100 reais da fatura do C6 pela conta da Reserva de Novembro', comuns, baixa('c6', 'wm')],
    ['paguei 100 reais da fatura do C6 na carteira Reserva de Novembro', comuns, baixa('c6', 'wm')],
    ['paguei 100 reais da fatura do C6 de outubro pela conta da Reserva de Novembro', comuns, baixa('c6', 'wm', { year: 2026, month: 9 })],
    ['paguei 100 reais da fatura do C6 pela conta do Dia 5', comuns, baixa('c6', 'wd')],
    ['paguei 100 reais da fatura do C6 pela conta Dia 5', comuns, baixa('c6', 'wd')],
    // 2. Meio sem preposição do dono não casa cartão; "do cartão Pix" continua.
    ['paguei 100 reais da fatura no Pix', com('no-pix', 'No Pix'), 'conferir'],
    ['paguei 100 reais da fatura em dinheiro', com('em-dinheiro', 'Em Dinheiro'), 'conferir'],
    ['paguei 100 reais da fatura do cartão Pix no Pix do Inter', com('pix', 'Pix'), baixa('pix', 'w')],
    // 3. Conta e carteira no ramo de fatura.
    ['paguei 100 reais da fatura do C6, saiu da conta do Inter', comuns, baixa('c6', 'wi')],
    ['paguei 100 reais da fatura do C6 com débito da conta do Inter', comuns, baixa('c6', 'wi')],
    ['paguei 100 reais da fatura do C6 com débito em conta do Inter', comuns, baixa('c6', 'wi')],
    ['paguei 100 reais da fatura do C6 via conta do Inter', comuns, baixa('c6', 'wi')],
    ['paguei 100 reais da fatura do C6 na carteira Casa e saiu da conta do Inter', comuns, 'conferir'],
    ['paguei 100 reais da fatura do C6 pela conta do Inter e na carteira Casa', comuns, 'conferir'],
    ['paguei 100 reais da fatura do C6 pela carteira do Inter', comuns, baixa('c6', 'wi')],
    ['paguei 100 reais da fatura do C6 pela conta do Inter', comuns, baixa('c6', 'wi')],
    ['paguei 100 reais da fatura do C6 pela conta Inter', comuns, baixa('c6', 'wi')],
    ['paguei 100 reais da fatura do C6, saiu da carteira do Inter', comuns, baixa('c6', 'wi')],
    ['paguei 100 reais da fatura do C6 pela conta do Santander', comuns, 'conferir'],
    // 4. Ciclo relativo ou corrigido junto de mês explícito.
    ['paguei 100 reais da fatura do Nubank anterior à de outubro no Pix', comuns, 'conferir'],
    ['paguei 100 reais da fatura do Nubank anterior à fatura de outubro no Pix', comuns, 'conferir'],
    ['paguei 100 reais da fatura do Nubank de outubro, na verdade a fatura anterior, no Pix', comuns, 'conferir'],
    ['paguei ontem 100 reais da fatura do Nubank de novembro', comuns, baixa('nu', 'w', { data: '2026-12-05', year: 2026, month: 10 })],
    ['paguei 100 reais da fatura do Nubank de novembro do ano passado no Pix', comuns, baixa('nu', 'w', { year: 2025, month: 10 })],
    ['paguei 100 reais da fatura do Nubank deste mês no Pix', comuns, baixa('nu', 'w', { year: 2026, month: 11 })],
    ['paguei 100 reais da fatura vencida do Nubank no Pix', comuns, baixa('nu', 'w')],
    ['paguei 100 reais da fatura em aberto do Nubank no Pix', comuns, baixa('nu', 'w')],
    // 5. Cláusula que desfaz o pagamento.
    ['paguei 100 reais da fatura do Nubank no Pix mas o pagamento falhou', comuns, 'conferir'],
    ['paguei 100 reais da fatura do Nubank no Pix mas o Pix foi estornado', comuns, 'conferir'],
    ['paguei 100 reais da fatura do Nubank no Pix mas o Pix voltou', comuns, 'conferir'],
    ['paguei 100 reais da fatura do Nubank no Pix será que foi', comuns, 'conferir'],
    ['paguei 100 reais da fatura do Nubank no Pix mas foi devolvido', comuns, 'conferir'],
    ['paguei 100 reais da fatura do Nubank no Pix mas foi recusado', comuns, 'conferir'],
    ['paguei 100 reais da fatura do Nubank no Pix mas cancelaram', comuns, 'conferir'],
    ['paguei 100 reais da fatura do Nubank no Pix mas o pagamento não passou', comuns, 'conferir'],
    // 6. Serviços comuns no Brasil seguem despesa; "do cartão Streaming" é cartão.
    ...['do saneamento', 'da banda larga', 'da assinatura de streaming', 'da Netflix', 'da assistência médica',
      'da companhia de água', 'da Vivo Internet', 'da Claro', 'da vigilância', 'da taxa de coleta de lixo',
      'do transporte escolar', 'da água', 'do plano de saúde'].map((dono) =>
      [`paguei 100 reais da fatura ${dono} no Pix do Nubank`, comuns, 'servico']),
    ['paguei 100 reais da fatura do streaming no Pix do Nubank', com('stream', 'Streaming'), 'servico'],
    ['paguei 100 reais da fatura da banda larga no Pix do Nubank', com('band', 'Banda Larga'), 'servico'],
    ['paguei 100 reais da fatura do cartão Streaming no Pix do Nubank', com('stream', 'Streaming'), baixa('stream', 'w')],
    ['paguei 100 reais da fatura do Cartão Salário no Pix', [...comuns, cartao('sal', 'Cartão Salário', 'outro')], baixa('sal', 'w')],
    ['paguei 100 reais da fatura do Roxinho no Pix', [cartao('rox', 'Roxinho', 'nubank')], baixa('rox', 'w')],
    // 7. Qualificador entre vírgulas; a regra c continua.
    ['paguei 100 reais da fatura, atrasada, do Nubank no Pix', comuns, baixa('nu', 'w')],
    ['paguei 100 reais da fatura, atrasada, Pix do Nubank', comuns, 'conferir'],
    ['paguei 100 reais da fatura, Pix do Nubank', comuns, 'conferir'],
    ['paguei 100 reais da fatura, saiu do Nubank', comuns, 'conferir'],
    ['paguei 100 reais da fatura, do Nubank, no Pix', comuns, baixa('nu', 'w')],
    ['paguei 100 reais da fatura, internet no Pix do Nubank', comuns, 'servico'],
  ];
  for (const [fala, cartoes, esperado] of casos) {
    const { app, widget } = await nasDuasOrigens(fala, { cartoes, carteiras });
    for (const [origem, lado] of [['app', app], ['widget', widget]]) {
      const salvos = lado.e.salvos;
      if (esperado === 'conferir') {
        assert.equal(salvos.length, 0, `${origem}: não grava: ${fala}`);
        assert.deepEqual(lado.e.falhas, ['fatura_conferir'], `${origem}: conferência: ${fala}`);
      } else if (esperado === 'servico') {
        assert.ok(!salvos.some((s) => s.kind === 'invoice_payment'), `${origem}: nunca baixa fatura: ${fala}`);
        assert.ok(!lado.e.falhas.includes('fatura_conferir'), `${origem}: fluxo de despesa: ${fala}`);
        assert.ok(salvos.length === 1 || lado.e.revisoes.length > 0, `${origem}: grava a despesa ou pede revisão: ${fala}`);
      } else {
        assert.equal(salvos.length, 1, `${origem}: grava um: ${fala}`);
        const [s] = salvos;
        assert.deepEqual(
          { kind: s.kind, card: s.card_id, wallet: s.wallet_id, amount: s.amount, data: s.occurred_on, year: s.year, month: s.month },
          { kind: 'invoice_payment', card: esperado.card, wallet: esperado.wallet, amount: 100, data: esperado.data, year: esperado.year, month: esperado.month },
          `${origem}: ${fala}`);
      }
    }
  }
  // Despesas comuns com conta e carteira seguem a heurística compartilhada, sem mudança.
  const despesa = async (fala) => (await nasDuasOrigens(fala, { cartoes: comuns, carteiras })).widget.e;
  assert.deepEqual((await despesa('mercado 100 reais pela conta do Inter')).revisoes.map((r) => r.titulo), ['Qual carteira?']);
  assert.deepEqual((await despesa('mercado 100 reais pela conta Inter')).salvos.map((s) => s.wallet_id), ['wi']);
  assert.deepEqual((await despesa('paguei 100 reais da fatura da internet pela conta do Inter')).revisoes.map((r) => r.titulo), ['Qual carteira?']);
  assert.deepEqual((await despesa('paguei 100 reais da fatura da internet pela conta Inter')).salvos.map((s) => s.wallet_id), ['wi']);
});