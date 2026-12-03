import { randomBytes } from 'node:crypto';
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { decodeTransfer } from '../../src/payments/transfers.ts';
import {
  address,
  date,
  demoAmount,
  id,
  note,
  record,
  state,
  text,
} from '../../src/payments/values.ts';

export interface Operation {
  reference: string;
  input: { destination: string; amount: string };
  status: 'submitted' | 'accepted' | 'error';
  transfer: ReturnType<typeof decodeTransfer> | null;
  failure: { message: string; advice: string | null } | null;
  createdAt: string;
  updatedAt: string;
}
export interface Journal {
  read(reference: string): Promise<Operation | null>;
  write(operation: Operation): Promise<Operation>;
  list(limit: number): Promise<Operation[]>;
}

// Written before any money moves, so a restart can only retry the original operation.
function parseOperation(value: unknown): Operation {
  const r = record(value);
  const input = record(r.input);
  const failure = r.failure === null ? null : record(r.failure);
  return {
    reference: id(r.reference),
    input: { destination: address(input.destination), amount: demoAmount(input.amount) },
    status: state(r.status, ['submitted', 'accepted', 'error']),
    transfer: r.transfer === null ? null : decodeTransfer(r.transfer),
    failure: failure && {
      message: note(failure.message) ?? 'Failed',
      advice: failure.advice === null ? null : text(failure.advice),
    },
    createdAt: date(r.createdAt),
    updatedAt: date(r.updatedAt),
  };
}

// The prefix keeps references such as "con" away from reserved Windows device names.
const fileName = (reference: string) => `transfer-${id(reference).toLowerCase()}.json`;

export function createJournal(dir: string): Journal {
  async function load(path: string): Promise<Operation | null> {
    let source: string;
    try {
      source = await readFile(path, 'utf8');
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw e;
    }
    return parseOperation(JSON.parse(source));
  }
  return {
    async read(reference) {
      const operation = await load(join(dir, fileName(reference)));
      if (operation && operation.reference.toLowerCase() !== reference.toLowerCase())
        throw new Error('Journal entry does not match its file name; inspect the runs folder');
      return operation;
    },
    async write(operation) {
      const checked = parseOperation(operation);
      const path = join(dir, fileName(checked.reference));
      const temporary = `${path}.${randomBytes(6).toString('hex')}.tmp`;
      await mkdir(dir, { recursive: true });
      await writeFile(temporary, `${JSON.stringify(checked, null, 2)}\n`);
      await rename(temporary, path);
      return checked;
    },
    async list(limit) {
      let names: string[];
      try {
        names = await readdir(dir);
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
        throw e;
      }
      const found: Operation[] = [];
      for (const name of names.filter((n) => /^transfer-[a-z0-9_-]+\.json$/.test(n))) {
        try {
          const operation = await load(join(dir, name));
          if (operation) found.push(operation);
        } catch {
          /* A damaged entry is skipped here and refused when its reference is used. */
        }
      }
      return found.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, limit);
    },
  };
}
