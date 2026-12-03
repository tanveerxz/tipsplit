const $ = (id) => document.getElementById(id);
const form = $('send');
const slip = $('slip');
const notice = $('notice');
let operations = [];
const tracking = new Set();
const workflowSteps = [...document.querySelectorAll('.steps li')];
const examplesMenu = document.querySelector('.examples-menu');
const examplesTrigger = document.querySelector('.examples-trigger');
const examplesPanel = document.querySelector('.examples-panel');

function setExamplesOpen(open, returnFocus = false) {
  examplesTrigger.setAttribute('aria-expanded', String(open));
  examplesPanel.hidden = !open;
  if (!open && returnFocus) examplesTrigger.focus();
}

examplesTrigger.addEventListener('click', () => {
  setExamplesOpen(examplesTrigger.getAttribute('aria-expanded') !== 'true');
});
examplesMenu.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !examplesPanel.hidden) {
    event.preventDefault();
    setExamplesOpen(false, true);
  }
  if (event.key === 'ArrowDown' && document.activeElement === examplesTrigger) {
    event.preventDefault();
    setExamplesOpen(true);
    examplesPanel.querySelector('a').focus();
  }
});
examplesPanel.addEventListener('click', (event) => {
  if (event.target.closest('a')) setExamplesOpen(false);
});
document.addEventListener('click', (event) => {
  if (!examplesMenu.contains(event.target)) setExamplesOpen(false);
});

function setWorkflow(step) {
  workflowSteps.forEach((item, index) => item.classList.toggle('active', index === step));
}

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === 'class') node.className = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value);
  }
  node.append(...children);
  return node;
}

async function api(path, body) {
  const response = await fetch(
    path,
    body === undefined
      ? {}
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
  );
  const data = await response.json().catch(() => ({}));
  if (!response.ok)
    throw Object.assign(new Error(data.error ?? `Request failed (HTTP ${response.status})`), {
      advice: data.advice ?? null,
      outcomeUnknown: data.outcomeUnknown === true,
    });
  return data;
}

const short = (value) => `${value.slice(0, 4)}â€¦${value.slice(-4)}`;
function money(value) {
  const [whole, fraction = ''] = value.split('.');
  return `${whole}.${fraction.replace(/0+$/, '').padEnd(2, '0')}`;
}
function nextReference(reference) {
  return /\d+$/.test(reference)
    ? reference.replace(/\d+$/, (n) => String(Number(n) + 1).padStart(n.length, '0'))
    : `${reference}-2`;
}

function say(kind, message, details = {}) {
  notice.replaceChildren();
  notice.hidden = message === undefined;
  if (message === undefined) return;
  notice.dataset.kind = kind;
  notice.append(el('p', {}, message));
  if (details.advice) notice.append(el('p', {}, details.advice));
  if (details.outcomeUnknown)
    notice.append(
      el(
        'p',
        {},
        'The payment may still have gone through. Check the SDP dashboard, and keep the same reference.',
      ),
    );
}

function renderOperations() {
  const rows = operations.map((op) => {
    const status = el(
      'td',
      {},
      el('span', { class: 'status', 'data-progress': op.progress }, op.label),
    );
    if (op.note) status.append(el('div', { class: 'aside' }, op.note));
    const actions = el('td');
    if (op.explorer)
      actions.append(
        el(
          'a',
          { href: op.explorer, target: '_blank', rel: 'noopener noreferrer' },
          'Explorer â†—',
        ),
      );
    if (op.progress === 'unknown')
      status.append(
        el(
          'div',
          { class: 'aside' },
          'Check the SDP dashboard. To retry, check this same reference again.',
        ),
      );
    if (op.progress === 'pending')
      actions.append(
        ' ',
        el(
          'button',
          { class: 'link', type: 'button', onclick: () => track(op.reference) },
          'Check',
        ),
      );
    return el(
      'tr',
      {},
      el('td', { class: 'mono' }, op.reference),
      el('td', { class: 'mono', title: op.destination }, short(op.destination)),
      el('td', { class: 'num' }, money(op.amount)),
      status,
      actions,
    );
  });
  $('ops').replaceChildren(
    ...(rows.length
      ? rows
      : [el('tr', {}, el('td', { class: 'empty', colspan: '5' }, 'No payments yet.'))]),
  );
}

function renderWallet(wallet) {
  $('address').textContent = wallet.address;
  $('balance').textContent = money(wallet.usdc);
}
function upsert(operation) {
  operations = [operation, ...operations.filter((op) => op.reference !== operation.reference)];
  renderOperations();
}

async function load() {
  try {
    const state = await api('/api/state');
    renderWallet(state.wallet);
    operations = state.operations;
    renderOperations();
  } catch (e) {
    say('error', e.message, e);
  }
}

async function track(reference) {
  if (tracking.has(reference)) return;
  tracking.add(reference);
  setWorkflow(3);
  try {
    for (let attempt = 0; attempt < 24; attempt++) {
      const { operation } = await api(`/api/operations/${encodeURIComponent(reference)}`);
      upsert(operation);
      if (operation.progress === 'done') {
        say('ok', `${reference} is confirmed.`);
        break;
      }
      if (operation.progress === 'failed') {
        say('error', `${reference} failed.`, { advice: operation.note });
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 5000));
    }
  } catch (e) {
    say('error', e.message, e);
  } finally {
    tracking.delete(reference);
    load();
  }
}

function showSlip(preview, token) {
  const rows = [
    ['Reference', preview.reference],
    ['From', preview.from],
    ['To', preview.destination],
    ['Amount', `${money(preview.amount)} USDC`],
    ['Wallet holds', `${money(preview.available)} USDC`],
  ].map(([term, value]) => el('div', {}, el('dt', {}, term), el('dd', {}, value)));
  slip.replaceChildren(el('h3', {}, token ? 'Ready to send' : 'Not sent'), el('dl', {}, ...rows));
  if (preview.notes.length) slip.append(el('ul', {}, ...preview.notes.map((n) => el('li', {}, n))));
  if (preview.repeat)
    slip.append(
      el(
        'p',
        { class: 'aside' },
        'This reference was used before. Sending again repeats that same payment; it cannot pay twice.',
      ),
    );
  const actions = el('div', { class: 'actions' });
  if (token) {
    const approve = el('button', { class: 'primary', type: 'button' }, 'Approve and send');
    approve.addEventListener('click', () => approveSend(token, approve));
    actions.append(approve);
  }
  actions.append(el('button', { type: 'button', onclick: hideSlip }, token ? 'Cancel' : 'Close'));
  slip.append(actions);
  setWorkflow(1);
  slip.hidden = false;
  slip.scrollIntoView({ block: 'nearest' });
}
function hideSlip(resetWorkflow = true) {
  if (resetWorkflow) setWorkflow(0);
  slip.hidden = true;
  slip.replaceChildren();
}

async function approveSend(token, button) {
  button.disabled = true;
  setWorkflow(2);
  try {
    const { operation } = await api('/api/send/execute', { token });
    hideSlip(false);
    setWorkflow(3);
    say('ok', `Sent ${operation.reference} to SDP. Watching for confirmation.`);
    form.reference.value = nextReference(operation.reference);
    upsert(operation);
    track(operation.reference);
  } catch (e) {
    hideSlip(false);
    setWorkflow(e.outcomeUnknown ? 3 : 0);
    say('error', e.message, e);
    load();
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = $('check');
  button.disabled = true;
  hideSlip();
  say();
  try {
    const { preview, token } = await api('/api/send/preview', {
      reference: form.reference.value.trim(),
      destination: form.destination.value.trim(),
      amount: form.amount.value.trim(),
    });
    showSlip(preview, token);
  } catch (e) {
    setWorkflow(0);
    say('error', e.message, e);
  } finally {
    button.disabled = false;
  }
});
// An approval covers the exact values previewed, so any edit withdraws it.
form.addEventListener('input', hideSlip);

load();
