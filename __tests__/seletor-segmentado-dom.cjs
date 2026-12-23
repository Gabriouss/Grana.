'use strict';
/* Seletor segmentado discreto (Gabriel, 23/12/2026): sem trilho, 30 px ao lado
   da barra da web com alvo de 44 px, e no celular o mesmo espaço de antes. */
const assert = require('node:assert/strict');
const { playwright } = require('./helpers/admin-ui-local.cjs');
const { pacote, documento } = require('./helpers/pacote-dom.cjs');

const codigo = pacote(`
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { View } from 'react-native';
import SegmentedTabs from '@/components/SegmentedTabs';
import { instalarAnelDeFoco } from '@/lib/foco-web';
instalarAnelDeFoco();
function App() {
  const [v, set] = useState('a');
  return <View style={{ width: 312, padding: 20 }}><View testID="caixa">
    <SegmentedTabs options={[{ key: 'a', label: 'Mês' }, { key: 'b', label: '7 Dias' }, { key: 'c', label: 'Entradas' }]} value={v} onChange={x => { window.valor = x; set(x); }} />
  </View></View>;
}
createRoot(document.getElementById('raiz')).render(<App />);`, {
  '@/lib/breakpoints': 'exports.useColunaLateral=()=>window.COLUNA;exports.useWebLarga=()=>window.COLUNA>0;',
  '@/lib/haptics': 'exports.hapticSelection=()=>{};',
  'expo-modules-core': 'exports.requireOptionalNativeModule=()=>null;',
});

(async () => {
  const navegador = await playwright().chromium.launch();
  try {
    for (const [nome, coluna, ocupa, alvo] of [['web larga', 248, 30, 44], ['celular', 0, 54, 44]]) {
      const page = await navegador.newPage({ viewport: { width: 500, height: 300 } });
      await page.setContent(documento(`window.COLUNA=${coluna};` + codigo));
      await page.getByRole('tab').nth(2).waitFor(); await page.waitForTimeout(150);
      const ler = () => page.evaluate(() => {
        const caixa = document.querySelector('[data-testid="caixa"]').getBoundingClientRect(), abas = [...document.querySelectorAll('[role=tab]')];
        const pilula = abas[0].parentElement.children[1], c = getComputedStyle(pilula), r = e => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; };
        const x = abas[1].getBoundingClientRect(), meio = x.x + x.width / 2;
        let alvo = 0; for (let y = 0; y < 120; y++) if (abas[1].contains(document.elementFromPoint(meio, y))) alvo++;
        const trilhos = []; for (let e = abas[0].parentElement; e.dataset.testid !== 'caixa'; e = e.parentElement) { const s = getComputedStyle(e); trilhos.push(s.backgroundColor, s.borderTopWidth); }
        return { caixa: r({ getBoundingClientRect: () => caixa }), abas: abas.map(r), pilula: r(pilula), fundo: c.backgroundColor, fio: c.borderTopWidth, alvo, trilhos, cores: abas.map(a => getComputedStyle(a.querySelector('div')).color) };
      });
      const m = await ler();
      assert.equal(m.caixa.h, ocupa, `${nome}: espaço ocupado`);
      assert.equal(m.alvo, alvo, `${nome}: alvo de clique`);
      assert.ok(Math.max(...m.abas.map(a => a.w)) - Math.min(...m.abas.map(a => a.w)) < 0.5, `${nome}: partes iguais`);
      assert.deepEqual([m.pilula.x, m.pilula.y, m.pilula.w, m.pilula.h].map(Math.round), [m.abas[0].x, m.abas[0].y, m.abas[0].w, m.abas[0].h].map(Math.round), `${nome}: fundo na opção escolhida`);
      if (!coluna) assert.deepEqual([m.abas[0].x - m.caixa.x, m.abas[0].y - m.caixa.y, m.abas[0].h], [5, 5, 44], 'celular: as opções não saem do lugar');
      else assert.equal(m.abas[0].x, m.caixa.x, 'web larga: alinhado à borda do bloco');
      assert.equal(m.fio, '0px'); assert.ok(m.trilhos.every(t => t === 'rgba(0, 0, 0, 0)' || t === '0px'), `${nome}: sem trilho nem moldura`);
      assert.deepEqual(m.cores.slice(0, 2), ['rgb(239, 255, 250)', 'rgb(127, 169, 160)'], `${nome}: cores do design system`);
      // Foco por teclado: o anel cabe inteiro dentro do recorte da rolagem.
      await page.keyboard.press('Tab');
      const foco = await page.evaluate(() => { const a = document.activeElement, s = getComputedStyle(a), b = a.getBoundingClientRect(), p = a.parentElement.parentElement.getBoundingClientRect(), f = parseFloat(s.outlineWidth) + parseFloat(s.outlineOffset);
        return { papel: a.getAttribute('role'), estilo: s.outlineStyle, cabe: b.top - f >= p.top && b.bottom + f <= p.bottom && b.left - f >= p.left && b.right + f <= p.right }; });
      assert.deepEqual(foco, { papel: 'tab', estilo: 'solid', cabe: true }, `${nome}: foco visível`);
      // Clique na área invisível, acima do desenho.
      await page.mouse.click(m.abas[2].x + m.abas[2].w / 2, m.abas[2].y - (coluna ? 5 : -2));
      await page.waitForTimeout(700);
      assert.equal(await page.evaluate(() => window.valor), 'c');
      const d = await ler();
      assert.ok(Math.abs(d.pilula.x - d.abas[2].x) < 1, `${nome}: o fundo desliza até a escolhida`);
      await page.close();
    }
    console.log('OK seletor segmentado discreto');
  } finally { await navegador.close(); }
})().catch(e => { console.error(e); process.exit(1); });
