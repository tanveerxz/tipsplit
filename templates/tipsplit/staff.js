import { $, el } from '../shared/kit.js';
import { badge, call, say, setup, table, txCell, usdc } from './common.js';

const WIDGET_SRC = 'https://unpkg.com/@elevenlabs/convai-widget-embed';
let config;

function weekRow(name, w, mock) {
  const row = w.recipients.find((r) => r.name === name);
  const paid = w.batch?.recipients.find((r) => r.name === name);
  const held = w.batch?.held.find((r) => r.name === name);
  const status = paid?.status ?? (held || row.status === 'held' ? 'held' : 'not_paid_yet');
  return {
    cells: [
      w.week,
      row.hours,
      row.points + ' (' + row.role + ')',
      row.percent + '%',
      usdc(w.total),
      usdc(row.amount),
      badge(status, status === 'held' ? row.holdReason : null),
      paid ? txCell(paid, mock) : el('span', { class: 'aside' }, 'None yet'),
    ],
    note: row.note ? w.week + ': ' + row.note : null,
  };
}

async function render() {
  const name = $('person').value;
  const { ok, data } = await call('/api/tipsplit/overview');
  if (!ok) return say('error', 'Could not load your tips.');
  const rows = data.weeks
    .slice()
    .reverse()
    .map((w) => weekRow(name, w, data.mock));
  const notes = rows.filter((r) => r.note);
  $('weeks').replaceChildren(
    table(
      ['Week', 'Hours', 'Role points', 'Share', 'Pool', 'My tips', 'Status', 'Transaction'],
      rows.map((r) => r.cells),
      [1, 2, 3, 4, 5],
    ),
    ...(notes.length
      ? [el('p', { class: 'build-note' }, ...notes.map((r) => 'Rota note, ' + r.note + '. '))]
      : []),
  );
  const mine = data.disputes.filter((d) => d.name === name);
  $('disputes').replaceChildren(
    mine.length
      ? el(
          'ul',
          { class: 'disputes' },
          ...mine.map((d) =>
            el(
              'li',
              {},
              el('strong', {}, d.week + ': you said ' + d.claimedHours + ' hours'),
              el('small', {}, d.reason),
              el('small', { class: 'mono' }, d.id + ' · sent to your manager'),
            ),
          ),
        )
      : el('p', { class: 'aside' }, 'No disputes. Ask about your pay to raise one.'),
  );
}

function ask() {
  const box = $('voice');
  box.hidden = false;
  if (!config.agentId) {
    box.replaceChildren(
      el(
        'p',
        { class: 'build-note' },
        'Voice agent not set up yet. Add TIPSPLIT_AGENT_ID to .env and restart.',
      ),
    );
    return;
  }
  if (!document.querySelector('script[data-convai]')) {
    const script = el('script', { src: WIDGET_SRC, async: '', 'data-convai': '' });
    document.head.append(script);
  }
  const widget = document.createElement('elevenlabs-convai');
  widget.setAttribute('agent-id', config.agentId);
  widget.setAttribute('dynamic-variables', JSON.stringify({ staff_name: $('person').value }));
  box.replaceChildren(
    el(
      'p',
      { class: 'aside' },
      'Ask things like "Why did I get less this week?" Press the call button to start.',
    ),
    widget,
  );
}

try {
  config = await setup('staff');
  $('person').replaceChildren(
    ...config.staff.map((s) => el('option', { value: s.name }, s.name + ' · ' + s.role)),
  );
  const fromUrl = new URLSearchParams(location.search).get('name');
  $('person').value = config.staff.some((s) => s.name === fromUrl) ? fromUrl : 'Priya Shah';
  $('person').addEventListener('change', () => {
    $('voice').hidden = true;
    $('voice').replaceChildren();
    render();
  });
  $('ask').addEventListener('click', ask);
  await render();
  setInterval(render, 5000);
} catch (e) {
  say('error', e.message);
}
