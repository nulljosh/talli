// node launch/film/render.mjs <header|search|trailer> <folder> [scale=1] [every=1 | frames=0,150,299] [jobs=1]
// Writes the film's frames as numbered PNGs. ffmpeg turns them into the video (see .github/workflows/film.yml).
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import http from 'node:http'; import os from 'node:os'; import path from 'node:path';
const [film, out, ...rest] = process.argv.slice(2), opt = Object.fromEntries(rest.map((a) => a.split('=')));
const ROOT = path.resolve(import.meta.dirname, '../..'), scale = +(opt.scale ?? 1), jobs = +(opt.jobs ?? 1), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CHROME = process.env.CHROME ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find((p) => fs.existsSync(p));
const TYPES = { '.html': 'text/html', '.mjs': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg' };
const server = http.createServer((q, r) => {
  const f = path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (!f.startsWith(ROOT + path.sep) || !fs.existsSync(f)) return r.writeHead(404).end();
  r.writeHead(200, { 'content-type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
fs.mkdirSync(out, { recursive: true });

async function worker(j) {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'film-'));
  const c = spawn(CHROME, ['--headless=new', '--hide-scrollbars', '--mute-audio', `--user-data-dir=${prof}`, '--remote-debugging-port=0', '--no-first-run', '--force-color-profile=srgb', ...(process.env.CI ? ['--no-sandbox'] : []), 'about:blank'], { stdio: 'ignore' });
  try {
    let port; for (let i = 0; i < 720 && !port; i++) { try { port = fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch { await sleep(250); } }
    if (!port) throw new Error('Chrome did not start');
    let t; for (let i = 0; i < 240 && !t; i++) { try { t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === 'page'); } catch {} if (!t) await sleep(250); }
    const ws = new WebSocket(t.webSocketDebuggerUrl), q = new Map(); let id = 0; await new Promise((r) => (ws.onopen = r));
    ws.onmessage = (m) => { const d = JSON.parse(m.data), w = q.get(d.id); if (w) { q.delete(d.id); d.error ? w[1](new Error(d.error.message)) : w[0](d.result); } };
    const send = (method, params = {}) => new Promise((r, x) => { q.set(++id, [r, x]); ws.send(JSON.stringify({ id, method, params })); });
    const run = async (expression) => { const v = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (v.exceptionDetails) throw new Error(v.exceptionDetails.exception?.description ?? v.exceptionDetails.text); return v.result.value; };
    await send('Page.enable'); await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/launch/film/index.html?film=${film}` });
    let info; for (let i = 0; i < 480 && !info; i++) { info = await run('window.film && window.draw ? window.film : null').catch(() => null); if (!info) { const why = await run('window.failed ?? null').catch(() => null); if (why) throw new Error('the stage failed: ' + why); await sleep(250); } }
    if (!info) throw new Error('the stage did not load');
    await send('Emulation.setDeviceMetricsOverride', { width: info.w, height: info.h, deviceScaleFactor: scale, mobile: false });
    const list = opt.frames ? opt.frames.split(',').map(Number) : Array.from({ length: Math.ceil(info.frames / (opt.every ?? 1)) }, (_, i) => i * (opt.every ?? 1));
    for (let i = j; i < list.length; i += jobs) {
      await run(`draw(${list[i]})`);
      const { data } = await send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true });
      fs.writeFileSync(path.join(out, String(i).padStart(4, '0') + '.png'), Buffer.from(data, 'base64'));
      if (j === 0 && i % (jobs * 25) === 0) console.log(`${film} ${i}/${list.length}`);
    }
  } finally { c.kill(); await sleep(400); fs.rmSync(prof, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
}
const done = await Promise.allSettled(Array.from({ length: jobs }, (_, j) => worker(j))), bad = done.find((d) => d.status === 'rejected');
server.close(); if (bad) { console.error(bad.reason); process.exit(1); } process.exit(0);
