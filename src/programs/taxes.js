// Taxes: the slips to have, what to claim, which years are not marked filed, and where to file for free.
// Also a rough federal and BC tax estimate. Talli does not file a return: that needs CRA certification.
// The only dollar figures here are the tax ones below; the rest live in finder.js.
const { cleanEntries, moneyText } = require('./profiles');
const { PROGRAMS } = require('./finder');

const YEARS_BACK = 10; // the CRA pays refunds and credits up to 10 years late
const program = (id) => { const { name, link } = PROGRAMS.find((p) => p.id === id); return { id, name, link }; };

const FILE_WITH = [
  { name: 'Free tax clinic', note: 'A volunteer files it for you if your income is modest.', link: program('file_taxes').link },
  { name: 'Wealthsimple Tax', note: 'File it yourself online. Check what it costs before you start.', link: 'https://www.wealthsimple.com/en-ca/tax' },
  { name: 'Other certified software', note: 'The CRA lists every program it accepts, and which are free.', link: 'https://www.canada.ca/en/services/taxes/income-tax/personal-income-tax/how-file/tax-software.html' },
];

// Someone can be a US citizen and live in BC. They may owe the IRS a return as well as the CRA one.
const US = {
  note: 'US citizen or green card holder? You may have to file with the IRS too, even while living in Canada.',
  link: 'https://www.irs.gov/individuals/international-taxpayers/us-citizens-and-residents-abroad-filing-requirements',
};

// The first two federal brackets and the credits taken off at the lowest rate, by tax year. Add each year when the CRA
// posts it: a year that is not here gets no estimate. tools/check-figures.mjs looks for the newest year's dollar amounts on the CRA's page.
const FEDERAL = {
  2025: { rate: 0.145, first: 57375, nextRate: 0.205, limit: 114750, basic: 16129, work: 1471, disability: 10138 },
  2026: { rate: 0.14, first: 58523, nextRate: 0.205, limit: 117045, basic: 16452, work: 1501, disability: 10341 },
};

// The same for BC: [where each bracket starts, its rate], up to the federal limit above, and the credits taken off at the
// lowest rate. `reduction` is the BC tax reduction: `max` off the tax, less `rate` of income over `from`.
// Add each year here and in FEDERAL together. tools/check-figures.mjs looks for the newest year on BC's pages.
const BC = {
  2025: { brackets: [[0, 0.0506], [49279, 0.077], [98560, 0.105], [113158, 0.1229]], basic: 12932, disability: 9699, reduction: { max: 562, from: 25020, rate: 0.0356 } },
  2026: { brackets: [[0, 0.056], [50363, 0.077], [100728, 0.105], [115648, 0.1229]], basic: 13216, disability: 9913, reduction: { max: 690, from: 25570, rate: 0.0356 } },
};

const today = (now) => now.toLocaleDateString('en-CA', { timeZone: 'America/Vancouver' });
const returnYear = (now) => Number(today(now).slice(0, 4)) - 1; // the return people file now is for last year
// "$1,200" is 1200, "1200,50" (a French keyboard) is 1200.5, and blank is 0.
const typed = (x) => Number(String(x ?? '').trim().replace(/,(\d{1,2})$/, '.$1').replace(/[$,\s]/g, ''));

// Of the 5.95% CPP taken off pay, 4.95 is a credit and the other 1 comes off income.
const CPP_CREDIT_SHARE = 4.95 / 5.95;

// BC tax on taxable income, after credits and the BC tax reduction.
function bcTax(b, taxable, credits) {
  const lowest = b.brackets[0][1];
  const before = b.brackets.reduce((sum, [from, rate], i) => sum + Math.max(0, taxable - from) * (rate - (i ? b.brackets[i - 1][1] : 0)), 0);
  const reduction = Math.max(0, b.reduction.max - Math.max(0, taxable - b.reduction.from) * b.reduction.rate);
  return Math.round(Math.max(0, before - credits * lowest - reduction));
}

// Federal and BC tax on what the person types: pay before deductions, other taxed income, and the CPP and EI
// taken off that pay. Nothing is saved.
// null means the numbers can't be used, or the year's figures are not in yet.
function estimateTax({ pay, other, cpp, ei } = {}, now = new Date()) {
  const year = returnYear(now);
  const f = FEDERAL[year];
  const [wages, rest] = [typed(pay), typed(other)];
  const income = wages + rest;
  if (!f || !(wages >= 0) || !(rest >= 0) || !(income > 0) || !Number.isFinite(income)) return null;
  // Together they are under a tenth of pay, so anything more is the wrong box.
  const [pension, insurance] = [typed(cpp), typed(ei)];
  if (!(pension >= 0) || !(insurance >= 0) || !(pension + insurance <= wages * 0.1)) return null;
  if (income > f.limit) return { year, lines: [], note: `This estimate works for incomes up to ${moneyText(f.limit)}.` };
  const pensionCredit = pension * CPP_CREDIT_SHARE;
  const taxable = income - (pension - pensionCredit);
  const before = Math.min(taxable, f.first) * f.rate + Math.max(0, taxable - f.first) * f.nextRate;
  const after = (credits) => Math.round(Math.max(0, before - credits * f.rate));
  const credits = f.basic + Math.min(wages, f.work) + pensionCredit + insurance;
  const b = BC[year];
  const bcCredits = b.basic + pensionCredit + insurance;
  const [federal, bc] = [after(credits), bcTax(b, taxable, bcCredits)];
  return {
    year,
    lines: [
      { label: 'Federal tax, about', amount: federal },
      { label: 'BC tax, about', amount: bc },
      { label: 'Both together, about', amount: federal + bc },
      { label: 'Both with the disability tax credit, about', amount: after(credits + f.disability) + bcTax(b, taxable, bcCredits + b.disability) },
    ],
    note: 'This is before any tax already taken off your pay. It is for people who lived in BC at the end of the year. It counts CPP and EI only if you typed them, and leaves out other costs that could lower it. Tax software gives you the real number.',
  };
}

// dtc is true only when the person saved it as approved. Anything Talli does not know is worded as an "if".
function deriveTaxes({ dtc = false, entries = [], rent = null, children = 0, filedYears = [], now = new Date() } = {}) {
  const year = returnYear(now);
  const due = `${year + 1}-04-30`;
  const filed = filedYears.map(String);
  const earned = Math.round(cleanEntries(entries).filter((e) => e.date.startsWith(String(year))).reduce((a, e) => a + e.amount, 0) * 100) / 100;
  const worked = earned > 0;
  return {
    year, due, late: today(now) > due, filed: filed.includes(String(year)), filedYears: filed,
    years: Array.from({ length: YEARS_BACK }, (_, i) => String(year - i)).map((y) => ({ year: y, filed: filed.includes(y) })),
    slips: [
      { id: 't5007', name: 'T5007', why: 'From the ministry, for your assistance. It is not taxed, but it goes on your return.' },
      { id: 't4', name: 'T4', why: worked ? `From each job. You logged ${moneyText(earned)} of take-home pay in ${year}, so the slip will show more.` : `From each job, if you worked in ${year}.` },
      { id: 't4ap', name: 'T4A(P)', why: 'From Service Canada, if you got CPP or CPP disability.' },
    ],
    claims: [
      { ...program('dtc'), why: dtc ? 'You are approved. Claim it on line 31600.' : 'If the CRA approved you, claim it on line 31600. If not, you can apply with form T2201.' },
      { ...program('metc'), why: 'Medical costs you paid yourself. Keep the receipts and claim them on line 33099.' },
      { ...program('renters_credit'), why: `${rent ? 'You rent.' : 'If you rent.'} Claim it on form BC479.` },
      { ...program('cwb'), why: `${worked ? 'You worked.' : 'If you worked.'} Fill out Schedule 6.` },
      { ...program('med_supplement'), why: `${worked ? 'You worked.' : 'If you worked.'} If you also had medical costs, claim it on line 45200.` },
      { ...program('kids'), why: `${children > 0 ? 'You have children at home.' : 'If you have children at home.'} File every year to keep these coming.` },
    ],
    fileWith: FILE_WITH,
    us: US,
    canEstimate: year in FEDERAL,
  };
}

module.exports = { deriveTaxes, estimateTax, FEDERAL, BC };
