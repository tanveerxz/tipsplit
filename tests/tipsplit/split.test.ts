import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { computeSplit, fromUnits, toUnits } from '../../examples/tipsplit/split.js';

const W1 = '46WLrJxam93pBKGLQP67nYqv739qXVatodMckKFonQUm';
const W2 = 'DR2QNMF22HRgYHkzd1ZoD7CJmkjKc2dMS5n91DPTBXAQ';
const W3 = '9BnvfDuhxdod9Y9stnneuixMcXUhWWCj8iTttYKeCBHS';
const sum = (amounts: string[]) => fromUnits(amounts.reduce((s, a) => s + toUnits(a), 0n));

test('splits by hours x role points', () => {
  const split = computeSplit({
    total: '30',
    staff: [
      { name: 'A', wallet: W1, hours: 10, points: 10 },
      { name: 'B', wallet: W2, hours: 20, points: 10 },
    ],
  });
  assert.deepEqual(
    split.recipients.map((r) => r.amount),
    ['10.000000', '20.000000'],
  );
  assert.deepEqual(
    split.recipients.map((r) => r.percent),
    ['33.3', '66.7'],
  );
  assert.equal(split.payableTotal, '30.000000');
});

test('rounding remainder goes to the largest share and the split sums exactly', () => {
  const split = computeSplit({
    total: '10',
    staff: [
      { name: 'A', wallet: W1, hours: 1, points: 1 },
      { name: 'B', wallet: W2, hours: 1, points: 1 },
      { name: 'C', wallet: W3, hours: 2, points: 1 },
    ].slice(0, 3),
  });
  assert.equal(sum(split.recipients.map((r) => r.amount)), '10.000000');
  const thirds = computeSplit({
    total: '1',
    staff: [
      { name: 'A', wallet: W1, hours: 1, points: 1 },
      { name: 'B', wallet: W2, hours: 1, points: 1 },
      { name: 'C', wallet: W3, hours: 1.01, points: 1 },
    ],
  });
  assert.equal(sum(thirds.recipients.map((r) => r.amount)), '1.000000');
  const amounts = thirds.recipients.map((r) => toUnits(r.amount));
  assert.equal(amounts[2]! > amounts[0]!, true);
  assert.equal(amounts[0], amounts[1]);
});

test('missing or bad wallet is held, everyone else is payable', () => {
  const split = computeSplit({
    total: '20',
    staff: [
      { name: 'A', wallet: W1, hours: 10, points: 10 },
      { name: 'B', wallet: '', hours: 10, points: 10 },
      { name: 'C', wallet: 'not-a-wallet', hours: 10, points: 10 },
    ],
  });
  assert.deepEqual(
    split.recipients.map((r) => [r.status, r.holdReason]),
    [
      ['payable', null],
      ['held', 'Missing wallet'],
      ['held', 'Wallet address looks wrong'],
    ],
  );
  assert.equal(sum([split.payableTotal, split.heldTotal]), '20.000000');
});

test('zero hours get no share and are not paid', () => {
  const split = computeSplit({
    total: '5',
    staff: [
      { name: 'A', wallet: W1, hours: 0, points: 10 },
      { name: 'B', wallet: W2, hours: 4, points: 10 },
    ],
  });
  assert.deepEqual(
    split.recipients.map((r) => r.status),
    ['no_share', 'payable'],
  );
});

test('rejects more than 10 staff, more than 100 USDC and bad input', () => {
  const staff = Array.from({ length: 11 }, (_, i) => ({ name: 'S' + i, hours: 1, points: 1 }));
  assert.throws(() => computeSplit({ total: '10', staff }), /At most 10/);
  const one = [{ name: 'A', wallet: W1, hours: 1, points: 1 }];
  assert.throws(() => computeSplit({ total: '100.000001', staff: one }), /100 USDC or less/);
  assert.doesNotThrow(() => computeSplit({ total: '100', staff: one }));
  assert.throws(() => computeSplit({ total: '0', staff: one }), /more than 0/);
  assert.throws(() => computeSplit({ total: '1.0000001', staff: one }), /6 decimals/);
  assert.throws(() => computeSplit({ total: '-1', staff: one }), /Tip total/);
  assert.throws(
    () => computeSplit({ total: '1', staff: [{ name: 'A', hours: 0, points: 1 }] }),
    /Nobody has hours/,
  );
  assert.throws(
    () => computeSplit({ total: '1', staff: [...one, { ...one[0]!, name: 'a' }] }),
    /Duplicate staff name/,
  );
  assert.throws(
    () => computeSplit({ total: '1', staff: [...one, { ...one[0]!, name: 'B' }] }),
    /share a wallet/,
  );
});

test('seed data splits cleanly for both weeks', async () => {
  const seed = JSON.parse(
    await readFile(new URL('../../data/tipsplit.json', import.meta.url), 'utf8'),
  );
  for (const week of seed.weeks) {
    const staff = seed.staff.map((s: { name: string }) => ({
      ...s,
      hours: seed.rota.find(
        (r: { week: string; name: string }) => r.week === week && r.name === s.name,
      )?.hours,
    }));
    const tips = seed.tips.find((t: { week: string }) => t.week === week);
    const split = computeSplit({ total: tips.total, staff });
    assert.equal(sum(split.recipients.map((r) => r.amount)), split.total);
  }
});
