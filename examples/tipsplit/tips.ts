import { readFile } from 'node:fs/promises';
import { computeSplit, fromUnits, toUnits, type Split } from './split.js';

export interface StaffMember {
  name: string;
  role: string;
  points: number;
  wallet: string;
}
export interface Seed {
  site: string;
  siteName: string;
  weeks: string[];
  staff: StaffMember[];
  rota: { week: string; name: string; hours: number; shifts: number; note: string }[];
  tips: { week: string; total: string; covers: number; source: string }[];
  // Staff as they were when a paid week was locked; see data.ts.
  snapshots?: Record<string, StaffMember[]>;
}

export const staffFor = (seed: Seed, week: string) => seed.snapshots?.[week] ?? seed.staff;

export interface PayoutRecipient {
  name: string;
  wallet?: string;
  amount: string;
  status: string;
  signature?: string | null;
  explorer?: string | null;
  error?: string | null;
}
export interface BatchView {
  mock: boolean;
  week: string;
  reference: string;
  batchId: string;
  status: 'pending' | 'processing' | 'confirmed' | 'failed' | 'partially_failed';
  createdAt: string;
  total: string;
  recipients: PayoutRecipient[];
  held: { name: string; amount: string; holdReason: string | null }[];
  alreadyPaid?: boolean;
}
export interface PreviewView {
  mock: boolean;
  week: string;
  reference: string;
  total: string;
  payableTotal: string;
  heldTotal: string;
  recipients: (Split['recipients'][number] & { note: string })[];
  previewToken: string;
  alreadyPaid: BatchView | null;
}
// The contract with the payout server routes. The mock implements it today; the live
// implementation (examples/tipsplit/live.ts) wraps the kit's batch payout.
export interface TipsBackend {
  mock: boolean;
  preview(week: string): Promise<PreviewView>;
  execute(previewToken: string): Promise<BatchView>;
  status(week: string): Promise<BatchView | null>;
}

export class TipsError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// Amounts read aloud: rounded half up to two decimals.
export const spoken = (amount: string) => {
  const cents = (toUnits(amount) + 5_000n) / 10_000n;
  return `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`;
};

export const explorerUrl = (signature: string) =>
  `https://explorer.solana.com/tx/${signature}?cluster=devnet`;

export async function loadSeed(file: URL): Promise<Seed> {
  return JSON.parse(await readFile(file, 'utf8')) as Seed;
}

export function checkWeek(seed: Seed, value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-W\d{2}$/.test(value))
    throw new TipsError(400, 'Use a week like 2026-W49');
  if (!seed.weeks.includes(value)) throw new TipsError(404, 'No rota or tips for ' + value);
  return value;
}

export const referenceFor = (seed: Seed, week: string) => `tips-${seed.site}-${week}`;

export function weekSplit(seed: Seed, week: string) {
  const tips = seed.tips.find((t) => t.week === week);
  if (!tips) throw new TipsError(404, 'No tips recorded for ' + week);
  const rows = staffFor(seed, week).map((s) => {
    const shift = seed.rota.find((r) => r.week === week && r.name === s.name);
    return { ...s, hours: shift?.hours ?? 0, note: shift?.note ?? '' };
  });
  const split = computeSplit({ total: tips.total, staff: rows });
  return {
    week,
    reference: referenceFor(seed, week),
    tips,
    ...split,
    recipients: split.recipients.map((r, i) => ({ ...r, note: rows[i]?.note ?? '' })),
  };
}

export function findStaff(seed: Seed, name: unknown) {
  const wanted = String(name ?? '')
    .trim()
    .toLowerCase();
  if (!wanted) throw new TipsError(400, 'Say which staff member');
  const match =
    seed.staff.find((s) => s.name.toLowerCase() === wanted) ??
    seed.staff.find((s) => s.name.toLowerCase().split(' ')[0] === wanted.split(' ')[0]);
  if (!match) throw new TipsError(404, 'No staff member called ' + String(name));
  return match;
}

function payoutFor(batch: BatchView | null, name: string) {
  const paid = batch?.recipients.find((r) => r.name === name);
  if (paid)
    return {
      status: paid.status,
      signature: paid.signature ?? null,
      explorer: paid.explorer ?? null,
      batchId: batch?.batchId ?? null,
    };
  const held = batch?.held.find((r) => r.name === name);
  if (held) return { status: 'held', signature: null, explorer: null, batchId: batch?.batchId };
  return { status: 'not_paid_yet', signature: null, explorer: null, batchId: null };
}

export async function getPayout(seed: Seed, backend: TipsBackend, name: unknown, week: unknown) {
  const person = findStaff(seed, name);
  const w = checkWeek(
    seed,
    typeof week === 'string' && week.trim() ? week.trim() : seed.weeks[seed.weeks.length - 1],
  );
  const split = weekSplit(seed, w);
  const row = split.recipients.find((r) => r.name === person.name);
  if (!row) throw new TipsError(404, `${person.name} was not on the team in ${w}`);
  const payout = payoutFor(await backend.status(w), person.name);
  return {
    mock: backend.mock,
    name: person.name,
    week: w,
    role: row.role,
    hours: row.hours,
    rolePoints: row.points,
    amountUsdc: row.amount,
    percentOfPool: row.percent,
    poolTotalUsdc: split.total,
    rotaNote: row.note || null,
    holdReason: row.holdReason,
    payout,
    sources: {
      hours: `Rota sheet, week ${w}, row for ${person.name}`,
      rolePoints: `Staff sheet, role ${row.role}`,
      pool: `${split.tips.source}, week ${w}`,
      payment: payout.signature
        ? `${backend.mock ? 'MOCK ' : ''}transaction ${payout.signature}`
        : 'No transaction yet',
      rule: 'Share = your hours x role points / everyone’s hours x role points, times the pool',
    },
  };
}

export async function compareWeeks(
  seed: Seed,
  backend: TipsBackend,
  name: unknown,
  weekA: unknown,
  weekB: unknown,
) {
  const a = await getPayout(seed, backend, name, weekA);
  const b = await getPayout(seed, backend, name, weekB);
  const diff = (x: string, y: string) => {
    const d = toUnits(y) - toUnits(x);
    return (d < 0n ? '-' : '+') + fromUnits(d < 0n ? -d : d);
  };
  const hoursA = Number(a.hours);
  const hoursB = Number(b.hours);
  const reasons = [
    hoursA === hoursB
      ? `Your hours were the same, ${a.hours} both weeks.`
      : `Your hours went from ${a.hours} in ${a.week} to ${b.hours} in ${b.week}.`,
    `The tip pool went from ${spoken(a.poolTotalUsdc)} to ${spoken(b.poolTotalUsdc)} USDC.`,
    `You got ${spoken(a.amountUsdc)} USDC in ${a.week} and ${spoken(b.amountUsdc)} USDC in ${b.week}.`,
    `Your share of the pool went from ${a.percentOfPool}% to ${b.percentOfPool}%.`,
  ];
  if (b.rotaNote) reasons.push(`Rota note for ${b.week}: ${b.rotaNote}.`);
  return {
    mock: backend.mock,
    name: a.name,
    weekA: a,
    weekB: b,
    amountChangeUsdc: diff(a.amountUsdc, b.amountUsdc),
    hoursChange: String(hoursB - hoursA),
    explanation: reasons.join(' '),
  };
}
