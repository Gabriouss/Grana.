// Botões que levam ao app: telas reais, resolvedor real do expo-router e guardas reais.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const ts = require('typescript');
const { criarRoteador, rotasAbertas } = require('./helpers/rotas-reais.cjs');
const root = path.resolve(__dirname, '..');
const resolver = criarRoteador();
const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
const SESSAO = { user: { id: 'conta-sintetica' } };
const LIVRE = { allowed: true }, BLOQUEADO = { allowed: false };

// DESTINO_BASE=<commit> roda contra o código daquele commit.
const fonte = arquivo => process.env.DESTINO_BASE
  ? execFileSync('git', ['show', `${process.env.DESTINO_BASE}:${arquivo}`], { cwd: root, encoding: 'utf8' })
  : fs.readFileSync(path.join(root, arquivo), 'utf8');

function montar(arquivo, { session = SESSAO, emRecuperacao = false, estado = LIVRE, token, rpc, aoRecarregar, historico = false } = {}) {
  const slots = []; let indice = 0, fila = [];
  const slot = inicial => { const i = indice++; if (!(i in slots)) slots[i] = inicial(); return i; };
  const mudou = (a, b) => !a || !b || a.some((v, i) => v !== b[i]);
  const c = { idas: [], voltas: 0, recargas: 0, tokens: [], prazos: [], estado, session, mensagem: null };
  const router = { replace: r => c.idas.push(r), push: r => c.idas.push(r), back: () => c.voltas++, canGoBack: () => historico };
  const recarregar = async () => { c.recargas++; await aoRecarregar?.(c); };
  const jsx = (type, props) => ({ type, props: props ?? {} });
  const nulo = new Proxy({}, { get: () => 0 });
  const dubles = {
    react: {
      useState: v => { const i = slot(() => v); return [slots[i], n => { slots[i] = n; }]; },
      useRef: v => slots[slot(() => ({ current: v }))],
      useMemo: f => f(), useCallback: f => f,
      useEffect: (f, deps) => { const i = slot(() => null); if (mudou(slots[i], deps)) { slots[i] = deps; fila.push(f); } },
    },
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
    'react-native': { Platform: { OS: 'web' }, StyleSheet: { create: x => x }, Linking: {}, View: 'View', Text: 'Text',
      ScrollView: 'ScrollView', ActivityIndicator: 'Spinner', useWindowDimensions: () => ({ width: 390, height: 844 }) },
    'expo-router': { useRouter: () => router, usePathname: () => '/termos', useLocalSearchParams: () => ({ token }) },
    'react-native-safe-area-context': { SafeAreaView: 'View', useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    '@/lib/auth-context': { useSession: () => ({ session: c.session, emRecuperacao, isLoading: false }) },
    '@/lib/entitlement-context': { useEntitlement: () => ({ estado: c.estado, recarregar, sincronizacao: { atencao: !!c.mensagem, mensagem: c.mensagem } }) },
    '@/lib/supabase': { supabase: { rpc: (nome, args) => { c.tokens.push(args.p_token); return Promise.resolve(rpc); } } },
    '@/lib/assinatura': { guardarTokenAtivacaoPendente: async () => {} },
    '@/lib/theme': { theme: {}, spacing: {}, radius: {}, fonts: {}, type: {}, tracking: {}, textStyles: {}, lh: () => 0, hitSlopPara: () => 0 },
    '@/lib/breakpoints': { colunaFormulario: {}, colunaLeitura: {}, useBreakpoint: () => ({ ehAmplo: false }) },
    '@/lib/download-app': { obterUrlDownloadAndroid: () => null },
    '@/lib/canal': { ehCanalPlay: () => false },
    '@/components/AppPressable': { __esModule: true, default: 'Botao' },
    '@/components/BrandLogotype': { __esModule: true, default: 'Marca' },
    '@/components/TextoComLinks': { __esModule: true, default: 'Texto' },
    '@expo/vector-icons/Ionicons': { __esModule: true, default: 'Icone' },
    '@/lib/rota-inicio': { ROTA_INICIO: '/inicio' },
    get '@/lib/destino-da-sessao'() { return carregar('lib/destino-da-sessao.ts'); },
  };
  function carregar(nome) {
    const exports = {};
    vm.runInNewContext(ts.transpileModule(fonte(nome), { fileName: nome, compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
    } }).outputText, { exports, process: { env: {} }, URL, require: id => dubles[id] ?? nulo,
      setTimeout: f => c.prazos.push(f), clearTimeout() {} }, { filename: nome });
    return exports;
  }
  const Tela = carregar(arquivo).default;
  const nos = n => Array.isArray(n) ? n.flatMap(nos) : n && typeof n === 'object' ? [n, ...nos(n.props?.children)] : [];
  const texto = n => Array.isArray(n) ? n.map(texto).join('') : n && typeof n === 'object' ? texto(n.props?.children) : typeof n === 'string' ? n : '';
  c.desenhar = async () => {
    for (let i = 0; i < 4; i++) { indice = 0; fila = []; c.arvore = Tela(c.props ?? {}); for (const f of fila) f(); await flush(); }
    return c;
  };
  c.texto = () => texto(c.arvore);
  c.botao = rotulo => nos(c.arvore).find(n => n.type === 'Botao' && (texto(n) + (n.props.accessibilityLabel ?? '')).includes(rotulo));
  c.tocar = async rotulo => { const b = c.botao(rotulo); assert.ok(b, `sem botão "${rotulo}"`); b.props.onPress(); await flush(); return c.desenhar(); };
  c.chegouEm = esperada => {
    assert.equal(c.idas.length, 1, `idas: ${JSON.stringify(c.idas)}`);
    const rota = resolver(c.idas[0]);
    assert.ok(rotasAbertas(c.session, emRecuperacao, c.estado).includes(rota), `'${c.idas[0]}' resolve para '${rota}', que está fechada`);
    assert.equal(rota, esperada);
  };
  return c;
}

const casos = [];
const teste = (nome, fn) => casos.push([nome, fn]);
const ATIVAR = 'app/ativar.tsx', IR = 'Ir para o Grana.';

for (const vinculou of [true, false]) {
  const base = { token: 'token-sintetico', rpc: { data: vinculou, error: null } };
  const nome = vinculou ? 'vínculo novo' : 'vínculo já existente';
  teste(`ativar, ${nome}: acesso já liberado abre o app`, async () => {
    const c = await montar(ATIVAR, base).desenhar(); await c.tocar(IR); c.chegouEm('(app)'); assert.equal(c.tokens.length, 1);
  });
  teste(`ativar, ${nome}: acesso de antes da compra é reconsultado e abre o app`, async () => {
    const c = await montar(ATIVAR, { ...base, estado: BLOQUEADO, aoRecarregar: x => { x.estado = LIVRE; } }).desenhar();
    assert.ok(c.recargas >= 1, 'não perguntou de novo depois do vínculo');
    await c.tocar(IR); c.chegouEm('(app)');
  });
  teste(`ativar, ${nome}: servidor atrasado não manda para /assinar e deixa tentar de novo`, async () => {
    const c = await montar(ATIVAR, { ...base, estado: BLOQUEADO }).desenhar();
    await c.tocar(IR);
    assert.deepEqual(c.idas, []); assert.ok(!c.botao('Verificando'), 'ficou girando'); assert.doesNotMatch(c.texto(), /Tudo certo/);
    await c.tocar('Verificar de novo'); assert.deepEqual(c.idas, []);
    c.estado = LIVRE; await c.desenhar(); c.chegouEm('(app)');
  });
}
teste('ativar: falha de rede na consulta mostra o motivo, sem ir para /assinar', async () => {
  const c = await montar(ATIVAR, { token: 'token-sintetico', rpc: { data: true, error: null }, estado: BLOQUEADO,
    aoRecarregar: x => { x.mensagem = 'Não conseguimos confirmar seu acesso agora.'; } }).desenhar();
  await c.tocar(IR); assert.deepEqual(c.idas, []); assert.match(c.texto(), /Não conseguimos confirmar seu acesso agora/);
});
teste('ativar: a tela de assinatura só abre por escolha, em rota aberta', async () => {
  const c = await montar(ATIVAR, { token: 'token-sintetico', rpc: { data: true, error: null }, estado: BLOQUEADO }).desenhar();
  await c.tocar(IR); await c.tocar('Ver minha assinatura'); c.chegouEm('assinar');
});
teste('ativar: consulta em andamento trava o segundo toque', async () => {
  const c = await montar(ATIVAR, { token: 'token-sintetico', rpc: { data: true, error: null }, estado: BLOQUEADO, aoRecarregar: () => new Promise(() => {}) }).desenhar();
  await c.tocar(IR); assert.equal(c.botao('Verificando').props.disabled, true); assert.deepEqual(c.idas, []);
});
teste('ativar sem token, já logado: confere e abre, sem oferecer cadastro fechado', async () => {
  const c = await montar(ATIVAR, { estado: BLOQUEADO, aoRecarregar: x => { x.estado = LIVRE; } }).desenhar();
  assert.ok(!c.botao('Criar conta')); assert.ok(!c.botao('Já tenho conta'));
  await c.tocar(IR); c.chegouEm('(app)');
});
teste('ativar sem sessão continua em cadastro e entrada', async () => {
  for (const token of [undefined, 'token-sintetico']) for (const [rotulo, rota] of [['Criar conta', 'sign-up'], ['Já tenho conta', 'sign-in']]) {
    const c = await montar(ATIVAR, { session: null, estado: null, token }).desenhar();
    await c.tocar(rotulo); c.chegouEm(rota); assert.equal(c.recargas, 0); assert.equal(c.tokens.length, 0);
  }
});
const LEGAL = 'components/LegalDocScreen.tsx';
const DOC = { titulo: 'Documento', atualizadoEm: '', secoes: [], blocos: [] };
for (const [nome, arquivo, rotulo, semSessao] of [
  ['página que não existe', 'app/+not-found.tsx', 'Ir para o início', 'index'],
  ['documento legal aberto direto', LEGAL, 'Voltar', 'index'],
  ['link de recuperação vencido', 'app/auth/recuperar.tsx', 'Voltar para entrar', 'sign-in'],
]) {
  const abrir = async opcoes => {
    const c = montar(arquivo, opcoes); c.props = { doc: DOC }; await c.desenhar();
    for (const vencer of c.prazos) vencer();
    return c.desenhar();
  };
  for (const [situacao, opcoes, rota] of [
    ['com acesso', {}, '(app)'], ['sem assinatura', { estado: BLOQUEADO }, 'assinar'], ['sem sessão', { session: null, estado: null }, semSessao],
    ...(arquivo.includes('recuperar') ? [] : [['trocando a senha', { emRecuperacao: true, estado: null }, 'nova-senha']]),
  ]) teste(`${nome}, ${situacao}: vai para ${rota}`, async () => { const c = await abrir(opcoes); await c.tocar(rotulo); c.chegouEm(rota); });
}
teste('documento legal com histórico continua só voltando', async () => {
  const c = montar(LEGAL, { historico: true }); c.props = { doc: DOC }; await c.desenhar(); await c.tocar('Voltar');
  assert.equal(c.voltas, 1); assert.deepEqual(c.idas, []);
});

(async () => {
  let falhas = 0;
  for (const [nome, fn] of casos) { try { await fn(); console.log('OK', nome); } catch (e) { falhas++; console.error('FALHOU', nome, '|', e.message.split('\n')[0]); } }
  console.log(`${casos.length - falhas}/${casos.length} grupos; ${falhas} falhas`); process.exitCode = falhas ? 1 : 0;
})();
