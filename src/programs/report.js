// The monthly report, filled in from the money log, for the person to read and send themselves.
// Who has to report, and when:
// https://www2.gov.bc.ca/gov/content/governments/policies-for-government/bcea-policy-and-procedure-manual/eligibility/monthly-reporting-requirements
// Line names are the form's own (data/monthly-reports-discovery/form-structure.json).
const { cleanEntries } = require('./profiles');

const SOURCE = 'https://www2.gov.bc.ca/gov/content/governments/policies-for-government/bcea-policy-and-procedure-manual/eligibility/monthly-reporting-requirements';
const pad = (n) => String(n).padStart(2, '0');
const monthName = (key) => new Date(`${key}-15T12:00:00Z`).toLocaleDateString('en-CA', { month: 'long', timeZone: 'UTC' });

// kind: 'income' files every month. 'pwd' files for a month with work earnings, or when something changed, which
// Talli can't see. The report sent from the 1st to the 5th covers the whole month before it.
function deriveReport({ kind = null, entries = [], reportMonths = {}, now = new Date() } = {}) {
  const [y, m, day] = now.toLocaleDateString('en-CA', { timeZone: 'America/Vancouver' }).split('-').map(Number);
  const month = `${y}-${pad(m)}`;
  const covers = m === 1 ? `${y - 1}-12` : `${y}-${pad(m - 1)}`;
  const earned = cleanEntries(entries).filter((e) => e.date.startsWith(covers)).sort((a, b) => a.date.localeCompare(b.date));
  const total = Math.round(earned.reduce((a, e) => a + e.amount, 0) * 100) / 100;
  const needed = kind === 'income' || (kind === 'pwd' && total > 0);
  const filed = !!reportMonths[month];
  // This month's report is due next month: the apps set their reminders ahead from it.
  const next = kind === 'income' || (kind === 'pwd' && cleanEntries(entries).some((e) => e.date.startsWith(month)));
  const name = monthName(covers);
  return {
    month, covers, coversName: name, due: `${month}-05`, needed, next, filed,
    open: needed && !filed && day <= 5,
    total, earned,
    lines: [{ label: 'Your net employment income', amount: total }],
    why: kind === 'income' ? 'On income assistance you report every month.'
      : total > 0 ? `You logged work earnings in ${name}. On PWD you report any month you earn.`
        : 'On PWD you report any month you earn, get new money, or something changes, like your rent, address or who you live with.',
    check: [
      'Enter what you were paid after tax, CPP, EI and union dues.',
      'Add any other money you got, like EI, support, a pension or a gift.',
      'Say if your rent, address, work, school or household changed.',
      'Attach your pay stubs.',
    ],
    source: SOURCE,
  };
}

module.exports = { deriveReport, SOURCE };
