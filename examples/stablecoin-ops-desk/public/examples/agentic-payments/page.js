import { $, api, el, say as sayIn, short, wireCopyButtons } from '/lib.js';

wireCopyButtons();
const form = $('evidence-form');
const say = (kind, message, details) => sayIn($('notice'), kind, message, details);

async function list() {
  try {
    const { imported } = await api('/api/imported-evidence');
    $('recorded').replaceChildren(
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
                ` ${e.signature ? short(e.signature) : 'no signature'}. ${e.provenance}`,
              ),
            ),
          )
        : [el('p', { class: 'aside' }, 'Nothing recorded.')]),
    );
  } catch (e) {
    say('error', e.message, e);
  }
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
    form.signature.value = '';
    list();
  } catch (e) {
    say('error', e.message, e);
  }
});
list();
