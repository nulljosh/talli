// A refused BCeID password is never tried again by itself: BCeID locks after a few.
const assert = require('assert');
const { createSignInGuard } = require('../src/signin-guard');
const scraper = require('../src/http-scraper');

(async () => {
  let clock = 1_000_000, calls = 0;
  const store = new Map();
  const make = () => createSignInGuard({
    load: async (u, k, f) => store.get(u + k) ?? f, save: async (u, k, d) => { store.set(u + k, d); }, secret: 's', now: () => clock,
  });
  const refuse = async () => { calls++; return { success: false, error: 'Invalid credentials. Please check your BCeID username and password.' }; };
  const accept = async () => { calls++; return { success: true }; };
  const flaky = async () => { calls++; return { success: false, error: 'Connection to BC Self-Serve timed out. Please try again.' }; };

  let g = make();
  for (let i = 0; i < 5; i++) await g.pull('u', 'old', refuse);
  assert.strictEqual(calls, 1, 'refused once, then never again');

  g = make(); // another server instance only has the store
  await g.pull('u', 'old', refuse);
  assert.strictEqual(calls, 1, 'the store remembers across instances');
  assert.ok(!JSON.stringify([...store]).includes('old'), 'the password is not in the store');

  assert.strictEqual((await g.signIn('u', 'old', refuse)).refused, true);
  assert.strictEqual(calls, 1, 'an app re-sending it within the hour is answered here');
  await g.signIn('u', 'new', accept);
  assert.strictEqual(calls, 2, 'a new password is tried at once');
  await g.pull('u', 'new', accept);
  assert.strictEqual(calls, 3);

  await g.pull('v', 'pw', refuse); clock += 61 * 60 * 1000;
  assert.strictEqual((await g.signIn('v', 'pw', accept)).success, true, 'after an hour they may try the same one, say after an unlock');
  assert.strictEqual((await g.pull('v', 'pw', accept)).success, true, 'and it works again from then on');

  calls = 0;
  await g.pull('w', 'pw', flaky); await g.pull('w', 'pw', flaky);
  assert.strictEqual(calls, 2, 'a timeout is not a refusal');

  calls = 0;
  const unclear = async () => { calls++; return { success: false, error: 'Invalid credentials.', unclear: true }; };
  await g.pull('x', 'pw', unclear); await g.pull('x', 'pw', unclear);
  assert.strictEqual(calls, 1, 'an unclear failure waits');
  clock += 61 * 60 * 1000;
  assert.strictEqual((await g.pull('x', 'pw', accept)).success, true, 'and is tried again after an hour');

  // The scraper's own retry loop: BC says no once, and that is the only attempt.
  let posts = 0;
  const page = (html, headers = {}) => new Response(html, { status: 200, headers: { 'content-type': 'text/html', ...headers } });
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, o = {}) => {
    const u = String(url);
    if ((o.method || 'GET') === 'POST') { posts++; return page('<form action="/x"><input name="user"><input name="password" type="password"></form>', { 'set-cookie': 'FAILREASON=1; path=/; domain=.gov.bc.ca' }); }
    if (/logon/i.test(u)) return page('<form method="post" action="https://logon7.gov.bc.ca/clp-cgi/logon.fcc"><input name="user"><input name="password" type="password"></form>');
    return page('<a href="https://logon7.gov.bc.ca/clp-cgi/int/logon.cgi">Sign in</a>');
  };
  const result = await scraper.fetchAllSections({ username: 'someone', password: 'wrong' }).finally(() => { globalThis.fetch = realFetch; });
  assert.strictEqual(result.success, false);
  assert.strictEqual(posts, 1, `one wrong password is sent once, not ${posts} times (${result.error})`);
  console.log('sign-in guard ok');
})().catch((e) => { console.error(e.message); process.exit(1); });
