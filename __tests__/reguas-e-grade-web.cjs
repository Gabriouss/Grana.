// Web larga (polimento de 07/12/2026): réguas centralizadas e grade CSS da
// Início. Testa os MÓDULOS REAIS (lib/breakpoints.ts e
// components/WidgetGrid.tsx), transpilados em memória.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function carregar(arquivo, mocks) {
  const exports = {};
  const codigo = ts.transpileModule(fs.readFileSync(arquivo, 'utf8'), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true, target: ts.ScriptTarget.ES2022,
  } }).outputText;
  vm.runInNewContext(codigo, { exports, Math, Object, Number, require(nome) {
    if (nome in mocks) return mocks[nome];
    throw new Error('import inesperado: ' + nome);
  } });
  return exports;
}
// Objetos nascem noutro contexto do vm; a cópia por JSON compara só os valores.
const copia = (x) => JSON.parse(JSON.stringify(x));

const RECUO = 16;
const lateral = carregar('lib/painel-lateral.ts', { react: { createContext: () => ({}), useContext: () => 0 } });
const bp = carregar('lib/breakpoints.ts', {
  './theme': { radius: { xl: 20 }, spacing: { md: 12, lg: RECUO } },
  react: { useCallback: (fn) => fn, useState: (v) => [v, () => {}] },
  'react-native': { Platform: { OS: 'web' }, useWindowDimensions: () => ({}) },
  './painel-lateral': lateral,
  './teclado': { useKeyboardHeight: () => 0 },
  './janela-hidratavel': { useJanela: () => ({}) },
  'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
});

// 1. Réguas: centralizadas, sem recuo extra de um lado só.
const ativa = copia(bp.reguasPara(true));
for (const nome of ['cabecalho', 'cabecalhoLista', 'conteudo', 'lista', 'leitura']) {
  const r = ativa[nome];
  assert.equal(r.alignSelf, 'center', `${nome} centralizada`);
  assert.equal(r.width, '100%', `${nome} ocupa a largura até o teto`);
  for (const lado of ['paddingLeft', 'paddingRight', 'marginLeft', 'marginRight']) {
    assert.equal(r[lado], undefined, `${nome} sem ${lado} (nada de ancorar à esquerda)`);
  }
}
assert.equal(ativa.conteudo.maxWidth, 1200);
assert.equal(ativa.cabecalho.maxWidth, 1200 - 2 * RECUO);
assert.equal(ativa.lista.maxWidth, 1200);
assert.equal(ativa.leitura.maxWidth, 1200);
assert.equal(ativa.cabecalhoLista.maxWidth, 1200 - 2 * RECUO);

// Simetria e alinhamento cabeçalho x corpo, na largura útil de 1280, 1440 e
// 1920 (janela menos o trilho de 232). O corpo tem o recuo de 16 POR DENTRO;
// o cabeçalho, por fora. A borda do texto tem de coincidir, e as margens
// esquerda e direita da caixa têm de ser iguais.
const caixa = (largura, teto) => {
  const w = Math.min(largura, teto);
  return { esquerda: (largura - w) / 2, direita: largura - (largura - w) / 2 - w };
};
for (const janela of [1280, 1440, 1920]) {
  const util = janela - 232;
  for (const [corpo, cabeca] of [['conteudo', 'cabecalho'], ['lista', 'cabecalhoLista'], ['leitura', 'cabecalhoLista']]) {
    const c = caixa(util, ativa[corpo].maxWidth);
    const h = caixa(util - 2 * RECUO, ativa[cabeca].maxWidth);
    assert.ok(Math.abs(c.esquerda - c.direita) <= 0.5, `${corpo} simétrico a ${janela}`);
    assert.ok(Math.abs(h.esquerda - h.direita) <= 0.5, `${cabeca} simétrico a ${janela}`);
    assert.equal(RECUO + h.esquerda, c.esquerda + RECUO, `título e corpo de ${corpo} na mesma borda a ${janela}`);
  }
}

// Granachat fixo ao lado: aparece só quando os blocos mantêm 1168 px úteis, e
// aí a régua de 1200 sai. Barra, blocos, painel e respiros somam a janela.
assert.equal(lateral.larguraDoPainel(1823), 0);
for (const janela of [1280, 1440, 1800]) assert.equal(lateral.larguraDoPainel(janela), 0, `sem painel a ${janela}`);
assert.equal(lateral.larguraDoPainel(1824), 360);
assert.equal(lateral.larguraDoPainel(2080), 458);
assert.equal(lateral.larguraDoPainel(2560), 560, 'teto do painel');
for (let janela = 1824; janela <= 3840; janela += 8) {
  const painel = lateral.larguraDoPainel(janela);
  assert.ok(painel >= 360 && painel <= 560, `painel a ${janela}`);
  assert.ok(janela - 16 * 4 - 232 - painel >= 1168, `blocos espremidos a ${janela}`);
}
const comPainel = copia(bp.reguasPara(true, 458));
for (const nome of ['conteudo', 'lista', 'leitura']) {
  assert.equal(comPainel[nome].maxWidth, undefined, `${nome} sem teto ao lado do painel`);
  assert.equal(comPainel[nome].marginRight, 458 + 16);
}
assert.equal(comPainel.cabecalho.maxWidth, undefined);
assert.equal(comPainel.cabecalho.marginRight, undefined, 'o cabeçalho atravessa por cima do painel');

// Fora da web larga, as colunas de sempre.
const inativa = copia(bp.reguasPara(false));
assert.equal(inativa.ativa, false);
assert.deepEqual(inativa.conteudo, copia(bp.colunaConteudo));
assert.deepEqual(inativa.lista, copia(bp.colunaLista));
assert.deepEqual(inativa.leitura, copia(bp.colunaConteudo));
assert.equal(bp.LARGURA_MAXIMA_CONTEUDO, 1440);

const layout = carregar('lib/home-layout.ts', { './supabase': {}, './sessao-offline': {} });
const jsx = { jsx: (type, props, key) => ({ type, props, key }), jsxs: (type, props, key) => ({ type, props, key }), Fragment: 'Fragment' };
let colunas = 3;
const grade = carregar('components/WidgetGrid.tsx', {
  '@/lib/home-layout': layout,
  'react/jsx-runtime': jsx,
  react: {
    useRef: (v) => ({ current: v ?? null }),
    useEffect: () => {},
  },
  'react-native': {
    Platform: { OS: 'web' },
    StyleSheet: { create: (x) => x },
    View: 'View',
  },
  '@/lib/theme': { screenRhythm: { gap: 16 } },
  '@/lib/breakpoints': { useBreakpoint: () => ({ colunas }) },
});
const modelos = {
  essencial: [['saldo', 'categoria', 'atalhos', 'lancamentos'], [[12],[6,6],[12]], ['atalhos', 'saldo', 'categoria', 'lancamentos']],
  metas: [['saldo', 'cofrinhos', 'orcamento', 'categoria', 'boletos'], [[5,7],[4,4,4]]],
  completo: [['saldo', 'cofrinhos', 'atalhos', 'fluxo', 'categoria', 'orcamento', 'credito', 'boletos', 'timeline', 'lancamentos'], [[12],[5,7],[7,5],[4,4,4],[4,8]], ['atalhos', 'saldo', 'cofrinhos', 'fluxo', 'categoria', 'orcamento', 'credito', 'boletos', 'timeline', 'lancamentos']],
};
// O celular tem a sua própria ordem: a geometria da grade não a muda, nem para
// quem nunca personalizou, nem no que é gravado para o APK anterior.
const ORDEM_DO_COMPLETO = modelos.completo[0];
assert.deepEqual(copia(layout.layoutDoUsuario(null)), ORDEM_DO_COMPLETO.map(key => ({ key, visible: true })), 'conta nova no celular');
assert.deepEqual(copia(layout.layoutPadrao()), ORDEM_DO_COMPLETO.map(key => ({ key, visible: true })));
for (const [modelo, [ordem]] of Object.entries(modelos)) {
  const esperado = [...ordem.map(key => ({ key, visible: true })),
    ...ORDEM_DO_COMPLETO.filter(key => !ordem.includes(key)).map(key => ({ key, visible: false }))];
  assert.deepEqual(copia(layout.layoutDoPreset(modelo)), esperado, `gravado para o APK em ${modelo}`);
  assert.deepEqual(copia(layout.layoutDoUsuario({ user_metadata: { home_layout_web: modelo } })), esperado);
}
for (const [modelo, [ordem, linhas, naGrade = ordem]] of Object.entries(modelos)) {
  const config = layout.layoutDoPreset(modelo);
  assert.equal(layout.modeloDoLayout(config), modelo);
  assert.equal(new Set(config.map(b => b.key)).size, 10);
  assert.deepEqual(copia(config.filter(b => b.visible).map(b => b.key)), ordem);
  const widgets = ordem.map(chave => ({ chave, conteudo: chave }));
  const raiz = grade.default({ widgets, modelo });
  const arvore = raiz.type(raiz.props);
  const estilo = copia(arvore.props.style);
  assert.equal(estilo.display, 'grid');
  assert.equal(estilo.gridTemplateColumns, 'repeat(12, minmax(0, 1fr))');
  assert.equal(estilo.gridAutoFlow, 'row');
  assert.equal(estilo.alignItems, 'stretch');
  assert.equal(estilo.rowGap, 16);
  assert.equal(estilo.columnGap, 16);
  assert.deepEqual(copia(arvore.props.children.map(c => c.key)), naGrade);
  const celulas = arvore.props.children.map(c => Object.assign({}, ...c.props.style));
  assert.deepEqual(copia(celulas.map(c => [c.gridRowStart, c.gridColumn])),
    linhas.flatMap((linha, i) => linha.map(n => [i+1, 'span ' + n])));
  for (const linha of linhas) assert.equal(linha.reduce((a,b) => a+b), 12);
  const semMetas = grade.lugaresDoModelo(modelo, ordem.filter(c => c !== 'cofrinhos'));
  for (const faixa of new Set(semMetas.map(c => c.faixa))) {
    assert.equal(semMetas.filter(c => c.faixa === faixa).reduce((a,c) => a + c.colunas, 0), 12);
  }
  colunas = 1;
  const pilha = grade.default({ widgets, modelo });
  assert.deepEqual(pilha.props.children.map(c => c.key), ordem);
  colunas = 2;
  assert.equal(grade.default({ widgets, modelo }).props.children.length, 2);
  colunas = 3;
}
console.log('OK réguas, 3 modelos, faixas completas, celular, tablet e cofrinhos desligados');
