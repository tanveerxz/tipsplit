import { $, applyReadiness, say as sayIn } from '../shared/kit.js';
import { installDemo } from '../shared/demo-server.js';
import { mount } from './payouts.js';

const live = new URLSearchParams(location.search).has('live');
if (!live) installDemo();
$('mode').textContent = live ? 'Live · devnet test USDC' : 'Demo · no funds move';
const say = (kind, message, details) => sayIn($('notice'), kind, message, details);
const readiness = await applyReadiness($('readiness'));
mount($('track'), {
  say,
  slip: $('slip'),
  live,
  ready: readiness?.state === 'ready',
  wallet: readiness?.wallet,
});
