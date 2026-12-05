import { $, el, money, statusBadge } from '../shared/kit.js';

// fetch wrapper that keeps the HTTP status, so the page can tell "refused" from "no answer".
export async function call(path, body) {
  let response;
  try {
    response = await fetch(
      path,
      body === undefined
        ? {}
        : {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          },
    );
  } catch {
    return { ok: false, status: 0, data: {}, noAnswer: true };
  }
  const data = await response.json().catch(() => ({}));
  return {
    ok: response.ok,
    status: response.status,
    data,
    noAnswer: response.status >= 500 || data.outcomeUnknown === true,
  };
}

export async function setup(active) {
  const { ok, data } = await call('/api/tipsplit/config');
  if (!ok) throw new Error('The TipSplit server did not answer. Is npm run tipsplit running?');
  $('site').textContent = data.siteName;
  const mode = $('mode');
  mode.textContent = data.mock ? 'MOCK payouts, no money moves' : 'Live, devnet test USDC';
  mode.dataset.mock = String(data.mock);
  for (const link of document.querySelectorAll('[data-nav]'))
    if (link.dataset.nav === active) link.setAttribute('aria-current', 'page');
  return data;
}

export const usdc = (amount) => money(amount) + ' USDC';

// Decimal USDC string to 6-decimal base units, for comparisons. Never floats.
export function units(amount) {
  const [whole = '0', fraction = ''] = String(amount).trim().split('.');
  return BigInt(whole || '0') * 1_000_000n + BigInt((fraction + '000000').slice(0, 6));
}

const SPLIT_WORDS = {
  payable: ['Will be paid', 'pending'],
  held: ['Held', 'failed'],
  no_share: ['No hours', 'unknown'],
  not_paid_yet: ['Not paid yet', 'unknown'],
};
export function badge(status, reason) {
  if (SPLIT_WORDS[status]) {
    const [label, progress] = SPLIT_WORDS[status];
    return el(
      'span',
      { class: 'status', 'data-progress': progress },
      reason ? label + ': ' + reason : label,
    );
  }
  return statusBadge('payout', status);
}

// A MOCK signature is never shown as a link: it is not on-chain.
export function txCell(recipient, mock) {
  if (recipient.explorer)
    return el(
      'a',
      { href: recipient.explorer, target: '_blank', rel: 'noopener noreferrer' },
      'View on Explorer',
    );
  if (recipient.signature)
    return el(
      'span',
      { class: 'mono' },
      (mock ? 'MOCK, no transaction: ' : '') + recipient.signature,
    );
  if (recipient.error) return el('span', { class: 'error-text' }, recipient.error);
  return el('span', { class: 'aside' }, 'No transaction yet');
}

// numeric: column indexes to right-align with tabular figures.
export function table(headings, rows, numeric = []) {
  const cls = (i) => (numeric.includes(i) ? { class: 'num' } : {});
  return el(
    'div',
    { class: 'table-wrap' },
    el(
      'table',
      {},
      el(
        'thead',
        {},
        el('tr', {}, ...headings.map((h, i) => el('th', { scope: 'col', ...cls(i) }, h))),
      ),
      el(
        'tbody',
        {},
        ...rows.map((cells) => el('tr', {}, ...cells.map((c, i) => el('td', cls(i), c ?? '')))),
      ),
    ),
  );
}

export function say(kind, message, extra = []) {
  const notice = $('notice');
  notice.hidden = !message;
  notice.dataset.kind = kind;
  notice.replaceChildren(...(message ? [el('p', {}, message), ...extra] : []));
}
