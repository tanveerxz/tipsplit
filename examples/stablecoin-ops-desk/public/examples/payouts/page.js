import {
  $,
  api,
  applyReadiness,
  el,
  hideSlip,
  money,
  say as sayIn,
  short,
  showSlip,
  statusBadge,
  wireCopyButtons,
} from '/lib.js';

wireCopyButtons();
const form = $('payout');
const slip = $('slip');
const result = $('result');
const say = (kind, message, details) => sayIn($('notice'), kind, message, details);

function readBody() {
  return {
    reference: form.reference.value.trim(),
    recipients: [0, 1, 2].map((i) => ({
      reference: form[`ref${i}`].value.trim(),
      destination: form[`dest${i}`].value.trim(),
      amount: form[`amt${i}`].value.trim(),
    })),
  };
}

function renderResult(view) {
  result.hidden = false;
  const recipients = view.detail?.recipients ?? [];
  const failed = recipients.filter((r) => r.status === 'failed').length;
  const paid = recipients.filter((r) => r.status === 'confirmed').length;
  result.replaceChildren(
    el(
      'p',
      {},
      el('strong', {}, view.reference),
      ' ',
      statusBadge('intent', view.status),
      view.detail?.batchStatus ? [' ', statusBadge('payout', view.detail.batchStatus)] : '',
    ),
  );
  if (view.failure) result.append(el('p', { class: 'aside' }, view.failure));
  if (view.note) result.append(el('p', { class: 'aside' }, view.note));
  if (recipients.length) {
    result.append(
      el(
        'div',
        { class: 'scroll' },
        el(
          'table',
          {},
          el(
            'thead',
            {},
            el(
              'tr',
              {},
              ...['Contractor', 'Recipient', 'Amount', 'Outcome'].map((t) =>
                el('th', { scope: 'col' }, t),
              ),
            ),
          ),
          el(
            'tbody',
            {},
            ...recipients.map((r) =>
              el(
                'tr',
                {},
                el('td', { class: 'mono' }, r.reference ?? r.id),
                el('td', { class: 'mono', title: r.destination }, short(r.destination)),
                el('td', { class: 'num' }, money(r.amount)),
                el(
                  'td',
                  {},
                  statusBadge('payout', r.status),
                  r.error ? el('div', { class: 'aside' }, r.error) : '',
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
  if (failed > 0)
    result.append(
      el(
        'p',
        { class: 'build-note' },
        `${paid} paid, ${failed} failed. Do not rerun this batch: paid recipients would be paid again. Check the dashboard, then start a new run with only the failed recipients.`,
      ),
    );
  for (const href of view.explorers ?? [])
    result.append(
      el('a', { href, target: '_blank', rel: 'noopener noreferrer' }, 'Explorer ↗'),
      ' ',
    );
  if (view.providerId)
    result.append(
      el(
        'button',
        { class: 'link', type: 'button', onclick: () => check(view.reference) },
        'Check status',
      ),
    );
}

async function check(reference) {
  try {
    renderResult(await api(`/api/payouts/${encodeURIComponent(reference)}`));
    say();
  } catch (e) {
    say('error', e.message, e);
  }
}

async function recent() {
  try {
    const { intents } = await api('/api/intents');
    const rows = intents.filter((i) => i.kind === 'payout');
    $('recent').replaceChildren(
      ...(rows.length
        ? rows.map((i) =>
            el(
              'p',
              {},
              el('span', { class: 'mono' }, i.reference),
              ' ',
              statusBadge('intent', i.status),
              ' ',
              el(
                'button',
                { class: 'link', type: 'button', onclick: () => check(i.reference) },
                'Check',
              ),
            ),
          )
        : [el('p', { class: 'aside' }, 'Nothing yet.')]),
    );
  } catch {
    /* The readiness panel already explains why history is unavailable. */
  }
}

async function approve(token) {
  try {
    const view = await api('/api/ops/execute', { token });
    hideSlip(slip);
    say(
      'ok',
      view.repeated
        ? 'This run already existed. Showing it; nothing was sent again.'
        : 'Batch accepted by SDP. Check each recipient below.',
    );
    renderResult(view);
  } catch (e) {
    hideSlip(slip);
    say('error', e.message, e);
  }
  recent();
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  hideSlip(slip);
  say();
  try {
    const { preview, token } = await api('/api/payouts/preview', readBody());
    showSlip(slip, {
      title: token ? 'Ready to send' : 'Not sent',
      rows: [
        ['Run', preview.reference],
        ['From', preview.from],
        ...preview.recipients.map((r) => [
          r.reference,
          `${r.destination}  ${money(r.amount)} USDC`,
        ]),
        ['Total', `${money(preview.total)} USDC`],
        ['Wallet holds', `${money(preview.available)} USDC`],
        ['Network', 'Solana devnet'],
      ],
      notes: preview.notes,
      repeat: preview.repeat,
      token,
      onApprove: approve,
    });
  } catch (e) {
    say('error', e.message, e);
  }
});
form.addEventListener('input', () => hideSlip(slip));

if ((await applyReadiness($('readiness')))?.state === 'ready') recent();
