import { api, copyButton, el, short } from '../kit.js';

// Agentic payments run in the terminal with pay.sh. This page only records evidence of a
// sandbox run, and always marks it unverified: nothing here can prove a transcript is real.
export function mount(root, { say }) {
  const field = (name, label, props = {}) =>
    el('label', {}, label, el('input', { name, autocomplete: 'off', ...props }));
  const recorded = el('div', { class: 'result' });
  const form = el(
    'form',
    { class: 'stack', novalidate: '' },
    field('description', 'What did the agent buy?'),
    field('amount', 'Sandbox USDC spent', { value: '0.01', inputmode: 'decimal' }),
    field('signature', 'Signature (optional)'),
    el('button', { class: 'primary', type: 'submit' }, 'Record evidence'),
  );
  async function list() {
    const { imported } = await api('/api/imported-evidence');
    recorded.replaceChildren(
      ...(imported.length
        ? imported.map((e) =>
            el(
              'p',
              {},
              el('strong', {}, e.description),
              ` ${e.amount} sandbox USDC `,
              el('span', { class: 'status', 'data-progress': 'unknown' }, 'Unverified'),
              el(
                'small',
                { class: 'aside' },
                ` ${e.signature ? short(e.signature) : 'no signature'}`,
              ),
            ),
          )
        : [el('p', { class: 'aside' }, 'Nothing recorded.')]),
    );
  }
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      await api('/api/evidence/import', {
        description: form.description.value.trim(),
        amount: form.amount.value.trim(),
        signature: form.signature.value.trim(),
        observedAt: new Date().toISOString(),
      });
      say('ok', 'Recorded as unverified sandbox evidence.');
      form.description.value = '';
      await list();
    } catch (e) {
      say('error', e.message, e);
    }
  });
  const command = 'npm run agentic';
  root.replaceChildren(
    el(
      'p',
      {},
      'The agent runs in your terminal with the official pay.sh CLI, in a separate funded sandbox. You approve every charge there; this page never starts a process.',
    ),
    el('pre', {}, el('code', {}, command)),
    copyButton(() => command, 'Copy command'),
    form,
    recorded,
  );
  list().catch((e) => say('error', e.message, e));
}
