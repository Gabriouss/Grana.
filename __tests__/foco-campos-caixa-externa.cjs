'use strict';
/**
 * Regressão do foco em caixas de texto (web e componentes compartilhados):
 * - Nenhum TextInput recebe outline retangular interno;
 * - Na web, caixa selecionada não ganha traçado nenhum (Gabriel, 23/12/2026);
 * - A regra vale com os nomes de classe do site publicado, que não trazem
 *   "textinput" (o RN Web só põe o nome em desenvolvimento);
 * - Botões, links e demais controles continuam com anel :focus-visible no Tab,
 *   sem que border-radius: 4px sobrescreva classes .r-borderRadius-* do RN Web;
 * - CampoBusca e PasswordInput acendem a borda só no app instalado.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '..');
let checks = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  checks++;
}

function transpile(relPath) {
  const src = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
  return ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
}

function loadTheme() {
  const exports = {};
  vm.runInNewContext(transpile('lib/theme.ts'), {
    exports,
    require(id) {
      if (id === 'react-native') return { Platform: { OS: 'web' } };
      throw new Error('Unexpected require in theme.ts: ' + id);
    },
  });
  return exports;
}

const realTheme = loadTheme();
ok(
  typeof realTheme.theme.bordaFoco === 'string' &&
    realTheme.theme.bordaFoco.includes('174,255,227'),
  'theme.bordaFoco declara menta translúcida para foco de campos'
);

/* ── 1. CSS global injetado por lib/foco-web.ts ─────────────────────────── */
{
  const appended = [];
  const doc = {
    getElementById: (id) => appended.find((el) => el.id === id) ?? null,
    createElement: (tag) => ({ tag, id: '', textContent: '' }),
    head: { appendChild: (el) => appended.push(el) },
    querySelector: () => null,
    documentElement: { getAttribute: () => 'pt-BR', setAttribute() {} },
  };

  // Nativo não injeta CSS
  {
    const exports = {};
    vm.runInNewContext(transpile('lib/foco-web.ts'), {
      exports,
      document: doc,
      require(id) {
        if (id === 'react-native') return { Platform: { OS: 'android' } };
        if (id === './theme') return realTheme;
        throw new Error(id);
      },
    });
    exports.instalarAnelDeFoco();
    ok(appended.length === 0, 'nativo não injeta estilo #grana-foco');
  }

  // Web injeta #grana-foco uma única vez
  {
    const exports = {};
    vm.runInNewContext(transpile('lib/foco-web.ts'), {
      exports,
      document: doc,
      require(id) {
        if (id === 'react-native') return { Platform: { OS: 'web' } };
        if (id === './theme') return realTheme;
        throw new Error(id);
      },
    });
    exports.instalarAnelDeFoco();
    exports.instalarAnelDeFoco();
    ok(appended.length === 1 && appended[0].id === 'grana-foco', 'web injeta #grana-foco sem duplicar');

    const css = appended[0].textContent;
    ok(!css.includes('css-textinput'), 'nenhuma regra depende do nome de classe que some em produção');
    ok(/:where\(:focus-visible:not\(input\[class\*="css-"]/.test(css), 'anel :focus-visible usa :where() e exclui a caixa de texto do RN Web');
    ok(/:where\(input\[class\*="css-"][^{]*textarea\[class\*="css-"][^{]*\{\s*position:\s*relative/.test(css),
      'caixa de texto usa position: relative para não ficar atrás de camadas irmãs absolutas (ex.: SuperficieVidro no Granabô)');
    ok(/:is\(input\[class\*="css-"][^{]*textarea\[class\*="css-"][^{]*:focus\s*\{\s*outline:\s*none\s*!important/.test(css), 'caixa de texto selecionada fica sem contorno');
    ok(!/border-color|:has\(/.test(css), 'nem a caixa de fora acende na web');
    ok(css.includes(':not([type="checkbox"])') && css.includes(':not(.admin-visual *)'), 'interruptores e painel admin mantêm o próprio foco');
  }
}

/* ── 2. Estado de foco nos componentes compartilhados (nativo + web) ────── */
function mountShared(relPath, props, OS = 'android') {
  let slots = [];
  let cursor = 0;
  const jsx = (type, p) => ({ type, props: p });
  const exports = {};
  vm.runInNewContext(transpile(relPath), {
    exports,
    require(id) {
      if (id === 'react') {
        return {
          forwardRef: (fn) => (p) => fn(p, null),
          useState: (init) => {
            const idx = cursor++;
            if (!(idx in slots)) slots[idx] = typeof init === 'function' ? init() : init;
            return [slots[idx], (next) => { slots[idx] = typeof next === 'function' ? next(slots[idx]) : next; }];
          },
        };
      }
      if (id === 'react/jsx-runtime') return { jsx, jsxs: jsx };
      if (id === 'react-native') {
        return {
          View: 'View',
          Text: 'Text',
          TextInput: 'TextInput',
          Platform: { OS },
          StyleSheet: { create: (x) => x },
        };
      }
      if (id === '@/lib/theme') return realTheme;
      if (id === './AppPressable') return { __esModule: true, default: 'AppPressable' };
      if (id === '@expo/vector-icons/Ionicons') return { __esModule: true, default: 'Ionicons' };
      throw new Error('Unexpected require: ' + id);
    },
  });
  const Comp = exports.default;
  const render = (nextProps = props) => {
    cursor = 0;
    return Comp(nextProps);
  };
  return { render };
}

function flattenStyle(s) {
  if (!s) return {};
  if (Array.isArray(s)) return Object.assign({}, ...s.map(flattenStyle));
  return s;
}

function findNode(tree, predicate) {
  if (!tree || typeof tree !== 'object') return null;
  if (predicate(tree)) return tree;
  const ch = tree.props?.children;
  const list = Array.isArray(ch) ? ch : ch ? [ch] : [];
  for (const item of list) {
    const found = findNode(item, predicate);
    if (found) return found;
  }
  return null;
}

{
  let focos = 0;
  let blurs = 0;
  const m = mountShared('components/CampoBusca.tsx', {
    value: 'pix',
    onChangeText() {},
    onFocus: () => focos++,
    onBlur: () => blurs++,
  });
  let tree = m.render();
  ok(
    flattenStyle(tree.props.style).borderColor === realTheme.theme.rule,
    'CampoBusca inicia com theme.rule na caixa externa'
  );
  findNode(tree, (n) => n.type === 'TextInput').props.onFocus({});
  tree = m.render();
  ok(
    flattenStyle(tree.props.style).borderColor === realTheme.theme.bordaFoco && focos === 1,
    'CampoBusca acende theme.bordaFoco na caixa externa e repassa onFocus'
  );
  findNode(tree, (n) => n.type === 'TextInput').props.onBlur({});
  tree = m.render();
  ok(
    flattenStyle(tree.props.style).borderColor === realTheme.theme.rule && blurs === 1,
    'CampoBusca restaura theme.rule no blur e repassa onBlur'
  );
}

{
  let focos = 0;
  let blurs = 0;
  const m = mountShared('components/PasswordInput.tsx', {
    value: '123456',
    onChangeText() {},
    accessibilityLabel: 'Senha',
    onFocus: () => focos++,
    onBlur: () => blurs++,
  });
  let tree = m.render();
  ok(
    flattenStyle(tree.props.style).borderColor === realTheme.theme.rule,
    'PasswordInput inicia com theme.rule na caixa externa'
  );
  findNode(tree, (n) => n.type === 'TextInput').props.onFocus({});
  tree = m.render();
  ok(
    flattenStyle(tree.props.style).borderColor === realTheme.theme.bordaFoco && focos === 1,
    'PasswordInput acende theme.bordaFoco na caixa externa e repassa onFocus'
  );
  findNode(tree, (n) => n.type === 'TextInput').props.onBlur({});
  tree = m.render();
  ok(
    flattenStyle(tree.props.style).borderColor === realTheme.theme.rule && blurs === 1,
    'PasswordInput restaura theme.rule no blur e repassa onBlur'
  );
}

for (const [arquivo, props] of [
  ['components/CampoBusca.tsx', { value: 'pix', onChangeText() {} }],
  ['components/PasswordInput.tsx', { value: '123456', onChangeText() {}, accessibilityLabel: 'Senha' }],
]) {
  const m = mountShared(arquivo, props, 'web');
  findNode(m.render(), (n) => n.type === 'TextInput').props.onFocus({});
  ok(flattenStyle(m.render().props.style).borderColor === realTheme.theme.rule, `${arquivo}: na web a borda não acende com o foco`);
}

/* ── 3. Nenhum componente mantém outlineStyle fixo em estilo de campo ───── */
function listTsx(dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) listTsx(full, acc);
    else if (/\.(ts|tsx)$/.test(entry.name)) acc.push(full);
  }
  return acc;
}

for (const file of [...listTsx(path.join(ROOT, 'app')), ...listTsx(path.join(ROOT, 'components'))]) {
  const src = fs.readFileSync(file, 'utf8');
  ok(
    !/outlineStyle\s*:\s*['"]solid['"]/.test(src),
    `sem outlineStyle: 'solid' permanente em ${path.relative(ROOT, file)}`
  );
}

console.log(`foco-campos-caixa-externa: ${checks} verificações passaram`);
