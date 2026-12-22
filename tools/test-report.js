// The monthly report filled in from the money log (src/programs/report.js).
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { deriveReport } = require('../src/programs/report');

let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); console.log(`  [OK] ${name}`); passed++; } catch (e) { console.log(`  [FAIL] ${name}: ${e.message}`); failed++; } };
const at = (s) => new Date(s);
const entries = [
  { date: '2026-11-30', amount: 100 }, { date: '2026-12-01', amount: 200.1 }, { date: '2026-12-31', amount: 0.2, note: 'tips' },
  { date: '2027-01-02', amount: 999 }, { date: '2025-12-15', amount: 5000 },
];

test('the report covers the whole month before, across a new year', () => {
  const r = deriveReport({ kind: 'income', entries, now: at('2027-01-03T20:00:00Z') });
  assert.strictEqual(r.covers, '2026-12');
  assert.strictEqual(r.coversName, 'December');
  assert.strictEqual(r.due, '2027-01-05');
  assert.strictEqual(r.total, 200.3);
  assert.strictEqual(r.earned.length, 2);
  assert.strictEqual(r.open, true);
});

test('the month is the one in BC, not in London', () => {
  // 06:30 UTC on January 1 is still December 31 in BC.
  const r = deriveReport({ kind: 'income', entries, now: at('2027-01-01T06:30:00Z') });
  assert.strictEqual(r.month, '2026-12');
  assert.strictEqual(r.open, false);
});

test('income assistance reports even with nothing earned', () => {
  const r = deriveReport({ kind: 'income', now: at('2026-12-02T20:00:00Z') });
  assert.strictEqual(r.needed, true);
  assert.strictEqual(r.lines[0].amount, 0);
});

test('PWD reports a month with earnings, and only then is asked to', () => {
  const now = at('2027-01-03T20:00:00Z');
  assert.strictEqual(deriveReport({ kind: 'pwd', entries, now }).open, true);
  const none = deriveReport({ kind: 'pwd', entries: [{ date: '2027-01-02', amount: 50 }], now });
  assert.strictEqual(none.needed, false);
  assert.strictEqual(none.open, false);
  assert.ok(/new money/.test(none.why) && /rent/.test(none.why), 'still says what else must be reported');
});

test('next month is known ahead, so reminders can be set', () => {
  const now = at('2026-12-20T20:00:00Z');
  assert.strictEqual(deriveReport({ kind: 'pwd', entries: [{ date: '2026-12-10', amount: 50 }], now }).next, true);
  assert.strictEqual(deriveReport({ kind: 'pwd', entries: [{ date: '2026-11-10', amount: 50 }], now }).next, false);
  assert.strictEqual(deriveReport({ kind: 'income', now }).next, true);
});

test('filed, late or unanswered: nobody is chased', () => {
  assert.strictEqual(deriveReport({ kind: 'pwd', entries, reportMonths: { '2027-01': 'x' }, now: at('2027-01-03T20:00:00Z') }).open, false);
  assert.strictEqual(deriveReport({ kind: 'pwd', entries, now: at('2027-01-06T20:00:00Z') }).open, false);
  assert.strictEqual(deriveReport({ entries, now: at('2027-01-03T20:00:00Z') }).needed, false);
});

test('every line is named exactly as on the form', () => {
  const form = fs.readFileSync(path.join(__dirname, '../data/monthly-reports-discovery/form-structure.json'), 'utf8');
  for (const l of deriveReport({ kind: 'income' }).lines) assert.ok(form.includes(`${l.label}:`), l.label);
});

console.log(`\nreport: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
