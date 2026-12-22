// Taxes: the slips to have, what to claim, which years are not marked filed, and where to file for free.
// Talli does not file a return: that needs CRA certification. No dollar figures here, they live in finder.js.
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

// dtc is true only when the person saved it as approved. Anything Talli does not know is worded as an "if".
function deriveTaxes({ dtc = false, entries = [], rent = null, children = 0, filedYears = [], now = new Date() } = {}) {
  const today = now.toLocaleDateString('en-CA', { timeZone: 'America/Vancouver' });
  const year = Number(today.slice(0, 4)) - 1; // the return people file now is for last year
  const due = `${year + 1}-04-30`;
  const filed = filedYears.map(String);
  const earned = Math.round(cleanEntries(entries).filter((e) => e.date.startsWith(String(year))).reduce((a, e) => a + e.amount, 0) * 100) / 100;
  const worked = earned > 0;
  return {
    year, due, late: today > due, filed: filed.includes(String(year)), filedYears: filed,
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
  };
}

module.exports = { deriveTaxes };
