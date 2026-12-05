import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { createClient } from '../../src/payments/client.ts';
import { id, formatUnits } from '../../src/payments/values.ts';
import { balance, getWallet, type Wallet } from '../../src/payments/wallets.ts';
import { createHandler } from '../alfrd-kit/handler.ts';
import { createEvidenceStore } from '../alfrd-kit/evidence.ts';
import { createIntentStore } from '../alfrd-kit/intents.ts';
import { openBrowser } from '../alfrd-kit/launch.ts';
import { createApp } from './app.ts';
import { createDataStore } from './data.ts';
import { createDisputeStore } from './disputes.ts';
import { createLiveBackend } from './live.ts';
import { createMockBackend } from './mock.ts';
import type { TipsBackend } from './tips.ts';

// Reads .env, builds the TipSplit app (app.ts) and hands every request it does not own to the
// unchanged kit handler. Nothing here prints a key or a .env value.

const MOCK = process.env.TIPSPLIT_MOCK !== '0';
const PORT = Number(process.env.WEB_PORT ?? 8787);
const root = new URL('../../', import.meta.url);
const runs = fileURLToPath(new URL('runs/', root));
const dir = runs + 'tipsplit';

const data = await createDataStore(new URL('data/tipsplit.json', root), dir);
const apiKey = (process.env.SDP_API_KEY ?? '').trim();
const walletId = (process.env.SDP_WALLET_ID ?? '').trim();
const projectId = (process.env.SDP_PROJECT_ID ?? '').trim() || undefined;
const client = apiKey ? createClient(apiKey) : undefined;
let wallet: Wallet | undefined;
if (client && walletId) wallet = await getWallet(client, id(walletId)).catch(() => undefined);

const backend: TipsBackend & { reset?: () => Promise<void> } = MOCK
  ? createMockBackend({ seed: data.seed, dir, failName: process.env.TIPSPLIT_MOCK_FAIL })
  : createLiveBackend({ seed: data.seed, client, wallet, projectId, dir });

const kit = createHandler({
  ...(client ? { client } : {}),
  ...(wallet ? { wallet } : {}),
  setup: { hasApiKey: apiKey !== '', hasProjectId: true, walletId: walletId || null },
  projectId,
  intents: createIntentStore(runs),
  evidence: createEvidenceStore(runs),
  publicDir: new URL('examples/alfrd-kit/public/', root),
});

const app = createApp({
  port: PORT,
  data,
  disputes: createDisputeStore(dir),
  backend,
  toolKey: (process.env.TIPSPLIT_TOOL_KEY ?? '').trim(),
  agentId: (process.env.TIPSPLIT_AGENT_ID ?? '').trim(),
  pages: new URL('templates/tipsplit/', root),
  log: (line) => console.log(new Date().toISOString().slice(11, 19), line),
  ...(client && wallet
    ? {
        wallet: async () => ({
          address: wallet.address,
          usdc: formatUnits(await balance(client, wallet)),
        }),
      }
    : {}),
});

const server = createServer((req, res) => void app(req, res, kit));
await new Promise<void>((resolve, reject) => {
  server.once('error', reject);
  server.listen(PORT, '127.0.0.1', resolve);
});
const url = `http://localhost:${PORT}/template/tipsplit/`;
console.log(`TipSplit ${MOCK ? '(MOCK payouts, no money moves)' : '(live devnet payouts)'}`);
console.log(`Manager: ${url}`);
console.log(`Staff:   ${url}staff.html`);
console.log(`Setup:   ${url}setup.html`);
const toolKeySet = (process.env.TIPSPLIT_TOOL_KEY ?? '').trim() !== '';
console.log(`Tunnel tool routes ${toolKeySet ? 'enabled' : 'disabled (set TIPSPLIT_TOOL_KEY)'}.`);
if (process.env.ALFRD_NO_BROWSER !== '1' && !process.argv.includes('--no-browser'))
  openBrowser(url);
