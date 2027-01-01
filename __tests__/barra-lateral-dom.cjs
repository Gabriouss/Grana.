'use strict';
/* Moldura da web (Gabriel, 23/12/2026): barra e blocos no mesmo topo e na mesma
   base, logo clicável fora da barra e mês trocado pelo cabeçalho. */
const assert = require('node:assert/strict');
const { playwright } = require('./helpers/admin-ui-local.cjs');
const { pacote, documento } = require('./helpers/pacote-dom.cjs');

const codigo = pacote(`
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { TextInput, View, useWindowDimensions } from 'react-native';
import SideNav from '@/components/SideNav';
import ScreenHeader from '@/components/ScreenHeader';
import MonthSelector from '@/components/MonthSelector';
import { larguraDoPainel, RESPIRO_MOLDURA } from '@/lib/painel-lateral';
const ITENS = [['index', 'Início', 'inicio'], ['credito', 'Crédito', 'cartao']].map(([rota, rotulo, icone]) => ({ rota, rotulo, icone }));
const PERFIL = [{ rota: 'perfil', rotulo: 'Perfil', icone: 'perfil' }];
function App() {
  const [rota, setRota] = useState('credito');
  const [mes, setMes] = useState([2026, 11]);
  const painel = larguraDoPainel(useWindowDimensions().width);
  window.rota = rota; window.mes = mes;
  return <View style={{ flex: 1, flexDirection: 'row' }}>
    <SideNav itens={ITENS} rodape={PERFIL} rotaAtiva={rota} onNavegar={setRota} onMarca={() => { window.marca = (window.marca ?? 0) + 1; setRota('index'); }} />
    <View style={{ flex: 1 }}>
      <ScreenHeader title="Crédito" mes={<MonthSelector noCabecalho year={mes[0]} month={mes[1]} onChange={(a, m) => setMes([a, m])} />} />
      <View style={{ flex: 1, flexDirection: 'row', gap: RESPIRO_MOLDURA, padding: RESPIRO_MOLDURA }}>
        <View testID="bloco" style={{ flex: 1 }}><TextInput testID="rascunho" /></View>
        {painel > 0 && <View testID="painel" style={{ width: painel }} />}
      </View>
    </View>
  </View>;
}
createRoot(document.getElementById('raiz')).render(<App />);`, {
  '@/lib/auth-context': 'exports.useSession=()=>({session:{user:{user_metadata:{nome:"Ana Souza"}}}});',
  '@/lib/app-lock-context': 'exports.useAppLock=()=>({pronto:true,bloqueado:false});',
  '@/lib/haptics': 'exports.hapticSelection=()=>{};',
  '@/components/AuroraCalma': 'exports.__esModule=true;exports.default=()=>null;',
  '@/components/Granabo3D': 'exports.__esModule=true;exports.default=()=>null;',
  '@/components/CamadaVidro': 'exports.__esModule=true;exports.default=()=>null;',
  '@/components/FundoDosBlocos': 'exports.__esModule=true;exports.default=()=>null;',
  '@/components/IconeGrana': 'exports.__esModule=true;exports.default=()=>null;',
  '@/components/BrandLogotype': 'const {createElement:h}=require("react");exports.__esModule=true;exports.default=()=>h("i",{"data-logo":"",style:{display:"block",width:104,height:24}});',
  '@expo/vector-icons/Ionicons': 'exports.__esModule=true;exports.default=()=>null;',
  'expo-blur': 'exports.BlurView=()=>null;',
  'expo-linear-gradient': 'exports.LinearGradient=()=>null;',
  'react-native-svg': 'const n=()=>null;exports.__esModule=true;exports.default=n;for(const k of ["Defs","LinearGradient","RadialGradient","Path","Stop","Rect","Circle","G"])exports[k]=n;',
  'react-native-safe-area-context': 'const z={top:0,bottom:0,left:0,right:0};exports.useSafeAreaInsets=()=>z;exports.initialWindowMetrics={insets:z};exports.SafeAreaProvider=p=>p.children;',
  'expo-modules-core': 'exports.requireOptionalNativeModule=()=>null;',
});

(async () => {
  const navegador = await playwright().chromium.launch();
  try {
    const page = await navegador.newPage({ viewport: { width: 1440, height: 900 } }); page.setDefaultTimeout(8000);
    const erros = []; page.on('pageerror', e => erros.push(e.message));
    await page.setContent(documento(codigo));
    const logo = page.getByRole('link', { name: 'Grana, ir para a Início' });
    await logo.waitFor();

    for (const largura of [1024, 1280, 1440, 1920, 2080, 2560]) {
      await page.setViewportSize({ width: largura, height: 900 }); await page.waitForTimeout(150);
      const m = await page.evaluate(() => {
        const c = s => { const b = document.querySelector(s)?.getBoundingClientRect(); return b && { x: b.left, topo: b.top, base: b.bottom, fim: b.right }; };
        return { barra: c('#barra-lateral'), bloco: c('[data-testid=bloco]'), painel: c('[data-testid=painel]'), logo: c('a[href="/inicio"]'), rola: document.documentElement.scrollWidth - innerWidth };
      });
      assert.equal(m.barra.topo, 85, `${largura}: topo da barra 16 px abaixo da faixa`);
      assert.equal(m.barra.base, 884, `${largura}: base da barra a 16 px da janela`);
      for (const nome of ['bloco', 'painel']) if (m[nome]) assert.deepEqual([m[nome].topo, m[nome].base], [m.barra.topo, m.barra.base], `${largura}: ${nome} no nível da barra`);
      assert.equal(!!m.painel, largura >= 1824, `${largura}: conversa fixa só quando cabe`);
      assert.equal(m.bloco.x - m.barra.fim, 16, `${largura}: respiro entre a barra e os blocos`);
      assert.ok(m.logo.base <= 69 && m.logo.base - m.logo.topo === 44, `${largura}: logo na faixa, fora da barra, com alvo de 44 px`);
      assert.equal(m.rola, 0, `${largura}: sem rolagem lateral`);
    }

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByTestId('rascunho').fill('meio escrito');
    // Mês pelo cabeçalho, com a tela atrás no lugar.
    await page.getByRole('button', { name: /Dezembro.*Escolher mês/ }).click();
    await page.locator('[data-mes="9"]').click();
    await page.waitForFunction(() => window.mes[1] === 9);
    await page.getByRole('button', { name: /Outubro.*Escolher mês/ }).waitFor();
    await page.locator('[data-mes="9"]').waitFor({ state: 'detached' });

    // Logo: endereço de verdade, clique sem recarregar, Ctrl fica com o navegador.
    assert.equal(await logo.evaluate(e => e.tagName + e.getAttribute('href')), 'A/inicio');
    const livre = await logo.evaluate(e => e.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true })));
    assert.deepEqual([livre, await page.evaluate(() => window.marca ?? 0)], [true, 0], 'Ctrl clique abre outra aba, sem navegar aqui');
    await logo.click();
    await page.waitForFunction(() => window.rota === 'index' && window.marca === 1);
    assert.equal(await page.getByTestId('rascunho').inputValue(), 'meio escrito', 'a página não recarrega');

    // "Boa noite," sobe de tom com o Perfil aceso: o apagado não alcança 4,5:1 ali.
    const tom = () => page.getByRole('link', { name: 'Perfil' }).evaluate(e => getComputedStyle([...e.querySelectorAll('div')].find(d => !d.children.length && /^Bo/.test(d.textContent))).color);
    const parado = await tom();
    // O nome acessível começa pelo texto que se vê (WCAG 2.5.3).
    const perfil = await page.getByRole('link', { name: 'Perfil' }).evaluate(e => [e.getAttribute('aria-label'), e.innerText.replace(/\s+/g, ' ').trim()]);
    assert.equal(perfil[0], `${perfil[1]}, Perfil`);
    await page.getByRole('link', { name: 'Perfil' }).click(); await page.waitForFunction(() => window.rota === 'perfil');
    assert.notEqual(await tom(), parado, 'saudação mais clara no item ativo');
    assert.deepEqual(erros, []);
    console.log('OK barra lateral: níveis, logo e mês pelo cabeçalho');
  } finally { await navegador.close(); }
})().catch(e => { console.error(e); process.exit(1); });
