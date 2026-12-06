/*
 * Transcrição sem relação com a fala nunca chega como "ouvido", e o servidor
 * é o plano B do reconhecedor do aparelho. Botão do app E widget.
 *
 *   node __tests__/voz-transcricao-sem-relacao.cjs
 *
 * Caso do autor (02/10/2026): falou "Uber 825 crédito C6" no widget; o app
 * mostrou "Não entendi a fala guardada. Ouvi: 'Acompanhe o processo de
 * produção de um produto de qualidade e de qualidade'" e a revisão abriu com
 * R$ 0,00. A frase não existe no repositório nem no prompt do servidor. A ORIGEM
 * dela NÃO está provada (sem o M4A do widget nem o log do provedor; o servidor,
 * com recortes do áudio do vídeo, devolveu a fala certa): este teste prova o
 * TRATAMENTO, não a causa.
 *
 * Módulos REAIS: lib/voz.ts, lib/voz-confiabilidade.ts, lib/heuristics.ts e
 * lib/widget-voz-task.ts (`executarTarefa`, o núcleo que o BOTÃO DO APP chama
 * com source 'app' e a tarefa do widget chama com source 'widget'). Dublês só
 * nas bordas: reconhecedor do aparelho, rede, disco, notificação, banco. As
 * asserções contam QUAIS chamadas aconteceram. Contra o fonte antigo:
 *   VOZ_FONTE=<voz.ts> TAREFA_FONTE=<widget-voz-task.ts> CONF_FONTE=<voz-confiabilidade.ts> node ...
 */
require('./helpers/falha-com-duble-incompleto.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = process.env.RAIZ_CONTRATO || path.join(__dirname, '..');
const compilados = new Map();

let aprovadas = 0;
const ok = (c, nome) => { assert.ok(c, nome); aprovadas++; console.log('  ok  ' + nome); };

const LIXO = 'Acompanhe o processo de produção de um produto de qualidade e de qualidade';
/* Dois dígitos: desde 17/10/2026, "825" nu já grava R$ 8,25 (decisão do autor). */
const FALA = 'Uber 82 credito C6';

function montar(origem) {
  /* Bordas controladas pelo cenário. */
  const e = { local: null, localConsome: false, desvio: 0, prazosLocais: [], localChamadas: 0, servidor: null, envios: 0, token: 't', fila: [], salvos: [], recibos: [], falhas: [], revisoes: [], apagados: 0, estados: [], removidas: [], falhaRevisao: false, erros: [] };
  const cartoes = [{ id: 'c6', name: 'C6 Bank', bank: 'C6', wallet_id: 'w' }, { id: 'nu', name: 'Nubank', bank: 'Nubank', wallet_id: 'w' }];
  const cache = new Map();
  const disco = new Map();
  const substitutos = {
    './voz-local': { transcreverNoAparelho: async (_uri, prazoMs) => { e.localChamadas++; e.prazosLocais.push(prazoMs); if (e.localConsome) e.desvio += prazoMs; return e.local; } },
    'react-native': { Platform: { OS: 'android' }, AppRegistry: { registerHeadlessTask() {} } },
    'expo-file-system': { File: class { get exists() { return true; } get size() { return 4; } async bytes() { return new Uint8Array(4); } } },
    'expo/fetch': { fetch: async () => { e.envios++; const r = e.servidor; if (r instanceof Error) throw r; return r; } },
    './sessao-offline': {
      tokenDeAcessoLocal: async () => e.token || null,
      idDoUsuarioLocal: async () => 'u1',
      lerSessaoDoDisco: async () => ({ access_token: 't' }),
    },
    './offline-cache': { isLikelyNetworkError: (x) => /network/i.test(String(x?.message ?? x)) },
    '@/modules/grana-voice-widget': { definirEstado: (estado) => e.estados.push(estado) },
    './widget-voz-notificacoes': {
      podeNotificar: async () => true,
      notificarConferenciaVoz: async (titulo, transcricao) => {
        if (e.falhaRevisao) throw new Error('notificacao indisponivel');
        e.recibos.push(real('lib/voz-recibos.ts').RECIBOS_VOZ.noSino(titulo, transcricao));
      },
      notificarFalha: async (codigo) => { e.falhas.push(codigo); },
      notificarPendenteOffline: async () => { e.recibos.push('offline'); },
      notificarSucesso: async () => { if (e.falhaSucesso) throw new Error('bandeja indisponivel'); e.recibos.push('sucesso'); },
      notificarSalvoLocal: async () => {},
    },
    './widget-voz-pendentes': {
      reservarFalaEmAndamento: async () => !!e.reserva,
      liberarFalaEmAndamento: async () => {},
      adicionarVozPendente: async (i) => { e.fila.push(i); },
      marcarVozEmRevisao: async (id, t) => { e.fila.push({ revisao: id, transcricao: t ?? null }); },
      removerVozPendente: async (id) => { e.removidas.push(id); },
    },
    './voz-recibos-da-fila': { guardarReciboDaFila: async (r) => { e.recibos.push(r); } },
    './voice-operations': { desfechoDaOperacaoVoz: require('./desfecho-voz-real.cjs'), registrarOperacaoVoz: async (_, __, input) => { e.salvos.push(input); return { ids: ['tx'], operationId: 'op' }; }, desfechoDoErroVoz: () => null, ehRecusaCartaoObrigatorio: () => false },
    './data': { fetchCreditCards: async () => e.cartoes ?? cartoes, fetchApelidosCategoria: async () => e.apelidos ?? [], fetchCategories: async () => [{ id: 'acad', name: 'Academia', color: '#222222', is_default: false }, { id: 'pets', name: 'Pets', color: '#111111', is_default: false }] },
    './wallets': { fetchWallets: async () => e.carteiras ?? [{ id: 'w', name: 'Pessoal', is_default: true }, { id: 'boleto', name: 'Boleto', is_default: false }] },
    './creditLimitAlert': { checarLimiteCartao: async () => {} },
    './supabase': { supabase: { auth: { getUser: async () => ({ data: { user: null } }), getSession: async () => ({ data: { session: null } }) } } },
    './widgets-home-sync': {}, '@react-native-async-storage/async-storage': {
      getItem: async (key) => disco.get(key) ?? null,
      setItem: async (key, valor) => { disco.set(key, valor); },
    },
    'expo-file-system/legacy': { deleteAsync: async () => { e.apagados++; } },
  };
  const fontes = { 'lib/voz.ts': process.env.VOZ_FONTE, 'lib/widget-voz-task.ts': process.env.TAREFA_FONTE, 'lib/voz-confiabilidade.ts': process.env.CONF_FONTE };
  function real(arquivo) {
    if (cache.has(arquivo)) return cache.get(arquivo);
    const exports = {};
    cache.set(arquivo, exports);
    const fonte = fontes[arquivo] || path.join(root, arquivo);
    if (!compilados.has(fonte)) {
      const { outputText } = ts.transpileModule(fs.readFileSync(fonte, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
      });
      compilados.set(fonte, outputText);
    }
    vm.runInNewContext(compilados.get(fonte), {
      exports, console: { ...console, warn: (...args) => e.erros.push(args), error: (...args) => e.erros.push(args) }, JSON, Date: class extends Date { static now() { return Date.now() + e.desvio; } }, String, Object, Array, Error, TypeError, Promise, RegExp, Number, Math, Set, Map, Intl, Uint8Array,
      FormData: class { append() {} }, AbortController, setTimeout, clearTimeout, __DEV__: false,
      process: { env: { EXPO_PUBLIC_SUPABASE_URL: 'https://example.invalid' } },
      require: (id) => {
        if (id in substitutos) return substitutos[id];
        if (id.startsWith('.')) {
          const relativo = path.posix.join(path.posix.dirname(arquivo), id);
          const diretoDeLib = './' + path.posix.relative('lib', relativo);
          if (diretoDeLib in substitutos) return substitutos[diretoDeLib];
          if (fs.existsSync(path.join(root, relativo + '.ts'))) return real(relativo + '.ts');
        }
        const puros = require('./modulos-puros-reais.cjs');
        if (id in puros) return puros[id];
        throw new Error('import nao simulado em ' + arquivo + ': ' + id);
      },
    }, { filename: arquivo });
    return exports;
  }
  const tarefa = real('lib/widget-voz-task.ts');
  const servidorDiz = (transcript) => Response.json({ status: 'ready', transcript });
  const servidorFalha = (code, status) => Response.json({ status: 'error', code }, { status });
  return { e, tarefa, caixa: real('lib/avisos-banco/caixa-voz.ts'), confiabilidade: real('lib/voz-confiabilidade.ts'), servidorDiz, servidorFalha, origem };
}

/* Uma execução, na entrada pedida. Botão do app e widget chamam o MESMO
   `executarTarefa`; a diferença é só `source`. `daFila` simula a retomada
   ("Tentar de novo" e retomada automática usam o arquivo da pasta da fila). */
async function rodar(origem, cenario, { daFila = false, requestId = 'r-' + origem, dataCaptura } = {}) {
  const m = montar(origem);
  Object.assign(m.e, cenario(m));
  m.desfecho = await m.tarefa.executarTarefa({ caminho: daFila ? '/voz-pendente/a.m4a' : '/a.m4a', requestId, source: origem, dataCaptura });
  m.e.revisoes = await m.caixa.listarRevisoesVoz('u1');
  return m;
}
/* Só o que a pessoa vê ou o que fica guardado; as entradas simuladas (local, servidor) ficam de fora. */
const vazou = (m) => JSON.stringify({ f: m.e.fila, r: m.e.recibos, v: m.e.revisoes, x: m.e.falhas, s: m.e.salvos }).includes('Acompanhe');
const resumo = (m) => JSON.stringify({
  local: m.e.localChamadas, envios: m.e.envios,
  salvos: m.e.salvos.map((s) => ({ kind: s.kind, type: s.type, description: s.description, amount: s.amount, category: s.category, payment_method: s.payment_method, card_id: s.card_id })),
  falhas: m.e.falhas, revisoes: m.e.revisoes.map(({ titulo, transcricao, rascunho }) => ({ titulo, transcricao, rascunho })), fila: m.e.fila.map((i) => i.revisao ? { revisao: true, t: i.transcricao } : { pendente: true }),
  recibos: m.e.recibos.filter((r) => !String(r.texto).includes('no sino')).map((r) => (typeof r === 'string' ? r : { titulo: r.titulo, texto: r.texto, transcricao: r.transcricao ?? null })),
  removidas: m.e.removidas.length,
  desfecho: { ...m.desfecho, ...(m.desfecho.revisaoNoSino ? { revisaoNoSino: true } : null) },
});

module.exports = { rodar };

if (require.main === module) (async () => {
  for (const origem of ['app', 'widget']) {
    console.log(`Entrada: ${origem}`);

    /* 1. O caso do autor: aparelho devolve lixo, servidor ouve a fala certa. */
    let m = await rodar(origem, (x) => ({ local: LIXO, servidor: x.servidorDiz(FALA) }));
    ok(m.e.localChamadas === 1 && m.e.envios === 1, `${origem}: lixo do aparelho aciona o servidor (1 local, 1 envio)`);
    ok(m.e.falhas.length === 0, `${origem}: não cai em "não entendi" quando o servidor entendeu`);
    /* "82" solto continua indo à revisão (inteiro nu de dois dígitos). Já com a fala CERTA, a revisão leva o texto certo. */
    ok(m.e.revisoes.length === 1 && m.e.revisoes[0].titulo === 'Confirme o valor que ouvi' && m.e.revisoes[0].transcricao === FALA, `${origem}: a revisão recebe "${FALA}", não o lixo`);

    /* 2. Mesma fala dita com "reais": grava saída de 825, crédito no C6, descrição Uber. */
    m = await rodar(origem, (x) => ({ local: LIXO, servidor: x.servidorDiz('Uber 825 reais no credito C6') }));
    const s = m.e.salvos[0];
    ok(m.e.salvos.length === 1 && s.amount === 825 && s.card_id === 'c6' && s.type === 'out' && /uber/i.test(s.description) && s.payment_method === 'credit', `${origem}: "Uber 825 reais no crédito C6" grava saída 825, C6, crédito, Uber`);
    ok(s.card_id === 'c6' && s.category === 'Transporte', `${origem}: categoria Transporte`);

    /* 3. Aparelho bom: não gasta o servidor. */
    m = await rodar(origem, () => ({ local: 'Uber 825 reais no credito C6', servidor: new Error('nao deveria enviar') }));
    ok(m.e.envios === 0 && m.e.salvos.length === 1, `${origem}: texto bom do aparelho não chama o servidor`);

    /* 4. Lixo do aparelho e sem rede: a fala espera (fila), nunca "ouvi" o lixo. */
    m = await rodar(origem, () => ({ local: LIXO, servidor: new TypeError('Network request failed') }));
    ok(m.e.salvos.length === 0 && m.e.falhas.length === 0 && m.e.fila.length === 1 && m.e.fila[0].revisao === undefined, `${origem}: sem rede, a fala vai para a fila (não vira "não entendi")`);
    ok(!vazou(m), `${origem}: o lixo não aparece em nenhum recibo, revisão ou fila`);

    /* 5. Servidor devolve lixo (aparelho sem reconhecedor): ao vivo = "não entendi" sem mostrar a frase. */
    m = await rodar(origem, (x) => ({ local: null, servidor: x.servidorDiz(LIXO) }));
    ok(m.e.salvos.length === 0 && m.e.falhas.join() === 'nao_entendi', `${origem}: lixo do servidor ao vivo vira "não entendi"`);
    ok(!vazou(m), `${origem}: a frase inventada não é repetida na falha ao vivo`);

    /* 6. Retomada ("Tentar de novo"), lixo do servidor: o recibo não cita "Ouvi:", e a fala continua guardada. */
    m = await rodar(origem, (x) => ({ local: LIXO, servidor: x.servidorDiz(LIXO) }), { daFila: true });
    const recibo = m.e.recibos.find((r) => typeof r === 'object');
    ok(recibo && recibo.titulo === 'Não entendi a fala guardada' && !/Ouvi/.test(recibo.texto) && !recibo.transcricao, `${origem}: retomada com lixo: recibo claro, sem "Ouvi:" e sem a frase`);
    ok(m.e.fila.some((i) => i.revisao) && m.e.apagados === 0, `${origem}: o áudio continua guardado para nova tentativa`);

    /* 7. Texto incompleto mas financeiro ("mercado") continua aparecendo, para completar à mão. */
    m = await rodar(origem, (x) => ({ local: null, servidor: x.servidorDiz('mercado') }), { daFila: true });
    const r7 = m.e.revisoes[0];
    ok(r7 && r7.transcricao === 'mercado' && r7.rascunho.valor === undefined && m.e.salvos.length === 0, `${origem}: "mercado" sem valor continua sendo mostrado como ouvido`);

    /* 7b. Alucinação curta de silêncio (Lynx P2 nº1, 27/11): fora de contexto de qualquer tamanho é "não entendi"
       ao vivo, sem item no sino; palavra curta com sentido financeiro continua indo ao sino, como em 9efd55f1. */
    /* "Oi." fica de fora: é também a operadora Oi (categoria Moradia), não é fora de contexto. */
    for (const frase of ['Obrigado.', 'Tchau.', 'Valeu!', 'Amém.', 'E aí?', 'Obrigado pela atenção.']) {
      m = await rodar(origem, (x) => ({ local: null, servidor: x.servidorDiz(frase) }), { requestId: `r-${origem}-curta-${frase}` });
      ok(m.e.salvos.length === 0 && m.e.revisoes.length === 0 && m.e.falhas.join() === 'nao_entendi', `${origem}: "${frase}" vira "não entendi" sem item no sino`);
    }
    for (const frase of ['mercado', 'roupa', '145']) {
      m = await rodar(origem, (x) => ({ local: null, servidor: x.servidorDiz(frase) }), { requestId: `r-${origem}-curta-${frase}` });
      ok(m.e.salvos.length === 0 && m.e.revisoes.length === 1 && m.e.revisoes[0].transcricao === frase, `${origem}: "${frase}" curto e financeiro vai ao sino`);
    }

    /* 8. Servidor recusa de vez (nao_entendi) com lixo do aparelho: não mostra o lixo. */
    m = await rodar(origem, (x) => ({ local: LIXO, servidor: x.servidorFalha('nao_entendi', 422) }), { daFila: true });
    ok(!vazou(m) && m.e.fila.some((i) => i.revisao), `${origem}: servidor também não entendeu: revisão sem o lixo e áudio guardado`);

    /* 9. Smoke de 16/10 (Vigil): com rede, silêncio no microfone do emulador.
       O reconhecedor do aparelho, sem fala, só desiste no fim do prazo que
       recebe; recebia os 15 s inteiros e o servidor ficava sem tempo: a
       tentativa nem saía, virava "demorou" e o app dizia "Áudio guardado...
       com conexão" estando online. O servidor tem de ser tentado, dentro do
       mesmo prazo total. */
    m = await rodar(origem, (x) => ({ local: null, localConsome: true, servidor: x.servidorDiz('...') }));
    ok(m.e.envios === 1, `${origem}: reconhecedor do aparelho que esgota o próprio prazo não impede o servidor (1 envio)`);
    ok(m.e.falhas.join() === 'audio_ausente' && !m.e.recibos.includes('offline') && m.e.fila.length === 0, `${origem}: silêncio com rede vira "não entendi", não "Áudio guardado"`);
    ok(m.e.prazosLocais[0] <= 15_000 - 8_000, `${origem}: o aparelho recebe no máximo o prazo menos a reserva do servidor (${m.e.prazosLocais[0]} ms)`);

    /* Lote 5 (rodada 50k do Keel, 27/11). */
    const falar = (frase, n) => rodar(origem, (x) => ({ local: null, servidor: x.servidorDiz(frase) }), { requestId: `r-${origem}-l5-${n}` });
    /* (1) "Outros" dito ou nome genérico sem palavra informativa: ordem A de 24/11, "Qual a descrição?". */
    for (const [n, frase] of ['paguei R$ 959,01 no pix outros', 'Pagamento 585 no pix outros', 'boleto de coisa 572 outros'].entries()) {
      m = await falar(frase, 'desc' + n);
      ok(m.e.salvos.length === 0 && m.e.revisoes.length === 1 && m.e.revisoes[0].titulo === 'Qual a descrição?', `${origem}: "${frase}" vai ao sino pedindo a descrição (${JSON.stringify(m.e.revisoes.map((r) => r.titulo))}, salvos ${m.e.salvos.length})`);
    }
    m = await falar('paguei o boleto da internet 120 no pix', 'internet');
    ok(m.e.salvos.length === 1 && m.e.revisoes.length === 0, `${origem}: "paguei o boleto da internet 120 no pix" continua gravando`);

    /* (2) Conta a pagar sem vencimento dito: "Confirme o vencimento"; com vencimento dito, grava. */
    m = await falar('boleto de papelaria R$ 540 outros', 'venc');
    ok(m.e.salvos.length === 0 && m.e.revisoes.length === 1 && m.e.revisoes[0].titulo === 'Confirme o vencimento', `${origem}: boleto sem vencimento pede o vencimento (${JSON.stringify(m.e.revisoes.map((r) => r.titulo))}, salvos ${m.e.salvos.length})`);
    m = await falar('boleto de luz 180,00 vence dia 25', 'vence');
    ok(m.e.salvos.length === 1 && m.e.salvos[0].kind === 'bill' && /-25$/.test(m.e.salvos[0].due_date), `${origem}: boleto com vencimento dito grava a conta a pagar`);

    /* (3) Eco do prompt de transcrição: "não entendi", sem item no sino. */
    m = await falar('Comando de voz em português do Brasil sobre um lançamento financeiro pessoal: gasto, receita, boleto ou compra.', 'eco');
    ok(m.e.salvos.length === 0 && m.e.revisoes.length === 0 && m.e.falhas.join() === 'nao_entendi', `${origem}: eco do prompt vira "não entendi" (${JSON.stringify(m.e.revisoes.map((r) => r.titulo))} ${m.e.falhas.join()})`);

    /* (4) "pila" e "conto" depois do número são reais cheios, nunca centavos. */
    for (const [n, [frase, valor]] of [['mercado 395 pila no pix', 395], ['netflix 105 conto no débito', 105], ['padaria 12 conto no pix', 12], ['mercado 1500 contos no pix', 1500]].entries()) {
      m = await falar(frase, 'giria' + n);
      const visto = m.e.salvos[0]?.amount;
      ok(visto === valor && m.e.salvos.length === 1 && m.e.revisoes.length === 0, `${origem}: "${frase}" é R$ ${valor} (obtido ${visto})`);
    }


    /* Lote 6.1: o débito é a forma de pagamento em uma entrada. */
    m = await falar('recebi 431 reais do presente da tia no débito investimentos', 'entrada-debito');
    ok(m.e.salvos.length === 1 && m.e.salvos[0].type === 'in' && m.e.salvos[0].payment_method === 'debit', origem + ': entrada no débito grava com direção de entrada');
    m = await falar('paguei 50 reais da padaria no débito', 'saida-debito');
    ok(m.e.salvos.length === 1 && m.e.salvos[0].type === 'out' && m.e.salvos[0].payment_method === 'debit', origem + ': pagamento no débito continua saída');

    /* Lote 6.2: entrada no cartão vai para revisão mesmo que só o nome do cartão tenha sido dito. */
    for (const [n, frase] of [
      'estorno de 73 reais da loja do Zé no Nubank alimentação',
      'no Nubank estorno de 73 reais da loja do Zé alimentação',
      'estorno do Nubank de 73 reais da loja do Zé alimentação',
      'caiu estorno de 73 reais na fatura do Nubank alimentação',
      'reembolso de 40 reais da farmácia via Nubank saúde',
      'reembolso de 40 reais da farmácia no C6',
      'reembolso de 40 reais da farmácia no cartão C6',
    ].entries()) {
      m = await falar(frase, 'estorno' + n);
      ok(m.e.salvos.length === 0 && m.e.revisoes.length === 1 && m.e.revisoes[0].titulo === 'Não consegui salvar', origem + ': estorno no cartão vai ao sino sem RPC (' + frase + ')');
    }
    /* Achado A do Lynx (27/11): o cartão como sujeito e qualquer flexão do verbo, por regra (radical). */
    for (const [n, frase] of [
      'Nubank me estornou 73 reais da loja do Zé alimentação', 'o Nubank estornou 73 reais da loja do Zé alimentação',
      'o Nubank estornaram 73 reais da loja do Zé alimentação', 'C6 me reembolsou 40 reais da farmácia saúde',
      'o C6 reembolsaram 40 reais da farmácia saúde', 'Nubank devolveu 73 reais da loja do Zé alimentação',
      'o C6 me devolveram 40 reais da farmácia saúde', 'Nubank estornando 73 reais da loja do Zé alimentação',
    ].entries()) {
      m = await falar(frase, 'estorno-sujeito-' + n);
      ok(m.e.salvos.length === 0 && m.e.revisoes.length === 1, origem + ': estorno com o cartão como sujeito vai ao sino e não grava (' + frase + ')');
    }
    m = await falar('reembolso de 40 reais da farmácia no pix', 'estorno-pix');
    ok(m.e.salvos.length === 1 && m.e.salvos[0].type === 'in' && m.e.salvos[0].payment_method === 'pix', origem + ': reembolso em pix continua entrada no caixa');

    /* Lote 6.3: o nome da carteira não consome a data da transação. */
    m = await rodar(origem, (x) => ({ local: null, servidor: x.servidorDiz('mercado 49,99 no pix carteira Boleto dia 5') }),
      { requestId: 'data-carteira-' + origem, dataCaptura: '2026-11-18' });
    ok(m.e.salvos.length === 1 && m.e.salvos[0].kind === 'transaction' && m.e.salvos[0].occurred_on === '2026-11-05' && m.e.salvos[0].wallet_id === 'boleto',
      origem + ': transação na carteira Boleto mantém a data dita');
    m = await falar('boleto de internet 59,90 carteira Boleto vence dia 25', 'boleto-na-carteira');
    ok(m.e.salvos.length === 1 && m.e.salvos[0].kind === 'bill' && m.e.salvos[0].wallet_id === 'boleto' && /-25$/.test(m.e.salvos[0].due_date),
      origem + ': boleto fora do nome da carteira conserva o vencimento');

    /* Lote 6.4 e 6.6: categoria dita tem prioridade sobre apelido ou palavra da descrição. */
    for (const [n, [frase, categoria, descricao]] of [
      ['paguei R$ 467 na padaria do João no débito outros', 'Outros', 'Padaria do João'],
      ['papelaria 50 reais no débito lazer', 'Lazer', 'Papelaria'],
      ['gastei R$ 540,98 na loja do Zé no débito academia', 'Academia', 'Loja do Zé'],
      ['Uber 30 reais pets', 'Pets', 'Uber'],
    ].entries()) {
      m = await falar(frase, 'categoria-dita' + n);
      ok(m.e.salvos.length === 1 && m.e.salvos[0].category === categoria && m.e.salvos[0].description === descricao,
        origem + ': categoria dita decide o campo e sai da descrição (' + frase + ')');
    }
    m = await falar('papelaria 50 reais no crédito C6 lazer parcelado', 'categoria-parcelamento');
    ok(m.e.salvos.length === 0 && m.e.revisoes[0]?.titulo === 'Confirme o parcelamento',
      origem + ': categoria dita deixa aparecer a revisão de parcelamento');

    /* Lote 6.9: o vencimento pertence ao calendário e não participa da leitura do valor. */
    for (const [n, [frase, valor, dia]] of [
      ['boleto de padaria do João 3337 alimentação carteira Boleto vence dia 25', 33.37, '-25'],
      ['boleto de internet 2948 vence em 25/12', 29.48, '-12-25'],
      ['boleto de luz 180 reais vence dia 25', 180, '-25'],
      ['boleto de luz R$ 180 vence dia 25', 180, '-25'],
      ['boleto de mercado r$ 180 alimentação vence dia 25', 180, '-25'],
    ].entries()) {
      m = await falar(frase, 'vencimento-valor' + n);
      ok(m.e.salvos.length === 1 && m.e.salvos[0].kind === 'bill' && m.e.salvos[0].amount === valor && m.e.salvos[0].due_date.endsWith(dia),
        origem + ': grava o valor e o vencimento em campos distintos (' + frase + ')');
    }
    m = await falar('boleto de internet vence dia 25', 'vencimento-sem-valor');
    ok(m.e.salvos.length === 0 && m.e.revisoes[0]?.titulo === 'Não encontrei o valor',
      origem + ': boleto sem preço não usa o dia de vencimento como valor');
    m = await falar('boleto de internet 18,99 e farmácia 20 reais vence dia 25', 'vencimento-dois-valores');
    ok(m.e.salvos.length === 0 && m.e.revisoes[0]?.titulo === 'Confirme o valor que ouvi',
      origem + ': duas quantias continuam pedindo revisão');

    /* Lote 6, decisão 1: se só a categoria descreve a fala, ela vira a descrição. */
    for (const [n, [frase, categoria, cartao]] of [
      ['comprei 119 no pix transporte', 'Transporte'],
      ['comprei 119 no pix categoria transporte', 'Transporte'],
      ['coisa 214 no pix moradia', 'Moradia'],
      ['paguei 89,90 no pix categoria academia', 'Academia'],
      ['comprei 119 no crédito C6 categoria transporte', 'Transporte', 'c6'],
      ['boleto de R$ 739,61 pets vence dia 25', 'Pets'],
    ].entries()) {
      m = await falar(frase, 'categoria-descricao' + n);
      ok(m.e.salvos.length === 1 && m.e.salvos[0].category === categoria && m.e.salvos[0].description === categoria && m.e.salvos[0].card_id === cartao,
        origem + ': categoria preenche a descrição ausente (' + frase + '): ' + JSON.stringify({ salvos: m.e.salvos, revisoes: m.e.revisoes.map((r) => r.titulo) }));
    }
    for (const [n, frase] of [
      'paguei R$ 89,90 no pix categoria Outros',
      'boleto de coisa 572 reais outros vence dia 25',
      'boleto de 3337 outros carteira Boleto vence dia 5',
    ].entries()) {
      m = await falar(frase, 'categoria-descricao-outros' + n);
      ok(m.e.salvos.length === 0 && m.e.revisoes[0]?.titulo === 'Qual a descrição?',
        origem + ': Outros sem descrição continua no sino (' + frase + ')');
    }

    m = await rodar(origem, (x) => ({ local: 'comprei 119 no pix categoria transporte', servidor: x.servidorFalha('nao_entendi', 422) }),
      { requestId: 'categoria-descricao-local-' + origem });
    ok(m.e.envios === 0 && m.e.salvos.length === 1 && m.e.salvos[0].description === 'Transporte',
      origem + ': categoria padrão dita com clareza aproveita a transcrição do aparelho');

    /* Lote 6, decisão 2: crédito genérico usa o único cartão da carteira. */
    const unicoCartao = [{ id: 'c6', name: 'C6 Bank', bank: 'C6', wallet_id: 'w' }];
    const falarComUmCartao = (frase, n) => rodar(origem, (x) => ({ local: null, servidor: x.servidorDiz(frase), cartoes: unicoCartao }),
      { requestId: 'cartao-unico-' + origem + '-' + n });
    for (const [n, frase] of [
      'comprei no crédito 478 reais na loja do Zé alimentação',
      'mercado 18,99 no crédito alimentação',
      'comprei no crédito R$ 478,00 na loja do Zé alimentação',
      'mercado 18,99 no crédito categoria alimentação',
      'comprei no crédito mercado 50 reais alimentação',
      'paguei no crédito na loja do Zé 478 reais alimentação',
      'paguei no crédito na padaria 50 reais alimentação',
      'mercado 90 reais no crédito parcelado em 3 vezes alimentação',
      'paguei 84,76 no crédito pets né',
      'caixa de cerveja 80 reais no crédito',
      'caixa de som 150 reais no crédito lazer',
      'tênis original 300 reais no crédito outros',
      'passagem para Porto Seguro 800 reais no crédito',
      'compras no Carrefour 50 reais no crédito C6 alimentação',
      'blusa na Renner 120 reais no crédito lazer',
      'comprei na Americanas 90 reais no crédito lazer',
      'comprei no Magalu 400 reais no crédito lazer',
      'comprei na Havan 150 reais no crédito lazer',
      'comprei no Assaí 250 reais no crédito alimentação',
      'lanche no Bradesco 30 reais no crédito alimentação',
      'comprei no Itaú mercado 50 reais no crédito alimentação',
      'almoço perto do Santander 40 reais no crédito alimentação',
    ].entries()) {
      m = await falarComUmCartao(frase, n);
      ok(m.e.salvos.length === 1 && m.e.salvos[0].card_id === 'c6' && m.e.salvos[0].payment_method === 'credit',
        origem + ': cartão único escolhido para crédito genérico (' + frase + ')');
    }

    /* Lista de emissores após marcador e “cartão X” indicam o cartão dito. */
    for (const [n, frase] of [
      'uber 30 reais via app no crédito transporte',
      'lanche 40 reais via iFood no crédito alimentação',
      'presente 50 reais no crédito no nome da Maria',
      'mercado 18,99 no crédito na Pernambucanas alimentação', 'mercado 18,99 no crédito via Itaú alimentação',
      'paguei 50 reais no cartão Atacadão alimentação', 'mercado 18,99 no crédito no Itaú',
      'mercado 18,99 no crédito na Caixa', 'mercado 18,99 no crédito do Bradesco', 'mercado 18,99 no crédito em Inter',
      'mercado 18,99 no crédito do Mercado Pago', 'mercado 18,99 no cartão do Carrefour',
      'mercado 18,99 no cartão Carrefour', 'mercado 18,99 no crédito pelo Santander',
      'mercado 50 reais no crédito Bradesco alimentação', 'mercado 50 reais no crédito Magalu alimentação',
      'mercado 50 reais no crédito da Marisa alimentação', 'mercado 50 reais no crédito Americanas alimentação',
      'mercado 50 reais no crédito Assaí alimentação', 'mercado 50 reais no cartão CartãoFictício alimentação',
      'mercado C6 50 reais no crédito via Itaú alimentação',
      'mercado 50 reais no crédito em nome do Itaú alimentação',
      'mercado 50 reais no crédito via o Itaú alimentação',
      'mercado 50 reais via o Itaú no crédito alimentação',
      'mercado 50 reais no crédito via a Caixa alimentação',
      'mercado 50 reais no crédito via a Renner lazer',
      'mercado 50 reais no crédito pelo o Itaú alimentação',
      'mercado 50 reais no crédito do banco Itaú alimentação',
      'mercado 50 reais no crédito banco Itaú alimentação',
      'mercado 50 reais no crédito em nome do o Itaú alimentação',
      'mercado 50 reais no crédito em nome de os banco Itaú alimentação',
      'mercado 50 reais no cartão as Renner alimentação',
      'mercado 50 reais no crédito via Banco do Brasil alimentação',
      'mercado 50 reais no crédito via C6 ou o Itaú alimentação',
      ...['pelo', 'pela', 'do', 'da', 'no', 'na'].map((ligacao) =>
        'mercado 50 reais no crédito ' + ligacao + ' o banco Itaú alimentação'),
      'mercado 50 reais no crédito, via Itaú alimentação',
      'comprei no crédito mercado 50 reais via Itaú alimentação',
      'comprei no crédito mercado 50 reais no Itaú alimentação',
      'comprei no crédito mercado cinquenta reais na Renner alimentação',
      'comprei no crédito mercado 50,75 Visa alimentação',
      'comprei no crédito mercado R$ 50 no C6 alimentação',
      'comprei no crédito mercado 50 reais no Banco do Brasil alimentação',
      'comprei no crédito mercado 50 reais cartão Atacadão alimentação',
      'mercado 50 reais no crédito, Itaú alimentação',
    ].entries()) {
      m = await falarComUmCartao(frase, 'nome-dito-' + n);
      ok(m.e.salvos.length === 0 && m.e.revisoes[0]?.titulo === 'Qual cartão?',
        origem + ': cartão dito que não existe pergunta qual (' + frase + ')');
    }
    for (const [n, frase] of [
      'compras no Carrefour 50 reais no crédito Nubank alimentação',
      'Riachuelo 100 reais no crédito Nubank lazer',
    ].entries()) {
      m = await falar(frase, 'cartao-dito-vence-lugar-' + n);
      ok(m.e.salvos.length === 1 && m.e.salvos[0].card_id === 'nu',
        origem + ': cartão cadastrado dito após marcador vence loja ou via descrição (' + frase + ')');
    }
    for (const [n, frase] of [
      'uber 30 reais via app no crédito Nubank',
      'comprei via site 100 reais no crédito Nubank lazer',
    ].entries()) {
      /* Decisão E do autor (28/11): "via app"/"via site" não contradiz o cartão dito. */
      m = await falar(frase, 'marcador-forte-desconhecido-' + n);
      ok(m.e.salvos.length === 1 && m.e.salvos[0].card_id === 'nu' && m.e.revisoes.length === 0,
        origem + ': via comum não contradiz o cartão dito (' + frase + ')');
    }
    const cartoesCarrefourENubank = [
      { id: 'car', name: 'Carrefour', bank: 'Carrefour', wallet_id: 'w' },
      { id: 'nu', name: 'Nubank', bank: 'Nubank', wallet_id: 'w' },
    ];
    m = await rodar(origem, (x) => ({
      local: null,
      servidor: x.servidorDiz('compras no Carrefour 50 reais no crédito Nubank alimentação'),
      cartoes: cartoesCarrefourENubank,
    }), { requestId: 'cartao-marcador-vence-outro-cadastrado-' + origem });
    ok(m.e.salvos.length === 1 && m.e.salvos[0].card_id === 'nu',
      origem + ': cartão dito após marcador vence outro cartão cadastrado citado como lugar');
    /* Achado D do Lynx e P3-1 do T7 (27/11): parcelamento não entra na descrição. */
    for (const [n, [frase, nome, parcelas]] of [
      ['mercado 90 reais no crédito parcelado em 3 vezes alimentação', 'Mercado', 3],
      ['gastei 642 reais na papelaria no crédito saúde em 3 vezes na carteira Pessoal', 'Papelaria', 3],
      ['farmácia 120 reais no crédito em 4x saúde', 'Farmácia', 4],
      ['mercado 90 reais no crédito parcelado em três vezes alimentação', 'Mercado', 3],
    ].entries()) {
      m = await falarComUmCartao(frase, 'parcelado-' + n);
      const g = m.e.salvos[0];
      ok(g && g.description === nome && g.installments === parcelas,
        origem + ': parcelamento fora da descrição (' + frase + ' -> ' + JSON.stringify(g && { d: g.description, p: g.installments }) + ')');
    }
    m = await falarComUmCartao('mercado 90 reais no crédito C6 em 3 parcelas alimentação', 'em-parcelas');
    const compraEmParcelas = m.e.salvos[0];
    ok(m.e.salvos.length === 1 && compraEmParcelas.kind === 'installment' && compraEmParcelas.installments === 3 &&
      compraEmParcelas.card_id === 'c6' && compraEmParcelas.amount === 90 && compraEmParcelas.description === 'Mercado',
      origem + ': em 3 parcelas fica no parcelamento e sai da descrição (' + compraEmParcelas?.description + ')');
    m = await falar('comprei no crédito mercado 50 reais no Nubank alimentação', 'emissor-avulso-cadastrado');
    ok(m.e.salvos.length === 0 && m.e.revisoes[0]?.titulo === 'Qual cartão?' && !m.e.revisoes[0]?.rascunho?.cartaoId,
      origem + ': emissor após valor sem marcador é só possível cartão e fica sem seleção');
    m = await rodar(origem, (x) => ({
      local: null,
      servidor: x.servidorDiz('mercado 50 reais no crédito Nubank Mastercard alimentação'),
      cartoes: [...unicoCartao, { id: 'num', name: 'Nubank Mastercard', bank: 'Nubank', wallet_id: 'w' }],
    }), { requestId: 'bandeira-no-nome-marcado-' + origem });
    ok(m.e.salvos.length === 1 && m.e.salvos[0].card_id === 'num',
      origem + ': bandeira dentro do nome completo continua sob o marcador');
    m = await falar('mercado 18,99 no crédito alimentação', 'cartoes-multiplos');
    ok(m.e.salvos.length === 0 && m.e.revisoes[0]?.titulo === 'Qual cartão?',
      origem + ': dois cartões exigem escolha');
    m = await falarComUmCartao('mercado 18,99 no crédito Itaú', 'desconhecido-sem-preposicao');
    ok(m.e.salvos.length === 0 && m.e.revisoes[0]?.titulo === 'Qual cartão?',
      origem + ': emissor conhecido sem preposição ainda pede o cartão cadastrado');
    m = await falarComUmCartao('mercado 18,99 no crédito via C6', 'cadastrado-via');
    ok(m.e.salvos.length === 1 && m.e.salvos[0].card_id === 'c6', origem + ': aceita o cartão cadastrado citado com via');
    for (const [frase, id] of [
      ['mercado 50 reais no crédito via o Nubank alimentação', 'nu'],
      ['mercado 50 reais no crédito via o C6 alimentação', 'c6'],
    ]) {
      m = await falar(frase, 'artigo-' + id);
      ok(m.e.salvos.length === 1 && m.e.salvos[0].card_id === id,
        origem + ': via com artigo escolhe o cartão (' + frase + ')');
    }
    const cartaoViagens = [{ id: 'vp', name: 'Viagens Platinum', bank: 'C6', wallet_id: 'w' }];
    for (const [n, frase] of [
      'mercado 50 reais no cartão Viagens alimentação',
      'mercado 50 reais no crédito via Viagens alimentação',
    ].entries()) {
      m = await rodar(origem, (x) => ({ local: null, servidor: x.servidorDiz(frase), cartoes: cartaoViagens }),
        { requestId: 'cartao-abreviado-' + origem + '-' + n });
      ok(m.e.salvos.length === 1 && m.e.salvos[0].card_id === 'vp',
        origem + ': nome abreviado de cartão cadastrado volta a gravar (' + frase + ')');
    }
    m = await rodar(origem, (x) => ({
      local: null,
      servidor: x.servidorDiz('mercado 50 reais no cartão Platinum alimentação'),
      cartoes: cartaoViagens,
    }), { requestId: 'cartao-sufixo-' + origem });
    ok(m.e.salvos.length === 0 && m.e.revisoes[0]?.titulo === 'Qual cartão?',
      origem + ': sufixo fora do começo do nome pede cartão');
    const cartaoBradesco = { id: 'brad', name: 'Bradesco', bank: 'Bradesco', wallet_id: 'w' };
    const cartaoCarrefour = { id: 'car', name: 'Carrefour', bank: 'Carrefour', wallet_id: 'w' };
    const cartaoCasa = { id: 'casa', name: 'Casa', bank: 'Itaú', wallet_id: 'w' };
    const cartaoComBancoNoNome = { id: 'abc', name: 'Banco ABC', bank: 'Banco ABC', wallet_id: 'w' };
    for (const [n, [frase, cartoes, id]] of [
      ['lanche no Bradesco 30 reais no crédito alimentação', [...unicoCartao, cartaoBradesco], null],
      ['compras no Carrefour 50 reais no crédito alimentação', [...unicoCartao, cartaoCarrefour], null],
      ['material pra casa 80 reais no crédito lazer', [...unicoCartao, cartaoCasa], null],
      ['material pra casa 80 reais no crédito lazer', [cartaoCasa], 'casa'],
      ['lanche 30 reais no crédito Bradesco alimentação', [...unicoCartao, cartaoBradesco], 'brad'],
      ['material 80 reais no cartão Casa lazer', [...unicoCartao, cartaoCasa], 'casa'],
      ['material 80 reais no crédito via Casa lazer', [...unicoCartao, cartaoCasa], 'casa'],
      ['mercado no cartão Viagens 50 reais alimentação', [...unicoCartao, ...cartaoViagens], 'vp'],
      ['mercado 50 reais no cartão Viagens alimentação', [...unicoCartao, ...cartaoViagens], 'vp'],
      ['mercado no cartão do Banco ABC 50 reais alimentação', [...unicoCartao, cartaoComBancoNoNome], 'abc'],
    ].entries()) {
      m = await rodar(origem, (x) => ({ local: null, servidor: x.servidorDiz(frase), cartoes }),
        { requestId: 'cartao-ou-lugar-' + origem + '-' + n });
      if (id) {
        ok(m.e.salvos.length === 1 && m.e.salvos[0].card_id === id,
          origem + ': marcador explícito ou cartão único (' + frase + ')');
      } else {
        ok(m.e.salvos.length === 0 && m.e.revisoes[0]?.titulo === 'Qual cartão?' && !m.e.revisoes[0]?.rascunho?.cartaoId,
          origem + ': nome antes do valor sem marcador é lugar (' + frase + ')');
      }
    }
    const cartaoMercadoPago = [{ id: 'mp', name: 'Mercado Pago', bank: 'Mercado Pago', wallet_id: 'w' }];
    m = await rodar(origem, (x) => ({
      local: null,
      servidor: x.servidorDiz('compras no Carrefour 50 reais no crédito Mercado Pago'),
      cartoes: cartaoMercadoPago,
    }), { requestId: 'cartao-mp-dito-' + origem });
    ok(m.e.salvos.length === 1 && m.e.salvos[0].card_id === 'mp',
      origem + ': Mercado Pago dito após marcador grava mesmo com loja na descrição');
    for (const [n, frase] of [
      'mercado 50 reais no crédito Nubank alimentação',
      'mercado 50 reais no crédito via Itaú',
      'mercado 50 reais no crédito via o Itaú alimentação',
      'mercado 50 reais no crédito em nome do Itaú',
      'mercado 50 reais no crédito Caixa alimentação',
    ].entries()) {
      m = await rodar(origem, (x) => ({ local: null, servidor: x.servidorDiz(frase), cartoes: cartaoMercadoPago }),
        { requestId: 'cartao-mp-outro-' + origem + '-' + n });
      ok(m.e.salvos.length === 0 && m.e.revisoes[0]?.titulo === 'Qual cartão?',
        origem + ': match parcial de Mercado Pago não engole outro emissor dito (' + frase + ')');
    }
    const cartaoSemBank = [{ id: 'leg', name: 'Nubank Antigo', wallet_id: 'w' }];
    m = await rodar(origem, (x) => ({ local: null, servidor: x.servidorDiz('mercado 18,99 no cartão Nubank Antigo alimentação'), cartoes: cartaoSemBank }),
      { requestId: 'cartao-sem-bank-' + origem });
    ok(m.e.salvos.length === 1 && m.e.salvos[0].card_id === 'leg',
      origem + ': cartão em cache sem bank continua gravando');

    /* Lote 7.7: um milhar pronunciado por extenso tem valor inteiro. */
    for (const [n, [frase, valor]] of [
      ['mercado seis mil novecentos e quinze no pix alimentação', 6915],
      ['mercado mil duzentos e noventa e dois no pix alimentação', 1292],
      ['aluguel mil e quinhentos reais', 1500],
      ['mercado mil reais no pix alimentação', 1000],
    ].entries()) {
      m = await falar(frase, 'mil-extenso' + n);
      ok(m.e.salvos.length === 1 && m.e.salvos[0].amount === valor && m.e.revisoes.length === 0,
        origem + ': milhar dito por extenso mantém a quantia (' + frase + ')');
    }
    for (const [n, frase] of ['bolo de mil folhas no pix alimentação', 'comprei um mil folhas no pix alimentação', 'comprei dois mil folhas no pix alimentação', 'mercado 45 mil reais'].entries()) {
      m = await falar(frase, 'mil-ambiguo' + n);
      ok(m.e.salvos.length === 0 && m.e.revisoes[0]?.titulo === 'Confirme o valor que ouvi',
        origem + ': mil sem numeral claro mantém a revisão (' + frase + ')');
    }
    /* Decisão do autor (achado C, 27/11): "N mil <palavra>" sem reais, real, conto ou pila vai ao sino, por regra. */
    for (const [n, frase] of ['loja dois mil grau no pix', 'mercado duas mil caixas no pix', 'papelaria três mil folhas no pix', 'oficina cinco mil parafusos no pix', 'comprei dois mil, caixas no pix outros', 'mercado mil, duzentos e noventa e dois no pix alimentação'].entries()) {
      m = await falar(frase, 'mil-palavra' + n);
      ok(m.e.salvos.length === 0 && m.e.revisoes[0]?.titulo === 'Confirme o valor que ouvi',
        origem + ': mil seguido de palavra sem moeda vai ao sino (' + frase + ')');
    }
    for (const [n, [frase, valor]] of [['aluguel dois mil reais no pix', 2000], ['mercado seis mil novecentos e quinze no pix', 6915], ['mercado mil e duzentos no pix', 1200]].entries()) {
      m = await falar(frase, 'mil-valor' + n);
      ok(m.e.salvos.length === 1 && m.e.salvos[0].amount === valor,
        origem + ': milhar por extenso continua gravando (' + frase + ' -> ' + JSON.stringify(m.e.salvos[0]?.amount ?? m.e.revisoes[0]?.titulo) + ')');
    }

    /* Lote 7.8: três casas por grupo indicam milhar, duas casas indicam centavos. */
    for (const [n, [frase, valor]] of [
      ['mercado 6.006 no pix alimentação', 6006],
      ['mercado 521.65 no pix alimentação', 521.65],
      ['mercado 1.234.567 no pix alimentação', 1234567],
      ['mercado 1.234,50 no pix alimentação', 1234.50],
    ].entries()) {
      m = await falar(frase, 'mil-ponto' + n);
      ok(m.e.salvos.length === 1 && m.e.salvos[0].amount === valor && m.e.revisoes.length === 0,
        origem + ': agrupamento mantém o valor (' + frase + ')');
    }
    for (const [n, frase] of ['mercado 6,006 refeições', 'mercado 1234.567 no pix alimentação', 'mercado 6.006 e farmácia 521.65', 'mercado 6.006 e farmácia 20 no pix alimentação'].entries()) {
      m = await falar(frase, 'mil-ponto-ambiguo' + n);
      ok(m.e.salvos.length === 0 && m.e.revisoes[0]?.titulo === 'Confirme o valor que ouvi',
        origem + ': formato inválido ou duas quantias mantém revisão (' + frase + ')');
    }

    /* Lote 7.10: o ponto final da fala não vira separador monetário. */
    for (const [n, [frase, valor, tipo]] of [
      ['recebi 6181 do freela salário', 61.81, 'in'],
      ['Recebi. 6181. do freela salário', 61.81, 'in'],
      ['Ganhei. 521.65. da venda da bicicleta outros', 521.65, 'in'],
      ['Paguei. 6.006. no mercado alimentação', 6006, 'out'],
    ].entries()) {
      m = await falar(frase, 'valor-pontuacao' + n);
      ok(m.e.salvos.length === 1 && m.e.salvos[0].amount === valor && m.e.salvos[0].type === tipo,
        origem + ': pontuação conserva valor e direção (' + frase + ')');
    }
    m = await falar('Recebi. 6181.', 'valor-pontuacao-parcial');
    ok(m.e.salvos.length === 0 && m.e.revisoes[0]?.titulo === 'Qual categoria?' &&
      m.e.revisoes[0].rascunho?.valor === 61.81 && m.e.revisoes[0].rascunho?.tipo === 'in',
      origem + ': fala curta pontuada leva valor e direção corretos ao sino');

    /* Lote 7, decisão 3: quatro dígitos nus terminados em 00 são reais cheios. */
    for (const [n, [frase, valor, tipo]] of [
      ['recebi 1500 de freela', 1500, 'in'],
      ['mercado 1000 no pix alimentação', 1000, 'out'],
      ['mercado 2997 no pix alimentação', 29.97, 'out'],
      ['mercado 100 no pix alimentação', 100, 'out'], // decisão H (28/11): era 1
    ].entries()) {
      m = await falar(frase, 'inteiro-redondo' + n);
      ok(m.e.salvos.length === 1 && m.e.salvos[0].amount === valor && m.e.salvos[0].type === tipo,
        origem + ': a exceção de quatro dígitos respeita a quantia (' + frase + ')');
    }
    m = await falar('mercado R$ 2500 no pix', 'inteiro-com-simbolo');
    ok(m.e.salvos.length === 0 && m.e.revisoes[0]?.titulo === 'Confirme o valor que ouvi',
      origem + ': com R$ explícito o inteiro sem separador continua pedindo revisão');

    /* Lote 6.9, recorrência: o dia reservado à série fica fora da quantia. Decisão do autor (27/11/2026): a
       série nasce no dia dito. O dia de hoje nunca já passou; o harness só desloca Date.now, então o teste
       usa o relógio real. */
    const agora = new Date();
    const hojeISOteste = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}-${String(agora.getDate()).padStart(2, '0')}`;
    const extenso = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze',
      'dezesseis', 'dezessete', 'dezoito', 'dezenove', 'vinte', 'vinte e um', 'vinte e dois', 'vinte e três', 'vinte e quatro', 'vinte e cinco',
      'vinte e seis', 'vinte e sete', 'vinte e oito', 'vinte e nove', 'trinta', 'trinta e um'][agora.getDate()];
    for (const [n, [frase, valor]] of [
      [`aluguel 1500 todo mês dia ${agora.getDate()}`, 1500],
      [`aluguel 925 todo mês no dia ${extenso}`, 9.25],
    ].entries()) {
      m = await falar(frase, 'dia-da-serie-' + n);
      ok(m.e.salvos.length === 1 && m.e.salvos[0].amount === valor && m.e.salvos[0].recurring === true,
        origem + ': dia da série não vira segundo valor (' + frase + ')');
      ok(m.e.salvos[0].occurred_on === hojeISOteste, origem + ': a série nasce no dia dito (' + frase + ' -> ' + m.e.salvos[0].occurred_on + ')');
    }
    if (agora.getDate() > 1) {
      m = await falar('aluguel 1500 todo mês dia 1', 'dia-da-serie-passou');
      ok(m.e.salvos.length === 0 && m.e.revisoes[0]?.titulo === 'Confirme a data', origem + ': dia da série que já passou pede a data');
    }
  }

  /* Paridade: mesma fala, mesma decisão e mesmos efeitos nas duas entradas. */
  // Value alone does not prove that the name survived transcription.
  const PARCIAL = 'credito R$53,54 no credito C6, categoria Alimentacao';
  const COMPLETA = 'Merenda R$53,54 no credito C6, categoria Alimentacao';
  for (const origem of ['app', 'widget']) {
    let m = await rodar(origem, (x) => ({ local: PARCIAL, servidor: x.servidorDiz(COMPLETA) }));
    ok(m.e.localChamadas === 1 && m.e.envios === 1 && m.e.salvos.length === 1 && m.e.salvos[0].description.toLowerCase().startsWith('merenda'), `${origem}: parcial local tenta servidor e salva Merenda da fala completa`);
    const merenda = m.e.salvos[0];
    ok(merenda.amount === 53.54 && merenda.category === 'Alimentação' && merenda.card_id === 'c6' && merenda.payment_method === 'credit', `${origem}: mantém R$ 53,54, Alimentacao e cartao C6 no credito`);

    // Metadados parciais vão para o sino, onde a pessoa informa a descrição.
    for (const daFila of [false, true]) {
      m = await rodar(origem, (x) => ({ local: PARCIAL, servidor: x.servidorDiz(PARCIAL) }), { daFila });
      ok(m.e.envios === 1 && m.e.salvos.length === 0, `${origem}${daFila ? ' fila' : ''}: parcial local e do servidor nao chamam RPC`);
      const item = m.e.revisoes[0];
      ok(m.e.revisoes.length === 1 && item.titulo === 'Qual a descrição?' && item.transcricao === PARCIAL && item.rascunho.descricao === undefined && item.rascunho.valor === 53.54,
        origem + ': preserva valor e transcrição no sino com descrição em branco');
      ok(m.desfecho.revisaoNoSino?.requestId === 'r-' + origem && !m.desfecho.repetir && m.e.apagados === 1,
        origem + ': revisão persistida antes de consumir o áudio');
      if (daFila) {
        ok(m.e.removidas.includes('r-' + origem), `${origem}: a fala parcial sai da fila e nao sera reprocessada`);
        const novaFala = await rodar(origem, () => ({ local: COMPLETA, servidor: new Error('nao deveria enviar') }), { requestId: 'nova-' + origem });
        ok(novaFala.e.envios === 0 && novaFala.e.salvos.length === 1 && novaFala.e.salvos[0].description.toLowerCase().startsWith('merenda'), `${origem}: novo toque usa outra captura e request_id`);
      }
    }
  }

  const guard = montar('app').confiabilidade;
  for (const texto of [
    'Recarga de credito R$ 20,00',
    'Credito do celular R$ 20,00',
    'Pagamento de internet R$ 75,00',
  ]) ok(guard.transcricaoTemNomeInformativo(texto), `nome legitimo preservado: ${texto}`);
  ok(!guard.transcricaoTemNomeInformativo(PARCIAL), 'metadado de cartao/categoria sem nome fica incompleto');
  ok(guard.transcricaoTemNomeInformativo(COMPLETA), 'Merenda continua como nome com metadado de categoria');
  ok(guard.transcricaoTemNomeInformativo('Credito Maestri R$53,54 no credito C6, categoria Outros'), 'Credito Maestri nao confunde o estabelecimento com o cartao');
  ok(guard.transcricaoTemNomeInformativo('Credito Netflix R$53,54 no credito C6, categoria Assinaturas'), 'Credito Netflix nao confunde o estabelecimento com o cartao');
  for (const origem of ['app', 'widget']) {
    const texto = 'Credito Maestri R$53,54 no credito C6, categoria Alimentacao';
    const m = await rodar(origem, () => ({ local: texto, servidor: new Error('nao deveria enviar') }));
    ok(m.e.envios === 0 && m.e.salvos.length === 1 && /maestri/i.test(m.e.salvos[0].description), `${origem}: Credito Maestri continua sendo nome valido`);
  }
  const reciboFalhou = await rodar('widget', (x) => ({ local: PARCIAL, servidor: x.servidorDiz(PARCIAL), falhaRevisao: true }));
  ok(reciboFalhou.e.salvos.length === 0 && reciboFalhou.e.revisoes.length === 1, 'falha ao avisar preserva a captura como revisao, sem RPC');
  ok(reciboFalhou.e.erros.some(([mensagem]) => String(mensagem).includes('revisão foi guardada e o aviso do Android falhou')) && reciboFalhou.e.estados.includes('atencao'), 'falha do recibo tem log e widget em atenção');

  console.log('Paridade app x widget');
  const cenarios = {
    lixoMaisServidorBom: (x) => ({ local: LIXO, servidor: x.servidorDiz('Uber 825 reais no credito C6') }),
    lixoSemRede: () => ({ local: LIXO, servidor: new TypeError('Network request failed') }),
    lixoDoServidor: (x) => ({ local: null, servidor: x.servidorDiz(LIXO) }),
    valorSolto: (x) => ({ local: LIXO, servidor: x.servidorDiz(FALA) }),
    nomeParcial: (x) => ({ local: PARCIAL, servidor: x.servidorDiz(COMPLETA) }),
    ambosParciais: (x) => ({ local: PARCIAL, servidor: x.servidorDiz(PARCIAL) }),
    aparelhoEsgotaPrazo: (x) => ({ local: null, localConsome: true, servidor: x.servidorDiz('...') }),
  };
  for (const [nome, c] of Object.entries(cenarios)) {
    for (const daFila of [false, true]) {
      const a = resumo(await rodar('app', c, { daFila }));
      const w = resumo(await rodar('widget', c, { daFila }));
      ok(a === w, `paridade (${nome}${daFila ? ', retomada' : ''}): botão do app e widget decidem igual`);
    }
  }
  console.log(`\n${aprovadas} checagens ok`);
})().catch((e) => { console.error('FALHOU', e); process.exit(1); });
