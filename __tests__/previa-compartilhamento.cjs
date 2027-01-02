/* O que o WhatsApp e os buscadores leem no HTML: título, descrição e og no
   começo do arquivo, sem anotação interna do CSS. Monta as páginas com o
   `app/+html.tsx` e o CSS reais e roda o `inject-og-meta.js` de verdade. */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const meta = require('../landing-meta.json');

const raiz = path.join(__dirname, '..');
const ler = (arquivo) => fs.readFileSync(path.join(raiz, arquivo), 'utf8').replace(/\r\n/g, '\n');
function carregar(arquivo, falsos = {}) {
  const modulo = { exports: {} };
  const js = ts.transpileModule(ler(arquivo), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(js, { module: modulo, exports: modulo.exports, require: (n) => falsos[n] ?? require(n) });
  return modulo.exports;
}

const Raiz = carregar('app/+html.tsx', { 'expo-router/html': { ScrollViewStyleReset: () => null } }).default;
const { ESTILOS_LANDING } = carregar('components/landing-nova/estilos.ts');
// Casos que uma limpeza descuidada quebraria
const ARMADILHAS = `.a::before{content:"/* fica */"}.b{background:url(/x/*y*/z.png)}/* it's interno */.c::after{content:'\\'/* fica também */'}`;
const estilo = (css) => React.createElement('style', { id: 'teste', dangerouslySetInnerHTML: { __html: css } });
const pagina = (...filhos) => `<!DOCTYPE html>${renderToStaticMarkup(React.createElement(Raiz, null, ...filhos))}`
  .replace('<head>', '<head><title data-rh="true"></title>')
  .replace('</body>', '<svg><title id="t">Desenho</title></svg></body>');

const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'grana-previa-'));
try {
  const crua = { '/': pagina(estilo(ESTILOS_LANDING + ARMADILHAS)) };
  for (const nome of ['inicio', '(app)/inicio', 'admin', 'assinar', 'termos']) crua[nome] = pagina(estilo(ARMADILHAS));
  const arquivo = (nome) => path.join(dist, nome === '/' ? 'index.html' : `${nome}.html`);
  fs.mkdirSync(path.join(dist, '(app)'));
  for (const [nome, html] of Object.entries(crua)) fs.writeFileSync(arquivo(nome), html);
  const r = spawnSync(process.execPath, [path.join(raiz, 'scripts', 'inject-og-meta.js'), dist], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const html = Object.fromEntries(Object.keys(crua).map((nome) => [nome, fs.readFileSync(arquivo(nome), 'utf8')]));
  const conta = (texto, trecho) => texto.split(trecho).length - 1;
  const conteudo = (texto, chave) => texto.match(new RegExp(`<meta (?:name|property)="${chave}" content="([^"]*)"`))?.[1];

  // 1. Páginas com prévia
  for (const nome of ['/', 'inicio', '(app)/inicio', 'assinar', 'termos']) {
    const h = html[nome];
    const comeco = Buffer.from(h).subarray(0, 4096).toString().split('<style')[0];
    const head = h.slice(0, h.indexOf('</head>'));
    assert.equal(conta(head, '<title'), 1, `${nome}: um título só`);
    assert.ok(!h.includes('data-rh="true"></title>'), `${nome}: sem título vazio`);
    for (const t of ['<title>', 'name="description"', 'og:type', 'og:site_name', 'og:title', 'og:description', 'og:url', 'og:image"', 'twitter:card', 'twitter:title', 'twitter:description', 'twitter:image']) {
      assert.ok(comeco.includes(t), `${nome}: ${t} nos primeiros 4 KB e antes do CSS`);
      assert.equal(conta(head, t), 1, `${nome}: ${t} uma vez`);
    }
    assert.equal(conteudo(h, 'og:image'), `${meta.siteUrl}/og-image.png`);
    assert.equal(conteudo(h, 'og:image:width') + 'x' + conteudo(h, 'og:image:height'), '1200x630');
    assert.ok(!/SCRIPT_ESPERA|interno \*\/|Exceção explícita/.test(h), `${nome}: sem anotação interna`);
    assert.ok(h.includes(`.a::before{content:"/* fica */"}.b{background:url(/x/*y*/z.png)}.c::after{content:'\\'/* fica também */'}`), `${nome}: CSS preservado`);
    assert.ok(h.includes('<svg><title id="t">Desenho</title></svg>'), `${nome}: nome de desenho continua`);
  }

  // 2. /inicio: com prévia e fora dos buscadores
  for (const nome of ['inicio', '(app)/inicio']) {
    const h = html[nome];
    assert.equal(conta(h, '<meta name="robots" content="noindex, nofollow" />'), 1);
    assert.ok(!/rel="canonical"|ld\+json|medicao-/.test(h));
    assert.equal(conteudo(h, 'og:url'), `${meta.siteUrl}/inicio`);
    assert.equal(conteudo(h, 'og:title'), 'Início | Grana.');
    assert.equal(conteudo(h, 'og:description'), conteudo(h, 'description'));
    assert.ok(!/[—–]/.test(conteudo(h, 'description')), 'texto sem travessão');
  }
  assert.ok(!/\/inicio/.test(ler('public/sitemap.xml')));

  // 3. Página de vendas: indexada e com a medição antecipada
  assert.ok(html['/'].includes(`<link rel="canonical" href="${meta.siteUrl}/" />`));
  assert.ok(!html['/'].includes('name="robots"'));
  assert.equal(conteudo(html['/'], 'og:url'), `${meta.siteUrl}/`);
  const medicao = html['/'].match(/<script src="(\/_expo\/static\/js\/web\/medicao-[0-9a-f]{32}\.js)" async><\/script><\/head>/);
  assert.ok(medicao, 'a medição continua no fim do <head>');
  const codigo = fs.readFileSync(path.join(dist, medicao[1]), 'utf8');
  assert.match(codigo, /connect\.facebook\.net/);
  assert.match(codigo, /clarity\.ms/);

  // 4. O painel não muda: tags no fim do <head>, nada de prévia, CSS intocado
  const admin = html.admin;
  assert.ok(admin.includes(`
    <title>Painel administrativo | Grana.</title>
    <meta name="robots" content="noindex, nofollow" />
    <meta name="theme-color" content="${meta.themeColor}" />
    <meta name="color-scheme" content="dark" />
    <link rel="icon" type="image/svg+xml" sizes="any" href="/favicon.svg?v=grana-gradiente-20260830" />
  </head>`));
  assert.ok(!/rel="canonical"|og:|twitter:|name="description"|medicao-/.test(admin));
  const estilos = (h) => h.match(/<style[\s\S]*?<\/style>/g);
  assert.deepEqual(estilos(admin), estilos(crua.admin));

  // 5. Todo script embutido segue liberado nas duas CSPs
  const csps = JSON.parse(ler('vercel.json')).headers.flatMap((h) => h.headers)
    .filter((h) => h.key === 'Content-Security-Policy').map((h) => h.value);
  assert.equal(csps.length, 2);
  for (const [nome, h] of Object.entries(html)) {
    const scripts = [...h.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)];
    assert.equal(scripts.length, nome === '/' ? 2 : 1);
    for (const [, corpo] of scripts) {
      const hash = crypto.createHash('sha256').update(corpo).digest('base64');
      for (const csp of csps) assert.ok(csp.includes(`'sha256-${hash}'`), `${nome}: script fora da CSP`);
    }
  }
} finally {
  fs.rmSync(dist, { recursive: true, force: true });
}

console.log('previa-compartilhamento: ok');
