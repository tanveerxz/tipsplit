import { $, applyReadiness, hideSlip, say as sayIn } from './kit.js';
import { installDemo } from './demo-server.js';

// Demo mode answers /api/ calls from memory. Add ?live to talk to the kit's own server.
const live = new URLSearchParams(location.search).has('live');
if (!live) installDemo();
$('mode').textContent = live ? 'Live · devnet test USDC' : 'Demo mode · nothing is sent';

const say = (kind, message, details) => sayIn($('notice'), kind, message, details);
const slip = $('slip');
const tabs = [...document.querySelectorAll('[data-track]')];

async function show(name) {
  hideSlip(slip);
  say();
  for (const tab of tabs) tab.setAttribute('aria-pressed', String(tab.dataset.track === name));
  const { mount } = await import(`./tracks/${name}.js`);
  mount($('track'), { say, slip });
}
for (const tab of tabs) tab.addEventListener('click', () => show(tab.dataset.track));

await applyReadiness($('readiness'));
show('payouts');
