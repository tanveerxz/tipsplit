import { $, el } from '../shared/kit.js';
import { badge, call, say, setup, table, txCell, units, usdc } from './common.js';

const TERMINAL = ['confirmed', 'failed', 'partially_failed'];
const UNKNOWN_KEY = 'tipsplit:unknown:';
let config;
let polling = 0;
let overview = { weeks: [], disputes: [] };
const shown = { weeks: '', disputes: '' };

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
  const short =
    !p.mock && config.wallet && !p.alreadyPaid && units(config.wallet.usdc) < units(p.payableTotal);
  if (short) {
    box.append(
      el(
        'p',
        { class: 'build-note' },
        `The payout wallet holds ${usdc(config.wallet.usdc)}. This week needs ${usdc(p.payableTotal)}. Add test USDC from the Circle faucet before approving.`,
      ),
    );
    return;
  }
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
      refresh();
      loadWallet();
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

function renderWallet() {
  const box = $('wallet');
  if (config.mock)
    return box.replaceChildren(
      el('p', { class: 'aside' }, 'MOCK payouts. No wallet is used and no money moves.'),
    );
  const w = config.wallet;
  if (!w)
    return box.replaceChildren(
      el(
        'p',
        { class: 'build-note' },
        'No payout wallet. Run npm run setup -- check, then restart TipSplit.',
      ),
    );
  box.replaceChildren(
    el(
      'dl',
      { class: 'totals' },
      el('div', {}, el('dt', {}, 'Balance'), el('dd', {}, usdc(w.usdc))),
      el('div', {}, el('dt', {}, 'Network'), el('dd', {}, 'Solana devnet')),
    ),
    el(
      'a',
      {
        class: 'mono',
        href: `https://explorer.solana.com/address/${w.address}?cluster=devnet`,
        target: '_blank',
        rel: 'noopener noreferrer',
        title: w.address,
      },
      w.address.slice(0, 6) + '...' + w.address.slice(-6),
    ),
  );
}

async function loadWallet() {
  const { ok, data } = await call('/api/tipsplit/config');
  if (ok) {
    config.wallet = data.wallet;
    renderWallet();
  }
}

function openWeek(w) {
  $('week').value = w;
  preview();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderWeeks() {
  const rows = overview.weeks
    .slice()
    .reverse()
    .map((w) => {
      const open = el('button', { type: 'button', class: 'link' }, 'Open');
      open.addEventListener('click', () => openWeek(w.week));
      return [
        w.week,
        usdc(w.total),
        usdc(w.payableTotal),
        w.heldTotal !== '0.000000' ? usdc(w.heldTotal) : '',
        w.batch ? badge(w.batch.status) : badge('not_paid_yet'),
        w.batch
          ? el('span', { class: 'mono', title: w.batch.batchId }, w.batch.batchId.slice(0, 14))
          : '',
        el(
          'a',
          { href: '/api/tipsplit/records.csv?week=' + encodeURIComponent(w.week), download: '' },
          'CSV',
        ),
        open,
      ];
    });
  $('weeks').replaceChildren(
    rows.length
      ? table(
          ['Week', 'Tip pool', 'To pay', 'Held', 'Status', 'Batch', 'Records', ''],
          rows,
          [1, 2, 3],
        )
      : el('p', { class: 'aside' }, 'No weeks yet. Add one on the Rota and tips page.'),
  );
}

async function decide(d, decision, note, buttons) {
  for (const b of buttons) b.disabled = true;
  const { ok, data } = await call('/api/tipsplit/disputes/' + d.id, { decision, note });
  if (!ok) {
    for (const b of buttons) b.disabled = false;
    return say('error', data.error ?? 'Could not save the decision.');
  }
  say('ok', `${d.name}, ${d.week}: ${decision}. ${data.resolution ?? ''}`.trim());
  shown.disputes = '';
  await refresh();
  if ($('preview').hidden === false && $('week').value === d.week) preview();
}

function disputeItem(d) {
  const lockedWeek = overview.weeks.find((w) => w.week === d.week)?.locked === true;
  const parts = [
    el('strong', {}, d.name + ' · ' + d.week),
    el('span', {}, `Says ${d.claimedHours} hours, rota shows ${d.recordedHours}.`),
    el('small', {}, d.reason),
  ];
  if (d.status !== 'open') {
    parts.push(
      el(
        'span',
        { class: 'status', 'data-progress': d.status === 'accepted' ? 'done' : 'failed' },
        d.status === 'accepted' ? 'Accepted' : 'Rejected',
      ),
    );
    if (d.resolution) parts.push(el('small', {}, d.resolution));
    return el('li', {}, ...parts);
  }
  const note = el('input', {
    class: 'cell-input',
    maxlength: '300',
    placeholder: 'Note for ' + d.name.split(' ')[0],
    'aria-label': 'Note for ' + d.name,
  });
  const accept = el('button', { type: 'button' }, 'Accept');
  const reject = el('button', { type: 'button' }, 'Reject');
  accept.addEventListener('click', () => decide(d, 'accepted', note.value, [accept, reject]));
  reject.addEventListener('click', () => decide(d, 'rejected', note.value, [accept, reject]));
  parts.push(
    el(
      'small',
      {},
      lockedWeek
        ? 'Week paid. Accepting records it to settle in a later pool.'
        : `Accepting sets the rota to ${d.claimedHours} hours. No money moves until you approve the week.`,
    ),
    note,
    el('div', { class: 'row-actions' }, accept, reject),
  );
  return el('li', {}, ...parts);
}

function renderDisputes() {
  const box = $('disputes');
  if (!overview.disputes.length)
    return box.replaceChildren(el('p', { class: 'aside' }, 'No disputes raised.'));
  const list = overview.disputes.slice().reverse();
  const open = list.filter((d) => d.status === 'open');
  box.replaceChildren(
    el('p', { class: 'aside' }, open.length ? `${open.length} open` : 'All resolved'),
    el(
      'ul',
      { class: 'disputes' },
      ...open.concat(list.filter((d) => d.status !== 'open')).map(disputeItem),
    ),
  );
}

async function refresh() {
  const { ok, data } = await call('/api/tipsplit/overview');
  if (!ok) return;
  overview = data;
  const names = data.weeks.map((w) => w.week);
  if (names.join() !== config.weeks.join()) {
    const current = $('week').value;
    config.weeks = names;
    $('week').replaceChildren(...names.map((w) => el('option', { value: w }, w)));
    $('week').value = names.includes(current) ? current : names[names.length - 1];
  }
  const weeksSig = JSON.stringify(data.weeks.map((w) => [w.week, w.total, w.batch?.status]));
  if (weeksSig !== shown.weeks) {
    shown.weeks = weeksSig;
    renderWeeks();
  }
  const typing = document.activeElement?.closest?.('#disputes');
  const disputesSig = JSON.stringify(data.disputes.map((d) => [d.id, d.status]));
  if (!typing && disputesSig !== shown.disputes) {
    shown.disputes = disputesSig;
    renderDisputes();
  }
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
      refresh();
    });
  }
  renderWallet();
  await refresh();
  setInterval(refresh, 5000);
} catch (e) {
  say('error', e.message);
}
