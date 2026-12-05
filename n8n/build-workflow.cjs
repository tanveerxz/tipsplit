const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const root = process.argv[2];
const splitSrc = fs
  .readFileSync(path.join(root, 'examples/tipsplit/split.js'), 'utf8')
  .replace(/^export /gm, '');
if (/\bexport\b/.test(splitSrc.replace(/\/\/.*$/gm, ''))) throw new Error('export left');

const nodes = [];
const connections = {};
const id = () => crypto.randomUUID();
function node(name, type, typeVersion, position, parameters, extra = {}) {
  nodes.push({ parameters, id: id(), name, type, typeVersion, position, ...extra });
  return name;
}
function link(from, to, output = 0) {
  connections[from] ??= { main: [] };
  while (connections[from].main.length <= output) connections[from].main.push([]);
  connections[from].main[output].push({ node: to, type: 'main', index: 0 });
}
function sticky(name, position, width, height, content, color) {
  node(name, 'n8n-nodes-base.stickyNote', 1, position, {
    content,
    height,
    width,
    ...(color ? { color } : {}),
  });
}
// The server URL lives on the Week node and the key in a Header Auth credential, so the
// workflow also works on n8n Cloud, where $env is blocked.
const BASE = "={{ String($('Week').first().json.baseUrl).replace(/\\/+$/, '') }}";
const headers = {
  parameters: [{ name: 'X-TipSplit-Key', value: '={{ $env.TIPSPLIT_TOOL_KEY }}' }],
};
const channel = { __rl: true, value: '#tipsplit-approvals', mode: 'name' };
function slack(name, position, text, extra = {}) {
  return node(
    name,
    'n8n-nodes-base.slack',
    2.3,
    position,
    { select: 'channel', channelId: channel, text, otherOptions: {} },
    { executeOnce: true, ...extra },
  );
}
function sheetRead(name, tab, position) {
  return node(
    name,
    'n8n-nodes-base.googleSheets',
    4.5,
    position,
    {
      operation: 'read',
      documentId: { __rl: true, value: 'REPLACE_WITH_SHEET_ID', mode: 'id' },
      sheetName: { __rl: true, value: tab, mode: 'name' },
      options: {},
    },
    { executeOnce: true, alwaysOutputData: true },
  );
}
function ifNode(name, position, leftValue, operator) {
  return node(name, 'n8n-nodes-base.if', 2, position, {
    conditions: {
      options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' },
      conditions: [{ id: id(), leftValue, rightValue: '', operator }],
      combinator: 'and',
    },
    options: {},
  });
}
function preview(name, position) {
  return node(name, 'n8n-nodes-base.httpRequest', 4.2, position, {
    method: 'POST',
    url: BASE.replace(/ }}$/, " + '/api/tips/preview' }}"),
    sendHeaders: true,
    headerParameters: headers,
    sendBody: true,
    specifyBody: 'json',
    jsonBody: "={{ JSON.stringify({ week: $('Week').first().json.week }) }}",
    options: {},
  });
}

// Shared comparison used by both Check match nodes.
const checkCode = (
  refuseIfPaid,
) => `// Compare the sheet split (Compute split) with the server preview, payable recipients only.
// If anything differs, stop: nothing is sent.
const sheet = $('Compute split').first().json;
const preview = $input.first().json;
${
  refuseIfPaid
    ? `if (preview.alreadyPaid) {
  throw new Error('Week already paid (batch ' + preview.alreadyPaid.batchId + '). Nothing sent.');
}
`
    : ''
}const payable = (list) =>
  (list || []).filter((r) => r.status === 'payable').map((r) => r.name + '=' + r.amount).sort();
const a = payable(sheet.recipients);
const b = payable(preview.recipients);
if (
  String(sheet.week) !== String(preview.week) ||
  a.length !== b.length ||
  a.some((v, i) => v !== b[i]) ||
  sheet.payableTotal !== preview.payableTotal
) {
  throw new Error('Sheet and server split differ. Nothing sent.');
}
const header = preview.mock ? 'MOCK payout (no real transaction)\\n' : '';
return [{
  json: {
    week: preview.week,
    reference: preview.reference,
    mock: preview.mock === true,
    payableTotal: preview.payableTotal,
    heldTotal: preview.heldTotal,
    previewToken: preview.previewToken,
    approvalText: header + sheet.summaryText + '\\n\\nApprove to send ' + preview.payableTotal +
      ' test USDC on Solana devnet as one batch.',
  },
}];`;

const computeCode = `// ---- TipSplit split rule: examples/tipsplit/split.js, verbatim except the export keywords ----
${splitSrc}
// ---- end of split rule ----

const week = String($('Week').first().json.week).trim();
const reference = 'tips-lantern-' + week;
const clean = (v) => String(v ?? '').trim();
try {
  const staffRows = $('Read Staff').all().map((i) => i.json).filter((r) => clean(r.name));
  const rotaRows = $('Read Rota').all().map((i) => i.json).filter((r) => clean(r.week) === week);
  const tipRow = $('Read Tips').all().map((i) => i.json).find((r) => clean(r.week) === week);
  if (!tipRow) throw new SplitError('No tips recorded for ' + week);
  if (rotaRows.length === 0) throw new SplitError('No rota rows for ' + week);
  const staff = staffRows.map((s) => {
    const shift = rotaRows.find((r) => clean(r.name).toLowerCase() === clean(s.name).toLowerCase());
    return {
      name: clean(s.name),
      role: clean(s.role),
      points: clean(s.points),
      wallet: clean(s.wallet),
      hours: shift ? clean(shift.hours) : '0',
      note: shift ? clean(shift.note) : '',
    };
  });
  const split = computeSplit({ total: clean(tipRow.total), staff });
  const lines = split.recipients.map((r) => {
    let line = r.name + ' (' + r.role + '): ' + r.hours + ' h x ' + r.points + ' pts = ' +
      r.amount + ' USDC, ' + r.percent + '% of pool';
    if (r.status === 'held') line += '. HELD: ' + r.holdReason;
    if (r.status === 'no_share') line += '. No share this week';
    return line;
  });
  const summaryText = [
    'TipSplit ' + week + ' (' + reference + ')',
    'Pool: ' + split.total + ' USDC. To pay: ' + split.payableTotal + ' USDC. Held: ' + split.heldTotal + ' USDC.',
    '',
    ...lines,
  ].join('\\n');
  return [{
    json: {
      week,
      reference,
      total: split.total,
      payableTotal: split.payableTotal,
      heldTotal: split.heldTotal,
      recipients: split.recipients,
      summaryText,
      sync: {
        week,
        total: clean(tipRow.total),
        covers: clean(tipRow.covers),
        source: clean(tipRow.source),
        rota: staff.map((s) => ({ name: s.name, hours: s.hours, note: s.note })),
      },
    },
  }];
} catch (err) {
  if (err instanceof SplitError) return [{ json: { week, reference, error: err.message } }];
  throw err;
}`;

const rowsCode = `// Flatten the batch status into one row per person for the Payouts tab.
const res = $input.first().json;
const exec = $('Execute payout').first().json;
const mock = res.mock === true || exec.mock === true;
const alreadyPaid = res.alreadyPaid === true || exec.alreadyPaid === true;
const updatedAt = new Date().toISOString();
const base = { week: res.week, reference: res.reference, batchId: res.batchId || '', updatedAt };
const rows = [];
for (const r of res.recipients || []) {
  rows.push({
    ...base,
    name: r.name,
    amount: r.amount,
    status: r.status,
    signature: r.signature ? (mock ? 'MOCK ' + r.signature : r.signature) : '',
    explorer: mock ? 'MOCK, no transaction' : r.explorer || '',
  });
}
for (const h of res.held || []) {
  rows.push({
    ...base,
    name: h.name,
    amount: h.amount,
    status: 'held',
    signature: '',
    explorer: h.holdReason ? 'Held: ' + h.holdReason : 'Held',
  });
}
const lines = rows.map((r) =>
  r.name + ': ' + r.amount + ' USDC, ' + r.status + (r.explorer ? ', ' + r.explorer : ''),
);
const managerText = [
  alreadyPaid ? 'Already paid. No second payment was made.' : 'TipSplit payout ' + res.status + '.',
  (mock ? 'MOCK payout. ' : '') + 'Week ' + res.week + ', ' + res.reference + ', batch ' + res.batchId + '.',
  '',
  ...lines,
].join('\\n');
return rows.map((r) => ({ json: { ...r, managerText } }));`;

// ---- Sticky notes ----
sticky(
  'Note: how it works',
  [-80, -420],
  900,
  300,
  `## TipSplit weekly tip payout
1. Every Monday 09:00 (or by hand) it reads Staff, Rota and Tips from the Google Sheet.
2. It works out each share: hours x role points / everyone's hours x points, times the pool.
3. It sends the week's rota and tips to TipSplit (a paid week is locked and refused), then
   checks the payout server gets exactly the same split. If not, nothing is sent.
4. It asks the manager in Slack to Approve or Reject.
5. On Approve it gets a fresh preview, checks again and sends one Solana devnet batch of test USDC.
6. It writes the result to the Payouts tab and posts a summary.
Staff with a missing or wrong wallet are held, not paid.`,
  4,
);
sticky(
  'Note: setup',
  [880, -420],
  620,
  300,
  `## Set up after import
- **Week node**: set baseUrl to the TipSplit tunnel URL, no trailing slash
- **Header Auth credential** named TipSplit key: Name X-TipSplit-Key, Value your TIPSPLIT_TOOL_KEY. Select it on the five HTTP Request nodes

Credentials are stripped from this file. Add them after import:
- Google Sheets on the four Sheets nodes, and swap REPLACE_WITH_SHEET_ID for the sheet ID
- Slack on every Slack node

Staff and wallets are edited only on the TipSplit Rota and tips page, never from n8n. Keep the Staff tab in step with it, or the split check stops the run.

Never paste the key into a node. Keep it in the credential.`,
  6,
);

// ---- Nodes ----
const Y = 300;
node('Manual Trigger', 'n8n-nodes-base.manualTrigger', 1, [0, 200], {});
node('Every Monday 09:00', 'n8n-nodes-base.scheduleTrigger', 1.2, [0, 400], {
  rule: {
    interval: [
      { field: 'weeks', weeksInterval: 1, triggerAtDay: [1], triggerAtHour: 9, triggerAtMinute: 0 },
    ],
  },
});
node(
  'Week',
  'n8n-nodes-base.set',
  3.4,
  [220, Y],
  {
    assignments: {
      assignments: [
        { id: id(), name: 'week', value: '2026-W49', type: 'string' },
        { id: id(), name: 'baseUrl', value: 'https://REPLACE-TUNNEL-URL', type: 'string' },
      ],
    },
    options: {},
  },
  {
    notes:
      "Fixed to 2026-W49 for the demo. For real use, set the value to this expression (last ISO week, London time):\n={{ $now.setZone('Europe/London').minus({ weeks: 1 }).toFormat(\"kkkk-'W'WW\") }}",
    notesInFlow: true,
  },
);
sheetRead('Read Staff', 'Staff', [440, Y]);
sheetRead('Read Rota', 'Rota', [660, Y]);
sheetRead('Read Tips', 'Tips', [880, Y]);
node('Compute split', 'n8n-nodes-base.code', 2, [1100, Y], {
  mode: 'runOnceForAllItems',
  language: 'javaScript',
  jsCode: computeCode,
});
ifNode('Split OK?', [1320, Y], '={{ $json.error }}', {
  type: 'string',
  operation: 'empty',
  singleValue: true,
});
slack(
  'Notify error',
  [1540, Y + 220],
  "={{ 'TipSplit could not work out the split for ' + $json.week + ': ' + $json.error + '. Nothing sent.' }}",
);
node(
  'Send week to TipSplit',
  'n8n-nodes-base.httpRequest',
  4.2,
  [1540, Y],
  {
    method: 'POST',
    url: BASE.replace(/ }}$/, " + '/api/tipsplit/weeks' }}"),
    sendBody: true,
    specifyBody: 'json',
    jsonBody: "={{ JSON.stringify($('Compute split').first().json.sync) }}",
    options: {},
  },
  {
    onError: 'continueErrorOutput',
    notes:
      'Copies the rota and tip pool for this week from the sheet to TipSplit. A paid week is locked and refused, so a rerun can never change what was paid.',
    notesInFlow: true,
  },
);
slack(
  'Week not updated',
  [1760, Y + 220],
  "={{ 'TipSplit did not accept ' + $('Week').first().json.week + ' from the sheet: ' + String($json.error?.message ?? $json.error ?? 'no answer') + '. Nothing sent.' }}",
);
preview('Server preview', [1760, Y]);
ifNode(
  'Already paid?',
  [1980, Y],
  '={{ $json.alreadyPaid !== null && $json.alreadyPaid !== undefined }}',
  { type: 'boolean', operation: 'true', singleValue: true },
);
slack(
  'Week already paid',
  [2200, Y - 220],
  "={{ 'Week ' + $json.week + ' already paid (batch ' + $json.alreadyPaid.batchId + '). Nothing sent.' }}",
);
node('Check match', 'n8n-nodes-base.code', 2, [2200, Y], {
  mode: 'runOnceForAllItems',
  language: 'javaScript',
  jsCode: checkCode(false),
});
node('Ask manager', 'n8n-nodes-base.slack', 2.3, [2420, Y], {
  operation: 'sendAndWait',
  select: 'channel',
  channelId: channel,
  message: '={{ $json.approvalText }}',
  approvalOptions: {
    values: { approvalType: 'double', approveLabel: 'Approve', disapproveLabel: 'Reject' },
  },
  options: {},
});
ifNode('Approved?', [2640, Y], '={{ $json.data.approved }}', {
  type: 'boolean',
  operation: 'true',
  singleValue: true,
});
slack(
  'Rejected, nothing sent',
  [2860, Y + 220],
  "={{ 'Rejected, nothing sent for ' + $('Check match').first().json.reference + '.' }}",
);
preview('Server preview (fresh)', [2860, Y]);
node('Check match again', 'n8n-nodes-base.code', 2, [3080, Y], {
  mode: 'runOnceForAllItems',
  language: 'javaScript',
  jsCode: checkCode(true),
});
node(
  'Execute payout',
  'n8n-nodes-base.httpRequest',
  4.2,
  [3300, Y],
  {
    method: 'POST',
    url: BASE.replace(/ }}$/, " + '/api/tips/execute' }}"),
    sendHeaders: true,
    headerParameters: headers,
    sendBody: true,
    specifyBody: 'json',
    jsonBody: '={{ JSON.stringify({ previewToken: $json.previewToken }) }}',
    options: {},
  },
  {
    retryOnFail: false,
    onError: 'continueErrorOutput',
    notes:
      'Retry on fail is OFF on purpose. Never auto-resend when the outcome is unknown: a timeout may still have paid. On error it posts "Check before retrying" so a person checks the batch status first.',
    notesInFlow: true,
  },
);
slack(
  'Check before retrying',
  [3520, Y + 220],
  "={{ 'Payout call for ' + $('Check match again').first().json.reference + ' failed or timed out. The outcome is unknown. Check the batch status for week ' + $('Check match again').first().json.week + ' before retrying. Do not resend blind.' }}",
);
node('Wait 10s', 'n8n-nodes-base.wait', 1.1, [3520, Y], { amount: 10, unit: 'seconds' });
node('Get batch status', 'n8n-nodes-base.httpRequest', 4.2, [3740, Y], {
  method: 'GET',
  url: BASE.replace(/ }}$/, " + '/api/tips/' + $('Week').first().json.week }}"),
  sendHeaders: true,
  headerParameters: headers,
  options: {},
});
node('Payout rows', 'n8n-nodes-base.code', 2, [3960, Y], {
  mode: 'runOnceForAllItems',
  language: 'javaScript',
  jsCode: rowsCode,
});
const cols = [
  'week',
  'reference',
  'name',
  'amount',
  'status',
  'signature',
  'explorer',
  'batchId',
  'updatedAt',
];
node('Write Payouts', 'n8n-nodes-base.googleSheets', 4.5, [4180, Y], {
  operation: 'appendOrUpdate',
  documentId: { __rl: true, value: 'REPLACE_WITH_SHEET_ID', mode: 'id' },
  sheetName: { __rl: true, value: 'Payouts', mode: 'name' },
  columns: {
    mappingMode: 'defineBelow',
    value: Object.fromEntries(cols.map((c) => [c, '={{ $json.' + c + ' }}'])),
    matchingColumns: ['week', 'name'],
    schema: cols.map((c) => ({
      id: c,
      displayName: c,
      required: false,
      defaultMatch: false,
      display: true,
      type: 'string',
      canBeUsedToMatch: true,
    })),
  },
  options: {},
});
slack('Payout summary', [4400, Y], "={{ $('Payout rows').first().json.managerText }}");

sticky(
  'Note: approval',
  [2340, 520],
  420,
  200,
  `### Manager approval
Slack "Send message and wait for response" with Approve / Reject buttons.
You can swap this for Gmail "Send message and wait for response" (approval) if the manager prefers email. Keep the Approved? check on $json.data.approved.`,
  5,
);
sticky(
  'Note: fresh preview',
  [2820, 520],
  460,
  200,
  `### Why preview again
Preview tokens expire after 10 minutes and the manager may take longer. So after Approve we ask the server again, check the split still matches, then pay with the fresh token.`,
  7,
);

// ---- Connections ----
link('Manual Trigger', 'Week');
link('Every Monday 09:00', 'Week');
link('Week', 'Read Staff');
link('Read Staff', 'Read Rota');
link('Read Rota', 'Read Tips');
link('Read Tips', 'Compute split');
link('Compute split', 'Split OK?');
link('Split OK?', 'Send week to TipSplit', 0);
link('Send week to TipSplit', 'Server preview', 0);
link('Send week to TipSplit', 'Week not updated', 1);
link('Split OK?', 'Notify error', 1);
link('Server preview', 'Already paid?');
link('Already paid?', 'Week already paid', 0);
link('Already paid?', 'Check match', 1);
link('Check match', 'Ask manager');
link('Ask manager', 'Approved?');
link('Approved?', 'Server preview (fresh)', 0);
link('Approved?', 'Rejected, nothing sent', 1);
link('Server preview (fresh)', 'Check match again');
link('Check match again', 'Execute payout');
link('Execute payout', 'Wait 10s', 0);
link('Execute payout', 'Check before retrying', 1);
link('Wait 10s', 'Get batch status');
link('Get batch status', 'Payout rows');
link('Payout rows', 'Write Payouts');
link('Write Payouts', 'Payout summary');

const wf = {
  name: 'TipSplit weekly tip payout',
  nodes,
  connections,
  active: false,
  settings: { executionOrder: 'v1', timezone: 'Europe/London', saveManualExecutions: true },
  pinData: {},
  tags: [],
};
for (const [from, c] of Object.entries(connections)) {
  if (!nodes.find((n) => n.name === from)) throw new Error('bad from ' + from);
  for (const out of c.main)
    for (const t of out)
      if (!nodes.find((n) => n.name === t.node)) throw new Error('bad to ' + t.node);
}
for (const n of nodes)
  if (n.type === 'n8n-nodes-base.httpRequest') {
    delete n.parameters.sendHeaders;
    delete n.parameters.headerParameters;
    n.parameters = {
      authentication: 'genericCredentialType',
      genericAuthType: 'httpHeaderAuth',
      ...n.parameters,
    };
  }
// Optional: node build-workflow.cjs ROOT SHEET_ID BASE_URL writes a filled local copy to
// n8n/tipsplit-workflow.local.json (gitignored). The committed file keeps placeholders.
const [, , , sheetId, baseUrl] = process.argv;
let out = JSON.stringify(wf, null, 2) + '\n';
let file = 'n8n/tipsplit-workflow.json';
if (sheetId && baseUrl) {
  out = out
    .split('REPLACE_WITH_SHEET_ID')
    .join(sheetId)
    .split('https://REPLACE-TUNNEL-URL')
    .join(baseUrl);
  file = 'n8n/tipsplit-workflow.local.json';
}
fs.writeFileSync(path.join(root, file), out);
console.log('nodes', nodes.length);
