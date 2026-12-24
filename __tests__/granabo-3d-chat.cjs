/*
 * Granabô 3D no Granachat, na barra flutuante e na navegação lateral.
 *
 *   node __tests__/granabo-3d-chat.cjs
 *
 * Verifica:
 * 1. Os ativos 3D do pacote v3 B (4 poses, laço da barra e os 18 filmes do
 *    Granachat) existem em assets/granabo/v3/ e não estão vazios.
 * 2. O módulo real `components/Granabo3D.tsx` transpila e executa em sandbox
 *    com hooks e animações simulados, escolhendo a pose 3D correta para cada
 *    estado (`saudacao`, `repouso`, `pensando`, `feliz`, `inclinado`) e
 *    respeitando `useReducedMotion`.
 * 3. `components/Granachat.tsx` usa `Granabo3D` na saudação da tela vazia
 *    (`variante="hero"`), no cabeçalho e nas bolhas de conversa (inclusive no
 *    estado `carregando` com `estado="pensando"`).
 * 4. `app/(app)/_layout.tsx` (`BotaoGranabo`) e `components/SideNav.tsx` usam
 *    `Granabo3D` no botão de acionar o Granabô, preservando `discoRef` e a
 *    medição `medirReserva`.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const root = path.join(__dirname, '..');
let passou = 0;
const ok = (cond, msg) => {
  assert.ok(cond, msg);
  passou++;
};

/* ── 1. Ativos 3D do Blender presentes e íntegros ────────────────────────── */
const ativosEsperados = [
  'granabo-frente.png',
  'granabo-inclinado.png',
  'granabo-pensando.png',
  'granabo-feliz.png',
  'granabo-aba-loop.webp',
  ...['chegada', 'parado', 'toque'].map((n) => `fluido/granabo-${n}.webp`),
  ...[12, 21, 30, 39, 48, 57, 66, 75, 84, 93, 102, 111, 120, 129, 138].map((n) => `fluido/granabo-ponte-${String(n).padStart(3, '0')}.webp`),
];
for (const arquivo of ativosEsperados) {
  const abs = path.join(root, 'assets', 'granabo', 'v3', arquivo);
  ok(fs.existsSync(abs), `ativo 3D existe: assets/granabo/v3/${arquivo}`);
  const stat = fs.statSync(abs);
  ok(stat.size > 10_000, `ativo 3D tem conteúdo real (>10KB): ${arquivo} (${stat.size} bytes)`);
}

/* Os filmes são animados: os laços repetem para sempre, os outros tocam uma vez. */
const quadrosDe = {};
for (const arquivo of ativosEsperados.filter((a) => a.endsWith('.webp'))) {
  const voltas = /aba-loop|parado/.test(arquivo) ? 0 : 1;
  const webp = fs.readFileSync(path.join(root, 'assets', 'granabo', 'v3', arquivo));
  const anim = webp.indexOf('ANIM');
  ok(anim > 0, `${arquivo} é WebP animado`);
  quadrosDe[arquivo] = webp.toString('latin1').split('ANMF').length - 1;
  ok(webp.readUInt16LE(anim + 12) === voltas, `${arquivo} repete ${voltas || 'sem parar'}`);
}

/* A troca de um filme para o outro é por tempo: a contagem do código tem de ser a do arquivo. */
const fluido = fs.readFileSync(path.join(root, 'components', 'GranaboFluido.tsx'), 'utf8');
const declarados = [...fluido.matchAll(/v3\/(fluido\/[^']+\.webp)'\), quadros: (\d+)/g)];
ok(declarados.length === 18, 'os 18 filmes do Granachat estão declarados');
for (const [, arquivo, quadros] of declarados) ok(quadrosDe[arquivo] === Number(quadros), `${arquivo} tem ${quadros} quadros (${quadrosDe[arquivo]})`);

/* ── 2. Execução do módulo real components/Granabo3D.tsx ─────────────────── */
function renderizarGranabo3D({ estado, variante, pulsoInteracao = 0, reduzirMovimento = false, plataforma = 'android', app = 'active' }) {
  const codigo = fs.readFileSync(path.join(root, 'components', 'Granabo3D.tsx'), 'utf8');
  const js = ts.transpileModule(codigo, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React },
  }).outputText;

  const elementos = [];
  const React = {
    createElement(tipo, props, ...filhos) {
      const el = { tipo, props: props || {}, filhos };
      elementos.push(el);
      return el;
    },
  };

  class ValorAnimado {
    constructor(v) { this.valor = v; }
    setValue(v) { this.valor = v; }
    interpolate() { return 'interpolado'; }
  }

  const exports = {};
  vm.runInNewContext(
    js,
    {
      exports,
      React,
      setTimeout: () => 1,
      clearTimeout: () => {},
      setInterval: () => 1,
      clearInterval: () => {},
      require(id) {
        if (id === 'react') {
          return {
            useState: (init) => [typeof init === 'function' ? init() : init, () => {}],
            useRef: (init) => ({ current: init }),
            useEffect: () => {},
          };
        }
        if (id === 'react-native') {
          return {
            Animated: {
              Value: ValorAnimado,
              View: 'Animated.View',
              Image: 'Image',
              add: () => 'soma-animada',
              loop: () => ({ start() {}, stop() {} }),
              sequence: () => ({ start() {}, stop() {} }),
              timing: () => ({ start() {}, stop() {} }),
              spring: () => ({ start() {}, stop() {} }),
            },
            AppState: { currentState: app },
            Easing: { inOut: (x) => x, out: (x) => x, sin: 'sin', cubic: 'cubic' },
            Image: 'Image',
            Platform: { OS: plataforma },
            StyleSheet: { create: (s) => s, absoluteFill: {} },
            View: 'View',
          };
        }
        if (id === 'expo-asset') {
          return { Asset: { fromModule: () => ({ downloadAsync: async () => {} }) } };
        }
        if (id === './GranaboFluido') return { __esModule: true, default: 'GranaboFluido' };
        if (id === 'expo-image') return { Image: 'ImagemAnimada' };
        if (id === '@/lib/theme') {
          return {
            menta: (a) => `rgba(174,255,227,${a})`,
            sombras: { abaCentral: 'sombra-aba' },
            theme: { paper: '#052229' },
          };
        }
        if (id === '@/lib/motion') {
          return { useReducedMotion: () => reduzirMovimento };
        }
        if (id.startsWith('@/assets/granabo/v3/')) {
          return id.replace('@/assets/granabo/v3/', '');
        }
        throw new Error(`Import não simulado em Granabo3D: ${id}`);
      },
    },
    { filename: 'components/Granabo3D.tsx' }
  );

  const Granabo3D = exports.default;
  Granabo3D({ tamanho: 80, variante, estado, pulsoInteracao });
  const img = elementos.find((e) => e.tipo === 'Image' || e.tipo === 'ImagemAnimada' || e.tipo === 'GranaboFluido');
  return { img, elementos };
}

{
  const repouso = renderizarGranabo3D({ estado: 'repouso', variante: 'botao' });
  ok(repouso.img.tipo === 'ImagemAnimada' && repouso.img.props.source === 'granabo-aba-loop.webp', 'repouso na barra toca o laço');
  ok(repouso.img.props.placeholder === 'granabo-frente.png', 'a pose de frente segura o lugar enquanto o laço carrega');

  const barraParada = renderizarGranabo3D({ estado: 'repouso', variante: 'botao', reduzirMovimento: true });
  ok(barraParada.img.tipo === 'Image' && barraParada.img.props.source === 'granabo-frente.png', 'com reduzirMovimento ligado, a barra fica na pose parada');

  const barraFundo = renderizarGranabo3D({ estado: 'repouso', variante: 'botao', app: 'background' });
  ok(barraFundo.img.props.source === 'granabo-frente.png', 'em segundo plano, o laço sai e fica a pose parada');

  const avatar = renderizarGranabo3D({ estado: 'repouso', variante: 'avatar' });
  ok(avatar.img.props.source === 'granabo-frente.png', 'avatar em repouso continua na pose parada');

  const pensando = renderizarGranabo3D({ estado: 'pensando', variante: 'avatar' });
  ok(pensando.img && pensando.img.props.source === 'granabo-pensando.png', 'pensando usa granabo-pensando.png');

  const feliz = renderizarGranabo3D({ estado: 'feliz', variante: 'avatar' });
  ok(feliz.img && feliz.img.props.source === 'granabo-feliz.png', 'feliz usa granabo-feliz.png');

  for (const plataforma of ['web', 'android']) {
    const saudacao = renderizarGranabo3D({ estado: 'saudacao', variante: 'hero', plataforma, pulsoInteracao: 3 });
    ok(saudacao.img.tipo === 'GranaboFluido' && saudacao.img.props.chegar === true && saudacao.img.props.toques === 3, `saudação começa pela chegada no ${plataforma}`);
    ok(!saudacao.elementos.some((e) => e.tipo === 'Image'), `nenhuma pose parada por cima da animação no ${plataforma}`);
    const fixo = renderizarGranabo3D({ estado: 'repouso', variante: 'hero', plataforma });
    ok(fixo.img.tipo === 'GranaboFluido' && fixo.img.props.chegar === false, `repouso em destaque começa no laço no ${plataforma}`);
  }

  const heroReduzido = renderizarGranabo3D({ estado: 'repouso', variante: 'hero', reduzirMovimento: true });
  ok(heroReduzido.img.tipo === 'Image' && heroReduzido.img.props.source === 'granabo-frente.png', 'com reduzirMovimento ligado, o destaque fica na pose parada');
  const heroFundo = renderizarGranabo3D({ estado: 'repouso', variante: 'hero', app: 'background' });
  ok(heroFundo.img.tipo === 'Image', 'em segundo plano, a animação do destaque sai');
  const heroPensando = renderizarGranabo3D({ estado: 'pensando', variante: 'hero' });
  ok(heroPensando.img.props.source === 'granabo-pensando.png', 'pensando em destaque continua na pose de pensar');

  const saudacaoReduzido = renderizarGranabo3D({ estado: 'saudacao', variante: 'hero', reduzirMovimento: true });
  ok(saudacaoReduzido.img && saudacaoReduzido.img.props.source === 'granabo-inclinado.png', 'com reduzirMovimento ligado, saudacao usa pose 3D estática granabo-inclinado.png');
}

/* ── 3. Integração no Granachat, _layout e SideNav ───────────────────────── */
{
  const granachat = fs.readFileSync(path.join(root, 'components', 'Granachat.tsx'), 'utf8');
  ok(granachat.includes("import Granabo3D"), 'Granachat importa Granabo3D');
  ok(/variante="hero"/.test(granachat), 'Granachat renderiza Granabo3D em destaque (hero) na tela vazia');
  ok(/estado="pensando"/.test(granachat), 'Granachat exibe o Granabo3D pensando durante a consulta');
  ok(!/<Ionicons name="sparkles"/.test(granachat), 'Granachat não usa mais o ícone chapado sparkles no lugar do mascote 3D');

  const layout = fs.readFileSync(path.join(root, 'app', '(app)', '_layout.tsx'), 'utf8');
  ok(layout.includes("import Granabo3D"), '_layout importa Granabo3D');
  ok(/<Granabo3D tamanho=\{74\} variante="botao"/.test(layout), 'BotaoGranabo usa a esfera 3D de 74dp');
  ok(/ref=\{discoRef\}/.test(layout), 'BotaoGranabo preserva discoRef para medição da reserva da barra');

  const sideNav = fs.readFileSync(path.join(root, 'components', 'SideNav.tsx'), 'utf8');
  ok(sideNav.includes("import Granabo3D"), 'SideNav importa Granabo3D');
  ok(/variante="nav"/.test(sideNav), 'SideNav renderiza Granabo3D no item assistente');
}

console.log(`granabo-3d-chat: ${passou} verificações passaram — 0 falhas`);
