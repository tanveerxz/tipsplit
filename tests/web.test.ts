import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer, request, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ApiError, operationKey, type Client } from '../src/payments/client.ts';
import { USDC_MINT } from '../src/payments/values.ts';
import { createHandler, type WebDeps } from '../examples/stablecoin-ops-desk/handler.ts';
import { createEvidenceStore } from '../examples/stablecoin-ops-desk/evidence.ts';
import { createIntentStore, hashInput } from '../examples/stablecoin-ops-desk/intents.ts';

const owner = 'So11111111111111111111111111111111111111112';
const payee = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';
const other = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin';
const sig = '1'.repeat(64);
const wallet = { custodyId: 'cwlt_1', providerId: 'privy_1', address: owner, canExecute: true };
const SECRET = 'sf_super-secret-key';

interface Call {
  route: string;
  body: unknown;
  key: string | undefined;
}
function fakeSdp(usdc = '5000000') {
  const calls: Call[] = [];
  let transferStatus = 'processing';
  let sendFails: Error | null = null;
  const client: Client = {
    async get(path) {
      calls.push({ route: `GET ${path}`, body: undefined, key: undefined });
      if (path === '/v1/wallets')
        return {
          wallets: [
            {
              id: 'cwlt_1',
              walletId: 'privy_1',
              publicKey: owner,
              isRuntimeExecutionAllowed: true,
            },
          ],
        };
      if (path === '/v1/payments/wallets/privy_1/balances')
        return {
          walletBalances: {
            walletId: 'privy_1',
            address: owner,
            balances: [{ mint: USDC_MINT, decimals: 6, amount: usdc }],
          },
        };
      if (path === '/v1/payments/transfers/xfr1') return { transfer: transfer(transferStatus) };
      throw new Error(`unexpected ${path}`);
    },
    async post(path, body, key) {
      calls.push({ route: `POST ${path}`, body, key });
      if (sendFails) throw sendFails;
      return { transfer: transfer('processing') };
    },
  };
  return {
    client,
    calls,
    sends: () => calls.filter((c) => c.route === 'POST /v1/payments/transfers/execute'),
    settle: () => (transferStatus = 'confirmed'),
    failNextSend: (e: Error) => (sendFails = e),
  };
}
const transfer = (status: string) => ({
  id: 'xfr1',
  status,
  signature: sig,
  error: null,
  source: owner,
  destination: payee,
  token: USDC_MINT,
  amount: '0.1',
});

interface Reply {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  text: string;
  json: () => any;
}
async function harness(
  overrides: { [K in keyof WebDeps]?: WebDeps[K] | undefined } = {},
  usdc?: string,
) {
  const dir = await mkdtemp(join(tmpdir(), 'alfrd-web-'));
  const sdp = fakeSdp(usdc);
  let tokens = 0;
  const intents = createIntentStore(dir);
  const handler = createHandler({
    client: sdp.client,
    wallet,
    intents,
    evidence: createEvidenceStore(dir),
    publicDir: new URL('../examples/stablecoin-ops-desk/public/', import.meta.url),
    newToken: () => `token-${++tokens}`,
    fetcher: async () => new Response(JSON.stringify({ id: 1, result: null })),
    ...(overrides as Partial<WebDeps>),
  });
  const server: Server = createServer((req, res) => void handler(req, res));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as { port: number }).port;
  const call = (
    method: string,
    path: string,
    options: { headers?: Record<string, string>; body?: string | object } = {},
  ) =>
    new Promise<Reply>((resolve, reject) => {
      const payload =
        options.body === undefined
          ? undefined
          : typeof options.body === 'string'
            ? options.body
            : JSON.stringify(options.body);
      const req = request(
        { host: '127.0.0.1', port, method, path, headers: options.headers },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (c: Buffer) => chunks.push(c));
          res.on('end', () => {
            const text = Buffer.concat(chunks).toString('utf8');
            resolve({
              status: res.statusCode ?? 0,
              headers: res.headers,
              text,
              json: () => JSON.parse(text),
            });
          });
        },
      );
      req.on('error', reject);
      req.end(payload);
    });
  const post = (path: string, body: object, headers: Record<string, string> = {}) =>
    call('POST', path, {
      body,
      headers: {
        Origin: `http://127.0.0.1:${port}`,
        'Content-Type': 'application/json',
        ...headers,
      },
    });
  return {
    dir,
    sdp,
    call,
    post,
    port,
    intents,
    close: async () => {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      await rm(dir, { recursive: true, force: true });
    },
  };
}
const send = { reference: 'demo-001', destination: payee, amount: '0.10' };

test('only the allowlisted application assets are served, under a strict policy', async () => {
  const web = await harness();
  try {
    for (const path of ['/', '/app.js', '/styles.css', '/assets/approval-gates.jpg']) {
      const reply = await web.call('GET', path);
      assert.equal(reply.status, 200, path);
      assert.match(String(reply.headers['content-security-policy']), /default-src 'none'/);
      assert.equal(reply.headers['access-control-allow-origin'], undefined);
    }
    assert.match((await web.call('GET', '/')).text, /Stablecoin Ops Desk/);
    for (const path of [
      '/.env',
      '/../.env',
      '/examples/stablecoin-ops-desk/server.ts',
      '//etc/passwd',
      '/api',
    ])
      assert.equal((await web.call('GET', path)).status, 404, path);
  } finally {
    await web.close();
  }
});

test('the standalone guide is allowlisted, linked and complete', async () => {
  const web = await harness();
  try {
    const guide = await web.call('GET', '/guide/');
    assert.equal(guide.status, 200);
    assert.match(String(guide.headers['content-type']), /^text\/html/);
    assert.match(String(guide.headers['content-security-policy']), /default-src 'none'/);
    assert.match((await web.call('GET', '/')).text, /href="\/guide\/"/);
    assert.match((await web.call('GET', '/examples/approval-workspace/')).text, /href="\/guide\/"/);
    for (const heading of [
      'Distribute money.',
      'Make payments programmable.',
      'Give software the ability to pay.',
    ])
      assert.match(guide.text, new RegExp(heading.replace('.', '\\.')));
    for (const criterion of [
      'Real-world importance',
      'Quality of prototype',
      'Originality',
      'Technical and research depth',
      'Commercial or deployment potential',
    ])
      assert.match(guide.text, new RegExp(criterion));
    for (const amount of ['$1,000', '$500', '$300', '$200']) assert.ok(guide.text.includes(amount));
    assert.doesNotMatch(guide.text, /Challenge 04|04[^<]*Reconciliation/i);
    assert.equal((await web.call('GET', '/guide/index.html')).status, 404);
  } finally {
    await web.close();
  }
});
test('guide navigation resolves, marks the current page and uses no inline code', async () => {
  const web = await harness();
  try {
    const guide = await web.call('GET', '/guide/');
    assert.match(guide.text, /href="\/guide\/"[^>]*aria-current="page"/);
    assert.doesNotMatch(guide.text, /<script(?![^>]*\bsrc=)|<style|\sstyle=|\son[a-z]+=/i);
    const nav = guide.text.slice(guide.text.indexOf('<nav'), guide.text.indexOf('</nav>'));
    const hrefs = [...nav.matchAll(/href="(\/[^"]*)"/g)].map((m) => m[1] ?? '');
    assert.deepEqual(hrefs, [
      '/',
      '/guide/',
      '/guide/quickstart/',
      '/guide/evidence/',
      '/guide/solana-basics/',
      '/sdp/',
      '/examples/approval-workspace/',
      '/examples/payouts/',
      '/examples/programmable-payments/',
      '/examples/agentic-payments/',
    ]);
    assert.ok(guide.text.includes('aria-controls="guide-panel"'));
    for (const href of hrefs) {
      const page = await web.call('GET', href);
      const pageNav = page.text.slice(page.text.indexOf('<nav'), page.text.indexOf('</nav>'));
      assert.deepEqual(
        [...pageNav.matchAll(/href="(\/[^"]*)"/g)].map((m) => m[1]),
        hrefs,
      );
      assert.doesNotMatch(page.text, /<script(?![^>]*\bsrc=)|<style|\sstyle=|\son[a-z]+=/i);
      if (href !== '/')
        assert.match(page.text, new RegExp(`href="${href}"[^>]*aria-current="page"`));
      for (const [, asset] of page.text.matchAll(/(?:src|href)="(\/[^"]*\.(?:js|css|png|jpg))"/g))
        assert.equal((await web.call('GET', asset ?? '')).status, 200, asset);
    }
    for (const href of hrefs) assert.equal((await web.call('GET', href)).status, 200);
    for (const src of ['/styles.css', '/nav.js'])
      assert.equal((await web.call('GET', src)).status, 200);
    assert.equal((await web.call('GET', '/guide')).status, 404);
    assert.equal((await web.call('POST', '/guide/')).status, 403);
    assert.equal((await web.call('GET', '/.env')).status, 404);
    assert.equal((await web.call('GET', '/api/guide')).status, 404);
  } finally {
    await web.close();
  }
});

test('the SDP setup page is allowlisted, current and read-only', async () => {
  const web = await harness();
  try {
    const page = await web.call('GET', '/sdp/');
    assert.equal(page.status, 200);
    assert.match(String(page.headers['content-type']), /^text\/html/);
    assert.match(String(page.headers['content-security-policy']), /default-src 'none'/);
    assert.match(page.text, /href="\/sdp\/"[^>]*aria-current="page"/);
    assert.doesNotMatch(page.text, /<script(?![^>]*\bsrc=)|<style|\sstyle=|\son[a-z]+=/i);
    assert.ok(page.text.includes('npm run setup -- check'));
    assert.doesNotMatch(page.text, /sf_(?!paste)[A-Za-z0-9]{20,}/);
    for (const href of ['/', '/guide/', '/examples/approval-workspace/']) {
      const reply = await web.call('GET', href);
      assert.match(reply.text, /href="\/sdp\/"/);
    }
    assert.equal((await web.call('GET', '/sdp')).status, 404);
    assert.equal((await web.call('GET', '/sdp/index.html')).status, 404);
  } finally {
    await web.close();
  }
});
test('the QuickStart page and its editor bundle are allowlisted and read-only', async () => {
  const web = await harness();
  try {
    const page = await web.call('GET', '/guide/quickstart/');
    assert.equal(page.status, 200);
    assert.match(page.text, /href="\/guide\/quickstart\/"[^>]*aria-current="page"/);
    assert.doesNotMatch(page.text, /<script(?![^>]*\bsrc=)|<style|\sstyle=|\son[a-z]+=/i);
    const script = await web.call('GET', '/code-view.js');
    assert.equal(script.status, 200);
    assert.match(String(script.headers['content-type']), /^text\/javascript/);
    assert.match(String(script.headers['content-security-policy']), /script-src 'self'/);
    assert.match((await web.call('GET', '/guide/')).text, /href="\/guide\/quickstart\/"/);
    for (const old of ['/quickstart/', '/guide/quickstart/editor.js', '/guide/quickstart'])
      assert.equal((await web.call('GET', old)).status, 404);
    assert.equal((await web.call('GET', '/guide/quickstart/index.html')).status, 404);
    assert.equal((await web.call('GET', '/editor-src/quickstart-editor.js')).status, 404);
  } finally {
    await web.close();
  }
});
test('without SDP configuration the pages load and every payment API is unavailable', async () => {
  const web = await harness({ client: undefined, wallet: undefined });
  try {
    for (const page of ['/', '/guide/', '/examples/approval-workspace/'])
      assert.equal((await web.call('GET', page)).status, 200);
    assert.equal((await web.call('GET', '/api/state')).status, 503);
    assert.equal((await web.call('GET', '/api/transfers/demo-001')).status, 503);
    assert.equal((await web.post('/api/transfers/preview', send)).status, 503);
    assert.equal((await web.post('/api/ops/execute', { token: 'made-up' })).status, 503);
    assert.equal(
      (await web.call('GET', '/api/state', { headers: { Host: 'evil.example' } })).status,
      403,
    );
  } finally {
    await web.close();
  }
});
test('other hosts, origins and content types are refused', async () => {
  const web = await harness();
  try {
    const rebound = await web.call('GET', '/api/state', { headers: { Host: 'evil.example' } });
    assert.equal(rebound.status, 403);
    const endpoint = '/api/transfers/preview';
    const noOrigin = await web.call('POST', endpoint, {
      body: send,
      headers: { 'Content-Type': 'application/json' },
    });
    assert.equal(noOrigin.status, 403);
    assert.equal((await web.post(endpoint, send, { Origin: 'http://evil.example' })).status, 403);
    assert.equal((await web.post(endpoint, send, { 'Sec-Fetch-Site': 'cross-site' })).status, 403);
    assert.equal((await web.post(endpoint, send, { 'Content-Type': 'text/plain' })).status, 415);
    assert.equal((await web.call('DELETE', '/api/state')).status, 405);
    const huge = await web.call('POST', endpoint, {
      body: JSON.stringify({ filler: 'x'.repeat(10_000) }),
      headers: { Origin: `http://127.0.0.1:${web.port}`, 'Content-Type': 'application/json' },
    });
    assert.equal(huge.status, 413);
    assert.equal(web.sdp.calls.length, 0);
  } finally {
    await web.close();
  }
});

test('state shows the wallet and never the key', async () => {
  const web = await harness();
  try {
    const reply = await web.call('GET', '/api/state');
    assert.deepEqual(reply.json().wallet, { address: owner, usdc: '5.000000' });
    assert.equal(reply.json().network, 'devnet');
    assert.ok(!reply.text.includes(SECRET));
  } finally {
    await web.close();
  }
});

test('a preview sends nothing and issues one approval', async () => {
  const web = await harness();
  try {
    const reply = await web.post('/api/transfers/preview', send);
    assert.equal(reply.status, 200);
    assert.equal(reply.json().token, 'token-1');
    assert.deepEqual(reply.json().preview, {
      kind: 'transfer',
      reference: 'demo-001',
      destination: payee,
      amount: '0.100000',
      from: owner,
      available: '5.000000',
      ok: true,
      notes: [],
      repeat: null,
    });
    assert.equal(web.sdp.sends().length, 0);
    assert.deepEqual(await readdir(web.dir), []);
    const bad = await web.post('/api/transfers/preview', { ...send, destination: 'nope' });
    assert.equal(bad.status, 400);
    assert.match(bad.json().error, /^Recipient:/);
    assert.match(
      (await web.post('/api/transfers/preview', { ...send, amount: '1e3' })).json().error,
      /^Amount:/,
    );
    assert.match(
      (await web.post('/api/transfers/preview', { ...send, reference: '../x' })).json().error,
      /^Reference:/,
    );
  } finally {
    await web.close();
  }
});

test('approval sends the previewed payment once and records it first', async () => {
  const web = await harness();
  try {
    const { token } = (await web.post('/api/transfers/preview', send)).json();
    const reply = await web.post('/api/ops/execute', {
      token,
      destination: other,
      amount: '99',
      reference: 'swapped',
    });
    assert.equal(reply.status, 200);
    assert.equal(reply.json().reference, 'demo-001');
    assert.equal(web.sdp.sends().length, 1);
    assert.deepEqual(web.sdp.sends()[0], {
      route: 'POST /v1/payments/transfers/execute',
      body: {
        sourceCustodyWalletId: 'cwlt_1',
        destination: payee,
        token: USDC_MINT,
        amount: '0.100000',
        memo: 'demo-001',
      },
      key: operationKey('transfer', 'cwlt_1', 'demo-001'),
    });
    const record = await web.intents.read('transfer', 'demo-001');
    assert.equal(record?.status, 'accepted');
    assert.equal(record?.result?.signature, sig);
    const again = await web.post('/api/ops/execute', { token });
    assert.equal(again.status, 400);
    assert.match(again.json().error, /expired or was already used/);
    assert.equal(web.sdp.sends().length, 1);
    assert.equal((await web.post('/api/ops/execute', { token: 'made-up' })).status, 400);
  } finally {
    await web.close();
  }
});

test('an approval expires', async () => {
  let clock = 1_000_000;
  const web = await harness({ now: () => clock });
  try {
    const { token } = (await web.post('/api/transfers/preview', send)).json();
    clock += 6 * 60_000;
    assert.equal((await web.post('/api/ops/execute', { token })).status, 400);
    assert.equal(web.sdp.sends().length, 0);
  } finally {
    await web.close();
  }
});

test('a reference cannot be reused for a different payment', async () => {
  const web = await harness();
  try {
    const { token } = (await web.post('/api/transfers/preview', send)).json();
    await web.post('/api/ops/execute', { token });
    const clash = await web.post('/api/transfers/preview', { ...send, amount: '0.20' });
    assert.equal(clash.status, 409);
    assert.match(clash.json().error, /different terms/);
    const repeat = await web.post('/api/transfers/preview', send);
    assert.equal(repeat.json().preview.repeat, 'accepted');
  } finally {
    await web.close();
  }
});

test('a retry after a crash repeats the original operation key', async () => {
  const web = await harness();
  try {
    const at = '2026-12-01T10:00:00.000Z';
    const input = { reference: 'demo-001', destination: payee, amount: '0.100000' };
    await web.intents.write({
      schema: 1,
      kind: 'transfer',
      reference: 'demo-001',
      inputHash: hashInput(input),
      input,
      status: 'submitted',
      providerId: null,
      result: null,
      failure: null,
      createdAt: at,
      updatedAt: at,
    });
    const { token } = (await web.post('/api/transfers/preview', send)).json();
    assert.equal((await web.post('/api/ops/execute', { token })).status, 200);
    assert.equal(web.sdp.sends()[0]?.key, operationKey('transfer', 'cwlt_1', 'demo-001'));
    assert.equal((await web.intents.read('transfer', 'demo-001'))?.createdAt, at);
  } finally {
    await web.close();
  }
});

test('a failed send keeps the reference and says the outcome is unknown', async () => {
  const web = await harness();
  try {
    web.sdp.failNextSend(
      new ApiError('403 INSUFFICIENT_PERMISSIONS', 403, true, {
        code: 'INSUFFICIENT_PERMISSIONS',
        action: 'transfers.execute',
      }),
    );
    const { token } = (await web.post('/api/transfers/preview', send)).json();
    const reply = await web.post('/api/ops/execute', { token });
    assert.equal(reply.status, 502);
    assert.equal(reply.json().outcomeUnknown, true);
    assert.match(reply.json().advice, /"execute" for "transfers"/);
    const record = await web.intents.read('transfer', 'demo-001');
    assert.equal(record?.status, 'unknown');
    assert.match(record?.failure ?? '', /INSUFFICIENT_PERMISSIONS/);
    const state = (await web.call('GET', '/api/state')).json();
    assert.equal(state.operations[0].progress, 'unknown');
    assert.ok(!JSON.stringify(state).includes(SECRET));

    web.sdp.failNextSend(new Error('Transfer response differs from request'));
    const second = (await web.post('/api/transfers/preview', send)).json();
    const mismatch = await web.post('/api/ops/execute', { token: second.token });
    assert.equal(mismatch.status, 502);
    assert.equal(mismatch.json().outcomeUnknown, true);
  } finally {
    await web.close();
  }
});

test('the policy can refuse a payment before any approval exists', async () => {
  const web = await harness({}, '50000');
  try {
    const reply = await web.post('/api/transfers/preview', send);
    assert.equal(reply.status, 200);
    assert.equal(reply.json().token, undefined);
    assert.equal(reply.json().preview.ok, false);
    assert.match(reply.json().preview.notes[0], /enough test USDC/);
    const self = await web.post('/api/transfers/preview', { ...send, destination: owner });
    assert.match(self.json().preview.notes.join(' '), /this wallet/);
  } finally {
    await web.close();
  }
});

test('checking a payment updates its record and reports chain evidence', async () => {
  const web = await harness();
  try {
    const { token } = (await web.post('/api/transfers/preview', send)).json();
    await web.post('/api/ops/execute', { token });
    web.sdp.settle();
    const reply = await web.call('GET', '/api/transfers/demo-001');
    assert.equal(reply.status, 200);
    assert.equal(reply.json().progress, 'done');
    assert.match(reply.json().explorer, /explorer\.solana\.com\/tx\//);
    assert.equal(reply.json().evidence.status, 'not-finalized-or-unavailable');
    assert.equal(
      (await web.intents.read('transfer', 'demo-001'))?.result?.transferStatus,
      'confirmed',
    );
    assert.equal((await web.call('GET', '/api/transfers/missing')).status, 404);
  } finally {
    await web.close();
  }
});

test('the intent store round-trips and refuses unsafe or damaged entries', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'alfrd-intents-'));
  try {
    const store = createIntentStore(dir);
    const at = '2026-12-01T10:00:00.000Z';
    const entry = {
      schema: 1 as const,
      kind: 'transfer' as const,
      reference: 'Demo_1',
      inputHash: 'abc',
      input: { destination: payee, amount: '1.000000' },
      status: 'submitted' as const,
      providerId: null,
      result: null,
      failure: null,
      createdAt: at,
      updatedAt: at,
    };
    await store.write(entry);
    await store.write({ ...entry, reference: 'later', updatedAt: '2026-12-01T11:00:00.000Z' });
    assert.deepEqual(await store.read('transfer', 'demo_1'), entry);
    assert.deepEqual(
      (await store.list(10)).map((o) => o.reference),
      ['later', 'Demo_1'],
    );
    assert.deepEqual((await store.list(1)).length, 1);
    assert.equal(await store.read('transfer', 'absent'), null);
    await assert.rejects(store.read('transfer', '../escape'), /Invalid resource/);
    await assert.rejects(store.write({ ...entry, reference: 'a/b' }), /Invalid resource/);
    await writeFile(join(dir, 'intent-transfer-broken.json'), '{ not json');
    await assert.rejects(store.read('transfer', 'broken'));
    assert.equal((await store.list(10)).length, 2);
    assert.ok((await readdir(dir)).every((name) => !name.endsWith('.tmp')));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('readiness is served without payments configured and other API routes stay closed', async () => {
  const h = await harness({ client: undefined, wallet: undefined });
  try {
    const ready = await h.call('GET', '/api/readiness');
    assert.equal(ready.status, 200);
    assert.equal(ready.json().state, 'configuration_missing');
    assert.equal((await h.call('GET', '/api/state')).status, 503);
  } finally {
    await h.close();
  }
});

test('readiness never sends and keeps the key out of the response', async () => {
  const h = await harness();
  try {
    const ready = await h.call('GET', '/api/readiness');
    assert.equal(ready.json().state, 'ready');
    assert.equal(h.sdp.sends().length, 0);
    assert.ok(!ready.text.includes(SECRET));
    assert.equal((await h.call('POST', '/api/readiness')).status, 403);
  } finally {
    await h.close();
  }
});

test('the new example pages and their scripts are served, and their API closes without SDP', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'alfrd-ex-'));
  const web = await harness({
    client: undefined,
    wallet: undefined,
    intents: createIntentStore(dir),
    evidence: createEvidenceStore(dir),
  });
  try {
    for (const path of [
      '/examples/payouts/',
      '/examples/payouts/page.js',
      '/examples/programmable-payments/',
      '/examples/programmable-payments/page.js',
      '/examples/agentic-payments/',
      '/examples/agentic-payments/page.js',
      '/lib.js',
      '/code-view.js',
      '/code/excerpts.json',
    ])
      assert.equal((await web.call('GET', path)).status, 200, path);
    assert.equal((await web.post('/api/payouts/preview', {})).status, 503);
    assert.equal((await web.post('/api/ops/execute', { token: 'x' })).status, 503);
    assert.equal((await web.call('GET', '/api/intents')).status, 503);
    assert.equal((await web.call('GET', '/api/evidence')).status, 503);
    const bad = await web.post('/api/evidence/import', { description: 'x', amount: 'lots' });
    assert.equal(bad.status, 400);
    const good = await web.post('/api/evidence/import', {
      description: 'Search call',
      amount: '0.01',
      observedAt: '2026-12-03T10:00:00.000Z',
    });
    assert.equal(good.status, 200);
    assert.equal(good.json().imported.verified, false);
    const listed = await web.call('GET', '/api/imported-evidence');
    assert.equal(listed.json().imported.length, 1);
    const forged = await web.call('POST', '/api/evidence/import', {
      body: {},
      headers: { Origin: 'http://evil.example', 'Content-Type': 'application/json' },
    });
    assert.equal(forged.status, 403);
  } finally {
    await web.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('the evidence export lists intent records without secrets', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'alfrd-ev-'));
  const store = createIntentStore(dir);
  const web = await harness({ intents: store, evidence: createEvidenceStore(dir) });
  try {
    await store.write({
      schema: 1,
      kind: 'invoice',
      reference: 'inv-1',
      inputHash: 'abc',
      input: {},
      status: 'accepted',
      providerId: 'inv_1',
      result: { invoiceStatus: 'awaiting_payment' },
      failure: null,
      createdAt: '2026-12-03T10:00:00.000Z',
      updatedAt: '2026-12-03T10:00:00.000Z',
    });
    const out = await web.call('GET', '/api/evidence');
    assert.equal(out.status, 200);
    assert.equal(out.json().wallet, owner);
    assert.equal(out.json().operations[0].verification, 'provider-reported');
    assert.ok(!out.text.includes(SECRET));
    assert.doesNotMatch(out.text, /Bearer|publicToken/);
    const intents = await web.call('GET', '/api/intents');
    assert.equal(intents.json().intents[0].reference, 'inv-1');
  } finally {
    await web.close();
    await rm(dir, { recursive: true, force: true });
  }
});
