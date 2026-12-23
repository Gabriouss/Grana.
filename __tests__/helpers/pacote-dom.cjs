'use strict';
/* Junta componentes reais do app num script só, para montar no Chromium de teste.
   Sem servidor, sem rede e sem empacotador novo: transpila com o TypeScript do
   projeto e troca `react-native` por `react-native-web`, como o Expo faz. */
const fs = require('node:fs'), path = require('node:path');
const { createRequire } = require('node:module');
const ts = require('typescript');
const RAIZ = path.resolve(__dirname, '../..');
const FINAIS = ['', '.web.tsx', '.web.ts', '.tsx', '.ts', '.js', '/index.tsx', '/index.ts', '/index.js'];

function arquivo(base) {
  for (const fim of FINAIS) if (fs.existsSync(base + fim) && fs.statSync(base + fim).isFile()) return base + fim;
  return null;
}

/** `entrada`: código TSX. `falsos`: { 'id do import': 'código CommonJS' }. */
function pacote(entrada, falsos = {}) {
  const modulos = new Map(), numeros = new Map();
  const numero = id => { if (!numeros.has(id)) numeros.set(id, numeros.size); return numeros.get(id); };
  function resolver(pedido, de) {
    if (Object.hasOwn(falsos, pedido)) return 'falso:' + pedido;
    if (pedido === 'react-native') pedido = 'react-native-web/dist/cjs/index.js';
    const local = pedido.startsWith('@/') ? path.join(RAIZ, pedido.slice(2)) : pedido.startsWith('.') && !de.includes('node_modules') ? path.resolve(path.dirname(de), pedido) : null;
    let achado = local && arquivo(local);
    if (!local) try { achado = createRequire(de).resolve(pedido); } catch { achado = arquivo(path.resolve(path.dirname(de), pedido)); }
    if (!achado) throw Error(`Não achei "${pedido}" pedido por ${path.relative(RAIZ, de)}`);
    const apelido = '@/' + path.relative(RAIZ, achado).replace(/\\/g, '/').replace(/(\.web)?\.tsx?$/, '');
    return Object.hasOwn(falsos, apelido) ? 'falso:' + apelido : achado;
  }
  function incluir(id, texto) {
    const n = numero(id);
    if (modulos.has(n)) return n;
    modulos.set(n, '');
    const falso = id.startsWith('falso:');
    let codigo = texto ?? (falso ? falsos[id.slice(6)] : fs.readFileSync(id, 'utf8'));
    if (id.endsWith('.json')) codigo = 'module.exports=' + codigo;
    else if (/\.tsx?$/.test(id) || /^\s*(import|export)\s/m.test(codigo)) codigo = ts.transpileModule(codigo, { fileName: id, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true, allowJs: true } }).outputText;
    codigo = codigo.replace(/process\.env\.NODE_ENV/g, '"production"')
      .replace(/if \("production" [!=]==? ['"]production['"]\) \{\s*(module\.exports = require\([^)]*\);)\s*\} else \{[^}]*\}/g, (_t, prod) => prod);
    const de = falso ? path.join(RAIZ, 'falso.js') : id;
    codigo = codigo.replace(/\brequire\((['"])([^'"]+)\1\)/g, (_t, _a, pedido) => `require(${incluir(resolver(pedido, de))})`);
    modulos.set(n, codigo);
    return n;
  }
  const inicio = incluir(path.join(RAIZ, '__entrada__.tsx'), entrada);
  const corpo = [...modulos].map(([n, c]) => `${n}:function(module,exports,require){${c}\n}`).join(',\n');
  return `(()=>{const process={env:{NODE_ENV:'production',EXPO_OS:'web'}};globalThis.global=globalThis;const defs={${corpo}},feitos={};` +
    `const pedir=n=>{if(!feitos[n]){feitos[n]={exports:{}};defs[n].call(feitos[n].exports,feitos[n],feitos[n].exports,pedir);}return feitos[n].exports;};pedir(${inicio});})();`;
}

/** Página em branco com o pacote montado em #raiz. */
const documento = codigo => `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>html,body,#raiz{height:100%;margin:0}#raiz{display:flex}</style></head><body><div id="raiz"></div><script>${codigo.replace(/<\/script/gi, '<\\/script')}</script></body></html>`;

module.exports = { pacote, documento, RAIZ };
