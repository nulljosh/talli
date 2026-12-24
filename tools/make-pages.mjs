// Writes the public pages search engines read (web/pay-dates.html, web/changes.html) and web/sitemap.xml from the same data
// the apps use, so they can't drift. Run it after a change to src/pay-dates.js, src/programs/changes.js or the landing
// footer: node tools/make-pages.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { CHEQUE_ISSUE_DATES } = require('../src/pay-dates.js');
const { CHANGES, forEveryone } = require('../src/programs/changes.js');
const web = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web');

const at = (d) => new Date(`${d}T12:00:00Z`);
const say = (d, o) => at(d).toLocaleDateString('en-CA', { timeZone: 'UTC', ...o });
const long = (d) => say(d, { weekday: 'long', month: 'long', day: 'numeric' });
const covers = (d) => { const x = at(d); x.setUTCDate(1); x.setUTCMonth(x.getUTCMonth() + 1); return x.toLocaleDateString('en-CA', { timeZone: 'UTC', month: 'long' }); };
const years = [...new Set(CHEQUE_ISSUE_DATES.map((d) => d.slice(0, 4)))].reverse();   // newest year first
const span = years[0];
const source = 'https://www2.gov.bc.ca/gov/content/family-social-supports/income-assistance/payment-dates';
const table = (y) => `    <section>
      <h2 id="y${y}">${y}</h2>
      <table><thead><tr><th scope="col">Payment day</th><th scope="col">For the month of</th></tr></thead><tbody>
${CHEQUE_ISSUE_DATES.filter((d) => d.startsWith(y)).map((d) => `        <tr data-day="${d}"><td><time datetime="${d}">${long(d)}</time></td><td>${covers(d)}</td></tr>`).join('\n')}
      </tbody></table>
    </section>`;
const faq = [
  ['What day is income assistance paid in BC?', 'Every date on the list is a Wednesday, but not always the same one in the month. The province publishes the list each year, and each payment is for the month that follows.'],
  ['Is disability assistance paid on the same day?', 'Yes. The province posts one schedule for income assistance and disability assistance (PWD).'],
  ['What if my payment does not arrive?', 'Check My Self Serve for a message or a missing monthly report first, then call the ministry at 1-866-866-0800.'],
];
const ld = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) };
const landing = fs.readFileSync(path.join(web, 'landing.html'), 'utf8');
const footer = landing.slice(landing.indexOf('<footer class="foot">'), landing.indexOf('</footer>') + 9);

export const page = `<!DOCTYPE html>
<html lang="en-CA">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<title>BC income assistance and PWD payment dates ${span} | Talli</title>
<meta name="description" content="Every BC income assistance and disability (PWD) cheque day for ${span}, from the province's schedule, with the next one marked. Add them to your calendar, free.">
<link rel="canonical" href="https://talli.jaybulb.com/pay-dates">
<link rel="icon" href="/favicon.svg?v=2" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png?v=2">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Talli">
<meta property="og:title" content="BC cheque days, ${span}">
<meta property="og:description" content="Every income assistance and PWD payment day, with the next one marked.">
<meta property="og:url" content="https://talli.jaybulb.com/pay-dates">
<meta property="og:image" content="https://talli.jaybulb.com/og.png?v=3">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">${JSON.stringify(ld)}</script>
<link rel="stylesheet" href="/tokens.css?v=2">
<link rel="stylesheet" href="/landing.css?v=18">
<style>
  .head { position: relative; isolation: isolate; overflow: hidden; padding: var(--sp-8) 20px 220px; text-align: center; color: #fff; background: var(--sky) #2c6cbf; }
  .head .hero-range { bottom: 60px; height: clamp(150px, 18vw, 300px); }
  .head .hero-hills { height: clamp(90px, 9vw, 150px); }
  .head h1 { font-size: 64px; line-height: 68px; letter-spacing: -.015em; text-wrap: balance; }
  .head p { max-width: 600px; margin: var(--sp-4) auto 0; font-size: 21px; line-height: 28px; text-wrap: balance; }
  .head .btn-solid { position: relative; margin-top: var(--sp-5); background: #fff; color: #123A72; } .head .btn-solid:hover { background: #dcebfb; }
  .days { max-width: 720px; margin: 0 auto; padding: var(--sp-9) 20px; display: grid; gap: var(--sp-8); }
  .days h2 { font-size: 40px; line-height: 44px; letter-spacing: -.01em; margin-bottom: var(--sp-5); }
  table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
  th { text-align: start; font-size: 13px; line-height: 18px; font-weight: 600; letter-spacing: 0; color: var(--l-sub); padding: var(--sp-2) 0; }
  td { padding: var(--sp-3) 0; border-top: 1px solid var(--l-line); } th:last-child, td:last-child { text-align: end; } td:last-child { color: var(--l-sub); }
  .past td { color: var(--l-sub); }
  .next td { font-weight: 600; color: var(--l-text); } .next td:first-child::before { content: ""; display: inline-block; width: 12px; height: 12px; margin-inline-end: var(--sp-3); border-radius: 50%; background: var(--btn); }
  .days h3 { font-size: 21px; line-height: 28px; margin-top: var(--sp-5); } .days p { color: var(--l-sub); margin-top: var(--sp-2); }
  @media (max-width: 734px) { .head h1 { font-size: 40px; line-height: 44px; } .head p { font-size: 19px; } .days { padding-block: var(--sp-8); } .days h2 { font-size: 32px; line-height: 36px; } }
</style>
</head>
<body>
<header class="nav" aria-label="Site">
  <nav class="nav-links" aria-label="Main"><a href="/">Home</a></nav>
  <a class="nav-brand" href="/" aria-label="Talli home"><img src="/icon.svg?v=2" alt="" width="28" height="28"><span>Talli</span></a>
  <div class="nav-end"><a class="btn btn-solid" href="/login">Sign in</a></div>
</header>
<main>
  <section class="head">
    <div class="hero-range" aria-hidden="true"></div>
    <h1>BC cheque days, ${span}.</h1>
    <p id="next">Income assistance and disability assistance (PWD) are paid on the same days.</p>
    <a class="btn btn-solid" href="webcal://talli.jaybulb.com/api/open/pay-dates.ics">Add to your calendar</a>
    <div class="hero-hills" aria-hidden="true"></div>
  </section>
  <div class="days">
${years.map(table).join('\n')}
    <section>
      <h2>Good to know</h2>
${faq.map(([q, a]) => `      <h3>${q}</h3><p>${a}</p>`).join('\n')}
      <h3>Can I get these days in my calendar?</h3><p>Yes, without an account. <a href="webcal://talli.jaybulb.com/api/open/pay-dates.ics">Add to your calendar</a> works on iPhone, iPad and Mac. For Google Calendar, <a href="https://calendar.google.com/calendar/render?cid=webcal%3A%2F%2Ftalli.jaybulb.com%2Fapi%2Fopen%2Fpay-dates.ics">add it here</a>. New dates show up by themselves when the province posts them.</p>
      <p class="fine">Dates are from <a href="${source}">the province&rsquo;s published schedule</a>. Talli is not affiliated with the Government of British Columbia. The same list is free as <a href="/api/open/pay-dates">open data</a>.</p>
    </section>
  </div>
</main>
${footer}
<script>
(function () {
  var p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Vancouver' }).format(new Date()), rows = [].slice.call(document.querySelectorAll('[data-day]')), next;
  rows.forEach(function (r) { if (r.dataset.day < p) r.className = 'past'; else if (!next) { next = r; r.className = 'next'; } });
  if (!next) return;
  var n = Math.round((Date.parse(next.dataset.day) - Date.parse(p)) / 864e5);
  document.getElementById('next').textContent = 'The next one is ' + next.querySelector('time').textContent + (n === 0 ? ', today.' : n === 1 ? ', tomorrow.' : ', in ' + n + ' days.');
})();
</script>
<script src="/tally-scene.js?v=2" defer></script>
</body>
</html>
`;

// What changed: the same entries the app shows, worded for everyone.
const official = (l) => (l.includes('canada.ca') ? 'Canada.ca' : 'gov.bc.ca');
const newest = [...CHANGES].sort((a, b) => b.date.localeCompare(a.date));
const changeYears = [...new Set(newest.map((c) => c.date.slice(0, 4)))].sort();
const changeSpan = changeYears.length > 1 ? `${changeYears[0]} and ${changeYears.at(-1)}` : changeYears[0];
const full = (d) => say(d, { month: 'long', day: 'numeric', year: 'numeric' });
const item = (c) => `      <article id="${c.id}">
        <p class="when"><time datetime="${c.date}">${full(c.date)}</time>${c.kinds.includes('income') ? '' : ' &middot; On PWD'}</p>
        <h2>${c.title}</h2>
        <p>${c.what}</p>
        <p class="you">${forEveryone(c)}</p>
        <p><a href="${c.link}">Official page on ${official(c.link)}</a></p>
      </article>`;
const list = { '@context': 'https://schema.org', '@type': 'ItemList', name: `BC benefit changes, ${changeSpan}`, itemListElement: newest.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.title, url: `https://talli.jaybulb.com/changes#${c.id}` })) };
export const changesPage = page
  .replace(/<title>.*<\/title>/, `<title>What changed in BC disability and income assistance, ${changeSpan} | Talli</title>`)
  .replace(/<meta name="description" content=".*">/, `<meta name="description" content="PWD, income assistance, the Canada Disability Benefit, crisis and moving help: every rate and rule that moved in ${changeSpan}, what it means for you, and the official page.">`)
  .replace(/<meta property="og:title" content=".*">/, `<meta property="og:title" content="What changed in BC benefits, ${changeSpan}">`)
  .replace(/<meta property="og:description" content=".*">/, '<meta property="og:description" content="Every rate and rule that moved, what it means for you, and the official page.">')
  .replaceAll('https://talli.jaybulb.com/pay-dates"', 'https://talli.jaybulb.com/changes"')
  .replace(/<script type="application\/ld\+json">.*<\/script>/, () => `<script type="application/ld+json">${JSON.stringify(list)}</script>`)
  .replace('</style>', '  .days { gap: 0; } .days article { padding: var(--sp-6) 0; border-top: 1px solid var(--l-line); } .days article:first-child { border-top: 0; padding-top: 0; }\n  .days article h2 { font-size: 28px; line-height: 32px; margin: var(--sp-1) 0 0; } .days .when { font-size: 15px; line-height: 20px; margin: 0; } .days .you { color: var(--l-text); } .days .fine { border-top: 1px solid var(--l-line); padding-top: var(--sp-5); margin: 0; }\n</style>')
  .replace(/<main>[\s\S]*<\/main>/, () => `<main>
  <section class="head">
    <div class="hero-range" aria-hidden="true"></div>
    <h1>What changed.</h1>
    <p>Rates and rules that moved for people on disability and income assistance in BC, and what each one means for you.</p>
    <div class="hero-hills" aria-hidden="true"></div>
  </section>
  <div class="days">
${newest.map(item).join('\n')}
    <p class="fine">Each entry is checked against its official page. Talli is not affiliated with the Government of British Columbia.</p>
  </div>
</main>`)
  .replace(/<\/footer>\n<script>[\s\S]*?<\/script>/, '</footer>');

export const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${['', 'pay-dates', 'changes', 'federal', 'lawyers', 'brand', 'privacy'].map((p) => `  <url><loc>https://talli.jaybulb.com/${p}</loc></url>`).join('\n')}
</urlset>
`;
export const files = { 'pay-dates.html': page, 'changes.html': changesPage, 'sitemap.xml': sitemap };
if (process.argv[1] === fileURLToPath(import.meta.url)) for (const [f, body] of Object.entries(files)) { fs.writeFileSync(path.join(web, f), body); console.log(`web/${f}`); }
