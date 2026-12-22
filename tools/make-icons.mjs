// Writes every icon file in the repo from tools/icon.mjs, with headless Chrome doing the drawing.
// node tools/make-icons.mjs            every file
// node tools/make-icons.mjs web        only the files whose path starts with web
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { icon, card, home, LAYERS, mono, range, hills, V, FILL } from './icon.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const only = process.argv[2];
const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const want = (p) => !only || p.startsWith(only);
const put = (p, body) => { if (!want(p)) return; fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true }); fs.writeFileSync(path.join(root, p), body); console.log(p); };

const dawn = icon(V.dawn), night = icon(V.night), rounded = icon(V.dawn, { round: true });

// SVG
put('icon.svg', dawn);
put('ios/icon.svg', dawn);
put('brand/icon-tile.svg', rounded);
put('web/icon.svg', rounded);
put('web/icon-192.svg', icon(V.dawn, { round: true, size: 192 }));
put('web/icon-512.svg', icon(V.dawn, { round: true, size: 512 }));
put('web/favicon.svg', icon(V.dawn, { round: true, size: 64 }));

for (const n of ['dawn', 'night']) { put(`web/art/range-${n}.svg`, range(V[n])); put(`web/art/hills-${n}.svg`, hills(V[n])); }
// The brand page takes the icon apart and shows its other two faces.
for (const n of LAYERS) put(`web/art/layer-${n}.svg`, icon(V.dawn, { only: [n], round: true }));
put('web/art/icon-night.svg', icon(V.night, { round: true }));
put('web/art/icon-tinted.svg', mono());

// PNG: [path, svg, size, clear background]
const mac = [16, 32, 64, 128, 256, 512, 1024].map((n) => [`macos/Assets.xcassets/AppIcon.appiconset/icon-${n}.png`, macTile(), n, true]);
const png = [
  ['ios/Assets.xcassets/AppIcon.appiconset/AppIcon.png', dawn, 1024],
  ['ios/Assets.xcassets/AppIcon.appiconset/AppIcon-dark.png', night, 1024],
  ['ios/Assets.xcassets/AppIcon.appiconset/AppIcon-tinted.png', mono(), 1024],
  ['ios/Assets.xcassets/LaunchIcon.imageset/LaunchIcon.png', rounded, 360, true],
  ['ios/Assets.xcassets/HomeHills.imageset/HomeHills.png', home(V.dawn), [1600, 560], true],
  ['ios/Assets.xcassets/HomeHills.imageset/HomeHills-dark.png', home(V.night), [1600, 560], true],
  ['watchos/Assets.xcassets/AppIcon.appiconset/AppIcon.png', dawn, 1024],
  ['web/apple-touch-icon.png', dawn, 180],
  ['web/icon-192.png', rounded, 192, true],
  ['web/icon-512.png', rounded, 512, true],
  ['web/favicon-32.png', rounded, 32, true],
  ['web/og.png', card(V.dawn, 'Talli', ['See your next cheque:', 'when it lands and how much.']), [1200, 630]],
  // Icon Composer layers. The sky fades out at the top so the fill shows through, which is what turns dark in dark mode.
  ['Talli.icon/Assets/horizon.png', icon(V.dawn, { only: ['sky', 'glow'], fade: true }), 1024, true],
  ['Talli.icon/Assets/far.png', icon(V.dawn, { only: ['far'] }), 1024, true],
  ['Talli.icon/Assets/four.png', icon(V.dawn, { only: ['four'] }), 1024, true],
  ['Talli.icon/Assets/ground.png', icon(V.dawn, { only: ['ground'] }), 1024, true],
  ['Talli.icon/Assets/fifth.png', icon(V.dawn, { only: ['fifth'] }), 1024, true],
  ...mac,
].filter(([p]) => want(p));

// A Mac icon before macOS 26 sits inside its canvas with a margin (824 of 1024).
function macTile() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><g transform="translate(100 100) scale(.8047)">${icon(V.dawn, { round: true }).replace(/^<svg[^>]*>|<\/svg>$/g, '')}</g></svg>`;
}

const srgb = (hex) => `extended-srgb:${[1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(3)).join(',')},1.0`;
const group = (names, shadow) => ({ layers: names.map((n) => ({ glass: false, 'image-name': `${n}.png`, name: n })), lighting: 'individual', name: names[0], shadow: { kind: 'neutral', opacity: shadow }, specular: shadow > 0, translucency: { enabled: false, value: 0 } });
// Groups run front to back.
put('Talli.icon/icon.json', JSON.stringify({
  'fill-specializations': [{ value: { 'linear-gradient': FILL.light.map(srgb) } }, { appearance: 'dark', value: { 'linear-gradient': FILL.dark.map(srgb) } }],
  groups: [group(['fifth'], 0.25), group(['ground'], 0), group(['four'], 0.25), group(['far', 'horizon'], 0)],
  'supported-platforms': { squares: 'shared' },
}, null, 2) + '\n');
if (want('Talli.icon') && fs.existsSync(path.join(root, 'Talli.icon/Assets/glyph.png'))) fs.rmSync(path.join(root, 'Talli.icon/Assets/glyph.png'));

if (png.length) {
  const own = !process.env.CHROME_PORT, port = +process.env.CHROME_PORT || 9400 + (process.pid % 200), prof = fs.mkdtempSync(path.join(os.tmpdir(), 'icons-'));
  const c = own ? spawn(chrome, ['--headless=new', '--hide-scrollbars', `--user-data-dir=${prof}`, `--remote-debugging-port=${port}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' }) : { kill() {} };   // CHROME_PORT reuses a headless Chrome that is already open
  let t;
  for (let i = 0; i < 480 && !t; i++) { try { t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === 'page'); } catch {} if (!t) await sleep(250); }
  if (!t) { c.kill(); throw new Error('Chrome did not start'); }
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let id = 0; const q = new Map(); ws.onmessage = (m) => { const d = JSON.parse(m.data); if (q.has(d.id)) { q.get(d.id)(d.result); q.delete(d.id); } };
  const send = (method, params = {}) => new Promise((r) => { q.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  await send('Page.enable');
  const page = path.join(prof, 'p.html');
  for (const [p, svg, size, clear] of png) {
    const [w, h] = [size].flat().length > 1 ? size : [size, size];
    fs.writeFileSync(page, `<body style="margin:0;background:${clear ? 'transparent' : '#000'}">${svg.replace('<svg ', `<svg style="display:block" width="${w}" height="${h}" `)}`);
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    await send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: clear ? 0 : 1 } });
    await send('Page.navigate', { url: 'file://' + page }); await sleep(700);
    put(p, Buffer.from((await send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: false })).data, 'base64'));
  }
  c.kill(); await sleep(300); fs.rmSync(prof, { recursive: true, force: true, maxRetries: 5 });
}
process.exit(0);
