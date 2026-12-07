// Seletor de mês compacto da web larga (fase 3, 07/12/2026): navegação da
// grade pelo teclado, chave dos meses com lançamento e escolha de qual
// seletor aparece (compacto só na web larga; celular e nativo com setas).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function carregar(arquivo, mocks) {
  const exports = {};
  const codigo = ts.transpileModule(fs.readFileSync(arquivo, 'utf8'), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true, target: ts.ScriptTarget.ES2022,
  } }).outputText;
  vm.runInNewContext(codigo, { exports, Set, Date, require(nome) {
    if (nome in mocks) return mocks[nome];
    return { __esModule: true, default: nome };
  } });
  return exports;
}

const jsx = { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }), Fragment: 'Fragment' };
const rn = (os) => ({ Platform: { OS: os }, StyleSheet: { create: (x) => x, absoluteFill: {} }, Text: 'Text', View: 'View', Pressable: 'Pressable', useWindowDimensions: () => ({ width: 1440, height: 900 }) });
const comuns = {
  'react/jsx-runtime': jsx,
  react: { useState: (v) => [v, () => {}], useRef: () => ({ current: null }), useEffect: () => {} },
  '@/lib/theme': { theme: {}, radius: {}, spacing: {}, fonts: {}, type: {}, lh: (x) => x, touchTarget: 44, sombras: {} },
  '@/lib/format': { formatMonthYear: (a, m) => `${['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'][m]} ${a}` },
  '@/lib/modal-accessibility': { useModalAccessibility: () => {} },
};

const seletor = carregar('components/SeletorMesCompacto.tsx', { ...comuns, 'react-native': rn('web') });
const { chaveDoMes } = seletor;
// O objeto nasce noutro contexto do vm; a cópia por JSON compara só os valores.
const moverNaGrade = (...a) => JSON.parse(JSON.stringify(seletor.moverNaGrade(...a)));

// Setas: esquerda/direita andam 1, cima/baixo andam 3 (grade 3x4) e atravessam o ano.
assert.deepEqual(moverNaGrade(2026, 5, 'ArrowRight'), { ano: 2026, mes: 6 });
assert.deepEqual(moverNaGrade(2026, 5, 'ArrowLeft'), { ano: 2026, mes: 4 });
assert.deepEqual(moverNaGrade(2026, 5, 'ArrowDown'), { ano: 2026, mes: 8 });
assert.deepEqual(moverNaGrade(2026, 5, 'ArrowUp'), { ano: 2026, mes: 2 });
assert.deepEqual(moverNaGrade(2026, 11, 'ArrowRight'), { ano: 2027, mes: 0 });
assert.deepEqual(moverNaGrade(2026, 0, 'ArrowLeft'), { ano: 2025, mes: 11 });
assert.deepEqual(moverNaGrade(2026, 10, 'ArrowDown'), { ano: 2027, mes: 1 });
assert.deepEqual(moverNaGrade(2026, 1, 'ArrowUp'), { ano: 2025, mes: 10 });
assert.equal(moverNaGrade(2026, 5, 'Tab'), null);

// Chave do mês com lançamento: AAAA-MM, mês de 1 a 12, igual ao occurred_on.
assert.equal(chaveDoMes(2026, 11), '2026-12');
assert.equal(chaveDoMes(2026, 0), '2026-01');
assert.equal('2026-12-15'.slice(0, 7), chaveDoMes(2026, 11));

// Botão fechado: rótulo do período e estado recolhido.
const fechado = seletor.default({ year: 2026, month: 11, onChange: () => {}, anoAtual: 2026, mesAtual: 11, rotulo: 'Dezembro 2026', mode: 'month', anteriorDesabilitado: false, proximoDesabilitado: false });
const nos = (n) => (Array.isArray(n) ? n.flatMap(nos) : !n || typeof n !== 'object' ? [] : [n, ...nos(n.props?.children)]);
const gatilho = nos(fechado).find((n) => n.props?.accessibilityState && 'expanded' in n.props.accessibilityState);
assert.ok(gatilho, 'gatilho com estado expandido');
assert.equal(gatilho.props.accessibilityState.expanded, false);
assert.match(gatilho.props.accessibilityLabel, /^Dezembro 2026\. Escolher mês$/);

// Qual seletor aparece.
function seletorPara(os, ehAmplo) {
  const MonthSelector = carregar('components/MonthSelector.tsx', {
    ...comuns, 'react-native': rn(os), '@/lib/breakpoints': { useBreakpoint: () => ({ ehAmplo }) },
    './SeletorMesCompacto': { __esModule: true, default: 'SeletorMesCompacto' },
    './AppPressable': { __esModule: true, default: 'AppPressable' },
  }).default;
  return MonthSelector({ year: 2026, month: 11, onChange: () => {}, mode: 'invoice' });
}
const largo = seletorPara('web', true);
assert.equal(largo.type, 'SeletorMesCompacto', 'web larga usa o compacto');
assert.equal(largo.props.rotulo, 'Fatura de Dezembro 2026', 'mantém o rótulo da tela');
for (const [os, amplo] of [['web', false], ['android', true], ['ios', false]]) {
  const r = seletorPara(os, amplo);
  assert.notEqual(r.type, 'SeletorMesCompacto', `${os} ${amplo ? 'amplo' : 'estreito'} segue com setas`);
  const setas = nos(r).filter((n) => n.type === 'AppPressable' && /Fatura anterior|Próxima fatura/.test(n.props.accessibilityLabel ?? ''));
  assert.equal(setas.length, 2);
}

console.log('seletor-mes-compacto: grade por teclado, chave do mês, gatilho e escolha do seletor por plataforma passaram.');
