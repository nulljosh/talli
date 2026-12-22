// What changed: rates and rules that moved in the last year, and what each one does to this person's own money.
// Every entry was read on its official page. `look` is the words tools/check-figures.mjs looks for there.
// `kinds` picks who sees it. `you` works out their own line, and returns null to leave the entry out.
const MANUAL = 'https://www2.gov.bc.ca/gov/content/governments/policies-for-government/bcea-policy-and-procedure-manual';
const CHECKED = '2026-12-22';

const iso = (d) => d.toLocaleDateString('en-CA', { timeZone: 'America/Vancouver' });
const yearAfter = (day) => String(Number(day.slice(0, 4)) + 1) + day.slice(4);
const money = (n) => '$' + (Number.isInteger(n) ? n.toLocaleString('en-CA') : n.toFixed(2));
const cents = (n) => Math.round(n * 100) / 100;

const CDB = { was: 200, now: 204.2 };
const CCB = { under6: { was: 7997, now: 8157 }, older: { was: 6748, now: 6883 } };
const aMonth = (x) => money(cents((x.now - x.was) / 12));

const CHANGES = [
  {
    id: 'dental-2027', date: '2027-01-01', kinds: ['pwd'],
    title: 'A new $1,000 for dental',
    what: 'BC pays up to $1,000 of basic dental over two calendar years. The count starts over on January 1 of every odd year.',
    you: ({ today }) => (today < '2027-01-01'
      ? 'Whatever is left of your $1,000 is gone after December 31. Book now if you can.'
      : 'You have a new $1,000 to use by December 31, 2028.'),
    all: 'What is left of the old $1,000 is gone after December 31, 2026. The new one lasts until December 31, 2028.',
    link: 'https://www2.gov.bc.ca/gov/content/family-social-supports/income-assistance/on-assistance/supplements/dental',
    look: ['$1,000'],
  },
  {
    id: 'cdb-2026', date: '2026-07-01', kinds: ['pwd'],
    title: 'The Canada Disability Benefit went up',
    what: `The most it pays went from ${money(CDB.was)} to ${money(CDB.now)} a month.`,
    you: ({ cdb }) => (cdb === false ? null
      : `If you get the full amount, that is ${money(cents(CDB.now - CDB.was))} more a month, or ${money(cents((CDB.now - CDB.was) * 12))} a year.`),
    link: 'https://www.canada.ca/en/services/benefits/disability/canada-disability-benefit/amount.html',
    look: ['$204.20', '$200'],
  },
  {
    id: 'cgeb-2026', date: '2026-07-01', kinds: ['pwd', 'income'],
    title: 'The GST credit has a new name and pays more',
    what: 'It is now the Canada Groceries and Essentials Benefit. It went up 25% in July 2026 and stays up until 2031.',
    you: () => 'There is nothing to apply for. File your taxes every year, even with no income, and it comes every three months.',
    link: 'https://www.canada.ca/en/revenue-agency/services/child-family-benefits/canada-groceries-essentials-benefit.html',
    look: ['25% increase', 'replaced the GST/HST credit'],
  },
  {
    id: 'ccb-2026', date: '2026-07-01', kinds: ['pwd', 'income'],
    title: 'The Canada Child Benefit went up',
    what: `The most it pays is now ${money(CCB.under6.now)} a year for a child under 6, up from ${money(CCB.under6.was)}. For ages 6 to 17 it is ${money(CCB.older.now)}, up from ${money(CCB.older.was)}.`,
    you: ({ children }) => (children > 0
      ? `At the full amount, that is ${aMonth(CCB.under6)} more a month for each child under 6 and ${aMonth(CCB.older)} for each older one. File your taxes to keep getting it.`
      : null),
    link: 'https://www.canada.ca/en/revenue-agency/services/child-family-benefits/canada-child-benefit/how-much.html',
    look: ['$8,157', '$6,883'],
  },
  {
    id: 'child-disability-2026', date: '2026-07-01', kinds: ['pwd', 'income'],
    title: 'New BC money for children with disabilities',
    what: 'The BC Children and Youth Disability Benefit started in April 2026. A BC Disability Supplement starts in July 2027.',
    you: ({ children }) => (children > 0 ? 'If your child gets either one, it does not lower your cheque or count toward your asset limit.' : null),
    link: MANUAL,
    look: ['Children and Youth Disability Benefit'],
  },
  {
    id: 'crisis-2026', date: '2026-04-01', kinds: ['pwd', 'income'],
    title: 'Crisis help with rent is once a year',
    what: 'A family can get one crisis supplement for shelter in any 12 months.',
    you: () => 'If you have had one in the last 12 months, the next has to wait. There are exceptions, such as fleeing abuse or being about to lose your home, so ask anyway.',
    link: `${MANUAL}/general-supplements-and-programs/crisis-supplement`,
    look: ['maximum of one crisis supplement for shelter'],
  },
  {
    id: 'moving-2026', date: '2026-04-01', kinds: ['pwd', 'income'],
    title: 'Help with moving is twice a year',
    what: 'A family can get two moving, transportation and living costs supplements in any 12 months.',
    you: () => 'Moves for a child protection or family maintenance hearing do not count toward the two.',
    link: MANUAL,
    look: ['maximum of two Moving'],
  },
  {
    id: 'deposit-2026', date: '2026-03-17', kinds: ['pwd', 'income'],
    title: 'Deposits for shared homes',
    what: 'Help with a security or pet deposit covers any kind of rental, including a co-op, or a room where you share the kitchen or bathroom with the owner.',
    you: () => 'If you were turned down for a place like that before, you can ask again.',
    link: MANUAL,
    look: ['share a kitchen and/or bathroom'],
  },
];

/** `kind` is 'pwd' or 'income'. `cdb` is false when they told Talli they don't get it. Newest first, for one year. */
function deriveChanges({ kind = 'pwd', children = 0, cdb = null, now = new Date() } = {}) {
  const today = iso(now);
  const items = CHANGES
    .filter((c) => c.kinds.includes(kind) && yearAfter(c.date) > today)
    .map((c) => ({ id: c.id, date: c.date, upcoming: c.date > today, title: c.title, what: c.what, you: c.you({ today, children, cdb }), link: c.link }))
    .filter((c) => c.you)
    .sort((a, b) => b.date.localeCompare(a.date));
  return { items, checked: CHECKED };
}

/** The same line for the public page, where nobody is signed in and the day is not known. */
const forEveryone = (c) => c.all || c.you({ today: '', children: 1, cdb: null });

module.exports = { deriveChanges, forEveryone, CHANGES };
