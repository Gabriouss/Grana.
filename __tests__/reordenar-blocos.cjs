// Personalizar Início: regras puras do arraste no celular, modelos fixos no computador e depósito.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const ts = require('typescript');
const vm = require('node:vm');

const ler = arquivo => fs.readFileSync(arquivo, 'utf8');
const tela = ler('app/(app)/index.tsx');
const seletor = ler('components/HomeCustomizerModal.tsx');
const carrossel = ler('components/GoalsCarousel.tsx');
const grade = ler('components/WidgetGrid.tsx');
assert.doesNotMatch(seletor + grade + tela + carrossel, /ESPACO_ALCA|onReordenar|reordenar-blocos/);
assert.doesNotMatch(seletor + grade, /PanResponder|ToggleSwitch|Alca/);
assert.match(seletor, /FAIXAS\[key\]\.map/);
assert.match(seletor, /Tentar novamente/);
assert.match(tela, /<GoalDepositModal/);
assert.doesNotMatch(carrossel, /GoalDepositModal|widgetGoalId/);

// Regras puras do arraste (lib/reordenar-blocos.ts), no módulo real.
const saida = {};
vm.runInNewContext(ts.transpileModule(ler('lib/reordenar-blocos.ts'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports: saida, console });
const { trocarPosicoes, blocoSobOsDedos, passoDeRolagem } = saida;

// Troca: só os dois índices mudam (não "tira e insere").
const lista = ['a', 'b', 'c', 'd', 'e'].map((key) => ({ key, visible: true }));
const trocada = trocarPosicoes(lista, 'a', 'd');
assert.deepStrictEqual(trocada.map((i) => i.key), ['d', 'b', 'c', 'a', 'e']);
assert.deepStrictEqual(lista.map((i) => i.key), ['a', 'b', 'c', 'd', 'e'], 'não altera a lista original');
assert.strictEqual(trocarPosicoes(lista, 'b', 'b'), lista, 'mesma chave: nada muda');
assert.strictEqual(trocarPosicoes(lista, 'a', 'zzz'), lista, 'chave inexistente: nada muda');
// Primeiro com último, o caso da rolagem automática.
assert.deepStrictEqual([...trocarPosicoes(lista, 'e', 'a')].map((i) => i.key), ['e', 'b', 'c', 'd', 'a']);

// Cartão sob o dedo: alturas diferentes, frestas entre eles, lista rolada.
// y é medido a partir do topo da parte visível da lista (altura 400 aqui).
const areas = [
  { chave: 'a', topo: 0, altura: 100 },
  { chave: 'b', topo: 108, altura: 160 },
  { chave: 'c', topo: 276, altura: 100 },
];
const visivel = 400;
assert.strictEqual(blocoSobOsDedos(areas, 50, 0, visivel), 'a');
assert.strictEqual(blocoSobOsDedos(areas, 104, 0, visivel), null, 'fresta entre cartões');
assert.strictEqual(blocoSobOsDedos(areas, 200, 0, visivel), 'b');
// Rolando 150 px, o mesmo ponto da tela cai em outro cartão.
assert.strictEqual(blocoSobOsDedos(areas, 200, 150, visivel), 'c');
// Dedo fora da parte visível (cabeçalho acima, "Concluir" abaixo): nunca troca
// com um cartão escondido, mesmo que haja um cartão naquela posição do conteúdo.
assert.strictEqual(blocoSobOsDedos(areas, -10, 150, visivel), null, 'acima da lista');
assert.strictEqual(blocoSobOsDedos(areas, -1, 0, visivel), null);
assert.strictEqual(blocoSobOsDedos(areas, visivel + 20, 0, 350), null, 'abaixo da lista, com cartão c escondido');
assert.strictEqual(blocoSobOsDedos(areas, 330, 0, 300), null, 'fora da altura visível');

// Rolagem automática: zero no meio, sobe/desce perto das bordas, mais forte quanto mais perto.
const borda = 48, max = 14, alt = 800;
assert.strictEqual(passoDeRolagem(500 + 400, 500, alt, borda, max), 0);
assert.ok(passoDeRolagem(500 + 10, 500, alt, borda, max) < 0, 'perto de cima sobe');
assert.ok(passoDeRolagem(500 + alt - 10, 500, alt, borda, max) > 0, 'perto de baixo desce');
assert.ok(Math.abs(passoDeRolagem(500 + 2, 500, alt, borda, max)) > Math.abs(passoDeRolagem(500 + 40, 500, alt, borda, max)));
assert.strictEqual(passoDeRolagem(500 - 30, 500, alt, borda, max), -max, 'fora da lista, no máximo');

// Executa os efeitos reais de entrada e consumo sem montar o carrossel.
const ast = ts.createSourceFile('index.tsx', tela, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const efeitos = [];
function visitar(no) {
  /* 21/12/2026: o consumo do atalho virou `useFocusEffect(useCallback(fn))`
     para a Início não desenhar de novo a cada troca de aba; vale o mesmo fn. */
  const nome = ts.isCallExpression(no) ? no.expression.getText(ast) : '';
  if (nome === 'useEffect' || nome === 'useFocusEffect') {
    const arg = no.arguments[0];
    const fn = (nome === 'useFocusEffect' && ts.isCallExpression(arg) ? arg.arguments[0] : arg).getText(ast);
    if (fn.includes('setWidgetGoalId(')) efeitos.push(fn);
  }
  ts.forEachChild(no, visitar);
}
visitar(ast);
assert.equal(efeitos.length, 2);
const alvo = { id: 'meta' };
const contexto = {
  params: { acao: 'deposit-goal', goalId: alvo.id },
  inicioEmFoco: true, carregandoFontesLivre: true, goals: [],
  ligado: () => true, router: { replace() {} },
  setWidgetGoalId(id) { contexto.widgetGoalId = id; },
  /* 21/12/2026: a janela de depósito passou a guardar o próprio estado; a
     Início só a abre por `abrirDeposito`. */
  abrirDeposito(goal) { contexto.aberto = goal; },
  Alert: { alert() { contexto.avisou = true; } },
};
const executar = trecho => vm.runInNewContext('(' + trecho + ')()', contexto);
const abrir = () => executar(efeitos.find(fn => fn.includes('abrirDeposito(')));
executar(efeitos.find(fn => fn.includes('params.acao')));
abrir();
assert.equal(contexto.widgetGoalId, alvo.id, 'aguarda o carregamento');
contexto.goals = [{ id: 'outra' }, alvo];
contexto.carregandoFontesLivre = false;
abrir();
assert.equal(contexto.aberto, alvo);
assert.equal(contexto.widgetGoalId, null);
contexto.aberto = null;
contexto.widgetGoalId = 'removida';
abrir();
assert.equal(contexto.aberto, null);
assert.equal(contexto.avisou, true);
assert.equal(contexto.widgetGoalId, null);
console.log('OK modelos fixos e depósito sem carrossel, inclusive meta removida');
