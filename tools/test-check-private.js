const assert = require('assert');
const { findPrivate } = require('./check-private');

// Made up here from parts, so this file passes its own check. 130692544 is a published dummy number.
const n = ['130', '692', '544'];
let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log(`  [OK] ${name}`); };

test('a number with spaces or dashes is caught', () => {
  assert.strictEqual(findPrivate(`a\n"value": "${n.join(' ')}"`)[0].line, 2);
  assert.strictEqual(findPrivate(n.join('-')).length, 1);
});
test('a bare number is caught when the line says SIN', () => {
  assert.strictEqual(findPrivate(`SIN: ${n.join('')}`).length, 1);
  assert.strictEqual(findPrivate(`id: ${n.join('')}`).length, 0);
});
test('phone numbers, bad checksums and the test number pass', () => {
  for (const s of ['604-555-0123', '1-866-866-0800', '130 692 545', '046 454 286', '000 000 000']) assert.strictEqual(findPrivate(s).length, 0, s);
});
test('drawing coordinates pass', () => {
  assert.strictEqual(findPrivate(`M10 20L${n.join(' ')} 700`).length, 0);
  assert.strictEqual(findPrivate(`12 ${n.join(' ')}`).length, 0);
});
test('a saved form with an answer in it is caught, a blank one passes', () => {
  const form = (v) => JSON.stringify({ name: 'KeyPlayer' + 'Phone', id: '', label: '', value: v }, null, 2);
  assert.strictEqual(findPrivate(form('x')).length, 1);
  assert.strictEqual(findPrivate(form('')).length, 0);
});
test('the value is never printed', () => assert.ok(!JSON.stringify(findPrivate(n.join(' '))).includes(n[1])));
console.log(`${passed} passed`);
