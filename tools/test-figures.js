// Every figure in the benefit finder has a source, and the matching in tools/check-figures.mjs can't be fooled.
//   node tools/test-figures.js
const assert = require('node:assert');
const { PROGRAMS, VERIFIED, findBenefits } = require('../src/programs/finder');
const known = require('../data/figures.json');
const checked = require('../data/checked.json');

(async () => {
  const { figuresIn, says, textOf, plan } = await import('./check-figures.mjs');

  assert.ok(says('the maximum is $204.20 a month', '$204.20'));
  assert.ok(says('up to $1,000 over two years', '$1,000') && says('$500.00', '$500') && says('costs $ 60', '$60'));
  assert.ok(!says('up to $500 a year', '$50') && !says('$50.25', '$50') && !says('$1,500', '$500') && !says('room 60', '$60'));
  assert.ok(says('a 25% discount', '25%') && says('will be 14 per cent', '14%') && !says('14.5% in 2025', '5%') && !says('page 25', '25%'));
  assert.strictEqual(textOf('<script>$9</script><p>$1,<b>0</b>&nbsp;x</p>').trim(), '$1, 0 x');

  for (const p of PROGRAMS) {
    const figures = figuresIn(p);
    for (const f of Object.keys(known[p.id] || {})) assert.ok(figures.includes(f), `${p.id}: data/figures.json lists ${f}, which the finder no longer says`);
    for (const f of plan(p, known[p.id])) assert.match(f.page, /^https:\/\//, `${p.id}: ${f.figure} has no page`);
    assert.match(checked[p.id] || '', /^\d{4}-\d\d-\d\d$/, `${p.id} was never checked: run npm run check-figures`);
  }
  for (const id of Object.keys(checked)) assert.ok(PROGRAMS.some((p) => p.id === id), `data/checked.json lists ${id}, which is gone`);
  assert.strictEqual(VERIFIED, Object.values(checked).sort()[0], 'the page shows the oldest check, never the newest');

  const said = PROGRAMS.find((p) => p.id === 'hatc');
  assert.ok(said.value.includes('$2,800') && said.why.includes('14%'), 'the federal credit rate is 14% from 2026');
  const { results } = findBenefits({ status: ['pwd'], age: ['19to49'], dtc: ['yes'], rdsp: ['yes'], housing: ['rent'], kids: ['no'], work: ['never'], vehicle: ['no'], taxes: ['yes'], needs: [] });
  assert.ok(results.length && results.every((r) => r.checked === checked[r.id]));
  console.log(`  [OK] ${PROGRAMS.length} programs, every figure has a source and a day it was checked`);
})().catch((e) => { console.error('  [FAIL] ' + e.message); process.exit(1); });
