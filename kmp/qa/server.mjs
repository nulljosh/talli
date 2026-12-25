// A pretend Talli for the tests: made-up numbers, the same routes and the same kind of cookie as src/api.js.
import { createServer } from 'node:http';

const TOKEN = 'made.up=token+1/2';
let state, log;
const reset = () => { state = { paidMonths: {}, reportMonths: {}, readIds: [], assistance: null, syncWorks: true }; log = []; };
reset();

const dashboard = {
  payment_amount: '$1,750.00', next_date: '2026-12-23',
  income: { pwdMonthly: 1550, cdbMonthly: 200, totalMonthly: 1750 },
  messages: [
    { id: 'a', text: 'Your December payment has been issued', timestamp: '2026-12-16', actionRequired: false },
    { id: 'b', subject: 'Service request', body: 'Please send us your new address', date: '2026-12-10', actionRequired: true },
  ],
};
const payDates = { dates: ['2026-11-18', '2026-12-23', '2027-01-20', '2027-02-24', '2027-03-24'] };

createServer(async (req, res) => {
  let raw = '';
  for await (const part of req) raw += part;
  const body = raw ? JSON.parse(raw) : {};
  const url = new URL(req.url, 'http://x');
  const send = (code, data, headers = {}) => { res.writeHead(code, { 'Content-Type': 'application/json', ...headers }); res.end(JSON.stringify(data)); };
  if (url.pathname === '/_log') return send(200, log);
  if (url.pathname === '/_reset') { reset(); return send(200, {}); }
  if (url.pathname === '/_set') { Object.assign(state, body); return send(200, state); }
  log.push({ route: `${req.method} ${url.pathname}`, body: url.pathname === '/api/login' ? null : body });
  if (url.pathname === '/api/open/pay-dates') return send(200, payDates);
  if (url.pathname === '/api/login') {
    if (body.username !== 'sample.person' || body.password !== 'right') return send(401, { success: false, error: 'That username or password is wrong.' });
    return send(200, { success: true }, { 'Set-Cookie': `talli_auth=${encodeURIComponent(TOKEN)}; Path=/; Max-Age=7200; HttpOnly; SameSite=Strict` });
  }
  if (url.pathname === '/api/logout') return send(200, { success: true }, { 'Set-Cookie': 'talli_auth=; Path=/; Max-Age=0' });
  const cookie = /talli_auth=([^;]+)/.exec(req.headers.cookie || '');
  if (!cookie || decodeURIComponent(cookie[1]) !== TOKEN) return send(401, { error: 'Not signed in' });
  const month = (map, on) => { if (on) map[body.month] = new Date().toISOString(); else delete map[body.month]; };
  switch (`${req.method} ${url.pathname}`) {
    case 'GET /api/session-check': return send(200, { authenticated: true });
    case 'GET /api/mobile': return send(200, state.assistance === 'income' ? { ...dashboard, payment_amount: '$1,060', income: { kind: 'income', pwdMonthly: 1060, cdbMonthly: 0, totalMonthly: 1060 } } : dashboard);
    case 'GET /api/check': return state.syncWorks ? send(200, { success: true }) : send(502, { error: 'down' });
    case 'POST /api/paid-status': month(state.paidMonths, body.paid); // falls through
    case 'GET /api/paid-status': return send(200, { paidMonths: state.paidMonths });
    case 'POST /api/report-status': month(state.reportMonths, body.filed); // falls through
    case 'GET /api/report-status': return send(200, { reportMonths: state.reportMonths, pwdApproved: state.assistance !== 'income', assistance: state.assistance });
    case 'POST /api/pwd-profile': state.assistance = { approved: 'pwd', income: 'income' }[body.status]; return send(200, body);
    case 'POST /api/read-messages': state.readIds = body.readIds; // falls through
    case 'GET /api/read-messages': return send(200, { readIds: state.readIds });
    case 'GET /api/taxes': return send(200, { canEstimate: true });
    case 'POST /api/taxes/estimate': return send(200, { lines: [{ label: 'Federal tax, about', amount: 1687 }, { label: 'BC tax, about', amount: 408 }], note: 'This is before any tax already taken off your pay.' });
    default: return send(404, { error: 'No such page' });
  }
}).listen(8787, () => console.log('pretend Talli on 8787'));
