import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { TipsError } from './tips.ts';

// Disputes never move money. An accepted dispute on an unpaid week corrects the rota;
// on a paid week it is recorded for the manager to settle in a later pool.
export interface Dispute {
  id: string;
  name: string;
  week: string;
  claimedHours: string;
  recordedHours: string;
  reason: string;
  createdAt: string;
  status: 'open' | 'accepted' | 'rejected';
  resolution: string | null;
  resolvedAt: string | null;
}

export function createDisputeStore(dir: string, now: () => number = Date.now) {
  const file = dir + '/disputes.json';
  async function list(): Promise<Dispute[]> {
    try {
      const all = JSON.parse(await readFile(file, 'utf8')) as Dispute[];
      return all.map((d) => ({
        ...d,
        resolution: d.resolution ?? null,
        resolvedAt: d.resolvedAt ?? null,
      }));
    } catch {
      return [];
    }
  }
  async function save(all: Dispute[]) {
    await mkdir(dir, { recursive: true });
    await writeFile(file + '.tmp', JSON.stringify(all, null, 2));
    await rename(file + '.tmp', file);
  }
  return {
    list,
    async add(entry: Omit<Dispute, 'id' | 'createdAt' | 'status' | 'resolution' | 'resolvedAt'>) {
      const dispute: Dispute = {
        ...entry,
        id: 'dsp-' + randomBytes(3).toString('hex'),
        createdAt: new Date(now()).toISOString(),
        status: 'open',
        resolution: null,
        resolvedAt: null,
      };
      const all = await list();
      all.push(dispute);
      await save(all);
      return dispute;
    },
    async resolve(id: string, decision: unknown, note: unknown) {
      if (decision !== 'accepted' && decision !== 'rejected')
        throw new TipsError(400, 'Decision must be accepted or rejected');
      const all = await list();
      const dispute = all.find((d) => d.id === id);
      if (!dispute) throw new TipsError(404, 'No such dispute');
      if (dispute.status !== 'open') throw new TipsError(409, 'This dispute is already resolved');
      dispute.status = decision;
      dispute.resolution =
        String(note ?? '')
          .replace(/[\u0000-\u001f\u007f]+/g, ' ')
          .trim()
          .slice(0, 300) || null;
      dispute.resolvedAt = new Date(now()).toISOString();
      await save(all);
      return dispute;
    },
  };
}
export type DisputeStore = ReturnType<typeof createDisputeStore>;
