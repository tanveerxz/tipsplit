import { $, el } from '../shared/kit.js';
import { badge, call, say, setup, table, txCell, usdc } from './common.js';

const TERMINAL = ['confirmed', 'failed', 'partially_failed'];
const UNKNOWN_KEY = 'tipsplit:unknown:';
let config;
let polling = 0;

const week = () => $('week').value;
const unknownFor = (w) => localStorage.getItem(UNKNOWN_KEY + w) !== null;

function renderPreview(p) {
  const payable = p.recipients.filter((r) => r.status === 'payable');
  const held = p.recipients.filter((r) => r.status === 'held');
  const box = $('preview');
  box.hidden = false;
  $('empty').hidden = true;
  box.replaceChildren(
    el(
      'div',
      { class: 'head' },
      el('h2', {}, 'Split for ' + p.week),
      el('span', { class: 'mono aside' }, 'Reference ' + p.reference),
    ),
    table(
      ['Name', 'Role', 'Hours', 'Points', 'Amount', '% of pool', 'Status'],
      p.recipients.map((r) => [
        r.name,
        r.role,
        r.hours,
        r.points,
        usdc(r.amount),
        r.percent + '%',
        badge(r.status, r.holdReason),
      ]),
      [2, 3, 4, 5],
    ),
    el(
      'dl',
      { class: 'totals' },
      el('div', {}, el('dt', {}, 'Tip pool'), el('dd', {}, usdc(p.total))),
      el('div', {}, el('dt', {}, 'Paid now'), el('dd', {}, usdc(p.payableTotal))),
      ...(held.length
        ? [el('div', {}, el('dt', {}, 'Held'), el('dd', {}, usdc(p.heldTotal)))]
        : []),
    ),
  );
  if (held.length)
    box.append(
      el(
        'p',
        { class: 'build-note' },
        held.map((r) => r.name).join(', ') +
          ' held: ' +
          held.map((r) => r.holdReason).join(', ') +
          '. They keep their share. Add a wallet and pay them separately.',
      ),
    );
  if (p.alreadyPaid)
    box.append(
      el(
        'p',
        { class: 'build-note' },
        'This week was already paid (batch ' +
          p.alreadyPaid.batchId +
          '). Approving again will not pay anyone twice.',
      ),
    );
  if (unknownFor(p.week)) {
    box.append(
      el(
        'p',
        { class: 'build-note' },
        'The last approval for this week got no clear answer. Check payment status first.',
      ),
    );
    return;
  }
  const approve = el(
    'button',
    { type: 'button', class: 'primary' },
    held.length
      ? `Approve and pay ${payable.length} of ${p.recipients.length} staff`
      : `Approve and pay ${payable.length} staff`,
  );
  approve.addEventListener('click', () => execute(p, approve));
  box.append(el('div', { class: 'actions' }, approve));
}

function renderBatch(b) {
  const box = $('result');
  box.hidden = false;
  $('empty').hidden = true;
  const failed = b.recipients.filter((r) => r.status === 'failed');
  box.replaceChildren(
    el('div', { class: 'head' }, el('h2', {}, 'Payout ' + b.week), badge(b.status)),
    el(
      'p',
      { class: 'mono aside' },
      (b.mock ? 'MOCK batch ' : 'Batch ') + b.batchId + ' · reference ' + b.reference,
    ),
    table(
      ['Name', 'Amount', 'Status', 'Transaction'],
      b.recipients.map((r) => [r.name, usdc(r.amount), badge(r.status), txCell(r, b.mock)]),
      [1],
    ),
  );
  for (const h of b.held)
    box.append(
      el(
        'p',
        { class: 'build-note' },
        `${h.name} held (${h.holdReason}): ${usdc(h.amount)} not sent.`,
      ),
    );
  if (failed.length)
    box.append(
      el(
        'p',
        { class: 'build-note' },
        `${failed.length} payment(s) failed. Check each one before retrying. Nothing is resent automatically.`,
      ),
    );
  if (b.mock)
    box.append(
      el(
        'p',
        { class: 'aside' },
        'MOCK payout: nothing was sent on-chain. Live payouts link each transaction to Solana Explorer.',
      ),
    );
}

async function poll(w) {
  const mine = ++polling;
  for (let i = 0; i < 30 && mine === polling; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const { ok, data } = await call('/api/tips/' + w);
    if (!ok || mine !== polling) return;
    renderBatch(data);
    if (TERMINAL.includes(data.status)) {
      if (data.status === 'confirmed') say('ok', `Everyone payable for ${w} has been paid.`);
      else say('error', 'Some payments failed. Check each one before retrying.');
      loadDisputes();
      return;
    }
  }
}

async function execute(p, button) {
  button.disabled = true;
  say('ok', 'Sending the batch for ' + p.week + '.');
  localStorage.setItem(UNKNOWN_KEY + p.week, String(Date.now()));
  const { ok, status, data, noAnswer } = await call('/api/tips/execute', {
    previewToken: p.previewToken,
  });
  if (ok) localStorage.removeItem(UNKNOWN_KEY + p.week);
  if (!ok && noAnswer) {
    say(
      'error',
      'No clear answer from the payout server. The payment may have gone through. Check payment status before doing anything else.',
    );
    renderPreview(p);
    return;
  }
  localStorage.removeItem(UNKNOWN_KEY + p.week);
  if (!ok) {
    say('error', data.error ?? `Not sent (HTTP ${status}).`);
    button.disabled = false;
    if (status === 409) button.textContent = 'Preview again first';
    return;
  }
  $('preview').hidden = true;
  renderBatch(data);
  if (data.alreadyPaid) say('error', 'Already paid. No second payment was made.');
  else say('ok', 'Batch accepted. Waiting for each payment to settle.');
  if (!TERMINAL.includes(data.status)) poll(p.week);
}

async function preview(event) {
  event?.preventDefault();
  polling++;
  say('ok');
  $('result').hidden = true;
  const { ok, data } = await call('/api/tips/preview', { week: week() });
  if (!ok) return say('error', data.error ?? 'Preview failed.');
  renderPreview(data);
}

async function check() {
  const w = week();
  const { ok, status, data } = await call('/api/tips/' + w);
  if (ok) {
    localStorage.removeItem(UNKNOWN_KEY + w);
    renderBatch(data);
    say(
      data.status === 'confirmed' ? 'ok' : 'error',
      'Payment status for ' + w + ': ' + data.status.replace('_', ' ') + '.',
    );
    if (!TERMINAL.includes(data.status)) poll(w);
  } else if (status === 404) {
    localStorage.removeItem(UNKNOWN_KEY + w);
    $('result').hidden = true;
    say('ok', 'No payment found for ' + w + '. You can preview and approve it.');
  } else say('error', data.error ?? 'Could not check status. Try again before approving.');
}

async function loadDisputes() {
  const { ok, data } = await call('/api/tipsplit/overview');
  const box = $('disputes');
  if (!ok) return box.replaceChildren(el('p', { class: 'aside' }, 'Could not load disputes.'));
  if (!data.disputes.length)
    return box.replaceChildren(el('p', { class: 'aside' }, 'No disputes raised.'));
  box.replaceChildren(
    el(
      'ul',
      { class: 'disputes' },
      ...data.disputes
        .slice()
        .reverse()
        .map((d) =>
          el(
            'li',
            {},
            el('strong', {}, d.name + ' · ' + d.week),
            el('span', {}, `Says ${d.claimedHours} hours, rota shows ${d.recordedHours}.`),
            el('small', {}, d.reason),
            el('small', { class: 'mono' }, d.id + ' · open · no money moved'),
          ),
        ),
    ),
  );
}

try {
  config = await setup('manager');
  $('week').replaceChildren(...config.weeks.map((w) => el('option', { value: w }, w)));
  const linked = new URLSearchParams(location.search).get('week');
  $('week').value = config.weeks.includes(linked) ? linked : config.weeks[config.weeks.length - 1];
  $('pick').addEventListener('submit', preview);
  if (config.weeks.includes(linked)) preview();
  $('week').addEventListener('change', () => {
    $('preview').hidden = true;
    $('result').hidden = true;
    say('ok');
  });
  $('check').addEventListener('click', check);
  if (config.mock) {
    $('reset').hidden = false;
    $('reset').addEventListener('click', async () => {
      await call('/api/tipsplit/mock/reset', {});
      for (const w of config.weeks) localStorage.removeItem(UNKNOWN_KEY + w);
      say('ok', 'MOCK payouts cleared.');
      $('preview').hidden = true;
      $('result').hidden = true;
    });
  }
  loadDisputes();
  setInterval(loadDisputes, 5000);
} catch (e) {
  say('error', e.message);
}
