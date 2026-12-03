import { api, copyButton, el, hideSlip, money, showSlip, statusBadge } from '../kit.js';

// Programmable payments: an invoice with a private payer link, and a recurring schedule.
export function mount(root, { say, slip }) {
  const result = el('div', { class: 'result', hidden: '' });
  const field = (name, label, props = {}) =>
    el('label', {}, label, el('input', { name, autocomplete: 'off', ...props }));
  const invoice = el(
    'form',
    { class: 'stack', novalidate: '' },
    el('h3', {}, 'Invoice'),
    field('reference', 'Reference', { value: 'inv-001' }),
    field('amount', 'Amount (test USDC)', { value: '0.75', inputmode: 'decimal' }),
    field('minutes', 'Expires in minutes', { value: '60', inputmode: 'numeric' }),
    el('button', { class: 'primary', type: 'submit' }, 'Review invoice'),
  );
  const schedule = el(
    'form',
    { class: 'stack', novalidate: '' },
    el('h3', {}, 'Recurring payment'),
    field('reference', 'Reference', { value: 'sub-001' }),
    field('destination', 'Recipient address', { placeholder: 'Solana address' }),
    field('amount', 'Amount (test USDC)', { value: '0.10', inputmode: 'decimal' }),
    field('periodHours', 'Every how many hours', { value: '24', inputmode: 'numeric' }),
    el('button', { class: 'primary', type: 'submit' }, 'Review schedule'),
  );

  function render(view) {
    const d = view.detail;
    result.hidden = false;
    result.replaceChildren(
      el(
        'p',
        {},
        el('strong', {}, `${view.kind} ${view.reference}`),
        ' ',
        statusBadge('intent', view.status),
        d?.invoiceStatus ? [' ', statusBadge('invoice', d.invoiceStatus)] : '',
        d?.scheduleStatus ? [' ', statusBadge('schedule', d.scheduleStatus)] : '',
      ),
    );
    if (view.kind === 'invoice' && d)
      result.append(el('p', { class: 'aside' }, `${money(d.amount)} USDC, expires ${d.expiresAt}`));
    if (view.kind === 'subscription' && d)
      result.append(
        el(
          'p',
          { class: 'aside' },
          `${money(d.amount)} USDC every ${d.periodHours} hours. Next due: ${d.nextDueAt ?? 'not scheduled'}.`,
        ),
        d.tokenApproval ? el('p', { class: 'aside' }, `Token approval: ${d.tokenApproval}.`) : '',
      );
    // The link lets anyone pay this invoice, so it is shown once and never stored.
    if (view.paymentUrl)
      result.append(
        el('p', { class: 'build-note' }, 'Payer link, shown once. Send it only to the payer.'),
        el('p', { class: 'mono' }, view.paymentUrl),
        copyButton(() => view.paymentUrl, 'Copy payer link'),
      );
    if (view.kind === 'subscription' && view.providerId)
      result.append(
        el(
          'div',
          { class: 'actions' },
          ...[
            ['activate', 'Activate'],
            ['collect', 'Collect due payment'],
            ['cancel', 'Cancel schedule'],
          ].map(([action, label]) =>
            el('button', { type: 'button', onclick: () => review(view.reference, action) }, label),
          ),
        ),
      );
  }
  async function approve(token, created) {
    try {
      const view = await api('/api/ops/execute', { token });
      say(
        'ok',
        view.repeated
          ? 'That reference already existed. Nothing was created again.'
          : created
            ? 'Accepted.'
            : 'Done.',
      );
      render(view);
    } catch (e) {
      say('error', e.message, e);
    }
    hideSlip(slip);
  }
  async function review(reference, action) {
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
          ['Reviewed version', preview.updatedAt],
        ],
        notes: preview.notes,
        token,
        approveLabel: `Approve ${action}`,
        onApprove: (value) => approve(value, false),
      });
    } catch (e) {
      say('error', e.message, e);
    }
  }
  const create = (form, path, body, rows) =>
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      hideSlip(slip);
      say();
      try {
        const { preview, token } = await api(path, body());
        showSlip(slip, {
          rows: rows(preview),
          notes: preview.notes,
          repeat: preview.repeat,
          token,
          approveLabel: 'Approve and create',
          onApprove: (value) => approve(value, true),
        });
      } catch (e) {
        say('error', e.message, e);
      }
    });
  create(
    invoice,
    '/api/invoices/preview',
    () => ({
      reference: invoice.reference.value.trim(),
      amount: invoice.amount.value.trim(),
      minutes: Number(invoice.minutes.value),
    }),
    (p) => [
      ['Invoice', p.reference],
      ['Amount', `${money(p.amount)} USDC`],
      ['Expires', p.expiresAt],
    ],
  );
  create(
    schedule,
    '/api/subscriptions/preview',
    () => ({
      reference: schedule.reference.value.trim(),
      destination: schedule.destination.value.trim(),
      amount: schedule.amount.value.trim(),
      periodHours: Number(schedule.periodHours.value),
    }),
    (p) => [
      ['Schedule', p.reference],
      ['To', p.destination],
      ['Amount', `${money(p.amount)} USDC`],
      ['Period', `Every ${p.periodHours} hours`],
    ],
  );
  for (const form of [invoice, schedule]) form.addEventListener('input', () => hideSlip(slip));
  root.replaceChildren(invoice, schedule, result);
}
