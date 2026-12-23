'use strict';
/* Granabô do chat fixo na lateral da web (Gabriel, 23/12/2026: "deixa ele normal
   paradinho mesmo, só piscando"). Mascote real, com o relógio do teste. */
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { playwright } = require('./helpers/admin-ui-local.cjs');
const { pacote, documento, RAIZ } = require('./helpers/pacote-dom.cjs');

const POSES = ['frente', 'piscando', 'inclinado', 'pensando', 'feliz'];
const mascote = fs.readFileSync(path.join(RAIZ, 'components/Granabo3D.tsx'), 'utf8');
const imagens = Object.fromEntries([...mascote.matchAll(/require\('(@\/assets\/[^']+)'\)/g)].map(m => [m[1], `module.exports={uri:${JSON.stringify('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==#' + path.basename(m[1]))},width:10,height:10};`]));
assert.ok(POSES.every(p => Object.keys(imagens).some(i => i.includes(`granabo-${p}`))), 'as poses do mascote continuam no lugar: ' + Object.keys(imagens));
assert.doesNotMatch(mascote + fs.readFileSync(path.join(RAIZ, 'components/Granachat.tsx'), 'utf8'), /dancando|emDanca|DANCA_MS|dancaCorpo/, 'não sobrou nada da dança');

const codigo = pacote(`
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { View } from 'react-native';
import Granabo3D from '@/components/Granabo3D';
function App() {
  const [pulso, set] = useState(0); window.tocar = () => set(p => p + 1);
  return <View><View testID="fixo"><Granabo3D tamanho={88} variante="hero" estado="repouso" quieto pulsoInteracao={pulso} /></View>
    <View testID="solto"><Granabo3D tamanho={88} variante="hero" estado="repouso" /></View></View>;
}
createRoot(document.getElementById('raiz')).render(<App />);`, {
  ...imagens,
  'expo-asset': 'exports.Asset={fromModule:()=>({downloadAsync:()=>Promise.resolve()})};',
  'expo-image': 'const {createElement:h}=require("react");exports.Image=p=>h("img",{src:p.source&&p.source.uri});',
});

/* Junta, quadro a quadro, as poses que apareceram e onde a imagem estava. */
const vigiar = () => {
  window.visto = { fixo: { poses: {}, lugares: {} }, solto: { poses: {}, lugares: {} } };
  const olhar = () => {
    for (const id of ['fixo', 'solto']) {
      const imgs = [...document.querySelectorAll(`[data-testid="${id}"] img`)];
      if (!imgs.length) continue;
      const c = imgs[0].getBoundingClientRect(), v = window.visto[id];
      for (const i of imgs) v.poses[(i.getAttribute('src') || '').replace(/^.*#granabo-|\..*$/g, '')] = 1;
      v.lugares[[c.x, c.y, c.width].map(n => n.toFixed(1)).join()] = 1;
    }
    requestAnimationFrame(olhar);
  };
  olhar();
};
const ver = p => p.evaluate(() => Object.fromEntries(Object.entries(window.visto).map(([k, v]) => [k, { poses: Object.keys(v.poses).sort(), lugares: Object.keys(v.lugares).length }])));

(async () => {
  const navegador = await playwright().chromium.launch();
  const abrir = async reducedMotion => {
    const page = await navegador.newPage({ viewport: { width: 500, height: 500 }, reducedMotion });
    page.on('pageerror', e => { console.error('erro na página:', e.message); process.exitCode = 1; });
    await page.clock.install({ time: 0 });
    await page.setContent(documento(codigo));
    await page.locator('[data-testid="fixo"] img').first().waitFor({ state: 'attached' });
    await page.evaluate(vigiar);
    return page;
  };
  try {
    const p = await abrir('no-preference');
    await p.clock.runFor(30000);
    let v = await ver(p);
    assert.deepEqual(v.fixo, { poses: ['frente', 'piscando'], lugares: 1 }, 'meio minuto parado de frente, só piscando');
    assert.ok(v.solto.poses.includes('inclinado') && v.solto.lugares > 5, 'fora do chat fixo ele segue flutuando e inclinando a cabeça');

    await p.evaluate(vigiar);
    await p.evaluate(() => window.tocar());
    await p.clock.runFor(400);
    v = await ver(p);
    assert.ok(v.fixo.poses.includes('feliz') && v.fixo.lugares > 1, 'o toque faz ele pular feliz');
    await p.clock.runFor(4000);
    await p.evaluate(vigiar);
    await p.clock.runFor(30000);
    v = await ver(p);
    assert.deepEqual(v.fixo, { poses: ['frente', 'piscando'], lugares: 1 }, 'depois do toque volta a ficar parado, piscando');

    const r = await abrir('reduce');
    await r.clock.runFor(30000);
    assert.deepEqual((await ver(r)).fixo, { poses: ['frente'], lugares: 1 }, 'com movimento reduzido nem pisca');
    console.log('OK Granabô do chat fixo parado, só piscando');
  } finally { await navegador.close(); }
})().catch(e => { console.error(e); process.exit(1); });
