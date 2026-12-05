import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { ApiError, type Client } from '../../src/payments/client.ts';
import { executePayout, getPayout, preparePayout } from '../../src/payments/payouts.ts';
import { registerRecipient, type Recipient } from '../../src/payments/recipients.ts';
import { balance, type Wallet } from '../../src/payments/wallets.ts';
import { toUnits } from './split.js';
import {
  checkWeek,
  explorerUrl,
  referenceFor,
  TipsError,
  weekSplit,
  type BatchView,
  type PayoutRecipient,
  type PreviewView,
  type Seed,
  type TipsBackend,
} from './tips.ts';

const TOKEN_MS = 10 * 60_000;
const BATCH_STATUSES = ['pending', 'processing', 'confirmed', 'failed', 'partially_failed'];

interface LedgerEntry {
  week: string;
  batchId: string | null;
  // sending: request made, no answer yet. sent: batch accepted. check: outcome unknown.
  status: 'sending' | 'sent' | 'check';
  createdAt: string;
  updatedAt: string;
}
type Plan = ReturnType<typeof preparePayout>;

export const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

// executePayout checks these before its execute call, so nothing was sent.
const NOT_SENT = /Estimate contains warnings|Unexpected estimate|Recipient changed or unavailable/;
// Anything else we cannot classify, including "Batch response differs", is treated as
// unknown: it must never be retried under a new reference.
const outcomeUnknown = (e: unknown) =>
  e instanceof ApiError ? e.outcomeUnknown : !(e instanceof Error && NOT_SENT.test(e.message));

// Live devnet payouts with the kit's src/payments functions only.
// The week reference (tips-<site>-<week>) is the batch externalId, so SDP's idempotency
// also refuses a second batch for the same week. The ledger is checked before any send.
export function createLiveBackend(deps: {
  seed: Seed;
  client: Client | undefined;
  wallet: Wallet | undefined;
  projectId: string | undefined;
  dir: string;
  now?: () => number;
}): TipsBackend {
  const { seed, dir } = deps;
  const now = deps.now ?? Date.now;
  if (!deps.client || !deps.wallet)
    throw new Error(
      'Live payouts need SDP_API_KEY and SDP_WALLET_ID in .env. Run npm run setup -- check.',
    );
  if (!deps.projectId) throw new Error('Live payouts need SDP_PROJECT_ID in .env.');
  const client = deps.client;
  const wallet = deps.wallet;
  const project = deps.projectId;
  const ledgerFile = dir + '/live-ledger.json';
  const recipientFile = dir + '/live-recipients.json';
  const tokens = new Map<string, { week: string; plan: Plan; expires: number }>();
  const locks = new Map<string, Promise<unknown>>();

  async function readJson<T>(file: string): Promise<Record<string, T>> {
    try {
      return JSON.parse(await readFile(file, 'utf8')) as Record<string, T>;
    } catch {
      return {};
    }
  }
  async function writeJson(file: string, value: unknown) {
    await mkdir(dir, { recursive: true });
    await writeFile(file + '.tmp', JSON.stringify(value, null, 2));
    await rename(file + '.tmp', file);
  }
  async function record(reference: string, entry: LedgerEntry) {
    const ledger = await readJson<LedgerEntry>(ledgerFile);
    ledger[reference] = entry;
    await writeJson(ledgerFile, ledger);
  }
  function exclusive<T>(key: string, work: () => Promise<T>): Promise<T> {
    const run = (locks.get(key) ?? Promise.resolve()).catch(() => {}).then(work);
    locks.set(key, run);
    return run;
  }

  // One SDP recipient per staff wallet. The wallet is part of the reference, so a changed
  // wallet registers fresh instead of colliding with the old idempotency key.
  async function registered(name: string, address: string): Promise<Recipient> {
    const reference = `staff-${slug(name)}-${address.slice(0, 6).toLowerCase()}`;
    const cache = await readJson<Recipient>(recipientFile);
    const hit = cache[reference];
    if (hit && hit.destination === address) return hit;
    const fresh = await registerRecipient(client, project, reference, address);
    cache[reference] = fresh;
    await writeJson(recipientFile, cache);
    return fresh;
  }

  async function buildPlan(week: string): Promise<Plan> {
    const split = weekSplit(seed, week);
    const payable = split.recipients.filter((r) => r.status === 'payable');
    if (!payable.length) throw new TipsError(409, 'Nobody can be paid this week');
    const recipients = [];
    for (const r of payable)
      recipients.push({
        ...(await registered(r.name, r.wallet)),
        reference: `tips-${week}-${slug(r.name)}`,
        amount: r.amount,
      });
    try {
      return preparePayout(wallet, { reference: referenceFor(seed, week), recipients });
    } catch (e) {
      throw new TipsError(400, e instanceof Error ? e.message : 'Invalid payout');
    }
  }

  async function status(week: string): Promise<BatchView | null> {
    const w = checkWeek(seed, week);
    const split = weekSplit(seed, w);
    const entry = (await readJson<LedgerEntry>(ledgerFile))[split.reference];
    if (!entry) return null;
    const names = new Map(split.recipients.map((r) => [`tips-${w}-${slug(r.name)}`, r.name]));
    const base = {
      mock: false,
      week: w,
      reference: split.reference,
      createdAt: entry.createdAt,
      total: split.payableTotal,
      held: split.recipients
        .filter((r) => r.status === 'held')
        .map((r) => ({ name: r.name, amount: r.amount, holdReason: r.holdReason })),
    };
    if (!entry.batchId)
      return {
        ...base,
        batchId: 'unknown',
        status: 'pending',
        recipients: split.recipients
          .filter((r) => r.status === 'payable')
          .map((r) => ({
            name: r.name,
            amount: r.amount,
            status: 'pending',
            signature: null,
            explorer: null,
            error: 'Outcome unclear. Check the SDP dashboard before retrying.',
          })),
      };
    const batch = await getPayout(client, entry.batchId);
    const transfers = new Map(batch.transfers.map((t) => [t.id, t]));
    const recipients: PayoutRecipient[] = batch.recipients.map((r) => {
      const transfer = r.transferId ? transfers.get(r.transferId) : undefined;
      const signature = transfer?.signature ?? null;
      return {
        name: (r.reference && names.get(r.reference)) || r.reference || r.destination,
        wallet: r.destination,
        amount: r.amount,
        status: r.status === 'archived' ? 'confirmed' : r.status,
        signature,
        explorer: signature ? explorerUrl(signature) : null,
        error: r.error ?? transfer?.error ?? null,
      };
    });
    const batchStatus = BATCH_STATUSES.includes(batch.status) ? batch.status : 'processing';
    return { ...base, batchId: batch.id, status: batchStatus as BatchView['status'], recipients };
  }

  return {
    mock: false,
    async preview(week) {
      const w = checkWeek(seed, week);
      const split = weekSplit(seed, w);
      const plan = await buildPlan(w);
      for (const [t, v] of tokens) if (v.expires < now()) tokens.delete(t);
      const previewToken = randomBytes(24).toString('hex');
      tokens.set(previewToken, { week: w, plan, expires: now() + TOKEN_MS });
      const ledger = await readJson<LedgerEntry>(ledgerFile);
      const result: PreviewView = {
        mock: false,
        week: w,
        reference: split.reference,
        total: split.total,
        payableTotal: split.payableTotal,
        heldTotal: split.heldTotal,
        recipients: split.recipients,
        previewToken,
        alreadyPaid: ledger[split.reference] ? await status(w).catch(() => null) : null,
      };
      return result;
    },
    async execute(previewToken) {
      const token = typeof previewToken === 'string' ? tokens.get(previewToken) : undefined;
      tokens.delete(previewToken);
      if (!token || token.expires < now())
        throw new TipsError(409, 'This preview was already used or has expired. Preview again.');
      const { week, plan } = token;
      return exclusive(plan.run, async () => {
        const prior = (await readJson<LedgerEntry>(ledgerFile))[plan.run];
        if (prior?.status === 'sent') {
          const existing = await status(week);
          if (existing) return { ...existing, alreadyPaid: true };
        }
        if (prior)
          throw new TipsError(
            409,
            'Outcome unclear for this week. Check payment status before doing anything else.',
          );
        const available = await balance(client, wallet);
        if (available < toUnits(plan.total))
          throw new TipsError(409, 'Insufficient test USDC in the payout wallet. Nothing sent.');
        const stamp = () => new Date(now()).toISOString();
        const createdAt = stamp();
        await record(plan.run, {
          week,
          batchId: null,
          status: 'sending',
          createdAt,
          updatedAt: createdAt,
        });
        let batchId: string;
        try {
          batchId = (await executePayout(client, plan)).id;
        } catch (e) {
          if (outcomeUnknown(e)) {
            const seen = e instanceof ApiError ? (e.detail.batchId ?? null) : null;
            await record(plan.run, {
              week,
              batchId: seen,
              status: 'check',
              createdAt,
              updatedAt: stamp(),
            });
            throw Object.assign(
              new Error('Outcome unclear. Check payment status before retrying.'),
              { outcomeUnknown: true },
            );
          }
          // SDP refused the request outright, so nothing was sent: clear the entry.
          const ledger = await readJson<LedgerEntry>(ledgerFile);
          delete ledger[plan.run];
          await writeJson(ledgerFile, ledger);
          throw new TipsError(502, 'Payout refused, nothing sent: ' + (e as Error).message);
        }
        await record(plan.run, { week, batchId, status: 'sent', createdAt, updatedAt: stamp() });
        const view = await status(week).catch(() => null);
        if (!view)
          throw Object.assign(
            new Error('The batch was accepted but its status could not be read. Check status.'),
            { outcomeUnknown: true },
          );
        return view;
      });
    },
    status,
  };
}
