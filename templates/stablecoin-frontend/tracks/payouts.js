import { api, el, hideSlip, money, short, showSlip, statusBadge } from '../kit.js';

const ROWS = ['ana', 'ben', 'cy'];

// Payouts: several recipients, one batch, one outcome per recipient.
export function mount(root, { say, slip }) {
  const result = el('div', { class: 'result', hidden: '' });
  const field = (name, label, props = {}) =>
    el('label', {}, label, el('input', { name, autocomplete: 'off', ...props }));
  const form = el(
    'form',
    { class: 'stack', novalidate: '' },
    field('reference', 'Run reference', { value: 'run-001' }),
    ...ROWS.map((ref, i) =>
      el(
        'div',
        { class: 'recipient-row' },
        field(`ref${i}`, 'Name', { value: ref }),
        field(`dest${i}`, 'Recipient address', { placeholder: 'Solana address' }),
        field(`amt${i}`, 'Amount', { value: '0.10', inputmode: 'decimal' }),
      ),
    ),
    el('button', { class: 'primary', type: 'submit' }, 'Review payout'),
  );

  const body = () => ({
    reference: form.reference.value.trim(),
    recipients: ROWS.map((_, i) => ({
      reference: form[`ref${i}`].value.trim(),
      destination: form[`dest${i}`].value.trim(),
      amount: form[`amt${i}`].value.trim(),
    })),
  });

  function render(view) {
    const recipients = view.detail?.recipients ?? [];
    const failed = recipients.filter((r) => r.status === 'failed').length;
    result.hidden = false;
    result.replaceChildren(
      el('p', {}, el('strong', {}, view.reference), ' ', statusBadge('intent', view.status)),
      view.detail?.batchStatus ? statusBadge('payout', view.detail.batchStatus) : '',
      ...recipients.map((r) =>
        el(
          'p',
          {},
          el(
            'span',
            { class: 'mono' },
            `${r.reference} ${short(r.destination)} ${money(r.amount)}`,
          ),
          ' ',
          statusBadge('payout', r.status),
          r.error ? el('small', { class: 'aside' }, ` ${r.error}`) : '',
        ),
      ),
    );
    // A paid recipient would be paid again by a rerun, so the retry rule is spelled out.
    if (failed > 0)
      result.append(
        el(
          'p',
          { class: 'build-note' },
          `${failed} failed. Do not rerun this run: start a new one with only the failed recipients.`,
        ),
      );
    if (view.providerId)
      result.append(
        el('button', { class: 'link', type: 'button', onclick: check }, 'Check status'),
      );
  }
  async function check() {
    try {
      render(await api(`/api/payouts/${encodeURIComponent(form.reference.value.trim())}`));
    } catch (e) {
      say('error', e.message, e);
    }
  }
  async function approve(token) {
    try {
      const view = await api('/api/ops/execute', { token });
      say(
        'ok',
        view.repeated
          ? 'This run already existed. Nothing was sent again.'
          : 'Accepted. Check each recipient.',
      );
      render(view);
    } catch (e) {
      say('error', e.message, e);
    }
    hideSlip(slip);
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    hideSlip(slip);
    say();
    try {
      const { preview, token } = await api('/api/payouts/preview', body());
      showSlip(slip, {
        rows: [
          ['Run', preview.reference],
          ...preview.recipients.map((r) => [
            r.reference,
            `${short(r.destination)}  ${money(r.amount)} USDC`,
          ]),
          ['Total', `${money(preview.total)} USDC`],
          ['Wallet holds', `${money(preview.available)} USDC`],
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
  // An approval covers the exact values previewed, so any edit withdraws it.
  form.addEventListener('input', () => hideSlip(slip));
  root.replaceChildren(
    el(
      'p',
      {},
      'Pay up to ten recipients in one batch. A recipient name containing "fail" shows a partial failure in demo mode.',
    ),
    form,
    result,
  );
}
