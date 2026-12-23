/* Fundação do Design System 2.2.1 (B · A · B): tokens em lib/theme.ts,
 * 61 ícones vetoriais em IconeGrana + design-system/icones/, e SuperficieVidro
 * com isolamento de camada e recuo sólido em transparência reduzida.
 *
 *   node __tests__/design-system-v2-fundacao.cjs
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const raiz = path.resolve(__dirname, '..');
let passou = 0;
function ok(condicao, mensagem) {
  assert.ok(condicao, mensagem);
  passou++;
}

function compilar(relPath, jsx = false) {
  const codigo = fs.readFileSync(path.join(raiz, relPath), 'utf8');
  return ts.transpileModule(codigo, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
      ...(jsx ? { jsx: ts.JsxEmit.ReactJSX } : {}),
    },
  }).outputText;
}

const estadoPlataforma = { OS: 'web' };
let preferenciaReduzirTransparencia = false;

const reactMock = {
  createContext: (v) => ({ v }), useContext: (c) => c.v,
  memo: (fn) => fn,
  useState: (inicial) => [inicial, () => {}],
};

const jsxRuntime = {
  jsx: (type, props) => (typeof type === 'function' ? type(props) : { type, props }),
  jsxs: (type, props) => (typeof type === 'function' ? type(props) : { type, props }),
};

const rnMock = {
  Platform: {
    get OS() {
      return estadoPlataforma.OS;
    },
    select: (mapa) => mapa[estadoPlataforma.OS] ?? mapa.default,
  },
  StyleSheet: {
    create: (s) => s,
    absoluteFill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
  },
  View: 'View',
};

/* 1. Carrega lib/theme.ts real */
const themeExports = {};
vm.runInNewContext(compilar('lib/theme.ts'), {
  exports: themeExports,
  Math,
  Object,
  require: (id) => {
    if (id === 'react-native') return rnMock;
    throw new Error('Import inesperado em theme.ts: ' + id);
  },
});

const { theme, fonts, vidro, sombras } = themeExports;

/* Fundo B (#052229) + semânticas intactas */
ok(theme.paper === '#052229', 'Fundo B: theme.paper permanece #052229');
ok(theme.paperRaised === '#0b2d35', 'Raised Tide permanece #0b2d35');
ok(theme.up === '#74e291' && theme.down === '#00a6ca' && theme.danger === '#e08a7d', 'cores semânticas preservadas');

/* Fonte A (100% Neue Machina Light e Regular) */
const valoresFontes = [...new Set(Object.values(fonts))].sort();
ok(
  valoresFontes.length === 2 &&
    valoresFontes[0] === 'NeueMachina-Light' &&
    valoresFontes[1] === 'NeueMachina-Regular',
  'Fonte A: fonts exporta exclusivamente NeueMachina-Light e NeueMachina-Regular',
);

/* Vidro B (Vidro translúcido) */
ok(vidro.blur === 28, 'Vidro B: blur de 28px');
ok(vidro.bgTop === 'rgba(20, 38, 44, 0.44)', 'Vidro B: bgTop exato');
ok(vidro.bgBot === 'rgba(10, 22, 27, 0.58)', 'Vidro B: bgBot exato');
ok(vidro.floatTop === 'rgba(22, 42, 48, 0.68)', 'Vidro B: floatTop exato');
ok(vidro.floatBot === 'rgba(10, 22, 27, 0.78)', 'Vidro B: floatBot exato');
ok(
  vidro.heroGradiente ===
    'linear-gradient(155deg, rgba(255, 255, 255, 0.09) 0%, rgba(31, 169, 141, 0.10) 32%, rgba(10, 22, 27, 0.56) 76%)',
  'Vidro B: heroGradiente exato',
);
ok(vidro.bordaSutil === 'rgba(255, 255, 255, 0.11)', 'Vidro B: bordaSutil exata');
ok(vidro.bordaForte === 'rgba(255, 255, 255, 0.20)', 'Vidro B: bordaForte exata');
ok(vidro.especular === 'rgba(255, 255, 255, 0.22)', 'Vidro B: especular exato');
ok(vidro.auroraOpacidade === 0.65, 'Vidro B: auroraOpacidade exata');
ok(vidro.solidoFallback === '#0b2d35', 'Vidro B: solidoFallback #0b2d35');
ok(
  typeof sombras.vidroCartao === 'string' &&
    typeof sombras.vidroHeroi === 'string' &&
    typeof sombras.vidroFlutuante === 'string' &&
    typeof sombras.fioEspecular === 'string',
  'sombras cataloga todas as receitas de boxShadow do Vidro B',
);

/* Tokens sincronizados em design-system/tokens/ */
const tokensJson = JSON.parse(fs.readFileSync(path.join(raiz, 'design-system/tokens/tokens.json'), 'utf8'));
const tokensCss = fs.readFileSync(path.join(raiz, 'design-system/tokens/tokens.css'), 'utf8');
ok(tokensJson.$meta.versao === '2.2.1', 'tokens.json atualizado para 2.2.1');
ok(tokensJson.vidro.blur.valor === 28 && tokensJson.vidro.solidoFallback.valor === '#0b2d35', 'tokens.json espelha Vidro B');
ok(tokensJson.iconografia.total === 61, 'tokens.json registra os 61 ícones');
ok(
  tokensJson.movimento.interface221.catalogo.totalInteracoes === 48 &&
    tokensJson.movimento.interface221.catalogo.grupos.length === 8,
  'tokens.json registra as 48 interações em 8 grupos',
);
ok(
  tokensCss.includes('--grana-glass-blur: 28px;') &&
    tokensCss.includes('--grana-solid-fallback: #0b2d35;') &&
    !tokensCss.includes('system-ui'),
  'tokens.css espelha Vidro B e Fonte A sem system-ui',
);

/* 2. Carrega components/IconeGrana.tsx real e confere os 61 SVGs */
const iconeExports = {};
vm.runInNewContext(compilar('components/IconeGrana.tsx', true), {
  exports: iconeExports,
  Object,
  require: (id) => {
    if (id === 'react') return reactMock;
    if (id === 'react/jsx-runtime') return jsxRuntime;
    if (id === 'react-native-svg') return { __esModule: true, default: 'Svg', Path: 'Path' };
    if (id === 'react-native') return rnMock;
    if (id === '@/lib/theme') return themeExports;
    throw new Error('Import inesperado em IconeGrana.tsx: ' + id);
  },
});

const { default: IconeGrana, ICONES_GRANA, NOMES_ICONE_GRANA, CAMINHOS_ICONE_GRANA } = iconeExports;
/* As props nativas de acessibilidade valem no Android e no iOS; a web recebe
   o equivalente ARIA (conferido logo abaixo do laço). */
estadoPlataforma.OS = 'android';
ok(NOMES_ICONE_GRANA.length === 61, 'IconeGrana exporta exatamente 61 ícones');

const pastaSvg = path.join(raiz, 'design-system/icones');
const spriteSvg = fs.readFileSync(path.join(pastaSvg, 'grana-icones.svg'), 'utf8');
ok((spriteSvg.match(/<symbol id="/g) || []).length === 61, 'sprite grana-icones.svg contém 61 símbolos');

for (const nome of NOMES_ICONE_GRANA) {
  const def = ICONES_GRANA[nome];
  ok(CAMINHOS_ICONE_GRANA[nome] === def.d && def.d.startsWith('M'), `caminho válido para ${nome}`);
  const arqSvg = fs.readFileSync(path.join(pastaSvg, `${nome}.svg`), 'utf8');
  const espessuraEsperada = nome === 'outros' ? 3.2 : 1.75;
  ok(
    arqSvg.includes(`d="${def.d}"`) &&
      arqSvg.includes('viewBox="0 0 24 24"') &&
      arqSvg.includes(`stroke-width="${espessuraEsperada}"`) &&
      arqSvg.includes('stroke-linecap="round"') &&
      arqSvg.includes('stroke-linejoin="round"'),
    `arquivo SVG ${nome}.svg bate com a especificação`,
  );

  const arvore = IconeGrana({ nome, tamanho: 24 });
  ok(arvore.type === 'Svg' && arvore.props.width === 24 && arvore.props.viewBox === '0 0 24 24', `Svg renderiza ${nome}`);
  ok(arvore.props.accessible === false && arvore.props.accessibilityElementsHidden === true, `${nome} decorativo oculto de leitor`);
  const pathNode = arvore.props.children;
  ok(
    pathNode.type === 'Path' &&
      pathNode.props.d === def.d &&
      pathNode.props.strokeWidth === espessuraEsperada &&
      pathNode.props.strokeLinecap === 'round' &&
      pathNode.props.strokeLinejoin === 'round',
    `Path renderiza ${nome} com traço ${espessuraEsperada}`,
  );
}

const rotulado = IconeGrana({ nome: 'voz', accessibilityLabel: 'Lançar por voz' });
ok(
  rotulado.props.accessible === true &&
    rotulado.props.accessibilityRole === 'image' &&
    rotulado.props.accessibilityLabel === 'Lançar por voz',
  'IconeGrana anuncia rótulo quando accessibilityLabel é informado',
);

estadoPlataforma.OS = 'web';
const decorativoWeb = IconeGrana({ nome: 'inicio' });
ok(
  decorativoWeb.props['aria-hidden'] === true &&
    !('accessible' in decorativoWeb.props) &&
    !('importantForAccessibility' in decorativoWeb.props) &&
    !('accessibilityElementsHidden' in decorativoWeb.props),
  'IconeGrana na web usa aria-hidden, sem props nativas que viram atributo desconhecido no DOM',
);
const rotuladoWeb = IconeGrana({ nome: 'voz', accessibilityLabel: 'Lançar por voz' });
ok(rotuladoWeb.props.role === 'img' && rotuladoWeb.props['aria-label'] === 'Lançar por voz', 'IconeGrana na web anuncia role img com aria-label');

/* 3. Carrega components/SuperficieVidro.tsx real */
let fundoDaCena = null;
const camadaExports = {};
vm.runInNewContext(compilar('components/CamadaVidro.tsx', true), {
  exports: camadaExports,
  require(id) {
    if (id === 'react') return reactMock;
    if (id === 'react/jsx-runtime') return jsxRuntime;
    if (id === 'react-native') return rnMock;
    if (id === '@/lib/theme') return themeExports;
    if (id === '@/lib/motion') return { usePrefersReducedTransparency: () => preferenciaReduzirTransparencia };
    if (id === 'expo-modules-core') return { requireOptionalNativeModule: () => null };
    if (id === 'react-native-svg') return { __esModule: true, default: 'Svg', Defs: 'Defs', LinearGradient: 'LinearGradient', RadialGradient: 'RadialGradient', Rect: 'Rect', Stop: 'Stop' };
    throw new Error(id);
  },
});
const vidroExports = {};
vm.runInNewContext(compilar('components/SuperficieVidro.tsx', true), {
  exports: vidroExports,
  Object,
  require: (id) => {
    if (id === 'react') return reactMock;
    if (id === 'react/jsx-runtime') return jsxRuntime;
    if (id === 'react-native') return rnMock;
    if (id === './CamadaVidro') return camadaExports;
    if (id === './TabBarBlur') return { __esModule: true, default: 'TabBarBlur' };
    if (id === './FundoDosBlocos') return { useFundoDosBlocos: () => fundoDaCena };
    if (id === '@/lib/theme') return themeExports;
    if (id === '@/lib/motion') return { usePrefersReducedTransparency: () => preferenciaReduzirTransparencia };
    throw new Error('Import inesperado em SuperficieVidro.tsx: ' + id);
  },
});

const SuperficieVidro = vidroExports.default;

function achatarEstilo(estilo) {
  if (!estilo) return {};
  if (Array.isArray(estilo)) return estilo.reduce((acc, item) => Object.assign(acc, achatarEstilo(item)), {});
  return { ...estilo };
}

function filhosLista(no) {
  const c = no?.props?.children;
  return Array.isArray(c) ? c.filter(Boolean) : c ? [c] : [];
}

/* Web com transparência ativa: camada de vidro é irmã dos filhos, sem prender contexto no pai */
estadoPlataforma.OS = 'web';
preferenciaReduzirTransparencia = false;
for (const [variante, saturacao, sombra, borda] of [
  ['cartao', '155%', sombras.vidroCartao, vidro.bordaSutil],
  ['heroi', '155%', sombras.vidroHeroi, vidro.bordaHeroi],
  ['flutuante', '165%', sombras.vidroFlutuante, vidro.bordaForte],
]) {
  const marcadorFilho = { type: 'ConteudoFilho' };
  const arvore = SuperficieVidro({ variante, children: marcadorFilho });
  const estiloPai = achatarEstilo(arvore.props.style);
  ok(!('backdropFilter' in estiloPai) && estiloPai.overflow !== 'hidden', `web ${variante}: contêiner pai não isola nem corta filhos`);

  const [camada, conteudo] = filhosLista(arvore);
  ok(camada.props.testID === 'superficie-vidro-fundo' && camada.props.pointerEvents === 'none', `web ${variante}: camada irmã sem capturar toque`);
  ok(conteudo === marcadorFilho, `web ${variante}: filho permanece irmão da camada de vidro`);

  const estiloCamada = achatarEstilo(camada.props.style);
  ok(
    estiloCamada.backdropFilter === `blur(28px) saturate(${saturacao})` &&
      estiloCamada.boxShadow === sombra &&
      estiloCamada.borderColor === borda,
    `web ${variante}: aplica blur 28px, saturação ${saturacao}, sombra e borda exatas`,
  );
  const degradeEsperado = { cartao: `${vidro.auroraBloco}, ${vidro.cartaoGradiente}`, heroi: `${vidro.auroraBloco}, ${vidro.heroGradiente}`, flutuante: vidro.flutuanteGradiente }[variante];
  ok(estiloCamada.backgroundImage === degradeEsperado, `web ${variante}: degradê e aurora da proposta 2.2.1`);
}
ok(
  vidro.auroraBloco === 'radial-gradient(ellipse 80% 60% at 85% 0%, rgba(25, 118, 102, 0.14) 0%, transparent 72%)',
  'Vidro B: aurora do bloco exata',
);

/* Web com redução de transparência: recua para #0b2d35 sólido sem blur */
preferenciaReduzirTransparencia = true;
for (const variante of ['cartao', 'heroi', 'flutuante']) {
  const arvore = SuperficieVidro({ variante, children: { type: 'Filho' } });
  const [camada] = filhosLista(arvore);
  const estiloCamada = achatarEstilo(camada.props.style);
  ok(
    estiloCamada.backgroundColor === '#0b2d35' &&
      !('backdropFilter' in estiloCamada) &&
      !('WebkitBackdropFilter' in estiloCamada) &&
      !('backgroundImage' in estiloCamada) &&
      filhosLista(camada).length === 0,
    `web transparência reduzida (${variante}): fundo sólido #0b2d35 sem blur`,
  );
}

// O ciclo interno de TabBarBlur é executado em tab-bar-blur.cjs.
const alvo = { current: { nativeTag: 7 } };
for (const variante of ['flutuante']) {
  const camada = () => filhosLista(SuperficieVidro({ variante }))[0];
  const blur = () => filhosLista(camada()).find(n => n.type === 'TabBarBlur');
  preferenciaReduzirTransparencia = false;
  estadoPlataforma.OS = 'android';
  fundoDaCena = null;
  ok(!blur() && achatarEstilo(camada().props.style).backgroundColor === vidro.solidoFallback, variante + ' sem alvo usa sólido');
  fundoDaCena = alvo;
  ok(blur()?.props.target === alvo, variante + ' usa apenas o fundo da cena');
  ok(filhosLista(camada()).some(n => achatarEstilo(n.props.style).height === 1), variante + ' preserva o fio');
  fundoDaCena = false;
  ok(!blur(), variante + ' sem captura fora de foco');
  estadoPlataforma.OS = 'ios';
  ok(!blur(), variante + ' fora de foco no iOS');
  fundoDaCena = null;
  ok(blur()?.props.target === null, variante + ' iOS usa o fundo nativo');
  preferenciaReduzirTransparencia = true;
  ok(!blur(), variante + ' sem captura com transparência reduzida');
}
// Mesmo sem Expo, a primeira montagem da janela pinta antes do onLayout.
for (const os of ['android', 'ios']) {
  estadoPlataforma.OS = os;
  preferenciaReduzirTransparencia = false;
  const janela = camadaExports.default({ raio: 18, nativo: 'janela' });
  const fundo = filhosLista(janela).find(n => n.props.onLayout);
  ok(filhosLista(fundo).some(n => achatarEstilo(n.props.style).backgroundColor === vidro.baseFlutuanteNativo),
    os + ': janela com tinta antes da medida');
}
/* Blocos no nativo (21/12/2026): sem BlurView, petróleo da tela por baixo e o
   degradê SVG por cima. O desfoque do bloco devolvia cinza neutro. */
for (const variante of ['cartao', 'heroi']) {
  for (const os of ['android', 'ios']) {
    for (const cena of [null, alvo, false]) {
      estadoPlataforma.OS = os;
      fundoDaCena = cena;
      preferenciaReduzirTransparencia = false;
      const camada = filhosLista(SuperficieVidro({ variante }))[0];
      const filhos = filhosLista(camada);
      ok(
        !filhos.some(n => n.type === 'TabBarBlur') &&
          achatarEstilo(camada.props.style).backgroundColor === vidro.baseBlocoNativo &&
          filhos.some(n => n.type === 'View' && filhosLista(n).length === 0 && n.props.onLayout),
        `${variante} ${os} (cena ${cena === null ? 'nula' : cena ? 'com alvo' : 'fora de foco'}): sem desfoque, petróleo e degradê`,
      );
    }
  }
}
for (const [tipo, css] of [['cartao', vidro.cartaoGradiente], ['heroi', vidro.heroGradiente], ['flutuante', vidro.flutuanteGradiente]]) {
  const stops = vidro[tipo + 'Paradas'].map(p => p.cor + ' ' + p.offset * 100 + '%');
  const angulo = tipo === 'heroi' ? vidro.heroiAngulo : vidro.cartaoAngulo;
  ok(css === 'linear-gradient(' + angulo + 'deg, ' + stops.join(', ') + ')', tipo + ': cores, ângulo e posições iguais no nativo e na web');
}
{
  const flutuanteIosReduzido = SuperficieVidro({ variante: 'flutuante', children: { type: 'Filho' } });
  const [camadaReduzida] = filhosLista(flutuanteIosReduzido);
  const estilo = achatarEstilo(camadaReduzida.props.style);
  ok(
    estilo.backgroundColor === '#0b2d35' && !filhosLista(camadaReduzida).some((n) => n.type === 'TabBarBlur'),
    'ios transparência reduzida: recua para #0b2d35 sólido e desmonta BlurView',
  );
}

console.log(`design-system-v2-fundacao: ${passou} checagens OK`);
