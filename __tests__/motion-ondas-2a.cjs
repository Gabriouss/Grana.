// Parte 2A de motion (Ondas 1, 2 e 3): tokens centrais, presença com saída e
// interrupção, popovers ancorados, fio da SideNav, FadeIn e pulso da voz.
//
// Executa `lib/motion.ts` e `lib/presenca.ts` de verdade (transpilados, com
// hooks e Animated controlados) e lê o código-fonte dos componentes para as
// regras que só existem como estrutura. Não substitui conferência em aparelho:
// aqui não há renderer nativo nem medição de quadros.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const raiz = path.join(__dirname, '..');
const ler = (rel) => fs.readFileSync(path.join(raiz, rel), 'utf8');
let falhas = 0;
let total = 0;
function caso(nome, fn) {
  total += 1;
  try {
    fn();
    console.log(`ok   ${nome}`);
  } catch (e) {
    falhas += 1;
    console.log(`FALHA ${nome}\n     ${e.message}`);
  }
}

/* ── Hooks e Animated controlados ───────────────────────────────────────── */
let slots = [];
let cursor = 0;
let efeitos = [];
let animacoes = [];
let prazos = [];

const setTimeoutFalso = (fn, ms) => {
  const t = { fn, ms, cancelado: false, unref() {} };
  prazos.push(t);
  return t;
};
const clearTimeoutFalso = (t) => {
  if (t) t.cancelado = true;
};

function useState(inicial) {
  const i = cursor++;
  if (!(i in slots)) slots[i] = { v: typeof inicial === 'function' ? inicial() : inicial };
  const s = slots[i];
  return [s.v, (n) => { s.v = typeof n === 'function' ? n(s.v) : n; }];
}
function useRef(inicial) {
  const i = cursor++;
  if (!(i in slots)) slots[i] = { current: inicial };
  return slots[i];
}
function useEffect(fn, deps) {
  const i = cursor++;
  const antes = slots[i];
  const mudou = !antes || !deps || deps.some((d, k) => !Object.is(d, antes.deps[k]));
  if (mudou) efeitos.push(() => {
    antes?.limpar?.();
    slots[i] = { deps, limpar: fn() };
  });
}
function renderizar(hook) {
  cursor = 0;
  efeitos = [];
  const r = hook();
  efeitos.forEach((e) => e());
  return r;
}

class Valor {
  constructor(v) { this.v = v; }
  setValue(v) { this.v = v; }
  interpolate() { return this; }
}
const Animated = {
  Value: Valor,
  timing(valor, cfg) {
    const anim = {
      cfg,
      valor,
      parado: false,
      start(cb) { anim.cb = cb; },
      stop() { anim.parado = true; },
      concluir() { if (!anim.parado) valor.v = cfg.toValue; anim.cb?.({ finished: !anim.parado }); },
    };
    animacoes.push(anim);
    return anim;
  },
};
const Easing = { bezier: (...p) => ({ curva: p }) };

let reduzMovimentoWeb = false;
const RN = {
  Animated,
  Easing,
  Platform: { OS: 'web' },
  AccessibilityInfo: {},
};
global.window = { matchMedia: (q) => ({ matches: q.includes('reduced-motion') ? reduzMovimentoWeb : false, addEventListener() {}, removeEventListener() {} }) };

function carregar(rel, extras = {}) {
  const fonte = ler(rel);
  const js = ts.transpileModule(fonte, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React },
  }).outputText;
  const modulo = { exports: {} };
  const req = (nome) => {
    if (nome === 'react') return { useState, useRef, useEffect, createContext: () => ({}), useContext: () => null };
    if (nome === 'react-native') return RN;
    if (extras[nome]) return extras[nome];
    throw new Error(`módulo não simulado: ${nome}`);
  };
  vm.runInNewContext(js, {
    module: modulo,
    exports: modulo.exports,
    require: req,
    window: global.window,
    performance: { now: () => 0 },
    setTimeout: setTimeoutFalso,
    clearTimeout: clearTimeoutFalso,
  });
  return modulo.exports;
}

const motion = carregar('lib/motion.ts');
const presenca = carregar('lib/presenca.ts', { './motion': motion });

/* ── 2.0 Tokens centrais ────────────────────────────────────────────────── */
caso('TEMPO tem só durações de interface <= 300ms', () => {
  assert.deepEqual({ ...motion.TEMPO }, { toque: 55, menu: 85, entrada: 90, painel: 105, recibo: 125 });
  Object.values(motion.TEMPO).forEach((ms) => assert.ok(ms <= 300, `${ms}ms passa de 300`));
});
caso('UI_OUT tem par CSS e tupla com os mesmos números', () => {
  assert.deepEqual([...motion.UI_OUT], [0.23, 1, 0.32, 1]);
  assert.equal(motion.UI_OUT_CSS, 'cubic-bezier(0.23, 1, 0.32, 1)');
});
caso('saída é ~20% mais rápida que a entrada', () => {
  assert.equal(motion.saida(motion.TEMPO.menu), 68);
  for (const t of Object.values(motion.TEMPO)) assert.ok(motion.saida(t) < t);
  assert.equal(motion.saida(150), 120);
});
caso('cascata da Início para em 3 degraus de 16ms (90 + 48 = 138)', () => {
  assert.deepEqual([0, 1, 2, 3, 9].map(motion.atrasoBloco), [0, 16, 32, 48, 48]);
  assert.ok(motion.TEMPO.entrada + motion.atrasoBloco(99) <= 200);
});
caso('nenhuma curva ease-in nem transition: all nos arquivos da Parte 2A', () => {
  const arquivos = [
    'lib/motion.ts', 'lib/presenca.ts', 'components/Sheet.tsx', 'components/AppModal.tsx',
    'components/MenuNovoLancamento.tsx', 'components/SeletorMesCompacto.tsx', 'components/SideNav.tsx',
    'components/FadeIn.tsx', 'components/VoiceEntryButton.tsx', 'components/TransicaoMes.tsx',
    'components/EsqueletoRecarga.tsx', 'components/GoalDepositModal.tsx',
  ];
  for (const a of arquivos) {
    const f = ler(a).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    assert.ok(!/['"`]ease-in['"`]|Easing\.in\(|transition(Property)?:\s*['"`]?all/.test(f), `${a} usa ease-in ou transition all`);
  }
});
caso('useReducedMotion lê prefers-reduced-motion já no primeiro render da web', () => {
  reduzMovimentoWeb = true;
  slots = [];
  const r = renderizar(() => motion.useReducedMotion());
  reduzMovimentoWeb = false;
  assert.equal(r, true);
});

/* ── 2.1 Presença: entra, sai montada, interrompe, privacidade ──────────── */
function rodarPresenca(sequencia) {
  slots = [];
  animacoes = [];
  let r;
  for (const passo of sequencia) {
    r = renderizar(() => presenca.usePresenca(passo.aberto, 200, passo.imediato ?? false));
    passo.depois?.(r);
  }
  return r;
}
caso('abre em 200ms UI_OUT e fecha em 160ms mantendo montado até o fim', () => {
  slots = [];
  animacoes = [];
  let r = renderizar(() => presenca.usePresenca(true, 200));
  r = renderizar(() => presenca.usePresenca(true, 200));
  assert.equal(r.presente, true);
  const entrada = animacoes.at(-1);
  assert.equal(entrada.cfg.duration, 200);
  assert.deepEqual(entrada.cfg.easing.curva, [0.23, 1, 0.32, 1]);
  assert.equal(entrada.cfg.useNativeDriver, true);
  entrada.concluir();
  r = renderizar(() => presenca.usePresenca(false, 200));
  const saida = animacoes.at(-1);
  assert.equal(saida.cfg.duration, 160);
  assert.equal(saida.cfg.toValue, 0);
  assert.equal(r.presente, true, 'desmontou antes de terminar a saída');
  saida.concluir();
  r = renderizar(() => presenca.usePresenca(false, 200));
  assert.equal(r.presente, false);
});
caso('reabrir no meio da saída interrompe e volta a 1 sem desmontar', () => {
  slots = [];
  animacoes = [];
  renderizar(() => presenca.usePresenca(true, 200));
  renderizar(() => presenca.usePresenca(true, 200));
  animacoes.at(-1).concluir();
  renderizar(() => presenca.usePresenca(false, 200));
  const saida = animacoes.at(-1);
  const r = renderizar(() => presenca.usePresenca(true, 200));
  assert.equal(saida.parado, true, 'saída não foi interrompida');
  assert.equal(animacoes.at(-1).cfg.toValue, 1);
  saida.concluir();
  assert.equal(r.presente, true);
});
caso('bloqueio de privacidade some na hora, sem animação de saída', () => {
  const r = rodarPresenca([{ aberto: true }, { aberto: true }, { aberto: false, imediato: true }]);
  assert.equal(r.presente, false);
  assert.equal(r.progresso.v, 0);
});
caso('saída interrompida externamente (finished: false com janela fechada) desmonta sem reter modal', () => {
  slots = [];
  animacoes = [];
  prazos = [];
  renderizar(() => presenca.usePresenca(true, 200));
  renderizar(() => presenca.usePresenca(true, 200));
  animacoes.at(-1).concluir();
  let r = renderizar(() => presenca.usePresenca(false, 200));
  assert.equal(r.presente, true);
  // Simula AnimatedValue.__detach() parando a animação de saída com finished: false.
  animacoes.at(-1).cb?.({ finished: false });
  r = renderizar(() => presenca.usePresenca(false, 200));
  assert.equal(r.presente, false, 'modal ficou retido após saída abortada');
  assert.equal(r.progresso.v, 0);
});
caso('saída sem callback do driver nativo desmonta pelo prazo de segurança e cancela ao reabrir', () => {
  slots = [];
  animacoes = [];
  prazos = [];
  renderizar(() => presenca.usePresenca(true, 200));
  renderizar(() => presenca.usePresenca(true, 200));
  animacoes.at(-1).concluir();
  renderizar(() => presenca.usePresenca(false, 200));
  const guarda = prazos.at(-1);
  assert.equal(guarda.ms, 280);
  assert.equal(guarda.cancelado, false);
  // Reabrir antes do prazo cancela o timer e mantém montado.
  let r = renderizar(() => presenca.usePresenca(true, 200));
  assert.equal(guarda.cancelado, true);
  guarda.fn();
  r = renderizar(() => presenca.usePresenca(true, 200));
  assert.equal(r.presente, true);
  // Fechar de novo sem resposta do driver nativo: o prazo solta a retenção.
  renderizar(() => presenca.usePresenca(false, 200));
  const guardaFinal = prazos.at(-1);
  guardaFinal.fn();
  r = renderizar(() => presenca.usePresenca(false, 200));
  assert.equal(r.presente, false);
  assert.equal(r.progresso.v, 0);
});

/* ── 2.1 Estrutura de Sheet, AppModal e popovers ────────────────────────── */
caso('Sheet separa véu e painel; painel escala 0.97 -> 1', () => {
  const f = ler('components/Sheet.tsx');
  assert.match(f, /useProgressoModal\(\)/);
  assert.match(f, /outputRange: \[0\.97, 1\]/);
  assert.match(f, /StyleSheet\.absoluteFill/);
  assert.match(f, /usePrefersReducedTransparency\(\)/);
  assert.doesNotMatch(f, /scale\(0\)|outputRange: \[0, 1\] \}\) : null;\s*\n\s*const CaixaAnimada/);
});
caso('AppModal usa presença, não fade genérico, e oculta direto no bloqueio', () => {
  const f = ler('components/AppModal.tsx');
  assert.match(f, /usePresenca\(visivel, TEMPO\.painel, imediato\)/);
  assert.match(f, /const imediato = !pronto \|\| bloqueado/);
  assert.match(f, /visible=\{presente\}/);
  assert.match(f, /<SafeAreaProvider initialMetrics=\{initialWindowMetrics\}>/);
});
for (const [arquivo, rotuloFoco] of [['components/MenuNovoLancamento.tsx', 'fechar'], ['components/SeletorMesCompacto.tsx', 'fechar']]) {
  caso(`${path.basename(arquivo)}: ancorado ao gatilho, 85/68ms, chevron gira, Esc e foco`, () => {
    const f = ler(arquivo);
    assert.match(f, /usePresenca\(aberto, TEMPO\.menu\)/);
    assert.match(f, /transformOrigin/);
    assert.match(f, /'0deg', '180deg'/);
    assert.match(f, new RegExp(`useModalAccessibility\\(painelRef, aberto, ${rotuloFoco}\\)`));
    assert.match(f, /onRequestClose=\{fechar\}/);
    assert.match(f, /\{presente && \(/);
  });
}

/* ── 2.2 Onda 2: SideNav e haptics ──────────────────────────────────────── */
caso('SideNav: uma pílula só, desliza por transform, interrompível e sem all', () => {
  const f = ler('components/SideNav.tsx');
  assert.equal((f.match(/styles\.pilulaAtiva/g) || []).length, 1);
  assert.match(f, /transitionProperty: 'transform, opacity'/);
  assert.match(f, /transitionDuration: reduzir \? '0ms' : /);
  assert.match(f, /pilulaAtiva: \{[\s\S]*?\.\.\.theme\.seletorAtivo/);
});
caso('haptics: sucesso e exclusão protegidos contra disparo duplo, nada na web', () => {
  const f = ler('lib/haptics.ts');
  assert.match(f, /if \(Platform\.OS === 'web'\) return;/);
  assert.match(f, /NotificationFeedbackType\.Success\), true\)/);
  assert.match(f, /ImpactFeedbackStyle\.Medium\), true\)/);
  assert.match(f, /ImpactFeedbackStyle\.Light\)\);/);
});
caso('GoalDepositModal bloqueia duplo envio e não anuncia o check em dobro', () => {
  const f = ler('components/GoalDepositModal.tsx');
  assert.match(f, /if \(saving \|\| excedeResgate\) return;/);
  assert.match(f, /importantForAccessibility="no-hide-descendants" aria-hidden/);
  assert.match(f, /minHeight: 50/);
});

/* ── 2.3 Onda 3: FadeIn, voz, mês e esqueleto ───────────────────────────── */
caso('FadeIn: 90ms UI_OUT, teto de 48ms e não repete com animar=false', () => {
  const f = ler('components/FadeIn.tsx');
  assert.match(f, /const ATRASO_MAXIMO_MS = 48;/);
  assert.match(f, /duration: TEMPO\.entrada/);
  assert.match(f, /if \(jaEntrou\.current\) return;/);
  const inicio = ler('app/(app)/index.tsx');
  assert.ok((inicio.match(/animar=\{!entradaInicialPronta\.current\b/g) || []).length >= 3);
});
caso('voz: pulso só com escuta real (gravando, sem envio, foco e app à frente)', () => {
  const f = ler('components/VoiceEntryButton.tsx');
  assert.match(f, /const escutaAtiva = gravando && !enviando && focada && !appEmFundo;/);
  assert.match(f, /if \(!escutaAtiva \|\| reduzirMovimento/);
  assert.match(f, /loop\.stop\(\);\s*\n\s*pulsoEscuta\.setValue\(0\.55\);/);
});
caso('TransicaoMes: 8dp em 90ms, esquerda ao avançar e direita ao voltar', () => {
  const f = ler('components/TransicaoMes.tsx');
  assert.match(f, /const PASSO_DP = 8;/);
  assert.match(f, /indice > anterior \? PASSO_DP : -PASSO_DP/);
  assert.match(f, /if \(reduzir \|\| indice === anterior\)/);
});
caso('Esqueleto Raised Tide pulsa 0.45 a 0.85 e fica parado com movimento reduzido', () => {
  const f = ler('components/EsqueletoRecarga.tsx');
  assert.match(f, /OPACIDADE_MIN = 0\.45/);
  assert.match(f, /OPACIDADE_MAX = 0\.85/);
  assert.match(f, /backgroundColor: theme\.paperRaised/);
  // 22/12/2026: a barra é lisa; o contorno vazio era o "carregamento feio" da Início.
  assert.match(f, /barra: \{\s*backgroundColor: theme\.superficieInativa,\s*borderRadius: radius\.sm,\s*\}/);
  assert.match(f, /NUMEROS_SURGEM_MS = 140/);
  // A frase só aparece depois de 1,5 s de espera.
  assert.match(f, /ESPERA_ATE_EXPLICAR_MS = 1500/);
  assert.match(f, /demorou && <Text/);
  assert.match(f, /if \(!ativo \|\| reduzir/);
});

console.log(`\n${total - falhas}/${total} casos`);
if (falhas) process.exit(1);
