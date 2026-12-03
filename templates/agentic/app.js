import { $, say as sayIn } from '../shared/kit.js';
import { installDemo } from '../shared/demo-server.js';
import { mount } from './agentic.js';

const live = new URLSearchParams(location.search).has('live');
if (!live) installDemo();
$('mode').textContent = live ? 'Live evidence · pay.sh sandbox' : 'Demo · local rehearsal';
const say = (kind, message, details) => sayIn($('notice'), kind, message, details);
mount($('track'), { say, slip: $('slip') });
