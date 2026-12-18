import assert from 'node:assert/strict';
import { formatBRL, formatBRLSaldo, formatBRLSubtraido } from '../lib/format';

assert.equal(formatBRL(0), 'R$0,00');
assert.equal(formatBRL(7050, '+'), '+\u00a0R$7.050,00');
assert.equal(formatBRLSaldo(-482.1), '\u2212\u00a0R$482,10');
assert.equal(formatBRLSubtraido(0), 'R$0,00');
assert.equal(formatBRLSubtraido(0.01), '\u2212\u00a0R$0,01');
assert.equal(formatBRL(1234567890.99), 'R$1.234.567.890,99');
