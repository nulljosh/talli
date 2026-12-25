const express = require('express');
const cors = require('cors');
const session = require('express-session');
const crypto = require('crypto');
const { avatarFor } = require('./avatar');
const rateLimit = require('express-rate-limit');
const blob = require('./_blob');
// src/scraper.js is Puppeteer, and it reads __dirname at import time -- neither
// works on Workers. Nothing in the production path needs it: attemptBCLogin and
// fetchAllSectionsWithHybridAuth both take the IS_PRODUCTION HTTP-only branch.
// Required on demand so importing this file stays Workers-safe.
const scraper = () => require('./scraper');
const { createCorsOptionsDelegate, parseAllowedOrigins } = require('./cors-utils');
const { parseCookies, unsealAuthPayload, setAuthCookie, clearAuthCookie } = require('./auth-cookie');
const { normalizeReadIds } = require('./read-ids');
const { attemptHttpLogin, fetchAllSections } = require('./http-scraper');
const widgetToken = require('./widget-token');
const { parseMessages, hasMoreMessages, countMessages } = require('./parse-messages');
const { nextPaymentDate, lastIssuedDate } = require('./pay-dates');
const helper = require('./programs/helper');
const { buildOpenData } = require('./programs/open-data');
const { chequeCalendar } = require('./calendar');
const { listProvinces } = require('./programs/provinces');
const { deriveBudget, cleanBudget } = require('./programs/budget');
const { deriveLife, cleanLife } = require('./programs/lifechange');
const { deriveWhatIf } = require('./programs/whatif');
const { deriveHousehold, cleanHousehold, withRentHistory } = require('./programs/household');
const { listRequests } = require('./programs/requests');
const { draftReply, messageKind } = require('./programs/reply');
const { deriveReconsideration } = require('./programs/reconsideration');
const { deriveMissedPayment } = require('./programs/missed');
const { deriveSupplements, cleanSupplements } = require('./programs/supplements');
const { deriveChanges } = require('./programs/changes');
const { deriveReport } = require('./programs/report');
const { deriveTaxes, estimateTax } = require('./programs/taxes');
const { deriveRdsp, cleanRdsp } = require('./programs/rdsp');
const { findBenefits, prefill: prefillFinder } = require('./programs/finder');
const { assistanceKind, hasPwd, moneyText, PROFILE_PROGRAMS, DEFAULT_MONTHLY_RATES, deriveIncome, deriveEarnings, deriveAssets, deriveYearReview, cleanEntries } = require('./programs/profiles');

const app = express();
const PORT = process.env.PORT || 3000;
// Set by wrangler.jsonc vars on the deployed Worker. The VERCEL check is kept
// only so a rollback to Vercel still behaves while DNS settles.
const IS_PRODUCTION = process.env.NODE_ENV === 'production' || !!process.env.VERCEL;

// esbuild leaves __dirname undeclared in the Workers bundle; Node always has
// it. Unlike a binding check this is correct during module evaluation, before
// any request scope exists.
const HAS_FS = typeof __dirname !== 'undefined';

// Serve a file from the Workers static-assets binding. Replaces res.sendFile --
// there is no filesystem on Workers. Falls back to disk locally, where
// `npm start` has no ASSETS binding.
async function serveAsset(res, pathname, status = 200) {
  const assets = globalThis.__cfEnv?.ASSETS;
  if (!assets) {
    if (!HAS_FS) return res.status(404).send('Not found');
    return res.status(status).sendFile(require('path').join(__dirname, '../web', pathname));
  }
  const upstream = await assets.fetch(new Request(`https://assets.local${pathname}`));
  const body = Buffer.from(await upstream.arrayBuffer());
  res.status(upstream.ok ? status : upstream.status);
  const type = upstream.headers.get('content-type');
  if (type) res.setHeader('Content-Type', type);
  res.send(body);
}

// Newest good data/results-*.json, or null. Local dev only -- this was three
// copies of the same block before, each a fallback for when the blob store has
// nothing. On Workers there is no filesystem, so it short-circuits.
function readLocalResults() {
  if (!HAS_FS) return null;
  const fs = require('fs');
  const path = require('path');
  const dataDir = path.join(__dirname, '../data');
  try {
    const files = fs.readdirSync(dataDir)
      .filter(f => f.startsWith('results-') && f.endsWith('.json'))
      .map(f => ({ path: path.join(dataDir, f), time: fs.statSync(path.join(dataDir, f)).mtime.getTime() }))
      .sort((a, b) => b.time - a.time);
    for (const file of files) {
      try {
        const data = JSON.parse(fs.readFileSync(file.path, 'utf8'));
        if (!hasErrors(data)) return data;
      } catch { /* skip bad file */ }
    }
  } catch { /* no data dir */ }
  return null;
}

// Fail fast if SESSION_SECRET missing in production
if (IS_PRODUCTION && !process.env.SESSION_SECRET) {
  throw new Error('SESSION_SECRET must be set in production. Refusing to start with random key.');
}
const ENCRYPTION_KEY = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const widgetTokenFor = (userId) => widgetToken.sign(ENCRYPTION_KEY, userId);
const verifyWidgetToken = (token) => widgetToken.verify(ENCRYPTION_KEY, token);
const BOOT_HAD_SESSION_SECRET = !!process.env.SESSION_SECRET;
const DEBUG = process.env.DEBUG === 'true' || process.env.NODE_ENV === 'development';
const PWD_APPROVED = process.env.PWD_APPROVED === 'true';
const PWD_MEDICAL_DONE = process.env.PWD_MEDICAL_DONE === 'true';
const PWD_DENIED = process.env.PWD_DENIED === 'true';
const PWD_DENIED_DATE = process.env.PWD_DENIED_DATE || null;
const PWD_RESUBMITTED = process.env.PWD_RESUBMITTED === 'true';
const DEFAULT_SESSION_MAX_AGE_MS = 2 * 60 * 60 * 1000; // 2 hours
const REMEMBER_ME_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const SESSION_IDLE_TIMEOUT_MS = 60 * 60 * 1000; // 1 hour
const LIVE_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const liveCache = new Map();
// userIds with a background portal scrape already running, so concurrent
// requests don't stampede myselfserve.gov.bc.ca with duplicate scrapes.
const inFlightRefresh = new Set();

// Debug logging helper
const log = (...args) => DEBUG && console.log(...args);

const { isDemoLogin, demoResults } = require('./demo');
const { createSignInGuard } = require('./signin-guard');

function deriveUserId(username) {
  return crypto.createHash('sha256').update(username).digest('hex').slice(0, 16);
}

function getSessionMaxAgeMs(req) {
  const maxAgeMs = Number(req?.session?.cookie?.maxAge);
  if (Number.isFinite(maxAgeMs) && maxAgeMs > 0) return maxAgeMs;
  return DEFAULT_SESSION_MAX_AGE_MS;
}

function persistAuthCookie(req, res) {
  if (!req?.session?.authenticated || !process.env.SESSION_SECRET) return;
  const maxAgeMs = getSessionMaxAgeMs(req);
  const payload = {
    authenticated: true,
    bceidUsername: req.session.bceidUsername,
    bceidPassword: req.session.bceidPassword,
    isDemo: req.session.isDemo || false,
    craProfile: req.session.craProfile,
    userId: req.session.userId,
    paidStatus: req.session.paidStatus || null,
    lastActivity: req.session.lastActivity || Date.now(),
    maxAgeMs,
    exp: Date.now() + maxAgeMs
  };
  setAuthCookie(res, payload, ENCRYPTION_KEY, {
    maxAgeMs,
    secure: IS_PRODUCTION,
    httpOnly: true,
    sameSite: 'Strict',
    path: '/'
  });
}

function clearAllAuthState(req, res, done) {
  clearAuthCookie(res, {
    secure: IS_PRODUCTION,
    httpOnly: true,
    sameSite: 'Strict',
    path: '/'
  });
  if (!req.session) {
    if (typeof done === 'function') done();
    return;
  }
  req.session.destroy((err) => {
    if (typeof done === 'function') done(err);
  });
}

// Encryption helpers for session credential storage. The BCeID password has to be
// stored (not just hashed) because the scraper re-authenticates with it on every
// live pull, so this is reversible AES-256-CBC, not a password hash. Key is derived
// from ENCRYPTION_KEY via scrypt (not used raw) so a leaked env var alone isn't a
// usable AES key, and a random IV per call means encrypting the same password twice
// produces different ciphertext.
const DERIVED_SALT = crypto.createHash('sha256').update(ENCRYPTION_KEY + 'talli-salt').digest().slice(0, 16);
const DERIVED_KEY = crypto.scryptSync(ENCRYPTION_KEY, DERIVED_SALT, 32);

function encrypt(text) {
  if (!text) return '';
  const algorithm = 'aes-256-cbc';
  const key = DERIVED_KEY;
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv(algorithm, key, iv);
  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  return iv.toString('hex') + ':' + encrypted; // IV stored alongside ciphertext, needed to decrypt
}

function decrypt(encrypted) {
  if (!encrypted) return '';
  try {
    const algorithm = 'aes-256-cbc';
    const key = DERIVED_KEY;
    const parts = encrypted.split(':');
    if (parts.length < 2 || !parts[0] || !parts[1]) return '';
    const iv = Buffer.from(parts[0], 'hex');
    const encryptedText = parts[1];
    const decipher = crypto.createDecipheriv(algorithm, key, iv);
    let decrypted = decipher.update(encryptedText, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  } catch {
    return '';
  }
}

function getCraProfile(req) {
  const profile = req.session?.craProfile || null;
  if (!profile) return null;
  return {
    connected: true,
    displayName: profile.displayName || 'CRA account',
    signInMethod: profile.signInMethod || 'CRA user ID and password',
    taxYear: profile.taxYear || String(new Date().getFullYear() - 1),
    province: profile.province || 'BC',
    lastConnectedAt: profile.lastConnectedAt || null
  };
}

function isPuppeteerUnavailableError(error) {
  return /Puppeteer auth unavailable/i.test(error?.message || '');
}

async function getHybridAuthCookies(username, password) {
  return scraper().getAuthenticatedCookies({
    username,
    password,
    headless: true
  });
}

// Map internal scraper errors to user-facing messages
function userFacingLoginError(internalError) {
  const msg = String(internalError || '').toLowerCase();
  if (msg.includes('password expired') || msg.includes('must be changed')) {
    return 'Your BCeID password has expired. Reset it at https://logon7.gov.bc.ca, then sign in again.';
  }
  if (msg.includes('invalid bceid credentials') ||
      msg.includes('login appears to have returned to the login page')) {
    return 'Invalid credentials. Please check your BCeID username and password.';
  }
  if (msg.includes('portal offline')) {
    return 'BC My Self Serve is offline for maintenance. Please try again later.';
  }
  if (msg.includes('session expired')) {
    return 'Session expired. Please sign in again.';
  }
  if (msg.includes('timeout') || msg.includes('econnreset') || msg.includes('fetch failed') ||
      msg.includes('http 50') || msg.includes('http 429')) {
    return 'Connection to BC Self-Serve timed out. Please try again.';
  }
  if (msg.includes('login form not found') || msg.includes('sign in link not found')) {
    return 'BC Self-Serve is temporarily unavailable. Please try again later.';
  }
  if (msg.includes('redirect loop')) {
    return 'BC Self-Serve login encountered an error. Please try again.';
  }
  if (msg.includes('smsession cookie not found')) {
    return 'Invalid credentials. Please check your BCeID username and password.';
  }
  return 'Unable to sign in. Please check your credentials and try again.';
}

function safeApiError(error, fallback) {
  const msg = String(error?.message || '').toLowerCase();
  if (msg.includes('session expired') || msg.includes('login page')) {
    return 'Session expired. Please sign in again.';
  }
  return fallback;
}

function isServiceUnavailableError(userFacingMsg) {
  const msg = String(userFacingMsg || '').toLowerCase();
  return msg.includes('temporarily unavailable') || msg.includes('offline for maintenance') || msg.includes('timed out') || msg.includes('encountered an error');
}

// Validate BC Self-Serve credentials with Puppeteer auth + HTTP fallback
async function attemptBCLogin(username, password) {
  if (!username || !password) return { success: false, error: 'Credentials required' };

  // On Vercel, skip Puppeteer entirely -- it will never work (function size limits)
  if (IS_PRODUCTION) {
    log(`[LOGIN] Vercel: using HTTP-only auth`);
    const result = await attemptHttpLogin(username, password);
    if (result?.success) return { success: true };
    const internalError = result?.error || 'HTTP-only login failed';
    log(`[LOGIN] HTTP auth failed: ${internalError}`);
    return { success: false, error: userFacingLoginError(internalError) };
  }

  try {
    await getHybridAuthCookies(username, password);
    return { success: true };
  } catch (error) {
    if (!isPuppeteerUnavailableError(error)) {
      log(`[LOGIN] Auth error: ${error.message}`);
      return { success: false, error: userFacingLoginError(error.message) };
    }

    log(`[LOGIN] Puppeteer unavailable, trying HTTP fallback`);
    const fallbackResult = await attemptHttpLogin(username, password);
    if (fallbackResult?.success) return { success: true };
    const internalError = fallbackResult?.error || 'HTTP-only login failed';
    log(`[LOGIN] HTTP fallback failed: ${internalError}`);
    return {
      success: false,
      error: userFacingLoginError(internalError)
    };
  }
}

// Every live pull goes through the guard, so a password BC refused is never sent twice (src/signin-guard.js).
const signInGuard = createSignInGuard({
  load: (...a) => loadUserBlob(...a), save: (...a) => saveUserBlob(...a), secret: ENCRYPTION_KEY,
});
const fetchAllSectionsWithHybridAuth = (username, password) =>
  signInGuard.pull(deriveUserId(username), password, () => pullAllSections(username, password));

async function pullAllSections(username, password) {
  // On Vercel, skip Puppeteer entirely -- it will never work (function size limits)
  if (IS_PRODUCTION) {
    log(`[SCRAPE] Vercel: using HTTP-only scrape`);
    const result = await fetchAllSections({ username, password });
    if (result?.success) return result;
    const internalError = result?.error || 'HTTP-only scrape failed';
    log(`[SCRAPE] HTTP scrape failed: ${internalError}`);
    return { success: false, error: userFacingLoginError(internalError), unclear: /smsession/i.test(internalError) };
  }

  try {
    const { cookies } = await getHybridAuthCookies(username, password);
    return await fetchAllSections({ cookies });
  } catch (error) {
    if (!isPuppeteerUnavailableError(error)) {
      log(`[SCRAPE] Auth error: ${error.message}`);
      return { success: false, error: userFacingLoginError(error.message) };
    }

    log(`[SCRAPE] Puppeteer unavailable, trying HTTP fallback`);
    const fallbackResult = await fetchAllSections({ username, password });
    if (fallbackResult?.success) return fallbackResult;

    const internalError = fallbackResult?.error || 'HTTP-only login failed';
    log(`[SCRAPE] HTTP fallback failed: ${internalError}`);
    return {
      success: false,
      error: userFacingLoginError(internalError)
    };
  }
}

const allowedOrigins = parseAllowedOrigins(
  process.env.CORS_ORIGINS,
  'http://localhost:3000,http://127.0.0.1:3000,https://talli.jaybulb.com'
);

// Federal-only mode (src/programs/finder.js, scope federal): the federal half of the benefit
// finder for anyone without a BC Self-Serve account. Public, stores nothing, rate limited.
const federalLimiter = rateLimit({ windowMs: 60 * 1000, max: 30, message: { error: 'Too many requests' }, standardHeaders: true, legacyHeaders: false });
app.get('/api/federal-finder', federalLimiter, (req, res) => res.json(findBenefits({}, { scope: 'federal' })));
app.post('/api/federal-finder', federalLimiter, express.json({ limit: '20kb' }), (req, res) => res.json(findBenefits(req.body?.answers || {}, { scope: 'federal' })));

// Open data (src/programs/open-data.js): the pay-date and rate tables as free JSON. Public, no
// key, readable from any website, so it is mounted BEFORE the app's CORS allow-list (which would
// reject other sites). Rate limited per IP; cached for an hour.
const openLimiter = rateLimit({ windowMs: 60 * 1000, max: 60, message: { error: 'Too many requests' }, standardHeaders: true, legacyHeaders: false });
const openRouter = express.Router();
openRouter.use(openLimiter);
const openRoute = (pick) => (req, res) => {
  res.set({ 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=3600' });
  res.json(pick(buildOpenData()));
};
const openHeader = (d) => ({ license: d.license, updated: d.updated });
openRouter.get('/', openRoute((d) => ({ ...openHeader(d), name: d.name, endpoints: {
  '/api/open/pay-dates': 'BC cheque issue dates',
  '/api/open/pay-dates.ics': 'The same dates as a calendar to subscribe to',
  '/api/open/rates': 'BC and federal rate tables and earnings limits',
  '/api/open/provinces': 'Alberta, Ontario and BC programs, with earnings rules',
  '/api/open/all': 'Everything in one file',
} })));
openRouter.get('/all', openRoute((d) => d));
openRouter.get('/pay-dates', openRoute((d) => ({ ...openHeader(d), ...d.payDates })));
openRouter.get('/pay-dates.ics', (req, res) => {
  res.set({ 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=3600', 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'inline; filename="bc-cheque-days.ics"' });
  res.send(chequeCalendar(buildOpenData().updated));
});
openRouter.get('/rates', openRoute((d) => ({ ...openHeader(d), bc: d.bc, federal: d.federal })));
openRouter.get('/provinces', openRoute((d) => ({ ...openHeader(d), provinces: d.provinces })));
app.set('trust proxy', 1);
app.use('/api/open', openRouter);

app.use(cors(createCorsOptionsDelegate(allowedOrigins)));
// A disallowed origin is a client error, not a server fault.
app.use((err, req, res, next) => {
  if (err && err.message === 'CORS origin not allowed') return res.status(403).json({ error: 'Origin not allowed' });
  next(err);
});

// Stripe webhook needs the raw body for signature verification, so it must be
// registered with express.raw() before the global express.json() below --
// once express.json() has run, the raw bytes are gone.
let stripeClient;
function getStripe() {
  if (!stripeClient) stripeClient = require('stripe')(process.env.STRIPE_SECRET_KEY);
  return stripeClient;
}
app.post('/api/stripe-webhook', express.raw({ type: 'application/json' }), async (req, res) => {
  let event;
  try {
    event = await getStripe().webhooks.constructEventAsync(req.body, req.headers['stripe-signature'], process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    log('[STRIPE] Webhook signature verification failed:', err.message);
    return res.status(400).json({ error: 'Webhook signature verification failed' });
  }

  try {
    if (['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(event.type)) {
      const payment = event.data.object;
      if (['paid', 'no_payment_required'].includes(payment.payment_status)) {
        const userId = payment.client_reference_id;
        if (!userId || !blob.available()) throw new Error('Payment user or storage missing');
        // Unlike saveUserBlob, this must throw on failure so Stripe retries delivery.
        await blob.putJSON(`${blobPrefix(userId)}/pro-status.json`, { isPro: true });
        log('[STRIPE] Pro unlocked:', userId);
      }
    }
  } catch (err) {
    log('[STRIPE] Fulfillment failed:', err.message);
    return res.status(500).json({ error: 'Payment could not be saved' });
  }

  res.status(200).json({ received: true });
});

app.use(express.json());
app.set('trust proxy', 1);

// Rate limiting for login attempts
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20, // 20 attempts per window (single-user app; session expiry causes frequent re-auth)
  message: 'Too many login attempts, please try again in 15 minutes',
  standardHeaders: true,
  legacyHeaders: false,
});

// Rate limiting for CPU-intensive scrape/submit operations
const scrapeLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 10, // 10 scrapes per hour
  message: 'Too many requests, please try again later',
  standardHeaders: true,
  legacyHeaders: false,
});

app.use(session({
  name: 'talli.sid',
  secret: ENCRYPTION_KEY,
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: IS_PRODUCTION, // HTTPS-only on Workers, HTTP OK on localhost
    httpOnly: true,
    sameSite: 'strict',
    maxAge: DEFAULT_SESSION_MAX_AGE_MS
  }
  // No store: MemoryStore per process locally and per isolate on Workers
}));

// THE LOGIN LOOP: express-session "splits the response" whenever Content-Length
// is set -- it writes body-minus-the-last-byte, saves the session, then writes
// that final byte. workerd's node:http bridge drops that trailing write, so on
// Workers every response from an authenticated request arrived one byte short:
// `{"authenticated":true,"username":"x"` with no closing brace. The dashboard's
// JSON.parse threw, it bounced to /login, login saw a valid session and sent it
// back to /app -- forever.
// ponytail: no Content-Length, no split. Workers responses are chunked anyway
// (the header never reached the wire), so dropping it costs nothing.
app.use((req, res, next) => {
  const setHeader = res.setHeader.bind(res);
  res.setHeader = (name, value) =>
    (String(name).toLowerCase() === 'content-length' ? res : setHeader(name, value));
  next();
});

if (IS_PRODUCTION && !process.env.SESSION_SECRET) {
  console.error('[CRITICAL] SESSION_SECRET is missing in production. Sessions will not persist across deploys. Set SESSION_SECRET in environment variables.');
} else if (!process.env.SESSION_SECRET) {
  log('[SESSION] Using random session secret (development mode). Sessions reset on restart.');
}

// Rehydrate server session from encrypted auth cookie (serverless-safe fallback)
app.use((req, res, next) => {
  if (req.session?.authenticated) return next();
  if (!process.env.SESSION_SECRET) return next();

  const cookies = parseCookies(req.headers.cookie);
  const authToken = cookies.talli_auth;
  if (!authToken) return next();

  const payload = unsealAuthPayload(authToken, ENCRYPTION_KEY);
  if (!payload || !payload.authenticated) {
    clearAuthCookie(res, { secure: IS_PRODUCTION, httpOnly: true, sameSite: 'Strict', path: '/' });
    return next();
  }

  if (payload.exp && Date.now() > payload.exp) {
    clearAuthCookie(res, { secure: IS_PRODUCTION, httpOnly: true, sameSite: 'Strict', path: '/' });
    return next();
  }

  // ponytail: dropped the uaHash pin -- iOS's default CFNetwork User-Agent
  // isn't guaranteed identical request to request, so this was silently
  // clearing valid sessions (flaky taps, read-state resetting on relaunch).
  // The cookie is already encrypted + HttpOnly + Secure + SameSite=Strict;
  // add device binding back only if a real session-theft threat shows up.
  req.session.authenticated = true;
  req.session.bceidUsername = payload.bceidUsername;
  req.session.bceidPassword = payload.bceidPassword;
  req.session.isDemo = !!payload.isDemo;
  req.session.craProfile = payload.craProfile;
  req.session.userId = payload.userId;
  req.session.paidStatus = payload.paidStatus || null;
  req.session.lastActivity = payload.lastActivity || Date.now();
  req.session.cookie.maxAge = Number(payload.maxAgeMs) || DEFAULT_SESSION_MAX_AGE_MS;
  return next();
});

// Session timeout middleware
app.use((req, res, next) => {
  if (req.session && req.session.authenticated) {
    const lastActivity = req.session.lastActivity || Date.now();
    const now = Date.now();
    const timeout = SESSION_IDLE_TIMEOUT_MS;

    if (now - lastActivity > timeout) {
      return clearAllAuthState(req, res, () => {
        return res.status(401).json({ error: 'Session expired. Please login again.' });
      });
    }

    req.session.lastActivity = now;
    persistAuthCookie(req, res);
  }
  next();
});

// CSRF origin check -- derives from the same CORS allowedOrigins list
const ALLOWED_ORIGINS = new Set(allowedOrigins);

app.use((req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
  const origin = req.headers.origin;
  if (origin) {
    if (ALLOWED_ORIGINS.has(origin)) return next();
    log(`[CSRF] Blocked request from origin: ${origin}`);
    return res.status(403).json({ error: 'Origin not allowed' });
  }
  // No Origin header -- check Referer as fallback (iOS apps, curl won't have either)
  const referer = req.headers.referer;
  if (referer) {
    try {
      const refOrigin = new URL(referer).origin;
      if (ALLOWED_ORIGINS.has(refOrigin)) return next();
      log(`[CSRF] Blocked request from referer: ${referer}`);
      return res.status(403).json({ error: 'Origin not allowed' });
    } catch { /* invalid referer URL, fall through */ }
  }
  // No Origin or Referer -- allow for non-browser clients (iOS native, curl, cron)
  // These are protected by session auth + cookie SameSite=Strict
  return next();
});

// Security headers (precomputed at startup)
// Must stay in sync with web/_headers (that one covers static assets, this one
// covers Worker-served routes like /app). 'unsafe-eval' is required: unified.html
// compiles its JSX in the browser with @babel/standalone -- without it the whole
// dashboard silently fails to boot, which is prod-only because this header is
// only set when IS_PRODUCTION.
// style-src must allow jaybulb.com: tokens.css @imports the
// canonical tokens.css from there, and blocking it takes the whole design system
// with it -- serif fallback, no colours, and a dark-mode toggle that does nothing
// because [data-theme="dark"] never defines a single variable.
const CSP_HEADER = "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://unpkg.com https://cdn.jsdelivr.net https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline' https://jaybulb.com; font-src 'self' data:; img-src 'self' data: blob: https:; connect-src 'self' https://myselfserve.gov.bc.ca https://cloudflareinsights.com; frame-ancestors 'self' https://jaybulb.com; object-src 'none'; base-uri 'self'";
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (IS_PRODUCTION) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    res.setHeader('Content-Security-Policy', CSP_HEADER);
  }
  next();
});

// Auth middleware
const requireAuth = (req, res, next) => {
  if (req.session.authenticated) {
    next();
  } else {
    serveAsset(res, '/login.html', 401);
  }
};

// Lightweight session check -- no BC Self-Serve roundtrip
app.get('/api/session-check', (req, res) => {
  if (req.session?.authenticated) {
    return res.json({ authenticated: true, userId: req.session.userId });
  }
  return res.status(401).json({ authenticated: false });
});

// Login endpoint - validate BC Self-Serve credentials
app.post('/api/login', loginLimiter, async (req, res) => {
  let { username, password, rememberMe } = req.body;
  let usedLocalEnvFallback = false;

  // Input validation
  if (username && (typeof username !== 'string' || username.length > 200)) {
    return res.status(400).json({ success: false, error: 'Invalid credentials' });
  }
  if (password && (typeof password !== 'string' || password.length > 200)) {
    return res.status(400).json({ success: false, error: 'Invalid credentials' });
  }
  if (username) username = username.trim();
  if (password) password = password.trim();

  // Local-only convenience: allow empty login to use .env credentials
  if ((!username || !password) && !IS_PRODUCTION) {
    username = process.env.BCEID_USERNAME;
    password = process.env.BCEID_PASSWORD;
    usedLocalEnvFallback = !!(username && password);
  }

  if (!username || !password) {
    return res.status(400).json({
      success: false,
      error: 'Username and password required'
    });
  }

  if (isDemoLogin(username, password)) {
    req.session.authenticated = true;
    req.session.isDemo = true;
    req.session.bceidUsername = username;
    req.session.userId = deriveUserId(username);
    req.session.lastActivity = Date.now();
    req.session.cookie.maxAge = DEFAULT_SESSION_MAX_AGE_MS;
    return req.session.save((saveError) => {
      if (saveError) return res.status(500).json({ success: false, error: 'Failed to create session. Please try again.' });
      persistAuthCookie(req, res);
      res.json({ success: true });
    });
  }

  try {
    if (!IS_PRODUCTION && !usedLocalEnvFallback) {
      // Local dev: if creds match .env, skip live validation
      const envUser = process.env.BCEID_USERNAME;
      const envPass = process.env.BCEID_PASSWORD;
      if (envUser && envPass && username === envUser && password === envPass) {
        log('[LOGIN] Local: Credentials match .env, skipping live validation');
      } else {
        log('[LOGIN] Local: Validating credentials with BC Self-Serve...');
        const result = await signInGuard.signIn(deriveUserId(username), password, () => attemptBCLogin(username, password));
        if (!result.success) {
          const status = isServiceUnavailableError(result.error) ? 503 : 401;
          log('[LOGIN] BC login validation failed:', result.error);
          return res.status(status).json({
            success: false,
            error: result.error || 'Unable to sign in. Please try again.'
          });
        }
      }
    } else if (!IS_PRODUCTION && usedLocalEnvFallback) {
      log('[LOGIN] Local: Using .env credentials fallback (no live validation)');
    } else {
      log('[LOGIN] Vercel: Validating credentials with BC Self-Serve...');
      const result = await signInGuard.signIn(deriveUserId(username), password, () => attemptBCLogin(username, password));
      if (!result.success) {
        const status = isServiceUnavailableError(result.error) ? 503 : 401;
        log('[LOGIN] Vercel: BC login validation failed:', result.error);
        return res.status(status).json({
          success: false,
          error: result.error || 'Unable to sign in. Please try again.'
        });
      }
    }

    // Store encrypted credentials in session
    req.session.authenticated = true;
    req.session.bceidUsername = username;
    req.session.bceidPassword = encrypt(password);
    const userId = deriveUserId(username);
    req.session.userId = userId;
    req.session.lastActivity = Date.now();

    // If "Remember Me" checked, extend session to 30 days
    if (rememberMe) {
      req.session.cookie.maxAge = REMEMBER_ME_MAX_AGE_MS;
      log('[LOGIN] Remember Me enabled - session extended to 30 days');
    } else {
      req.session.cookie.maxAge = DEFAULT_SESSION_MAX_AGE_MS;
    }

    req.session.save((saveError) => {
      if (saveError) {
        console.error('[LOGIN] Session save error:', saveError);
        return res.status(500).json({
          success: false,
          error: 'Failed to create session. Please try again.'
        });
      }
      persistAuthCookie(req, res);
      log('[LOGIN] Login successful');
      res.json({ success: true });
    });
  } catch (error) {
    console.error('[LOGIN] Error:', error);
    res.status(500).json({
      success: false,
      error: 'Login validation failed'
    });
  }
});

// Logout endpoint
app.post('/api/logout', (req, res) => {
  clearAllAuthState(req, res, (error) => {
    if (error) {
      console.error('[LOGOUT] Session destroy error:', error);
      return res.status(500).json({ success: false, error: 'Logout failed. Please retry.' });
    }
    res.json({ success: true });
  });
});

// Get current user info
app.get('/api/me', (req, res) => {
  if (!req.session || !req.session.authenticated) {
    return res.status(401).json({ authenticated: false });
  }
  res.json({
    authenticated: true,
    username: req.session.bceidUsername || 'User'
  });
});

app.get('/api/cra/summary', requireAuth, (req, res) => {
  const profile = getCraProfile(req);
  const currentTaxYear = String(new Date().getFullYear() - 1);
  const taxYear = profile?.taxYear || currentTaxYear;

  res.json({
    connected: !!profile,
    profile,
    taxYear,
    dtc: {
      readyToPrepare: true,
      uploadSupported: false,
      note: 'This phase prepares the T2201 draft and CRA task checklist. Final CRA submission still needs CRA My Account or certified tax software.'
    },
    tasks: [
      {
        id: 'slips',
        title: `Collect ${taxYear} tax slips`,
        status: profile ? 'ready' : 'connect',
        detail: 'Use CRA My Account to confirm T4A, T4, T5, RRSP, tuition, and benefit slips.'
      },
      {
        id: 'notices',
        title: 'Review notices and mail',
        status: profile ? 'ready' : 'connect',
        detail: 'Check Notice of Assessment, benefit letters, carry-forward balances, and CRA mail before filing.'
      },
      {
        id: 'dtc',
        title: 'Prepare DTC application',
        status: 'ready',
        detail: 'Generate a T2201 draft, then have a medical practitioner complete Part B before CRA upload.'
      },
      {
        id: 'filing',
        title: `File ${taxYear} return`,
        status: 'manual',
        detail: 'Use CRA My Account plus certified tax software or a tax preparer for final filing.'
      }
    ],
    links: [
      {
        label: 'CRA My Account',
        url: 'https://www.canada.ca/en/revenue-agency/services/e-services/cra-login-services.html'
      },
      {
        label: 'Disability Tax Credit',
        url: 'https://www.canada.ca/en/revenue-agency/services/tax/individuals/segments/tax-credits-deductions-persons-disabilities/disability-tax-credit.html'
      },
      {
        label: 'Auto-fill My Return',
        url: 'https://www.canada.ca/en/services/taxes/income-tax/personal-income-tax/how-file/tax-software/complete-return/auto-fill.html'
      }
    ],
    // T2201 draft artifacts came from tools/dtc_apply.py via child_process,
    // which never ran on serverless and cannot run on Workers. Route removed.
    artifacts: []
  });
});

app.post('/api/cra/connect', requireAuth, (req, res) => {
  const { displayName, signInMethod, taxYear, province } = req.body || {};

  if (displayName && (typeof displayName !== 'string' || displayName.length > 120)) {
    return res.status(400).json({ error: 'Invalid displayName' });
  }
  if (signInMethod && (typeof signInMethod !== 'string' || signInMethod.length > 120)) {
    return res.status(400).json({ error: 'Invalid signInMethod' });
  }
  if (taxYear && !/^\d{4}$/.test(String(taxYear))) {
    return res.status(400).json({ error: 'Invalid taxYear' });
  }
  if (province && (typeof province !== 'string' || province.length > 40)) {
    return res.status(400).json({ error: 'Invalid province' });
  }

  req.session.craProfile = {
    displayName: (displayName || req.session.bceidUsername || 'CRA account').trim(),
    signInMethod: (signInMethod || 'CRA user ID and password').trim(),
    taxYear: String(taxYear || new Date().getFullYear() - 1),
    province: (province || 'BC').trim(),
    lastConnectedAt: new Date().toISOString()
  };

  res.json({
    success: true,
    profile: getCraProfile(req)
  });
});

app.post('/api/cra/disconnect', requireAuth, (req, res) => {
  delete req.session.craProfile;
  res.json({ success: true });
});

// CRA tax filing status -- track which years have been filed
app.get('/api/cra/filing-status', requireAuth, async (req, res) => {
  try {
    const userId = req.session?.userId;
    const sessionData = req.session.filingStatus;
    if (sessionData) return res.json(sessionData);
    const data = await loadUserBlob(userId, 'filing-status', { filedYears: [] });
    req.session.filingStatus = data;
    res.json(data);
  } catch (err) {
    log('[FILING] GET error:', err.message);
    res.json({ filedYears: [] });
  }
});

app.post('/api/cra/filing-status', requireAuth, async (req, res) => {
  try {
    const { filedYears } = req.body;
    if (!Array.isArray(filedYears) || !filedYears.every(y => /^\d{4}$/.test(String(y)))) {
      return res.status(400).json({ error: 'filedYears must be array of year strings' });
    }
    const userId = req.session?.userId;
    const data = { filedYears, updatedAt: new Date().toISOString() };
    req.session.filingStatus = data;
    await saveUserBlob(userId, 'filing-status', data);
    res.json(data);
  } catch (err) {
    log('[FILING] POST error:', err.message);
    res.status(500).json({ error: 'Failed to save filing status' });
  }
});

// /api/cra/dtc/prepare removed: it shelled out to python3 tools/dtc_apply.py,
// which has never worked in production (no python on @vercel/node, none on
// Workers). Run tools/dtc_apply.py directly if the T2201 draft is needed.

let lastCheckResult = null;
let isChecking = false;

// Benefits screener (public, no auth). The assets binding serves /screen ->
// screen.html on its own; this route only exists for `npm start` locally.
app.get('/screen', (req, res) => serveAsset(res, '/screen.html'));

// Public info summary endpoint — reads from Blob cache (auth required)
app.get('/api/info', requireAuth, async (req, res) => {
  try {
    const userId = req.session?.userId;
    let data = null;

    if (IS_PRODUCTION) {
      if (!userId) return res.status(401).json({ error: 'Missing user session' });
      const stored = await loadUserBlob(userId, 'results', null);
      if (stored) data = stored.data || stored;
    }

    // Local: use in-memory or file fallback
    if (!data && lastCheckResult && lastCheckResult.success) {
      data = lastCheckResult;
    }

    if (!data) data = readLocalResults();

    if (!data || !data.sections) {
      return res.status(404).json({ error: 'No cached data available. Run a scrape first.' });
    }

    // Extract payment info
    const paymentSection = data.sections['Payment Info'];
    let nextAmount = null;
    let nextDate = null;

    if (paymentSection && paymentSection.tableData) {
      for (const row of paymentSection.tableData) {
        const amtMatch = row.match(/(?:(?:payment\s+)?amount|cheque(?:\s+amount)?|monthly\s+(?:amount|benefit)|next\s+payment)[:\s]+(\$[\d,]+(?:\.\d{2})?)/i)
          || row.match(/(\$\d{1,3}(?:,\d{3})+(?:\.\d{2})?)/);
        if (amtMatch) nextAmount = amtMatch[1];
        const dateMatch = row.match(/(\d{4}\s*\/\s*[A-Z]{3}\s*\/\s*\d{2})/);
        if (dateMatch && !nextDate) nextDate = dateMatch[1];
      }
      // Also check allText for date
      if (!nextDate && paymentSection.allText) {
        for (const line of paymentSection.allText) {
          const m = line.match(/(\d{4}\s*\/\s*[A-Z]{3}\s*\/\s*\d{2})/);
          if (m) { nextDate = m[1]; break; }
        }
      }
    }

    // Extract message count -- same parser as the rendered list, so the badge
    // count and the Messages tab can never disagree.
    const messagesSection = data.sections['Messages'];
    const unreadCount = countMessages((messagesSection && messagesSection.allText) || []);

    // Extract active benefits from payment section
    const activeBenefits = [];
    if (paymentSection && paymentSection.allText) {
      for (const line of paymentSection.allText) {
        if (line.match(/income assistance/i)) activeBenefits.push('Income Assistance');
        if (line.match(/disability/i)) activeBenefits.push('Disability Assistance');
      }
    }
    if (activeBenefits.length === 0) activeBenefits.push('Income Assistance');

    // Extract monthly reports
    const reportsSection = data.sections['Monthly Reports'];
    let monthlyReports = null;
    if (reportsSection && reportsSection.success) {
      monthlyReports = {
        periods: reportsSection.periods || [],
        statuses: reportsSection.statuses || [],
        reportCount: (reportsSection.reportLinks || []).length,
        hasDetail: !!reportsSection.detailData
      };
    }

    res.set('Cache-Control', 'private, max-age=300');
    res.json({
      nextPayment: {
        amount: nextAmount || 'Unknown',
        date: nextDate || 'Unknown'
      },
      unreadMessages: unreadCount,
      activeBenefits: [...new Set(activeBenefits)],
      monthlyReports,
      lastUpdated: data.timestamp || data.checkedAt || new Date().toISOString()
    });
  } catch (error) {
    console.error('[INFO] Error:', error);
    res.status(500).json({ error: safeApiError(error, 'Failed to load account info') });
  }
});

// Root: auto-login on localhost if .env creds available, otherwise landing/login
app.get('/', async (req, res) => {
  // Already authenticated
  if (req.session && req.session.authenticated) {
    return res.redirect('/app');
  }

  // Local dev: auto-authenticate with .env credentials (skip browser validation)
  if (!IS_PRODUCTION) {
    const username = process.env.BCEID_USERNAME;
    const password = process.env.BCEID_PASSWORD;
    if (username && password) {
      req.session.authenticated = true;
      req.session.bceidUsername = username;
      req.session.bceidPassword = encrypt(password);
      req.session.userId = deriveUserId(username);
      req.session.lastActivity = Date.now();
      req.session.cookie.maxAge = DEFAULT_SESSION_MAX_AGE_MS;
      log('[AUTO-LOGIN] Local dev: authenticated with .env credentials');
      return req.session.save((saveError) => {
        if (saveError) {
          console.error('[AUTO-LOGIN] Session save error:', saveError);
          return res.redirect('/login.html');
        }
        persistAuthCookie(req, res);
        return res.redirect('/app');
      });
    }
  }

  // Vercel's route table mapped "^/$" straight to landing.html, so that is what
  // production has always served here -- a 200, not a redirect. Workers'
  // _redirects cannot rewrite (a 200 rule comes back as a 307), so the Worker
  // serves it.
  return serveAsset(res, '/landing.html');
});

// Serve dashboard (require login). /unified and /unified.html are listed in
// run_worker_first so the assets binding cannot hand the shell out unauthenticated.
app.get(['/app', '/unified', '/unified.html'], async (req, res) => {
  if (!req.session || !req.session.authenticated) {
    return res.redirect('/login.html');
  }
  res.setHeader('Cache-Control', 'no-store');
  return serveAsset(res, '/unified.html');
});

// Static files come from the Workers assets binding (see wrangler.jsonc), not
// from disk. /app and /api/* still route here because they are not files in
// web/, so the "don't let index.html bypass auth" property is preserved.
// /data/* is gone with the python T2201 artifacts it used to serve.
// Local dev only -- on Workers there is no filesystem and the assets binding
// has already served anything under web/ before the request reaches Express.
if (HAS_FS) {
  app.use(express.static(require('path').join(__dirname, '../web'), {
    index: false, // Don't serve index.html as default
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('.html')) {
        res.setHeader('Cache-Control', 'no-cache');
      }
    }
  }));
}

app.get('/api', requireAuth, (req, res) => {
  res.json({ status: 'ok' });
});

app.get('/api/health', (req, res) => {
  // ponytail: booleans only, never values -- this is how we tell whether the
  // Worker actually populated process.env (see the login-loop bug).
  res.json({
    status: 'ok',
    envAtBoot: { isProduction: IS_PRODUCTION, hasSecret: BOOT_HAD_SESSION_SECRET },
    envNow: { nodeEnv: process.env.NODE_ENV || null, hasSecret: !!process.env.SESSION_SECRET }
  });
});


// Summary endpoint for OpenClaw integration
app.get('/api/widget-token', requireAuth, (req, res) => {
  res.json({ token: widgetTokenFor(req.session.userId) });
});

app.get('/api/summary', async (req, res) => {
  try {
    // Check for API token (header only -- query strings leak in logs/referrers).
    // A per-user widget token reads that user's own data; the old shared
    // API_TOKEN still reads the single legacy cache so existing widgets keep working.
    const apiToken = req.headers['x-api-token'];
    const widgetUserId = verifyWidgetToken(apiToken);
    const expectedToken = process.env.API_TOKEN;
    const isLegacy = !widgetUserId && expectedToken && apiToken && apiToken.length === expectedToken.length
      && crypto.timingSafeEqual(Buffer.from(apiToken), Buffer.from(expectedToken));

    if (!widgetUserId && !isLegacy) {
      return res.status(401).json({ error: 'Invalid API token' });
    }

    // Get latest data (same logic as /api/latest but simplified)
    let data = null;

    if (widgetUserId) {
      data = await loadUserBlob(widgetUserId, 'results', null);
    } else if (blob.available()) {
      try {
        data = await blob.getJSON('chequecheck-cache/results.json');
      } catch (err) {
        log('[SUMMARY] Blob read failed:', err.message);
      }
    }

    // Fallback to local files
    if (!data) data = readLocalResults();

    if (!data || !data.sections) {
      return res.status(404).json({ error: 'No data available' });
    }

    // Extract payment info
    const paymentSection = data.sections['Payment Info'];
    let totalPayment = null;
    let supportAmount = null;
    let shelterAmount = null;

    if (paymentSection && paymentSection.tableData) {
      const totalRow = paymentSection.tableData.find(row =>
        /amount|cheque|monthly|next\s+payment/i.test(row)
      );
      if (totalRow) {
        const match = totalRow.match(/\$[\d,]+(?:\.\d{2})?/);
        if (match) totalPayment = match[0];
      }

      paymentSection.tableData.forEach(row => {
        if (row.includes('Support')) {
          const match = row.match(/\$[\d,]+\.\d{2}/);
          if (match) supportAmount = match[0];
        }
        if (row.includes('SHELTER')) {
          const match = row.match(/\$[\d,]+\.\d{2}/);
          if (match) shelterAmount = match[0];
        }
      });
    }

    // Extract messages count -- shared parser, see note above.
    const messagesSection = data.sections.Messages;
    const messageCount = countMessages((messagesSection && messagesSection.allText) || []);

    // Extract notifications
    const notificationsSection = data.sections.Notifications;
    const hasNotifications = notificationsSection && notificationsSection.allText
      ? notificationsSection.allText.some(n => !n.includes('no notifications'))
      : false;

    // Extract service requests count
    const requestsSection = data.sections['Service Requests'];
    const requestCount = requestsSection && requestsSection.allText
      ? requestsSection.allText.filter(r => r.match(/^\s*!?\s*\d{4}\s*\/\s*[A-Z]{3}\s*\/\s*\d{2}/)).length
      : 0;

    // Build clean response
    const summary = {
      payment: {
        total: totalPayment,
        support: supportAmount,
        shelter: shelterAmount
      },
      counts: {
        messages: messageCount,
        notifications: hasNotifications ? 1 : 0,
        requests: requestCount
      },
      lastUpdated: data.timestamp,
      status: 'ok',
      pwd_approved: PWD_APPROVED
    };
    if (widgetUserId) {
      const pwdProfile = await loadUserBlob(widgetUserId, 'pwd-profile', null).catch(() => null);
      const cdbProfile = await loadUserBlob(widgetUserId, 'cdb-profile', null).catch(() => null);
      const cgebProfile = await loadUserBlob(widgetUserId, 'cgeb-profile', null).catch(() => null);
      summary.pwd_approved = hasPwd(pwdProfile, PWD_APPROVED);
      summary.income = deriveIncome(pwdProfile, cdbProfile, new Date(), cgebProfile, portalPwd(data));
    }

    res.json(summary);
  } catch (error) {
    console.error('[SUMMARY] Error:', error);
    res.status(500).json({ error: safeApiError(error, 'Failed to load summary') });
  }
});


// Helper: get decrypted credentials from session
function getSessionCredentials(req) {
  if (!req.session || !req.session.authenticated || req.session.isDemo) return null;
  const username = req.session.bceidUsername;
  const password = decrypt(req.session.bceidPassword);
  if (!username || !password) return null;
  return { username, password };
}

// Merge auto-detected filed-report months from a live scrape into the user's
// report-status Blob. Union only: never deletes a user-confirmed month.
async function mergeScrapedReportMonths(req, userId, scrapeResult) {
  const scraped = scrapeResult?.sections?.['Monthly Reports']?.reportMonths;
  if (!scraped || Object.keys(scraped).length === 0) return;

  const existing = req.session?.reportStatus?.reportMonths
    ? req.session.reportStatus
    : await loadUserBlob(userId, 'report-status', { reportMonths: {} });
  const cleared = existing.clearedMonths || {};
  const merged = { reportMonths: { ...(existing.reportMonths || {}) }, clearedMonths: { ...cleared } };

  let added = 0;
  for (const [month, ts] of Object.entries(scraped)) {
    // Respect manual un-toggles: a tombstoned month is never resurrected by a scrape.
    if (!merged.reportMonths[month] && !cleared[month]) {
      merged.reportMonths[month] = ts;
      added += 1;
    }
  }
  if (added === 0) return;

  if (req.session) req.session.reportStatus = merged;
  await saveUserBlob(userId, 'report-status', merged);
  log(`[REPORT] Merged ${added} scraped report month(s) for user ${userId}`);
}

// Helper: try live HTTP scrape, fall back to Blob cache, fall back to local files
// Workers cancels un-awaited promises once the response is sent, so a
// fire-and-forget scrape or Blob write silently never landed: the stored
// results froze and Messages went stale. waitUntil (set in worker/bindings.mjs)
// keeps the isolate alive until the work finishes; under plain Node it's absent
// and the promise just runs.
function keepAlive(promise) {
  globalThis.__cfWaitUntil?.(promise);
  return promise;
}

function persistScrape(req, userId, checkResult, result) {
  return Promise.all([
    saveUserBlob(userId, 'results', checkResult).catch(err => log('[API] Blob persist failed:', err.message)),
    mergeScrapedReportMonths(req, userId, result).catch(err => log('[API] Report-month merge failed:', err.message)),
  ]);
}

async function fetchOrLoadData(req, { allowLiveScrape = true } = {}) {
  if (req.session?.isDemo) return { source: 'demo', data: demoResults() };
  const creds = getSessionCredentials(req);
  const userId = req.session?.userId;

  // Check per-user TTL cache
  if (userId && liveCache.has(userId)) {
    const cached = liveCache.get(userId);
    if (Date.now() - cached.ts < LIVE_CACHE_TTL_MS) {
      log('[API] Returning cached live result for user', userId);
      return cached.result;
    }
    liveCache.delete(userId);
  }

  // Background refresh helper: runs the live scrape without blocking the response,
  // and updates the TTL cache + Blob for the next request.
  //
  // Deliberately NOT gated on `allowLiveScrape`. That flag exists only to keep
  // slow endpoints (/api/mobile) from *blocking* on a 60-90s portal scrape --
  // gating this fire-and-forget path on it too meant /api/mobile never
  // refreshed the cache at all, so the iOS Messages tab could pull-to-refresh
  // forever and never see a new portal message.
  function refreshLiveInBackground() {
    if (!creds) return;
    // One scrape per user at a time: without this, every request that arrives
    // while the TTL cache is cold spawns another concurrent portal scrape.
    if (userId) {
      if (inFlightRefresh.has(userId)) return;
      inFlightRefresh.add(userId);
    }
    keepAlive(fetchAllSectionsWithHybridAuth(creds.username, creds.password).then(result => {
      if (result && result.success) {
        log('[API] Background live HTTP scrape succeeded');
        lastCheckResult = { ...result, checkedAt: new Date().toISOString() };
        if (userId) {
          liveCache.set(userId, { ts: Date.now(), result: { source: 'live', data: result } });
        }
        return persistScrape(req, userId, lastCheckResult, result);
      } else {
        log('[API] Background live scrape returned failure:', result?.error);
      }
    }).catch(err => log('[API] Background live scrape failed:', err.message))
      .finally(() => { if (userId) inFlightRefresh.delete(userId); }));
  }

  // Stale-while-revalidate: if we already have cached data (Blob/in-memory), return it
  // immediately and refresh live in the background instead of blocking the response
  // on a fresh ~30s scrape. Only block on a live scrape when there is no cache at all
  // (e.g. first login ever for this user).
  const blobData = await loadUserBlob(userId, 'results', null);
  if (blobData) {
    refreshLiveInBackground();
    log('[API] Returning data from Vercel Blob (refreshing live in background)');
    return { source: 'vercel-blob', data: blobData };
  }

  // No cache yet: block on a live HTTP scrape (45s timeout)
  if (creds && allowLiveScrape) {
    try {
      log('[API] No cache available, attempting live HTTP scrape...');
      const result = await Promise.race([
        fetchAllSectionsWithHybridAuth(creds.username, creds.password),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Live scrape timeout')), 45000))
      ]);
      if (result && result.success) {
        log('[API] Live HTTP scrape succeeded');
        lastCheckResult = { ...result, checkedAt: new Date().toISOString() };
        keepAlive(persistScrape(req, userId, lastCheckResult, result));
        const liveResult = { source: 'live', data: result };
        if (userId) {
          liveCache.set(userId, { ts: Date.now(), result: liveResult });
        }
        return liveResult;
      }
      log('[API] Live scrape returned failure:', result?.error);
    } catch (err) {
      log('[API] Live scrape failed:', err.message);
    }
  }

  // Fall back to in-memory
  if (lastCheckResult && lastCheckResult.success && !hasErrors(lastCheckResult)) {
    return { source: 'in-memory', data: lastCheckResult };
  }

  // Fall back to local files
  const local = readLocalResults();
  if (local) return { source: 'local-file', data: local };

  return null;
}

app.get('/api/latest', requireAuth, async (req, res) => {
  try {
    log('[API] /api/latest called');
    const userId = req.session?.userId;
    const savedPwd = await loadUserBlob(userId, 'pwd-profile', {}).catch(() => ({}));
    const pwdProfile = { status: 'approved', ...savedPwd };
    const rdspProfile = await loadUserBlob(userId, 'rdsp-profile', { status: 'pending' }).catch(() => ({ status: 'pending' }));
    const cdbProfile = await loadUserBlob(userId, 'cdb-profile', { status: 'approved' }).catch(() => ({ status: 'approved' }));
    const cgebProfile = await loadUserBlob(userId, 'cgeb-profile', { status: 'pending' }).catch(() => ({ status: 'pending' }));
    const earningsProfile = await loadUserBlob(userId, 'earnings-profile', null).catch(() => null);
    const expensesProfile = await loadUserBlob(userId, 'expenses-profile', null).catch(() => null);
    const uiConfig = {
      // the official cheque issue date (src/pay-dates.js), so the dashboard never guesses
      nextDate: nextPaymentDate(new Date()),
      pwdApproved: hasPwd(pwdProfile, PWD_APPROVED),
      assistance: assistanceKind(savedPwd),
      pwdMedicalDone: pwdProfile.status === 'medical_done' || pwdProfile.status === 'approved' || PWD_MEDICAL_DONE,
      pwdStatus: PWD_RESUBMITTED ? 'resubmitted' : PWD_DENIED ? 'denied' : pwdProfile.status,
      pwdDeniedDate: pwdProfile.deniedDate || PWD_DENIED_DATE,
      pwdSubmittedDate: pwdProfile.submittedDate || null,
      rdspStatus: rdspProfile.status,
      rdspAccountOpenedDate: rdspProfile.accountOpenedDate || null,
      rdspAccountNumber: rdspProfile.accountNumber || null,
      cdbStatus: cdbProfile.status,
      cdbAppliedDate: cdbProfile.appliedDate || null,
      cdbApprovalDate: cdbProfile.approvalDate || null,
      cdbMonthlyAmount: cdbProfile.monthlyAmount || null,
      cdbRetroactiveEligible: cdbProfile.retroactiveEligible || false,
      cgeb: cgebProfile,
      income: await rememberIncome(req, userId, deriveIncome(pwdProfile, cdbProfile, new Date(), cgebProfile)),
      earnings: deriveEarnings(earningsProfile, new Date(), (await loadUserBlob(userId, 'household-profile', {}).catch(() => ({}))).type || 'single'),
      assets: deriveAssets(await loadUserBlob(userId, 'assets-profile', null).catch(() => null)),
      yearReview: deriveYearReview({ pwd: pwdProfile, cdb: cdbProfile, cgeb: cgebProfile, earnings: earningsProfile, expenses: expensesProfile }),
    };

    const result = await fetchOrLoadData(req);
    if (result) {
      uiConfig.income = deriveIncome(pwdProfile, cdbProfile, new Date(), cgebProfile, portalPwd(result.data));
      uiConfig.yearReview = deriveYearReview({ pwd: pwdProfile, cdb: cdbProfile, cgeb: cgebProfile, earnings: earningsProfile, expenses: expensesProfile, portalPwd: portalPwd(result.data) });
      return res.json({ file: result.source, data: result.data, uiConfig });
    }

    res.status(404).json({ cached: false, message: 'No data available. Login and try again.' });
  } catch (error) {
    console.error('[API] /api/latest error:', error);
    res.status(500).json({ error: safeApiError(error, 'Failed to load latest data') });
  }
});

// Helper to check if scraped data has errors
function hasErrors(data) {
  if (!data || !data.sections) return true;
  const sections = Object.values(data.sections);
  return sections.some(section => section && section.error);
}

const LEGAL_CATEGORY_CONFIG = [
  {
    name: 'housing',
    description: 'Issues with tenancy, landlords, rent, or eviction process.',
    keywords: ['rent', 'landlord', 'eviction', 'tenant'],
    nextSteps: [
      'Contact the Residential Tenancy Branch (RTB) to confirm dispute deadlines.',
      'Gather notices, payment receipts, and written communication with your landlord.'
    ],
    resources: [
      {
        name: 'Residential Tenancy Branch (RTB)',
        url: 'https://www2.gov.bc.ca/gov/content/housing-tenancy/residential-tenancies',
        description: 'BC tenancy rules, dispute process, and timelines.'
      }
    ]
  },
  {
    name: 'employment',
    description: 'Problems related to work conditions, wages, hours, or termination.',
    keywords: ['job', 'fired', 'wages', 'hours'],
    nextSteps: [
      'Write down dates, hours worked, and communication from your employer.',
      'Review BC employment standards for pay, overtime, and termination rules.'
    ],
    resources: [
      {
        name: 'BC Employment Standards',
        url: 'https://www2.gov.bc.ca/gov/content/employment-business/employment-standards-advice/employment-standards',
        description: 'Official BC employment standards guidance and complaint info.'
      }
    ]
  },
  {
    name: 'disability',
    description: 'Disability supports, accommodations, PWD status, or tax-credit issues.',
    keywords: ['pwd', 'disability', 'accommodation', 'dtc'],
    nextSteps: [
      'Request written reasons for any denial or delay in disability supports.',
      'Prepare medical documentation that describes functional impact.'
    ],
    resources: [
      {
        name: 'BC Disability Assistance (PWD)',
        url: 'https://www2.gov.bc.ca/gov/content/family-social-supports/income-assistance/on-assistance/disability-assistance',
        description: 'PWD eligibility and application details.'
      },
      {
        name: 'CRA Disability Tax Credit (DTC)',
        url: 'https://www.canada.ca/en/revenue-agency/services/tax/individuals/segments/tax-credits-deductions-persons-disabilities/disability-tax-credit.html',
        description: 'Federal DTC criteria and application process.'
      }
    ]
  },
  {
    name: 'benefits',
    description: 'Income assistance, welfare, EI, or benefit payment decisions.',
    keywords: ['ia', 'income assistance', 'welfare', 'ei'],
    nextSteps: [
      'Request an internal review with your worker as soon as possible.',
      'Keep copies of letters, payment history, and report submissions.'
    ],
    resources: [
      {
        name: 'BC Income Assistance',
        url: 'https://www2.gov.bc.ca/gov/content/family-social-supports/income-assistance',
        description: 'BC income and disability assistance program information.'
      }
    ]
  },
  {
    name: 'family',
    description: 'Family law issues including custody, child support, and separation.',
    keywords: ['custody', 'child', 'support', 'divorce'],
    nextSteps: [
      'Document current parenting and support arrangements in writing.',
      'Check family dispute resolution or legal aid options before court.'
    ],
    resources: [
      {
        name: 'BC Family Law',
        url: 'https://www2.gov.bc.ca/gov/content/life-events/divorce/family-justice',
        description: 'Family justice services and family law guidance in BC.'
      }
    ]
  }
];

function escapeRegex(input) {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function countKeywordHits(text, keyword) {
  if (!keyword) return 0;
  const escaped = escapeRegex(keyword.toLowerCase());
  const pattern = keyword.includes(' ')
    ? new RegExp(escaped, 'g')
    : new RegExp(`\\b${escaped}\\b`, 'g');
  const matches = text.match(pattern);
  return matches ? matches.length : 0;
}

function analyzeLegalDescription(description) {
  const normalized = String(description || '').toLowerCase();
  const matched = [];

  for (const category of LEGAL_CATEGORY_CONFIG) {
    let hitCount = 0;
    for (const keyword of category.keywords) {
      hitCount += countKeywordHits(normalized, keyword);
    }
    if (hitCount > 0) {
      matched.push({ ...category, hitCount });
    }
  }

  matched.sort((a, b) => b.hitCount - a.hitCount);

  const categories = matched.map((category) => ({
    name: category.name.charAt(0).toUpperCase() + category.name.slice(1),
    confidence: Number(Math.min(0.99, 0.35 + (category.hitCount * 0.15)).toFixed(2)),
    description: category.description
  }));

  const nextSteps = [];
  const stepSet = new Set();
  matched.forEach((category) => {
    category.nextSteps.forEach((step) => {
      if (!stepSet.has(step)) {
        stepSet.add(step);
        nextSteps.push(step);
      }
    });
  });

  if (nextSteps.length === 0) {
    nextSteps.push('Write a timeline of what happened and save all related documents.');
    nextSteps.push('Contact BC Legal Aid or a legal advocate for issue-specific guidance.');
  }

  const resources = [];
  const resourceUrls = new Set();
  matched.forEach((category) => {
    category.resources.forEach((resource) => {
      if (!resourceUrls.has(resource.url)) {
        resourceUrls.add(resource.url);
        resources.push(resource);
      }
    });
  });

  if (resources.length === 0) {
    resources.push({
      name: 'BC Legal Aid',
      url: 'https://lss.bc.ca',
      description: 'Legal information and help finding legal services in BC.'
    });
    resources.push({
      name: 'BC Ombudsperson',
      url: 'https://bcombudsperson.ca',
      description: 'Oversight and complaint process for public service decisions.'
    });
  }

  return { categories, nextSteps, resources };
}

app.get('/api/status', requireAuth, (req, res) => {
  if (!lastCheckResult) {
    return res.json({
      checked: false,
      message: 'No checks performed yet. Use /check to run a check.'
    });
  }

  res.json(lastCheckResult);
});

// DTC Eligibility Screener endpoint
app.post('/api/dtc/screen', (req, res) => {
  const { answers } = req.body;

  if (!answers || typeof answers !== 'object') {
    return res.status(400).json({ error: 'Missing or invalid answers' });
  }

  try {
    const results = calculateDTCEligibility(answers);
    res.json(results);
  } catch (err) {
    console.error('[API] DTC screening error:', err);
    res.status(500).json({ error: 'Failed to calculate eligibility' });
  }
});

app.post('/api/legal', requireAuth, (req, res) => {
  const { description } = req.body || {};
  if (typeof description !== 'string' || !description.trim()) {
    return res.status(400).json({ error: 'description is required' });
  }
  if (description.length > 5000) {
    return res.status(400).json({ error: 'description too long (max 5000 chars)' });
  }

  try {
    const analysis = analyzeLegalDescription(description);
    res.json(analysis);
  } catch (error) {
    console.error('[API] /api/legal error:', error);
    res.status(500).json({ error: 'Failed to analyze legal issue' });
  }
});

function calculateDTCEligibility(answers) {
  let dtcScore = 0;
  let pwdScore = 0;
  let flags = [];
  let programs = [];

  // Q1: Has diagnosis
  if (answers.q1 === 'yes') { dtcScore += 20; pwdScore += 20; }
  else { flags.push({ type: 'warning', text: 'A formal diagnosis is typically required.' }); }

  // Q2: Condition type
  const conditions = answers.q2 || [];
  if (conditions.includes('autism')) {
    dtcScore += 15; pwdScore += 15;
    flags.push({ type: 'info', text: 'Autism is commonly approved for DTC under "Mental Functions." Late diagnosis does not affect eligibility.' });
  }
  if (conditions.includes('adhd')) { dtcScore += 10; }
  if (conditions.includes('physical') || conditions.includes('vision') || conditions.includes('hearing')) { dtcScore += 15; pwdScore += 15; }

  // Q3: Duration
  if (answers.q3 === 'yes') { dtcScore += 15; pwdScore += 15; }
  else { dtcScore -= 30; pwdScore -= 30; flags.push({ type: 'warning', text: 'DTC requires impairment lasting at least 12 continuous months.' }); }

  // Q4: Province
  if (answers.q4 === 'BC') {
    pwdScore += 10;
    programs.push({ name: 'BC PWD Designation', description: 'Higher monthly assistance ($1,358.50/mo), extended health benefits, bus pass.', eligible: pwdScore > 30 });
  }

  // Q5: Daily activity impact
  if (answers.q5 === 'yes') { dtcScore += 15; pwdScore += 15; }
  else { dtcScore -= 20; }

  // Q6: Specific activities
  const activities = answers.q6 || [];
  if (activities.length >= 4) { dtcScore += 15; pwdScore += 10; }
  else if (activities.length >= 2) { dtcScore += 10; pwdScore += 5; }

  // Q7: Time taken
  if (answers.q7 === 'always') dtcScore += 15;
  else if (answers.q7 === 'usually') dtcScore += 10;
  else if (answers.q7 === 'sometimes') dtcScore += 5;

  // Q8: Need for help
  if (answers.q8 === 'always') { dtcScore += 15; pwdScore += 10; }
  else if (answers.q8 === 'frequently') { dtcScore += 10; pwdScore += 5; }
  else if (answers.q8 === 'occasionally') dtcScore += 5;

  // Q11: Diagnosis timing → retroactive years
  let retroYears = 0;
  const timingMap = { childhood: 10, '10+': 10, '5-10': 7, '3-5': 4, '1-3': 2, recent: 1 };
  retroYears = timingMap[answers.q11] || 0;

  // Calculate refund estimate
  let minRefund = 0, maxRefund = 0;
  dtcScore = Math.max(0, Math.min(100, dtcScore));
  pwdScore = Math.max(0, Math.min(100, pwdScore));

  if (dtcScore > 50 && answers.q10 === 'yes') {
    minRefund = Math.min(retroYears, 10) * 1500;
    maxRefund = Math.min(retroYears, 10) * 2500;
    if (answers.q11 === 'childhood' || answers.q11 === '10+') maxRefund = 25000;
  }

  // DTC program
  programs.unshift({
    name: 'Disability Tax Credit (T2201)',
    description: 'Federal non-refundable tax credit. Can claim retroactively up to 10 years.',
    eligible: dtcScore > 50
  });

  // RDSP
  const existing = answers.q12 || [];
  if (!existing.includes('rdsp') && dtcScore > 50) {
    programs.push({ name: 'RDSP', description: 'Government matches savings up to $3,500/year. Requires DTC approval.', eligible: true });
  }

  const dtcEligibility = dtcScore >= 70 ? 'Likely' : dtcScore >= 50 ? 'Possible' : dtcScore >= 30 ? 'Unlikely' : 'No';
  const pwdEligibility = answers.q4 === 'BC' ? (pwdScore >= 60 ? 'Likely' : pwdScore >= 40 ? 'Possible' : 'Unlikely') : 'N/A (BC only)';

  // Next steps
  const nextSteps = [];
  if (answers.q11 === 'not_yet') nextSteps.push({ priority: 1, title: 'Get a Formal Diagnosis', description: 'Book an assessment with a psychologist or psychiatrist.', action: 'Search for diagnostic assessments in your area' });
  if (dtcScore > 40 && !existing.includes('dtc')) nextSteps.push({ priority: 2, title: 'Apply for the DTC', description: 'Download Form T2201 from CRA. Have your doctor complete Part B.', action: 'Download T2201 form' });
  if (answers.q4 === 'BC' && pwdScore > 30 && !existing.includes('pwd')) nextSteps.push({ priority: 3, title: 'Apply for BC PWD', description: 'Contact your Employment and Assistance Worker.', action: 'Call 1-866-866-0800' });
  if (answers.q9 === 'no') nextSteps.push({ priority: 1, title: 'File Your Tax Returns', description: 'File returns for past years to receive DTC refunds.', action: 'File through CRA My Account' });
  nextSteps.push({ priority: 5, title: 'Document Daily Limitations', description: 'Write specific examples of how your condition affects daily activities.', action: 'Start a daily impact journal' });
  nextSteps.sort((a, b) => a.priority - b.priority);

  return {
    dtc: { score: dtcScore, eligibility: dtcEligibility, estimatedRefund: { min: minRefund, max: maxRefund }, retroYears },
    pwd: { score: pwdScore, eligibility: pwdEligibility, monthlyIncrease: answers.q4 === 'BC' ? '$423.50/mo' : 'N/A' },
    programs, flags, nextSteps
  };
}

// Derive an unguessable blob path prefix from userId + server secret
// Prevents enumeration even though blobs are stored with public access
const blobPrefixCache = new Map();
function blobPrefix(userId) {
  let cached = blobPrefixCache.get(userId);
  if (cached) return cached;
  const hmac = crypto.createHmac('sha256', ENCRYPTION_KEY).update(userId).digest('hex').slice(0, 12);
  cached = `talli-cache/${hmac}-${userId}`;
  blobPrefixCache.set(userId, cached);
  return cached;
}

// Generic per-user Blob persistence
async function loadUserBlob(userId, key, fallback) {
  if (!IS_PRODUCTION || !userId || !blob.available()) return fallback;
  try {
    // Reads go straight to KV. The old list()+fetch(blob.url) round trip cannot
    // work here: the URL now points back at this Worker, and a Worker fetching
    // itself is a subrequest loop.
    const data = await blob.getJSON(`${blobPrefix(userId)}/${key}.json`);
    if (data !== null) return data;

    // Legacy path fallback (pre-HMAC format — some results.json blobs were not migrated)
    const legacy = await blob.getJSON(`talli-cache/${userId}/${key}.json`);
    if (legacy !== null) {
      saveUserBlob(userId, key, legacy).catch(() => {});
      return legacy;
    }
  } catch (err) {
    log(`[BLOB] Read ${key} failed:`, err.message);
  }
  return fallback;
}

async function saveUserBlob(userId, key, data) {
  if (!IS_PRODUCTION || !userId || !blob.available()) return;
  try {
    await blob.putJSON(`${blobPrefix(userId)}/${key}.json`, data);
  } catch (err) {
    log(`[BLOB] Write ${key} failed:`, err.message);
  }
}

// Serves anything the blob store holds that the browser needs by URL -- today
// just avatars. blob.keyToUrl() hands out exactly this path.
app.get('/api/blob/*splat', requireAuth, async (req, res) => {
  try {
    // Express 5 gives a named wildcard as an array of path segments.
    const splat = req.params.splat;
    const key = (Array.isArray(splat) ? splat.join('/') : String(splat || ''));
    // Only the caller's own files: without this any signed-in user could read any key
    // (another user's legacy talli-cache/<userId>/ results, the old shared chequecheck cache).
    const uid = req.session?.userId;
    const own = uid && !key.includes('..') && [`${blobPrefix(uid)}/`, `talli-cache/${uid}/`].some((p) => key.startsWith(p));
    if (!own) return res.status(404).json({ error: 'Not found' });
    const found = await blob.getWithMeta(key);
    if (!found) return res.status(404).json({ error: 'Not found' });
    res.setHeader('Content-Type', found.contentType);
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(found.body);
  } catch (err) {
    log('[BLOB] Serve failed:', err.message);
    res.status(500).json({ error: 'Failed to read blob' });
  }
});

// Stripe Pro -- $1 one-time unlock for the full payment/report history view
app.get('/api/stripe-status', requireAuth, async (req, res) => {
  // Owner account (the BCeID this instance is configured for) is always Pro -- Talli is a
  // personal tool, no reason to paywall its own operator out of their own payment history.
  const owner = process.env.BCEID_USERNAME;
  if (owner && req.session?.bceidUsername === owner) return res.json({ isPro: true });
  const userId = req.session?.userId;
  const status = await loadUserBlob(userId, 'pro-status', { isPro: false });
  res.json({ isPro: Boolean(status && status.isPro) });
});

app.post('/api/stripe-checkout', requireAuth, async (req, res) => {
  try {
    const session = await getStripe().checkout.sessions.create({
      mode: 'payment',
      line_items: [{ price: process.env.STRIPE_PRICE_ID, quantity: 1 }],
      success_url: 'https://talli.jaybulb.com/app?pro=1',
      cancel_url: 'https://talli.jaybulb.com/app',
      client_reference_id: req.session.userId,
      customer_creation: 'always',
      allow_promotion_codes: true,
    });
    res.json({ url: session.url });
  } catch (err) {
    log('[STRIPE] Checkout session creation failed:', err.message);
    res.status(500).json({ error: 'Checkout session creation failed' });
  }
});

// Paid status -- persistent per-month history, stored in Blob
app.get('/api/paid-status', requireAuth, async (req, res) => {
  try {
    const userId = req.session?.userId;
    const cached = req.session.paidStatus;
    if (cached && cached.paidMonths) {
      return res.json(cached);
    }
    const defaultData = { paidMonths: {} };
    const stored = await loadUserBlob(userId, 'paid-status', defaultData);
    // Migrate old format: {paid, month, updatedAt} -> {paidMonths: {}}
    if (!stored.paidMonths && stored.month) {
      const migrated = { paidMonths: {} };
      if (stored.paid && stored.updatedAt) {
        migrated.paidMonths[stored.month] = stored.updatedAt;
      }
      req.session.paidStatus = migrated;
      await saveUserBlob(userId, 'paid-status', migrated);
      return res.json(migrated);
    }
    const data = stored.paidMonths ? stored : defaultData;
    req.session.paidStatus = data;
    res.json(data);
  } catch (err) {
    log('[PAID] GET error:', err.message);
    res.json({ paidMonths: {} });
  }
});

app.post('/api/paid-status', requireAuth, async (req, res) => {
  try {
    const { month, paid } = req.body;
    if (typeof paid !== 'boolean' || typeof month !== 'string' || !/^\d{4}-\d{2}$/.test(month)) {
      return res.status(400).json({ error: 'paid must be boolean, month must be YYYY-MM' });
    }
    const userId = req.session?.userId;
    const existing = req.session.paidStatus?.paidMonths ? req.session.paidStatus : await loadUserBlob(userId, 'paid-status', { paidMonths: {} });
    const data = { paidMonths: { ...(existing.paidMonths || {}) } };
    if (paid) {
      data.paidMonths[month] = new Date().toISOString();
    } else {
      delete data.paidMonths[month];
    }
    req.session.paidStatus = data;
    await saveUserBlob(userId, 'paid-status', data);
    persistAuthCookie(req, res);
    res.json(data);
  } catch (err) {
    log('[PAID] POST error:', err.message);
    res.status(500).json({ error: 'Failed to save paid status' });
  }
});

// Report filed status -- track which months the user has filed their report
app.get('/api/report-status', requireAuth, async (req, res) => {
  try {
    const userId = req.session?.userId;
    const pwdProfile = await loadUserBlob(userId, 'pwd-profile', {}).catch(() => ({}));
    // assistance is null until someone answers; the apps ask while it is.
    const kind = { pwdApproved: hasPwd(pwdProfile, PWD_APPROVED), assistance: assistanceKind(pwdProfile) };
    const entries = (await loadUserBlob(userId, 'earnings-profile', null).catch(() => null))?.entries;
    const report = (reportMonths) => deriveReport({ kind: kind.pwdApproved ? 'pwd' : 'income', entries, reportMonths });
    const cached = req.session.reportStatus;
    if (cached && cached.reportMonths) {
      return res.json({ ...cached, ...kind, report: report(cached.reportMonths) });
    }
    const defaultData = { reportMonths: {} };
    const stored = await loadUserBlob(userId, 'report-status', defaultData);
    const data = stored.reportMonths ? stored : defaultData;
    req.session.reportStatus = data;
    res.json({ ...data, ...kind, report: report(data.reportMonths) });
  } catch (err) {
    log('[REPORT] GET error:', err.message);
    res.json({ reportMonths: {} });
  }
});

app.post('/api/report-status', requireAuth, async (req, res) => {
  try {
    const { month, filed } = req.body;
    if (typeof filed !== 'boolean' || typeof month !== 'string' || !/^\d{4}-\d{2}$/.test(month)) {
      return res.status(400).json({ error: 'filed must be boolean, month must be YYYY-MM' });
    }
    const userId = req.session?.userId;
    const existing = req.session.reportStatus?.reportMonths ? req.session.reportStatus : await loadUserBlob(userId, 'report-status', { reportMonths: {} });
    const data = { reportMonths: { ...(existing.reportMonths || {}) }, clearedMonths: { ...(existing.clearedMonths || {}) } };
    if (filed) {
      data.reportMonths[month] = new Date().toISOString();
      delete data.clearedMonths[month];
    } else {
      delete data.reportMonths[month];
      // Tombstone: a manual un-toggle wins over a future scrape re-adding it.
      data.clearedMonths[month] = new Date().toISOString();
    }
    req.session.reportStatus = data;
    await saveUserBlob(userId, 'report-status', data);
    persistAuthCookie(req, res);
    res.json(data);
  } catch (err) {
    log('[REPORT] POST error:', err.message);
    res.status(500).json({ error: 'Failed to save report status' });
  }
});

// Read messages -- track which message IDs user has seen, persisted to Blob
app.get('/api/read-messages', requireAuth, async (req, res) => {
  try {
    const userId = req.session?.userId;
    const sessionData = req.session.readMessages;
    if (sessionData) return res.json(sessionData);
    const data = normalizeReadIds(await loadUserBlob(userId, 'read-messages', { readIds: [] }));
    req.session.readMessages = data;
    res.json(data);
  } catch (err) {
    log('[MESSAGES] GET error:', err.message);
    res.json({ readIds: [] });
  }
});

app.post('/api/read-messages', requireAuth, async (req, res) => {
  try {
    const { readIds } = req.body;
    if (!Array.isArray(readIds)) {
      return res.status(400).json({ error: 'readIds must be an array' });
    }
    const userId = req.session?.userId;
    const existing = await loadUserBlob(userId, 'read-messages', { readIds: [] });
    const merged = normalizeReadIds({ readIds: [...(existing.readIds || []), ...readIds] }).readIds;
    const data = { readIds: merged, updatedAt: new Date().toISOString() };
    req.session.readMessages = data;
    await saveUserBlob(userId, 'read-messages', data);
    res.json(data);
  } catch (err) {
    log('[MESSAGES] POST error:', err.message);
    res.status(500).json({ error: 'Failed to save read messages' });
  }
});

// User profile -- avatar URL + SKN
app.get('/api/profile', requireAuth, async (req, res) => {
  try {
    const userId = req.session?.userId;
    const profile = await loadUserBlob(userId, 'profile', {});
    if (profile.encryptedPin) { // saved for a report form that is gone, so nothing needs it any more
      delete profile.encryptedPin;
      await saveUserBlob(userId, 'profile', profile);
    }
    const avatarUrl = await ensureAvatar(userId, profile).catch(() => profile.avatarUrl || null);
    res.json({
      username: req.session.bceidUsername,
      skn: profile.skn || null,
      avatarUrl,
    });
  } catch (err) {
    log('[PROFILE] GET error:', err.message);
    res.json({ username: req.session?.bceidUsername, skn: null, avatarUrl: null });
  }
});

// Per-program profile endpoints (PWD/RDSP/CDB/...) -- per-user application
// status, generated from PROFILE_PROGRAMS (src/programs/profiles.js).
// Adding a new program is a data-only change there; no new routes needed.
function registerProfileRoutes(program) {
  const { route, logTag, defaults } = program;
  const validStatuses = new Set(program.validStatuses);
  const fields = Object.keys(defaults).filter((f) => f !== 'status');

  app.get(`/api/${route}`, requireAuth, async (req, res) => {
    try {
      const userId = req.session?.userId;
      const data = await loadUserBlob(userId, route, defaults);
      res.json(data);
    } catch (err) {
      log(`[${logTag}] GET error:`, err.message);
      res.json(defaults);
    }
  });

  app.post(`/api/${route}`, requireAuth, async (req, res) => {
    try {
      const { status } = req.body || {};
      if (status && !validStatuses.has(status)) {
        return res.status(400).json({ error: 'Invalid status' });
      }
      const userId = req.session?.userId;
      const existing = await loadUserBlob(userId, route, { status: defaults.status });
      const data = { ...existing, ...(status !== undefined && { status }) };
      for (const field of fields) {
        if (req.body?.[field] !== undefined) data[field] = program.clean?.[field] ? program.clean[field](req.body[field]) : req.body[field];
      }
      await saveUserBlob(userId, route, data);
      res.json(data);
    } catch (err) {
      log(`[${logTag}] POST error:`, err.message);
      res.status(500).json({ error: `Failed to save ${logTag} profile` });
    }
  });
}

PROFILE_PROGRAMS.forEach(registerProfileRoutes);

// Benefit finder. GET returns the questions, saved answers and results; POST
// saves answers and returns the same shape. Saved answers win over what the
// profiles imply, so a person can correct Talli.
async function benefitFinderFor(userId, posted) {
  const [pwd, dtc, rdsp, cdb, saved] = await Promise.all([
    ...['pwd-profile', 'dtc-profile', 'rdsp-profile', 'cdb-profile'].map((r) => loadUserBlob(userId, r, {})),
    loadUserBlob(userId, 'benefit-finder', {}),
  ]);
  const answers = posted || { ...prefillFinder({ pwd, dtc, rdsp, cdb }), ...saved };
  const found = findBenefits(answers);
  if (posted) await saveUserBlob(userId, 'benefit-finder', found.answers);
  return found;
}

// RDSP grant and bond tracker (src/programs/rdsp.js). Inputs live on the same
// rdsp-profile blob as the application status, so nothing else has to change.
const rdspShape = (profile) => ({ profile: cleanRdsp(profile), derived: deriveRdsp(profile) });

// Trusted helper (src/programs/helper.js). The token lives only in the link the owner
// hands over; we keep its hash. Removing a helper deletes the token index at once.
const helperKey = (hash) => `talli-helper/${hash}.json`;
const helperReady = () => IS_PRODUCTION && blob.available();
const helperLimiter = rateLimit({ windowMs: 60 * 1000, max: 30, message: { error: 'Too many requests' }, standardHeaders: true, legacyHeaders: false });
const publicHelper = (h) => ({ id: h.id, name: h.name, createdAt: h.createdAt, expiresAt: h.expiresAt });

app.get('/api/helpers', requireAuth, async (req, res) => {
  try {
    const saved = await loadUserBlob(req.session?.userId, 'helpers', { list: [] });
    res.json({ helpers: (saved.list || []).map(publicHelper), ttlDays: helper.TTL_DAYS, max: helper.MAX_HELPERS });
  } catch (err) {
    log('[HELPER] list error:', err.message);
    res.json({ helpers: [], ttlDays: helper.TTL_DAYS, max: helper.MAX_HELPERS });
  }
});

app.post('/api/helpers', requireAuth, async (req, res) => {
  try {
    const userId = req.session?.userId;
    if (!helperReady()) return res.status(503).json({ error: 'Sharing is unavailable here' });
    const name = helper.cleanName(req.body?.name);
    if (!name) return res.status(400).json({ error: 'Give the helper a name' });
    const saved = await loadUserBlob(userId, 'helpers', { list: [] });
    const list = saved.list || [];
    if (list.length >= helper.MAX_HELPERS) return res.status(400).json({ error: `You can share with ${helper.MAX_HELPERS} people at a time` });
    const token = helper.newToken();
    const hash = helper.hashToken(token);
    const entry = { id: crypto.randomBytes(8).toString('hex'), name, createdAt: new Date().toISOString().slice(0, 10), expiresAt: helper.expiryFrom(), hash };
    await blob.putJSON(helperKey(hash), { userId, id: entry.id, expiresAt: entry.expiresAt });
    await saveUserBlob(userId, 'helpers', { list: [...list, entry] });
    // The only time the token is ever shown. It rides in the fragment so it never reaches a server log.
    res.json({ ...publicHelper(entry), path: `/helper#t=${token}` });
  } catch (err) {
    log('[HELPER] create error:', err.message);
    res.status(500).json({ error: 'Failed to create the link' });
  }
});

app.delete('/api/helpers/:id', requireAuth, async (req, res) => {
  try {
    const userId = req.session?.userId;
    const saved = await loadUserBlob(userId, 'helpers', { list: [] });
    const found = (saved.list || []).find((h) => h.id === req.params.id);
    if (!found) return res.status(404).json({ error: 'Not found' });
    if (helperReady()) await blob.del(helperKey(found.hash));
    await saveUserBlob(userId, 'helpers', { list: saved.list.filter((h) => h.id !== found.id) });
    res.json({ ok: true });
  } catch (err) {
    log('[HELPER] remove error:', err.message);
    res.status(500).json({ error: 'Failed to remove the helper' });
  }
});

// Public, read-only. No session; the token is the whole credential, so every miss looks the same.
app.get('/api/helper-view', helperLimiter, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const gone = () => res.status(401).json({ error: 'This link no longer works' });
  try {
    const token = req.headers['x-helper-token'];
    if (!helper.validToken(token) || !helperReady()) return gone();
    const rec = await blob.getJSON(helperKey(helper.hashToken(token)));
    if (!rec || helper.isExpired(rec.expiresAt)) return gone();
    res.json(await helperViewFor(rec.userId, rec.expiresAt));
  } catch (err) {
    log('[HELPER] view error:', err.message);
    gone();
  }
});

// The same one page for the person themselves, to print for an appointment (web/helper.html#print).
app.get('/api/print-summary', requireAuth, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    res.json(await helperViewFor(req.session.userId, null));
  } catch (err) {
    log('[HELPER] print error:', err.message);
    res.status(500).json({ error: 'Could not build the summary' });
  }
});

async function helperViewFor(userId, expiresAt) {
  const [pwd, rdsp, cdb, report, income] = await Promise.all([
    loadUserBlob(userId, 'pwd-profile', {}), loadUserBlob(userId, 'rdsp-profile', {}),
    loadUserBlob(userId, 'cdb-profile', {}), loadUserBlob(userId, 'report-status', { reportMonths: {} }),
    loadUserBlob(userId, 'last-income', null),
  ]);
  return helper.buildHelperView({ pwd, rdsp, cdb, income, reportMonths: report?.reportMonths || {}, expiresAt });
}

// Remembers the income Talli last showed, so a helper sees the same number without a scrape.
async function rememberIncome(req, userId, income) {
  try {
    const snap = JSON.stringify({ pwdMonthly: income.pwdMonthly, cdbMonthly: income.cdbMonthly, totalMonthly: income.totalMonthly });
    if (req.session.lastIncomeSnap !== snap) {
      req.session.lastIncomeSnap = snap;
      await saveUserBlob(userId, 'last-income', JSON.parse(snap));
    }
  } catch (err) { log('[HELPER] remember income:', err.message); }
  return income;
}

// Provinces (data/provinces/*.json via src/programs/provinces.js): what each program pays and
// how earnings are treated. Adding a province is a data file.
app.get('/api/provinces', requireAuth, (req, res) => res.json({ provinces: listProvinces() }));

// Budget against paydays (src/programs/budget.js). What lands per cheque is the PWD and
// disability benefit amount Talli last showed, plus supplements the person turned on.
async function budgetFor(userId, saved) {
  const [pwd, cdb, last, supp] = await Promise.all([
    loadUserBlob(userId, 'pwd-profile', {}), loadUserBlob(userId, 'cdb-profile', {}),
    loadUserBlob(userId, 'last-income', null), loadUserBlob(userId, 'supplements-profile', {}),
  ]);
  const base = last?.totalMonthly ?? ((pwd?.monthlyAmount ?? DEFAULT_MONTHLY_RATES.pwd) + (cdb?.monthlyAmount ?? DEFAULT_MONTHLY_RATES.cdb));
  return deriveBudget(saved, { perCheque: base + deriveSupplements(supp).monthly });
}

app.get('/api/budget', requireAuth, async (req, res) => {
  try {
    const userId = req.session?.userId;
    res.json(await budgetFor(userId, await loadUserBlob(userId, 'budget-profile', {})));
  } catch (err) {
    log('[BUDGET] GET error:', err.message);
    res.json(deriveBudget({}, { perCheque: 0 }));
  }
});

app.post('/api/budget', requireAuth, async (req, res) => {
  try {
    const userId = req.session?.userId;
    const saved = cleanBudget(req.body);
    await saveUserBlob(userId, 'budget-profile', saved);
    res.json(await budgetFor(userId, saved));
  } catch (err) {
    log('[BUDGET] POST error:', err.message);
    res.status(500).json({ error: 'Failed to save bills' });
  }
});

// Money log: work earnings in, expenses out, this year's earnings limit, and the year review
// the tax-time export is built from. Earnings live in the same earnings-profile blob the web
// form and the limit read, so nothing is typed twice. Only the cached portal read, never a scrape.
async function moneyLogFor(req, userId) {
  const [earnings, expenses, household, pwd, cdb, cgeb, cached] = await Promise.all([
    loadUserBlob(userId, 'earnings-profile', null), loadUserBlob(userId, 'expenses-profile', null),
    loadUserBlob(userId, 'household-profile', {}), loadUserBlob(userId, 'pwd-profile', {}),
    loadUserBlob(userId, 'cdb-profile', {}), loadUserBlob(userId, 'cgeb-profile', null),
    fetchOrLoadData(req, { allowLiveScrape: false }).catch(() => null),
  ]);
  return {
    earnings: cleanEntries(earnings?.entries),
    expenses: cleanEntries(expenses?.entries),
    summary: deriveEarnings(earnings, new Date(), household?.type || 'single'),
    review: deriveYearReview({ pwd, cdb, cgeb, earnings, expenses, portalPwd: portalPwd(cached?.data) }),
  };
}

app.get('/api/money-log', requireAuth, async (req, res) => {
  try {
    res.json(await moneyLogFor(req, req.session?.userId));
  } catch (err) {
    log('[MONEYLOG] GET error:', err.message);
    res.status(500).json({ error: 'Failed to load the money log' });
  }
});

// Body: {earnings?: [...], expenses?: [...]}, each the whole list. A missing key is left alone.
app.post('/api/money-log', requireAuth, async (req, res) => {
  try {
    const userId = req.session?.userId;
    for (const [key, route] of [['earnings', 'earnings-profile'], ['expenses', 'expenses-profile']]) {
      if (req.body?.[key] === undefined) continue;
      const existing = await loadUserBlob(userId, route, { status: 'tracking' });
      await saveUserBlob(userId, route, { ...existing, entries: cleanEntries(req.body[key]) });
    }
    res.json(await moneyLogFor(req, userId));
  } catch (err) {
    log('[MONEYLOG] POST error:', err.message);
    res.status(500).json({ error: 'Failed to save the money log' });
  }
});

// Big changes (src/programs/lifechange.js): turning 65 and moving out of BC. Only a birth
// month and year and an optional leave date are kept.
app.get('/api/life', requireAuth, async (req, res) => {
  try {
    res.json(deriveLife(await loadUserBlob(req.session?.userId, 'life-profile', {})));
  } catch (err) {
    log('[LIFE] GET error:', err.message);
    res.json(deriveLife({}));
  }
});

app.post('/api/life', requireAuth, async (req, res) => {
  try {
    const userId = req.session?.userId;
    const existing = await loadUserBlob(userId, 'life-profile', {});
    const saved = cleanLife({ ...existing, ...(req.body || {}) });
    await saveUserBlob(userId, 'life-profile', saved);
    res.json(deriveLife(saved));
  } catch (err) {
    log('[LIFE] POST error:', err.message);
    res.status(500).json({ error: 'Failed to save' });
  }
});

// What-if job calculator (src/programs/whatif.js). Uses the household, the logged earnings and
// the monthly assistance Talli already knows, so the person only types a wage and hours.
app.post('/api/whatif', requireAuth, async (req, res) => {
  try {
    const userId = req.session?.userId;
    const [pwd, last, household, earningsProfile] = await Promise.all([
      loadUserBlob(userId, 'pwd-profile', {}), loadUserBlob(userId, 'last-income', null),
      loadUserBlob(userId, 'household-profile', {}), loadUserBlob(userId, 'earnings-profile', null),
    ]);
    const type = household?.type || 'single';
    const base = pwd?.monthlyAmount ?? last?.pwdMonthly ?? DEFAULT_MONTHLY_RATES.pwd;
    const earnedSoFar = deriveEarnings(earningsProfile, new Date(), type).earned;
    const result = deriveWhatIf(req.body, { base, household: type, earnedSoFar });
    if (!result) return res.status(400).json({ error: 'Enter an hourly wage and weekly hours' });
    res.json({ ...result, context: { household: type, base, earnedSoFar } });
  } catch (err) {
    log('[WHATIF] error:', err.message);
    res.status(500).json({ error: 'Failed to work it out' });
  }
});

// My household (src/programs/household.js): family type, children and rent. `actual`
// is what the portal says BC pays, passed by the client so the check needs no scrape.
app.get('/api/household', requireAuth, async (req, res) => {
  try {
    const saved = await loadUserBlob(req.session?.userId, 'household-profile', {});
    const cached = await fetchOrLoadData(req, { allowLiveScrape: false }).catch(() => null);
    const actual = Number(req.query.actual) || portalPwd(cached?.data) || null;
    res.json({ profile: cleanHousehold(saved), derived: deriveHousehold(saved, { actual }) });
  } catch (err) {
    log('[HOUSEHOLD] GET error:', err.message);
    res.json({ profile: cleanHousehold({}), derived: null });
  }
});

app.post('/api/household', requireAuth, async (req, res) => {
  try {
    const userId = req.session?.userId;
    const existing = await loadUserBlob(userId, 'household-profile', {});
    const next = withRentHistory(existing, { ...cleanHousehold(existing), ...req.body });
    if (!next.type) return res.status(400).json({ error: 'Pick your household type' });
    await saveUserBlob(userId, 'household-profile', next);
    const cached = await fetchOrLoadData(req, { allowLiveScrape: false }).catch(() => null);
    res.json({ profile: next, derived: deriveHousehold(next, { actual: portalPwd(cached?.data) || null }) });
  } catch (err) {
    log('[HOUSEHOLD] POST error:', err.message);
    res.status(500).json({ error: 'Failed to save household' });
  }
});

// Service requests (src/programs/requests.js): what to say and have ready for the common asks.
app.get('/api/requests', requireAuth, (req, res) => res.json({ requests: listRequests() }));

// Message replies (src/programs/reply.js): a plain-words read of a ministry message and a draft answer.
app.post('/api/message-reply', requireAuth, (req, res) => {
  const draft = draftReply(req.body?.text);
  if (!draft) return res.status(400).json({ error: 'Missing message text' });
  res.json(draft);
});

// Reconsideration helper (src/programs/reconsideration.js). The date the denial
// letter arrived is saved here; the PWD profile's denied date fills it in until then.
const reconShape = (saved, pwd) => {
  const fromPwd = typeof pwd?.deniedDate === 'string' ? pwd.deniedDate.slice(0, 10) : null;
  const raw = { received: saved?.received || fromPwd };
  return { received: raw.received || null, derived: deriveReconsideration(raw) };
};

app.get('/api/reconsideration', requireAuth, async (req, res) => {
  try {
    const userId = req.session?.userId;
    const [saved, pwd] = await Promise.all([loadUserBlob(userId, 'reconsideration-profile', {}), loadUserBlob(userId, 'pwd-profile', {})]);
    res.json(reconShape(saved, pwd));
  } catch (err) {
    log('[RECON] GET error:', err.message);
    res.json({ received: null, derived: null });
  }
});

app.post('/api/reconsideration', requireAuth, async (req, res) => {
  try {
    const userId = req.session?.userId;
    const received = req.body?.received;
    if (received !== null && !deriveReconsideration({ received })) return res.status(400).json({ error: 'received must be YYYY-MM-DD or null' });
    const saved = { received };
    await saveUserBlob(userId, 'reconsideration-profile', saved);
    res.json(reconShape(saved, await loadUserBlob(userId, 'pwd-profile', {})));
  } catch (err) {
    log('[RECON] POST error:', err.message);
    res.status(500).json({ error: 'Failed to save the date' });
  }
});

// Document vault. The server only ever holds ciphertext: the key comes from a
// passphrase that never leaves the device (web/js/vault.js, ios/Helpers/VaultCrypto.swift).
// `vault-meta` keeps the public salt, the encrypted file index and the ids of stored files.
const VAULT_MAX_DOCS = 40;
const VAULT_MAX_BYTES = 6 * 1024 * 1024; // a 5 MB file plus encryption overhead
const VAULT_MAX_INDEX = 90000;           // base64 characters
const vaultOk = (id) => /^[a-f0-9]{16,32}$/.test(id);
const vaultKey = (userId, id) => `${blobPrefix(userId)}/vault/${id}`;
const vaultReady = () => IS_PRODUCTION && blob.available();

app.get('/api/vault', requireAuth, async (req, res) => {
  try {
    const meta = await loadUserBlob(req.session?.userId, 'vault-meta', {});
    res.json({ salt: meta.salt || null, index: meta.index || null, count: (meta.ids || []).length });
  } catch (err) {
    log('[VAULT] GET error:', err.message);
    res.json({ salt: null, index: null, count: 0 });
  }
});

app.put('/api/vault/meta', requireAuth, async (req, res) => {
  try {
    const userId = req.session?.userId;
    const { salt, index } = req.body || {};
    if (typeof index !== 'string' || index.length > VAULT_MAX_INDEX || !/^[A-Za-z0-9+/]+={0,2}$/.test(index)) {
      return res.status(400).json({ error: 'Bad index' });
    }
    const meta = await loadUserBlob(userId, 'vault-meta', {});
    if (meta.salt) {
      if (salt && salt !== meta.salt) return res.status(409).json({ error: 'Vault already exists' });
    } else if (typeof salt !== 'string' || !/^[A-Za-z0-9+/]{22}==$/.test(salt)) {
      return res.status(400).json({ error: 'Bad salt' });
    }
    await saveUserBlob(userId, 'vault-meta', { ...meta, salt: meta.salt || salt, index, ids: meta.ids || [] });
    res.json({ ok: true });
  } catch (err) {
    log('[VAULT] meta PUT error:', err.message);
    res.status(500).json({ error: 'Failed to save vault' });
  }
});

app.put('/api/vault/doc/:id', requireAuth, express.raw({ type: 'application/octet-stream', limit: '7mb' }), async (req, res) => {
  try {
    const userId = req.session?.userId;
    const { id } = req.params;
    if (!vaultOk(id)) return res.status(400).json({ error: 'Bad id' });
    if (!vaultReady()) return res.status(503).json({ error: 'Vault storage unavailable' });
    const body = req.body;
    if (!Buffer.isBuffer(body) || body.length < 29 || body.length > VAULT_MAX_BYTES) return res.status(400).json({ error: 'File is empty or over 5 MB' });
    const meta = await loadUserBlob(userId, 'vault-meta', {});
    if (!meta.salt) return res.status(409).json({ error: 'Create the vault first' });
    const ids = meta.ids || [];
    if (!ids.includes(id) && ids.length >= VAULT_MAX_DOCS) return res.status(400).json({ error: `The vault holds ${VAULT_MAX_DOCS} files` });
    await blob.putBytes(vaultKey(userId, id), body, 'application/octet-stream');
    if (!ids.includes(id)) await saveUserBlob(userId, 'vault-meta', { ...meta, ids: [...ids, id] });
    res.json({ ok: true });
  } catch (err) {
    log('[VAULT] doc PUT error:', err.message);
    res.status(500).json({ error: 'Failed to store file' });
  }
});

app.get('/api/vault/doc/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    if (!vaultOk(id)) return res.status(400).json({ error: 'Bad id' });
    const found = vaultReady() && (await blob.getWithMeta(vaultKey(req.session?.userId, id)));
    if (!found) return res.status(404).json({ error: 'Not found' });
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-store');
    res.send(found.body);
  } catch (err) {
    log('[VAULT] doc GET error:', err.message);
    res.status(500).json({ error: 'Failed to read file' });
  }
});

app.delete('/api/vault/doc/:id', requireAuth, async (req, res) => {
  try {
    const userId = req.session?.userId;
    const { id } = req.params;
    if (!vaultOk(id)) return res.status(400).json({ error: 'Bad id' });
    if (vaultReady()) await blob.del(vaultKey(userId, id));
    const meta = await loadUserBlob(userId, 'vault-meta', {});
    await saveUserBlob(userId, 'vault-meta', { ...meta, ids: (meta.ids || []).filter((x) => x !== id) });
    res.json({ ok: true });
  } catch (err) {
    log('[VAULT] doc DELETE error:', err.message);
    res.status(500).json({ error: 'Failed to delete file' });
  }
});

// Missed-payment alert (src/programs/missed.js). Reads the same paid-status and
// report-status the clients already write; the session copy is fresher than the blob.
app.get('/api/missed-payment', requireAuth, async (req, res) => {
  try {
    const userId = req.session?.userId;
    const [paid, report, pwd] = await Promise.all([
      req.session.paidStatus?.paidMonths ? req.session.paidStatus : loadUserBlob(userId, 'paid-status', { paidMonths: {} }),
      req.session.reportStatus?.reportMonths ? req.session.reportStatus : loadUserBlob(userId, 'report-status', { reportMonths: {} }),
      loadUserBlob(userId, 'pwd-profile', {}),
    ]);
    res.json(deriveMissedPayment({
      paidMonths: paid?.paidMonths || {},
      reportMonths: report?.reportMonths || {},
      // Someone on regular income assistance is owed a cheque every month too.
      onAssistance: pwd?.status === 'income' || hasPwd(pwd, PWD_APPROVED),
      filesReports: assistanceKind(pwd) === 'income',
    }));
  } catch (err) {
    log('[MISSED] GET error:', err.message);
    res.json({ missed: null, watch: [] });
  }
});

// What changed in the rates and rules, and what it means for this person (src/programs/changes.js).
app.get('/api/changes', requireAuth, async (req, res) => {
  const userId = req.session?.userId;
  const [pwd, cdb, household] = await Promise.all(['pwd-profile', 'cdb-profile', 'household-profile']
    .map((key) => loadUserBlob(userId, key, {}).catch(() => ({}))));
  res.json(deriveChanges({
    kind: assistanceKind(pwd) === 'income' ? 'income' : 'pwd',
    children: Number(household?.children) || 0,
    cdb: cdb?.status === 'rejected' ? false : null,
  }));
});

// The monthly report, filled in from the money log (src/programs/report.js). Read only: people send it themselves.
app.get('/api/report', requireAuth, async (req, res) => {
  try {
    const userId = req.session?.userId;
    const [pwd, earnings, status] = await Promise.all([
      loadUserBlob(userId, 'pwd-profile', {}), loadUserBlob(userId, 'earnings-profile', null),
      req.session.reportStatus?.reportMonths ? req.session.reportStatus : loadUserBlob(userId, 'report-status', { reportMonths: {} }),
    ]);
    res.json(deriveReport({ kind: hasPwd(pwd, PWD_APPROVED) ? 'pwd' : 'income', entries: earnings?.entries, reportMonths: status?.reportMonths || {} }));
  } catch (err) {
    log('[REPORT] derive error:', err.message);
    res.status(500).json({ error: 'Failed to load the report' });
  }
});

// Tax time (src/programs/taxes.js). Read only: the years filed are saved through /api/cra/filing-status.
app.get('/api/taxes', requireAuth, async (req, res) => {
  try {
    const userId = req.session?.userId;
    const [dtc, earnings, household, filing] = await Promise.all([
      loadUserBlob(userId, 'dtc-profile', {}), loadUserBlob(userId, 'earnings-profile', null),
      loadUserBlob(userId, 'household-profile', {}),
      req.session.filingStatus || loadUserBlob(userId, 'filing-status', { filedYears: [] }),
    ]);
    const { rent, children } = cleanHousehold(household);
    res.json(deriveTaxes({ dtc: dtc?.status === 'approved', entries: earnings?.entries, rent, children, filedYears: filing?.filedYears || [] }));
  } catch (err) {
    log('[TAXES] derive error:', err.message);
    res.status(500).json({ error: 'Failed to load taxes' });
  }
});

// A rough federal and BC tax estimate from what the person types. Nothing is saved or logged.
app.post('/api/taxes/estimate', requireAuth, (req, res) => {
  const estimate = estimateTax(req.body || {});
  if (!estimate) return res.status(400).json({ error: 'Enter your income for the year' });
  res.json(estimate);
});

// Supplements on the calendar (src/programs/supplements.js).
const supplementsShape = (profile, pwd) => ({ profile: cleanSupplements(profile), derived: deriveSupplements(profile, new Date(), { pwd }) });
const onPwd = async (userId) => hasPwd(await loadUserBlob(userId, 'pwd-profile', {}).catch(() => ({})), PWD_APPROVED);

app.get('/api/supplements', requireAuth, async (req, res) => {
  try {
    const userId = req.session?.userId;
    res.json(supplementsShape(await loadUserBlob(userId, 'supplements-profile', {}), await onPwd(userId)));
  } catch (err) {
    log('[SUPPLEMENTS] GET error:', err.message);
    res.json(supplementsShape({}));
  }
});

app.post('/api/supplements', requireAuth, async (req, res) => {
  try {
    const saved = cleanSupplements(req.body);
    await saveUserBlob(req.session?.userId, 'supplements-profile', saved);
    res.json(supplementsShape(saved, await onPwd(req.session?.userId)));
  } catch (err) {
    log('[SUPPLEMENTS] POST error:', err.message);
    res.status(500).json({ error: 'Failed to save supplements' });
  }
});

app.get('/api/rdsp-tracker', requireAuth, async (req, res) => {
  try {
    res.json(rdspShape(await loadUserBlob(req.session?.userId, 'rdsp-profile', {})));
  } catch (err) {
    log('[RDSP] tracker GET error:', err.message);
    res.json(rdspShape({}));
  }
});

app.post('/api/rdsp-tracker', requireAuth, async (req, res) => {
  try {
    const userId = req.session?.userId;
    const existing = await loadUserBlob(userId, 'rdsp-profile', {});
    const body = req.body || {};
    const next = { ...existing };
    for (const k of ['birthYear', 'dtcYear', 'band', 'entries']) if (body[k] !== undefined) next[k] = body[k];
    const saved = { ...existing, ...cleanRdsp(next) };
    await saveUserBlob(userId, 'rdsp-profile', saved);
    res.json(rdspShape(saved));
  } catch (err) {
    log('[RDSP] tracker POST error:', err.message);
    res.status(500).json({ error: 'Failed to save RDSP details' });
  }
});

app.get('/api/benefit-finder', requireAuth, async (req, res) => {
  try {
    res.json(await benefitFinderFor(req.session?.userId, null));
  } catch (err) {
    log('[FINDER] GET error:', err.message);
    res.json(findBenefits({}));
  }
});

app.post('/api/benefit-finder', requireAuth, async (req, res) => {
  try {
    res.json(await benefitFinderFor(req.session?.userId, req.body?.answers || {}));
  } catch (err) {
    log('[FINDER] POST error:', err.message);
    res.status(500).json({ error: 'Failed to save answers' });
  }
});

// Avatar -- a civil-servant illustration from web/avatars, picked per user (src/avatar.js).
// Avatars saved before this were random node graphs in the blob store; they get replaced once.
async function ensureAvatar(userId, profile) {
  if (profile.avatarUrl && profile.avatarStyle === 'civil-servant') return profile.avatarUrl;
  const stale = profile.avatarUrl && profile.avatarUrl.startsWith('/api/blob/') ? profile.avatarUrl : null;
  profile.avatarUrl = avatarFor(userId, profile.avatarSeed || 0);
  profile.avatarStyle = 'civil-servant'; // 'portrait' (Greek busts, removed 2026-11-20) is re-picked
  profile.avatarUpdatedAt = new Date().toISOString();
  await saveUserBlob(userId, 'profile', profile);
  // Delete the old blob only after the new URL is durably saved.
  if (stale) blob.del(stale).catch(() => {});
  return profile.avatarUrl;
}

app.get('/api/avatar', requireAuth, async (req, res) => {
  try {
    const userId = req.session?.userId;
    const profile = await loadUserBlob(userId, 'profile', {});
    res.json({ avatarUrl: await ensureAvatar(userId, profile) });
  } catch (err) {
    log('[AVATAR] GET error:', err.message);
    res.json({ avatarUrl: null });
  }
});

// Next portrait for this user. Shipped apps still POST an svgBase64 they drew themselves;
// that body is ignored, so they step to a portrait too.
app.post('/api/avatar', requireAuth, async (req, res) => {
  try {
    const userId = req.session?.userId;
    if (!userId) return res.status(401).json({ error: 'No user ID' });
    const profile = await loadUserBlob(userId, 'profile', {});
    profile.avatarSeed = (profile.avatarSeed || 0) + 1;
    profile.avatarUrl = null; // force a fresh pick
    res.json({ ok: true, avatarUrl: await ensureAvatar(userId, profile) });
  } catch (err) {
    log('[AVATAR] POST error:', err.message);
    res.status(500).json({ error: 'Failed to save avatar' });
  }
});

// Submit monthly report
// Talli does not file the monthly report. It needs a browser the Worker does not have, and it filled in
// $0 for every kind of income without asking. Older apps still call this, so tell them where to go.
app.post('/api/submit-report', requireAuth, (req, res) => {
  const error = "Talli can't file this for you. Open My Self Serve, file the report there, then mark it filed here.";
  res.json({ success: false, message: error, error, preview: error });
});

app.get('/api/check', scrapeLimiter, requireAuth, async (req, res) => {
  if (isChecking) {
    return res.status(429).json({
      error: 'Check already in progress',
      message: 'Please wait for the current check to complete'
    });
  }

  if (req.session?.isDemo) return res.json({ success: true, data: demoResults() });

  isChecking = true;

  // Every exit path must clear isChecking -- it is a module-global lock, so one request
  // that returned early (expired session, missing creds) used to leave it stuck true for
  // the life of the serverless instance. After that every /api/check answered 429, no
  // scrape ever ran again, and /api/mobile kept serving the frozen Blob (stale messages).
  // ponytail: single global lock is fine for a single-user app; per-user if that changes.
  try {
    log('[API] Starting check for all sections...');

    let username;
    let password;

    if (IS_PRODUCTION) {
      // Production: only use credentials supplied at login and stored in session.
      if (!req.session || !req.session.authenticated) {
        return res.status(401).json({ error: 'Not authenticated. Please login first.' });
      }
      username = req.session.bceidUsername;
      password = decrypt(req.session.bceidPassword);
      if (!username || !password) {
        return res.status(400).json({ error: 'Missing login credentials in session. Please login again.' });
      }
    } else if (req.session && req.session.authenticated) {
      // Local: authenticated session takes priority.
      username = req.session.bceidUsername;
      password = decrypt(req.session.bceidPassword);
    } else {
      // Local-only fallback for quick testing.
      username = process.env.BCEID_USERNAME;
      password = process.env.BCEID_PASSWORD;
      if (!username || !password) {
        return res.status(400).json({ error: 'Missing local .env credentials' });
      }
    }

    const result = await fetchAllSectionsWithHybridAuth(username, password);

    lastCheckResult = {
      ...result,
      checkedAt: new Date().toISOString()
    };

    if (!result || !result.success) {
      const scrapeError = (result && result.error) ? result.error : 'Scrape failed';
      console.error('[API] Scrape failed:', scrapeError);
      return res.status(502).json({
        success: false,
        error: scrapeError,
        data: lastCheckResult
      });
    }

    if (IS_PRODUCTION && req.session?.userId && result && result.success) {
      try {
        await saveUserBlob(req.session.userId, 'results', lastCheckResult);
        log('[API] Saved scrape result to Blob');
      } catch (blobWriteError) {
        console.error('[API] Failed to write scrape result to Blob:', blobWriteError.message);
      }
    }

    res.json({
      success: true,
      data: lastCheckResult
    });
  } catch (error) {
    const errorResult = {
      success: false,
      error: safeApiError(error, 'Failed to check BC Self-Serve'),
      checkedAt: new Date().toISOString()
    };

    lastCheckResult = errorResult;

    res.status(500).json(errorResult);
  } finally {
    isChecking = false;
  }
});

// ── Mobile API ──────────────────────────────────────────────────────────────

// The PWD amount BC is actually paying, read off My Self Serve's Payment Info.
// Returns the "$1,535.50" string, or null when the scrape has no amount.
function portalPaymentText(scraperResult) {
  const paymentSection = scraperResult?.sections?.['Payment Info'] || {};
  const paymentData = (paymentSection.tableData || []).filter(s => typeof s === 'string');
  const paymentAllText = (paymentSection.allText || []).filter(s => typeof s === 'string');
  const raw = [...paymentData, ...paymentAllText].join('\n');
  const amountMatch =
    raw.match(/(?:(?:payment\s+)?amount|cheque(?:\s+amount)?|monthly\s+(?:amount|benefit)|next\s+payment)[:\s]+(\$[\d,]+(?:\.\d{2})?)/i) ||
    raw.match(/(\$\d{1,3}(?:,\d{3})+(?:\.\d{2})?)/);
  return amountMatch ? amountMatch[1] : null;
}

function portalPwd(scraperResult) {
  const text = portalPaymentText(scraperResult);
  const n = text ? Number(text.replace(/[$,]/g, '')) : NaN;
  return n > 0 ? n : null;
}

function extractMobileData(scraperResult, income = null, earnings = null, assets = null, yearReview = null) {
  const sections = scraperResult?.sections || {};
  const paymentAmount = portalPaymentText(scraperResult);

  // My Self Serve's Payment Info line only ever shows the provincial PWD half, so
  // the scraped figure silently drops the federal CDB -- that is why the web
  // stopped trusting it and derives its own total. deriveIncome() has both
  // halves, so it wins whenever it is available and the scrape is the fallback.
  // Without this the native dashboards showed $1060 while their own Benefits tab
  // said $1,650, off by exactly the CDB.
  const derivedAmount = income?.totalMonthly > 0
    ? moneyText(income.totalMonthly)
    : null;

  const nextDate = nextPaymentDate(new Date(), () => log('[PAYDATE] Cheque issue schedule exhausted -- add the next year from gov.bc.ca'));

  // Extract messages from Messages + Notifications sections.
  const messagesAllText = [
    ...((sections.Messages && sections.Messages.allText) || []),
    ...((sections.Notifications && sections.Notifications.allText) || []),
  ];
  const messages = parseMessages(messagesAllText).map((m) => ({ ...m, kind: messageKind(m.text) }));

  return {
    payment_amount: derivedAmount || paymentAmount,
    income,
    earnings,
    assets,
    year_review: yearReview,
    next_date: nextDate,
    last_issued: lastIssuedDate(scraperResult),
    messages,
    // First page only -- the portal hides older rows behind "Show More Messages".
    has_more_messages: hasMoreMessages(messagesAllText)
  };
}


app.get('/api/mobile', requireAuth, async (req, res) => {
  try {
    // Read-only: never trigger a live scrape here, that's what /api/check is for.
    // The myselfserve.gov.bc.ca ChequeInfo/Payment page can hang for 60-90s+ on
    // transient errors, which made this endpoint time out client-side.
    const result = await fetchOrLoadData(req, { allowLiveScrape: false });
    const userId = req.session?.userId;
    const pwdProfile = await loadUserBlob(userId, 'pwd-profile', {}).catch(() => ({}));
    const cdbProfile = await loadUserBlob(userId, 'cdb-profile', {}).catch(() => ({}));
    const cgebProfile = await loadUserBlob(userId, 'cgeb-profile', null).catch(() => null);
    const earningsProfile = await loadUserBlob(userId, 'earnings-profile', null).catch(() => null);
    const earnings = deriveEarnings(earningsProfile, new Date(), (await loadUserBlob(userId, 'household-profile', {}).catch(() => ({}))).type || 'single');
    const assets = deriveAssets(await loadUserBlob(userId, 'assets-profile', null).catch(() => null));
    const expensesProfile = await loadUserBlob(userId, 'expenses-profile', null).catch(() => null);
    const yearReview = deriveYearReview({ pwd: pwdProfile, cdb: cdbProfile, cgeb: cgebProfile, earnings: earningsProfile, expenses: expensesProfile, portalPwd: portalPwd(result?.data) });
    res.json(extractMobileData(result?.data || null, await rememberIncome(req, userId, deriveIncome(pwdProfile, cdbProfile, new Date(), cgebProfile, portalPwd(result?.data))), earnings, assets, yearReview));
  } catch (error) {
    console.error('[API] /api/mobile error:', error);
    res.status(500).json({ error: safeApiError(error, 'Failed to load data') });
  }
});


app.get('/api/debug-payment', requireAuth, async (req, res) => {
  try {
    const result = await fetchOrLoadData(req);
    const sections = result?.data?.sections || result?.sections || {};
    res.json(sections['Payment Info'] || { error: 'Payment Info section not found', availableSections: Object.keys(sections) });
  } catch (error) {
    res.status(500).json({ error: safeApiError(error, 'Debug fetch failed') });
  }
});

// 404 handler — must be last
app.use((req, res) => {
  res.status(404).send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>404 — Talli</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { background: #0c1220; color: #e8e4da; font-family: -apple-system, BlinkMacSystemFont, sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; }
    .wrap { text-align: center; }
    h1 { font-size: 5rem; color: #4e9cd7; font-weight: 700; letter-spacing: -0.04em; }
    p { color: #8a9e90; margin: 1rem 0 2rem; font-size: 1rem; }
    a { display: inline-block; padding: 0.6rem 1.6rem; background: #1a5a96; color: #e8e4da; text-decoration: none; border-radius: 100px; font-size: 0.9rem; transition: transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1), background 0.15s; }
    a:hover { background: #2472b2; transform: translateY(-2px); }
  </style>
</head>
<body>
  <div class="wrap">
    <h1>404</h1>
    <p>Page not found.</p>
    <a href="/">Go home</a>
  </div>
</body>
</html>`);
});

// Vercel: export the Express app as a serverless function
// Local: start the server
const isServerlessRuntime = !!process.env.LAMBDA_TASK_ROOT;
if (isServerlessRuntime) {
  module.exports = app;
} else {
  app.listen(PORT, () => {
    log(`[API] Server running on http://localhost:${PORT}`);
    log(`[API] Endpoints:`);
    log(`  GET /                - Dashboard`);
    log(`  POST /api/login      - Login`);
    log(`  GET /api/check       - Run scraper`);
    log(`  GET /api/latest      - Get latest data`);
    log(`  GET /api/status      - Get scrape status`);
    log(`  GET /api/health      - Health check`);
    log(`[API] Dashboard will load data from latest good file`);
  });
}
