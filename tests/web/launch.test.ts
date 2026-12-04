import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { browserCommand, launchPath } from '../../examples/stablecoin-ops-desk/launch.ts';

test('participant commands map to one allowlisted local page', () => {
  assert.equal(launchPath([]), null);
  assert.equal(launchPath(['guide']), '/guide/');
  assert.equal(launchPath(['payouts']), '/template/payouts/');
  assert.equal(launchPath(['payments']), '/template/invoices/');
  assert.equal(launchPath(['agents']), '/template/agentic/');
  assert.throws(() => launchPath(['unknown']), /guide, payouts, payments or agents/);
  assert.throws(() => launchPath(['guide', 'extra']), /one launch target/);
});

test('participant launch scripts keep the payout CLI and agent sandbox separate', async () => {
  const pkg = JSON.parse(
    await readFile(new URL('../../package.json', import.meta.url), 'utf8'),
  ) as {
    scripts: Record<string, string>;
  };
  for (const name of ['guide', 'payouts', 'payments', 'agents'])
    assert.match(pkg.scripts[name] ?? '', new RegExp(`server\\.ts ${name}$`));
  assert.match(pkg.scripts['payouts:cli'] ?? '', /tools\/cli\/payouts\.ts$/);
  assert.match(pkg.scripts.agentic ?? '', /integrations\/pay-sh\/agentic\.ts$/);
});

test('browser launch uses a shell only for the fixed Windows start command', () => {
  const url = 'http://localhost:8787/guide/';
  assert.deepEqual(browserCommand(url, 'darwin'), { file: 'open', args: [url] });
  assert.deepEqual(browserCommand(url, 'linux'), { file: 'xdg-open', args: [url] });
  const windows = browserCommand(url, 'win32');
  assert.deepEqual(windows.args, ['/d', '/s', '/c', 'start', '', url]);
});
