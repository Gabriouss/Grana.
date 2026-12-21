// Mantém a entrada da suíte que antes exercitava o arraste.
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
