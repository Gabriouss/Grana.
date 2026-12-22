// O desfoque da barra de abas fica SEMPRE ligado (decisão do Gabriel, 21/12/2026).
// Falha se algum estado deixar a barra sem desfoque, com o alvo errado ou sem o
// redesenho que o expo-blur não pede ao receber o alvo.
// Não substitui a conferência no Android: aqui não há RenderNode de verdade.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const path = require('node:path');

const ler = arquivo => fs.readFileSync(path.join(__dirname, '..', arquivo), 'utf8');
const platform = { OS: 'android' };
const Fragment = Symbol('Fragment');

/** Hooks mínimos por instância, com efeitos de layout separados dos passivos. */
let atual;
const mudou = (a, b) => !a || !b || b.some((d, i) => !Object.is(d, a[i]));
function efeito(tipo) {
  return (fn, deps) => {
    const i = atual.cursor++;
    const antigo = atual.slots[i];
    if (!mudou(antigo?.deps, deps)) { antigo.fn = fn; return; }
    atual.slots[i] = { tipo, deps, fn, cleanup: antigo?.cleanup };
    atual.pendentes.push(i);
  };
}
const react = {
  useRef(inicial) { const i = atual.cursor++; return (atual.slots[i] ??= { current: inicial }); },
  useState(inicial) {
    const dono = atual, i = dono.cursor++;
    dono.slots[i] ??= { value: inicial };
    return [dono.slots[i].value, v => {
      if (!Object.is(dono.slots[i].value, v)) { dono.slots[i].value = v; dono.sujo = true; }
    }];
  },
  useEffect: efeito('passivo'),
  useLayoutEffect: efeito('layout'),
};
function montar(Componente) {
  const inst = { slots: [], cursor: 0, pendentes: [], sujo: false, quadros: [] };
  const rodar = i => { const s = inst.slots[i]; s.cleanup?.(); s.cleanup = s.fn(); };
  const desmontar = tipo => inst.slots.forEach(s => {
    if (s.tipo && (!tipo || s.tipo === tipo)) { s.cleanup?.(); s.cleanup = undefined; }
  });
  return {
    render(props) {
      inst.quadros = [];
      do {
        inst.sujo = false; inst.cursor = 0; atual = inst;
        inst.saida = Componente(props); inst.quadros.push(inst.saida);
        const fila = inst.pendentes; inst.pendentes = [];
        fila.filter(i => inst.slots[i].tipo === 'layout').forEach(rodar);
        fila.filter(i => inst.slots[i].tipo === 'passivo').forEach(rodar);
      } while (inst.sujo);
      return inst.saida;
    },
    get quadros() { return inst.quadros; },
    congelar: () => desmontar('layout'),
    descongelar: () => inst.slots.forEach((s, i) => s.tipo === 'layout' && rodar(i)),
    refazerTudo() { desmontar(); inst.slots.forEach((s, i) => s.tipo && rodar(i)); },
    desmontar: () => desmontar(),
  };
}
function carregar(arquivo) {
  const saida = {};
  const jsx = (type, props, key) => ({ type, props, key });
  vm.runInNewContext(ts.transpileModule(ler(arquivo), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText, {
    exports: saida,
    // Sem AppState, trava nem requestAnimationFrame: se o componente voltar a
    // depender de um deles para ligar o desfoque, o teste quebra aqui.
    require(nome) {
      if (nome === 'react') return react;
      if (nome === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment };
      if (nome === 'react-native') return { Platform: platform, View: 'View', StyleSheet: { absoluteFill: {} } };
      if (nome === 'expo-blur') return { BlurView: 'BlurView', BlurTargetView: 'BlurTargetView' };
      throw new Error(`${arquivo} não pode depender de ${nome}`);
    },
  });
  return saida;
}

const blur = carregar('components/TabBarBlur.tsx');
const alvo = n => ({ current: { nativeTag: n } });
const temBlur = (saida, esperado, quando) => {
  assert.equal(saida?.type, 'BlurView', `${quando}: barra sem desfoque`);
  assert.equal(saida.props.blurTarget, esperado, `${quando}: alvo errado`);
  assert.equal(saida.props.blurMethod, 'dimezisBlurView', `${quando}: método desligado`);
  assert.equal(saida.props.intensity, 45, `${quando}: intensidade final`);
};
const redesenhou = (quadros, quando) => assert.ok(
  quadros.length >= 2 && quadros.at(-2)?.props.intensity !== quadros.at(-1).props.intensity,
  `${quando}: a intensidade precisa mudar depois do alvo, senão a camada fica nítida`);

// Uma camada.
{
  const camada = montar(blur.default);
  assert.equal(camada.render({ target: null }), null, 'antes da primeira tela não há o que borrar');
  const a = alvo(1), b = alvo(2);
  temBlur(camada.render({ target: a }), a, 'montagem');
  redesenhou(camada.quadros, 'montagem');
  temBlur(camada.render({ target: a }), a, 'novo render (trava, segundo plano, retomada)');
  assert.equal(camada.quadros.length, 1, 'render sem troca não refaz o desfoque');
  temBlur(camada.render({ target: null }), a, 'alvo ausente mantém o último');
  temBlur(camada.render({ target: { current: null } }), a, 'alvo ainda vazio mantém o último');
  temBlur(camada.render({ target: b }), b, 'troca de alvo');
  redesenhou(camada.quadros, 'troca de alvo');
  camada.quadros.forEach(q => assert.equal(q?.type, 'BlurView', 'nenhum quadro da troca sem desfoque'));
}

// A barra: uma camada fixa por aba e exatamente uma à vista, sempre.
{
  const barra = montar(blur.BlurDasAbas);
  const camadas = props => {
    const saida = barra.render(props);
    assert.equal(saida.type, Fragment);
    return saida.props.children;
  };
  const visivel = (lista, quando) => {
    const v = lista.filter(c => c.props.visivel);
    assert.equal(v.length, 1, `${quando}: exatamente uma camada à vista`);
    assert.ok(v[0].props.target?.current, `${quando}: camada à vista sem alvo`);
    return v[0].key;
  };
  const alvos = { inicio: alvo(1) };
  assert.equal(visivel(camadas({ alvos, ativa: 'inicio' }), 'primeira tela'), 'inicio');
  assert.equal(visivel(camadas({ alvos, ativa: 'debito' }), 'primeira visita'), 'inicio', 'primeira visita mantém a anterior');
  const dois = { ...alvos, debito: alvo(2) };
  assert.equal(visivel(camadas({ alvos: dois, ativa: 'debito' }), 'alvo publicado'), 'debito');
  const volta = camadas({ alvos: dois, ativa: 'inicio' });
  assert.equal(visivel(volta, 'volta de aba'), 'inicio');
  assert.deepEqual([...volta.map(c => c.key)], ['inicio', 'debito'], 'camadas ficam montadas entre trocas');
  assert.equal(visivel(camadas({ alvos: { debito: dois.debito }, ativa: 'credito' }), 'aba anterior desmontada'), 'debito');
  platform.OS = 'ios';
  assert.equal(barra.render({ alvos: {}, ativa: 'inicio' }).type, blur.default, 'iOS usa uma camada nativa');
  const ios = montar(blur.default).render({ target: null });
  assert.equal(ios.type, 'BlurView', 'iOS desfoca sem alvo');
  platform.OS = 'android';
  const oculta = montar(blur.default);
  assert.equal(oculta.render({ target: alvo(3), visivel: false }).props.style.at(-1).display, 'none', 'camada escondida não pode ser desenhada');
  const a3 = alvo(4);
  assert.equal(oculta.render({ target: a3 }).props.style.at(-1).display, 'flex');
  assert.equal(oculta.render({ target: a3 }).props.collapsable, false, 'mostrar a camada não pode recriar a camada');
}
console.log('OK: barra com desfoque na montagem, troca, primeira visita, trava e retomada.');

// Publicação do alvo: no efeito de layout, e só some quando a tela desmonta.
{
  const { default: TabBlurTarget } = carregar('components/TabBlurTarget.tsx');
  const chamadas = [];
  const register = (...args) => chamadas.push(args);
  const nativo = { nativeTag: 3 };
  const tela = { type: 'ScreenContent' };
  let publicouNoLayout = false;
  const inst = montar(props => {
    const saida = TabBlurTarget(props);
    saida.props.ref.current = nativo; // o React preenche a ref antes dos efeitos
    return saida;
  });
  const arvore = inst.render({ children: tela, routeKey: 'home', register });
  assert.equal(arvore.type, 'BlurTargetView');
  assert.equal(arvore.props.children, tela, 'alvo contém somente conteúdo da rota');
  assert.equal(arvore.props.onLayout, undefined, 'não espera o onLayout para publicar');
  publicouNoLayout = chamadas.length === 1 && chamadas[0][1].current === nativo;
  assert.ok(publicouNoLayout, 'publica no mesmo commit em que a tela nasce');
  assert.notEqual(chamadas[0][1], arvore.props.ref, 'publica uma cópia imutável da ref');
  inst.congelar(); inst.descongelar();
  assert.ok(chamadas.every(c => c[1]), 'aba congelada continua publicada');
  inst.refazerTudo();
  assert.equal(chamadas.at(-1)[1]?.current, nativo, 'Strict Mode restaura o alvo');
  inst.desmontar();
  assert.equal(chamadas.at(-1)[1], null, 'desmontagem real despublica');
}
// Quem usa: a barra recebe todos os alvos e não é recriada por rota.
{
  const layout = ler('app/(app)/_layout.tsx');
  const uso = layout.match(/<BlurDasAbas[^>]*>/g) ?? [];
  assert.equal(uso.length, 1);
  assert.doesNotMatch(uso[0], /\bkey=/, 'key por rota desmonta o desfoque a cada toque');
  assert.match(layout, /\{Platform\.OS !== 'web' && <BlurDasAbas/, 'nenhuma outra condição pode desligar o desfoque');
  assert.doesNotMatch(ler('components/TabBarBlur.tsx'), /AppState|useAppLock|requestAnimationFrame|setTimeout/);
}
console.log('OK: alvo publicado sem esperar layout, aba congelada e uso na barra.');
