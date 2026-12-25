// Landing: os três links de assinatura certos, só na seção de planos, sem o nome da empresa de pagamento no texto.
// Confere o código e, quando existir, a página exportada (dist/index.html).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const raiz = path.join(__dirname, '..');
const ler = (p) => fs.readFileSync(path.join(raiz, p), 'utf8');
const MENSAL = 'https://pay.cakto.com.br/esgddv2_1096987';
const ANUAL = 'https://pay.cakto.com.br/323b2rs';
const SEMESTRAL = 'https://pay.cakto.com.br/okspr8o';
const LINK = /https?:\/\/pay\.cakto\.com\.br\/[\w-]+/g;

const oferta = ler('lib/oferta-landing.ts');
assert.match(oferta, new RegExp(`mensal: '${MENSAL}'`), 'link do plano mensal');
assert.match(oferta, new RegExp(`anual: '${ANUAL}'`), 'link do plano anual');
assert.match(oferta, new RegExp(`semestral: '${SEMESTRAL}'`), 'link do plano semestral');
assert.deepEqual(oferta.match(LINK), [MENSAL, ANUAL, SEMESTRAL], 'só os três links na oferta');

// Regra permanente do autor: o R$ fica colado ao número.
assert.match(ler('components/landing-nova/Planos.tsx'), /const reais = \(v: number\) => `R\$\$\{v\.toFixed\(2\)/, 'R$ colado ao número');

const pasta = 'components/landing-nova';
for (const nome of fs.readdirSync(path.join(raiz, pasta)).filter((n) => /\.tsx?$/.test(n))) {
  const fonte = ler(`${pasta}/${nome}`);
  assert.doesNotMatch(fonte, /cakto/i, `${nome}: sem link ou nome escrito direto`);
  if (nome !== 'Planos.tsx') assert.doesNotMatch(fonte, /COMPRA_WEB/, `${nome}: compra só na seção de planos`);
}

const pagina = path.join(raiz, 'dist/index.html');
if (fs.existsSync(pagina)) {
  const html = fs.readFileSync(pagina, 'utf8');
  const inicio = html.search(/<section[^>]*id="planos"/);
  assert.ok(inicio >= 0, 'seção de planos na página');
  const fim = html.indexOf('</section>', inicio);
  const planos = html.slice(inicio, fim);
  const botoes = [...planos.matchAll(/<a\b[^>]*href="(https:\/\/pay\.cakto[^"]+)"[^>]*>/g)];
  assert.deepEqual(botoes.map((b) => b[1]), [MENSAL, ANUAL, SEMESTRAL], 'mensal, anual e semestral, nesta ordem');
  assert.match(botoes[0][0], /plano mensal/);
  assert.match(botoes[1][0], /plano anual/);
  assert.match(botoes[2][0], /plano semestral/);
  assert.doesNotMatch(html.slice(0, inicio) + html.slice(fim), LINK, 'nenhum link de compra fora dos planos');
  const texto = html.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ');
  assert.doesNotMatch(texto, /cakto/i, 'nome fora do texto da página');
  console.log('landing-planos-web: código e página exportada ok');
} else {
  console.log('landing-planos-web: código ok (sem página exportada para conferir)');
}
