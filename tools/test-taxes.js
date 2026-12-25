// Tax time: slips, claims and unfiled years (src/programs/taxes.js).
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { deriveTaxes, estimateTax, FEDERAL, BC } = require('../src/programs/taxes');

let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); console.log(`  [OK] ${name}`); passed++; } catch (e) { console.log(`  [FAIL] ${name}: ${e.message}`); failed++; } };
const now = new Date('2027-03-01T20:00:00Z');
const why = (list, id) => list.find((x) => x.id === id).why;

test('the return is for last year, due April 30, by the date in BC', () => {
  const d = deriveTaxes({ now });
  assert.strictEqual(d.year, 2026);
  assert.strictEqual(d.due, '2027-04-30');
  assert.strictEqual(d.late, false);
  // 06:30 UTC on May 1 is still April 30 in BC, and on January 1 still last year.
  assert.strictEqual(deriveTaxes({ now: new Date('2027-05-01T06:30:00Z') }).late, false);
  assert.strictEqual(deriveTaxes({ now: new Date('2027-05-01T20:00:00Z') }).late, true);
  assert.strictEqual(deriveTaxes({ now: new Date('2027-01-01T06:30:00Z') }).year, 2025);
});

test('ten years back, each marked filed or not, and older ticks are kept', () => {
  const d = deriveTaxes({ filedYears: ['2026', 2024, '2010'], now });
  assert.strictEqual(d.years.length, 10);
  assert.strictEqual(d.years[9].year, '2017');
  assert.deepStrictEqual(d.years.filter((y) => y.filed).map((y) => y.year), ['2026', '2024']);
  assert.strictEqual(d.filed, true);
  assert.ok(d.filedYears.includes('2010'));
});

test('only what the person told Talli is stated as a fact', () => {
  const none = deriveTaxes({ now });
  for (const id of ['dtc', 'renters_credit', 'cwb', 'med_supplement', 'kids']) assert.ok(/^If /.test(why(none.claims, id)), id);
  const known = deriveTaxes({ dtc: true, rent: 900, children: 1, entries: [{ date: '2026-06-01', amount: 100.5 }, { date: '2027-01-02', amount: 999 }], now });
  for (const id of ['dtc', 'renters_credit', 'cwb', 'med_supplement', 'kids']) assert.ok(/^You /.test(why(known.claims, id)), id);
  assert.ok(why(known.slips, 't4').includes('$100.50'), 'only last year is counted');
});

test('every link is https', () => {
  const d = deriveTaxes({ now });
  for (const x of [...d.claims, ...d.fileWith, d.us]) assert.ok(/^https:\/\//.test(x.link), x.name);
});

// The lines are federal, BC, both, and both with the disability credit.
test('the BC estimate uses the brackets, credits and tax reduction for that year', () => {
  const amounts = (body, at = now) => estimateTax(body, at).lines.map((l) => l.amount);
  assert.deepStrictEqual(Object.keys(BC), Object.keys(FEDERAL), 'every year has both');
  // 2026: 5.6% of 30,000 less 13,216, less a reduction of 690 minus 3.56% of 4,430. The disability credit takes BC to zero.
  assert.deepStrictEqual(amounts({ pay: 30000 }), [1687, 408, 2095, 239]);
  // Past the first bracket the reduction is gone: 50,363 at 5.6% and 19,637 at 7.7%, less 13,216 (then 9,913) at 5.6%.
  assert.deepStrictEqual(amounts({ pay: 70000 }), [8033, 3592, 11625, 9622]);
  // All four brackets.
  assert.deepStrictEqual(amounts({ pay: 116000 }), [17463, 7568, 25031, 23028]);
  // 2025: 5.06% of 30,000 less 12,932, less a reduction of 562 minus 3.56% of 4,980.
  assert.deepStrictEqual(amounts({ pay: 30000 }, new Date('2026-03-01T20:00:00Z')), [1798, 479, 2277, 328]);
  assert.deepStrictEqual(amounts({ pay: 9000 }), [0, 0, 0, 0], 'never below zero');
  // CPP and EI count for BC too: 5.6% of 29,800 less 13,216, 990 and 500, less a reduction of 539.41.
  assert.deepStrictEqual(amounts({ pay: 30000, cpp: 1190, ei: 500 }), [1450, 306, 1756, 2]);
});

test('the federal estimate uses the brackets and credits for that year', () => {
  // Federal tax alone, without and with the disability credit. BC's share of the last line is taken back off.
  const bcWithCredit = { 70000: 3037 };
  const amounts = (body, at = now) => { const l = estimateTax(body, at).lines; return [l[0].amount, l[3].amount - (bcWithCredit[body.pay] || 0)]; };
  // 2026: 14% of 30,000 less 16,452 and 1,501, then less 10,341 for the disability credit.
  assert.deepStrictEqual(amounts({ pay: '$30,000', other: '' }), [1687, 239]);
  assert.deepStrictEqual(amounts({ pay: '30000,00' }), [1687, 239], 'a comma for cents');
  // No work credit on income that isn't pay.
  assert.deepStrictEqual(amounts({ pay: '', other: '30000' }), [1897, 449]);
  // Past the first bracket: 58,523 at 14% and 11,477 at 20.5%.
  assert.deepStrictEqual(amounts({ pay: 70000 }), [8033, 6585]);
  assert.deepStrictEqual(amounts({ pay: 30000 }, new Date('2026-03-01T20:00:00Z')), [1798, 328]);
  assert.deepStrictEqual(amounts({ pay: 9000 }), [0, 0], 'never below zero');
});

test('CPP and EI taken off pay lower the estimate', () => {
  // Of 1,190 CPP, 990 is a credit and 200 comes off income: 14% of 29,800 less 16,452, 1,501, 990 and 500 of EI.
  const d = estimateTax({ pay: 30000, cpp: '1,190', ei: '500' }, now);
  assert.deepStrictEqual([d.lines[0].amount, d.lines[3].amount], [1450, 2]);
  for (const body of [{ pay: 30000, cpp: 'abc' }, { pay: 30000, ei: -1 }, { pay: 30000, cpp: 30000 }, { other: 30000, ei: 500 }]) assert.strictEqual(estimateTax(body, now), null);
});

test('no estimate where Talli has no figures or no usable income', () => {
  for (const body of [undefined, {}, { pay: 'abc' }, { pay: -5, other: 100 }, { pay: 'Infinity' }]) assert.strictEqual(estimateTax(body, now), null);
  assert.deepStrictEqual(estimateTax({ pay: 200000 }, now).lines, []);
  const later = new Date('2090-03-01T20:00:00Z');
  assert.strictEqual(estimateTax({ pay: 30000 }, later), null);
  assert.strictEqual(deriveTaxes({ now: later }).canEstimate, false);
  assert.strictEqual(deriveTaxes({ now }).canEstimate, true);
});

// No check builds the Swift app, so read the fields its Codable model decodes and compare them with what the server sends.
test('the Swift model reads only fields /api/taxes sends', () => {
  const swift = fs.readFileSync(path.join(__dirname, '..', 'ios/Views/TaxesView.swift'), 'utf8');
  const fieldsOf = (name, indent, close) => {
    const m = swift.match(new RegExp(`struct ${name}: Codable, Sendable[^{]*\\{([\\s\\S]*?)\\n${close}\\}`));
    assert.ok(m, `struct ${name} in TaxesView.swift`);
    return [...m[1].matchAll(new RegExp(`^ {${indent}}let (\\w+):`, 'gm'))].map((x) => x[1]);
  };
  const sent = deriveTaxes({ now });
  const top = fieldsOf('TaxTime', 4, '');
  assert.ok(top.length > 0, 'TaxTime has fields');
  for (const k of top) assert.ok(k in sent, `TaxTime.${k} is not sent by /api/taxes`);
  const nested = { years: 'Year', slips: 'Slip', claims: 'Claim', fileWith: 'Place', us: 'Abroad' };
  for (const [key, name] of Object.entries(nested)) {
    const want = fieldsOf(name, 8, '    ');
    assert.ok(want.length > 0, `${name} has fields`);
    const sample = Array.isArray(sent[key]) ? sent[key][0] : sent[key];
    for (const k of want) assert.ok(k in sample, `${name}.${k} is not sent in ${key}`);
  }
});

// The pages need a Mac to build (the ios shots and mac shots workflows). Where there is a Swift compiler, check what it can without one.
const run = (cmd, args, input) => {
  const r = spawnSync(cmd, args, { input, encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr || String(r.error || r.signal));
  return r.stdout.trim();
};
if (spawnSync('swiftc', ['--version']).status !== 0) {
  console.log('  [SKIP] no Swift compiler here, so the Swift code was not compiled');
} else {
  test('the Swift files with the Taxes page have no syntax errors', () => {
    const files = ['ios/API/APIClient.swift', 'ios/Tests/TallyTests.swift', 'ios/Views/BenefitsView.swift', 'ios/Views/TaxesView.swift', 'macos/API/MacAPIClient.swift', 'macos/Views/MacBenefitsView.swift'];
    run('swiftc', ['-parse', ...files.map((f) => path.join(__dirname, '..', f))]);
  });

  test('the compiled Swift model reads what /api/taxes sends, and a tap keeps the other years', () => {
    const swift = fs.readFileSync(path.join(__dirname, '..', 'ios/Views/TaxesView.swift'), 'utf8');
    const [model, view] = swift.split('@MainActor\nstruct TaxesView');
    assert.ok(view, 'the model comes before the view');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'talli-taxes-'));
    try {
      const main = path.join(dir, 'main.swift'), bin = path.join(dir, 'taxes');
      fs.writeFileSync(main, `${model.replace('import SwiftUI', 'import Foundation')}
let d = try JSONDecoder().decode(TaxTime.self, from: FileHandle.standardInput.readDataToEndOfFile())
for y in d.years.prefix(3) { print(d.toggling(y).joined(separator: ",")) }
`);
      run('swiftc', [main, '-o', bin]);
      const out = run(bin, [], JSON.stringify(deriveTaxes({ filedYears: ['2010', '2024'], now })));
      assert.deepStrictEqual(out.split('\n'), ['2010,2024,2026', '2010,2024,2025', '2010']);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
}

console.log(`\ntaxes:${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
