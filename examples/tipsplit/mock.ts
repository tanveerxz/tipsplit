import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import {
  checkWeek,
  TipsError,
  weekSplit,
  type BatchView,
  type PreviewView,
  type Seed,
  type TipsBackend,
} from './tips.ts';

const TOKEN_MS = 10 * 60_000;
const SETTLE_MS = 4_000;

interface StoredBatch extends Omit<BatchView, 'status' | 'recipients'> {
  recipients: { name: string; wallet: string; amount: string }[];
}

// MOCK payout backend. Moves no money and calls no provider. It keeps the same guarantees
// the live one must keep: a week reference pays at most once, and approval needs a fresh token.
export function createMockBackend(options: {
  seed: Seed;
  dir: string;
  failName?: string | undefined;
  now?: () => number;
}): TipsBackend & { reset(): Promise<void> } {
  const { seed, dir } = options;
  const now = options.now ?? Date.now;
  const file = dir + '/mock-batches.json';
  const tokens = new Map<string, { week: string; expires: number }>();
  let batches: Record<string, StoredBatch> | null = null;

  async function load() {
    if (batches) return batches;
    try {
      batches = JSON.parse(await readFile(file, 'utf8')) as Record<string, StoredBatch>;
    } catch {
      batches = {};
    }
    return batches;
  }
  async function save() {
    await mkdir(dir, { recursive: true });
    await writeFile(file, JSON.stringify(batches, null, 2));
  }

  function view(stored: StoredBatch): BatchView {
    const settled = now() - Date.parse(stored.createdAt) >= SETTLE_MS;
    const recipients = stored.recipients.map((r, i) => {
      if (!settled) return { ...r, status: 'processing', signature: null, explorer: null };
      if (options.failName && r.name.toLowerCase() === options.failName.toLowerCase())
        return {
          ...r,
          status: 'failed',
          signature: null,
          explorer: null,
          error: 'MOCK failure: recipient token account not found',
        };
      return {
        ...r,
        status: 'confirmed',
        signature: `MOCK-${stored.batchId.slice(-6)}-${i + 1}`,
        explorer: null,
      };
    });
    const failed = recipients.filter((r) => r.status === 'failed').length;
    const status: BatchView['status'] = !settled
      ? 'processing'
      : failed === 0
        ? 'confirmed'
        : failed === recipients.length
          ? 'failed'
          : 'partially_failed';
    return { ...stored, mock: true, status, recipients };
  }

  return {
    mock: true,
    async preview(week) {
      const w = checkWeek(seed, week);
      const split = weekSplit(seed, w);
      const existing = (await load())[split.reference];
      const previewToken = 'mock-' + randomBytes(16).toString('hex');
      tokens.set(previewToken, { week: w, expires: now() + TOKEN_MS });
      const result: PreviewView = {
        mock: true,
        week: w,
        reference: split.reference,
        total: split.total,
        payableTotal: split.payableTotal,
        heldTotal: split.heldTotal,
        recipients: split.recipients,
        previewToken,
        alreadyPaid: existing ? view(existing) : null,
      };
      return result;
    },
    async execute(previewToken) {
      const token = typeof previewToken === 'string' ? tokens.get(previewToken) : undefined;
      if (!token || token.expires < now())
        throw new TipsError(
          409,
          'This preview was already used or has expired. Preview the week again.',
        );
      const split = weekSplit(seed, token.week);
      const all = await load();
      const existing = all[split.reference];
      if (existing) return { ...view(existing), alreadyPaid: true };
      const payable = split.recipients.filter((r) => r.status === 'payable');
      if (!payable.length) throw new TipsError(409, 'Nobody can be paid this week');
      all[split.reference] = {
        mock: true,
        week: split.week,
        reference: split.reference,
        batchId: 'mock-batch-' + randomBytes(4).toString('hex'),
        createdAt: new Date(now()).toISOString(),
        total: split.payableTotal,
        recipients: payable.map((r) => ({ name: r.name, wallet: r.wallet, amount: r.amount })),
        held: split.recipients
          .filter((r) => r.status === 'held')
          .map((r) => ({ name: r.name, amount: r.amount, holdReason: r.holdReason })),
      };
      tokens.delete(previewToken);
      await save();
      return view(all[split.reference]!);
    },
    async status(week) {
      const w = checkWeek(seed, week);
      const stored = (await load())[`tips-${seed.site}-${w}`];
      return stored ? view(stored) : null;
    },
    async reset() {
      batches = {};
      tokens.clear();
      await save();
    },
  };
}
