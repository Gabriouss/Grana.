'use strict';
/* Granabô fixo na lateral da web larga (23/12/2026): a mesma conversa da janela,
   só que parada ao lado da tela. Monta o Granachat de verdade no Chromium, com
   histórico e resposta simulados: nada aqui chama a IA nem o banco. */
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript');
const { playwright } = require('./helpers/admin-ui-local.cjs');
const { pacote, documento, RAIZ } = require('./helpers/pacote-dom.cjs');

/* ── A máscara de "Ocultar valores" no texto corrido ── */
{
  const m = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(RAIZ, 'lib/mascarar-valores.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports: m });
  const M = m.MASCARA_VALOR;
  for (const [antes, depois] of [
    ['Você gastou R$68,00 com lazer em dezembro, de um limite de R$250,00.', `Você gastou ${M} com lazer em dezembro, de um limite de ${M}.`],
    ['Sobrou R$ 1.234,56 hoje', `Sobrou ${M} hoje`],
    ['Gastei 45 no mercado', `Gastei ${M} no mercado`],
    ['São 2 mil reais', `São ${M}`],
    ['Paguei cinquenta reais', `Paguei ${M}`],
    ['Foi 34% do total', 'Foi 00% do total'],
    ['Vence em 25/12/2026, às 14:30', 'Vence em 25/12/2026, às 14:30'],
    ['São 3 boletos em dezembro de 2026', 'São 3 boletos em dezembro de 2026'],
    ['Comprei em 10x no dia 5', 'Comprei em 10x no dia 5'],
    ['Nenhum valor aqui.', 'Nenhum valor aqui.'],
  ]) assert.equal(m.mascararValores(antes), depois);
  // Algarismo de dinheiro nunca sobra à mostra.
  for (const t of ['R$ 12,34 + R$56', 'de 1.500,00 para 2.700,50', '- R$ 900', 'R$3 mil', '1500 reais']) assert.doesNotMatch(m.mascararValores(t).replaceAll(M, ''), /\d/, t);
}

const codigo = pacote(`
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Pressable, Text, TextInput, View } from 'react-native';
import Granachat from '@/components/Granachat';
const ocupado = { current: false };
function App() {
  const [e, set] = useState(window.INICIO);
  window.mudar = p => set(a => ({ ...a, ...p })); window.OCULTAR = e.ocultar; window.CONTA = e.conta; window.ocupado = ocupado;
  return <View style={{ flex: 1 }}>
    <View key={e.tela} style={{ width: 600 }}><TextInput testID="campo-tela" style={{ height: 40 }} /><Pressable testID="botao-tela"><Text>{'Tela ' + e.tela}</Text></Pressable></View>
    <Granachat visivel={e.janela} onFechar={() => { window.fechou = (window.fechou ?? 0) + 1; set(a => ({ ...a, janela: false })); }} fixo={e.fixo ? { largura: 400, topo: 80, margem: 16 } : null} ocupadoRef={ocupado} />
  </View>;
}
createRoot(document.getElementById('raiz')).render(<App />);`, {
  '@/lib/supabase': 'exports.supabase={};',
  '@/lib/sessao-offline': '',
  '@/lib/auth-context': 'exports.useSession=()=>({session:{user:{id:window.CONTA}}});',
  '@/lib/wallet-context': 'exports.useWallet=()=>({activeWalletId:"c1"});',
  '@/lib/privacy-context': 'exports.usePrivacy=()=>({hidden:!!window.OCULTAR});',
  '@/lib/janelas-abertas': 'exports.registrarJanelaAberta=()=>{window.janelas=(window.janelas??0)+1;return()=>{window.janelas--;};};',
  '@/components/Granabo3D': 'const {createElement:h}=require("react");exports.__esModule=true;exports.default=p=>h("i",{"data-mascote":p.variante,"data-quieto":String(!!p.quieto),"data-estado":p.estado});',
  '@/components/IconeGrana': 'exports.__esModule=true;exports.default=()=>null;',
  'expo-blur': 'exports.BlurView=()=>null;',
  'react-native-safe-area-context': 'const z={top:0,bottom:0,left:0,right:0};exports.useSafeAreaInsets=()=>z;exports.initialWindowMetrics={insets:z};',
  '@/lib/offline-cache': 'exports.isLikelyNetworkError=()=>true;',
  '@/lib/haptics': 'exports.hapticSelection=()=>{};',
  '@expo/vector-icons/Ionicons': 'exports.__esModule=true;exports.default=()=>null;',
  '@/components/DenunciarRespostaModal': 'exports.__esModule=true;exports.default=()=>null;',
  '@/components/CamadaVidro': 'exports.__esModule=true;exports.default=()=>null;',
  '@/components/SuperficieVidro': 'const {createElement:h}=require("react");exports.__esModule=true;exports.default=p=>h("div",{"data-superficie":p.variante},p.children);',
  '@/lib/assistente': `
    exports.AVISO_RESPOSTA_INCERTA='incerta';exports.PRAZO_PERGUNTA_MS=35000;
    exports.dentroDoPrazo=(t,agora=Date.now())=>agora-new Date(t).getTime()<=12*36e5;
    exports.textoDoAssistente=t=>t;
    window.leituras=0;window.perguntas=[];
    exports.fetchMensagens=async()=>{window.leituras++;if(window.FALHAR)throw Error('sem rede');return window.HISTORICO??[];};
    exports.enviarPergunta=(texto,_h,sinal)=>{window.perguntas.push(texto);return new Promise((ok,nao)=>{window.responder=t=>{const criado_em=new Date().toISOString(),n=window.perguntas.length;
        /* Como no servidor: a resposta entra no histórico, que o chat relê ao reabrir. */
        window.HISTORICO=[...(window.HISTORICO??[]),{id:'p'+n,papel:'usuario',texto,criado_em},{id:'r'+n,papel:'assistente',texto:t,criado_em}];ok({resposta:t,ferramenta:null});};
      sinal.addEventListener('abort',()=>{window.abortou=true;nao(Object.assign(Error('abortado'),{name:'AbortError'}));});});};`,
});

const HISTORICO = [
  { id: 'a', papel: 'usuario', texto: 'Quanto gastei com lazer?', criado_em: new Date(Date.now() - 6e4).toISOString() },
  { id: 'b', papel: 'assistente', texto: 'Você gastou R$68,00 com lazer.', criado_em: new Date(Date.now() - 5e4).toISOString() },
];

(async () => {
  const navegador = await playwright().chromium.launch();
  async function abrir(inicio, extra = {}) {
    const page = await navegador.newPage({ viewport: { width: 1100, height: 800 } }); page.setDefaultTimeout(8000);
    page.erros = []; page.on('pageerror', e => { page.erros.push(e.message); console.error('erro na página:', e.message); });
    const redes = []; page.redes = redes; page.on('request', r => { if (/^https?:/.test(r.url())) redes.push(r.url()); });
    if (extra.relogio) await page.clock.install({ time: Date.now() });
    await page.setContent(documento(`window.INICIO=${JSON.stringify({ tela: 'a', conta: 'u1', ...inicio })};window.HISTORICO=${JSON.stringify(extra.historico ?? HISTORICO)};window.FALHAR=${!!extra.falhar};` + codigo));
    return page;
  }
  const foco = p => p.evaluate(() => document.activeElement?.getAttribute('data-testid') ?? document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.tagName);
  const campo = p => p.getByLabel('Mensagem para o Granabô');
  const casos = {
    async 'carrega sem roubar o foco, sem janela e sem chamar a IA'() {
      const p = await abrir({ fixo: true });
      await p.getByText('Você gastou R$68,00 com lazer.').waitFor();
      await p.waitForTimeout(400);
      assert.equal(await foco(p), 'BODY', 'carregar não leva o cursor para a conversa');
      const r = await p.evaluate(() => {
        const el = document.querySelector('[role="complementary"],aside'), c = el.getBoundingClientRect();
        return { dialogos: document.querySelectorAll('[role="dialog"],[aria-modal="true"]').length, nome: el.getAttribute('aria-label'), titulo: document.querySelector('h1,h2,[role="heading"]')?.textContent,
          direita: innerWidth - c.right, base: innerHeight - c.bottom, topo: c.top, largura: c.width, janelas: window.janelas ?? 0, perguntas: window.perguntas.length, leituras: window.leituras,
          superficie: document.querySelector('[data-superficie]')?.dataset.superficie, quieto: [...document.querySelectorAll('[data-mascote="hero"]')].every(m => m.dataset.quieto === 'true' && m.dataset.estado === 'repouso') };
      });
      assert.deepEqual(r, { dialogos: 0, nome: 'Granachat, conversa com o Granabô', titulo: 'Granachat', direita: 16, base: 16, topo: 80, largura: 400, janelas: 0, perguntas: 0, leituras: 1, superficie: 'heroi', quieto: true });
      assert.deepEqual(p.redes, [], 'painel aberto não fala com a rede');
      return p;
    },
    async 'Tab e Escape livres, clique na tela não fecha, Ctrl K leva ao campo'() {
      const p = await abrir({ fixo: true });
      await p.getByText('Você gastou').waitFor();
      await campo(p).focus();
      const vistos = new Set();
      for (let i = 0; i < 12; i++) { await p.keyboard.press('Tab'); vistos.add(await foco(p)); }
      assert.ok(vistos.has('campo-tela') || vistos.has('botao-tela') || vistos.has('BODY'), 'o Tab sai da conversa: ' + [...vistos]);
      await campo(p).focus(); await p.keyboard.press('Escape');
      await p.getByTestId('botao-tela').click();
      assert.equal(await p.evaluate(() => window.fechou ?? 0), 0, 'nem Escape nem clique fora fecham');
      await p.getByTestId('campo-tela').focus(); await p.keyboard.press('Control+k');
      assert.equal(await foco(p), 'Mensagem para o Granabô');
      return p;
    },
    async 'trocar de aba preserva conversa, rascunho e resposta em curso, com uma leitura só'() {
      const p = await abrir({ fixo: true });
      await p.getByText('Você gastou').waitFor();
      await campo(p).fill('E com mercado?'); await p.getByLabel('Enviar mensagem').click();
      await p.waitForFunction(() => window.perguntas.length === 1);
      assert.equal(await p.evaluate(() => window.ocupado.current), true);
      await p.evaluate(() => window.mudar({ tela: 'b' }));
      await p.getByText('Tela b').waitFor();
      await p.getByTestId('campo-tela').focus();
      await p.evaluate(() => window.responder('Foram R$120,00 no mercado.'));
      await p.getByText('Foram R$120,00 no mercado.').waitFor();
      await p.getByText('Você gastou').waitFor();
      await p.waitForTimeout(250);
      assert.equal(await foco(p), 'campo-tela', 'a resposta não puxa quem voltou para a tela');
      assert.deepEqual(await p.evaluate(() => [window.leituras, !!window.abortou, window.ocupado.current]), [1, false, false]);
      await campo(p).fill('rascunho');
      await p.evaluate(() => window.mudar({ tela: 'c' }));
      await p.getByText('Tela c').waitFor();
      assert.equal(await campo(p).inputValue(), 'rascunho');
      await p.getByText('Foram R$120,00').waitFor();
      assert.equal(await p.evaluate(() => window.leituras), 1);
      return p;
    },
    async 'atravessar a largura mantém rascunho, conversa e resposta em curso'() {
      const p = await abrir({ fixo: true });
      await p.getByText('Você gastou').waitFor();
      await campo(p).fill('E com mercado?'); await p.getByLabel('Enviar mensagem').click();
      await p.waitForFunction(() => window.perguntas.length === 1);
      await p.evaluate(() => window.mudar({ fixo: false, janela: true }));
      await p.getByRole('dialog').waitFor();
      await p.evaluate(() => window.responder('Foram R$120,00 no mercado.'));
      await p.getByText('Foram R$120,00').waitFor();
      await campo(p).fill('rascunho');
      await p.evaluate(() => window.mudar({ fixo: true, janela: false }));
      await p.getByRole('complementary').waitFor();
      await p.getByText('Foram R$120,00').waitFor();
      assert.equal(await campo(p).inputValue(), 'rascunho');
      await p.evaluate(() => window.mudar({ fixo: false }));
      await p.getByRole('complementary').waitFor({ state: 'detached' });
      await p.evaluate(() => window.mudar({ janela: true }));
      await p.getByText('Foram R$120,00').waitFor();
      assert.equal(await campo(p).inputValue(), 'rascunho', 'estreitou, fechou e reabriu: o rascunho está lá');
      assert.equal(await p.evaluate(() => !!window.abortou), false);
      return p;
    },
    async 'ocultar valores vale na conversa e não muda o que é guardado'() {
      const p = await abrir({ fixo: true, ocultar: true });
      await p.getByText('Você gastou R$0.000,00 com lazer.').waitFor();
      assert.doesNotMatch(await p.evaluate(() => document.body.innerText), /68/);
      await p.evaluate(() => window.mudar({ ocultar: false }));
      await p.getByText('Você gastou R$68,00 com lazer.').waitFor();
      return p;
    },
    async 'ocultar valores vale também na janela, inclusive ao estreitar no meio da resposta'() {
      const p = await abrir({ fixo: true, ocultar: true });
      await p.getByText('Você gastou R$0.000,00 com lazer.').waitFor();
      await campo(p).fill('E os 45 do mercado?'); await p.getByLabel('Enviar mensagem').click();
      await p.waitForFunction(() => window.perguntas.length === 1);
      await p.evaluate(() => window.mudar({ fixo: false, janela: true }));
      await p.getByRole('dialog').waitFor();
      await p.evaluate(() => window.responder('Foram R$120,00 no mercado.'));
      await p.getByText('Foram R$0.000,00 no mercado.').waitFor();
      await p.getByText('Você gastou R$0.000,00 com lazer.').waitFor();
      assert.doesNotMatch(await p.evaluate(() => document.body.innerText), /68|120|45/);
      assert.deepEqual(await p.evaluate(() => window.perguntas), ['E os 45 do mercado?'], 'a pergunta segue inteira para a IA');
      await p.evaluate(() => window.mudar({ ocultar: false }));
      await p.getByText('Foram R$120,00 no mercado.').waitFor();
      return p;
    },
    async 'a janela que vira coluna mantém o foco na conversa'() {
      const p = await abrir({ fixo: false, janela: true });
      await p.getByRole('dialog').waitFor();
      await p.getByText('Você gastou').waitFor(); await p.waitForTimeout(400);
      await p.getByLabel('Fechar conversa').focus();
      await p.evaluate(() => window.mudar({ fixo: true, janela: false }));
      await p.getByRole('complementary').waitFor(); await p.waitForTimeout(500);
      assert.equal(await foco(p), 'Mensagem para o Granabô');
      return p;
    },
    async 'prazo de 12 horas vale com o painel parado, sem nova leitura'() {
      const p = await abrir({ fixo: true }, { relogio: true });
      await p.clock.runFor(1000);
      await p.getByText('Você gastou').waitFor();
      await p.clock.fastForward(13 * 36e5); await p.clock.runFor(11 * 6e4);
      await p.waitForFunction(() => !document.body.innerText.includes('Você gastou'));
      assert.equal(await p.evaluate(() => window.leituras), 1);
      return p;
    },
    async 'histórico que falha tem botão de tentar de novo'() {
      const p = await abrir({ fixo: true }, { falhar: true });
      await p.getByText('Não consegui carregar o histórico agora').waitFor();
      await p.evaluate(() => { window.FALHAR = false; });
      await p.getByText('Tentar de novo').click();
      await p.getByText('Você gastou').waitFor();
      return p;
    },
    async 'trocar de conta limpa a conversa'() {
      const p = await abrir({ fixo: true });
      await p.getByText('Você gastou').waitFor();
      await p.evaluate(() => { window.HISTORICO = []; window.mudar({ conta: 'u2' }); });
      await p.waitForFunction(() => !document.body.innerText.includes('Você gastou'));
      return p;
    },
    async 'sem a coluna, a conversa segue sendo janela'() {
      const p = await abrir({ fixo: false, janela: false });
      await p.waitForTimeout(200);
      assert.equal(await p.getByLabel('Mensagem para o Granabô').count(), 0, 'fechada, não aparece');
      await p.evaluate(() => window.mudar({ janela: true }));
      await p.getByRole('dialog').waitFor();
      await p.waitForTimeout(500);
      assert.equal(await p.evaluate(() => window.janelas), 1);
      assert.equal(await p.evaluate(() => !!document.activeElement.closest('[role="dialog"]')), true, 'a janela prende o foco');
      await p.keyboard.press('Escape');
      await p.waitForFunction(() => window.fechou === 1);
      return p;
    },
  };
  try {
    await Promise.all(Object.entries(casos).map(async ([nome, caso]) => {
      try { const p = await caso(); assert.deepEqual(p.erros, []); await p.close(); console.log('ok: ' + nome); }
      catch (e) { e.message = nome + ': ' + e.message; throw e; }
    }));
  } finally { await navegador.close(); }

  /* Só a web larga passa `fixo`; no celular e no app nativo a prop não existe. */
  assert.match(fs.readFileSync(path.join(RAIZ, 'components/Granachat.tsx'), 'utf8'), /fixo = null,/);
  console.log('granachat-fixo-dom: ok');
})().catch(e => { console.error(e); process.exit(1); });
