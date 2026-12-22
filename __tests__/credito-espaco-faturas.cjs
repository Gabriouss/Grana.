// node __tests__/credito-espaco-faturas.cjs
// Avalia os estilos e as props da lista real sem abrir sessão ou montar a tela.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

const arquivo = 'app/(app)/credito.tsx';
const tela = ts.createSourceFile(arquivo, fs.readFileSync(arquivo, 'utf8'), ts.ScriptTarget.Latest, true);
const props = {};
let folha;
function visitar(no) {
  if (ts.isVariableDeclaration(no) && no.name.getText() === 'styles') {
    const itens = no.initializer.arguments[0].properties.filter(p =>
      /^(cards|aposFaturas|invoicesDueBanner)/.test(p.name.text));
    folha = '{' + itens.map(p => p.getText()).join(',') + '}';
  }
  if (ts.isJsxSelfClosingElement(no) && no.tagName.getText() === 'FlatList' &&
      no.attributes.properties.some(p => p.name?.text === 'data' && p.initializer.expression.getText() === 'walletCards')) {
    for (const p of no.attributes.properties) {
      if (['style', 'contentContainerStyle'].includes(p.name?.text)) props[p.name.text] = p.initializer.expression.getText();
    }
  }
  ts.forEachChild(no, visitar);
}
visitar(tela);
const tema = ts.transpileModule(fs.readFileSync('lib/theme.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
for (const OS of ['web', 'android', 'ios']) {
  const Platform = { OS };
  const tokens = {};
  vm.runInNewContext(tema, { exports: tokens, require: () => ({ Platform }) });
  const styles = vm.runInNewContext('(' + folha + ')', { ...tokens, Platform, cardTokens: tokens.card });
  for (const gradeCartoes of OS === 'web' ? [true, false] : [false]) {
    for (const temFaturaFechada of [true, false]) {
      const contexto = { styles, gradeCartoes, temFaturaFechada };
      const ler = expr => Object.assign({}, ...[vm.runInNewContext(expr, contexto)].flat());
      const lista = ler(props.style);
      // A grade vertical aninhada é View. Só o carrossel aplica o contêiner interno.
      const interno = gradeCartoes ? {} : ler(props.contentContainerStyle);
      const topo = s => (s.paddingTop ?? s.paddingVertical ?? 0) + (s.marginTop ?? 0);
      const aviso = temFaturaFechada ? styles.invoicesDueBanner.marginBottom ?? 0 : 0;
      // Carrossel: 16 desde d9cd3a2a (cardsFaixa, ritmo de 16 entre os blocos no celular; eram 12).
      assert.equal(aviso + topo(lista) + topo(interno), temFaturaFechada ? 16 : gradeCartoes ? 0 : 16,
        JSON.stringify({ OS, gradeCartoes, temFaturaFechada }));
    }
  }
}
console.log('Crédito: 8 combinações de estilos passaram.');
