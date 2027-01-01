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

// Valor por mês em destaque e o total à vista logo abaixo, tudo calculado a partir de `VALORES`.
const fontePlanos = ler('components/landing-nova/Planos.tsx');
const VALORES = Object.fromEntries([...oferta.match(/VALORES[^=]*=\s*\{([^}]*)\}/)[1].matchAll(/(\w+):\s*([\d.]+)/g)].map((m) => [m[1], Number(m[2])]));
assert.deepEqual(VALORES, { mensal: 9.9, semestral: 54.9, anual: 97.9 }, 'preços cobrados');
const reais = (v) => `R$${(Math.round(v * 100) / 100).toFixed(2).replace('.', ',')}`;
const CONTA = {
  mensal: { mes: reais(VALORES.mensal) },
  semestral: { mes: reais(VALORES.semestral / 6), total: reais(VALORES.semestral), economia: reais(VALORES.mensal * 6 - VALORES.semestral) },
  anual: { mes: reais(VALORES.anual / 12), total: reais(VALORES.anual), economia: reais(VALORES.mensal * 12 - VALORES.anual) },
};
assert.deepEqual(CONTA, {
  mensal: { mes: 'R$9,90' },
  semestral: { mes: 'R$9,15', total: 'R$54,90', economia: 'R$4,50' },
  anual: { mes: 'R$8,16', total: 'R$97,90', economia: 'R$20,90' },
}, 'conta aprovada pelo autor');
assert.doesNotMatch(fontePlanos, /R\$\s?\d|\d+,\d{2}/, 'nenhum preço digitado à mão');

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

  const limpo = (t) => t.replace(/<[^>]+>/g, ' ').replace(/&nbsp;|\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  const cartoes = planos.split(/<div class="oferta[ "]/).slice(1);
  assert.equal(cartoes.length, 3, 'três cartões');
  const COBRANCA = { semestral: 'a cada 6 meses', anual: 'uma vez por ano' };
  ['mensal', 'anual', 'semestral'].forEach((plano, i) => {
    const { mes, total, economia } = CONTA[plano];
    const valor = cartoes[i].match(/<div class="valor">([\s\S]*?)<\/div>(<p class="total">([\s\S]*?)<\/p>)?/);
    assert.equal(limpo(valor[1]), `${mes} por mês`, `${plano}: valor por mês em destaque`);
    if (!total) return assert.equal(valor[2], undefined, 'mensal: sem segunda linha');
    assert.equal(limpo(valor[3] ?? ''), `${total} à vista, ${COBRANCA[plano]}`, `${plano}: total colado no valor por mês`);
    const textoCartao = limpo(cartoes[i].split('class="saidas"')[0]);
    assert.equal(textoCartao.split(economia).length, 2, `${plano}: economia dita uma vez`);
    assert.equal(textoCartao.split(total).length, 2, `${plano}: total dito uma vez`);
  });
  const linha = planos.match(/<tr class="preco">[\s\S]*?<\/tr>/);
  assert.ok(linha, 'preço na tabela de comparação');
  assert.deepEqual([...linha[0].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => limpo(c[1]).replace(/\$ /g, '$')), [
    'Em breve', CONTA.mensal.mes, `${CONTA.semestral.mes} ${CONTA.semestral.total} à vista`, `${CONTA.anual.mes} ${CONTA.anual.total} à vista`,
  ], 'tabela igual aos cartões');
  assert.doesNotMatch(limpo(planos), /\b\d+\s?x\b|parcel|sem juros|\*/i, 'nenhuma parcela anunciada');
  assert.doesNotMatch(html.slice(0, inicio) + html.slice(fim), LINK, 'nenhum link de compra fora dos planos');
  const texto = html.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ');
  assert.doesNotMatch(texto, /cakto/i, 'nome fora do texto da página');
  console.log('landing-planos-web: código e página exportada ok');
} else {
  console.log('landing-planos-web: código ok (sem página exportada para conferir)');
}
