'use strict';
/* Faturas de crédito na Início da web larga (24/12/2026): o vazio do bloco vira
   as compras da fatura em aberto, só as que cabem, sem cortar nem aumentar a
   faixa. Card, grade e regra de fatura são os reais, montados no Chromium. */
const assert = require('node:assert/strict');
const { playwright } = require('./helpers/admin-ui-local.cjs');
const { pacote, documento } = require('./helpers/pacote-dom.cjs');

const codigo = pacote(`
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { View } from 'react-native';
import WidgetGrid from '@/components/WidgetGrid';
import CreditSummaryCard from '@/components/CreditSummaryCard';
const raiz = createRoot(document.getElementById('raiz'));
window.montar = ({ vizinho, oculto, ...props }) => {
  window.OCULTO = oculto;
  const boletos = <View testID="vizinho" style={{ flexGrow: 1, height: vizinho }} />;
  flushSync(() => raiz.render(<View key={Math.random()} style={{ flex: 1 }}><WidgetGrid modelo="completo" widgets={[
    { chave: 'credito', conteudo: <View testID="credito" style={{ flexGrow: 1 }}><CreditSummaryCard compacto verbo="Clique" pagamentos={[]} onPress={() => {}} {...props} /></View> },
    { chave: 'boletos', conteudo: boletos },
  ]} /></View>));
};`, {
  '@/lib/breakpoints': 'exports.useBreakpoint=()=>({colunas:3});exports.useWebLarga=()=>true;',
  '@/lib/privacy-context': 'exports.usePrivacy=()=>({hidden:!!window.OCULTO});',
  '@/lib/sessao-offline': '',
  '@/lib/supabase': 'exports.supabase={};',
  '@/components/SuperficieVidro': 'exports.__esModule=true;exports.default=()=>null;',
  '@expo/vector-icons/Ionicons': 'exports.__esModule=true;exports.default=()=>null;',
  '@/lib/haptics': 'exports.hapticSelection=()=>{};',
  'expo-blur': 'exports.BlurView=()=>null;',
});

const cartao = (id, name) => ({ id, name, bank: 'c6', color: '#fff', closing_day: 10, due_day: 20, wallet_id: 'w' });
const compra = (id, dia, amount, extra = {}) => ({ id, type: 'out', payment_method: 'credit', card_id: 'c6', description: 'Compra ' + id, amount, occurred_on: dia, created_at: dia, ...extra });
const C6 = cartao('c6', 'C6'), NU = cartao('nu', 'Nubank');
const muitas = Array.from({ length: 20 }, (_, i) => compra('n' + String(i).padStart(2, '0'), `2026-12-${String(11 + (i % 13)).padStart(2, '0')}`, 10.5));

(async () => {
  const navegador = await playwright().chromium.launch();
  try {
    const page = await navegador.newPage({ viewport: { width: 1440, height: 1200 } }), erros = [];
    page.on('pageerror', e => erros.push(e.message));
    await page.clock.setFixedTime(new Date('2026-12-24T15:00:00'));
    await page.setContent(documento(codigo));
    assert.deepEqual(erros, [], 'a página montou');
    const ver = async props => {
      await page.evaluate(p => window.montar({ year: 2026, month: 11, cards: [], transactions: [], vizinho: 300, ...p }), props);
      return page.evaluate(async () => {
        for (let i = 0; i < 6; i++) await new Promise(requestAnimationFrame);
        const bloco = document.querySelector('[data-testid="credito"]'), base = bloco.getBoundingClientRect();
        const linhas = [...bloco.querySelectorAll('[data-opcional-grade]')], vistas = linhas.filter(l => getComputedStyle(l).display !== 'none');
        return {
          texto: bloco.innerText, linhas: linhas.length, compras: vistas.map(v => v.innerText).filter(t => /R\$/.test(t)),
          altura: base.height, vizinho: document.querySelector('[data-testid="vizinho"]').getBoundingClientRect().height,
          dentro: vistas.every(v => { const r = v.getBoundingClientRect(); return r.bottom <= base.bottom && r.right <= base.right; }),
          sobra: base.bottom - Math.max(...vistas.map(v => v.getBoundingClientRect().bottom), 0),
          rola: bloco.scrollHeight > bloco.clientHeight + 1, html: bloco.innerHTML,
        };
      });
    };
    const inteiro = r => { assert.ok(r.dentro && !r.rola, 'nada cortado nem rolando'); assert.ok(Math.abs(r.altura - r.vizinho) <= 1, `a faixa não cresce (${r.altura} x ${r.vizinho})`); };

    // O caso do print: um cartão e muito espaço. Enche sem passar da base.
    let r = await ver({ cards: [C6], transactions: muitas });
    inteiro(r); assert.ok(r.compras.length >= 4 && r.compras.length < 12, `couberam ${r.compras.length}`);
    assert.ok(r.sobra < 50, `sobrou ${r.sobra}px, cabia mais uma`);
    assert.match(r.compras[0], /Últimas compras[\s\S]*23 dez/); assert.doesNotMatch(r.compras[0], /C6/, 'um cartão só não repete o nome');
    const cabemEm300 = r.compras.length;

    // Mais alto cabe mais; sem sobra não aparece título solto.
    r = await ver({ cards: [C6], transactions: muitas, vizinho: 420 }); inteiro(r); assert.ok(r.compras.length > cabemEm300);
    r = await ver({ cards: [C6], transactions: muitas, vizinho: 40 }); assert.equal(r.compras.length, 0); assert.doesNotMatch(r.texto, /Últimas compras/);

    // Dois cartões: mistura por data, diz de qual é, e deixa de fora o que não é da fatura em aberto.
    r = await ver({ cards: [C6, NU], vizinho: 480, transactions: [
      compra('futura', '2027-01-05', 30, { installment_current: 2, installment_total: 3, parent_id: 'x' }),
      compra('velha', '2026-12-12', 20), compra('nova', '2026-12-22', 40, { card_id: 'nu', installment_current: 1, installment_total: 10 }),
      compra('fechada', '2026-12-05', 99), compra('entrada', '2026-12-20', 77, { type: 'in' }),
      compra('pix', '2026-12-21', 55, { card_id: null, payment_method: 'pix' }),
    ] });
    inteiro(r); assert.equal(r.compras.length, 3);
    assert.match(r.compras[0], /22 dez\s+Compra nova\s+1\/10x · Nubank\s+R\$40,00/); assert.match(r.compras[1], /12 dez\s+Compra velha\s+C6/); assert.match(r.compras[2], /5 jan\s+Compra futura\s+2\/3x · C6/, 'dia que não chegou fica por último');

    // Ocultar valores: nem na tela nem no código da página.
    r = await ver({ cards: [C6], transactions: [compra('a', '2026-12-20', 123.45)], oculto: true });
    assert.equal(r.compras.length, 1); assert.doesNotMatch(r.html, /123,45/);

    // Vazios.
    r = await ver({ cards: [C6] }); inteiro(r); assert.match(r.texto, /Nenhuma compra nesta fatura\./); assert.match(r.texto, /R\$0,00/);
    r = await ver({ cards: [C6, NU] }); assert.match(r.texto, /Nenhuma compra nestas faturas\./);
    r = await ver({}); assert.match(r.texto, /Nenhum cartão cadastrado/); assert.equal(r.linhas, 0);

    // Descrição enorme fica em uma linha e não empurra o valor; fora da web larga nada muda.
    r = await ver({ cards: [C6], transactions: [compra('a', '2026-12-20', 1234567.89, { description: 'Supermercado'.repeat(20) })] }); inteiro(r); assert.match(r.compras[0], /R\$1\.234\.567,89/);
    r = await ver({ cards: [C6], transactions: muitas, compacto: false }); assert.equal(r.linhas, 0);
    assert.deepEqual(erros, []);
    console.log('OK compras da fatura na Início: só as que cabem, dois cartões, vazio e valor oculto');
  } finally { await navegador.close(); }
})().catch(e => { console.error(e); process.exit(1); });
