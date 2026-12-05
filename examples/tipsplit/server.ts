import { randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { fileURLToPath } from 'node:url';
import { createClient } from '../../src/payments/client.ts';
import { getWallet, type Wallet } from '../../src/payments/wallets.ts';
import { id } from '../../src/payments/values.ts';
import { createHandler } from '../alfrd-kit/handler.ts';
import { createEvidenceStore } from '../alfrd-kit/evidence.ts';
import { createIntentStore } from '../alfrd-kit/intents.ts';
import { openBrowser } from '../alfrd-kit/launch.ts';
import { createMockBackend } from './mock.ts';
import { createLiveBackend } from './live.ts';
import {
  checkWeek,
  compareWeeks,
  findStaff,
  getPayout,
  loadSeed,
  TipsError,
  weekSplit,
  type TipsBackend,
} from './tips.ts';

// TipSplit server: serves templates/tipsplit/, the /api/tips/* payout contract, the ElevenLabs
// tool routes and disputes, then hands every other request to the unchanged kit handler.
// Tunnel callers (n8n, ElevenLabs) reach only /api/tips/* and /api/voice/*, and only with
// the X-TipSplit-Key header matching TIPSPLIT_TOOL_KEY. Keys never leave this process.

const MOCK = process.env.TIPSPLIT_MOCK !== '0';
const TOOL_KEY = (process.env.TIPSPLIT_TOOL_KEY ?? '').trim();
const AGENT_ID = (process.env.TIPSPLIT_AGENT_ID ?? '').trim();
const PORT = Number(process.env.WEB_PORT ?? 8787);
const MAX_BODY = 8192;
const root = new URL('../../', import.meta.url);
const runs = fileURLToPath(new URL('runs/', root));
const dir = runs + 'tipsplit';
const pages = new URL('templates/tipsplit/', root);
const PAGE_TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
};
const PAGE_FILES = new Set([
  'index.html',
  'staff.html',
  'manager.js',
  'staff.js',
  'common.js',
  'styles.css',
]);
const BASE_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
};
const STRICT_CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
// The staff page embeds the ElevenLabs voice widget, which loads its own script and audio.
const STAFF_CSP =
  "default-src 'self'; script-src 'self' https://unpkg.com https://elevenlabs.io; style-src 'self' 'unsafe-inline'; connect-src 'self' https://*.elevenlabs.io wss://*.elevenlabs.io https://elevenlabs.io https://*.livekit.cloud wss://*.livekit.cloud; img-src 'self' data: https:; media-src 'self' blob: data: https:; worker-src 'self' blob:; frame-src https://*.elevenlabs.io; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

const seed = await loadSeed(new URL('data/tipsplit.json', root));

const apiKey = (process.env.SDP_API_KEY ?? '').trim();
const walletId = (process.env.SDP_WALLET_ID ?? '').trim();
const client = apiKey ? createClient(apiKey) : undefined;
let wallet: Wallet | undefined;
if (client && walletId) wallet = await getWallet(client, id(walletId)).catch(() => undefined);

const backend: TipsBackend & { reset?: () => Promise<void> } = MOCK
  ? createMockBackend({ seed, dir, failName: process.env.TIPSPLIT_MOCK_FAIL })
  : createLiveBackend({
      seed,
      client,
      wallet,
      projectId: (process.env.SDP_PROJECT_ID ?? '').trim() || undefined,
      dir,
    });

const kit = createHandler({
  ...(client ? { client } : {}),
  ...(wallet ? { wallet } : {}),
  setup: { hasApiKey: apiKey !== '', hasProjectId: true, walletId: walletId || null },
  projectId: (process.env.SDP_PROJECT_ID ?? '').trim() || undefined,
  intents: createIntentStore(runs),
  evidence: createEvidenceStore(runs),
  publicDir: new URL('examples/alfrd-kit/public/', root),
});

function json(res: ServerResponse, status: number, body: unknown) {
  const bytes = Buffer.from(JSON.stringify(body));
  res.writeHead(status, {
    ...BASE_HEADERS,
    'Content-Security-Policy': STRICT_CSP,
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': bytes.length,
  });
  res.end(bytes);
}

function hasToolKey(req: IncomingMessage) {
  const given = Buffer.from(String(req.headers['x-tipsplit-key'] ?? ''));
  const want = Buffer.from(TOOL_KEY);
  return TOOL_KEY !== '' && given.length === want.length && timingSafeEqual(given, want);
}

async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  if (req.headers['content-type']?.split(';')[0]?.trim() !== 'application/json')
    throw new TipsError(415, 'Send JSON');
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY) throw new TipsError(413, 'Request too large');
    chunks.push(chunk);
  }
  try {
    const body: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new Error();
    return body as Record<string, unknown>;
  } catch {
    throw new TipsError(400, 'Send a JSON object');
  }
}

interface Dispute {
  id: string;
  name: string;
  week: string;
  claimedHours: string;
  recordedHours: string;
  reason: string;
  createdAt: string;
  status: 'open';
}
const disputeFile = dir + '/disputes.json';
async function disputes(): Promise<Dispute[]> {
  try {
    return JSON.parse(await readFile(disputeFile, 'utf8')) as Dispute[];
  } catch {
    return [];
  }
}
async function raiseDispute(body: Record<string, unknown>) {
  const person = findStaff(seed, body.name);
  const week = checkWeek(seed, body.week);
  const claimed = Number(body.claimed_hours);
  if (!Number.isFinite(claimed) || claimed < 0 || claimed > 100)
    throw new TipsError(400, 'Claimed hours must be a number from 0 to 100');
  const reason = String(body.reason ?? '')
    .trim()
    .slice(0, 500);
  const split = weekSplit(seed, week);
  const recorded = split.recipients.find((r) => r.name === person.name)?.hours ?? '0';
  const entry: Dispute = {
    id: 'dsp-' + randomBytes(3).toString('hex'),
    name: person.name,
    week,
    claimedHours: String(claimed),
    recordedHours: recorded,
    reason: reason || 'No reason given',
    createdAt: new Date().toISOString(),
    status: 'open',
  };
  const all = await disputes();
  all.push(entry);
  await mkdir(dir, { recursive: true });
  await writeFile(disputeFile, JSON.stringify(all, null, 2));
  return {
    logged: true,
    dispute: entry,
    message: `Dispute ${entry.id} logged for the manager: ${person.name}, ${week}, claimed ${entry.claimedHours} hours against ${recorded} on the rota. No money has moved.`,
  };
}

async function overview() {
  const weeks = await Promise.all(
    seed.weeks.map(async (week) => {
      const split = weekSplit(seed, week);
      return {
        week,
        reference: split.reference,
        total: split.total,
        source: split.tips.source,
        recipients: split.recipients,
        batch: await backend.status(week),
      };
    }),
  );
  return { mock: backend.mock, siteName: seed.siteName, weeks, disputes: await disputes() };
}

async function route(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const path = (req.url ?? '/').split('?')[0] ?? '/';
  const host = req.headers.host;
  const local = host === `localhost:${PORT}` || host === `127.0.0.1:${PORT}`;
  const toolRoute = path.startsWith('/api/tips/') || path.startsWith('/api/voice/');
  if (!local) {
    if (!toolRoute || !hasToolKey(req)) throw new TipsError(403, 'Forbidden');
  } else if (req.method === 'POST' && !hasToolKey(req)) {
    const site = req.headers['sec-fetch-site'];
    if (req.headers.origin !== `http://${host}` || (site !== undefined && site !== 'same-origin'))
      throw new TipsError(403, 'Unexpected origin');
  }

  if (req.method === 'GET' && path.startsWith('/template/tipsplit/')) {
    const name = path.slice('/template/tipsplit/'.length) || 'index.html';
    if (!PAGE_FILES.has(name)) throw new TipsError(404, 'Not found');
    const bytes = await readFile(new URL(name, pages));
    res.writeHead(200, {
      ...BASE_HEADERS,
      'Content-Security-Policy': name === 'staff.html' ? STAFF_CSP : STRICT_CSP,
      'Content-Type': PAGE_TYPES[name.split('.').pop() ?? ''] ?? 'text/plain',
      'Content-Length': bytes.length,
    });
    res.end(bytes);
    return true;
  }
  if (req.method === 'GET' && path === '/api/tipsplit/config') {
    json(res, 200, {
      mock: backend.mock,
      siteName: seed.siteName,
      weeks: seed.weeks,
      staff: seed.staff.map((s) => ({ name: s.name, role: s.role })),
      agentId: AGENT_ID || null,
    });
    return true;
  }
  if (req.method === 'GET' && path === '/api/tipsplit/overview') {
    json(res, 200, await overview());
    return true;
  }
  if (req.method === 'POST' && path === '/api/tipsplit/mock/reset') {
    if (!backend.mock || !backend.reset) throw new TipsError(404, 'Not found');
    await backend.reset();
    json(res, 200, { reset: true });
    return true;
  }
  if (req.method === 'POST' && path === '/api/tips/preview') {
    json(res, 200, await backend.preview(String((await readBody(req)).week ?? '')));
    return true;
  }
  if (req.method === 'POST' && path === '/api/tips/execute') {
    json(res, 200, await backend.execute(String((await readBody(req)).previewToken ?? '')));
    return true;
  }
  const weekMatch = /^\/api\/tips\/(\d{4}-W\d{2})$/.exec(path);
  if (req.method === 'GET' && weekMatch) {
    const batch = await backend.status(weekMatch[1] ?? '');
    if (!batch) json(res, 404, { error: 'Not paid yet', week: weekMatch[1], mock: backend.mock });
    else json(res, 200, batch);
    return true;
  }
  if (req.method === 'POST' && path.startsWith('/api/voice/')) {
    const body = await readBody(req);
    const tool = path.slice('/api/voice/'.length);
    if (tool === 'get_payout') json(res, 200, await getPayout(seed, backend, body.name, body.week));
    else if (tool === 'compare_weeks')
      json(res, 200, await compareWeeks(seed, backend, body.name, body.week_a, body.week_b));
    else if (tool === 'raise_dispute') json(res, 200, await raiseDispute(body));
    else throw new TipsError(404, 'Unknown tool');
    return true;
  }
  return false;
}

const server = createServer((req, res) => {
  route(req, res)
    .then((handled) => (handled ? undefined : kit(req, res)))
    .catch((e: unknown) => {
      res.setHeader('Connection', 'close');
      if (e instanceof TipsError) return json(res, e.status, { error: e.message });
      const outcomeUnknown = (e as { outcomeUnknown?: unknown })?.outcomeUnknown === true;
      json(res, outcomeUnknown ? 502 : 400, {
        error: e instanceof Error ? e.message : 'Unexpected error',
        outcomeUnknown,
      });
    });
});
await new Promise<void>((resolve, reject) => {
  server.once('error', reject);
  server.listen(PORT, '127.0.0.1', resolve);
});
const url = `http://localhost:${PORT}/template/tipsplit/`;
console.log(`TipSplit ${MOCK ? '(MOCK payouts, no money moves)' : '(live devnet payouts)'}`);
console.log(`Manager: ${url}`);
console.log(`Staff:   ${url}staff.html`);
console.log(`Tunnel tool routes ${TOOL_KEY ? 'enabled' : 'disabled (set TIPSPLIT_TOOL_KEY)'}.`);
if (process.env.ALFRD_NO_BROWSER !== '1' && !process.argv.includes('--no-browser'))
  openBrowser(url);
