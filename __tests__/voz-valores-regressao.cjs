require('./helpers/falha-com-duble-incompleto.cjs');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const assert = require('node:assert/strict');
const ts = require('typescript');
const cache = new Map();
function carregar(file, deps = {}) {
  const absolute = path.resolve(file);
  if (cache.has(absolute)) return cache.get(absolute);
  const exports = {};
  cache.set(absolute, exports);
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(absolute, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { exports, console, Date, setTimeout, clearTimeout, AbortController, require(id) {
    if (id in deps) return deps[id];
    /* Desde 50bf909e a tarefa importa lib/avisos-banco: o sino real recebe os mesmos dublês, e '../x' usa o dublê './x'. */
    const alvoRel = path.resolve(path.dirname(absolute), id);
    const doLib = './' + path.relative(path.resolve('lib'), alvoRel).split(path.sep).join('/');
    if (id.startsWith('.') && doLib in deps) return deps[doLib];
    if (alvoRel.split(path.sep).includes('avisos-banco')) return carregar(alvoRel + '.ts', deps);
    return carregar(path.resolve(path.dirname(absolute), id + (id.endsWith('.ts') ? '' : '.ts')));
  } }, { filename: file });
  return exports;
}
const h = carregar('lib/heuristics.ts');
const server = carregar('supabase/functions/_shared/finance-command.ts');
const { precisaRevisarValorVoz, transcricaoPareceLancamentoVoz, transcricaoTemNomeInformativo, textoVozSemDicaDeCategoria, valorSeguroParaRevisaoVoz, valorDaFalaVoz } = carregar('lib/voz-confiabilidade.ts');
let checks = 0;
for (const frase of ['', 'Obrigado por assistir', 'Acesse o site www.exemplo.com', 'Todos os direitos reservados 2026']) {
  assert.equal(transcricaoPareceLancamentoVoz(frase), false, 'ruído não vira lançamento: ' + frase);
  checks++;
}
for (const frase of ['Mercado 18,99', 'Almoço 20 reais']) {
  assert.equal(transcricaoPareceLancamentoVoz(frase), true, 'fala financeira válida: ' + frase);
  checks++;
}
for (const reais of [0, 1, 5, 10, 18, 34, 57, 99, 100, 143, 999, 1000, 1899, 12000, 999999]) {
  for (let centavos = 0; centavos < 100; centavos++) {
    if (reais === 0 && centavos === 0) continue;
    const decimal = String(centavos).padStart(2, '0');
    const esperado = Number(`${reais}.${decimal}`);
    for (const frase of [
      `Mercado ${reais} e ${centavos}`,
      `Mercado ${reais} reais e ${centavos} centavos`,
      `Mercado ${reais},${decimal}`,
      `Mercado ${reais}.${decimal}`,
      `Mercado ${reais} vírgula ${decimal}`,
    ]) {
      assert.equal(h.guessAmountFromText(frase), esperado, frase);
      assert.equal(h.guessAmountFromText(server.normalizarTextoTranscrito(frase)), esperado, 'servidor: ' + frase);
      assert.equal(precisaRevisarValorVoz(frase), false, 'valor explícito: ' + frase);
      checks += 3;
    }
  }
}
for (const frase of ['Energético 18 e 99', 'Energético dezoito e noventa e nove', 'Energético dezoito vírgula noventa e nove']) {
  assert.equal(h.guessAmountFromText(frase), 18.99);
}
assert.equal(h.guessAmountFromText('Mercado 18,9'), 18.9);
/* Reais e centavos colados (autor, 17/10/2026, build 1.10.7): número nu de 3
   ou 4 dígitos é reais e centavos e lança sozinho ("590" = R$ 5,90). Com
   "reais", "R$" ou "mil" nada muda. Substitui o "Mercado 1899" em revisão de
   14/09. Dois dígitos ("Almoço 20") continuam em revisão. */
for (const [frase, valor, revisa, sugerido] of [
  ['Mercado 2997, crédito C6.', 29.97, false, 29.97],
  ['Mercado 1899', 18.99, false, 18.99],
  ['padaria 2164 no pix', 21.64, false, 21.64],
  ['padaria 21 com 64 no pix', 21.64, false, 21.64],
  ['padaria 590 no pix', 5.9, false, 5.9],
  ['padaria 5 e 90 no pix', 5.9, false, 5.9],
  ['mercado 2997 reais', 2997, true, null],
  ['mercado R$ 2997', 2997, true, null],
  ['mercado 2 mil', 2000, true, null],
  ['IPVA 2026 1500 reais', 1500, true, null],
  ['cartão final 1234 mercado 50 reais', 50, false, 50],
  ['Gasolina 100', 100, false, 100], // decisão H (28/11): era 1
  ['Notebook 2500', 2500, false, 2500],
]) {
  assert.equal(valorDaFalaVoz(frase), valor, 'valor da fala: ' + frase);
  assert.equal(precisaRevisarValorVoz(frase), revisa, 'revisão: ' + frase);
  assert.equal(valorSeguroParaRevisaoVoz(frase), sugerido, 'sugerido: ' + frase);
  checks += 3;
}
for (const frase of ['Mercado 50', 'Mercado 99999999', 'Mercado 57quenta e sete reais', 'Mercado 18,999', 'Mercado 12,50 e farmácia 24,90']) {
  assert.equal(precisaRevisarValorVoz(frase), true, 'não salva automaticamente: ' + frase);
}

/* Valor cheio dito com a palavra "reais" lança sozinho (14/09/2026).
   Até aqui QUALQUER inteiro em dígitos ia para revisão, o que barrava o uso
   comum — "almoço 20 reais" chegava na tela de confirmação com R$ 0,00 e
   obrigava a digitar o que já tinha sido entendido. A palavra "reais" é a
   prova que faltava: ela só sobra quando não há centavos ditos, porque
   `normalizarTexto` reconstrói o separador ("dezoito e noventa e nove reais"
   vira "18,99 reais") ANTES desta decisão. O extenso entra pela mesma porta.
   O par de baixo é o que não pode afrouxar junto: inteiro solto continua em
   revisão, e é nessa forma que a colagem de reais e centavos aparece. */
for (const [frase, esperado] of [
  ['Almoço 20 reais', 20],
  ['Café 7 reais', 7],
  ['Gasolina 100 reais', 100],
  ['Mercado 150 reais', 150],
  ['Pão um real', 1],
  ['Almoço vinte reais', 20],
  ['Mercado cento e vinte reais', 120],
  ['Aluguel mil e quinhentos reais', 1500],
]) {
  assert.equal(precisaRevisarValorVoz(frase), false, 'valor cheio lança sozinho: ' + frase);
  // A tela de revisão do app lê por aqui: sem isto o campo voltaria a R$ 0,00.
  assert.equal(valorSeguroParaRevisaoVoz(frase), esperado, 'valor sugerido: ' + frase);
  checks += 2;
}
for (const frase of [
  // 3 e 4 dígitos nus saíram daqui em 17/10/2026: ver "Reais e centavos colados".
  'Almoço 20',
  // Multiplicador falado: quem expande é a normalização, e "45 mil" já virou
  // R$ 1.000 neste repositório. A palavra "reais" não redime a família.
  'Carro 45 mil reais',
  // Duas quantias na mesma fala: escolher uma pelo "primeiro número" é palpite.
  'carteira Reserva 2,50 mercado 18 reais', 'Mercado 12,50 e farmácia 20 reais',
]) {
  assert.equal(precisaRevisarValorVoz(frase), true, 'inteiro solto continua em revisão: ' + frase);
  assert.equal(valorSeguroParaRevisaoVoz(frase), null, 'e não sugere valor: ' + frase);
  checks += 2;
}

/* B1 (26/09/2026): o Whisper escreve "R$ 120" e a palavra "reais" some, e todo
   valor redondo voltava a "Confirme o valor que ouvi". As transcrições abaixo
   são as que o emulador devolveu naquela noite (e as duas do Harbor), não
   frases inventadas. O símbolo antes vale a prova da palavra depois; quatro
   dígitos sem ponto de milhar continuam em revisão nas duas formas, porque um
   valor real acima de mil chega como "R$ 1.899,00". */
for (const [frase, esperado] of [
  ['Mercado R$ 120 no débito.', 120],
  ['Uber R$ 25 no crédito.', 25],
  ['Mercado R$120', 120],
  ['Mercado R$ 120,00', 120],
  ['Café R$ 7,00', 7],
  ['Mercado R$ 18,99', 18.99],
  ['Mercado 18,99 reais.', 18.99],
  ['Mercado R$ 1.899,00', 1899],
  ['Mercado 1.899', 1899],
]) {
  assert.equal(precisaRevisarValorVoz(frase), false, 'B1, valor lança sozinho: ' + frase);
  assert.equal(valorSeguroParaRevisaoVoz(frase), esperado, 'B1, valor sugerido: ' + frase);
  checks += 2;
}
for (const frase of ['Mercado R$ 1899', 'Mercado R$ 1899 no débito.', 'Mercado 1899 reais', 'Notebook R$ 2500', 'Carro R$ 45 mil', 'Mercado R$ 12,50 e farmácia R$ 20']) {
  assert.equal(precisaRevisarValorVoz(frase), true, 'B1, pode ser centavo colado ou ambíguo: ' + frase);
  assert.equal(valorSeguroParaRevisaoVoz(frase), null, 'B1, e não sugere valor: ' + frase);
  checks += 2;
}

// Fluxo REAL do widget + parser REAL: assere payload, recibo e ausência de RPC.
let task, texto = '', writes = [], revisoes = [];
// sessao-offline REAL sobre um supabase de dublê: sem isso o loader seguia o import até lib/supabase.ts, falhava em
// módulo de pacote e deixava sessao-offline pela metade (ReferenceError engolido pela reserva de fala).
const sessaoOffline = carregar('lib/sessao-offline.ts', {
  './supabase': { armazenamentoSessao: { getItem: async () => null, removeItem: async () => {} }, CHAVE_SESSAO: 'sessao', supabase: { auth: { getSession: async () => ({ data: { session: { user: { id: 'u-1' } } } }) } } },
});
carregar('lib/widget-voz-task.ts', {
  './sessao-offline': sessaoOffline,
  'react-native': { Platform: { OS: 'android' }, AppRegistry: { registerHeadlessTask: (nome, factory) => { if (nome === 'GranaVoiceTask') task = factory(); } } },
  './offline-cache': { isLikelyNetworkError: () => false },
  '@/modules/grana-voice-widget': { definirEstado() {} },
  './voz': { transcreverAudio: async () => ({ ok: true, transcript: texto }) },
  './heuristics': h,
  './voz-confiabilidade': carregar('lib/voz-confiabilidade.ts'), /* módulo real inteiro: a tarefa usa funções novas (50bf909e) */
  './data': { fetchApelidosCategoria: async () => [], fetchCategories: async () => [], fetchCreditCards: async () => [{ id: 'c6', name: 'C6', bank: 'C6', wallet_id: 'pessoal' }] },
  './wallets': { fetchWallets: async () => [{ id: 'pessoal', name: 'Pessoal', is_default: true }] },
  './voice-operations': { desfechoDaOperacaoVoz: require('./desfecho-voz-real.cjs'), registrarOperacaoVoz: async (_id, _source, payload) => { writes.push(payload); return { status: 'committed', ids: ['tx'], operationId: 'op' }; } },
  './widget-voz-notificacoes': { podeNotificar: async () => true, notificarConferenciaVoz: async () => {}, notificarSucesso: async () => {}, notificarFalha: async () => assert.fail('falha inesperada') },
  './supabase': { supabase: { auth: { getUser: async () => ({ data: { user: null } }) } } },
  './widgets-home-sync': {}, /* Revisão de voz mora no sino desde 50bf909e: conta-se pelo sino. */ '@react-native-async-storage/async-storage': require('./helpers/sino-em-memoria.cjs').sinoEmMemoria((titulo) => revisoes.push(titulo)),
  './widget-voz-pendentes': { reservarFalaEmAndamento: async () => false, removerVozPendente: async () => {} },
  './creditLimitAlert': { checarLimiteCartao: async () => {} },
  'expo-file-system/legacy': { deleteAsync: async () => {} },
});
(async () => {
  for (const frase of ['Mercado 18 e 99 no pix', 'Mercado 34,57 no crédito C6 carteira pessoal', 'Internet 89,90 boleto recorrente vence dia 25']) {
    texto = frase;
    await task({ caminho: '/teste.m4a', requestId: frase });
  }
  assert.equal(writes.length, 3);
  assert.equal(writes[0].amount, 18.99);
  assert.equal(writes[0].payment_method, 'pix');
  assert.equal(writes[1].amount, 34.57);
  assert.equal(writes[1].card_id, 'c6');
  assert.equal(writes[2].kind, 'bill');
  assert.equal(writes[2].recurring, true);
  /* 17/10/2026 (autor): 3 e 4 dígitos nus são reais e centavos e gravam;
     dois dígitos ("Mercado 50") continuam fora da RPC, em revisão. */
  texto = 'Mercado 50';
  await task({ caminho: '/teste.m4a', requestId: 'ambiguo' });
  assert.equal(writes.length, 3, 'inteiro de dois dígitos nu não alcança a RPC');
  assert.equal(revisoes.at(-1), 'Confirme o valor que ouvi');
  texto = 'Mercado 590';
  await task({ caminho: '/teste.m4a', requestId: 'tres' });
  assert.equal(writes.length, 4, 'três dígitos nus gravam como reais e centavos');
  assert.equal(writes[3].amount, 5.9);
  writes.pop();
  texto = 'Mercado 1899';
  await task({ caminho: '/teste.m4a', requestId: 'colado' });
  assert.equal(writes.length, 4, 'quatro dígitos nus gravam como reais e centavos');
  assert.equal(writes[3].amount, 18.99);
  writes.pop();
  texto = 'Mercado 18,99';
  await task({ caminho: '/teste.m4a', requestId: 'app-pendente', source: 'app' });
  assert.equal(writes.length, 4, 'áudio confiável do app usa a mesma decisão do widget (regra 13)');
  assert.equal(writes[3].amount, 18.99);

  /* O caso relatado em 14/09/2026, exercitado no fluxo REAL, nas duas
     entradas: o valor cheio precisa ATRAVESSAR até a gravação, não só passar
     na função de confiança. O widget e o app compartilham `executarTarefa`,
     então a paridade da regra 13 se prova rodando os dois. */
  texto = 'Almoço 20 reais';
  await task({ caminho: '/teste.m4a', requestId: 'widget-cheio' });
  assert.equal(writes.length, 5, 'valor cheio do widget chega à gravação');
  assert.equal(writes[4].amount, 20);
  assert.equal(writes[4].kind, 'transaction');

  texto = 'Almoço 20 reais';
  await task({ caminho: '/teste.m4a', requestId: 'app-cheio', source: 'app' });
  assert.equal(writes.length, 6, 'e o app grava o mesmo valor, pela mesma decisão');
  assert.equal(writes[5].amount, 20);

  const revisoesAntes = revisoes.length;
  texto = 'Almoço 20';
  await task({ caminho: '/teste.m4a', requestId: 'sem-palavra' });
  assert.equal(writes.length, 6, 'sem a palavra "reais" o inteiro solto não grava');
  assert.equal(revisoes.length, revisoesAntes + 1, 'e deixa recibo de revisão');

  /* B1 no fluxo REAL, nas duas entradas (regra 13): "R$ 120" grava, e com a
     mesma decisão; "R$ 1899" não chega à gravação em nenhuma. */
  for (const source of [undefined, 'app']) {
    const antes = writes.length;
    texto = 'Mercado R$ 120 no débito.';
    await task({ caminho: '/teste.m4a', requestId: `b1-120-${source ?? 'widget'}`, source });
    assert.equal(writes.length, antes + 1, `B1: "R$ 120" grava sem confirmação (${source ?? 'widget'})`);
    assert.equal(writes.at(-1).amount, 120);
    assert.equal(writes.at(-1).payment_method, 'debit');
    const revAntes = revisoes.length;
    texto = 'Mercado R$ 1899';
    await task({ caminho: '/teste.m4a', requestId: `b1-1899-${source ?? 'widget'}`, source });
    assert.equal(writes.length, antes + 1, `B1: "R$ 1899" não grava (${source ?? 'widget'})`);
    assert.equal(revisoes.length, revAntes + 1);
    assert.equal(revisoes.at(-1), 'Confirme o valor que ouvi');
  }
  const [w120, a120] = writes.slice(-2);
  assert.deepEqual({ ...w120 }, { ...a120 }, 'B1: widget e app gravam o mesmo lançamento');
  console.log(`OK: ${checks} verificações de valores + fluxo real do widget, cartão, boleto e revisão.`);
})().catch(e => { console.error(e); process.exitCode = 1; });
