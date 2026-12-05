import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createMockBackend } from '../../examples/tipsplit/mock.ts';
import { compareWeeks, loadSeed, type Seed } from '../../examples/tipsplit/tips.ts';

const seedUrl = new URL('../../data/tipsplit.json', import.meta.url);

async function backend(options: { failName?: string; seed?: Seed } = {}) {
  let clock = Date.parse('2026-12-07T09:00:00Z');
  const seed = options.seed ?? (await loadSeed(seedUrl));
  const mock = createMockBackend({
    seed,
    dir: await mkdtemp(join(tmpdir(), 'tipsplit-')),
    failName: options.failName,
    now: () => clock,
  });
  return { mock, seed, advance: (ms: number) => (clock += ms) };
}

test('a week pays once: repeat execute returns the existing batch', async () => {
  const { mock, advance } = await backend();
  const first = await mock.execute((await mock.preview('2026-W49')).previewToken);
  assert.equal(first.status, 'processing');
  assert.equal(first.reference, 'tips-lantern-2026-W49');
  await assert.rejects(mock.execute((await mock.preview('2026-W49')).previewToken + 'x'));
  const again = await mock.execute((await mock.preview('2026-W49')).previewToken);
  assert.equal(again.alreadyPaid, true);
  assert.equal(again.batchId, first.batchId);
  advance(5000);
  const settled = await mock.status('2026-W49');
  assert.equal(settled?.status, 'confirmed');
  assert.ok(settled?.recipients.every((r) => r.signature?.startsWith('MOCK-') && !r.explorer));
  assert.notEqual((await mock.preview('2026-W49')).alreadyPaid, null);
});

test('preview tokens are single use and expire', async () => {
  const { mock, advance } = await backend();
  const p = await mock.preview('2026-W48');
  advance(11 * 60_000);
  await assert.rejects(mock.execute(p.previewToken), /expired/);
  const q = await mock.preview('2026-W48');
  await mock.execute(q.previewToken);
  await assert.rejects(mock.execute(q.previewToken), /already used/);
});

test('a failed recipient makes the batch partially_failed', async () => {
  const { mock, advance } = await backend({ failName: 'Tom Byrne' });
  await mock.execute((await mock.preview('2026-W49')).previewToken);
  advance(5000);
  const b = await mock.status('2026-W49');
  assert.equal(b?.status, 'partially_failed');
  assert.equal(b?.recipients.find((r) => r.name === 'Tom Byrne')?.status, 'failed');
});

test('staff without a wallet are held, not paid', async () => {
  const seed = await loadSeed(seedUrl);
  seed.staff = seed.staff.map((s) => (s.name === 'Kwame Mensah' ? { ...s, wallet: '' } : s));
  const { mock } = await backend({ seed });
  const b = await mock.execute((await mock.preview('2026-W49')).previewToken);
  assert.equal(b.recipients.length, 3);
  assert.deepEqual(
    b.held.map((h) => [h.name, h.holdReason]),
    [['Kwame Mensah', 'Missing wallet']],
  );
});

test('compare_weeks explains the drop with source numbers', async () => {
  const { mock, seed } = await backend();
  const c = await compareWeeks(seed, mock, 'priya', '2026-W48', '2026-W49');
  assert.equal(c.hoursChange, '-12');
  assert.match(c.explanation, /from 32 in 2026-W48 to 20 in 2026-W49/);
  assert.match(c.explanation, /covered by Tom Byrne/);
  assert.ok(c.amountChangeUsdc.startsWith('-'));
});
