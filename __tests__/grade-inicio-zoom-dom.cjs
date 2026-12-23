'use strict';
/* Encaixe dos blocos da Início (23/12/2026): os cards de uma faixa terminam na
   mesma base em qualquer zoom. Com zoom a borda de "1px" vira 1,25, 1,11, 0,909
   ou 0,8px, e a grade antiga só reconhecia a moldura quando lia exatamente 1px. */
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { playwright } = require('./helpers/admin-ui-local.cjs');
const { pacote, documento, RAIZ } = require('./helpers/pacote-dom.cjs');

// Os três cards próprios da Início precisam aceitar o esticamento.
for (const f of ['app/(app)/index.tsx', 'components/CreditSummaryCard.tsx', 'components/SafeToSpendCard.tsx'])
  assert.match(fs.readFileSync(path.join(RAIZ, f), 'utf8'), /cardCompacto: \{[^}]*flexGrow: 1/, `${f}: cardCompacto precisa de flexGrow: 1`);

// Os envoltórios do tour ficam entre a célula e o card: sem crescer, prendem o card em cima.
for (const bloco of ['saldo', 'credito'])
  assert.match(fs.readFileSync(path.join(RAIZ, 'app/(app)/index.tsx'), 'utf8'), new RegExp(`tourRefs\\.current\\.${bloco} = n;\\s*\\}\\}\\s*style=\\{blocosEmCard && styles\\.cresceNaGrade\\}`), `${bloco}: o envoltório precisa crescer`);

const codigo = pacote(`
import { createRoot } from 'react-dom/client';
import { StyleSheet, View } from 'react-native';
import WidgetGrid from '@/components/WidgetGrid';
const altos = { saldo: 220, cofrinhos: 150, atalhos: 60, fluxo: 260, categoria: 410, orcamento: 240, credito: 170, boletos: 60, timeline: 190, lancamentos: 300 };
const extra = { opcionalGrade: '1' };
const estilos = StyleSheet.create({ opcional: { display: 'none' } });
const Card = ({ k }) => (
  <View testID={'card-' + k} style={{ flexGrow: 1, borderWidth: 1, borderColor: '#fff', padding: 12 }}>
    <View dataSet={k === 'lancamentos' ? { larguraCheia: '1' } : undefined} style={{ height: 20 }} />
    <View style={{ height: altos[k] }} testID={'corpo-' + k} />
    {k === 'boletos' && Array.from({ length: 9 }, (_, i) => i).map(i => <View key={i} dataSet={extra} testID="opcional" style={estilos.opcional}><View style={{ height: 50 }} /></View>)}
  </View>
);
createRoot(document.getElementById('raiz')).render(
  <View style={{ flex: 1 }}><WidgetGrid modelo={window.MODELO} widgets={Object.keys(altos).map(chave => ({ chave, conteudo: <Card k={chave} /> }))} /></View>
);`, {
  '@/lib/breakpoints': 'exports.useBreakpoint=()=>({colunas:3});',
  '@/lib/sessao-offline': '',
  '@/lib/supabase': 'exports.supabase={};',
});

const BORDAS = { 0.8: 1.25, 0.9: 1.111, 1: 1, 1.1: 0.909, 1.25: 0.8 };
(async () => {
  await Promise.all(Object.entries(BORDAS).map(async ([zoom, borda]) => {
    /* O zoom do navegador muda a densidade real da tela. O `deviceScaleFactor`
       do Playwright não arredonda a borda, por isso a densidade vem do Chromium. */
    const navegador = await playwright().chromium.launch({ args: ['--force-device-scale-factor=' + zoom] });
    try {
      for (const modelo of ['essencial', 'metas', 'completo']) {
        const contexto = await navegador.newContext({ viewport: null });
        const page = await contexto.newPage(), erros = [];
        page.on('pageerror', e => erros.push(e.message));
        const cdp = await contexto.newCDPSession(page);
        await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1200, deviceScaleFactor: 0, mobile: false });
        await page.setContent(documento(`window.MODELO=${JSON.stringify(modelo)};` + codigo));
        await page.waitForSelector('[data-bloco]', { timeout: 10000 }).catch(e => { throw Error(erros.join(' | ') || e.message); });
        const r = await page.evaluate(async () => {
          const quadros = async n => { while (n--) await new Promise(requestAnimationFrame); };
          await quadros(6);
          const grade = document.querySelector('[data-bloco]').parentElement;
          let mudancas = 0;
          const mo = new MutationObserver(l => { mudancas += l.length; });
          mo.observe(grade, { subtree: true, attributes: true });
          await quadros(20); mo.disconnect();
          const faixas = {};
          for (const c of grade.children) (faixas[getComputedStyle(c).gridRowStart] ??= []).push(c.querySelector('[data-testid^="card-"]').getBoundingClientRect().bottom);
          const boletos = document.querySelector('[data-testid="card-boletos"]'), opc = [...document.querySelectorAll('[data-testid="opcional"]')];
          const vistos = opc.filter(o => getComputedStyle(o).display !== 'none');
          const corpo = document.querySelector('[data-testid="corpo-lancamentos"]');
          return {
            borda: parseFloat(getComputedStyle(document.querySelector('[data-testid^="card-"]')).borderTopWidth), mudancas,
            diferencas: Object.values(faixas).map(b => Math.max(...b) - Math.min(...b)),
            opcionais: vistos.length,
            cabem: vistos.every(o => o.getBoundingClientRect().bottom <= boletos.getBoundingClientRect().bottom),
            temBoletos: !!boletos, limite: corpo && parseFloat(corpo.style.maxWidth), oito: (grade.clientWidth + 16) * 2 / 3 - 16,
            rolagem: document.documentElement.scrollWidth - innerWidth,
          };
        });
        const caso = `${modelo} a ${Math.round(zoom * 100)}%`;
        assert.deepEqual(erros, [], caso);
        assert.ok(Math.abs(r.borda - borda) < 0.01, `${caso}: a borda real deveria ser ${borda}, veio ${r.borda}`);
        for (const d of r.diferencas) assert.ok(d <= 1, `${caso}: blocos da mesma faixa com ${d.toFixed(1)} px de diferença na base`);
        assert.equal(r.mudancas, 0, `${caso}: a grade não pode ficar se medindo em laço`);
        if (r.temBoletos) assert.ok(r.opcionais > 0 && r.opcionais < 9 && r.cabem, `${caso}: linhas opcionais só no espaço que sobra (${r.opcionais})`);
        if (r.limite != null) assert.ok(r.limite <= r.oito - 24 && r.limite > r.oito - 24 - 4, `${caso}: limite de largura dos lançamentos (${r.limite})`);
        assert.ok(r.rolagem <= 0, `${caso}: rolagem lateral`);
        await contexto.close();
      }
    } finally { await navegador.close(); }
  }));
  console.log('OK encaixe da Início: 3 modelos em 5 zooms, bases iguais, opcionais e limite de largura');
})().catch(e => { console.error(e); process.exit(1); });
