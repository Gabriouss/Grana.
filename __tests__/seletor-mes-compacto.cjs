// Seletor de mês compacto da web larga (fase 3, 07/12/2026): navegação da
// grade pelo teclado, chave dos meses com lançamento e escolha de qual
// seletor aparece (compacto só na web larga; celular e nativo com setas).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function carregar(arquivo, mocks, globais = {}) {
  const exports = {};
  const codigo = ts.transpileModule(fs.readFileSync(arquivo, 'utf8'), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true, target: ts.ScriptTarget.ES2022,
  } }).outputText;
  vm.runInNewContext(codigo, { ...globais, exports, Set, Date, require(nome) {
    if (nome in mocks) return mocks[nome];
    return { __esModule: true, default: nome };
  } });
  return exports;
}

const jsx = { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }), Fragment: 'Fragment' };
const rn = (os) => ({ Platform: { OS: os }, StyleSheet: { create: (x) => x, absoluteFill: {} }, Text: 'Text', View: 'View', Pressable: 'Pressable', useWindowDimensions: () => ({ width: 1440, height: 900 }) });
const comuns = {
  'react/jsx-runtime': jsx,
  react: { useOptimistic: (v) => [v, () => {}], startTransition: (f) => f(), useState: (v) => [v, () => {}], useRef: () => ({ current: null }), useEffect: () => {} },
  '@/lib/theme': { tracking: {}, theme: {}, radius: {}, spacing: {}, fonts: {}, type: {}, lh: (x) => x, touchTarget: 44, sombras: {} },
  '@/lib/format': { formatMonthYear: (a, m) => `${['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'][m]} ${a}` },
  '@/lib/modal-accessibility': { useModalAccessibility: () => {} },
  // Parte 2A de motion: presença simulada sem animação (movimento reduzido).
  '@/lib/motion': { TEMPO: { toque: 120, menu: 150, entrada: 180, painel: 200, recibo: 240 }, UI_OUT: [0.23, 1, 0.32, 1], useReducedMotion: () => true },
  '@/lib/presenca': { usePresenca: (aberto) => ({ presente: aberto, progresso: {}, reduzir: true }) },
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
// Só mês e ano (decisão de 20/12/2026); "fatura" vai no rótulo de leitura de tela.
assert.equal(largo.props.rotulo, 'Dezembro 2026', 'mantém o rótulo da tela');
for (const [os, amplo] of [['web', false], ['android', true], ['ios', false]]) {
  const r = seletorPara(os, amplo);
  assert.notEqual(r.type, 'SeletorMesCompacto', `${os} ${amplo ? 'amplo' : 'estreito'} segue com setas`);
  const setas = nos(r).filter((n) => n.type === 'AppPressable' && /Fatura anterior|Próxima fatura/.test(n.props.accessibilityLabel ?? ''));
  assert.equal(setas.length, 2);
}

// Trocar o ano pelos botões do topo não leva o foco para a grade (auditoria
// M3): dois Enter em "Próximo ano" avançam dois anos, sem escolher mês nem
// fechar. Mini-runtime de hooks: estado entre renderizações e efeitos que só
// rodam quando as dependências mudam, como no React.
{
  const estado = [];
  const efeitos = [];
  const focos = [];
  const ouvintes = new Set();
  const temporizadores = [];
  const painel = {
    measureInWindow: (cb) => cb(100, 100, 180, 40),
    querySelector: (sel) => ({ focus: () => focos.push(sel) }),
  };
  let iEstado = 0;
  let iEfeito = 0;
  let pendentes = [];
  const react = {
    useState: (v) => {
      const k = iEstado++;
      if (!(k in estado)) estado[k] = v;
      return [estado[k], (n) => { estado[k] = typeof n === 'function' ? n(estado[k]) : n; }];
    },
    useRef: () => ({ current: painel }),
    useEffect: (fn, deps) => {
      const k = iEfeito++;
      const ant = efeitos[k];
      const mudou = !ant || !deps || deps.length !== ant.deps.length || deps.some((d, j) => !Object.is(d, ant.deps[j]));
      if (mudou) pendentes.push({ k, fn, deps });
    },
  };
  const Seletor = carregar('components/SeletorMesCompacto.tsx', {
    ...comuns, react, 'react-native': rn('web'),
  }, {
    document: { addEventListener: (_t, f) => ouvintes.add(f), removeEventListener: (_t, f) => ouvintes.delete(f) },
    setTimeout: (f) => { temporizadores.push(f); return temporizadores.length; },
    clearTimeout: (id) => { temporizadores[id - 1] = null; },
  }).default;
  const escolhas = [];
  const props = { year: 2026, month: 11, onChange: (a, m) => escolhas.push([a, m]), anoAtual: 2026, mesAtual: 11, rotulo: 'Dezembro 2026', mode: 'month', anteriorDesabilitado: false, proximoDesabilitado: false };
  let arvore;
  const renderizar = () => {
    iEstado = 0; iEfeito = 0; pendentes = [];
    arvore = Seletor(props);
    for (const { k, fn, deps } of pendentes) {
      efeitos[k]?.limpar?.();
      efeitos[k] = { deps: deps ?? [], limpar: fn() };
    }
    temporizadores.splice(0).forEach((f) => f && f());
  };
  const no = (rotulo) => nos(arvore).find((n) => n.props?.accessibilityLabel === rotulo);
  const anoNoTopo = () => nos(arvore).find((n) => n.props?.accessibilityRole === 'header').props.children;

  renderizar();
  no('Dezembro 2026. Escolher mês').props.onPress();
  renderizar();
  assert.equal(estado[0], true, 'o painel abre');
  assert.deepEqual(focos, ['[data-mes="11"]'], 'ao abrir, o foco vai para o mês escolhido');

  // Enter num botão do react-native-web chama onPress; o alvo do teclado é o
  // próprio botão (sem data-mes), que o ouvinte da grade ignora.
  const botaoProximo = { getAttribute: () => null };
  for (let i = 0; i < 2; i++) {
    for (const f of ouvintes) f({ key: 'Enter', target: botaoProximo, preventDefault() {} });
    no('Próximo ano').props.onPress();
    renderizar();
  }
  assert.equal(anoNoTopo(), 2028, 'dois Enter em "Próximo ano" avançam dois anos');
  assert.deepEqual(focos, ['[data-mes="11"]'], 'trocar o ano não move o foco para a grade');
  assert.equal(estado[0], true, 'o painel continua aberto');
  assert.equal(escolhas.length, 0, 'nenhum mês foi escolhido');

  // As setas da grade continuam levando o foco, inclusive ao atravessar o ano.
  for (const f of ouvintes) f({ key: 'ArrowRight', target: { getAttribute: () => '11' }, preventDefault() {} });
  renderizar();
  assert.equal(anoNoTopo(), 2029);
  assert.deepEqual(focos, ['[data-mes="11"]', '[data-mes="0"]'], 'a seta leva o foco para Jan do ano seguinte');
}

console.log('seletor-mes-compacto: grade por teclado, chave do mês, gatilho e escolha do seletor por plataforma passaram.');
