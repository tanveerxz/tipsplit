import { estimatePayout, executePayout, getPayout, preparePayout } from '../payments/payouts.ts';
import { balance } from '../payments/wallets.ts';
import { explorer } from '../solana/transactions.ts';
import { units } from '../payments/values.ts';
import { arg, client, execute, file, print, run, selectedWallet } from './common.ts';
await run(async () => {
  const [action, input, flag] = process.argv.slice(2);
  const c = client();
  if (action === 'status') {
    const batch = await getPayout(c, arg(input, 'payouts status BATCH_ID'));
    print({
      ...batch,
      explorerLinks: batch.transfers.flatMap((t) => (t.signature ? [explorer(t.signature)] : [])),
    });
    return;
  }
  if (action !== 'run')
    throw new Error('payouts run INPUT.json [--execute] or payouts status BATCH_ID');
  const wallet = await selectedWallet(c);
  const plan = preparePayout(wallet, await file(arg(input, 'Missing input file')));
  print({
    total: plan.total,
    recipients: plan.recipients,
    estimate: await estimatePayout(c, plan),
  });
  if (!execute(flag)) return;
  if ((await balance(c, wallet)) < units(plan.total)) throw new Error('Insufficient test USDC');
  const batch = await executePayout(c, plan);
  print({
    ...batch,
    explorerLinks: batch.transfers.flatMap((t) => (t.signature ? [explorer(t.signature)] : [])),
  });
});
