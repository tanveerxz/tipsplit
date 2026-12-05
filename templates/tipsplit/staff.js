import { $, el } from '../shared/kit.js';
import { badge, call, say, setup, table, txCell, usdc } from './common.js';

const WIDGET_SRC = 'https://unpkg.com/@elevenlabs/convai-widget-embed';
let config;
let weeks = [];

const DISPUTE_WORDS = {
  open: ['With your manager', 'pending'],
  accepted: ['Accepted', 'done'],
  rejected: ['Not accepted', 'failed'],
};

function weekRow(name, w, mock) {
  const row = w.recipients.find((r) => r.name === name);
  if (!row) return null;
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
  weeks = data.weeks.map((w) => w.week);
  const rows = data.weeks
    .slice()
    .reverse()
    .map((w) => weekRow(name, w, data.mock))
    .filter(Boolean);
  const notes = rows.filter((r) => r.note);
  $('weeks').replaceChildren(
    rows.length
      ? table(
          ['Week', 'Hours', 'Role points', 'Share', 'Pool', 'My tips', 'Status', 'Transaction'],
          rows.map((r) => r.cells),
          [1, 2, 3, 4, 5],
        )
      : el('p', { class: 'aside' }, 'No weeks on the rota for you yet.'),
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
          ...mine
            .slice()
            .reverse()
            .map((d) => {
              const [label, progress] = DISPUTE_WORDS[d.status] ?? DISPUTE_WORDS.open;
              return el(
                'li',
                {},
                el(
                  'div',
                  { class: 'line' },
                  el('strong', {}, d.week + ': you said ' + d.claimedHours + ' hours'),
                  el('span', { class: 'status', 'data-progress': progress }, label),
                ),
                el('small', {}, 'Rota showed ' + d.recordedHours + '. ' + d.reason),
                ...(d.resolution ? [el('small', {}, 'Manager: ' + d.resolution)] : []),
                el('small', { class: 'mono' }, d.id),
              );
            }),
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
  widget.setAttribute(
    'dynamic-variables',
    JSON.stringify({
      staff_name: $('person').value,
      latest_week: weeks[weeks.length - 1] ?? '',
      previous_week: weeks[weeks.length - 2] ?? '',
    }),
  );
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
