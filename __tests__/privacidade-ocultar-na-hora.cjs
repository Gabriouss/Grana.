/* Ocultar nunca espera: aba de trás e bloco abaixo da dobra recebem o modo
   ligado no MESMO desenho. Só mostrar pode chegar depois fora da vista. */
const fs = require('fs'), vm = require('vm'), assert = require('assert/strict'), ts = require('typescript');

let slots, cursor, efeitos;
const react = {
  createContext: () => { const C = { valor: null }; C.contexto = C; return C; },
  use: (C) => C.valor,
  useState(v) { const i = cursor++; if (!(i in slots)) slots[i] = v; return [slots[i], (n) => { slots[i] = n; }]; },
  useRef(v) { const i = cursor++; return (slots[i] ??= { current: v }); },
  useMemo: (f) => f(), useCallback: (f) => f,
  useEffect: (f) => { efeitos.push(f); }, useLayoutEffect: (f) => { efeitos.push(f); },
};
const jsx = (tipo, props) => ({ tipo, props });
const espera = [];
const stubs = {
  react, 'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
  'react-native': { Platform: { OS: 'android' }, View: 'View', Dimensions: { get: () => ({ height: 800 }) } },
  '@react-native-async-storage/async-storage': { __esModule: true, default: {} },
};
const api = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/privacy-context.tsx', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
}).outputText, { exports: api, require: (id) => stubs[id], setTimeout: (f, ms) => espera.push([f, ms]), clearTimeout() {}, Math });

const visivel = { hidden: false }, oculto = { hidden: true };
const contextoApp = api.PrivacyProvider;
/* O provider do app usa o primeiro contexto criado; pega-o pelo elemento devolvido. */
slots = {}; cursor = 0; efeitos = [];
const App = contextoApp({ children: null }).tipo;

function montar(Componente, props) {
  const meus = {};
  return (geral, extra) => {
    App.valor = geral; slots = meus; cursor = 0; efeitos = [];
    let el = Componente({ ...props, ...extra });
    if (typeof el.tipo === 'function') { cursor = 0; el = el.tipo(el.props); }
    const provider = el.tipo === 'View' ? el.props.children : el;
    return { entregue: provider.props.value, caixa: el.props.ref, efeitos };
  };
}

{
  const cena = montar(api.PrivacidadeDaCena, { indice: 3, children: null });
  cena(visivel, { ativa: false });
  assert.equal(cena(oculto, { ativa: false }).entregue, oculto, 'aba de trás oculta no mesmo desenho');
  const volta = cena(visivel, { ativa: false });
  assert.equal(volta.entregue.hidden, true, 'aba de trás mostra depois');
  assert.equal(cena(visivel, { ativa: true }).entregue, visivel, 'ao ganhar foco já entra certa');
}
{
  const bloco = montar(api.PrivacidadeDoBloco, { children: null });
  bloco(visivel);
  assert.equal(bloco(oculto).entregue, oculto, 'bloco oculta no mesmo desenho, à vista ou não');
  let r = bloco(visivel);
  r.caixa.current = { getBoundingClientRect: () => ({ top: 1200, bottom: 1500 }) };
  r.efeitos.forEach((f) => f());
  assert.equal(espera.length, 1, 'bloco abaixo da dobra mostra no quadro seguinte');
  assert.equal(bloco(oculto).entregue, oculto, 'ocultar de novo vale antes da espera');
  r = bloco(visivel);
  r.caixa.current = { getBoundingClientRect: () => ({ top: 100, bottom: 300 }) };
  r.efeitos.forEach((f) => f());
  assert.equal(espera.length, 1, 'bloco à vista não espera');
  assert.equal(bloco(visivel).entregue, visivel, 'bloco à vista mostra antes de pintar');
}
console.log('privacidade-ocultar-na-hora: OK');
