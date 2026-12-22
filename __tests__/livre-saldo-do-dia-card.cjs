/*
 * Card do Livre na Início (web e celular) com o saldo de hoje (Gabriel,
 * 08/12/2026): "Se coloco que gastei R$ 50, o saldo do dia não fica negativo,
 * e deveria ficar negativo".
 *
 *   node __tests__/livre-saldo-do-dia-card.cjs
 *
 * Executa components/SafeToSpendCard.tsx com o núcleo e o lib/format.ts REAIS
 * (dublês só para react-native, tema, PrivacyValue e NumeroAnimado) e confere
 * que o texto é o mesmo do widget (WidgetText.saldoDoDia, conferido no fonte).
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const assert = require('node:assert/strict');

const root = path.resolve(process.env.RAIZ_DO_MODULO || path.join(__dirname, '..'));
let checagens = 0;
const ok = (cond, msg) => { checagens++; assert.ok(cond, msg); };
const ler = (arquivo) => fs.readFileSync(path.join(root, arquivo), 'utf8');

function carregar(arquivo, dubles = {}) {
  const exports = {};
  const js = ts.transpileModule(ler(arquivo), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  vm.runInNewContext(js, {
    exports, console, Date, Math, Number, String, Intl,
    require: (id) => {
      if (id in dubles) return dubles[id];
      if (id.startsWith('.')) return carregar(path.relative(root, path.resolve(root, path.dirname(arquivo), id.endsWith('.ts') ? id : id + '.ts')), dubles);
      throw new Error('import nao simulado em ' + arquivo + ': ' + id);
    },
  });
  return exports;
}

const app = carregar('lib/safe-to-spend.ts');
const format = carregar('lib/format.ts');
const jsx = (type, props) => ({ type, props: props ?? {} });
const qualquer = new Proxy({}, { get: (_alvo, chave) => (chave === Symbol.toPrimitive ? () => 0 : qualquer) });
const { default: Card } = carregar('components/SafeToSpendCard.tsx', {
  'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
  './SuperficieVidro': { __esModule: true, default: 'View' },
  'react-native': { StyleSheet: { create: (s) => s }, Text: 'Text', View: 'View' },
  '@/lib/theme': { tracking: {}, theme: qualquer, radius: qualquer, spacing: qualquer, card: qualquer, fonts: qualquer, type: qualquer, textStyles: qualquer, lh: () => 0 },
  '@/lib/format': format,
  '@/lib/safe-to-spend': app,
  './PrivacyValue': { __esModule: true, default: 'PrivacyValue' },
  './NumeroAnimado': { __esModule: true, default: ({ texto }) => texto },
  // Parte 2A de motion: o esqueleto de recarga só aparece com carregando; aqui vira marcador.
  './EsqueletoRecarga': { EsqueletoDoLivre: 'EsqueletoDoLivre', SurgirNumeros: 'View' },
});

function textos(data, destaque = false) {
  const saida = [];
  (function juntar(no) {
    if (no == null || no === false) return;
    if (typeof no === 'string' || typeof no === 'number') { saida.push(String(no)); return; }
    if (Array.isArray(no)) { no.forEach(juntar); return; }
    if (typeof no.type === 'function') { juntar(no.type(no.props)); return; }
    if (no.type === 'Text') {
      const filhos = [].concat(no.props.children).map((c) => (c && typeof c === 'object' && typeof c.type === 'function' ? c.type(c.props) : c));
      saida.push(filhos.filter((c) => typeof c !== 'object').join(''));
      juntar(filhos.filter((c) => c && typeof c === 'object'));
      return;
    }
    juntar(no.props?.children);
  })(Card({ data, destaque }));
  return saida.join(' | ').replace(/ /g, ' ');
}

const dia = (iso) => new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)), 12);
const tx = (id, type, amount, occurred_on) => ({ id, type, amount, occurred_on, payment_method: 'pix', card_id: null });
const BASE = [tx('salario', 'in', 600, '2026-12-01'), tx('mercado', 'out', 78, '2026-12-03')];
const conta = (lista, hoje = '2026-12-08') => app.calcularSafeToSpend(lista, [], dia(hoje));

for (const destaque of [false, true]) {
  const onde = destaque ? 'web larga' : 'celular';
  const semGasto = textos(conta(BASE), destaque);
  ok(/R\$21,75\s*\|?\s*livre hoje/.test(semGasto), `${onde}: sem gasto, "R$21,75 livre hoje": ${semGasto}`);
  ok(/Cota de hoje \| R\$21,75\/dia/.test(semGasto), `${onde}: linha da cota: ${semGasto}`);

  const acima = textos(conta([...BASE, tx('jantar', 'out', 50, '2026-12-08')]), destaque);
  ok(/− R\$28,25\s*\|?\s*acima da cota de hoje/.test(acima), `${onde}: R$50 gastos, "− R$28,25 acima da cota de hoje": ${acima}`);
  ok(/Cota de hoje \| R\$21,75\/dia/.test(acima), `${onde}: a cota não muda com o gasto de hoje`);
  ok(!/-R\$|R\$ *-/.test(acima), `${onde}: sinal tipográfico antes do R$, nunca hífen`);

  const amanha = textos(conta([...BASE, tx('jantar', 'out', 50, '2026-12-08')], '2026-12-09'), destaque);
  ok(/R\$20,52\s*\|?\s*livre hoje/.test(amanha), `${onde}: amanhã a cota é 20,52: ${amanha}`);

  /* Mês no vermelho: sem gasto hoje continua "Sem saldo"; com gasto hoje o
     negativo aparece, para não esconder o estouro do dia. */
  const vermelho = [tx('salario', 'in', 100, '2026-12-01'), tx('aluguel', 'out', 150, '2026-12-03')];
  ok(/Sem saldo disponível este mês/.test(textos(conta(vermelho), destaque)), `${onde}: mês sem saldo e sem gasto hoje`);
  const vermelhoComGasto = textos(conta([...vermelho, tx('pao', 'out', 10, '2026-12-08')]), destaque);
  ok(!/Sem saldo disponível/.test(vermelhoComGasto) && /− R\$10,00\s*\|?\s*acima da cota de hoje/.test(vermelhoComGasto), `${onde}: mês sem saldo com gasto hoje mostra o negativo: ${vermelhoComGasto}`);
}

/* Mesmo texto no widget: "livre hoje" e "acima da cota de hoje". */
{
  const kt = ler('modules/grana-voice-widget/android/src/main/java/com/gabriouss/grana/voicewidget/WidgetText.kt');
  const card = ler('components/SafeToSpendCard.tsx');
  ok(/acimaDaCota: *\{ *color: theme\.ink *\}/.test(card), 'Acima da cota usa texto neutro');
  for (const rotulo of ['livre hoje', 'acima da cota de hoje']) {
    ok(card.includes(`'${rotulo}'`) && kt.includes(` ${rotulo}"`), `"${rotulo}" igual na Início e no widget`);
  }
}

console.log(`livre-saldo-do-dia-card: ${checagens} checagens OK (Início celular e web larga, texto igual ao widget)`);
