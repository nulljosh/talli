const assert = require('assert');
const { CHEQUE_ISSUE_DATES, nextPaymentDate } = require('../src/pay-dates');

let passed = 0;
const t = (name, fn) => { fn(); console.log(`  [OK] ${name}`); passed++; };

// The BC schedule is published, not computed -- these are transcription checks.
t('every issue date is a Wednesday (invariant of the BC schedule)', () => {
  for (const d of CHEQUE_ISSUE_DATES) {
    const [y, m, day] = d.split('-').map(Number);
    assert.strictEqual(new Date(y, m - 1, day).getDay(), 3, `${d} is not a Wednesday`);
  }
});

t('schedule is sorted and has one date per month of the year', () => {
  assert.deepStrictEqual([...CHEQUE_ISSUE_DATES].sort(), CHEQUE_ISSUE_DATES);
  assert.strictEqual(new Set(CHEQUE_ISSUE_DATES.map((d) => d.slice(0, 7))).size, CHEQUE_ISSUE_DATES.length);
});

t('picks the next issue date on or after today', () => {
  assert.strictEqual(nextPaymentDate(new Date(2026, 7, 10)), '2026-08-26');
});

t('an issue date counts as still upcoming on the day itself', () => {
  assert.strictEqual(nextPaymentDate(new Date(2026, 7, 26)), '2026-08-26');
});

t('rolls to the next scheduled date the day after an issue date', () => {
  assert.strictEqual(nextPaymentDate(new Date(2026, 7, 27)), '2026-09-23');
});

t('returns null past the end of the published schedule, never a guessed date', () => {
  assert.strictEqual(nextPaymentDate(new Date(2027, 11, 23)), null);
  assert.strictEqual(nextPaymentDate(new Date(2028, 2, 1)), null);
});

t('signals exhaustion so the operator knows to refresh the schedule', () => {
  let warned = 0;
  nextPaymentDate(new Date(2028, 2, 1), () => { warned++; });
  nextPaymentDate(new Date(2026, 7, 10), () => { warned++; });
  assert.strictEqual(warned, 1);
});

t('year totals count the published paydays, not 12 x monthly', () => {
  const { deriveIncome } = require('../src/programs/profiles');
  const inc = deriveIncome({ monthlyAmount: 1000 }, { monthlyAmount: 100 }, new Date(2026, 9, 2));
  assert.strictEqual(inc.yearTotal, 1100 * 12);
  assert.strictEqual(inc.paymentsLeft, 3); // Oct 21, Nov 18, Dec 16
  assert.strictEqual(inc.yearRemaining, 1100 * 3);
});

t('GST credit adds on CRA dates when recorded', () => {
  const { deriveIncome } = require('../src/programs/profiles');
  const inc = deriveIncome({ monthlyAmount: 1000 }, { monthlyAmount: 100 }, new Date(2026, 9, 2), { quarterlyAmount: 174.5 });
  assert.strictEqual(inc.yearCredits, 174.5 * 4);
  assert.strictEqual(inc.yearTotal, 1100 * 12 + 174.5 * 4);
  assert.strictEqual(inc.yearRemaining, 1100 * 3 + 174.5); // Oct 5 credit still ahead
});

t('recorded GST schedule wins, with its own amounts', () => {
  const { deriveIncome } = require('../src/programs/profiles');
  const cgeb = { quarterlyAmount: 112.03, paymentSchedule: [
    { date: '2026-07-03', amount: 112.03 }, { date: '2026-10-05', amount: 112.03 }, { date: '2027-01-05', amount: 112.03 }] };
  const inc = deriveIncome({ monthlyAmount: 1000 }, { monthlyAmount: 100 }, new Date(2026, 9, 2), cgeb);
  assert.strictEqual(inc.yearCredits, 224.06);
  assert.strictEqual(inc.yearRemaining, 1100 * 3 + 112.03);
});

t('portal amount beats the default rate, not a recorded one', () => {
  const { deriveIncome, DEFAULT_MONTHLY_RATES } = require('../src/programs/profiles');
  const now = new Date(2026, 9, 2);
  assert.strictEqual(deriveIncome({}, {}, now, null, 1535.5).pwdMonthly, 1535.5);
  assert.strictEqual(deriveIncome({ monthlyAmount: 1000 }, {}, now, null, 1535.5).pwdMonthly, 1000);
  assert.strictEqual(deriveIncome({}, {}, now, null, null).pwdMonthly, DEFAULT_MONTHLY_RATES.pwd);
});

t('the cheque reads with cents or none, never one decimal', () => {
  const { moneyText } = require('../src/programs/profiles');
  assert.strictEqual(moneyText(1735.5), '$1,735.50');
  assert.strictEqual(moneyText(1260), '$1,260');
});

t('earnings exemption: this year only, flags going over', () => {
  const { deriveEarnings } = require('../src/programs/profiles');
  const e = deriveEarnings({ entries: [{ date: '2026-03-01', amount: 1000 }, { date: '2025-12-30', amount: 9999 }] }, new Date(2026, 9, 2));
  assert.deepStrictEqual(e, { year: 2026, earned: 1000, exemption: 16200, left: 15200, over: 0 });
  assert.strictEqual(deriveEarnings({ entries: [{ date: '2026-05-01', amount: 17000 }] }, new Date(2026, 9, 2)).over, 800);
  assert.strictEqual(deriveEarnings(null, new Date(2031, 0, 1)).exemption, null);
  // January, before BC posts the new limit: last year's still counts, and Talli says it is last year's.
  assert.deepStrictEqual(deriveEarnings(null, new Date(2027, 0, 1)), { year: 2027, earned: 0, exemption: 16200, assumed: true, left: 16200, over: 0 });
});

t('assets: RDSP excluded, flags over', () => {
  const { deriveAssets } = require('../src/programs/profiles');
  const a = deriveAssets({ accounts: [{ name: 'Chequings', balance: 50000, exempt: false }, { name: 'RDSP', balance: 75000, exempt: true }] });
  assert.deepStrictEqual(a, { counted: 50000, exempt: 75000, limit: 100000, left: 50000, over: false });
  assert.strictEqual(deriveAssets({ accounts: [{ name: 'Savings', balance: 110000, exempt: false }] }).over, true);
  assert.deepStrictEqual(deriveAssets(null), { counted: 0, exempt: 0, limit: 100000, left: 100000, over: false });
});

t('year review: January looks back at the full last year', () => {
  const { deriveYearReview } = require('../src/programs/profiles');
  const r = deriveYearReview({ pwd: { monthlyAmount: 1000 }, cdb: { monthlyAmount: 100 }, cgeb: { quarterlyAmount: 50 },
    earnings: { entries: [{ date: '2026-03-01', amount: 400 }, { date: '2027-01-02', amount: 99 }] } }, new Date(2027, 0, 10));
  assert.strictEqual(r.year, 2026);
  assert.strictEqual(r.complete, true);
  assert.deepStrictEqual(r.totals, { benefits: 1100 * 12, credits: 200, earnings: 400, expenses: 0, all: 1100 * 12 + 600 });
  assert.strictEqual(r.items[0].date <= r.items[r.items.length - 1].date, true);
});

t('year review mid-year only counts what already landed', () => {
  const { deriveYearReview } = require('../src/programs/profiles');
  const r = deriveYearReview({ pwd: { monthlyAmount: 1000 }, cdb: { monthlyAmount: 0 } }, new Date(2026, 9, 2));
  assert.strictEqual(r.year, 2026);
  assert.strictEqual(r.complete, false);
  assert.strictEqual(r.totals.benefits, 1000 * 9); // Oct 21 hasn't landed yet
  assert.strictEqual(r.items.every((i) => i.what === 'PWD assistance (estimate)'), true); // $0 CDB lines dropped; today's rate, never passed off as history
});

t('lastIssuedDate reads the previous cheque off Payment Info, or null', () => {
  const { lastIssuedDate } = require('../src/pay-dates');
  const page = (lines) => ({ sections: { 'Payment Info': { allText: lines } } });
  assert.strictEqual(lastIssuedDate(page(['On October 21, 2026 you are estimated to receive $1535.50', 'Previous assistance issued on September 23, 2026'])), '2026-09-23');
  assert.strictEqual(lastIssuedDate(page(['Previous assistance issued on October 1, 2026'])), '2026-10-01');
  assert.strictEqual(lastIssuedDate(page(['Here is your payment information'])), null);
  assert.strictEqual(lastIssuedDate(null), null);
});

t('the public pay dates page is the one the dates make', () => {
  const fs = require('fs'), path = require('path'), html = fs.readFileSync(path.join(__dirname, '../web/pay-dates.html'), 'utf8');
  const { CHEQUE_ISSUE_DATES } = require('../src/pay-dates');
  const shown = [...html.matchAll(/data-day="([^"]+)"/g)].map((m) => m[1]).sort();
  assert.deepStrictEqual(shown, [...CHEQUE_ISSUE_DATES].sort(), 'run node tools/make-pay-dates.mjs');
});

console.log(`\n${passed} passed, 0 failed`);
