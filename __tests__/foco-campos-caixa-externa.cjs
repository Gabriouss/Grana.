'use strict';
/**
 * Regressão do foco em caixas de texto (web e componentes compartilhados):
 * - Nenhum TextInput recebe outline retangular interno;
 * - O foco acende a própria borda (ou traço inferior) da caixa externa com
 *   theme.bordaFoco, preservando o border-radius real do campo;
 * - Botões, links e demais controles continuam com anel :focus-visible no Tab,
 *   sem que border-radius: 4px sobrescreva classes .r-borderRadius-* do RN Web;
 * - CampoBusca e PasswordInput trocam borderColor no estado de foco nativo/web.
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
    ok(
      css.includes(':where(:focus-visible:not(input[class*="css-textinput-"], textarea[class*="css-textinput-"]))'),
      'anel :focus-visible usa :where() e exclui TextInput do RN Web'
    );
    ok(
      /textarea\[class\*="css-textinput-"]\s*\{\s*position:\s*relative/.test(css),
      'TextInput usa position: relative para não ficar atrás de camadas irmãs absolutas (ex.: SuperficieVidro no Granabô)'
    );
    ok(
      /input\[class\*="css-textinput-"]:focus[\s\S]*?outline:\s*none\s*!important/.test(css),
      'TextInput remove outline interno no foco'
    );
    ok(
      css.includes(`border-color: ${realTheme.theme.bordaFoco} !important`),
      'foco aplica theme.bordaFoco na borda do campo/contêiner'
    );
    ok(
      css.includes('*:has(> input[class*="css-textinput-"]:focus:not([class*="r-borderWidth-"])'),
      'caixa composta externa acende via :has(> input:focus) sem subir para cartões ancestrais'
    );
    ok(
      css.includes('*:has(> div:not([class*="r-borderWidth-"])') &&
        css.includes('> textarea[class*="css-textinput-"]:focus'),
      'caixa composta em ScrollView (ex.: FeedbackModal) também acende a borda externa'
    );
    ok(
      css.includes('@media (prefers-reduced-motion: no-preference)'),
      'transição de borda respeita prefers-reduced-motion'
    );
  }
}

/* ── 2. Estado de foco nos componentes compartilhados (nativo + web) ────── */
function mountShared(relPath, props) {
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
