// Regular income assistance is not PWD: it has a report to file every month, no set rate and no CDB.
const assert = require('assert');
const { assistanceKind, hasPwd, deriveIncome, deriveYearReview, PROFILE_PROGRAMS } = require('../src/programs/profiles');

const income = { status: 'income' };

// Nobody is asked twice, and nobody is guessed about.
assert.strictEqual(assistanceKind({}), null);
assert.strictEqual(assistanceKind(null), null);
assert.strictEqual(assistanceKind({ status: 'applied' }), null);
assert.strictEqual(assistanceKind({ status: 'approved' }), 'pwd');
assert.strictEqual(assistanceKind(income), 'income');

// Older apps keep what they had until someone answers; an answer beats the server-wide default.
assert.strictEqual(hasPwd({}), true);
assert.strictEqual(hasPwd({ status: 'applied' }, true), true);
assert.strictEqual(hasPwd({ status: 'denied' }), false);
assert.strictEqual(hasPwd(income, true), false);

// PWD numbers do not move.
const pwd = deriveIncome({}, {});
assert.deepStrictEqual([pwd.kind, pwd.pwdMonthly, pwd.cdbMonthly, pwd.totalMonthly], ['pwd', 1483.5, 204.2, 1687.7]);
const { deriveHousehold } = require('../src/programs/household');
const { buildOpenData } = require('../src/programs/open-data');
assert.strictEqual(pwd.cdbMonthly, buildOpenData().federal.cdb.maxMonthly, 'the default is the federal maximum');
assert.strictEqual(pwd.pwdMonthly, deriveHousehold({ type: 'single', rent: 2000 }).expected, 'the default is the ministry table for one person');

// Income assistance shows what My Self Serve says, or nothing, never the PWD rate.
const paid = deriveIncome(income, {}, new Date(), null, 1060);
assert.deepStrictEqual([paid.kind, paid.pwdMonthly, paid.cdbMonthly, paid.totalMonthly], ['income', 1060, 0, 1060]);
assert.strictEqual(deriveIncome(income, {}).totalMonthly, 0);
assert.strictEqual(deriveIncome(income, { monthlyAmount: 200 }, new Date(), null, 1060).totalMonthly, 1260);

const review = deriveYearReview({ pwd: income, cdb: {}, portalPwd: 1060 }, new Date('2026-12-22T12:00:00'));
assert.ok(review.items.length > 0 && review.items.every((i) => i.what === 'Income assistance (estimate)'));

// The apps save the answer through the normal profile route.
assert.ok(PROFILE_PROGRAMS.find((p) => p.id === 'pwd').validStatuses.includes('income'));
assert.deepStrictEqual(require('../src/programs/finder').prefill({ pwd: income }).status, ['ia']);
console.log('assistance: all good');
