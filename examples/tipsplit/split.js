// TipSplit allocation rule. Pure, no dependencies, no floating point for money.
// The same source is embedded in the n8n Code node (n8n/tipsplit-workflow.json), so keep it
// self-contained: no imports, only top-level function and const declarations.

export const USDC_DECIMALS = 6;
export const MAX_RECIPIENTS = 10;
export const MAX_TOTAL_UNITS = 100_000_000n;
const UNIT = 1_000_000n;
const WALLET = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export class SplitError extends Error {}

// Decimal string or number to a bigint scaled by 10^places. Rejects anything ambiguous.
export function scaled(value, places, label) {
  const s = typeof value === 'number' ? String(value) : String(value ?? '').trim();
  const match = /^(\d{1,9})(?:\.(\d+))?$/.exec(s);
  if (!match || (match[2] && match[2].length > places))
    throw new SplitError(label + ' must be a number with up to ' + places + ' decimals');
  return BigInt(match[1]) * 10n ** BigInt(places) + BigInt((match[2] || '').padEnd(places, '0'));
}

export function toUnits(value) {
  return scaled(value, USDC_DECIMALS, 'Tip total');
}

export function fromUnits(units) {
  const whole = units / UNIT;
  const fraction = String(units % UNIT).padStart(USDC_DECIMALS, '0');
  return whole + '.' + fraction;
}

// share = hours x role points / sum(hours x role points) x pool, floored to 6 decimals.
// The rounding remainder goes to the largest share so the split sums exactly to the pool.
// Staff without a usable wallet keep their share but are held, not paid.
export function computeSplit(input) {
  const staff = Array.isArray(input?.staff) ? input.staff : [];
  if (staff.length < 1) throw new SplitError('No staff on the rota');
  if (staff.length > MAX_RECIPIENTS)
    throw new SplitError('At most ' + MAX_RECIPIENTS + ' staff per split');
  const totalUnits = toUnits(input.total);
  if (totalUnits <= 0n) throw new SplitError('Tip total must be more than 0');
  if (totalUnits > MAX_TOTAL_UNITS) throw new SplitError('Tip total must be 100 USDC or less');

  const names = new Set();
  const wallets = new Set();
  const rows = staff.map((person) => {
    const name = String(person?.name ?? '').trim();
    if (!name) throw new SplitError('Every staff member needs a name');
    if (names.has(name.toLowerCase())) throw new SplitError('Duplicate staff name: ' + name);
    names.add(name.toLowerCase());
    const wallet = String(person.wallet ?? '').trim();
    if (wallet && wallets.has(wallet)) throw new SplitError('Two staff share a wallet: ' + name);
    if (wallet) wallets.add(wallet);
    const hours = scaled(person.hours, 2, 'Hours for ' + name);
    const points = scaled(person.points, 2, 'Role points for ' + name);
    let holdReason = null;
    if (!wallet) holdReason = 'Missing wallet';
    else if (!WALLET.test(wallet)) holdReason = 'Wallet address looks wrong';
    return {
      name,
      role: String(person.role ?? ''),
      wallet,
      hours: fromScaled(hours, 2),
      points: fromScaled(points, 2),
      weight: hours * points,
      holdReason,
    };
  });

  const weightSum = rows.reduce((sum, r) => sum + r.weight, 0n);
  if (weightSum === 0n) throw new SplitError('Nobody has hours this week');

  const shares = rows.map((r) => (totalUnits * r.weight) / weightSum);
  let largest = 0;
  for (let i = 1; i < shares.length; i++) if (shares[i] > shares[largest]) largest = i;
  shares[largest] += totalUnits - shares.reduce((sum, v) => sum + v, 0n);

  const recipients = rows.map((r, i) => {
    const units = shares[i];
    const held = r.holdReason !== null && units > 0n;
    return {
      name: r.name,
      role: r.role,
      wallet: r.wallet,
      hours: r.hours,
      points: r.points,
      amount: fromUnits(units),
      percent: percent(units, totalUnits),
      status: units === 0n ? 'no_share' : held ? 'held' : 'payable',
      holdReason: held ? r.holdReason : null,
    };
  });
  const sumWhere = (status) =>
    fromUnits(
      recipients.filter((r) => r.status === status).reduce((sum, r) => sum + toUnits(r.amount), 0n),
    );
  return {
    total: fromUnits(totalUnits),
    recipients,
    payableTotal: sumWhere('payable'),
    heldTotal: sumWhere('held'),
  };
}

function fromScaled(value, places) {
  const base = 10n ** BigInt(places);
  const fraction = String(value % base)
    .padStart(places, '0')
    .replace(/0+$/, '');
  return String(value / base) + (fraction ? '.' + fraction : '');
}

// One decimal place, rounded half up, for display only.
function percent(units, total) {
  const tenths = (units * 2000n + total) / (total * 2n);
  return String(tenths / 10n) + '.' + String(tenths % 10n);
}
