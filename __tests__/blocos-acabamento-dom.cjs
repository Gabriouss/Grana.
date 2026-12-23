'use strict';
/* Todo bloco das telas depois do login, na web, com o acabamento do Livre para
   gastar (Gabriel, 23/12/2026). Uma regra só, ligada pelo layout do app. */
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { playwright } = require('./helpers/admin-ui-local.cjs');
const { pacote, documento, RAIZ } = require('./helpers/pacote-dom.cjs');
const ler = p => fs.readFileSync(path.join(RAIZ, p), 'utf8');

const layout = ler('app/(app)/_layout.tsx');
assert.match(layout, /<BlocosEmDestaque\.Provider value=\{Platform\.OS === 'web' && \(ehAmplo \? 'folgado' : true\)\}>/, 'o layout do app liga a regra, só na web, e a folga maior só na tela larga');
for (const p of ['app/(auth)/sign-in.tsx', 'app/(auth)/sign-up.tsx', 'app/assinar.tsx', 'app/_layout.tsx']) {
  if (fs.existsSync(path.join(RAIZ, p))) assert.doesNotMatch(ler(p), /BlocosEmDestaque/, `${p} fica como estava`);
}

assert.equal((ler('app/(app)/lancamentos.tsx').match(/<BlocoDaWeb /g) || []).length, 2, 'os dois resumos do Débito e Pix vestem o acabamento');

const codigo = pacote(`
import { createRoot } from 'react-dom/client';
import { Text, View } from 'react-native';
import SuperficieVidro, { BlocoDaWeb, BlocosEmDestaque } from '@/components/SuperficieVidro';
const Peca = ({ id, ...p }) => <View testID={id} style={{ width: 300 }}><SuperficieVidro {...p}><Text>{id}</Text></SuperficieVidro></View>;
createRoot(document.getElementById('raiz')).render(<View>
  <Peca id="fora" variante="cartao" />
  <BlocosEmDestaque.Provider value={true}>
    <Peca id="cartao" variante="cartao" /><Peca id="padrao" /><Peca id="interno" interno />
    <Peca id="livre" variante="heroi" raio={18} /><Peca id="flutuante" variante="flutuante" />
    <View testID="resumo" style={{ width: 300 }}><BlocoDaWeb raio={18} style={{ padding: 16 }}><Text>resumo</Text></BlocoDaWeb></View>
  </BlocosEmDestaque.Provider>
  <BlocosEmDestaque.Provider value="folgado">
    <Peca id="f-justo" variante="cartao" style={{ padding: 12 }} /><Peca id="f-largo" style={{ padding: 28 }} />
    <Peca id="f-padrao" /><Peca id="f-sem" semPadding /><Peca id="f-interno" interno style={{ padding: 8 }} /><Peca id="f-flutuante" variante="flutuante" style={{ padding: 8 }} />
    <Peca id="f-eixos" style={{ paddingHorizontal: 10, paddingVertical: 24 }} />
  </BlocosEmDestaque.Provider>
</View>);`, {
  '@/components/TabBarBlur': 'exports.__esModule=true;exports.default=()=>null;',
  '@/components/FundoDosBlocos': 'exports.useFundoDosBlocos=()=>null;',
  'react-native-svg': 'exports.__esModule=true;exports.default=()=>null;',
  'expo-linear-gradient': '',
  'expo-blur': '',
  'expo-modules-core': 'exports.requireOptionalNativeModule=()=>null;',
});

(async () => {
  const navegador = await playwright().chromium.launch();
  try {
    const page = await navegador.newPage({ viewport: { width: 800, height: 900 } });
    await page.setContent(documento(codigo));
    await page.getByTestId('flutuante').waitFor();
    const v = await page.evaluate(() => Object.fromEntries(['fora', 'cartao', 'padrao', 'interno', 'livre', 'flutuante', 'resumo'].map(id => {
      const bloco = document.querySelector(`[data-testid="${id}"]`).firstElementChild;
      const s = getComputedStyle(bloco.querySelector('[data-testid="superficie-vidro-fundo"]')), c = getComputedStyle(bloco);
      return [id, { material: [s.backgroundImage, s.boxShadow, s.borderTopColor].join('|'), caixa: [s.borderRadius, c.borderRadius, c.padding, bloco.offsetHeight].join('|') }];
    })));
    assert.equal(v.cartao.material, v.livre.material, 'o bloco comum veste o material do Livre para gastar');
    assert.equal(v.padrao.material, v.livre.material, 'bloco sem variante também');
    assert.equal(v.resumo.material, v.livre.material, 'o resumo do Débito e Pix também');
    assert.equal(v.interno.material, v.fora.material, 'peça interna fica como estava');
    assert.notEqual(v.fora.material, v.livre.material, 'fora do app nada muda');
    assert.notEqual(v.flutuante.material, v.livre.material, 'janela e menu seguem flutuantes');
    assert.equal(v.cartao.caixa, v.fora.caixa, 'raio, folga e altura não mudam');
    const folga = await page.evaluate(() => Object.fromEntries(['justo', 'largo', 'padrao', 'sem', 'interno', 'flutuante', 'eixos'].map(id => [id, getComputedStyle(document.querySelector(`[data-testid="f-${id}"]`).firstElementChild).padding])));
    assert.deepEqual(folga, { justo: '20px', largo: '28px', padrao: '20px', sem: '0px', interno: '8px', flutuante: '8px', eixos: '24px 20px' }, 'na tela larga nenhum bloco com folga própria fica a menos de 20 da borda');
    console.log('OK blocos com o acabamento do Livre para gastar');
  } finally { await navegador.close(); }
})().catch(e => { console.error(e); process.exit(1); });
