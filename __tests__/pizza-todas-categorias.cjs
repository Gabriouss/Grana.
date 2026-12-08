/* Pizza de Gastos por categoria (ordem de 08/12/2026): na Início e na aba
   Gráficos toda categoria com gasto no período vira fatia e linha de legenda,
   sem dobrar a cauda em "Outros". Roda o módulo real e confere as telas. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { carregar, root } = require('./_carregar-ts.cjs');

let grupos = 0;
const grupo = (nome, fn) => { fn(); grupos++; console.log('PizzaTodas OK', nome); };

const charts = carregar('lib/chart-colors.ts', { '@/lib/types': carregar('lib/types.ts'), '@/lib/sobra-lancamento': carregar('lib/sobra-lancamento.ts') });
const fatia = (name, value) => ({ name, value, color: 'cor original' });
const nove = [
  fatia('Moradia', 1850), fatia('Lazer', 1340), fatia('Alimentação', 1120.8), fatia('Outros', 640.4), fatia('Transporte', 402.1),
  fatia('Assinaturas', 178.6), fatia('Saúde', 95), fatia('Pet', 42.35), fatia('Educação', 12),
];

grupo('nove categorias viram nove fatias, sem "Outros" inventado', () => {
  const r = charts.prepararFatias(nove, charts.TODAS_AS_FATIAS);
  assert.equal(r.length, 9);
  assert.deepEqual([...r.map(f => f.name)].sort(), nove.map(f => f.name).sort());
  assert.equal(r.filter(f => f.name === 'Outros').length, 1);
  assert.equal(r.find(f => f.name === 'Outros').value, 640.4, '"Outros" real fica com o próprio valor, sem a cauda');
});

grupo('ordem decrescente e soma das fatias igual ao total', () => {
  const r = charts.prepararFatias(nove, charts.TODAS_AS_FATIAS);
  for (let i = 1; i < r.length; i++) assert.ok(r[i - 1].value >= r[i].value);
  const soma = r.reduce((s, f) => s + f.value, 0);
  const total = nove.reduce((s, f) => s + f.value, 0);
  assert.ok(Math.abs(soma - total) < 1e-9, `${soma} = ${total}`);
});

grupo('valor zero não vira fatia', () => {
  const r = charts.prepararFatias([...nove, fatia('Viagem', 0)], charts.TODAS_AS_FATIAS);
  assert.equal(r.length, 9);
});

grupo('toda fatia abre a própria categoria', () => {
  const r = charts.prepararFatias(nove, charts.TODAS_AS_FATIAS);
  for (const f of r) assert.equal(charts.categoriaDaFatia(f, nove, charts.TODAS_AS_FATIAS), f.name);
});

grupo('o teto antigo segue disponível para quem pedir', () => {
  const r = charts.prepararFatias(nove);
  assert.ok(r.length <= charts.MAX_FATIAS && r.length < nove.length);
});

grupo('Início e Gráficos passam TODAS_AS_FATIAS nos donuts', () => {
  const inicio = fs.readFileSync(path.join(root, 'app/(app)/index.tsx'), 'utf8');
  const graficos = fs.readFileSync(path.join(root, 'app/(app)/graficos.tsx'), 'utf8');
  const chamadas = (src) => [...src.matchAll(/(prepararFatias|categoriaDaFatia)\(/g)].length;
  const comTodas = (src) => [...src.matchAll(/(prepararFatias|categoriaDaFatia)\([\s\S]*?TODAS_AS_FATIAS\s*\)/g)].length;
  assert.ok(chamadas(inicio) >= 3 && comTodas(inicio) === chamadas(inicio), 'Início');
  assert.ok(chamadas(graficos) >= 3 && comTodas(graficos) === chamadas(graficos), 'Gráficos');
});

console.log(`PizzaTodas ${grupos}/6 grupos`);
