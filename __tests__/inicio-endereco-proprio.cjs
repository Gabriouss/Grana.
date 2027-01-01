/* A Início na web mora em `/inicio`, e quem abre pelo ícone da tela de início
   nunca vê a página de vendas. Módulos, script e vercel.json reais. */
const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const ts = require('typescript');

const ler = (arquivo) => fs.readFileSync(arquivo, 'utf8').replace(/\r\n/g, '\n');
const js = (arquivo) => ts.transpileModule(ler(arquivo), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

// 1. O endereço por plataforma
const rota = (OS, janela) => {
  const api = {};
  vm.runInNewContext(js('lib/rota-inicio.ts'), { exports: api, window: janela, require: () => ({ Platform: { OS } }) });
  return api;
};
const janela = (standalone, modo = false) => ({ navigator: { standalone }, matchMedia: () => ({ matches: modo }) });
assert.equal(rota('web').ROTA_INICIO, '/inicio');
assert.equal(rota('android').ROTA_INICIO, '/(app)/', 'no app instalado a Início não muda');
assert.equal(rota('web').nomeDaAba('inicio'), 'index');
assert.equal(rota('android').ABA_INICIO, 'index');
assert.equal(rota('web', janela(true)).abertoComoApp(), true);
assert.equal(rota('web', janela(undefined, true)).abertoComoApp(), true);
assert.equal(rota('web', janela(false)).abertoComoApp(), false);
assert.equal(rota('web').abertoComoApp(), false, 'sem janela (export) não quebra');
assert.equal(rota('android', janela(true)).abertoComoApp(), false);

// Sair da conta não é visita à página de vendas; depois de Entrar, / volta a ser
const web = rota('web', janela(false));
assert.equal(web.saindoDaConta(), false, 'visita normal');
web.marcarSessaoAberta(); assert.equal(web.saindoDaConta(), true);
web.chegouEmEntrar(); assert.equal(web.saindoDaConta(), false);

// 2. O script do <head>
const html = ler('app/+html.tsx');
const fonte = html.slice(html.indexOf('const SCRIPT_ESPERA =') + 21);
const script = vm.runInNewContext(fonte.slice(0, fonte.indexOf('\n\n')).replace(/;\s*$/, ''));
function abrir({ caminho = '/', standalone = false, modo = false, largura = 390, chaves = [] } = {}) {
  const atributos = new Set(); const idas = [];
  vm.runInNewContext(script, {
    location: { pathname: caminho, search: '?a=1', hash: '#b', replace: (u) => idas.push(u) },
    document: { documentElement: { setAttribute: (n) => atributos.add(n), removeAttribute: (n) => atributos.delete(n) } },
    navigator: { standalone }, matchMedia: () => ({ matches: modo }), innerWidth: largura,
    localStorage: { length: chaves.length, key: (i) => chaves[i] }, setTimeout: () => 0,
  });
  return { idas, escondida: atributos.has('data-grana-espera') };
}
for (const op of [{ standalone: true }, { modo: true }, { standalone: true, chaves: ['sb-x-auth-token'] }]) {
  assert.deepEqual(abrir(op), { idas: ['/inicio?a=1#b'], escondida: true }, 'ícone antigo em / vai para /inicio sem mostrar a landing');
}
assert.deepEqual(abrir(), { idas: [], escondida: false }, 'visitante no navegador vê a landing');
assert.deepEqual(abrir({ chaves: ['sb-x-auth-token'] }), { idas: [], escondida: true });
for (const caminho of ['/inicio', '/sign-in', '/ativar', '/auth/recuperar', '/admin', '/experimentar']) {
  assert.deepEqual(abrir({ caminho, standalone: true }), { idas: [], escondida: false }, `${caminho} fica onde está, sem laço`);
}

// 3. CSP, acento e buscadores
const vercel = JSON.parse(ler('vercel.json'));
const hash = `'sha256-${crypto.createHash('sha256').update(script).digest('base64')}'`;
const csps = vercel.headers.flatMap((h) => h.headers).filter((h) => h.key === 'Content-Security-Policy');
assert.equal(csps.length, 2);
for (const csp of csps) assert.ok(csp.value.includes(hash), 'a CSP precisa liberar o script atual');
assert.ok(vercel.redirects.some((r) => r.source === '/in%C3%ADcio' && r.destination === '/inicio'));
assert.ok(vercel.headers.some((h) => h.source === '/inicio' && h.headers.some((x) => x.key === 'X-Robots-Tag' && /noindex/.test(x.value))));
assert.ok(!/\/inicio/.test(ler('public/sitemap.xml')), '/inicio fica fora do sitemap');
assert.match(html, /apple-mobile-web-app-title" content="Grana\."/);

// 4. Sem sessão, /inicio pede login e volta
const destino = {};
vm.runInNewContext(js('lib/destino-pos-login.ts'), { exports: destino, require: () => ({ Platform: { OS: 'web' } }) });
assert.equal(destino.ehRotaProtegida('/inicio'), true);
assert.equal(destino.ehRotaProtegida('/'), false, 'a landing continua pública');

// 5. Entrar não navega na mesma passada em que as telas trocam (laço ao sair)
const landing = ler('app/index.tsx');
const entrar = landing.slice(landing.indexOf('function IrParaEntrar'), landing.indexOf('\n}\n', landing.indexOf('function IrParaEntrar')));
assert.match(entrar, /setTimeout\(\(\) => router\.replace\('\/sign-in'\), 0\)/);
assert.match(entrar, /clearTimeout/);

console.log('inicio-endereco-proprio: ok');
