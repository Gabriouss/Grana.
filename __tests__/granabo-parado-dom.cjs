'use strict';
/* Granabô do Granachat (24/12/2026): a animação contínua no lugar da piscada.
   Mascote real no Chromium, com o relógio do teste: ordem dos filmes, tamanho e
   nenhum instante sem imagem. */
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { playwright } = require('./helpers/admin-ui-local.cjs');
const { pacote, documento, RAIZ } = require('./helpers/pacote-dom.cjs');

const fontes = ['Granabo3D', 'GranaboFluido'].map(n => fs.readFileSync(path.join(RAIZ, `components/${n}.tsx`), 'utf8')).join('');
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==#';
const imagens = Object.fromEntries([...fontes.matchAll(/require\('(@\/assets\/[^']+)'\)/g)].map(m => [m[1], `module.exports={uri:${JSON.stringify(PIXEL + path.basename(m[1]))},width:10,height:10};`]));

/* Endereço novo por exibição: guarda o nome do filme no fim, para dar para ler. */
const comNome = `const buscar=window.fetch.bind(window),criar=URL.createObjectURL.bind(URL),soltar=URL.revokeObjectURL.bind(URL);window.enderecos=[];
window.fetch=async u=>{const r=await buscar(u);return{ok:r.ok,blob:async()=>Object.assign(await r.blob(),{nome:String(u).replace(/^.*granabo-/,'granabo-')})}};
URL.createObjectURL=b=>{const u=criar(b)+'#'+b.nome;window.enderecos.push(u);return u};URL.revokeObjectURL=u=>{window.enderecos=window.enderecos.filter(x=>x!==u);soltar(u.split('#')[0])};`;

const codigo = comNome + pacote(`
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { View } from 'react-native';
import Granabo3D from '@/components/Granabo3D';
import { saidaDoLaco } from '@/components/GranaboFluido';
window.saidaDoLaco = saidaDoLaco;
function App() {
  const [pulso, set] = useState(0); window.tocar = () => set(p => p + 1);
  return <View><View testID="fixo"><Granabo3D tamanho={88} variante="hero" estado="repouso" pulsoInteracao={pulso} /></View>
    <View testID="solto"><Granabo3D tamanho={88} variante="hero" estado={pulso ? 'feliz' : 'saudacao'} pulsoInteracao={pulso} /></View>
    <View testID="avatar"><Granabo3D tamanho={36} estado="repouso" /></View></View>;
}
createRoot(document.getElementById('raiz')).render(<App />);`, {
  ...imagens,
  'expo-asset': 'exports.Asset={fromModule:m=>({uri:m.uri})};',
  /* window.falhar: filme que nunca avisa que carregou. */
  'expo-image': 'const {createElement:h}=require("react");exports.Image=p=>h("img",{src:p.source&&p.source.uri,style:p.style,onLoad:()=>{if(!(window.falhar&&p.source.uri.includes(window.falhar)))p.onLoad&&p.onLoad()}});',
});

/* Anota cada troca do que está na tela, em ordem. */
const vigiar = () => {
  window.visto = { fixo: [], solto: [], avatar: [] };
  const olhar = () => {
    for (const id in window.visto) {
      const agora = [...document.querySelectorAll(`[data-testid="${id}"] img`)].map(i => (i.getAttribute('src') || '').replace(/^.*#granabo-|\..*$/g, '')).join('+');
      const v = window.visto[id];
      if (v[v.length - 1] !== agora) v.push(agora);
    }
  };
  olhar();
  new MutationObserver(olhar).observe(document.body, { subtree: true, childList: true, attributes: true });
};
/* Tira as passagens em que o filme anterior ainda cobre o novo ("a+b"). */
const filmes = v => v.filter(x => !x.includes('+')).filter((x, i, l) => x !== l[i - 1]);

(async () => {
  const navegador = await playwright().chromium.launch();
  const abrir = async (reducedMotion, falhar) => {
    const page = await navegador.newPage({ viewport: { width: 500, height: 500 }, reducedMotion });
    page.on('pageerror', e => { console.error('erro na página:', e.message); process.exitCode = 1; });
    await page.clock.install({ time: 0 });
    if (falhar) await page.addInitScript(f => { window.falhar = f; }, falhar);
    await page.setContent(documento(codigo));
    if (falhar) await page.evaluate(f => { window.falhar = f; }, falhar);
    await page.locator('[data-testid="fixo"] img').first().waitFor({ state: 'attached' });
    await page.evaluate(vigiar);
    return page;
  };
  /* O relógio é do teste, mas a imagem carrega de verdade: anda aos poucos. */
  const andar = async (p, ms) => { for (let t = 0; t < ms; t += 100) { await p.clock.runFor(100); await p.evaluate(() => Promise.all([...document.images].map(i => i.decode().catch(() => {})))); } };
  const ver = p => p.evaluate(() => window.visto);
  try {
    const p = await abrir('no-preference');
    await andar(p, 2500);
    let v = await ver(p);
    assert.deepEqual(filmes(v.fixo).slice(-1), ['parado'], 'no chat fixo ele fica no laço: ' + v.fixo);
    assert.ok(!v.fixo.join().includes('chegada'), 'o chat fixo não repete a chegada');
    assert.deepEqual(filmes(v.solto), ['chegada', 'parado'], 'na janela, chega uma vez e entra no laço');
    assert.deepEqual(v.avatar, ['frente'], 'o avatar pequeno continua na pose parada');

    const medidas = await p.evaluate(() => {
      const c = document.querySelector('[data-testid="fixo"] img'), r = c.getBoundingClientRect(), pai = c.parentElement.getBoundingClientRect();
      return [r.width, r.height, r.x + r.width / 2 - pai.x - pai.width / 2, r.y + r.height / 2 - pai.y - pai.height / 2];
    });
    const lado = 88 * 1.06;
    [lado * 456 / 432, lado * 540 / 432, 0, 0].forEach((e, i) => assert.ok(Math.abs(medidas[i] - e) < 0.2, 'mesma escala e mesmo centro da pose parada: ' + medidas));

    await p.evaluate(vigiar);
    await p.evaluate(() => { window.tocar(); });
    await andar(p, 100);
    await p.evaluate(() => { window.tocar(); });
    await andar(p, 2400);
    v = await ver(p);
    for (const id of ['fixo', 'solto']) {
      assert.match(filmes(v[id]).join(' '), /^parado (ponte-\d{3} )?toque parado$/, `toque: uma reação só, e volta ao laço (${id}): ` + v[id]);
      assert.ok(v[id].every(Boolean), 'nunca fica sem imagem: ' + v[id]);
    }

    /* Segundo toque: no Safari, repetir o endereço congela o filme no último quadro. */
    const enderecos = () => p.evaluate(() => { window.usados = []; new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => n.tagName === 'IMG' && window.usados.push(n.src)))).observe(document.querySelector('[data-testid="fixo"]'), { subtree: true, childList: true }); });
    await enderecos();
    for (let i = 0; i < 2; i++) { await p.evaluate(() => { window.tocar(); }); await andar(p, 2600); }
    const usados = await p.evaluate(() => window.usados);
    assert.equal(usados.filter(u => u.includes('granabo-toque')).length, 2, 'dois toques, dois filmes: ' + usados);
    assert.ok(usados.every(u => u.startsWith('blob:')) && new Set(usados).size === usados.length, 'cada exibição tem endereço próprio: ' + usados);
    assert.equal(await p.evaluate(() => window.enderecos.length), 2, 'só os dois laços na tela seguram memória');

    /* Saída do laço em qualquer quadro: espera curta e sempre num quadro da lista. */
    const saidas = await p.evaluate(() => Array.from({ length: 157 }, (_, q) => window.saidaDoLaco((q + 0.5) * 1000 / 30 + 3 * 157 * 1000 / 30)));
    saidas.forEach(({ esperaMs, proximo }, q) => {
      assert.ok(esperaMs >= 0 && esperaMs <= 301, `quadro ${q}: espera ${esperaMs}`);
      if (q <= 4 || q >= 147) assert.deepEqual([esperaMs, proximo], [0, 'toque'], `quadro ${q} já é neutro`);
      else if (q <= 138) {
        const saida = Number(proximo.replace('ponte', ''));
        assert.ok(saida >= q && Math.abs((q + 0.5 + esperaMs * 0.03) - (saida + 1)) < 0.01, `quadro ${q} sai em ${proximo} (${esperaMs})`);
      }
    });

    const semToque = await abrir('no-preference', 'toque');
    await andar(semToque, 300);
    await semToque.evaluate(() => window.tocar());
    await andar(semToque, 4000);
    v = await ver(semToque);
    assert.equal(v.fixo[v.fixo.length - 1], 'parado', 'filme que não carrega é pulado: ' + v.fixo);

    const semChegada = await abrir('no-preference', 'chegada');
    await andar(semChegada, 2500);
    v = await ver(semChegada);
    assert.equal(v.solto[v.solto.length - 1], 'parado', 'sem a chegada, ele aparece no laço: ' + v.solto);

    const r = await abrir('reduce');
    await r.evaluate(() => window.tocar());
    await andar(r, 3000);
    v = await ver(r);
    assert.ok(![...v.fixo, ...v.solto].join().match(/parado|chegada|toque|ponte/), 'com movimento reduzido não há filme: ' + JSON.stringify(v));
    console.log('OK Granabô do Granachat: chegada, laço, toque com ponte e movimento reduzido');
  } finally { await navegador.close(); }
})().catch(e => { console.error(e); process.exit(1); });
