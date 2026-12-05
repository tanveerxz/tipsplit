import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { createServer, request, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { createApp } from '../../examples/tipsplit/app.ts';
import { createDataStore } from '../../examples/tipsplit/data.ts';
import { createDisputeStore } from '../../examples/tipsplit/disputes.ts';
import { createMockBackend } from '../../examples/tipsplit/mock.ts';

const seedUrl = new URL('../../data/tipsplit.json', import.meta.url);
const KEY = 'test-tool-key-0123456789';
type Res = Omit<Response, 'json'> & { json(): Promise<any> };
const servers: Server[] = [];
after(() => servers.forEach((s) => s.close()));

async function start() {
  const dir = await mkdtemp(join(tmpdir(), 'tipsplit-app-'));
  const data = await createDataStore(seedUrl, dir);
  let clock = Date.now();
  const backend = createMockBackend({ seed: data.seed, dir, now: () => clock });
  const server = createServer();
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as { port: number }).port;
  const app = createApp({
    port,
    data,
    disputes: createDisputeStore(dir),
    backend,
    toolKey: KEY,
    agentId: '',
    pages: new URL('../../templates/tipsplit/', import.meta.url),
  });
  server.on('request', (req, res) =>
    app(req, res, (_q, r) => {
      r.writeHead(404).end();
    }),
  );
  const base = `http://localhost:${port}`;
  const local = async (path: string, body?: unknown): Promise<Res> =>
    (await fetch(base + path, {
      ...(body === undefined
        ? {}
        : {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Origin: base },
            body: JSON.stringify(body),
          }),
    })) as Res;
  // fetch cannot set Host, so tunnel calls go through node:http.
  const tunnel = (path: string, body: unknown, key = KEY) =>
    new Promise<{ status: number; json(): Promise<any> }>((resolve, reject) => {
      const payload = JSON.stringify(body);
      const req = request(
        {
          host: '127.0.0.1',
          port,
          path,
          method: 'POST',
          headers: {
            Host: 'abc.trycloudflare.com',
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(payload),
            'X-TipSplit-Key': key,
          },
        },
        (res) => {
          let text = '';
          res.setEncoding('utf8');
          res.on('data', (c: string) => (text += c));
          res.on('end', () =>
            resolve({ status: res.statusCode ?? 0, json: async () => JSON.parse(text) }),
          );
        },
      );
      req.on('error', reject);
      req.end(payload);
    });
  return { local, tunnel, data, advance: (ms: number) => (clock += ms) };
}

const W50 = {
  week: '2026-W50',
  total: '7.50',
  source: 'Card terminal tips export',
  rota: [
    { name: 'Amara Okafor', hours: 30, note: '' },
    { name: 'Priya Shah', hours: 25.5, note: 'Back to full shifts' },
    { name: 'Tom Byrne', hours: 30 },
    { name: 'Kwame Mensah', hours: 40 },
  ],
};

test('a manager can add a new week and it previews', async () => {
  const { local } = await start();
  const saved = await (await local('/api/tipsplit/weeks', W50)).json();
  assert.equal(saved.week, '2026-W50');
  assert.equal(saved.total, '7.500000');
  assert.equal(saved.locked, false);
  const preview = await (await local('/api/tips/preview', { week: '2026-W50' })).json();
  assert.equal(preview.reference, 'tips-lantern-2026-W50');
  assert.ok(
    preview.recipients.some(
      (r: { name: string; hours: string }) => r.name === 'Priya Shah' && r.hours === '25.5',
    ),
  );
});

test('a paid week is locked: rota edits are refused and staff changes do not rewrite it', async () => {
  const { local } = await start();
  const p = await (await local('/api/tips/preview', { week: '2026-W49' })).json();
  await local('/api/tips/execute', { previewToken: p.previewToken });
  const before = await (await local('/api/tipsplit/overview')).json();
  const w49 = before.weeks.find((w: { week: string }) => w.week === '2026-W49');
  assert.equal(w49.locked, true);

  const edit = await local('/api/tipsplit/weeks', { ...W50, week: '2026-W49' });
  assert.equal(edit.status, 409);

  const staff = before.staff.map((s: { name: string; points: number }) =>
    s.name === 'Priya Shah' ? { ...s, points: 20 } : s,
  );
  assert.equal((await local('/api/tipsplit/staff', { staff })).status, 200);
  const afterView = await (await local('/api/tipsplit/overview')).json();
  const frozen = afterView.weeks.find((w: { week: string }) => w.week === '2026-W49');
  assert.deepEqual(frozen.recipients, w49.recipients);
  const open = afterView.weeks.find((w: { week: string }) => w.week === '2026-W48');
  assert.equal(open.recipients.find((r: { name: string }) => r.name === 'Priya Shah').points, '20');
});

test('staff validation rejects bad wallets, duplicates and more than 10 people', async () => {
  const { local } = await start();
  const one = { name: 'A', role: 'Server', points: 10, wallet: '' };
  assert.equal(
    (await local('/api/tipsplit/staff', { staff: [{ ...one, wallet: 'nope' }] })).status,
    400,
  );
  assert.equal((await local('/api/tipsplit/staff', { staff: [one, one] })).status, 400);
  const eleven = Array.from({ length: 11 }, (_, i) => ({ ...one, name: 'S' + i }));
  assert.equal((await local('/api/tipsplit/staff', { staff: eleven })).status, 400);
});

test('accepting a dispute on an unpaid week corrects the rota; a paid week only records it', async () => {
  const { tunnel, local } = await start();
  const raised = await (
    await tunnel('/api/voice/raise_dispute', {
      name: 'Priya',
      week: '2026-W48',
      claimed_hours: 34,
      reason: 'Stayed late Saturday',
    })
  ).json();
  assert.equal(raised.dispute.status, 'open');
  const resolved = await (
    await local(`/api/tipsplit/disputes/${raised.dispute.id}`, {
      decision: 'accepted',
      note: 'Checked the till log',
    })
  ).json();
  assert.equal(resolved.status, 'accepted');
  assert.match(resolved.resolution, /Rota corrected to 34 hours/);
  const view = await (await local('/api/tipsplit/overview')).json();
  const w48 = view.weeks.find((w: { week: string }) => w.week === '2026-W48');
  assert.equal(w48.recipients.find((r: { name: string }) => r.name === 'Priya Shah').hours, '34');
  const again = await local(`/api/tipsplit/disputes/${raised.dispute.id}`, {
    decision: 'rejected',
  });
  assert.equal(again.status, 409);

  const payout = await (
    await tunnel('/api/voice/get_payout', { name: 'Priya', week: '2026-W48' })
  ).json();
  assert.equal(payout.disputes[0].status, 'accepted');
});

test('records CSV lists every allocation and defuses formula cells', async () => {
  const { local, data } = await start();
  data.seed.rota.find((r) => r.week === '2026-W49' && r.name === 'Tom Byrne')!.note =
    '=HYPERLINK("x")';
  const res = await local('/api/tipsplit/records.csv?week=2026-W49');
  assert.equal(res.headers.get('content-type'), 'text/csv; charset=utf-8');
  const lines = (await res.text()).trim().split('\r\n');
  assert.equal(lines.length, 5);
  assert.match(lines[0]!, /^week,reference,tip_pool_usdc/);
  assert.ok(lines.some((l) => l.includes(`"'=HYPERLINK(""x"")"`)));
});

test('tunnel callers need the key and reach only tool routes', async () => {
  const { tunnel } = await start();
  assert.equal((await tunnel('/api/tips/preview', { week: '2026-W49' }, 'wrong')).status, 403);
  assert.equal((await tunnel('/api/tips/preview', { week: '2026-W49' })).status, 200);
  assert.equal((await tunnel('/api/tipsplit/staff', { staff: [] })).status, 403);
  assert.equal((await tunnel('/api/tipsplit/weeks', W50)).status, 200);
});

test('local POSTs from another origin are refused', async () => {
  const { local } = await start();
  const res = await fetch((await local('/api/tipsplit/config')).url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
    body: '{}',
  });
  assert.equal(res.status, 403);
});
