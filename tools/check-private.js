#!/usr/bin/env node
// Stops a real person's details from getting into this public repo. A saved copy of a report form once carried a Social
// Insurance Number in here. Runs before every commit (on what is about to be committed) and in `npm test` (on every tracked file).
//   node tools/check-private.js [--staged | --install]
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const SKIP = /\.(svg|png|jpe?g|gif|webp|mp4|mov|pdf|zip|car|icns|woff2?|ttf|otf|class|jar|bin|css)$|package-lock\.json$|\/build\//i;
const FAKE = new Set(['046454286']); // the well-known test number

const luhn = (n) => [...n].reduce((sum, c, i) => { const d = c * (1 + (i % 2)); return sum + (d > 9 ? d - 9 : d); }, 0) % 10 === 0;
const isSin = (n) => /^[1-9]\d{8}$/.test(n) && luhn(n) && !FAKE.has(n);

/** Line numbers and reasons, never the value itself: this prints in public CI logs. */
function findPrivate(text) {
  const found = [];
  text.split('\n').forEach((line, i) => {
    // Not part of a longer run of numbers: those are drawing coordinates
    for (const m of line.matchAll(/(?<![\w.,-]|\d )(\d{3})([ -])(\d{3})\2(\d{3})(?![\w-]|[.,]\d| -?\d)/g)) {
      if (isSin(m[1] + m[3] + m[4])) found.push({ line: i + 1, why: 'looks like a real Social Insurance Number' });
    }
    if (/\bsin\b|social insurance/i.test(line)) {
      for (const m of line.matchAll(/(?<!\d)\d{9}(?!\d)/g)) if (isSin(m[0])) found.push({ line: i + 1, why: 'looks like a real Social Insurance Number' });
    }
  });
  // A form saved with its answers still in it
  for (const m of text.matchAll(/"name":\s*"KeyPlayer(?:SIN|Phone|PIN)"[^{}]*?"value":\s*"([^"]+)"/g)) {
    found.push({ line: text.slice(0, m.index).split('\n').length, why: 'a saved form with a personal answer in it' });
  }
  return found;
}

function main(arg) {
  const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1 << 28 });
  const staged = arg === '--staged';
  if (arg === '--install') {
    try {
      const hook = path.resolve(git('rev-parse', '--git-path', 'hooks').trim(), 'pre-commit');
      if (!fs.existsSync(hook)) { fs.mkdirSync(path.dirname(hook), { recursive: true }); fs.copyFileSync(path.join(__dirname, '../.githooks/pre-commit'), hook); fs.chmodSync(hook, 0o755); }
    } catch { /* not a git checkout, such as a deploy */ }
    return 0;
  }
  const files = git(...(staged ? ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z'] : ['ls-files', '-z'])).split('\0').filter((f) => f && !SKIP.test(f));
  let bad = 0;
  for (const f of files) {
    let text;
    try { text = staged ? git('show', `:${f}`) : fs.readFileSync(f, 'utf8'); } catch { continue; }
    for (const { line, why } of findPrivate(text)) { console.error(`${f}:${line} ${why}`); bad++; }
  }
  if (bad) console.error('Stopped: this repo is public. Take the personal details out first.');
  else console.log(`No personal details in ${files.length} files.`);
  return bad ? 1 : 0;
}

if (require.main === module) process.exit(main(process.argv[2]));
module.exports = { findPrivate };
