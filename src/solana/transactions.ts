import { readJson, type Fetch } from '../payments/client.ts';
import {
  address,
  list,
  record,
  signature,
  USDC_MINT,
  rawUnits,
  formatUnits,
  units,
} from '../payments/values.ts';
const RPC = 'https://api.devnet.solana.com';
export function explorer(sig: string): string {
  return `https://explorer.solana.com/tx/${signature(sig)}?cluster=devnet`;
}
export async function inspectTransaction(
  sig: string,
  expected?: { destination: string; amount: string; reference?: string },
  fetcher: Fetch = fetch,
) {
  const txid = signature(sig);
  const want = expected && {
    owner: address(expected.destination),
    amount: units(expected.amount),
    reference: expected.reference === undefined ? null : address(expected.reference),
  };
  const response = await fetcher(RPC, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'getTransaction',
      params: [
        txid,
        { encoding: 'jsonParsed', commitment: 'finalized', maxSupportedTransactionVersion: 0 },
      ],
    }),
  });
  if (!response.ok) throw new Error(`RPC HTTP ${response.status}`);
  const data = record(await readJson(response));
  if (data.error !== undefined || data.id !== 1)
    throw new Error('RPC rejected transaction inspection');
  if (data.result === null)
    return { status: 'not-finalized-or-unavailable' as const, explorer: explorer(txid) };
  const tx = record(data.result);
  const meta = record(tx.meta);
  const transaction = record(tx.transaction);
  if (list(transaction.signatures)[0] !== txid || !Object.hasOwn(meta, 'err'))
    throw new Error('Unexpected RPC transaction');
  const status = meta.err === null ? ('finalized-success' as const) : ('finalized-failed' as const);
  if (!want || status !== 'finalized-success') return { status, explorer: explorer(txid) };
  const keys = list(record(transaction.message).accountKeys).map((k) => address(record(k).pubkey));
  const sum = (values: unknown) =>
    list(values).reduce<bigint>((total, v) => {
      const b = record(v);
      if (b.mint !== USDC_MINT) return total;
      if (typeof b.owner !== 'string') throw new Error('Token owner evidence unavailable');
      if (b.owner !== want.owner) return total;
      const amount = record(b.uiTokenAmount);
      if (amount.decimals !== 6) throw new Error('Unexpected USDC decimals');
      return total + rawUnits(amount.amount);
    }, 0n);
  const delta = sum(meta.postTokenBalances) - sum(meta.preTokenBalances);
  const referencePresent = want.reference === null ? null : keys.includes(want.reference);
  return {
    status,
    explorer: explorer(txid),
    recipientNetCredit: delta < 0n ? `-${formatUnits(-delta)}` : formatUnits(delta),
    exactNetCredit: delta === want.amount,
    referencePresent,
  };
}
