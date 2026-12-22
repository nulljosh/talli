const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { chequeCalendar } = require('../src/calendar');
const { CHEQUE_ISSUE_DATES } = require('../src/pay-dates');

let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); console.log(`  [OK] ${name}`); passed++; } catch (e) { console.log(`  [FAIL] ${name}: ${e.message}`); failed++; } };
const ics = chequeCalendar('2026-12-22');
const events = ics.replace(/\r\n /g, '').split('BEGIN:VEVENT').slice(1);
const field = (e, name) => new RegExp(`^${name}[^:]*:(.*)\\r$`, 'm').exec(e)?.[1];

test('one event per published cheque day, on that day', () => {
  assert.deepStrictEqual(events.map((e) => field(e, 'DTSTART')), CHEQUE_ISSUE_DATES.map((d) => d.replace(/-/g, '')));
});
test('each is one whole day, over a month end too', () => {
  const [e] = chequeCalendar('2026-12-22', ['2027-12-31']).split('BEGIN:VEVENT').slice(1);
  assert.strictEqual(field(e, 'DTEND'), '20280101');
  assert.ok(events.every((x) => Number(field(x, 'DTEND')) - Number(field(x, 'DTSTART')) === 1));
});
test('it names the month the cheque is for, which is the next one', () => {
  assert.match(events[0], /for February\./);
  assert.match(events[CHEQUE_ISSUE_DATES.indexOf('2026-12-16')], /for January\./);
});
test('ids are unique and stay the same, so a refresh never doubles a day', () => {
  const ids = events.map((e) => field(e, 'UID'));
  assert.strictEqual(new Set(ids).size, ids.length);
  assert.strictEqual(chequeCalendar('2026-12-22'), ics);
});
test('the file is valid: CRLF everywhere, no line over 75 bytes, every block closed', () => {
  assert.ok(!/[^\r]\n/.test(ics) && ics.endsWith('END:VCALENDAR\r\n'));
  assert.ok(ics.split('\r\n').every((l) => Buffer.byteLength(l) <= 75));
  for (const b of ['VCALENDAR', 'VEVENT', 'VALARM']) assert.strictEqual(ics.split(`BEGIN:${b}`).length, ics.split(`END:${b}`).length);
});
test('the pay dates page offers it, and lists the same days', () => {
  const page = fs.readFileSync(path.join(__dirname, '../web/pay-dates.html'), 'utf8');
  assert.ok(page.includes('webcal://talli.jaybulb.com/api/open/pay-dates.ics'));
  assert.deepStrictEqual([...page.matchAll(/data-day="([^"]+)"/g)].map((m) => m[1]).sort(), [...CHEQUE_ISSUE_DATES]);
});
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
