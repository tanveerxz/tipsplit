import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { MAX_RECIPIENTS, scaled, toUnits } from './split.js';
import { TipsError, type Seed } from './tips.ts';

// Working data: starts as a copy of data/tipsplit.json and is then edited from the
// "Rota and tips" page or pushed by n8n. Saved in runs/tipsplit/data.json (gitignored).
// A week that has a payout is locked: its rota, tips and staff snapshot never change,
// so the record of how that week was split cannot be rewritten later.

const WEEK = /^\d{4}-W\d{2}$/;
const WALLET = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const text = (v: unknown, max: number) =>
  String(v ?? '')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .trim()
    .slice(0, max);

export interface DataStore {
  seed: Seed;
  save(): Promise<void>;
  upsertWeek(
    input: Record<string, unknown>,
    locked: (week: string) => Promise<boolean>,
  ): Promise<void>;
  setStaff(input: unknown, locked: (week: string) => Promise<boolean>): Promise<void>;
  correctHours(week: string, name: string, hours: string): Promise<void>;
}

export async function createDataStore(seedFile: URL, dir: string): Promise<DataStore> {
  const file = dir + '/data.json';
  let seed: Seed;
  try {
    seed = JSON.parse(await readFile(file, 'utf8')) as Seed;
  } catch {
    seed = JSON.parse(await readFile(seedFile, 'utf8')) as Seed;
  }
  seed.snapshots ??= {};

  async function save() {
    seed.weeks.sort();
    await mkdir(dir, { recursive: true });
    await writeFile(file + '.tmp', JSON.stringify(seed, null, 2));
    await rename(file + '.tmp', file);
  }

  // Freeze the staff list for every locked week before staff details change.
  async function freezeLocked(locked: (week: string) => Promise<boolean>) {
    for (const week of seed.weeks)
      if (!seed.snapshots![week] && (await locked(week)))
        seed.snapshots![week] = structuredClone(seed.staff);
  }

  return {
    seed,
    save,
    async upsertWeek(input, locked) {
      const week = text(input.week, 8);
      if (!WEEK.test(week)) throw new TipsError(400, 'Use a week like 2026-W50');
      if (await locked(week))
        throw new TipsError(409, week + ' has been paid and is locked. Its record cannot change.');
      let total: bigint;
      try {
        total = toUnits(String(input.total ?? '').trim());
      } catch {
        throw new TipsError(400, 'Tip pool must be a number with up to 6 decimals');
      }
      if (total <= 0n || total > 100_000_000n)
        throw new TipsError(400, 'Tip pool must be more than 0 and at most 100 test USDC');
      const rows = Array.isArray(input.rota) ? input.rota : [];
      const names = new Set(seed.staff.map((s) => s.name));
      const rota = rows.map((row) => {
        const r = row as Record<string, unknown>;
        const name = text(r.name, 80);
        if (!names.has(name)) throw new TipsError(400, 'Unknown staff member: ' + name);
        let hours: bigint;
        try {
          hours = scaled(r.hours ?? 0, 2, 'Hours');
        } catch {
          throw new TipsError(400, 'Hours for ' + name + ' must be a number');
        }
        if (hours > 10_000n) throw new TipsError(400, 'Hours for ' + name + ' must be 100 or less');
        return { week, name, hours: Number(hours) / 100, shifts: 0, note: text(r.note, 200) };
      });
      if (new Set(rota.map((r) => r.name)).size !== rota.length)
        throw new TipsError(400, 'Each staff member once per week');
      const totalText = String(input.total).trim();
      seed.rota = seed.rota.filter((r) => r.week !== week).concat(rota);
      seed.tips = seed.tips
        .filter((t) => t.week !== week)
        .concat({
          week,
          total: totalText,
          covers: Number(input.covers) || 0,
          source: text(input.source, 120) || 'Card terminal tips export',
        });
      if (!seed.weeks.includes(week)) seed.weeks.push(week);
      await save();
    },
    async setStaff(input, locked) {
      const rows = Array.isArray(input) ? input : [];
      if (rows.length < 1) throw new TipsError(400, 'Add at least one staff member');
      if (rows.length > MAX_RECIPIENTS)
        throw new TipsError(400, 'At most ' + MAX_RECIPIENTS + ' staff per site');
      const seen = new Set<string>();
      const wallets = new Set<string>();
      const staff = rows.map((row) => {
        const r = row as Record<string, unknown>;
        const name = text(r.name, 80);
        if (!name) throw new TipsError(400, 'Every staff member needs a name');
        if (seen.has(name.toLowerCase())) throw new TipsError(400, 'Duplicate name: ' + name);
        seen.add(name.toLowerCase());
        const role = text(r.role, 40) || 'Staff';
        let points: bigint;
        try {
          points = scaled(r.points, 2, 'Role points');
        } catch {
          throw new TipsError(400, 'Role points for ' + name + ' must be a number');
        }
        if (points <= 0n || points > 10_000n)
          throw new TipsError(400, 'Role points for ' + name + ' must be from 0.01 to 100');
        const wallet = text(r.wallet, 64);
        if (wallet && !WALLET.test(wallet))
          throw new TipsError(400, 'Wallet for ' + name + ' is not a Solana address');
        if (wallet && wallets.has(wallet))
          throw new TipsError(400, 'Two staff share a wallet: ' + name);
        if (wallet) wallets.add(wallet);
        return { name, role, points: Number(points) / 100, wallet };
      });
      await freezeLocked(locked);
      seed.staff = staff;
      await save();
    },
    async correctHours(week, name, hours) {
      const row = seed.rota.find((r) => r.week === week && r.name === name);
      const value = Number(scaled(hours, 2, 'Hours')) / 100;
      if (row) row.hours = value;
      else seed.rota.push({ week, name, hours: value, shifts: 0, note: '' });
      await save();
    },
  };
}
