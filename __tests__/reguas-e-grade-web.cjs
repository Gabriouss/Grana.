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
const bp = carregar('lib/breakpoints.ts', {
  './theme': { radius: { xl: 20 }, spacing: { md: 12, lg: RECUO } },
  react: { useCallback: (fn) => fn, useState: (v) => [v, () => {}] },
  'react-native': { Platform: { OS: 'web' }, useWindowDimensions: () => ({}) },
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
assert.equal(ativa.lista.maxWidth, 900);
assert.equal(ativa.leitura.maxWidth, 900);
assert.equal(ativa.cabecalhoLista.maxWidth, 900 - 2 * RECUO);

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

// Fora da web larga, as colunas de sempre.
const inativa = copia(bp.reguasPara(false));
assert.equal(inativa.ativa, false);
assert.deepEqual(inativa.conteudo, copia(bp.colunaConteudo));
assert.deepEqual(inativa.lista, copia(bp.colunaLista));
assert.deepEqual(inativa.leitura, copia(bp.colunaConteudo));
assert.equal(bp.LARGURA_MAXIMA_CONTEUDO, 1440);

// 2. Grade da Início: só 4, 8 e 12 colunas, e a ordem padrão fecha linhas de 12.
const jsx = { jsx: (type, props, key) => ({ type, props, key }), jsxs: (type, props, key) => ({ type, props, key }), Fragment: 'Fragment' };
let colunas = 3;
const estados = [];
let iEstado = 0;
const grade = carregar('components/WidgetGrid.tsx', {
  'react/jsx-runtime': jsx,
  react: {
    useRef: (v) => ({ current: v ?? null }),
    useState: (v) => { const k = iEstado++; if (!(k in estados)) estados[k] = v; return [estados[k], (n) => { estados[k] = typeof n === 'function' ? n(estados[k]) : n; }]; },
    useEffect: () => {},
  },
  'react-native': {
    Platform: { OS: 'web' },
    PanResponder: { create: () => ({ panHandlers: {} }) },
    StyleSheet: { create: (x) => x },
    View: 'View',
  },
  '@expo/vector-icons/Ionicons': { __esModule: true, default: 'Ionicons' },
  '@/lib/theme': { screenRhythm: { gap: 16 }, theme: {}, radius: {}, spacing: { lg: 16, sm: 8 } },
  '@/lib/breakpoints': { useBreakpoint: () => ({ colunas }) },
});
const ordemPadrao = ['saldo', 'cofrinhos', 'atalhos', 'fluxo', 'categoria', 'orcamento', 'credito', 'boletos', 'timeline', 'lancamentos'];
const pesos = ordemPadrao.map(grade.pesoNaGrade);
for (const [i, p] of pesos.entries()) assert.ok([4, 8, 12].includes(p), `${ordemPadrao[i]} em 4, 8 ou 12 (é ${p})`);
assert.equal(grade.pesoNaGrade('saldo'), 4);
assert.equal(grade.pesoNaGrade('cofrinhos'), 8);
// Densidade compacta (07/12/2026): Categorias rápidas é faixa de largura toda,
// e Comprometimento futuro (4) divide a última faixa com Últimos lançamentos (8).
assert.equal(grade.pesoNaGrade('atalhos'), 12);
assert.equal(grade.pesoNaGrade('timeline'), 4);
assert.equal(grade.pesoNaGrade('lancamentos'), 8);
// Na ordem padrão cada faixa fecha em 12 colunas exatas, sem sobra.
let soma = 0;
const fechamentos = [];
for (const [i, p] of pesos.entries()) { soma += p; assert.ok(soma % 4 === 0); if (soma % 12 === 0) fechamentos.push(ordemPadrao[i]); }
assert.deepEqual(fechamentos, ['cofrinhos', 'atalhos', 'categoria', 'boletos', 'lancamentos'], 'cinco faixas de 12 colunas');

// Faixas só com os blocos ativos, na ordem da pessoa (adendo 15, 07/12/2026).
// Em toda combinação cada faixa soma 12 colunas: nenhuma coluna vazia.
const faixasDe = (chaves) => {
  const lugares = copia(grade.montarFaixas(chaves));
  assert.deepEqual(lugares.map((l) => l.chave), chaves, 'a ordem da pessoa é mantida');
  const porFaixa = [];
  for (const l of lugares) (porFaixa[l.faixa] ||= []).push(l);
  porFaixa.forEach((f, i) => assert.equal(f.reduce((a, l) => a + l.colunas, 0), 12, `faixa ${i} de [${chaves}] soma 12`));
  return porFaixa.map((f) => f.map((l) => `${l.chave}:${l.colunas}`).join(' '));
};
const combinacoes = {
  todos: ordemPadrao,
  essencial: ['categoria', 'atalhos', 'lancamentos'],
  completo: ['saldo', 'cofrinhos', 'timeline', 'credito', 'boletos', 'categoria', 'fluxo', 'orcamento', 'lancamentos'],
  metas: ['saldo', 'cofrinhos', 'orcamento', 'categoria', 'boletos'],
  semCofrinhosNemAtalhos: ordemPadrao.filter((c) => c !== 'cofrinhos' && c !== 'atalhos'),
  umBloco: ['saldo'],
  tresBlocos: ['saldo', 'fluxo', 'lancamentos'],
};
const faixas = Object.fromEntries(Object.entries(combinacoes).map(([nome, chaves]) => [nome, faixasDe(chaves)]));
assert.deepEqual(faixas.todos, ['saldo:4 cofrinhos:8', 'atalhos:12', 'fluxo:8 categoria:4', 'orcamento:4 credito:4 boletos:4', 'timeline:4 lancamentos:8']);
assert.deepEqual(faixas.essencial, ['categoria:12', 'atalhos:12', 'lancamentos:12']);
assert.deepEqual(faixas.metas, ['saldo:4 cofrinhos:8', 'orcamento:4 categoria:4 boletos:4']);
assert.deepEqual(faixas.semCofrinhosNemAtalhos, ['saldo:4 fluxo:8', 'categoria:4 orcamento:4 credito:4', 'boletos:6 timeline:6', 'lancamentos:12'], 'dois de 4 viram 6 e 6; um de 8 sozinho vira 12');
assert.deepEqual(faixas.umBloco, ['saldo:12']);
assert.deepEqual(faixas.tresBlocos, ['saldo:4 fluxo:8', 'lancamentos:12']);
assert.deepEqual(copia(grade.montarFaixas([])), []);

// A grade é CSS grid de 12 colunas em faixas: cada linha tem a altura do
// bloco mais alto dela, com o respiro padrão entre faixas.
assert.equal(grade.linhasDaCelula, undefined, 'sem linhas de 1 px (alvenaria) desde a densidade compacta');
const widgets = ordemPadrao.map((chave) => ({ chave, conteudo: chave }));
const raiz = grade.default({ widgets, onReordenar: () => {} });
assert.equal(raiz.props.widgets.length, ordemPadrao.length);
const arvore = raiz.type({ ...raiz.props });
const estilo = copia(arvore.props.style);
assert.equal(estilo.display, 'grid');
assert.equal(estilo.gridTemplateColumns, 'repeat(12, minmax(0, 1fr))');
assert.equal(estilo.gridAutoFlow, 'row', 'sem dense: nenhum bloco pula para o vão de outra faixa');
assert.equal(estilo.gridAutoRows, undefined, 'linhas automáticas: altura da faixa');
assert.equal(estilo.rowGap, 16);
assert.equal(estilo.columnGap, 16);
assert.equal(arvore.props.children.length, ordemPadrao.length, 'uma célula por bloco, na ordem da pessoa');
assert.deepEqual(arvore.props.children.map((c) => c.key), ordemPadrao);
// A célula reserva as colunas e a faixa que montarFaixas deu.
const celula = arvore.props.children[1];
const estiloCelula = copia(celula.props.style).reduce((a, b) => ({ ...a, ...b }), {});
assert.equal(estiloCelula.gridColumn, 'span 8', 'cofrinhos ocupa 8 colunas');
assert.equal(estiloCelula.gridRowStart, 1, 'na primeira faixa');
const estiloDe = (arv, i) => copia(arv.props.children[i].props.style).reduce((a, b) => ({ ...a, ...b }), {});
assert.equal(estiloDe(arvore, 9).gridRowStart, 5, 'Últimos lançamentos na quinta faixa');
// Sem Cofrinhos e Atalhos: as células seguem montarFaixas (sem coluna vazia).
const semDois = combinacoes.semCofrinhosNemAtalhos.map((chave) => ({ chave, conteudo: chave }));
const raizSemDois = grade.default({ widgets: semDois, onReordenar: () => {} });
const arvoreSemDois = raizSemDois.type({ ...raizSemDois.props });
assert.deepEqual(semDois.map((_, i) => [estiloDe(arvoreSemDois, i).gridColumn, estiloDe(arvoreSemDois, i).gridRowStart]),
  [['span 4', 1], ['span 8', 1], ['span 4', 2], ['span 4', 2], ['span 4', 2], ['span 6', 3], ['span 6', 3], ['span 12', 4]]);
assert.equal(estiloCelula.gridRowEnd, undefined, 'sem span de linhas medido');
assert.equal(estiloCelula.width, '100%');
assert.equal(estiloCelula.flexGrow, undefined, 'sem flexGrow na célula da grade');

// Esticar fecha o vão embaixo de um card curto (polimento de 07/12/2026).
// Duas colunas: à esquerda 0..100 (4 col), à direita 0..300 (8 col), e um
// bloco largo (12 col) começando em 316. O da esquerda estica até 316-16.
const caixas = [
  { esquerda: 0, direita: 400, topo: 0, base: 100 },
  { esquerda: 412, direita: 1200, topo: 0, base: 300 },
  { esquerda: 0, direita: 1200, topo: 316, base: 600 },
];
assert.deepEqual(copia(grade.sobrasParaEsticar(caixas, 16)), [200, 0, 0], 'só o curto estica, até o respiro do bloco de baixo');
// Sem bloco embaixo, a base da grade fica reta: o curto vai até o mais baixo.
assert.deepEqual(copia(grade.sobrasParaEsticar(caixas.slice(0, 2), 16)), [200, 0]);
// Um bloco ao lado (colunas diferentes) não conta como "embaixo".
assert.deepEqual(copia(grade.sobrasParaEsticar([
  { esquerda: 0, direita: 400, topo: 0, base: 100 },
  { esquerda: 0, direita: 400, topo: 116, base: 200 },
  { esquerda: 412, direita: 1200, topo: 0, base: 200 },
], 16)), [0, 0, 0], 'blocos empilhados no respiro certo não esticam');
// Bloco oculto por flag (altura zero) não recebe esticamento nem trava o de cima.
assert.deepEqual(copia(grade.sobrasParaEsticar([
  { esquerda: 0, direita: 400, topo: 0, base: 100 },
  { esquerda: 0, direita: 400, topo: 100, base: 100 },
  { esquerda: 412, direita: 1200, topo: 0, base: 200 },
], 16)), [100, 0, 0]);
assert.deepEqual(copia(grade.sobrasParaEsticar([], 16)), []);
// Item 16: sem trava. Todo card da faixa vai até a base do mais alto, seja a
// sobra de 30 px ou de 200 px; a faixa de baixo começa na base mais o respiro.
assert.equal(grade.ESTICAR_NO_MAXIMO, undefined, 'a trava de 40 px saiu');
const faixaTres = [
  { esquerda: 0, direita: 400, topo: 0, base: 120 },
  { esquerda: 412, direita: 800, topo: 0, base: 320 },
  { esquerda: 812, direita: 1200, topo: 0, base: 290 },
  { esquerda: 0, direita: 600, topo: 336, base: 500 },
  { esquerda: 612, direita: 1200, topo: 336, base: 450 },
];
const sobrasTres = copia(grade.sobrasParaEsticar(faixaTres, 16));
assert.deepEqual(sobrasTres, [200, 0, 30, 0, 50]);
const basesTres = faixaTres.map((c, i) => c.base + sobrasTres[i]);
assert.ok(Math.max(...basesTres.slice(0, 3)) - Math.min(...basesTres.slice(0, 3)) <= 1, 'faixa 1 com bases iguais');
assert.ok(Math.max(...basesTres.slice(3)) - Math.min(...basesTres.slice(3)) <= 1, 'faixa 2 com bases iguais');

// Celular e janela média não usam a grade CSS.
colunas = 1;
const pilha = grade.default({ widgets, onReordenar: () => {} });
assert.notEqual(copia(pilha.props.style ?? {}).display, 'grid');
colunas = 2;
const duas = grade.default({ widgets, onReordenar: () => {} });
assert.notEqual(copia([duas.props.style].flat().reduce((a, b) => ({ ...a, ...b }), {})).display, 'grid');

console.log('reguas-e-grade-web: réguas centralizadas (1200 e 900), cabeçalho alinhado, grade CSS de 12 colunas, pesos 4/8/12, faixas de 12 em sete combinações de blocos e bases iguais em cada faixa passaram.');
