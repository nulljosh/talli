const { CHEQUE_ISSUE_DATES } = require('../pay-dates');
// Generic schema for per-user benefit/disability program profiles.
// Each entry fully describes a program's profile endpoint (route, valid
// statuses, default shape) so new programs can be added as data only --
// see registerProfileRoutes() in src/api.js for the route factory.

// PWD, CDB and DTC default to approved: Talli's people are already being paid, and the CDB
// requires an approved DTC. A status someone saved still wins.
const PROFILE_PROGRAMS = [
  {
    id: 'pwd',
    route: 'pwd-profile',
    logTag: 'PWD',
    name: 'BC Disability Assistance (PWD)',
    jurisdiction: 'BC',
    // 'income' is regular income assistance: no PWD, and a report to file every month.
    validStatuses: ['applied', 'in_review', 'medical_done', 'denied', 'resubmitted', 'approved', 'income'],
    defaults: { status: 'approved', submittedDate: null, deniedDate: null, monthlyAmount: null, notes: '' },
  },
  {
    id: 'rdsp',
    route: 'rdsp-profile',
    logTag: 'RDSP',
    name: 'Registered Disability Savings Plan (RDSP)',
    jurisdiction: 'CA-federal',
    validStatuses: ['pending', 'dtc_required', 'account_opened', 'funded', 'active', 'closed'],
    defaults: { status: 'pending', accountOpenedDate: null, accountNumber: null, notes: '', birthYear: null, dtcYear: null, band: null, entries: [] },
  },
  {
    id: 'cdb',
    route: 'cdb-profile',
    logTag: 'CDB',
    name: 'Canada Disability Benefit (CDB)',
    jurisdiction: 'CA-federal',
    validStatuses: ['pending', 'applied', 'under_review', 'approved', 'rejected', 'funded'],
    defaults: { status: 'approved', appliedDate: null, approvalDate: null, monthlyAmount: null, retroactiveEligible: false, notes: '' },
  },
  {
    id: 'dtc',
    route: 'dtc-profile',
    logTag: 'DTC',
    name: 'Disability Tax Credit (DTC)',
    jurisdiction: 'CA-federal',
    validStatuses: ['not_applied', 'applied', 'in_review', 'approved', 'denied'],
    defaults: { status: 'approved', approvedDate: null, retroactiveYearsFiled: [], notes: '' },
  },
  {
    id: 'debt_payoff',
    route: 'debt-payoff-profile',
    logTag: 'DEBT',
    name: 'Debt Payoff Plan',
    jurisdiction: 'personal',
    validStatuses: ['active', 'paused', 'complete'],
    defaults: { status: 'active', totalDebt: 0, paidToDate: 0, monthlyPayment: 0, targetDate: null, notes: '' },
  },
  {
    id: 'other_benefits',
    route: 'other-benefits-profile',
    logTag: 'BENEFITS',
    name: 'Other Benefits to Look Into',
    jurisdiction: 'mixed',
    validStatuses: ['tracking'],
    defaults: {
      status: 'tracking',
      checked: {
        rdsp_grants: false,
        dtc_retro_refund: false,
        dtc_transfer: false,
        fair_pharmacare: false,
        bc_bus_pass: false,
        cpp_d: false,
        cwb_disability: false,
        clbc: false,
      },
      notes: '',
    },
  },
  {
    id: 'cgeb',
    route: 'cgeb-profile',
    logTag: 'CGEB',
    name: 'Canada Groceries and Essentials Benefit (CGEB)',
    jurisdiction: 'CA-federal',
    validStatuses: ['pending', 'active', 'adjusted', 'stopped'],
    defaults: { status: 'pending', noticeDate: null, baseYear: null, paymentPeriod: null, annualEntitlement: null, quarterlyAmount: null, paymentSchedule: [], notes: '' },
  },
  {
    id: 'earnings',
    route: 'earnings-profile',
    logTag: 'EARNINGS',
    name: 'Work Earnings',
    jurisdiction: 'BC',
    validStatuses: ['tracking'],
    defaults: { status: 'tracking', entries: [], notes: '' },
    clean: { entries: (raw) => cleanEntries(raw) },
  },
  {
    id: 'assets',
    route: 'assets-profile',
    logTag: 'ASSETS',
    name: 'Assets',
    jurisdiction: 'BC',
    validStatuses: ['tracking'],
    defaults: { status: 'tracking', accounts: [], notes: '' },
  },
];

// Current monthly rates, used only when the user has not recorded a real amount.
// BC PWD for a single person: $983.50 support and $500 shelter (table of 2025-12-01). CDB: the most it pays,
// July 2026 to June 2027. tools/test-assistance.js holds both to the tables in household.js and open-data.js.
const DEFAULT_MONTHLY_RATES = { pwd: 1483.5, cdb: 204.2 };

// Single source of truth for "what does this person actually receive per month".
// Everything that shows income -- the web dashboard, /api/mobile for the native
// apps, and the payment-amount fallback -- derives from here, so the platforms
// cannot drift apart the way they did before 2026-08-19.
// Uses ?? not ||, so a genuine recorded 0 is preserved rather than replaced.
// Year figures count BC's published cheque issue dates in this calendar year, so
// they are what actually lands in the account, not 12 x monthly. If BC hasn't
// published the year yet the count is short; refresh CHEQUE_ISSUE_DATES.
// portalPwd is the amount My Self Serve says BC is actually paying; it beats the
// default rate but not a figure the user recorded themselves.
const sum = (list) => Math.round(list.reduce((a, p) => a + p.amount, 0) * 100) / 100;
const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function creditSchedule(cgebProfile, year) {
  const quarterly = cgebProfile?.quarterlyAmount ?? 0;
  const schedule = cgebProfile?.paymentSchedule?.length
    ? cgebProfile.paymentSchedule.map((p) => ({ date: p.date ?? p, amount: p.amount ?? quarterly }))
    : quarterly ? ['01', '04', '07', '10'].map((m) => ({ date: `${year}-${m}-05`, amount: quarterly })) : [];
  return schedule.filter((p) => String(p.date).startsWith(String(year)));
}

// Which assistance someone told us they are on: 'pwd', 'income', or null until they answer.
function assistanceKind(pwdProfile) {
  return { approved: 'pwd', income: 'income' }[pwdProfile?.status] || null;
}

// Until someone answers they count as PWD, which is what Talli always assumed. Their own answer
// wins over the server-wide default.
function hasPwd(pwdProfile, byDefault = false) {
  const status = pwdProfile?.status || 'approved';
  return status !== 'income' && (status === 'approved' || byDefault);
}

function deriveIncome(pwdProfile, cdbProfile, now = new Date(), cgebProfile = null, portalPwd = null) {
  // Regular income assistance has no single rate to assume, and the CDB needs a disability.
  const onIncome = pwdProfile?.status === 'income';
  const pwdMonthly = pwdProfile?.monthlyAmount ?? portalPwd ?? (onIncome ? 0 : DEFAULT_MONTHLY_RATES.pwd);
  const cdbMonthly = cdbProfile?.monthlyAmount ?? (onIncome ? 0 : DEFAULT_MONTHLY_RATES.cdb);
  const totalMonthly = pwdMonthly + cdbMonthly;
  const year = String(now.getFullYear());
  const today = isoDay(now);
  const thisYear = CHEQUE_ISSUE_DATES.filter((d) => d.startsWith(year));
  const left = thisYear.filter((d) => d >= today).length;
  // GST/HST credit (CGEB): only when the user recorded a quarterly amount. CRA
  // pays the 5th of Jan/Apr/Jul/Oct unless the profile lists its own schedule.
  // Schedule entries are {date, amount} (or bare dates); the recorded schedule
  // wins, since a benefit can start mid-year.
  const credits = creditSchedule(cgebProfile, year);
  const yearCredits = sum(credits);
  const creditsLeft = sum(credits.filter((p) => p.date >= today));
  return {
    kind: onIncome ? 'income' : 'pwd',
    pwdMonthly, cdbMonthly, totalMonthly,
    yearTotal: Math.round((totalMonthly * thisYear.length + yearCredits) * 100) / 100,
    yearRemaining: Math.round((totalMonthly * left + creditsLeft) * 100) / 100,
    paymentsLeft: left,
    yearCredits,
  };
}

// Year in review: every payment, credit and logged earning for one calendar year,
// for tax time. In January it reviews the year that just ended; otherwise the
// year so far. Only dates already passed count. The benefit amounts are today's rate on
// each past payday, not real history (My Self Serve shows only the latest cheque), so
// every one is marked as an estimate, in the apps and in the exported file.
function deriveYearReview({ pwd, cdb, cgeb, earnings, expenses = null, portalPwd = null }, now = new Date()) {
  const year = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
  const today = isoDay(now);
  const income = deriveIncome(pwd, cdb, new Date(year, 6, 1), cgeb, portalPwd);
  const landed = (d) => String(d).startsWith(String(year)) && d < today;
  const benefits = CHEQUE_ISSUE_DATES.filter(landed).flatMap((date) => [
    { date, what: income.kind === 'income' ? 'Income assistance (estimate)' : 'PWD assistance (estimate)', amount: income.pwdMonthly },
    { date, what: 'Canada Disability Benefit (estimate)', amount: income.cdbMonthly },
  ]).filter((p) => p.amount);
  const credits = creditSchedule(cgeb, year).filter((p) => landed(p.date)).map((p) => ({ ...p, what: 'Groceries and Essentials Benefit' }));
  // Logged entries count on the day they are logged, so today's expense is in today's export.
  const logged = (list, label, sign) => cleanEntries(list?.entries)
    .filter((e) => e.date.startsWith(String(year)) && e.date <= today)
    .map((e) => ({ date: e.date, what: e.note ? `${label}: ${e.note}` : label, amount: sign * e.amount }));
  const work = logged(earnings, 'Work earnings', 1);
  const spent = logged(expenses, 'Expense', -1);
  const coming = [...benefits, ...credits, ...work];
  return {
    year,
    complete: year < now.getFullYear(),
    items: [...coming, ...spent].sort((a, b) => a.date.localeCompare(b.date)),
    totals: { benefits: sum(benefits), credits: sum(credits), earnings: sum(work), expenses: -sum(spent) || 0, all: sum(coming) },
  };
}

// Logged money, in (work earnings) or out (expenses): {date, amount, note}. The profile POST
// stores what a client sends, so every save and read goes through here: real dates, amounts
// over 0 and up to $100,000, short notes with nothing a spreadsheet would run as a formula.
const MAX_ENTRIES = 500;
function cleanEntries(raw) {
  return (Array.isArray(raw) ? raw : []).slice(-MAX_ENTRIES).map((e) => ({
    date: /^\d{4}-\d{2}-\d{2}$/.test(e?.date) && !isNaN(Date.parse(e.date)) ? e.date : '',
    amount: Math.round(Number(e?.amount) * 100) / 100,
    note: String(e?.note ?? '').replace(/[\u0000-\u001f<>"]/g, '').trim().replace(/^[=+\-@]+/, '').trim().slice(0, 40),
  })).filter((e) => e.date && e.amount > 0 && e.amount <= 100000);
}

// BC's annual earnings exemption on PWD: earn up to this in a calendar year and
// assistance doesn't change. Past it, assistance drops by the amount over. It is
// shared across a couple. Not published here for single parents, so that is null.
// Add each year when BC posts it (gov.bc.ca "Annual earnings exemption").
const EARNINGS_EXEMPTION = { 2026: { single: 16200, couple_one: 23400, couple_both: 32400 } };

// The limit for `year`. A limit stays in force until BC posts a new one, so a year BC hasn't posted uses the year
// before and says so with `assumed`. Further ahead is null: that would be a guess.
function exemptionFor(year, type) {
  const exact = EARNINGS_EXEMPTION[year]?.[type];
  if (exact != null) return { amount: exact, assumed: false };
  return { amount: EARNINGS_EXEMPTION[year - 1]?.[type] ?? null, assumed: true };
}

// Entries are {date: 'YYYY-MM-DD', amount}. `assumed`: BC hasn't posted this year's limit yet. `over` is dollars past the
// exemption (the native apps decode it as a number; a boolean here blanked their whole dashboard).
function deriveEarnings(earningsProfile, now = new Date(), household = 'single') {
  const year = now.getFullYear();
  const earned = Math.round(cleanEntries(earningsProfile?.entries)
    .filter((e) => e.date.startsWith(String(year)))
    .reduce((a, e) => a + e.amount, 0) * 100) / 100;
  const { amount: exemption, assumed } = exemptionFor(year, household);
  return { year, earned, exemption, ...(assumed && exemption != null && { assumed }), left: exemption == null ? null : Math.max(0, exemption - earned), over: exemption == null ? null : Math.max(0, Math.round((earned - exemption) * 100) / 100) };
}

// BC PWD single person asset limit; RDSP and exempt accounts don't count.
const ASSET_LIMIT = 100000;

// Accounts are {name, balance, exempt}. Exempt true for RDSP and other exempt accounts.
function deriveAssets(assetsProfile) {
  const accounts = assetsProfile?.accounts || [];
  const counted = Math.round(accounts
    .filter((a) => !a.exempt)
    .reduce((sum, a) => sum + (Number(a.balance) || 0), 0) * 100) / 100;
  const exempt = Math.round(accounts
    .filter((a) => a.exempt)
    .reduce((sum, a) => sum + (Number(a.balance) || 0), 0) * 100) / 100;
  const left = Math.max(0, ASSET_LIMIT - counted);
  return { counted, exempt, limit: ASSET_LIMIT, left, over: counted > ASSET_LIMIT };
}

// The cheque as people read it: "$1,260" for whole dollars, "$1,735.50" with cents (never "$1,735.5").
const moneyText = (n) => '$' + n.toLocaleString('en-CA', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });

module.exports = { assistanceKind, hasPwd, moneyText, PROFILE_PROGRAMS, DEFAULT_MONTHLY_RATES, deriveIncome, deriveYearReview, deriveEarnings, cleanEntries, EARNINGS_EXEMPTION, exemptionFor, ASSET_LIMIT, deriveAssets };
