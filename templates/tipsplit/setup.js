import { $, el } from '../shared/kit.js';
import { call, say, setup, table } from './common.js';

const MAX_STAFF = 10;
const NEW = '';
let view;
let staff = [];

function weeksIn(year) {
  const jan1 = new Date(Date.UTC(year, 0, 1)).getUTCDay();
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  return jan1 === 4 || (leap && jan1 === 3) ? 53 : 52;
}
function nextWeek(last) {
  if (!last) return '';
  const [y, w] = last.split('-W').map(Number);
  return w >= weeksIn(y) ? `${y + 1}-W01` : `${y}-W${String(w + 1).padStart(2, '0')}`;
}

const field = (props, disabled) => el('input', disabled ? { ...props, disabled: '' } : props);
const trimZeros = (amount) => amount.replace(/(\.\d*?[1-9])0+$|\.0+$/, '$1');

async function load(selected) {
  const { ok, data } = await call('/api/tipsplit/overview');
  if (!ok) throw new Error('Could not load the rota. Is npm run tipsplit running?');
  view = data;
  staff = data.staff.map((s) => ({ ...s, points: String(s.points) }));
  const weeks = data.weeks.map((w) => w.week).reverse();
  const last = weeks[0];
  $('week').replaceChildren(
    el('option', { value: NEW }, 'New week' + (last ? ' (' + nextWeek(last) + ')' : '')),
    ...data.weeks
      .slice()
      .reverse()
      .map((w) => el('option', { value: w.week }, w.week + (w.locked ? ' · paid' : ''))),
  );
  $('week').value = weeks.includes(selected) ? selected : NEW;
  renderWeek();
  renderStaff();
}

function renderWeek() {
  const chosen = $('week').value;
  const existing = view.weeks.find((w) => w.week === chosen);
  const locked = existing?.locked === true;
  const last = view.weeks[view.weeks.length - 1]?.week;
  $('week-title').textContent = existing ? 'Week ' + existing.week : 'New week';
  $('week-state').textContent = locked
    ? 'Paid · locked'
    : existing
      ? 'Not paid yet · editable'
      : 'Not saved yet';
  const id = $('week-id');
  id.value = existing ? existing.week : nextWeek(last);
  id.readOnly = Boolean(existing);
  $('week-total').value = existing ? trimZeros(existing.total) : '';
  $('week-source').value = existing?.source ?? 'Card terminal tips export';
  for (const input of [$('week-total'), $('week-source')]) input.disabled = locked;
  $('save-week').disabled = locked;
  $('week-hint').textContent = locked
    ? 'Paid weeks cannot change. Settle a correction in a later week.'
    : 'Hours to two decimals. Leave blank for no shifts.';

  const people = existing ? existing.recipients : view.staff.map((s) => ({ ...s, hours: '' }));
  $('rota').replaceChildren(
    table(
      ['Name', 'Role', 'Points', 'Hours', 'Rota note'],
      people.map((p) => [
        p.name,
        p.role,
        String(p.points),
        field(
          {
            class: 'cell-input num',
            name: 'hours',
            'data-name': p.name,
            inputmode: 'decimal',
            value: p.hours === '0' ? '' : String(p.hours),
            'aria-label': 'Hours for ' + p.name,
          },
          locked,
        ),
        field(
          {
            class: 'cell-input',
            name: 'note',
            'data-name': p.name,
            maxlength: '200',
            value: p.note ?? '',
            'aria-label': 'Rota note for ' + p.name,
          },
          locked,
        ),
      ]),
      [2, 3],
    ),
  );
}

async function saveWeek(event) {
  event.preventDefault();
  const week = $('week-id').value.trim();
  const notes = new Map(
    [...document.querySelectorAll('#rota input[name="note"]')].map((i) => [
      i.dataset.name,
      i.value,
    ]),
  );
  const rota = [...document.querySelectorAll('#rota input[name="hours"]')].map((i) => ({
    name: i.dataset.name,
    hours: i.value.trim() || '0',
    note: notes.get(i.dataset.name) ?? '',
  }));
  const button = $('save-week');
  button.disabled = true;
  const { ok, data } = await call('/api/tipsplit/weeks', {
    week,
    total: $('week-total').value.trim(),
    source: $('week-source').value.trim(),
    rota,
  });
  button.disabled = false;
  if (!ok) return say('error', data.error ?? 'Could not save the week.');
  await load(week);
  say('ok', `Saved ${week}: pool ${trimZeros(data.total)} test USDC.`, [
    el('a', { href: './?week=' + encodeURIComponent(week) }, 'Preview the split'),
  ]);
}

function renderStaff() {
  const row = (s, i) => [
    field({
      class: 'cell-input',
      value: s.name,
      maxlength: '80',
      'aria-label': 'Name',
      oninput: (e) => (staff[i].name = e.target.value),
    }),
    field({
      class: 'cell-input short',
      value: s.role,
      maxlength: '40',
      'aria-label': 'Role for ' + s.name,
      oninput: (e) => (staff[i].role = e.target.value),
    }),
    field({
      class: 'cell-input num short',
      value: s.points,
      inputmode: 'decimal',
      'aria-label': 'Role points for ' + s.name,
      oninput: (e) => (staff[i].points = e.target.value),
    }),
    field({
      class: 'cell-input mono wallet',
      value: s.wallet,
      spellcheck: 'false',
      autocomplete: 'off',
      placeholder: 'No wallet: held',
      'aria-label': 'Solana wallet for ' + s.name,
      oninput: (e) => (staff[i].wallet = e.target.value.trim()),
    }),
    el(
      'button',
      {
        type: 'button',
        class: 'link',
        onclick: () => {
          staff.splice(i, 1);
          renderStaff();
        },
      },
      'Remove',
    ),
  ];
  $('staff').replaceChildren(
    table(['Name', 'Role', 'Points', 'Wallet (devnet)', ''], staff.map(row), [2]),
  );
  $('add-staff').disabled = staff.length >= MAX_STAFF;
}

async function saveStaff(event) {
  event.preventDefault();
  const { ok, data } = await call('/api/tipsplit/staff', { staff });
  if (!ok) return say('error', data.error ?? 'Could not save staff.');
  await load($('week').value);
  say('ok', `Saved ${data.staff.length} staff. Paid weeks keep the list they were paid with.`);
}

try {
  await setup('setup');
  await load(new URLSearchParams(location.search).get('week'));
  $('week').addEventListener('change', () => {
    say('ok');
    renderWeek();
  });
  $('week-form').addEventListener('submit', saveWeek);
  $('staff-form').addEventListener('submit', saveStaff);
  $('add-staff').addEventListener('click', () => {
    if (staff.length >= MAX_STAFF) return;
    staff.push({ name: '', role: 'Server', points: '10', wallet: '' });
    renderStaff();
    document.querySelector('#staff tbody tr:last-child input')?.focus();
  });
} catch (e) {
  say('error', e.message);
}
