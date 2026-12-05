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

// Compare the sheet split (Compute split) with the server preview, payable recipients only.
const checkCode = `// Compare the sheet split with TipSplit's preview, payable recipients only.
// If anything differs, stop. Nothing is ever sent from n8n: the manager approves in TipSplit.
const sheet = $('Compute split').first().json;
const preview = $input.first().json;
const payable = (list) =>
  (list || []).filter((r) => r.status === 'payable').map((r) => r.name + '=' + r.amount).sort();
const a = payable(sheet.recipients);
const b = payable(preview.recipients);
if (
  String(sheet.week) !== String(preview.week) ||
  a.length !== b.length ||
  a.some((v, i) => v !== b[i]) ||
  sheet.payableTotal !== preview.payableTotal
) {
  throw new Error('Sheet and TipSplit split differ for ' + preview.week + '. Fix the sheet or the Rota and tips page, then run again.');
}
const managerUrl = String($('Week').first().json.managerUrl).replace(/\\/+$/, '') + '/?week=' + preview.week;
return [{
  json: {
    week: preview.week,
    reference: preview.reference,
    mock: preview.mock === true,
    payableTotal: preview.payableTotal,
    heldTotal: preview.heldTotal,
    managerUrl,
    message: (preview.mock ? 'MOCK payouts. ' : '') + sheet.summaryText +
      '\\n\\nReady to pay ' + preview.payableTotal + ' test USDC. Approve on the TipSplit Payouts page: ' + managerUrl,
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
const mock = res.mock === true;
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
  'TipSplit payout ' + res.status + '.',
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
  `## TipSplit weekly tip sync
1. Every Monday 09:00 (or by hand) it reads Staff, Rota and Tips from the Google Sheet.
2. It works out each share: hours x role points / everyone's hours x points, times the pool.
3. It sends the week's rota and tips to TipSplit. A paid week is locked and refused.
4. It checks TipSplit gets exactly the same split. If not, the run stops.
5. The manager approves and pays on the TipSplit Payouts page. n8n never sends money.
6. Run again after paying: it writes each payment to the Payouts tab.
Staff with a missing or wrong wallet are held, not paid.`,
  4,
);
sticky(
  'Note: setup',
  [880, -420],
  620,
  300,
  `## Set up after import
- **Week node**: week to sync, baseUrl = the TipSplit tunnel URL, managerUrl = the Payouts page on the manager's laptop
- **Header Auth credential**: Name X-TipSplit-Key, Value your TIPSPLIT_TOOL_KEY. Select it on the three HTTP Request nodes
- **Google Sheets** credential on the four Sheets nodes

Slack is optional. The two Slack nodes are switched off. To use them, add a Slack credential and switch them on.

Staff and wallets are edited only on the TipSplit Rota and tips page, never from n8n. Keep the Staff tab in step with it, or the split check stops the run.`,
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
        {
          id: id(),
          name: 'managerUrl',
          value: 'http://localhost:8787/template/tipsplit',
          type: 'string',
        },
      ],
    },
    options: {},
  },
  {
    notes:
      "Fixed week for the demo. For real use, set week to this expression (last ISO week, London time):\n={{ $now.setZone('Europe/London').minus({ weeks: 1 }).toFormat(\"kkkk-'W'WW\") }}",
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
node('Split error', 'n8n-nodes-base.stopAndError', 1, [1540, Y + 220], {
  errorMessage: "={{ 'Could not work out the split for ' + $json.week + ': ' + $json.error }}",
});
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
      'Copies the rota and tip pool for this week to TipSplit. A paid week is locked and refuses the update, so the run goes on to record its payments.',
    notesInFlow: true,
  },
);
ifNode(
  'Paid and locked?',
  [1760, Y + 220],
  "={{ String($json.error?.message ?? $json.error ?? '').includes('locked') }}",
  { type: 'boolean', operation: 'true', singleValue: true },
);
node('Week refused', 'n8n-nodes-base.stopAndError', 1, [1980, Y + 380], {
  errorMessage:
    "={{ 'TipSplit refused ' + $('Week').first().json.week + ' from the sheet: ' + String($json.error?.message ?? $json.error ?? 'no answer') }}",
});
preview('Server preview', [1760, Y]);
ifNode(
  'Already paid?',
  [1980, Y],
  '={{ $json.alreadyPaid !== null && $json.alreadyPaid !== undefined }}',
  { type: 'boolean', operation: 'true', singleValue: true },
);
node('Check match', 'n8n-nodes-base.code', 2, [2200, Y + 60], {
  mode: 'runOnceForAllItems',
  language: 'javaScript',
  jsCode: checkCode,
});
node(
  'Approve in TipSplit',
  'n8n-nodes-base.noOp',
  1,
  [2420, Y + 60],
  {},
  {
    notes: 'Done. Open managerUrl on the manager laptop, check the split and approve there.',
    notesInFlow: true,
  },
);
slack('Tell the manager (Slack, optional)', [2640, Y + 60], '={{ $json.message }}', {
  disabled: true,
});
node('Get batch status', 'n8n-nodes-base.httpRequest', 4.2, [2200, Y - 160], {
  method: 'GET',
  url: BASE.replace(/ }}$/, " + '/api/tips/' + $('Week').first().json.week }}"),
  options: {},
});
node('Payout rows', 'n8n-nodes-base.code', 2, [2420, Y - 160], {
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
node('Write Payouts', 'n8n-nodes-base.googleSheets', 4.5, [2640, Y - 160], {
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
slack(
  'Payout summary (Slack, optional)',
  [2860, Y - 160],
  "={{ $('Payout rows').first().json.managerText }}",
  { disabled: true },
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
link('Split OK?', 'Split error', 1);
link('Send week to TipSplit', 'Server preview', 0);
link('Send week to TipSplit', 'Paid and locked?', 1);
link('Paid and locked?', 'Server preview', 0);
link('Paid and locked?', 'Week refused', 1);
link('Server preview', 'Already paid?');
link('Already paid?', 'Get batch status', 0);
link('Already paid?', 'Check match', 1);
link('Check match', 'Approve in TipSplit');
link('Approve in TipSplit', 'Tell the manager (Slack, optional)');
link('Get batch status', 'Payout rows');
link('Payout rows', 'Write Payouts');
link('Write Payouts', 'Payout summary (Slack, optional)');

const wf = {
  name: 'TipSplit weekly tip sync',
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
