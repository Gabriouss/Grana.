// Igualdade das recargas de foco (21/12/2026): só devolve o valor anterior quando nada mudou.
const assert = require('node:assert/strict');
const { carregar } = require('./_carregar-ts.cjs');
const { mesmoValor, manterSeIgual } = carregar('lib/mesmo-valor.ts');
let checks = 0;
const ok = (v, nome) => { assert.ok(v, nome); checks++; };
const linha = (id, amount) => ({ id, amount, tags: ['a'], meta: { dia: '2026-12-21' } });
ok(mesmoValor([linha('1', 10)], [linha('1', 10)]), 'listas iguais campo a campo');
ok(!mesmoValor([linha('1', 10)], [linha('1', 11)]), 'um valor diferente');
ok(!mesmoValor([linha('1', 10)], [linha('1', 10), linha('2', 1)]), 'tamanho diferente');
ok(!mesmoValor({ a: 1 }, { a: 1, b: undefined }), 'campo a mais conta');
ok(!mesmoValor({ a: null }, { a: undefined }), 'null e undefined são diferentes');
ok(mesmoValor({ a: 1, quando: 'x' }, { a: 1, quando: 'y' }, ['quando']), 'campo ignorado');
ok(!mesmoValor({ a: 1, quando: 'x' }, { a: 2, quando: 'y' }, ['quando']), 'ignorar um campo não esconde os outros');
ok(mesmoValor(new Set(['a', 'b']), new Set(['b', 'a'])) && !mesmoValor(new Set(['a']), new Set(['b'])), 'conjuntos');
ok(!mesmoValor(new Set(['a']), new Set(['a', 'b'])), 'conjunto maior');
ok(mesmoValor(new Map([['a', { v: 1 }]]), new Map([['a', { v: 1 }]])) && !mesmoValor(new Map([['a', 1]]), new Map([['a', 2]])), 'mapas');
ok(mesmoValor(new Date(5), new Date(5)) && !mesmoValor(new Date(5), new Date(6)), 'datas');
class Coisa { constructor(v) { this.v = v; } }
ok(!mesmoValor(new Coisa(1), new Coisa(1)), 'instância de classe nunca é tratada como igual');
ok(!mesmoValor([], {}) && !mesmoValor(0, '0') && mesmoValor(NaN, NaN), 'tipos diferentes e NaN');
const antes = [linha('1', 10)];
ok(manterSeIgual([linha('1', 10)])(antes) === antes, 'mesmo dado: devolve a referência anterior');
const novo = [linha('1', 12)];
ok(manterSeIgual(novo)(antes) === novo, 'dado mudou: devolve o novo');
console.log(`mesmo-valor: ${checks} verificações passaram`);
