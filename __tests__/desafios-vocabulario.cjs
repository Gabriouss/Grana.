const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { carregar, root } = require('./_carregar-ts.cjs');
const gamification = carregar('lib/gamification.ts');
const { semViuva } = carregar('lib/sem-viuva.ts');
const { formatBRL } = carregar('lib/format.ts');
let checks = 0;
function ok(value, message) { assert.ok(value, message); checks++; }
const antigos = /FAIXA\s|Nível|nível|Rumo ao elo|\bXP\b|Semana Blindada|Hábito Inquebrável|Centurião Financeiro|Arquiteto de Gastos|Pontualidade Britânica|Guardião dos Vencimentos|Primeira Fortaleza|Mapeador 360°/;
const arquivos = ['app/(app)/desafios.tsx', 'components/GoalsCarousel.tsx', 'components/MonthlyWrappedModal.tsx', 'lib/pdf-report-html.ts'];
for (const file of arquivos) {
  const source = fs.readFileSync(path.join(root, file), 'utf8');
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  function visit(n) {
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n) || ts.isJsxText(n)) {
      const text = n.text;
      ok(!antigos.test(text), `${file}: vocabulário antigo: ${text}`);
      // O template HTML contém também comentários CSS preexistentes.
      if (!file.endsWith('pdf-report-html.ts')) ok(!/—/.test(text), `${file}: travessão no texto`);
      ok(!/[a-zÀ-ÿ]\?[a-zÀ-ÿ]|conclu\?das/.test(text), `${file}: acento corrompido`);
    }
    ts.forEachChild(n, visit);
  }
  visit(ast);
}
const inicio = fs.readFileSync(path.join(root, 'app/(app)/index.tsx'), 'utf8');
ok(!/calcularLevelState|nivelAntes|depois\.level|Você chegou ao nível/.test(inicio), 'sem aviso de subir de nível na Início');
const badges = gamification.evaluateBadges([], [], [], 0, undefined, ['superavit_month']);
for (const badge of badges) {
  ok(!antigos.test(badge.title), `medalha ${badge.id}: título atual`);
  ok(!/—|não é .+, é /i.test(badge.description), `medalha ${badge.id}: copy`);
  ok(!/R\$\s/.test(badge.description + badge.progressLabel), `medalha ${badge.id}: moeda unida`);
  // semViuva só une o par final quando ele cabe em PAR_MAXIMO (14, desde 20/12/2026).
  const par = badge.title.trim().split(/\s+/).slice(-2).join(' ');
  ok(semViuva(badge.title) === (par.length <= 14 ? badge.title.trim().replace(/\s+(\S+)$/, '\u00a0$1') : badge.title.trim()), 'últimas palavras unidas quando o par cabe');
}
ok(/^R\$\d/.test(formatBRL(5000)), 'moeda unida ao número');

// Executa os componentes reais, com adaptadores de plataforma e JSX de árvore.
const routes = [];
const jsx = (type, props) => ({ type, props: props ?? {} });
let values = [], index = 0, callbacks = [];
const token = new Proxy({}, { get: (_, k) => k === 'padding' ? 16 : 14 });
const theme = new Proxy({}, { get: (_, k) => String(k) });
const cache = new Map();
const states = [];
const data = {
  fetchTransactions: async () => [], fetchBills: async () => [], fetchBudgets: async () => [],
  fetchGamificationHistoricalSummary: async () => ({}), fetchConquistas: async () => [],
  fetchCreditCards: async () => [], fetchCardInvoicePayments: async () => [],
  fetchDiasDeAtividade: async () => new Set(['2026-11-01']),
  fetchDiasComRegistro: async () => new Set(['2026-11-01']), registrarConquistas: async () => {},
};
const mocks = {
  react: { memo: c => c, useOptimistic: v => [v, () => {}], startTransition: f => f(), useState: initial => { const i = index++; if (!(i in values)) values[i] = typeof initial === 'function' ? initial() : initial; return [values[i], v => { values[i] = typeof v === 'function' ? v(values[i]) : v; }]; }, useMemo: f => f(), useCallback: f => { callbacks.push(f); return f; }, useRef: v => { const i = index++; if (!(i in values)) values[i] = { current: v }; return values[i]; }, useEffect: () => {} },
  'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
  'react-native': { Text: 'Text', View: 'View', ScrollView: 'ScrollView', RefreshControl: 'RefreshControl', StyleSheet: { create: x => x }, ActivityIndicator: 'ActivityIndicator', Platform: { OS: 'android' } },
  'expo-router': { useRouter: () => ({ push: r => routes.push(r) }), useFocusEffect: () => {} },
  '@expo/vector-icons/Ionicons': { __esModule: true, default: 'Icon' },
  '@/lib/theme': { tracking: {}, theme, spacing: token, radius: token, fonts: { light: 'Light', regular: 'Regular' }, type: token, lh: x => x, screenRhythm: token, card: token, touchTarget: 48, menta: a => `rgba(174,255,227,${a})` },
  '@/lib/format': carregar('lib/format.ts'), '@/lib/sem-viuva': { semViuva },
  '@/lib/data': data, '@/lib/goals': { fetchGoals: async () => [] },
  '@/lib/feature-flags': { useFlags: () => ({ ligado: () => true, flag: () => null }) },
  '@/lib/privacy-context': { usePrivacy: () => ({ hidden: false, toggle: () => {} }) },
  '@/lib/use-categorias': { useCategorias: () => ({ resultado: null, erro: null, carregando: false, carregar: async () => {} }) }, '@/lib/categorias-cliente': { gastosDoDia: () => ({ linhas: [], centavos: 0 }) },
  '@/lib/demo-context': { useDemo: () => ({ isDemoMode: false }) }, '@/lib/demo-data': {},
  '@/lib/tab-bar': { useTabBarInset: () => ({ paddingConteudo: 80 }) },
  '@/lib/breakpoints': { colunaConteudo: {}, useBreakpoint: () => ({}), useReguas: () => ({ ativa: false, conteudo: {}, leitura: {} }) }, '@/lib/haptics': { hapticTap: () => {} },
  '@/lib/gamification': { ...gamification, getGamificationState: (...args) => { states.push(args); return gamification.getGamificationState(...args); } },
};
function load(file) {
  if (cache.has(file)) return cache.get(file);
  const exports = {}; cache.set(file, exports);
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText, {
    exports, console, Date, Set, Map, Promise,
    require(id) {
      if (mocks[id]) return mocks[id];
      if (id.includes('AppPressable')) return { __esModule: true, default: 'AppPressable' };
      if (id.includes('PrivacyValue')) return { __esModule: true, default: 'PrivacyValue' };
      // Camada de vidro decorativa: aqui só embrulha o conteúdo.
      if (id === './SuperficieVidro') return { __esModule: true, default: 'SuperficieVidro' };
      // Parte 2A de motion: a troca de mês animada só embrulha o conteúdo; aqui vira marcador.
      if (id.includes('TransicaoMes')) return { __esModule: true, default: 'TransicaoMes' };
      if (id.includes('SeletorMesCompacto')) return { __esModule: true, default: 'SeletorMesCompacto' };
      if (id.includes('FaixaOffline')) return { __esModule: true, default: 'FaixaOffline', useRecarregarAoChegarDadoNovo: () => {} };
      if (/HojeNoSeuMes|DesafiosCalendario|DesafiosPadraoGastos|MonthSelector/.test(id)) return load('components/' + id.split('/').at(-1) + '.tsx');
      if (id.startsWith('@/components/')) return { __esModule: true, default: id.split('/').at(-1) };
      if (id === '@/lib/rota-inicio') return { ROTA_INICIO: '/(app)/' };
      if (id.startsWith('@/lib/')) return carregar('lib/' + id.split('/').at(-1) + '.ts');
      throw new Error('import não simulado: ' + id);
    },
  }, { filename: file });
  return exports;
}
function nodes(n) { if (Array.isArray(n)) return n.flatMap(nodes); if (!n || typeof n !== 'object') return []; return [n, ...nodes(n.props?.children)]; }
function text(n) { if (Array.isArray(n)) return n.map(text).join(''); if (typeof n === 'string' || typeof n === 'number') return String(n); return n && typeof n === 'object' ? text(n.props?.children) : ''; }
// Render real com a paleta real: o contorno de hoje precisa aparecer também
// quando a casa já está preenchida por um registro, inclusive após seleção.
function testarContrasteCalendario() {
  const tokens = carregar('lib/theme.ts', { 'react-native': { Platform: { OS: 'android', select: op => op.android ?? op.default } } });
  const slots = []; let cursor = 0;
  class Relogio extends Date { constructor(...args) { super(...(args.length ? args : [2026, 10, 10, 12])); } }
  const imports = { ...mocks,
    react: { ...mocks.react, useState(initial) { const i = cursor++; if (!(i in slots)) slots[i] = initial; return [slots[i], v => { slots[i] = typeof v === 'function' ? v(slots[i]) : v; }]; } },
    '@/lib/theme': tokens,
    '@/lib/desafios-calendario': carregar('lib/desafios-calendario.ts'),
    '@/lib/transaction-rules': carregar('lib/transaction-rules.ts'),
  };
  const api = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(root, 'components/DesafiosCalendario.tsx'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText, { exports: api, Date: Relogio, Set, console, require(id) {
    if (imports[id]) return imports[id];
    if (['./AppPressable', './MonthSelector', './PrivacyValue', './SuperficieVidro'].includes(id)) return { __esModule: true, default: id.slice(2) };
    throw new Error('import não simulado no contraste: ' + id);
  } });
  const style = value => Array.isArray(value) ? Object.assign({}, ...value.map(style)) : value || {};
  const luminancia = hex => {
    const rgb = hex.slice(1).match(/../g).map(v => parseInt(v, 16) / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
  };
  const contraste = (a, b) => (Math.max(luminancia(a), luminancia(b)) + 0.05) / (Math.min(luminancia(a), luminancia(b)) + 0.05);
  function render(dias) { cursor = 0; return api.default({ dias, weekActivity: [], streak: 0, demo: true }); }
  const hoje = tree => nodes(tree).find(n => n.type === 'AppPressable' && n.props.accessibilityLabel?.includes(', hoje'));
  const casa = day => style(day.props.children.props.children.props.style);
  const dias = new Set(['2026-11-09', '2026-11-10']);
  let tree = render(dias), day = hoje(tree), fill = casa(day);
  ok(fill.backgroundColor === tokens.theme.accent2, 'registro mantém o preenchimento da marca');
  ok(contraste(fill.borderColor, fill.backgroundColor) >= 3, 'hoje com registro: contraste da borda contra preenchimento >= 3:1');
  ok(day.props.accessibilityLabel.includes('com registro'), 'hoje com registro mantém rótulo acessível');
  const outro = nodes(tree).find(n => n.type === 'AppPressable' && n.props.accessibilityLabel?.startsWith('9 de '));
  ok(casa(outro).borderColor === 'transparent', 'registro de outro dia não recebe a borda de hoje');
  day.props.onPress(); tree = render(dias); day = hoje(tree); fill = casa(day);
  ok(day.props.accessibilityState.selected === true, 'selecionar hoje preserva o estado acessível');
  ok(style(day.props.children.props.style).borderColor === tokens.theme.accent2, 'seleção mantém o anel externo');
  ok(contraste(fill.borderColor, fill.backgroundColor) >= 3, 'hoje registrado e selecionado mantém o contraste interno');
  day.props.onPress(); tree = render(new Set()); day = hoje(tree); fill = casa(day);
  ok(day.props.accessibilityState.selected === false, 'segundo toque desmarca o dia');
  ok(fill.borderColor === tokens.theme.ink && fill.backgroundColor === tokens.menta(0.06), 'hoje sem registro mantém borda clara e casa escura');
  console.log(`calendário hoje registrado: contraste ${contraste(casa(hoje(render(dias))).borderColor, tokens.theme.accent2).toFixed(3)}:1`);
}
async function main() {
  testarContrasteCalendario();
  const Hoje = load('components/HojeNoSeuMes.tsx').default;
  const empty = { bills: [], cards: [], goals: [], tx: [] };
  ok(Hoje(empty) === null, 'sem dado real, sem cartão');
  const iso = carregar('lib/format.ts').isoLocal(new Date());
  const tree = Hoje({ bills: [{ status: 'pending', due_date: iso }], cards: [{ name: 'Cartão', closing_day: new Date().getDate() }], goals: [{ id: 'meta-1', title: 'Viagem', deadline: iso, current_amount: 10, target_amount: 100 }], tx: [{ category: '' }] });
  const buttons = nodes(tree).filter(n => n.type === 'AppPressable');
  ok(buttons.length === 3, 'até três ações');
  buttons.forEach(b => b.props.onPress());
  assert.deepEqual(JSON.parse(JSON.stringify(routes)), ['/(app)/contas', '/(app)/credito', { pathname: '/(app)/', params: { acao: 'deposit-goal', goalId: 'meta-1' } }]); checks++;
  nodes(Hoje({ ...empty, tx: [{ category: '' }] })).find(n => n.type === 'AppPressable').props.onPress();
  ok(routes.at(-1) === '/(app)/lancamentos', 'sem categoria leva a Lançamentos');
  ok(Hoje({ ...empty, bills: [{ status: 'paid', due_date: iso }], goals: [{ deadline: iso, current_amount: 100, target_amount: 100 }] }) === null, 'sem convite para conta paga ou meta concluída');
  const Padrao = load('components/DesafiosPadraoGastos.tsx').default;
  ok(Padrao({ padrao: null }) === null, 'abaixo do mínimo não renderiza padrão');
  const p = Padrao({ padrao: { ano: 2026, mes: 9, dia: { iso: '2026-10-12', total: 123.45 }, frases: {} } });
  ok(nodes(p).some(n => n.type === 'PrivacyValue' && text(n).includes('123,45')), 'valor estruturado protegido por PrivacyValue');
  const Tela = load('app/(app)/desafios.tsx').default;
  index = 0; callbacks = []; Tela();
  await callbacks.find(f => f.constructor.name === 'AsyncFunction')();
  ok(states[0][5].dias.has('2026-11-01'), 'tela passa dias carregados para a lógica real');
  index = 0; callbacks = []; const screen = Tela();
  const all = nodes(screen);
  ok(all.some(n => n.type === Hoje), 'ações presentes na tela');
  ok(all.some(n => n.type === load('components/DesafiosCalendario.tsx').default), 'calendário presente');
  ok(!text(screen).includes('Composição do Score'), 'detalhes recolhidos inicialmente');
  all.find(n => n.props.accessibilityState?.expanded === false).props.onPress();
  index = 0; const expanded = Tela();
  ok(text(expanded).replaceAll('\u00a0', ' ').includes('Composição do Score'), 'toque expande os detalhes');
  const Month = load('components/MonthSelector.tsx').default;
  const selector = Month({ year: 2026, month: 10, onChange: () => {}, anteriorDesabilitado: true, proximoDesabilitado: true });
  const arrows = nodes(selector).filter(n => n.type === 'AppPressable' && /Mês anterior|Próximo mês/.test(n.props.accessibilityLabel));
  ok(arrows.length === 2 && arrows.every(n => n.props.disabled), 'seletor existente aceita os limites do calendário');
  const normal = Month({ year: 2026, month: 10, onChange: () => {} });
  ok(nodes(normal).filter(n => n.type === 'AppPressable').every(n => !n.props.disabled), 'outros consumidores continuam sem limite');
  const contexto = carregar('lib/contexto-lembrete.ts');
  const agora = new Date(2026, 10, 1, 12);
  const dias = new Set(['2026-10-30', '2026-10-31', '2026-11-01']);
  const g = gamification.getGamificationState([], [], [], undefined, [], { dias, agora });
  ok(contexto.contextoDoLembrete([], agora, dias).streak === g.streak, 'lembrete e tela usam os mesmos dias mesmo sem linhas na janela de ocorrência');
  const monthly = carregar('lib/monthly-wrapped.ts', { './supabase': { supabase: {} } });
  const wrapped = monthly.gerarMonthlyWrapped([], [], [], 1000, agora, [{ current_amount: 100, target_amount: 100 }, { current_amount: 50, target_amount: 200 }]);
  ok(wrapped.metasConcluidas === 1 && wrapped.totalGuardado === 150, 'retrospectiva usa metas reais, sem converter XP em dinheiro');
  // Cache real de data.ts: exclusão/gravação por qualquer emissor invalida o mês fechado.
  let observador, consultas = 0;
  let linhas = [{ created_at: '2025-09-02T12:00:00-03:00', occurred_on: '2020-01-01' }];
  const versao = carregar('lib/lancamentos-alterados.ts');
  const usuarioSintetico = 'usuario-vocabulario';
  const fake = {
    './sessao-offline': { idDoUsuarioLocal: async () => usuarioSintetico },
    './supabase': { supabase: { from: () => {
      const q = { select: () => q, eq: (coluna, valor) => { assert.equal(coluna, 'user_id'); assert.equal(valor, usuarioSintetico); return q; }, gte: () => q, lt: () => q, order: () => q, range: async () => { consultas++; return { data: linhas }; } };
      return q;
    } } },
    './cache-de-tela': { comCacheOffline: (_key, fn) => fn },
    './paginacao': { buscarTodasAsPaginas: async fn => (await fn(0, 999)).data },
    './gamification': gamification, './desafios-calendario': carregar('lib/desafios-calendario.ts'), './format': carregar('lib/format.ts'),
    './fila-pendente': { juntarPendentes: async x => x }, './widgets-home-events': { observarDadosDosWidgets: fn => { observador = fn; } },
    './lancamentos-alterados': versao, './types': { CATEGORIES: [] },
  };
  const dataExports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(root, 'lib/data.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
    exports: dataExports, Date, Set, Map, console, require: id => fake[id] ?? {},
  });
  ok((await dataExports.fetchDiasComRegistro(2025, 8)).has('2025-09-02'), 'cache lê created_at real');
  await dataExports.fetchDiasComRegistro(2025, 8);
  ok(consultas === 1, 'mês fechado reaproveitado');
  linhas = []; observador();
  ok((await dataExports.fetchDiasComRegistro(2025, 8)).size === 0 && consultas === 2, 'evento de exclusão limpa o cache real');
  linhas = [{ created_at: '2025-09-03T12:00:00-03:00', occurred_on: '2020-01-01' }];
  versao.marcarLancamentosAlterados();
  ok((await dataExports.fetchDiasComRegistro(2025, 8)).has('2025-09-03') && consultas === 3, 'fila offline invalida pela versão compartilhada');
  // A1 do QA (23/11/2026): consulta de dias invalidada é descarte, não falha.
  // Tela real, erro real de lib/data.ts e repetição real de lib/lembrete-habito-dias.ts.
  {
    const { ConsultaDeDiasInvalidada } = dataExports;
    const original = { error: console.error, warn: console.warn };
    const erros = [];
    console.error = (...a) => erros.push(a.map(String).join(' '));
    console.warn = () => {};
    const ERRO = 'Não foi possível atualizar seus desafios.';
    const carregarTela = async () => { index = 0; callbacks = []; Tela(); await callbacks.find(f => f.constructor.name === 'AsyncFunction')(); index = 0; return text(Tela()).replaceAll(' ', ' '); };
    const diasBons = data.fetchDiasDeAtividade;
    try {
      values = []; states.length = 0;
      await carregarTela(); // carga boa: a tela tem dados
      const antes = states.length;
      for (const motivo of ['registros', 'conta']) {
        data.fetchDiasDeAtividade = async () => { throw new ConsultaDeDiasInvalidada(motivo); };
        const tela = await carregarTela();
        ok(!erros.length, `A1 ${motivo}: sem console.error (${erros[0] ?? ''})`);
        ok(!tela.includes(ERRO), `A1 ${motivo}: sem texto de erro na tela`);
        ok(states.length === antes && !tela.includes('Carregando seus desafios'), `A1 ${motivo}: mantém os dados anteriores`);
      }
      let vezes = 0;
      data.fetchDiasDeAtividade = async () => { if (++vezes === 1) throw new ConsultaDeDiasInvalidada('registros'); return new Set(['2026-11-02']); };
      await carregarTela();
      ok(vezes === 2 && states.at(-1)[5].dias.has('2026-11-02') && !erros.length, 'A1 invalidada uma vez: repete e mostra os dias novos');
      values = []; erros.length = 0;
      data.fetchDiasDeAtividade = async () => { throw new ConsultaDeDiasInvalidada('conta'); };
      ok((await carregarTela()).includes(ERRO) && !erros.length, 'A1 sem dados anteriores: recibo na tela, sem console.error');
      values = []; erros.length = 0; await carregarTela();
      data.fetchDiasDeAtividade = async () => { throw new Error('rede caiu'); };
      const tela = await carregarTela();
      ok(erros.some(e => e.includes('[desafios] carga principal falhou')) && tela.includes(ERRO), 'A1 erro de verdade: segue com log e recibo');
    } finally {
      Object.assign(console, original);
      data.fetchDiasDeAtividade = diasBons;
    }
  }
  console.log(`desafios-vocabulario: ${checks} verificações passaram`);
}
main().catch(e => { console.error(e); process.exitCode = 1; });

