import {
  $,
  api,
  applyReadiness,
  copyButton,
  el,
  hideSlip,
  money,
  say as sayIn,
  showSlip,
  statusBadge,
  wireCopyButtons,
} from '/lib.js';

wireCopyButtons();
const invoiceForm = $('invoice');
const subForm = $('subscription');
const sayInvoice = (kind, message, details) => sayIn($('invoice-notice'), kind, message, details);
const saySub = (kind, message, details) => sayIn($('sub-notice'), kind, message, details);

function renderInvoice(view) {
  const box = $('invoice-result');
  box.hidden = false;
  box.replaceChildren(
    el(
      'p',
      {},
      el('strong', {}, view.reference),
      ' ',
      statusBadge('intent', view.status),
      view.detail?.invoiceStatus ? [' ', statusBadge('invoice', view.detail.invoiceStatus)] : '',
    ),
  );
  if (view.failure) box.append(el('p', { class: 'aside' }, view.failure));
  if (view.detail)
    box.append(
      el(
        'p',
        { class: 'aside' },
        `${money(view.detail.amount)} USDC, expires ${view.detail.expiresAt}${view.detail.paidLate ? ', paid late' : ''}`,
      ),
    );
  if (view.paymentUrl)
    box.append(
      el(
        'p',
        { class: 'build-note' },
        'Payer link, shown once. Copy it now and send it only to the payer.',
      ),
      el('p', { class: 'mono' }, view.paymentUrl),
      copyButton(() => view.paymentUrl, 'Copy payer link'),
    );
  for (const href of view.explorers ?? [])
    box.append(el('a', { href, target: '_blank', rel: 'noopener noreferrer' }, 'Explorer ↗'), ' ');
  if (view.providerId)
    box.append(
      ' ',
      el(
        'button',
        { class: 'link', type: 'button', onclick: () => check('invoices', view.reference) },
        'Check status',
      ),
    );
}

function renderSubscription(view) {
  const box = $('sub-result');
  box.hidden = false;
  const d = view.detail;
  box.replaceChildren(
    el(
      'p',
      {},
      el('strong', {}, view.reference),
      ' ',
      statusBadge('intent', view.status),
      d?.scheduleStatus ? [' ', statusBadge('schedule', d.scheduleStatus)] : '',
    ),
  );
  if (view.failure) box.append(el('p', { class: 'aside' }, view.failure));
  if (d) {
    box.append(
      el(
        'p',
        { class: 'aside' },
        `${money(d.amount)} USDC every ${d.periodHours} hours. Next due: ${d.nextDueAt ?? 'not scheduled'}.`,
      ),
    );
    if (d.tokenApproval)
      box.append(el('p', { class: 'aside' }, `Token approval: ${d.tokenApproval}.`));
    if (d.transfer)
      box.append(el('p', { class: 'aside' }, `Last collection: ${d.transfer.status}.`));
  }
  if (view.providerId) {
    const actions = el('div', { class: 'actions' });
    for (const [action, label] of [
      ['activate', 'Activate'],
      ['collect', 'Collect due payment'],
      ['cancel', 'Cancel schedule'],
    ])
      actions.append(
        el('button', { type: 'button', onclick: () => review(view.reference, action) }, label),
      );
    actions.append(
      el(
        'button',
        { class: 'link', type: 'button', onclick: () => check('subscriptions', view.reference) },
        'Check status',
      ),
    );
    box.append(actions);
  }
}

async function check(kind, reference) {
  try {
    const view = await api(`/api/${kind}/${encodeURIComponent(reference)}`);
    (kind === 'invoices' ? renderInvoice : renderSubscription)(view);
  } catch (e) {
    (kind === 'invoices' ? sayInvoice : saySub)('error', e.message, e);
  }
}

async function review(reference, action) {
  const slip = $('sub-slip');
  try {
    const { preview, token } = await api('/api/subscription-actions/preview', {
      reference,
      action,
    });
    showSlip(slip, {
      title: token ? `Ready to ${action}` : 'Not sent',
      rows: [
        ['Schedule', preview.reference],
        ['Action', action],
        ['Status now', preview.status],
        ['Amount', `${money(preview.amount)} USDC every ${preview.periodHours} hours`],
        ['Reviewed version', preview.updatedAt],
      ],
      notes: preview.notes,
      token,
      approveLabel: `Approve ${action}`,
      onApprove: async (value) => {
        try {
          renderSubscription(await api('/api/ops/execute', { token: value }));
          saySub();
        } catch (e) {
          saySub('error', e.message, e);
        }
        hideSlip(slip);
        recent();
      },
    });
  } catch (e) {
    saySub('error', e.message, e);
  }
}

async function create(form, path, body, slipId, say, render, rows) {
  const slip = $(slipId);
  hideSlip(slip);
  say();
  try {
    const { preview, token } = await api(path, body);
    showSlip(slip, {
      title: token ? 'Ready to create' : 'Not sent',
      rows: rows(preview),
      notes: preview.notes,
      repeat: preview.repeat,
      token,
      approveLabel: 'Approve and create',
      onApprove: async (value) => {
        try {
          const view = await api('/api/ops/execute', { token: value });
          say(
            'ok',
            view.repeated
              ? 'This reference already existed. Showing it; nothing was created again.'
              : 'Accepted by SDP.',
          );
          render(view);
        } catch (e) {
          say('error', e.message, e);
        }
        hideSlip(slip);
        recent();
      },
    });
  } catch (e) {
    say('error', e.message, e);
  }
}

invoiceForm.addEventListener('submit', (event) => {
  event.preventDefault();
  create(
    invoiceForm,
    '/api/invoices/preview',
    {
      reference: invoiceForm.reference.value.trim(),
      amount: invoiceForm.amount.value.trim(),
      minutes: Number(invoiceForm.minutes.value),
    },
    'invoice-slip',
    sayInvoice,
    renderInvoice,
    (p) => [
      ['Invoice', p.reference],
      ['Pays into', p.to],
      ['Amount', `${money(p.amount)} USDC`],
      ['Expires', p.expiresAt],
      ['Network', 'Solana devnet'],
    ],
  );
});
subForm.addEventListener('submit', (event) => {
  event.preventDefault();
  create(
    subForm,
    '/api/subscriptions/preview',
    {
      reference: subForm.reference.value.trim(),
      destination: subForm.destination.value.trim(),
      amount: subForm.amount.value.trim(),
      periodHours: Number(subForm.periodHours.value),
    },
    'sub-slip',
    saySub,
    renderSubscription,
    (p) => [
      ['Schedule', p.reference],
      ['From', p.from],
      ['To', p.destination],
      ['Amount', `${money(p.amount)} USDC`],
      ['Period', `Every ${p.periodHours} hours`],
      ['Network', 'Solana devnet'],
    ],
  );
});
invoiceForm.addEventListener('input', () => hideSlip($('invoice-slip')));
subForm.addEventListener('input', () => hideSlip($('sub-slip')));

async function recent() {
  try {
    const { intents } = await api('/api/intents');
    const rows = intents.filter((i) => i.kind !== 'payout');
    $('recent').replaceChildren(
      ...(rows.length
        ? rows.map((i) =>
            el(
              'p',
              {},
              el('span', { class: 'mono' }, `${i.kind} ${i.reference}`),
              ' ',
              statusBadge('intent', i.status),
              ' ',
              el(
                'button',
                {
                  class: 'link',
                  type: 'button',
                  onclick: () =>
                    check(i.kind === 'invoice' ? 'invoices' : 'subscriptions', i.reference),
                },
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

const readiness = await applyReadiness(document.querySelector('.readiness'));
if (readiness?.state === 'ready') recent();
