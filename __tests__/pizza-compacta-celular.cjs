/* Card "Gastos por categoria" compacto no celular (Gabriel no Expo Go,
   14/12/2026): rosca maior centralizada sem rótulos por fora, legenda em duas
   colunas só com nome e %, valor em R$ no título ao tocar. A web larga
   mantém a legenda vertical. Confere o componente e a tela pelo código-fonte
   e a divisão das colunas rodando a mesma expressão da tela. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { root, carregar } = require('./_carregar-ts.cjs');

let grupos = 0;
const grupo = (nome, fn) => { fn(); grupos++; console.log('PizzaCompacta OK', nome); };

const pie = fs.readFileSync(path.join(root, 'components/PieChart.tsx'), 'utf8');
const inicio = fs.readFileSync(path.join(root, 'app/(app)/index.tsx'), 'utf8');

const ramoCelular = (() => {
  const ini = inicio.indexOf('style={styles.pieCompacta}');
  const fim = inicio.indexOf('orcamento: () => (', ini);
  assert.ok(ini > 0 && fim > ini, 'ramo do celular achado');
  return inicio.slice(ini, fim);
})();
const ramoLargo = (() => {
  const ini = inicio.indexOf('<View style={styles.pieLadoALado}>');
  return inicio.slice(ini, inicio.indexOf('style={styles.pieCompacta}'));
})();

grupo('PieChart: sem rótulos, o viewBox fecha no anel e nenhum texto entra', () => {
  assert.match(pie, /rotulos\s*=\s*true/, 'padrão continua com rótulos (Gráficos e web larga)');
  assert.match(pie, /viewBox=\{rotulos \? VIEW_BOX : VIEW_BOX_JUSTO\}/);
  const [x, y, w, h] = pie.match(/VIEW_BOX_JUSTO = '([\d. ]+)'/)[1].split(' ').map(Number);
  const outerR = Number(pie.match(/outerR = (\d+)/)[1]);
  const explode = Number(pie.match(/EXPLODE = (\d+)/)[1]);
  assert.ok(x <= 50 - outerR - explode && x + w >= 50 + outerR + explode, 'anel inteiro cabe na largura');
  assert.ok(y <= 50 - outerR - explode && y + h >= 50 + outerR + explode, 'anel inteiro cabe na altura');
  assert.ok(x > -24 + 10, 'sem a margem de 24 dos rótulos');
  assert.match(pie, /const cabe =\s*rotulos &&/);
});

grupo('PieChart: destaque preserva as outras fatias e o toque devolve o nome', () => {
  assert.match(pie, /opacity=\{destaque && destaque !== seg\.name \? OPACIDADE_FORA_DE_FOCO : 1\}/);
  assert.match(pie, /onPress: \(\) => onPressFatia\(seg\.name\)/);
  assert.match(pie, /innerR = rotulos \? 22 : 26/);
  const intervalo = pie.slice(pie.indexOf('const gap = rotulos'), pie.indexOf('const mid = (start + end)'));
  const arco = new Function('span', 'rotulos', 'GAP_DEG', 'angle', intervalo + '\nreturn end - start;');
  for (const span of [0.01, 1, 2.4, 180, 360]) {
    const largura = arco(span, false, 2.4, 0);
    assert.ok(largura > 0 && largura <= span, 'a separação não consome a fatia');
    assert.ok(Math.abs(arco(span, true, 2.4, 0) - Math.max(0, span - 2.4)) < 1e-9);
  }
});

grupo('celular: rosca sem rótulos com foco e legenda só com nome e %', () => {
  assert.match(ramoCelular, /rotulos=\{false\} percentuais=\{percentuais\} destaque=\{fatiaFocada\?\.name \?\? null\} onPressFatia=\{alternarFoco\}/);
  assert.match(ramoCelular, /onPress=\{\(\) => alternarFoco\(seg\.name\)\}/);
  assert.match(ramoCelular, /i \* metadeLegenda \+ j/);
  assert.doesNotMatch(ramoCelular, /formatMoney|formatBRL/);
  /* Pedido do Gabriel (21/12/2026): nome longo termina em "..." e não encosta
     no %. Só o nome corta; o % nunca. */
  assert.match(ramoCelular, /styles\.legendaDuplaNome, textoLegenda\]\} numberOfLines=\{1\} ellipsizeMode="tail"/);
  assert.doesNotMatch(ramoCelular, /styles\.legendaDuplaPct, textoLegenda\]\} numberOfLines/);
  assert.match(inicio, /legendaDuplaLinha: .*columnGap: spacing\.sm/);
  assert.match(inicio, /legendaDuplaNome: .*flex: 1, minWidth: 0/);
  assert.match(inicio, /legendaDuplaPct: .*flexShrink: 0.*tabular-nums/);
  assert.match(ramoCelular, /ativa && styles\.legendaDuplaAtiva/);
  assert.match(inicio, /legendaDuplaCelula: .*radius\.pill/);
  assert.match(ramoCelular, /onResponderRelease=\{\(\) => setFatiaEmFoco\(null\)\}/, 'tocar fora solta o foco');
  assert.doesNotMatch(ramoCelular, /<AppPressable[^>]*style=\{styles\.pieCompacta\}/, 'sem <button> por fora dos botões na web');
});

grupo('rosca central acima da legenda de largura cheia, nome e percentual na legenda da escala', () => {
  assert.match(inicio, /pieCompacta: .*flexDirection: 'column'.*alignItems: 'center'/);
  assert.match(ramoCelular, /<PieChart .*size=\{tamanhoRosca\}[\s\S]+<View style=\{\[?styles\.legendaDupla\b/);
  assert.match(inicio, /legendaDupla: .*alignSelf: 'stretch'.*flexDirection: 'row'/);
  assert.match(inicio, /legendaDuplaColuna: .*flex: 1/);
  const tamanho = new Function('larguraJanela', 'return ' + inicio.match(/const tamanhoRosca = ([^;]+);/)[1]);
  const fonte = new Function('larguraJanela', 'type', 'return ' + inicio.match(/const fonteLegenda = ([^;]+);/)[1]);
  assert.ok(tamanho(390) >= 140 && tamanho(390) <= 168);
  assert.ok(tamanho(360) < tamanho(390) && tamanho(360) >= 130);
  for (const largura of [360, 390]) {
    /* Escala única de 5 tamanhos (15/12/2026): a legenda fica em 12, o menor
       degrau, e o nome cabe em uma linha pelo recuo `fio` da célula. */
    const px = fonte(largura, { legenda: 12, micro: 12 });
    assert.equal(px, 12);
  }
  assert.match(ramoCelular, /styles\.legendaDuplaNome, textoLegenda/);
  assert.match(ramoCelular, /styles\.legendaDuplaPct, textoLegenda/);
});

grupo('valor com R$ colado, foco só fora da web larga', () => {
  assert.ok(inicio.includes("const valorCategoria = fatiaFocada?.value ?? totalPie"));
  assert.match(inicio, /if \(categoriaFocada\) abrirCategoria\(categoriaFocada\)/);
  assert.match(inicio, /atual === nome \? null : nome/);
  assert.ok(inicio.includes("R$' + formatMoney(valorCategoria)"));
  assert.match(inicio, /<PrivacyValue style=\{fatiaFocada[\s\S]*?formatMoney\(valorCategoria\)[\s\S]*?<\/PrivacyValue>/);
  assert.match(inicio, /const fatiaFocada = !blocosEmCard && fatiaEmFoco/);
  assert.match(inicio, /useEffect\(\(\) => \{ setFatiaEmFoco\(null\); \}, \[selectedYear, selectedMonth, visaoCategoria\]\)/);
  assert.match(inicio, /setFatiaEmFoco\(atual => \(atual === nome \? null : nome\)\)/, 'tocar de novo volta ao total');
});

grupo('colunas: todas as categorias, ordem mantida, duas colunas quando há mais de uma categoria', () => {
  const expr = inicio.match(/const colunasLegenda = ([^;]+);/)[1];
  const dividir = new Function('pieData', 'metadeLegenda', `return ${expr};`);
  for (const n of [1, 3, 4, 7, 11, 14]) {
    const pieData = Array.from({ length: n }, (_, i) => ({ name: `C${i}`, value: n - i }));
    const cols = dividir(pieData, Math.ceil(n / 2));
    assert.equal(cols.length, n <= 1 ? 1 : 2, `${n} categorias`);
    assert.deepEqual(cols.flat().map(s => s.name), pieData.map(s => s.name), 'sem "Outros", sem "Ver todas"');
    assert.ok(cols[0].length >= (cols[1] || []).length);
  }
});

grupo('web larga intacta e estilos só Light/Regular', () => {
  assert.match(ramoLargo, /<PieChart data=\{pieData\} size=\{larguraJanela >= ROSCA_AMPLA_DESDE \? ROSCA_WEB_LARGA_AMPLA : ROSCA_WEB_LARGA\} \/>/);
  assert.match(ramoLargo, /abrirCategoria\(categoria\)/);
  const estilos = inicio.slice(inicio.indexOf('  pieCompacta: {'), inicio.indexOf('  categoryLeft: {'));
  assert.ok(estilos.length > 100);
  assert.doesNotMatch(estilos, /fontWeight/);
  for (const f of estilos.match(/fontFamily: fonts\.\w+/g)) assert.match(f, /fonts\.(regular|light)$/);
  assert.doesNotMatch(inicio, /styles\.pieLista|styles\.pieWrap/, 'lista antiga removida');
});

grupo('percentuais inteiros somam 100 sem alterar os valores', () => {
  const { percentuaisDaLegenda } = carregar('lib/chart-colors.ts', {
    '@/lib/types': carregar('lib/types.ts'),
    '@/lib/sobra-lancamento': carregar('lib/sobra-lancamento.ts'),
  });
  for (const valores of [[], [0], [8], [1, 1, 1], [4, 4, 7, 3, 5, 3, 1], Array(11).fill(0.01)]) {
    const total = valores.reduce((a, b) => a + b, 0);
    const fatias = valores.map(value => Object.freeze({ value }));
    const pcts = percentuaisDaLegenda(fatias, total);
    assert.equal(pcts.reduce((a, b) => a + b, 0), total ? 100 : 0);
    pcts.forEach((pct, i) => assert.ok(Number.isInteger(pct) && (!total || Math.abs(pct - valores[i] * 100 / total) < 1)));
  }
});

console.log(`PizzaCompacta ${grupos}/8 grupos`);
