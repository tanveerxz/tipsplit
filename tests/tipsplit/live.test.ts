import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { ApiError } from '../../src/payments/client.ts';
import { createLiveBackend } from '../../examples/tipsplit/live.ts';
import { loadSeed } from '../../examples/tipsplit/tips.ts';
import { fake } from '../helpers/fake-sdp.ts';
import { wallet } from '../helpers/fixtures.ts';

const seedUrl = new URL('../../data/tipsplit.json', import.meta.url);
const WEEK = '2026-W49';
const REF = 'tips-lantern-2026-W49';

async function setup(usdc = '100000000') {
  const sdp = fake({ usdc });
  const dir = await mkdtemp(join(tmpdir(), 'tipsplit-live-'));
  const live = createLiveBackend({
    seed: await loadSeed(seedUrl),
    client: sdp.client,
    wallet,
    projectId: 'test-project',
    dir,
  });
  const batches = () => sdp.posts.filter((p) => p.path === '/v1/payments/transfer-batches/execute');
  const ledger = async () =>
    JSON.parse(await readFile(join(dir, 'live-ledger.json'), 'utf8').catch(() => '{}'));
  return { sdp, live, batches, ledger };
}

test('one batch per week: the second execute returns alreadyPaid and sends nothing', async () => {
  const { live, batches, ledger } = await setup();
  const first = await live.execute((await live.preview(WEEK)).previewToken);
  assert.equal(first.mock, false);
  assert.equal(first.reference, REF);
  assert.equal(first.recipients.length, 4);
  assert.ok(first.recipients.some((r) => r.name === 'Priya Shah' && r.amount === '13.473053'));
  assert.equal(batches().length, 1);
  assert.equal(batches()[0]?.body.externalId, REF);
  assert.ok(batches()[0]?.key, 'idempotency key sent');
  assert.equal((await ledger())[REF].status, 'sent');

  const again = await live.preview(WEEK);
  assert.notEqual(again.alreadyPaid, null);
  const second = await live.execute(again.previewToken);
  assert.equal(second.alreadyPaid, true);
  assert.equal(second.batchId, first.batchId);
  assert.equal(batches().length, 1);
});

test('recipients are registered once and reused across weeks', async () => {
  const { sdp, live } = await setup();
  await live.preview(WEEK);
  await live.preview('2026-W48');
  assert.equal(sdp.posts.filter((p) => p.path === '/v1/counterparties').length, 4);
});

test('a reused preview token is rejected', async () => {
  const { live, batches } = await setup();
  const { previewToken } = await live.preview(WEEK);
  await live.execute(previewToken);
  await assert.rejects(live.execute(previewToken), /already used or has expired/);
  await assert.rejects(live.execute('made-up'), /already used or has expired/);
  assert.equal(batches().length, 1);
});

test('insufficient balance sends nothing', async () => {
  const { live, batches, ledger } = await setup('1000000');
  await assert.rejects(
    live.execute((await live.preview(WEEK)).previewToken),
    /Insufficient test USDC/,
  );
  assert.equal(batches().length, 0);
  assert.deepEqual(await ledger(), {});
  assert.equal(await live.status(WEEK), null);
});

test('unknown outcome: no retry, ledger marked check, the week stays locked', async () => {
  const { sdp, live, batches, ledger } = await setup();
  sdp.state.failBatch = new ApiError('timeout', null, true, { batchId: 'batch_9' });
  await assert.rejects(live.execute((await live.preview(WEEK)).previewToken), (e: Error) => {
    assert.match(e.message, /Outcome unclear/);
    assert.equal((e as { outcomeUnknown?: boolean }).outcomeUnknown, true);
    return true;
  });
  assert.equal(batches().length, 1);
  assert.deepEqual(
    [(await ledger())[REF].status, (await ledger())[REF].batchId],
    ['check', 'batch_9'],
  );
  sdp.state.failBatch = null;
  await assert.rejects(
    live.execute((await live.preview(WEEK)).previewToken),
    /Outcome unclear for this week/,
  );
  assert.equal(batches().length, 1);
});

test('a refused request (known not sent) clears the ledger entry', async () => {
  const { sdp, live, ledger } = await setup();
  sdp.state.failBatch = new ApiError('400 VALIDATION', 400, false);
  await assert.rejects(live.execute((await live.preview(WEEK)).previewToken), /nothing sent/);
  assert.deepEqual(await ledger(), {});
});

test('status maps each transfer signature to the right person and an Explorer link', async () => {
  const { sdp, live } = await setup();
  await live.execute((await live.preview(WEEK)).previewToken);
  const get = sdp.client.get;
  const sig =
    '99eUso3aSbE9tqGSTXzo3TLfKb9RkMTURrHKQ1K7Zh3BbeqPevr5E1iCbpTjqHuTFLtfxTTD5ekfVuZFzQyEQf8';
  sdp.client.get = async (path) => {
    const data = (await get(path)) as any;
    if (!path.startsWith('/v1/payments/transfer-batches/')) return data;
    data.batch.status = 'confirmed';
    data.recipients = data.recipients.map((r: any, i: number) => ({
      ...r,
      status: 'confirmed',
      transferId: i === 1 ? 'xfr_b' : 'xfr_a',
    }));
    data.transfers = [
      { id: 'xfr_a', status: 'confirmed', signature: '1'.repeat(64), error: null },
      { id: 'xfr_b', status: 'confirmed', signature: sig, error: null },
    ];
    return data;
  };
  const view = await live.status(WEEK);
  assert.equal(view?.status, 'confirmed');
  const second = view?.recipients[1];
  assert.equal(second?.signature, sig);
  assert.equal(second?.explorer, `https://explorer.solana.com/tx/${sig}?cluster=devnet`);
  assert.ok(view?.recipients.every((r) => r.status === 'confirmed' && r.explorer));
});
