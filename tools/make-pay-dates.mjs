// Writes web/pay-dates.html and web/sitemap.xml from src/pay-dates.js, so the page search engines read can't drift from
// the dates the apps use. Run it after the yearly update: node tools/make-pay-dates.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const { CHEQUE_ISSUE_DATES } = createRequire(import.meta.url)('../src/pay-dates.js');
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
<meta name="description" content="Every BC income assistance and disability (PWD) cheque day for ${span}, from the province's schedule, with the next one marked.">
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
<meta name="apple-itunes-app" content="app-id=6782366555">
<script type="application/ld+json">${JSON.stringify(ld)}</script>
<link rel="stylesheet" href="/tokens.css?v=2">
<link rel="stylesheet" href="/landing.css?v=15">
<style>
  .head { position: relative; isolation: isolate; overflow: hidden; padding: var(--sp-8) 20px 220px; text-align: center; color: #fff; background: var(--sky) #2c6cbf; }
  .head .hero-range { bottom: 60px; height: clamp(150px, 18vw, 300px); }
  .head .hero-hills { height: clamp(90px, 9vw, 150px); }
  .head h1 { font-size: 64px; line-height: 68px; letter-spacing: -.015em; text-wrap: balance; }
  .head p { max-width: 600px; margin: var(--sp-4) auto 0; font-size: 21px; line-height: 28px; text-wrap: balance; }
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
    <div class="hero-hills" aria-hidden="true"></div>
  </section>
  <div class="days">
${years.map(table).join('\n')}
    <section>
      <h2>Good to know</h2>
${faq.map(([q, a]) => `      <h3>${q}</h3><p>${a}</p>`).join('\n')}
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
export const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${['', 'pay-dates', 'federal', 'lawyers', 'brand', 'privacy'].map((p) => `  <url><loc>https://talli.jaybulb.com/${p}</loc></url>`).join('\n')}
</urlset>
`;
if (process.argv[1] === fileURLToPath(import.meta.url)) { fs.writeFileSync(path.join(web, 'pay-dates.html'), page); fs.writeFileSync(path.join(web, 'sitemap.xml'), sitemap); console.log('web/pay-dates.html, web/sitemap.xml'); }
