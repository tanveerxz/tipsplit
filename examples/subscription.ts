import {
  createSubscription,
  getSubscription,
  activateSubscription,
  collectSubscription,
  cancelSubscription,
} from '../payments/subscriptions.ts';
import { recipient } from '../payments/recipients.ts';
import { demoAmount, id, record } from '../payments/values.ts';
import { explorer } from '../solana/transactions.ts';
import { arg, client, execute, file, print, run, selectedWallet } from './common.ts';
await run(async () => {
  const [action, a, b, c1, flag] = process.argv.slice(2);
  const c = client();
  if (action === 'create') {
    const raw = record(await file(arg(a, 'subscription create INPUT.json [--execute]')));
    const periodHours = raw.periodHours;
    if (
      typeof periodHours !== 'number' ||
      !Number.isSafeInteger(periodHours) ||
      periodHours < 1 ||
      periodHours > 8760
    )
      throw new Error('Invalid billing period');
    const input = {
      reference: id(raw.reference),
      recipient: recipient(raw.recipient),
      amount: demoAmount(raw.amount),
      periodHours,
    };
    const wallet = await selectedWallet(c);
    print({ ...input, source: wallet.address });
    if (execute(b)) print(await createSubscription(c, wallet, input));
    return;
  }
  const subId = arg(a, 'Missing subscription ID');
  const schedule = await getSubscription(c, subId);
  print(schedule);
  if (schedule.authorizationSignature)
    print({ authorization: explorer(schedule.authorizationSignature) });
  if (action === 'status') return;
  if (action === 'cancel') {
    if (execute(c1)) print(await cancelSubscription(c, subId, arg(b, 'Missing operation ID')));
    return;
  }
  if (action !== 'activate' && action !== 'collect')
    throw new Error('Use create, status, activate, collect or cancel');
  if (!execute(flag)) return;
  const reviewedAt = arg(b, 'Supply reviewed updatedAt from status');
  const operation = arg(c1, 'Supply stable operation ID');
  if (action === 'activate') print(await activateSubscription(c, subId, reviewedAt, operation));
  else {
    const result = await collectSubscription(c, subId, reviewedAt, operation);
    print(result);
    if (result.transfer.signature) print({ explorer: explorer(result.transfer.signature) });
  }
});
