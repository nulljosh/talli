// Runs web/sw.js with a pretend browser: answers are saved for offline use, and signing out drops them.
//   node tools/test-sign-out-cache.js
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const stores = new Map();
const handlers = {};
let online = true;
const caches = {
  open: async (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const store = stores.get(name);
    return {
      put: async (request, response) => { assert.strictEqual(request.method, 'GET', 'only reads can be saved'); store.set(request.url, response); },
      match: async (request) => store.get(request.url),
      addAll: async () => {},
    };
  },
  delete: async (name) => stores.delete(name),
  keys: async () => [...stores.keys()],
  match: async () => undefined,
};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../web/sw.js'), 'utf8'), {
  caches, URL, Response, JSON, Promise,
  fetch: async () => { if (!online) throw new Error('offline'); return new Response('{"paymentAmount":"$1.00"}'); },
  self: { location: { origin: 'https://talli.test' }, addEventListener: (name, fn) => { handlers[name] = fn; } },
});
const ask = async (pathname, method = 'GET') => {
  let answer;
  handlers.fetch({ request: { url: 'https://talli.test' + pathname, method, mode: 'cors' }, respondWith: (p) => { answer = p; } });
  return answer;
};
const settle = () => new Promise((done) => setTimeout(done, 5));

(async () => {
  await ask('/api/mobile'); await settle();
  await ask('/api/paid-status', 'POST'); await settle();
  online = false;
  assert.strictEqual((await ask('/api/mobile')).status, 200, 'offline shows the saved numbers');

  online = true;
  assert.strictEqual((await ask('/api/logout', 'POST')).status, 200);
  online = false;
  assert.strictEqual((await ask('/api/mobile')).status, 503, 'nothing is left after signing out');

  online = true; await ask('/api/mobile'); await settle(); online = false;
  await assert.rejects(() => ask('/api/logout', 'POST'));
  assert.strictEqual((await ask('/api/mobile')).status, 503, 'signing out with no connection drops them too');
  console.log('  [OK] signing out drops the saved answers');
})().catch((e) => { console.error('  [FAIL] ' + e.message); process.exit(1); });
