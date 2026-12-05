import { timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { type IncomingMessage, type ServerResponse } from 'node:http';
import type { DataStore } from './data.ts';
import type { DisputeStore } from './disputes.ts';
import {
  checkWeek,
  compareWeeks,
  findStaff,
  getPayout,
  TipsError,
  weekSplit,
  type TipsBackend,
} from './tips.ts';

// TipSplit routes. Pages and management routes answer only on localhost. Tunnel callers
// (n8n, ElevenLabs) reach /api/tips/*, /api/voice/* and POST /api/tipsplit/weeks, and only
// with the X-TipSplit-Key header matching the configured key. Keys never leave this process.

export interface AppDeps {
  port: number;
  data: DataStore;
  disputes: DisputeStore;
  backend: TipsBackend & { reset?: () => Promise<void> };
  toolKey: string;
  agentId: string;
  pages: URL;
  wallet?: () => Promise<{ address: string; usdc: string | null } | null>;
  log?: (line: string) => void;
}

const MAX_BODY = 16_384;
const PAGE_TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
};
const PAGE_FILES = new Set([
  'index.html',
  'staff.html',
  'setup.html',
  'home.html',
  'home.css',
  'manager.js',
  'staff.js',
  'setup.js',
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
  "default-src 'self'; script-src 'self' https://unpkg.com https://elevenlabs.io https://cdn.jsdelivr.net blob: data:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; connect-src 'self' https://*.elevenlabs.io wss://*.elevenlabs.io https://elevenlabs.io https://*.livekit.cloud wss://*.livekit.cloud https://cdn.jsdelivr.net blob: data:; img-src 'self' data: https:; media-src 'self' blob: data: https:; worker-src 'self' blob: data:; frame-src https://*.elevenlabs.io; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

function send(res: ServerResponse, status: number, type: string, bytes: Buffer, csp = STRICT_CSP) {
  res.writeHead(status, {
    ...BASE_HEADERS,
    'Content-Security-Policy': csp,
    'Content-Type': type,
    'Content-Length': bytes.length,
  });
  res.end(bytes);
}
const json = (res: ServerResponse, status: number, body: unknown) =>
  send(res, status, 'application/json; charset=utf-8', Buffer.from(JSON.stringify(body)));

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

// Spreadsheet apps run cells that start with these characters as formulas.
function csvCell(value: unknown): string {
  let s = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

export function createApp(deps: AppDeps) {
  const { data, disputes, backend, port } = deps;
  const seed = () => data.seed;
  const locked = async (week: string) =>
    seed().weeks.includes(week) && (await backend.status(week)) !== null;

  function hasToolKey(req: IncomingMessage) {
    const given = Buffer.from(String(req.headers['x-tipsplit-key'] ?? ''));
    const want = Buffer.from(deps.toolKey);
    return deps.toolKey !== '' && given.length === want.length && timingSafeEqual(given, want);
  }

  async function weekView(week: string) {
    const split = weekSplit(seed(), week);
    const batch = await backend.status(week);
    return {
      week,
      reference: split.reference,
      total: split.total,
      payableTotal: split.payableTotal,
      heldTotal: split.heldTotal,
      source: split.tips.source,
      covers: split.tips.covers,
      recipients: split.recipients,
      batch,
      locked: batch !== null,
    };
  }

  async function overview() {
    const weeks = [];
    for (const week of seed().weeks) weeks.push(await weekView(week));
    return {
      mock: backend.mock,
      siteName: seed().siteName,
      staff: seed().staff,
      weeks,
      disputes: await disputes.list(),
    };
  }

  async function records(week: string | null) {
    const header = [
      'week',
      'reference',
      'tip_pool_usdc',
      'source',
      'name',
      'role',
      'hours',
      'role_points',
      'share_percent',
      'amount_usdc',
      'status',
      'hold_reason',
      'signature',
      'explorer',
      'batch_id',
      'paid_at',
      'rota_note',
    ];
    const rows: unknown[][] = [];
    const weeks = week ? [checkWeek(seed(), week)] : seed().weeks;
    for (const w of weeks) {
      const v = await weekView(w);
      for (const r of v.recipients) {
        const paid = v.batch?.recipients.find((p) => p.name === r.name);
        rows.push([
          v.week,
          v.reference,
          v.total,
          v.source,
          r.name,
          r.role,
          r.hours,
          r.points,
          r.percent,
          r.amount,
          paid?.status ?? (r.status === 'held' ? 'held' : v.batch ? 'not_in_batch' : 'not_paid'),
          r.holdReason ?? '',
          paid?.signature ?? '',
          paid?.explorer ?? '',
          v.batch?.batchId ?? '',
          v.batch?.createdAt ?? '',
          r.note,
        ]);
      }
    }
    return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
  }

  async function raiseDispute(body: Record<string, unknown>) {
    const person = findStaff(seed(), body.name);
    const week = checkWeek(seed(), body.week);
    const claimed = Number(body.claimed_hours);
    if (!Number.isFinite(claimed) || claimed < 0 || claimed > 100)
      throw new TipsError(400, 'Claimed hours must be a number from 0 to 100');
    const recorded =
      weekSplit(seed(), week).recipients.find((r) => r.name === person.name)?.hours ?? '0';
    const dispute = await disputes.add({
      name: person.name,
      week,
      claimedHours: String(claimed),
      recordedHours: recorded,
      reason:
        String(body.reason ?? '')
          .replace(/[\u0000-\u001f\u007f]+/g, ' ')
          .trim()
          .slice(0, 500) || 'No reason given',
    });
    return {
      logged: true,
      dispute,
      message: `Dispute ${dispute.id} logged for the manager: ${person.name}, ${week}, claimed ${dispute.claimedHours} hours against ${recorded} on the rota. No money has moved.`,
    };
  }

  async function withDisputes<T extends { name: string; week?: string }>(result: T) {
    const mine = (await disputes.list()).filter((d) => d.name === result.name);
    return { ...result, disputes: mine };
  }

  async function route(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const [path = '/', query = ''] = (req.url ?? '/').split('?');
    const host = req.headers.host;
    const local = host === `localhost:${port}` || host === `127.0.0.1:${port}`;
    const tunnelRoute =
      path.startsWith('/api/tips/') ||
      path.startsWith('/api/voice/') ||
      (req.method === 'POST' && path === '/api/tipsplit/weeks');
    if (!local) {
      if (!tunnelRoute || !hasToolKey(req)) throw new TipsError(403, 'Forbidden');
    } else if (req.method === 'POST' && !hasToolKey(req)) {
      const site = req.headers['sec-fetch-site'];
      if (req.headers.origin !== `http://${host}` || (site !== undefined && site !== 'same-origin'))
        throw new TipsError(403, 'Unexpected origin');
    }

    if (req.method === 'GET' && path.startsWith('/template/tipsplit/')) {
      const name = path.slice('/template/tipsplit/'.length) || 'index.html';
      if (!PAGE_FILES.has(name)) throw new TipsError(404, 'Not found');
      const bytes = await readFile(new URL(name, deps.pages));
      send(
        res,
        200,
        PAGE_TYPES[name.split('.').pop() ?? ''] ?? 'text/plain',
        bytes,
        name === 'staff.html' ? STAFF_CSP : STRICT_CSP,
      );
      return true;
    }
    if (req.method === 'GET' && path === '/api/tipsplit/config') {
      json(res, 200, {
        mock: backend.mock,
        siteName: seed().siteName,
        weeks: seed().weeks,
        staff: seed().staff.map((s) => ({ name: s.name, role: s.role })),
        agentId: deps.agentId || null,
        wallet: deps.wallet ? await deps.wallet().catch(() => null) : null,
      });
      return true;
    }
    if (req.method === 'GET' && path === '/api/tipsplit/overview') {
      json(res, 200, await overview());
      return true;
    }
    if (req.method === 'GET' && path === '/api/tipsplit/records.csv') {
      const week = new URLSearchParams(query).get('week');
      const bytes = Buffer.from(await records(week));
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="tipsplit-records-${week ?? 'all'}.csv"`,
      );
      send(res, 200, 'text/csv; charset=utf-8', bytes);
      return true;
    }
    if (req.method === 'POST' && path === '/api/tipsplit/weeks') {
      const body = await readBody(req);
      await data.upsertWeek(body, locked);
      json(res, 200, await weekView(String(body.week).trim()));
      return true;
    }
    if (req.method === 'POST' && path === '/api/tipsplit/staff') {
      await data.setStaff((await readBody(req)).staff, locked);
      json(res, 200, { staff: seed().staff });
      return true;
    }
    const disputeMatch = /^\/api\/tipsplit\/disputes\/(dsp-[a-f0-9]{6})$/.exec(path);
    if (req.method === 'POST' && disputeMatch) {
      const body = await readBody(req);
      const all = await disputes.list();
      const open = all.find((d) => d.id === disputeMatch[1]);
      if (!open) throw new TipsError(404, 'No such dispute');
      let note = typeof body.note === 'string' ? body.note : '';
      if (body.decision === 'accepted' && open.status === 'open') {
        if (await locked(open.week))
          note =
            (note ? note + ' ' : '') + 'Week already paid: settle the difference in a later pool.';
        else {
          await data.correctHours(open.week, open.name, open.claimedHours);
          note = (note ? note + ' ' : '') + `Rota corrected to ${open.claimedHours} hours.`;
        }
      }
      json(res, 200, await disputes.resolve(open.id, body.decision, note));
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
      if (tool === 'get_payout')
        json(res, 200, await withDisputes(await getPayout(seed(), backend, body.name, body.week)));
      else if (tool === 'compare_weeks')
        json(
          res,
          200,
          await withDisputes(
            await compareWeeks(seed(), backend, body.name, body.week_a, body.week_b),
          ),
        );
      else if (tool === 'raise_dispute') json(res, 200, await raiseDispute(body));
      else throw new TipsError(404, 'Unknown tool');
      return true;
    }
    return false;
  }

  return async (
    req: IncomingMessage,
    res: ServerResponse,
    next: (req: IncomingMessage, res: ServerResponse) => unknown,
  ) => {
    const path = (req.url ?? '/').split('?')[0] ?? '/';
    if (path.startsWith('/api/') && deps.log) {
      const caller = req.headers.host?.startsWith('localhost') ? 'local' : 'tunnel';
      res.once('finish', () => deps.log!(`${req.method} ${path} ${res.statusCode} ${caller}`));
    }
    try {
      if (!(await route(req, res))) await next(req, res);
    } catch (e) {
      res.setHeader('Connection', 'close');
      if (e instanceof TipsError) return json(res, e.status, { error: e.message });
      const outcomeUnknown = (e as { outcomeUnknown?: unknown })?.outcomeUnknown === true;
      json(res, outcomeUnknown ? 502 : 400, {
        error: e instanceof Error ? e.message : 'Unexpected error',
        outcomeUnknown,
      });
    }
  };
}
