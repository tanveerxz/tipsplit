import type { Client } from '../../src/payments/client.ts';
import type { Wallet } from '../../src/payments/wallets.ts';
import type { Seed, TipsBackend } from './tips.ts';

// Live payout backend: owned by the payout teammate. Wire it to the kit's batch payout
// (src/payments/payouts.ts preparePayout / executePayout / getPayout, recipients.ts).
// Contract (see TipsBackend in tips.ts and the README):
//   preview(week)    split from weekSplit(seed, week); payable recipients only; issue a
//                    single-use previewToken bound to exactly those amounts; return alreadyPaid
//                    with the existing batch if the week reference already ran.
//   execute(token)   batch externalId = referenceFor(seed, week). If that reference already
//                    ran, return the existing batch with alreadyPaid: true and send nothing.
//                    On an unknown outcome throw; never resend with a new reference.
//   status(week)     the batch for that week's reference, recipients with signature and
//                    explorer (explorerUrl in tips.ts), or null if never executed.
export function createLiveBackend(_deps: {
  seed: Seed;
  client: Client | undefined;
  wallet: Wallet | undefined;
  dir: string;
}): TipsBackend {
  throw new Error(
    'Live payouts are not wired yet (examples/tipsplit/live.ts). Start with TIPSPLIT_MOCK=1.',
  );
}
