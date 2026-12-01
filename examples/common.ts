import { readFile, stat } from 'node:fs/promises';
import { ApiError, createClient } from '../payments/client.ts';
import { id } from '../payments/values.ts';
import { getWallet } from '../payments/wallets.ts';
export function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Set ${name} in .env`);
  return v;
}
export const client = () => createClient(env('SDP_API_KEY'));
export const selectedWallet = (c: ReturnType<typeof client>) =>
  getWallet(c, id(env('SDP_WALLET_ID')));
export function arg(v: string | undefined, usage: string): string {
  if (!v) throw new Error(usage);
  return v;
}
export function print(v: unknown): void {
  console.log(
    JSON.stringify(v, (_k, value) => (typeof value === 'bigint' ? value.toString() : value), 2),
  );
}
export async function file(path: string): Promise<unknown> {
  if ((await stat(path)).size > 32_768) throw new Error('Input too large');
  return JSON.parse(await readFile(path, 'utf8')) as unknown;
}
export function execute(flag: string | undefined): boolean {
  if (flag !== undefined && flag !== '--execute') throw new Error('Expected --execute or no flag');
  return flag === '--execute';
}
export async function run(main: () => Promise<void>): Promise<void> {
  try {
    await main();
  } catch (e) {
    console.error(e instanceof Error ? e.message : 'Unknown error');
    if (e instanceof ApiError && e.outcomeUnknown)
      console.error(
        'Outcome may be unknown. Check original records and do not generate a new operation ID.',
      );
    process.exitCode = 1;
  }
}
