const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

// In-process tests for web/js/webmcp.js:
//   - the registered tool set is exactly what we intend
//   - the record of a filing is confirmation-gated
//   - no credential ever becomes a tool argument
//
// The last group is the point of this file: nobody should "helpfully" add a SIN, PIN
// or password argument, or a tool that files a report for someone.

const ROOT = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(ROOT, 'web/js/webmcp.js'), 'utf8');

// Run the browser IIFE under Node with a stubbed modelContext. Registration is
// a sequential await loop, so the tools land across microtasks -- drain the
// queue before asserting, or you only ever see the first one.
async function loadTools() {
  const registered = [];
  const sandbox = {
    document: { modelContext: { registerTool: async (t) => { registered.push(t); return {}; } } },
    fetch: async () => ({ ok: true, json: async () => ({}) }),
    console: { warn() {} },
  };
  vm.runInNewContext(source, sandbox);
  await new Promise((resolve) => setImmediate(resolve));
  return registered;
}

async function main() {
const tools = await loadTools();
const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
const names = tools.map((t) => t.name).sort();

// --- the tool set -----------------------------------------------------------
assert.deepStrictEqual(names, [
  'check_dtc_eligibility',
  'get_benefit_status',
  'get_filing_status',
  'get_messages',
  'get_paid_status',
  'get_payments',
  'get_profile',
  'get_report_status',
  'mark_messages_read',
  'mark_payment_paid',
  'mark_taxes_filed',
], 'registered tool set changed');

for (const tool of tools) {
  assert.strictEqual(typeof tool.execute, 'function', `${tool.name} has no execute`);
  assert.strictEqual(tool.inputSchema.type, 'object', `${tool.name} schema is not an object`);
  assert.ok(tool.description && tool.description.length > 20, `${tool.name} needs a real description`);
}

// --- gating -----------------------------------------------------------------
const gated = tools.filter((t) => t.requiresConfirmation).map((t) => t.name).sort();
assert.deepStrictEqual(gated, ['mark_taxes_filed'],
  'the confirmation-gated set changed -- it records a filing, do not ungate it');

// --- credentials never become arguments -------------------------------------
const FORBIDDEN = ['sin', 'pin', 'password', 'bceid', 'phone'];
for (const tool of tools) {
  for (const prop of Object.keys(tool.inputSchema.properties || {})) {
    assert.ok(!FORBIDDEN.includes(prop.toLowerCase()),
      `${tool.name} takes "${prop}" as an argument -- credentials must not pass through a tool call`);
  }
}

// Talli never files the report or touches the PIN.
assert.ok(!names.some((n) => /pin|submit/i.test(n)), 'no tool may file a report or set a PIN');
assert.ok(!/['"`]\/api\/(profile\/pin|submit-report)/.test(source), 'webmcp.js must not call those endpoints');

console.log(`✓ webmcp: ${tools.length} tools, ${gated.length} confirmation-gated, no credential arguments`);
}

main().catch((err) => { console.error(err); process.exit(1); });
