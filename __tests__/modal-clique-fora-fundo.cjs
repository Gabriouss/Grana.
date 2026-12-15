/* Clique fora fecha menus e janelas na web (14/12/2026).
 *
 * Causa: useModalAccessibility isolava (inert + aria-hidden) todo irmão do
 * painel até o body, inclusive o Pressable de fundo que fecha ao tocar fora,
 * irmão do painel dentro do próprio modal (Sheet, menu Novo lançamento).
 * Com `inert` o navegador tira o fundo do teste de clique e o toque fora não
 * fecha nada. Este teste roda o hook REAL sobre um DOM mínimo.
 *
 *   node __tests__/modal-clique-fora-fundo.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const assert = require('node:assert/strict');

const raiz = path.resolve(__dirname, '..');

class El {
  constructor(nome, attrs = {}) {
    this.nome = nome;
    this.attrs = { ...attrs };
    this.children = [];
    this.parentElement = null;
    this.inert = false;
    this.isConnected = true;
  }
  add(...filhos) {
    for (const f of filhos) { f.parentElement = this; this.children.push(f); }
    return this;
  }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  removeAttribute(k) { delete this.attrs[k]; }
  hasAttribute(k) { return k in this.attrs; }
  contains(outro) { for (let e = outro; e; e = e.parentElement) if (e === this) return true; return false; }
  closest(sel) {
    const m = /^\[([\w-]+)="([^"]*)"\]$/.exec(sel);
    for (let e = this; e; e = e.parentElement) if (m && e.getAttribute(m[1]) === m[2]) return e;
    return null;
  }
  querySelectorAll() { return []; }
  focus() {}
}

const body = new El('body');
const timers = [];
const document = {
  body,
  activeElement: null,
  contains: (e) => body.contains(e),
  addEventListener() {},
  removeEventListener() {},
};
const ctx = {
  exports: {},
  document,
  HTMLElement: El,
  setTimeout: (fn) => { timers.push(fn); return timers.length; },
  clearTimeout() {},
  MutationObserver: class { observe() {} disconnect() {} },
  Array, Set, WeakMap, Object,
};
ctx.require = (id) => {
  if (id === 'react') return { useEffect: (fn) => { const limpar = fn(); ctx.limpezas.push(limpar); } };
  if (id === 'react-native') return { Platform: { OS: 'web' }, AccessibilityInfo: {}, findNodeHandle: () => null };
  throw new Error(`Import inesperado: ${id}`);
};
ctx.limpezas = [];
const codigo = ts.transpileModule(fs.readFileSync(path.join(raiz, 'lib/modal-accessibility.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
vm.runInNewContext(codigo, ctx);
const { useModalAccessibility } = ctx.exports;

function abrir(painel) {
  ctx.limpezas = [];
  useModalAccessibility({ current: painel }, true, () => {});
  while (timers.length) timers.shift()();
  const minhas = ctx.limpezas;
  return () => minhas.forEach((f) => typeof f === 'function' && f());
}

/* Página com cabeçalho e lista; o AppModal abre um portal no body. */
const pagina = new El('pagina');
const cabecalho = new El('cabecalho');
pagina.add(cabecalho);
const portal = new El('portal');
const raizModal = new El('raiz-modal', { 'aria-modal': 'true', role: 'dialog' });
const scrim = new El('scrim');
const veu = new El('veu');
const fundoFechar = new El('fundo-fechar');
const painel = new El('painel', { role: 'dialog' });
scrim.add(veu, fundoFechar, painel);
raizModal.add(scrim);
portal.add(raizModal);
body.add(pagina, portal);

const fechar = abrir(painel);
assert.equal(pagina.inert, true, 'a página atrás do modal fica inerte');
assert.equal(pagina.getAttribute('aria-hidden'), 'true', 'e escondida do leitor de tela');
assert.equal(fundoFechar.inert, false, 'o fundo que fecha ao tocar fora continua clicável');
assert.equal(fundoFechar.getAttribute('aria-hidden'), null, 'o fundo não ganha aria-hidden da varredura');
assert.equal(veu.inert, false, 'o véu do próprio modal não é plateia');
assert.equal(painel.inert, false, 'o painel segue ativo');
fechar();
assert.equal(pagina.inert, false, 'fechar devolve a página');
assert.equal(pagina.getAttribute('aria-hidden'), null, 'sem aria-hidden depois de fechar');

/* Janela sobre janela: o seletor abre por cima da Nova entrada. O modal de
   baixo inteiro (inclusive o fundo dele) vira plateia do de cima; o fundo do
   de cima continua clicável. */
const fecharBaixo = abrir(painel);
const portal2 = new El('portal-2');
const raiz2 = new El('raiz-2', { 'aria-modal': 'true' });
const fundo2 = new El('fundo-2');
const painel2 = new El('painel-2', { role: 'dialog' });
raiz2.add(fundo2, painel2);
portal2.add(raiz2);
body.add(portal2);
const fecharCima = abrir(painel2);
assert.equal(fundo2.inert, false, 'janela de cima: fundo clicável');
assert.equal(pagina.inert, true, 'janela de cima: página segue inerte');
assert.equal(portal.inert, false, 'o portal de baixo contém um painel ativo e não é silenciado');
fecharCima();
fecharBaixo();
assert.equal(pagina.inert, false, 'tudo devolvido ao fechar as duas');

/* Sem raiz modal acima do painel (painel solto na página), a varredura segue
   como antes: irmãos viram plateia. */
const solto = new El('solto', { role: 'dialog' });
const vizinho = new El('vizinho');
const caixa = new El('caixa').add(vizinho, solto);
body.add(caixa);
const fecharSolto = abrir(solto);
assert.equal(vizinho.inert, true, 'sem raiz modal, o vizinho do painel é isolado');
fecharSolto();
assert.equal(vizinho.inert, false);

/* O Sheet e o menu Novo lançamento mantêm o fundo como IRMÃO do painel
   dentro do AppModal, com onPress de fechar. */
const sheet = fs.readFileSync(path.join(raiz, 'components/Sheet.tsx'), 'utf8');
assert.match(sheet, /<Pressable\s+style=\{StyleSheet\.absoluteFill\}\s+onPress=\{onClose\}/, 'Sheet: fundo fecha ao tocar');
const menu = fs.readFileSync(path.join(raiz, 'components/MenuNovoLancamento.tsx'), 'utf8');
assert.match(menu, /<Pressable style=\{StyleSheet\.absoluteFill\} onPress=\{fechar\}/, 'Menu: fundo fecha ao tocar');

console.log('modal-clique-fora-fundo: OK');
