import { el, money, statusBadge } from '../shared/kit.js';
import { decimalUnits, decimalAmount, workflow } from '../shared/workflow.js';

const DEMO_DESTINATIONS = [
  '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU',
  '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin',
  '4Nd1mBQtrMJVYVfKGEzzwr3sCNrXkWgGBxELDCbZNGWR',
];

export function mount(root, { say, slip, live, ready }) {
  const result = el('section', { class: 'result', hidden: '' });
  const reference = el('input', { value: 'run-001', autocomplete: 'off' });
  const rows = el('tbody');
  const total = el('output', { class: 'total', 'aria-live': 'polite' }, '0.00 USDC');
  const add = el('button', { type: 'button' }, 'Add recipient');
  const review = el('button', { type: 'submit', class: 'primary' }, 'Review payout');
  const trackRef = el('input', { autocomplete: 'off' });
  let rowCounter = 0;
  const form = el('form', { class: 'card stack', novalidate: '' },
    el('label', {}, 'Run reference', reference),
    el('div', { class: 'summary' }, el('span', {}, 'Batch total · test USDC'), total),
    el('div', { class: 'table-wrap' }, el('table', {},
      el('thead', {}, el('tr', {}, ...['Recipient', 'Solana address', 'Amount (USDC)', ''].map((v) => el('th', { scope: 'col' }, v)))), rows)),
    el('div', { class: 'actions' }, add, review));
  const readRows = () => [...rows.children].map((row) => {
    const [ref, destination, amount] = row.querySelectorAll('input');
    return { reference: ref.value.trim(), destination: destination.value.trim(), amount: amount.value.trim() };
  });
  function update() {
    const values = readRows().map((r) => decimalUnits(r.amount));
    total.textContent = values.some((v) => v === null) ? 'Invalid amount' :
      money(decimalAmount(values.reduce((sum, v) => sum + v, 0n))) + ' USDC';
    add.disabled = flow.locked() || rows.children.length >= 10;
    for (const row of rows.children) row.querySelector('button').disabled = flow.locked() || rows.children.length <= 1;
  }
  function row() {
    const n = ++rowCounter;
    const input = (label, value, props = {}) => el('input', { 'aria-label': label + ' ' + n, value, autocomplete: 'off', ...props });
    const tr = el('tr', {},
      el('td', {}, input('Recipient reference', ['ana', 'ben', 'cy'][n - 1] || 'recipient-' + n)),
      el('td', {}, input('Recipient address', live ? '' : DEMO_DESTINATIONS[n - 1] || '')),
      el('td', {}, input('Amount', '0.10', { inputmode: 'decimal' })),
      el('td', {}, el('button', { type: 'button', 'aria-label': 'Remove recipient ' + n,
        onclick: () => { if (!flow.locked() && rows.children.length > 1) { tr.remove(); flow.invalidate(); update(); } } }, 'Remove')));
    rows.append(tr);
  }
  function render(view) {
    trackRef.value = view.reference;
    const recipients = view.detail?.recipients || [];
    const failed = recipients.filter((r) => r.status === 'failed').length;
    const paid = recipients.filter((r) => r.status === 'confirmed').length;
    result.hidden = false;
    result.replaceChildren(el('h2', {}, 'Run ' + view.reference),
      el('p', {}, 'Provider operation: ', statusBadge('intent', view.status)),
      el('p', {}, 'Provider batch: ', view.detail?.batchStatus ? statusBadge('payout', view.detail.batchStatus) : 'Unknown'),
      el('ul', { class: 'outcomes' }, ...recipients.map((r) => el('li', {},
        el('span', {}, r.reference + ' · ' + money(r.amount) + ' USDC'), statusBadge('payout', r.status),
        el('small', { class: 'mono' }, r.destination + (r.error ? ' · ' + r.error : ''))))),
      el('p', { class: 'aside' }, 'On-chain success: not independently verified. Payment attribution: not established by provider status.'));
    if (failed) result.append(el('p', { class: 'build-note' },
      (paid ? 'Partial success: ' : '') + failed + ' recipient(s) failed. Do not rerun the batch. Check the original reference and investigate failed recipients individually.'));
  }
  const flow = workflow({ slip, say, live, scope: 'payouts', render, onLock: (locked) => {
    for (const input of form.querySelectorAll('input, button')) input.disabled = locked;
    review.disabled = locked || !ready;
    update();
  } });
  for (let i = 0; i < 3; i++) row();
  add.addEventListener('click', () => { if (rows.children.length < 10 && !flow.locked()) { row(); flow.invalidate(); update(); } });
  form.addEventListener('input', () => { flow.invalidate(); update(); });
  trackRef.addEventListener('input', flow.invalidate);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!ready) return;
    await flow.preview('/api/payouts/preview', { reference: reference.value.trim(), recipients: readRows() },
      (p) => [['Run', p.reference], ['Source', p.from], ...p.recipients.map((r) => [r.reference, r.destination + ' · ' + money(r.amount) + ' USDC']),
        ['Total', money(p.total) + ' USDC'], ['Wallet holds', money(p.available) + ' USDC']], 'Approve batch');
  });
  root.replaceChildren(form, flow.recovery, result,
    el('section', { class: 'card stack' }, el('h2', {}, 'Track original run'),
      el('label', {}, 'Original reference', trackRef),
      el('button', { type: 'button', onclick: () => flow.check('payout', trackRef.value.trim()) }, 'Check status'),
      el('p', { class: 'aside' }, 'In demo mode, name a recipient fail-ben to exercise a partial failure.')));
  flow.refresh();
}
