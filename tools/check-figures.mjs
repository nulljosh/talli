// Does every official page still say what Talli says it does?
//   node tools/check-figures.mjs          reads each program's page and looks for its dollar figures and percentages
//   node tools/check-figures.mjs --save   also writes today's date for each one that passed, to data/checked.json
// Run it before a release and whenever a rate is due to change. It needs the internet, so npm test doesn't run it;
// tools/test-figures.js tests the matching. A figure on the page is not proof that the sentence around it is right.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const at = (p) => fileURLToPath(new URL('../' + p, import.meta.url));
const read = (p) => JSON.parse(readFileSync(at(p), 'utf8'));

export const figuresIn = (p) => [...new Set([p.value, p.why, ...p.how].join(' ').match(/\$\d[\d,]*(?:\.\d+)?|\d+(?:\.\d+)?%/g) || [])].map((f) => f.replace(/,$/, ''));

export const textOf = (html) => html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;|&#160;|\u00a0/g, ' ').replace(/&#36;/g, '$').replace(/\s+/g, ' ');

/** "$50" is not found inside "$500" or "$50.25", and "$500" is found in "$500.00". */
export function says(text, figure) {
  const n = figure.replace(/[$,%]/g, '').replace('.', '\\.');
  const before = figure[0] === '$' ? '\\$\\s?' : '(?<![\\d.])';
  const after = figure.endsWith('%') ? '\\s?(?:%|per ?cent)' : (n.includes('.') ? '' : '(?:\\.00)?') + '(?!\\d|\\.\\d)';
  return new RegExp(before + n + after).test(text.replace(/(\d),(?=\d{3})/g, '$1'));
}

/** What to look for, and where: [{ figure, page, look, until }] */
export const plan = (p, known = {}) => figuresIn(p).map((figure) => {
  const k = known[figure] || {};
  return { figure, page: k.page || p.link, look: k.from || [figure], until: k.until || null };
});

async function main() {
  const { PROGRAMS } = createRequire(import.meta.url)('../src/programs/finder.js');
  const known = read('data/figures.json');
  const today = new Date().toISOString().slice(0, 10);
  const pages = new Map();
  const load = (url) => {
    if (!pages.has(url)) {
      pages.set(url, fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; rate-check)' }, signal: AbortSignal.timeout(30000) })
        .then(async (r) => ({ ok: r.ok, status: r.status, text: textOf(await r.text()) }), (e) => ({ ok: false, status: e.message, text: '' })));
    }
    return pages.get(url);
  };
  const checked = read('data/checked.json');
  let bad = 0;
  for (const p of PROGRAMS) {
    const wrong = [];
    const home = await load(p.link);
    if (!home.ok) wrong.push(`${p.link} answers ${home.status}`);
    for (const f of plan(p, known[p.id])) {
      const page = await load(f.page);
      const gone = f.look.filter((x) => !says(page.text, x));
      if (gone.length) wrong.push(`${f.figure}: ${gone.join(' and ')} not on ${f.page}${page.ok ? '' : ` (${page.status})`}`);
      if (f.until && today >= f.until) wrong.push(`${f.figure}: was due to change on ${f.until}`);
    }
    if (wrong.length) { bad++; console.log(`[LOOK] ${p.id}\n  ${wrong.join('\n  ')}`); } else checked[p.id] = today;
  }
  const { CHANGES } = createRequire(import.meta.url)('../src/programs/changes.js');
  let stale = 0;
  for (const c of CHANGES) {
    const page = await load(c.link);
    const gone = c.look.filter((x) => (/^\$|%$/.test(x) ? !says(page.text, x) : !page.text.includes(x)));
    if (gone.length) { stale++; console.log(`[LOOK] change ${c.id}: ${gone.join(' and ')} not on ${c.link}${page.ok ? '' : ` (${page.status})`}`); }
  }
  // The federal tax estimate. The CRA's page lists this year's amounts beside last year's, so older years are left alone.
  const { FEDERAL, BC } = createRequire(import.meta.url)('../src/programs/taxes.js');
  const year = Math.max(...Object.keys(FEDERAL));
  const { first, limit, basic, work, disability } = FEDERAL[year];
  const amounts = known.metc['$2,890'].page;
  const { text } = await load(amounts);
  const gone = [first, limit, basic, work, disability].map((n) => '$' + n.toLocaleString('en-CA')).filter((x) => !says(text, x));
  if (gone.length) { stale++; console.log(`[LOOK] federal tax ${year}: ${gone.join(' and ')} not on ${amounts}`); }
  // The BC half. BC writes some rates with two decimals, so 5.6% may be there as 5.60%.
  const { brackets, basic: bcBasic, disability: bcDisability, reduction } = BC[year];
  const bcPages = ['tax-rates', 'credits/basic'].map((p) => `https://www2.gov.bc.ca/gov/content/taxes/income-taxes/personal/${p}`);
  const bcText = (await Promise.all(bcPages.map(load))).map((p) => p.text).join(' ');
  const bcGone = [
    ...[...brackets.slice(1).map(([from]) => from), bcBasic, bcDisability, reduction.max, reduction.from].map((n) => '$' + n.toLocaleString('en-CA')).filter((x) => !says(bcText, x)),
    ...[...brackets.map(([, rate]) => rate), reduction.rate].map((r) => [1, 2].map((d) => (r * 100).toFixed(d) + '%')).filter((forms) => !forms.some((x) => says(bcText, x))).map((forms) => forms[1]),
  ];
  if (bcGone.length) { stale++; console.log(`[LOOK] BC tax ${year}: ${bcGone.join(' and ')} not on ${bcPages.join(' or ')}`); }
  console.log(`${CHANGES.length - stale} of ${CHANGES.length} changes match their official page.`);
  console.log(`${PROGRAMS.length - bad} of ${PROGRAMS.length} programs match their official page.`);
  if (process.argv.includes('--save')) writeFileSync(at('data/checked.json'), JSON.stringify(checked, null, 2) + '\n');
  if (bad || stale) process.exitCode = 1;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
