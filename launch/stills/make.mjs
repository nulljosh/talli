// node launch/stills/make.mjs <folder of "ios shots" pictures> <out> [only=ph-1,store-2]
// only=mac draws the Mac App Store pictures (1280 by 800, the window at its real size) from the "mac shots" pictures.
// only=readme draws the frames of the README's two GIFs (it also needs the "mac shots" pictures); launch/stills/gif.sh joins them.
// The App Store pictures (1320 by 2868) and the Product Hunt pictures (2540 by 1520, shown at half that), drawn with
// Chrome from the icon's own scene. The phone screens are the app on made-up numbers.
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { V, range, hills } from '../../tools/icon.mjs';
const [shots, out, only = ''] = process.argv.slice(2), want = only.replace('only=', '').split(',').filter(Boolean), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ROOT = path.resolve(import.meta.dirname, '../..'), CHROME = process.env.CHROME ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find((p) => fs.existsSync(p));
const uri = (s, type = 'image/svg+xml') => `data:${type};base64,${Buffer.from(s).toString('base64')}`;
const pic = (n) => uri(fs.readFileSync(path.join(shots, `${n}.png`)), 'image/png');

// [file, screen, big words, small words, sky]
const STORE = [
  ['store-1', 'light-tomorrow', 'Your next<br>cheque.', 'The day, the amount and what is in it.', 'dawn'],
  ['store-2', 'light-tab2', 'Every ministry<br>letter.', 'One clean list. No portal.', 'dawn'],
  ['store-3', 'page-Details', 'What you can<br>still earn.', 'Before it changes your cheque.', 'dawn'],
  ['store-4', 'page-Paydays', 'Every payday,<br>marked.', 'And a reminder the day before.', 'dawn'],
  ['store-5', 'page-Money-tools', 'Find what you<br>are missing.', 'BC and federal benefits, in a few questions.', 'dawn'],
  ['store-6', 'dark-paid', 'Free, day<br>and night.', 'No ads, and the code is open.', 'night'],
];
const PH = [
  ['ph-1', ['light-tomorrow'], 'See your cheque before it lands.', 'For people on disability and income assistance in BC.', 'dawn', true],
  ['ph-2', ['light-tab2'], 'Every ministry<br>letter.', 'One clean list. Read it and reply without the portal.', 'dawn'],
  ['ph-3', ['page-Details'], 'What you can<br>still earn.', 'What you have used this year, and what is left before your cheque changes.', 'dawn'],
  ['ph-4', ['dark-paid', 'light-tab1'], 'Free, everywhere.', 'iPhone, iPad, Mac, Apple Watch and the web. No ads, open code.', 'night'],
];
const MAC = [
  ['mac-store-1', 'ui-1-main', 'Your next<br>cheque.', 'The day, the amount and what is in it.', 'dawn'],
  ['mac-store-2', 'ui-3-messages', 'Every ministry<br>letter.', 'One clean list. No portal.', 'dawn'],
  ['mac-store-3', 'ui-details', 'What you can<br>still earn.', 'Before it changes your cheque.', 'dawn'],
  ['mac-store-4', 'ui-status-money-tools', 'Find what you<br>are missing.', 'BC and federal benefits, in a few questions.', 'night'],
  ['mac-store-5', 'ui-1-main-dark', 'Free, day<br>and night.', 'No ads, and the code is open.', 'night'],
];
// The README's GIFs: the iPhone's tabs, then the Mac's
const README = [
  ...[['light-tomorrow'], ['light-tab1'], ['light-tab2'], ['page-Paydays'], ['dark-paid', 'night']].map(([s, v = 'dawn'], i) => [`ios-${i + 1}`, s, v]),
  ...[['ui-1-main'], ['ui-2-status'], ['ui-3-messages'], ['ui-paydays'], ['ui-1-main-dark', 'night']].map(([s, v = 'dawn'], i) => [`mac-${i + 1}`, s, v]),
];
const css = `*{margin:0;box-sizing:border-box}html,body{overflow:hidden}body{position:relative;color:#fff;font-family:system-ui,sans-serif;-webkit-font-smoothing:antialiased}
.range,.hills{position:absolute;left:0;width:100%}.phone{position:absolute;background:#0B0F18;box-shadow:0 0 0 calc(var(--w)*.0035) #5B6B85,0 40px 90px rgba(6,36,74,.45)}.phone img{display:block;width:100%;height:auto}
h1{font-weight:700;text-wrap:balance}p{font-weight:500;text-wrap:balance}`;
const phone = (n, w, x, y) => `<div class="phone" style="--w:${w}px;width:${w}px;left:${x}px;top:${y}px;padding:${w * .026}px;border-radius:${w * .162}px"><img src="${pic(n)}" style="border-radius:${w * .136}px"></div>`;
const sky = (v, last) => { const s = V[v].sky, end = s.at(-1)[0]; return `linear-gradient(180deg,${s.map(([o, c]) => `${c} ${(o / end * last).toFixed(1)}%`).join(',')})`; };
const land = (v, rx, rw, ry, hh) => [`<img class="range" src="${uri(range(V[v]))}" style="width:${rw}px;height:${rw * .175}px;max-width:none;left:${rx}px;bottom:${ry}px">`, `<img class="hills" src="${uri(hills(V[v]))}" style="height:${hh}px;bottom:0">`];

function store([, shot, big, small, v], i) {
  const [r, h] = land(v, -300 - i * 260, 3000, 300, 420);
  return [1320, 2868, 1, `<style>${css}body{width:1320px;height:2868px;background:${sky(v, 92)}}h1{position:absolute;top:150px;width:100%;text-align:center;font-size:148px;line-height:152px;letter-spacing:-.018em}p{position:absolute;top:490px;width:100%;text-align:center;font-size:54px;line-height:64px;letter-spacing:-.01em}</style>${r}${phone(shot, 1100, 110, 650)}${h}<h1>${big}</h1><p>${small}</p>`];
}
function ph([, shot, big, small, v, icon]) {
  const [r, h] = land(v, -420, 2100, 40, 150), two = shot.length > 1;
  const phones = two ? phone(shot[1], 330, 590, 130) + phone(shot[0], 330, 870, 60) : phone(shot[0], 400, 770, 64);
  const mark = icon ? `<img src="${uri(fs.readFileSync(path.join(ROOT, 'web/icon-512.png')), 'image/png')}" style="width:104px;border-radius:23.4px;margin-bottom:28px;display:block;box-shadow:0 12px 30px rgba(6,36,74,.35)">` : '';
  return [1270, 760, 2, `<style>${css}body{width:1270px;height:760px;background:${sky(v, 94)}}.copy{position:absolute;left:80px;top:0;bottom:${icon ? 190 : 170}px;width:${two ? 480 : 600}px;display:flex;flex-direction:column;justify-content:center}h1{font-size:72px;line-height:74px;letter-spacing:-.018em}p{margin-top:22px;font-size:27px;line-height:36px}</style>${r}${phones}${h}<div class="copy">${mark}<h1>${big}</h1><p>${small}</p></div>`];
}

function mac([, shot, big, small, v], i) {
  const [r, h] = land(v, -300 - i * 90, 2100, 50, 150);
  return [1280, 800, 1, `<style>${css}body{width:1280px;height:800px;background:${sky(v, 94)}}.copy{position:absolute;left:88px;top:0;bottom:170px;width:540px;display:flex;flex-direction:column;justify-content:center}h1{font-size:72px;line-height:76px;letter-spacing:-.018em}p{margin-top:20px;font-size:26px;line-height:36px}</style>${r}${h}<img src="${pic(shot)}" style="position:absolute;left:712px;top:104px;width:480px;border-radius:26px;box-shadow:0 0 0 1px rgba(6,20,44,.35),0 30px 70px rgba(6,36,74,.5)"><div class="copy"><h1>${big}</h1><p>${small}</p></div>`];
}

function readme([name, shot, v]) {
  const mac = name.startsWith('mac'), w = mac ? 640 : 400, [r, h] = land(v, mac ? -160 : -260, mac ? 960 : 920, mac ? 60 : 40, mac ? 110 : 84);
  const app = mac ? `<img src="${pic(shot)}" style="position:absolute;left:80px;top:94px;width:480px;border-radius:26px;box-shadow:0 24px 60px rgba(6,36,74,.45)">` : phone(shot, 300, 50, 26);
  return [w, 760, 1, `<style>${css}body{width:${w}px;height:760px;background:${sky(v, 94)}}</style>${r}${mac ? h + app : app + h}`];
}

const jobs = [...STORE.map((s, i) => [s[0], () => store(s, i)]), ...PH.map((s) => [s[0], () => ph(s)]), ...(want.includes('mac') ? MAC.map((s, i) => [s[0], () => mac(s, i), true]) : []), ...(want.includes('readme') ? README.map((s) => [s[0], () => readme(s), true]) : [])].filter(([n, , extra]) => extra || !want.length || want.includes(n));
fs.mkdirSync(out, { recursive: true });
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'stills-'));
const c = spawn(CHROME, ['--headless=new', '--hide-scrollbars', `--user-data-dir=${prof}`, '--remote-debugging-port=0', '--no-first-run', '--force-color-profile=srgb', ...(process.env.CI ? ['--no-sandbox'] : []), 'about:blank'], { stdio: 'ignore' });
try {
  let port; for (let i = 0; i < 480 && !port; i++) { try { port = fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch { await sleep(250); } }
  if (!port) throw new Error('Chrome did not start');
  let t; for (let i = 0; i < 240 && !t; i++) { try { t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === 'page'); } catch {} if (!t) await sleep(250); }
  const ws = new WebSocket(t.webSocketDebuggerUrl), q = new Map(); let id = 0; await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (m) => { const d = JSON.parse(m.data), w = q.get(d.id); if (w) { q.delete(d.id); d.error ? w[1](new Error(d.error.message)) : w[0](d.result); } };
  const send = (method, params = {}) => new Promise((r, x) => { q.set(++id, [r, x]); ws.send(JSON.stringify({ id, method, params })); });
  const { frameTree } = await send('Page.getFrameTree');
  for (const [name, make] of jobs) {
    const [width, height, deviceScaleFactor, html] = make();
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile: false });
    await send('Page.setDocumentContent', { frameId: frameTree.frame.id, html: `<!doctype html><meta charset="utf-8">${html}` });
    await send('Runtime.evaluate', { expression: 'Promise.all([...document.images].map((i) => i.decode()))', awaitPromise: true });
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(out, `${name}.png`), Buffer.from(data, 'base64')); console.log(name);
  }
  ws.close();
} finally { c.kill(); await sleep(400); fs.rmSync(prof, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
