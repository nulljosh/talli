// BC cheque days as a calendar anyone can subscribe to (RFC 5545): one all-day event per date in
// src/pay-dates.js, with a reminder at 9 the morning before. No account, nothing personal in it.
const { CHEQUE_ISSUE_DATES } = require('./pay-dates');

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const compact = (day) => day.replace(/-/g, '');
const dayAfter = (day) => new Date(Date.parse(day) + 864e5).toISOString().slice(0, 10);
const escape = (s) => s.replace(/[\\;,]/g, '\\$&').replace(/\n/g, '\\n');

// A line may be 75 bytes at most; the rest carries on after a line break and a space.
function fold(line) {
  const out = [];
  let part = '', size = 0;
  for (const ch of line) {
    const n = Buffer.byteLength(ch);
    if (size + n > 74) { out.push(part); part = ''; size = 0; }
    part += ch; size += n;
  }
  return [...out, part].join('\r\n ');
}

/** updated is the day the dates were last checked, so the file only changes when they do. */
function chequeCalendar(updated, dates = CHEQUE_ISSUE_DATES) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Talli//BC cheque days//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'NAME:BC cheque days', 'X-WR-CALNAME:BC cheque days', 'X-WR-TIMEZONE:America/Vancouver', 'REFRESH-INTERVAL;VALUE=DURATION:P1W', 'X-PUBLISHED-TTL:P1W'];
  for (const day of dates) {
    const month = MONTHS[Number(day.slice(5, 7)) % 12];   // each cheque is for the month after
    lines.push('BEGIN:VEVENT', `UID:cheque-${day}@talli.jaybulb.com`, `DTSTAMP:${compact(updated)}T000000Z`,
      `DTSTART;VALUE=DATE:${compact(day)}`, `DTEND;VALUE=DATE:${compact(dayAfter(day))}`, 'SUMMARY:Cheque day',
      `DESCRIPTION:${escape(`Income assistance and disability assistance (PWD) for ${month}. From the province's schedule, by Talli.`)}`,
      'URL:https://talli.jaybulb.com/pay-dates', 'TRANSP:TRANSPARENT',
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Cheque day tomorrow', 'TRIGGER:-PT15H', 'END:VALARM', 'END:VEVENT');
  }
  return [...lines, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}

module.exports = { chequeCalendar };
