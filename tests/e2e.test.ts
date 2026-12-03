import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createEvidenceStore } from '../examples/stablecoin-ops-desk/evidence.ts';
import { createHandler } from '../examples/stablecoin-ops-desk/handler.ts';
import { createIntentStore } from '../examples/stablecoin-ops-desk/intents.ts';
import { a, fake, LINK, owner } from './fake-sdp.ts';

const b = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin';
const c = '4Nd1mBQtrMJVYVfKGEzzwr3sCNrXkWgGBxELDCbZNGWR';
const wallet = { custodyId: 'cwlt_1', providerId: 'privy_1', address: owner, canExecute: true };

// The real handler behind a real socket, talking to an in-memory SDP: the same path a
// browser takes, with no network and no funds.
async function start() {
  const dir = await mkdtemp(join(tmpdir(), 'alfrd-e2e-'));
  const sdp = fake();
  const handler = createHandler({
    client: sdp.client,
    wallet,
    projectId: 'proj_1',
    setup: { hasApiKey: true, hasProjectId: true, walletId: 'cwlt_1' },
    intents: createIntentStore(dir),
    evidence: createEvidenceStore(dir),
    publicDir: new URL('../examples/stablecoin-ops-desk/public/', import.meta.url),
  });
  const server = createServer((req, res) => void handler(req, res));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const get = async (path: string) => {
    const r = await fetch(base + path);
    return { status: r.status, text: await r.text() };
  };
  const post = async (path: string, body: unknown) => {
    const r = await fetch(base + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: base },
      body: JSON.stringify(body),
    });
    const text = await r.text();
    return { status: r.status, text, json: JSON.parse(text) as any };
  };
  return {
    base,
    dir,
    sdp,
    get,
    post,
    json: async (path: string) => JSON.parse((await get(path)).text) as any,
    stop: async () => {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      await rm(dir, { recursive: true, force: true });
    },
  };
}

test('payout: readiness, preview, approve, track, repeat, evidence', async () => {
  const app = await start();
  try {
    assert.equal((await app.json('/api/readiness')).state, 'ready');
    const rows = [
      { reference: 'ana', destination: a, amount: '0.50' },
      { reference: 'ben', destination: b, amount: '0.30' },
      { reference: 'cy', destination: c, amount: '0.20' },
    ];
    const preview = await app.post('/api/payouts/preview', {
      reference: 'payroll-001',
      recipients: rows,
    });
    assert.equal(preview.status, 200);
    assert.equal(preview.json.preview.total, '1.000000');
    assert.equal(app.sdp.posts.length, 0, 'preview sends nothing');

    const run = await app.post('/api/ops/execute', { token: preview.json.token });
    assert.equal(run.json.status, 'accepted');
    assert.equal(run.json.detail.recipients.length, 3);
    assert.equal((await app.post('/api/ops/execute', { token: preview.json.token })).status, 400);

    const status = await app.json('/api/payouts/payroll-001');
    assert.equal(status.providerId, 'batch_1');
    const again = await app.post('/api/payouts/preview', {
      reference: 'payroll-001',
      recipients: rows,
    });
    assert.equal(
      (await app.post('/api/ops/execute', { token: again.json.token })).json.repeated,
      true,
    );
    assert.equal(app.sdp.posts.filter((p) => p.path.endsWith('batches/execute')).length, 1);

    const evidence = await app.json('/api/evidence');
    assert.equal(evidence.operations[0].kind, 'payout');
    assert.doesNotMatch(JSON.stringify(evidence), /Bearer|sf_/);
  } finally {
    await app.stop();
  }
});

test('invoice and recurring payment: full lifecycle keeps the link and approvals safe', async () => {
  const app = await start();
  try {
    const inv = await app.post('/api/invoices/preview', {
      reference: 'inv-001',
      amount: '0.75',
      minutes: 60,
    });
    const made = await app.post('/api/ops/execute', { token: inv.json.token });
    assert.match(made.json.paymentUrl, new RegExp(LINK));
    assert.doesNotMatch((await app.get('/api/invoices/inv-001')).text, new RegExp(LINK));
    for (const name of await readdir(app.dir))
      assert.doesNotMatch(await readFile(join(app.dir, name), 'utf8'), new RegExp(LINK));

    const sub = await app.post('/api/subscriptions/preview', {
      reference: 'sub-001',
      destination: a,
      amount: '0.10',
      periodHours: 24,
    });
    await app.post('/api/ops/execute', { token: sub.json.token });
    const act = await app.post('/api/subscription-actions/preview', {
      reference: 'sub-001',
      action: 'activate',
    });
    const active = await app.post('/api/ops/execute', { token: act.json.token });
    assert.equal(active.json.detail.scheduleStatus, 'active');
    const cancel = await app.post('/api/subscription-actions/preview', {
      reference: 'sub-001',
      action: 'cancel',
    });
    const done = await app.post('/api/ops/execute', { token: cancel.json.token });
    assert.equal(done.json.detail.scheduleStatus, 'canceled');
    assert.equal(done.json.detail.tokenApproval, 'revoked');
    const intents = (await app.json('/api/intents')).intents.map((i: any) => i.reference).sort();
    assert.deepEqual(intents, ['inv-001', 'sub-001']);
  } finally {
    await app.stop();
  }
});

test('every page and script a browser loads is served and cross-site posts are refused', async () => {
  const app = await start();
  try {
    const evil = await fetch(`${app.base}/api/ops/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://evil.example' },
      body: JSON.stringify({ token: 'x' }),
    });
    assert.equal(evil.status, 403);
    for (const page of [
      '/',
      '/guide/',
      '/sdp/',
      '/guide/quickstart/',
      '/guide/evidence/',
      '/guide/solana-basics/',
      '/examples/approval-workspace/',
      '/examples/payouts/',
      '/examples/programmable-payments/',
      '/examples/agentic-payments/',
    ]) {
      const html = await app.get(page);
      assert.equal(html.status, 200, page);
      for (const [, asset] of html.text.matchAll(/(?:src|href)="(\/[^"]*\.(?:js|css|png|jpg))"/g))
        assert.equal((await app.get(asset ?? '')).status, 200, `${page} -> ${asset}`);
    }
  } finally {
    await app.stop();
  }
});
