// Every picture, style sheet and script the public page names has to be in web/. Four screenshots were once linked but
// never committed, so the live page showed broken images for weeks.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const web = path.join(__dirname, '..', 'web');
const html = fs.readFileSync(path.join(web, 'landing.html'), 'utf8');
const names = [...html.matchAll(/(?:src|srcset|href)="([^"]+\.(?:png|jpe?g|gif|webp|svg|css|js|mp4)(?:\?[^"]*)?)"|url\(([^)]+)\)/g)]
  .map((m) => (m[1] || m[2]).split('?')[0])
  .filter((n) => !/^(https?:|data:)/.test(n));

assert.ok(names.length > 5, 'the page should name its own files');
const missing = [...new Set(names)].filter((n) => !fs.existsSync(path.join(web, n)));
assert.deepEqual(missing, [], 'linked from landing.html but not in web/');

// The art boxes position their screenshot absolutely, so that class must never be used outside one.
for (const [, cls] of html.matchAll(/class="([^"]*\bshot\b[^"]*)"/g)) assert.match(cls, /\bart\b/, `"${cls}" would leave the page flow`);
console.log('landing files: ok');
