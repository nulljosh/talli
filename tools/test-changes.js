// What changed: the right entries for the right person, and sums that match the figures they come from.
const assert = require('assert');
const { deriveChanges, CHANGES } = require('../src/programs/changes');
const { buildOpenData } = require('../src/programs/open-data');

const now = new Date('2026-12-22T20:00:00Z');
const ids = (o) => deriveChanges({ now, ...o }).items.map((c) => c.id);
const you = (id, o) => deriveChanges({ now, ...o }).items.find((c) => c.id === id)?.you;

assert.deepStrictEqual(ids({ kind: 'pwd' }), ['dental-2027', 'cdb-2026', 'cgeb-2026', 'crisis-2026', 'moving-2026', 'deposit-2026']);
assert.deepStrictEqual(ids({ kind: 'income' }), ['cgeb-2026', 'crisis-2026', 'moving-2026', 'deposit-2026'], 'no disability money on income assistance');
assert.ok(ids({ kind: 'income', children: 1 }).includes('ccb-2026'), 'child money only with children');
assert.ok(!ids({ kind: 'pwd', cdb: false }).includes('cdb-2026'), 'refused the CDB, so its increase is not theirs');

assert.match(you('cdb-2026', {}), /\$4\.20 more a month, or \$50\.40 a year/);
assert.match(you('ccb-2026', { children: 2 }), /\$13\.33 more a month for each child under 6 and \$11\.25/);

// The same figures as the rate tables
const { cdb, ccb } = buildOpenData().federal;
const what = (id) => CHANGES.find((c) => c.id === id).what;
assert.ok(what('cdb-2026').includes(`to $${cdb.maxMonthly.toFixed(2)} a month`));
assert.ok(what('ccb-2026').includes(ccb.maxPerYear.under6.toLocaleString('en-CA')) && what('ccb-2026').includes(ccb.maxPerYear.age6to17.toLocaleString('en-CA')));

// Dates run on Vancouver's clock, and an entry leaves after a year
const dental = (at) => deriveChanges({ now: new Date(at) }).items.find((c) => c.id === 'dental-2027');
assert.strictEqual(dental('2027-01-01T06:30:00Z').upcoming, true);
assert.strictEqual(dental('2027-01-01T08:30:00Z').upcoming, false);
assert.match(dental('2027-01-01T08:30:00Z').you, /new \$1,000/);
assert.ok(!deriveChanges({ now: new Date('2027-04-01T20:00:00Z') }).items.some((c) => c.id === 'crisis-2026'));

for (const c of CHANGES) {
  assert.match(c.link, /^https:\/\/(www2\.gov\.bc\.ca|www\.canada\.ca)\//, `${c.id} needs an official page`);
  assert.ok(c.look.length, `${c.id} needs words to look for`);
}
// The public page says the same things, and nothing on it goes stale by itself
const fs = require('fs'), path = require('path');
import('./make-pages.mjs').then(({ files }) => {
  for (const [f, body] of Object.entries(files)) assert.strictEqual(fs.readFileSync(path.join(__dirname, '../web', f), 'utf8'), body, `web/${f}: run node tools/make-pages.mjs`);
}).catch((e) => { console.error(e.message.slice(0, 300)); process.exit(1); });
console.log(`changes ok (${CHANGES.length})`);
