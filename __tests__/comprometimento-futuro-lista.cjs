// Comprometimento futuro em lista por mês (ordem-comprometimento-futuro.md,
// 08/12/2026). Monta o FutureTimelineChart real em vm, com React, RN e tema
// como dublês, e confere: seis linhas, mês com 0 aparece como "R$ 0", a soma
// das linhas é o total do rodapé, o mês atual tem o tom de destaque, o rótulo
// de acessibilidade lê o mês por extenso com as duas partes, e com valores
// ocultos nenhum valor vaza no rótulo.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const raiz = path.resolve(__dirname, '..');
const watchdog = setTimeout(() => { console.error('ComprometimentoLista FALHA: teste não concluiu'); process.exit(1); }, 15000);

const COR = { accent: '#ACCENT', accent2: '#A2', down: '#DOWN', ink: '#INK', inkFaint: '#FAINT', superficieInativa: '#TRILHO' };
const NBSP = ' ';
const formatMoney = n => Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function montar(props, { hidden = false } = {}) {
  const ELEM = Symbol('elem');
  /* `ComPrivacidade` só entrega o estado do olho a quem está dentro: aqui abre na hora. */
  const jsx = (tipo, p, key) => tipo === 'ComPrivacidade' ? { [ELEM]: true, tipo: 'Fragment', props: { children: p.children(hidden) }, key } : ({ [ELEM]: true, tipo, props: p ?? {}, key });
  let atual;
  const react = {
    useRef(v) { const c = atual, i = c.i++; return c.slots[i] ??= { current: v }; },
    useEffect() { atual.i++; },
    memo: f => f,
  };
  const mods = {
    react: { __esModule: true, default: react, ...react }, 'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
    'react-native': { View: 'View', Text: 'Text', StyleSheet: { create: v => v },
      Animated: { View: 'AnimatedView', Value: class { setValue() {} }, timing: () => ({ start() {} }) }, Easing: { bezier: () => () => {} } },
    '@/lib/theme': { tracking: {}, theme: COR, radius: { sm: 6 }, spacing: { xs: 4, sm: 8, md: 12 }, type: { micro: 11, legenda: 12, apoio: 15 }, fonts: { light: 'L', regular: 'R' }, lh: (t) => t + 4 },
    '@/lib/format': { formatMoney, formatBRL: n => `R$${NBSP}${formatMoney(n)}` },
    '@/lib/privacy-context': { usePrivacy: () => ({ hidden }) },
    './ComPrivacidade': { __esModule: true, default: 'ComPrivacidade' },
    '@/lib/motion': { UI_OUT: [0, 0, 1, 1], useReducedMotion: () => true },
    './PrivacyValue': { __esModule: true, default: ({ children }) => (hidden ? { ...children, props: { ...children.props, children: 'R$0.000,00' } } : children) },
  };
  const rel = 'components/FutureTimelineChart.tsx';
  const exports = {};
  const src = fs.readFileSync(path.join(raiz, rel), 'utf8');
  vm.runInNewContext(ts.transpileModule(src, { fileName: rel, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText,
    { exports, require(id) { assert.ok(id in mods, 'import inesperado ' + id); return mods[id]; } }, { filename: rel });
  const expandir = no => {
    if (no == null || typeof no !== 'object') return no;
    if (Array.isArray(no)) return no.map(expandir);
    if (typeof no.tipo === 'function') { const antes = atual; atual = { i: 0, slots: [] }; const r = no.tipo(no.props); atual = antes; return expandir(r); }
    return { ...no, props: { ...no.props, children: expandir(no.props.children) } };
  };
  return expandir({ [ELEM]: true, tipo: exports.default, props });
}

const nos = (no, pred, acc = []) => { if (no == null || typeof no !== 'object') return acc; if (Array.isArray(no)) no.forEach(n => nos(n, pred, acc)); else { if (pred(no)) acc.push(no); nos(no.props?.children, pred, acc); } return acc; };
const texto = no => (no == null || typeof no === 'boolean') ? '' : typeof no !== 'object' ? String(no) : Array.isArray(no) ? no.map(texto).join('') : texto(no.props?.children);
const estilo = s => [s].flat(5).filter(Boolean).reduce((a, x) => ({ ...a, ...x }), {});
const reais = t => Number(t.replace(/R\$\s?/, '').replace(/\./g, '').replace(',', '.'));

const mes = (mesIdx, label, recorrentes, parcelas) => ({ ano: 2026 + (mesIdx < 11 ? 1 : 0), mes: mesIdx, label, contasRecorrentes: recorrentes, parcelasFuturas: parcelas, total: recorrentes + parcelas });
const MESES = [mes(11, 'Dez', 420.5, 980), mes(0, 'Jan', 980, 660), mes(1, 'Fev', 980, 1200.35), mes(2, 'Mar', 980, 0), mes(3, 'Abr', 0, 0), mes(4, 'Mai', 300, 45.9)];
const linhasDe = arv => nos(arv, n => n.tipo === 'View' && n.props.accessibilityRole === 'text' && /^(Dezembro|Janeiro|Fevereiro|Março|Abril|Maio)/.test(n.props.accessibilityLabel ?? ''));

const casos = [], caso = (nome, fn) => casos.push([nome, fn]);

for (const compacto of [false, true]) {
  const modo = compacto ? 'compacto' : 'celular';
  caso(`${modo}: seis linhas, uma por mês, na ordem`, () => {
    const linhas = linhasDe(montar({ meses: MESES, compacto }));
    assert.equal(linhas.length, 6);
    assert.deepEqual(linhas.map(l => texto(nos(l, n => n.tipo === 'Text')[0])), ['Dez', 'Jan', 'Fev', 'Mar', 'Abr', 'Mai']);
  });
  caso(`${modo}: mês com 0 aparece com "R$ 0" e barra vazia`, () => {
    const abr = linhasDe(montar({ meses: MESES, compacto }))[4];
    const textos = nos(abr, n => n.tipo === 'Text').map(texto);
    assert.equal(textos[1], `R$${NBSP}0`);
    const trilha = nos(abr, n => n.tipo === 'View' && estilo(n.props.style).backgroundColor === COR.superficieInativa)[0];
    assert.ok(trilha, 'trilha presente');
    assert.equal(nos(trilha, n => n.tipo === 'View' && n !== trilha).length, 0, 'barra deveria estar vazia');
    assert.match(abr.props.accessibilityLabel, /^Abril, nada comprometido\.$/);
  });
  caso(`${modo}: soma das linhas = total do rodapé`, () => {
    const arv = montar({ meses: MESES, compacto });
    const soma = linhasDe(arv).map(l => reais(nos(l, n => n.tipo === 'Text').map(texto)[1])).reduce((a, b) => a + b, 0);
    const total = nos(arv, n => n.tipo === 'View' && /^Total dos 6 meses/.test(n.props.accessibilityLabel ?? ''))[0];
    assert.ok(total, 'rodapé com total');
    const valorTotal = reais(nos(total, n => n.tipo === 'Text').map(texto)[1]);
    assert.equal(Math.round(soma * 100), Math.round(valorTotal * 100));
    assert.equal(Math.round(valorTotal * 100), Math.round(MESES.reduce((s, m) => s + m.total, 0) * 100));
  });
  caso(`${modo}: barra divide recorrentes e parcelas na proporção, largura pelo maior mês`, () => {
    const linhas = linhasDe(montar({ meses: MESES, compacto }));
    const barraDe = l => nos(l, n => n.tipo === 'View' && typeof estilo(n.props.style).width === 'string')[0];
    assert.equal(estilo(barraDe(linhas[2]).props.style).width, '100%', 'Fev é o maior mês');
    const jan = barraDe(linhas[1]);
    assert.equal(estilo(jan.props.style).width, `${(1640 / 2180.35) * 100}%`);
    const seg = nos(jan, n => n !== jan && n.tipo === 'View').map(n => estilo(n.props.style));
    assert.deepEqual(seg.map(s => [s.flex, s.backgroundColor]), [[980, COR.accent], [660, COR.down]]);
  });
}

caso('mês atual com tom de destaque, sem caixa de fundo', () => {
  const linhas = linhasDe(montar({ meses: MESES }));
  const dez = estilo(nos(linhas[0], n => n.tipo === 'Text')[0].props.style);
  const jan = estilo(nos(linhas[1], n => n.tipo === 'Text')[0].props.style);
  assert.equal(dez.color, COR.accent2);
  assert.equal(jan.color, COR.inkFaint);
  assert.equal(estilo(linhas[0].props.style).backgroundColor, undefined);
});
caso('rótulo de acessibilidade por extenso, com as duas partes', () => {
  const jan = linhasDe(montar({ meses: MESES }))[1];
  assert.equal(jan.props.accessibilityLabel, 'Janeiro, 1.640,00 reais, 980,00 em contas recorrentes e 660,00 em parcelas futuras.');
});
caso('valores ocultos: nada de valor no rótulo nem no texto', () => {
  const arv = montar({ meses: MESES }, { hidden: true });
  const rotulos = nos(arv, n => typeof n.props?.accessibilityLabel === 'string').map(n => n.props.accessibilityLabel).join(' | ');
  assert.ok(!/\d/.test(rotulos.replace(/6 meses/, '')), 'valor vazou no rótulo: ' + rotulos);
  assert.ok(!/1\.640|980|2\.180/.test(texto(arv)), 'valor vazou no texto');
});
caso('tudo zerado: frase única no lugar da lista', () => {
  const arv = montar({ meses: MESES.map(m => ({ ...m, contasRecorrentes: 0, parcelasFuturas: 0, total: 0 })) });
  assert.equal(linhasDe(arv).length, 0);
  assert.match(texto(arv), /Nenhuma conta recorrente nem parcela a vencer nos próximos 6 meses\./);
});
caso('só Light e Regular, sem fontWeight', () => {
  const src = fs.readFileSync(path.join(raiz, 'components/FutureTimelineChart.tsx'), 'utf8');
  assert.ok(!/fontWeight/.test(src), 'fontWeight no componente');
  assert.ok(!/fonts\.(?!light|regular)\w+/.test(src), 'fonte fora de Light/Regular');
});

let falhas = 0;
for (const [nome, fn] of casos) { try { fn(); console.log('ComprometimentoLista OK ' + nome); } catch (e) { falhas++; console.error('ComprometimentoLista FALHA ' + nome + ': ' + e.message); } }
clearTimeout(watchdog);
console.log(`ComprometimentoLista ${casos.length - falhas}/${casos.length} grupos`);
process.exit(falhas ? 1 : 0);
