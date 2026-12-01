import { type Client, operationKey } from './client.ts';
import { recipient, checkRecipient, type Recipient } from './recipients.ts';
import { decodeTransfer } from './transfers.ts';
import {
  date,
  demoAmount,
  formatUnits,
  id,
  nullableSignature,
  record,
  state,
  units,
  USDC_MINT,
} from './values.ts';
import { type Wallet } from './wallets.ts';
const PATH = '/v1/payments/recurring-payments';
function decodeSchedule(v: unknown) {
  const r = record(record(v).recurringPayment);
  if (
    r.token !== USDC_MINT ||
    typeof r.periodHours !== 'number' ||
    !Number.isSafeInteger(r.periodHours) ||
    r.periodHours < 1 ||
    r.periodHours > 8760
  )
    throw new Error('Unexpected subscription terms');
  return {
    id: id(r.id),
    walletId: id(r.sourceCustodyWalletId),
    recipient: recipient({
      counterpartyId: r.counterpartyId,
      counterpartyAccountId: r.counterpartyAccountId,
      destination: r.destinationAddress,
    }),
    amount: formatUnits(units(r.amount)),
    periodHours: r.periodHours,
    updatedAt: date(r.updatedAt),
    nextDueAt: r.nextCollectionDueAt === null ? null : date(r.nextCollectionDueAt),
    authorizationSignature: nullableSignature(r.authorizationSignature),
    planCreationSignature: nullableSignature(r.planCreationSignature),
    status: state(r.status, [
      'pending_activation',
      'activating',
      'active',
      'updating',
      'canceling',
      'resuming',
      'paused',
      'canceled',
      'expired',
    ]),
  };
}
export async function createSubscription(
  client: Client,
  wallet: Wallet,
  input: { reference: string; recipient: Recipient; amount: string; periodHours: number },
) {
  if (!wallet.canExecute) throw new Error('Wallet cannot execute');
  const r = recipient(input.recipient);
  const amount = demoAmount(input.amount);
  if (
    r.destination === wallet.address ||
    !Number.isSafeInteger(input.periodHours) ||
    input.periodHours < 1 ||
    input.periodHours > 8760
  )
    throw new Error('Invalid subscription terms');
  await checkRecipient(client, r);
  const s = decodeSchedule(
    await client.post(
      PATH,
      {
        sourceCustodyWalletId: wallet.custodyId,
        counterpartyId: r.counterpartyId,
        counterpartyAccountId: r.counterpartyAccountId,
        token: USDC_MINT,
        amount,
        periodHours: input.periodHours,
      },
      operationKey('subscription', wallet.custodyId, input.reference),
    ),
  );
  if (
    s.walletId !== wallet.custodyId ||
    s.recipient.counterpartyId !== r.counterpartyId ||
    s.recipient.counterpartyAccountId !== r.counterpartyAccountId ||
    s.recipient.destination !== r.destination ||
    s.amount !== amount ||
    s.periodHours !== input.periodHours
  )
    throw new Error('Subscription response differs; inspect existing schedule');
  return s;
}
export async function getSubscription(client: Client, subscriptionId: string) {
  const s = decodeSchedule(await client.get(`${PATH}/${id(subscriptionId)}`));
  if (s.id !== subscriptionId) throw new Error('Subscription identity mismatch');
  return s;
}
export async function activateSubscription(
  client: Client,
  subscriptionId: string,
  reviewedAt: string,
  operation: string,
) {
  const s = await getSubscription(client, subscriptionId);
  if (s.status !== 'pending_activation' || s.updatedAt !== date(reviewedAt))
    throw new Error('Review current pending terms before activation');
  demoAmount(s.amount);
  await checkRecipient(client, s.recipient);
  return decodeSchedule(
    await client.post(
      `${PATH}/${s.id}/activate`,
      { expectedUpdatedAt: s.updatedAt },
      operationKey('activate', s.id, operation),
    ),
  );
}
export async function collectSubscription(
  client: Client,
  subscriptionId: string,
  reviewedAt: string,
  operation: string,
) {
  const s = await getSubscription(client, subscriptionId);
  if (
    s.status !== 'active' ||
    s.updatedAt !== date(reviewedAt) ||
    !s.nextDueAt ||
    Date.parse(s.nextDueAt) > Date.now()
  )
    throw new Error('Review an active, due subscription');
  demoAmount(s.amount);
  await checkRecipient(client, s.recipient);
  // SDP decides which period is due; do not retry a collection under a new key.
  const result = record(
    await client.post(
      `${PATH}/${s.id}/collect`,
      undefined,
      operationKey('collect', s.id, operation),
    ),
  );
  return {
    schedule: decodeSchedule(result),
    transfer: decodeTransfer(result.transfer),
    attempt: id(record(result.collectionAttempt).id),
  };
}
export async function cancelSubscription(
  client: Client,
  subscriptionId: string,
  operation: string,
) {
  const s = await getSubscription(client, subscriptionId);
  if (s.status === 'canceled') return { schedule: s, approval: 'inspect dashboard' };
  if (s.status !== 'active' && s.status !== 'paused')
    throw new Error('Inspect current schedule before cancellation');
  const result = record(
    await client.post(`${PATH}/${s.id}/cancel`, undefined, operationKey('cancel', s.id, operation)),
  );
  return {
    schedule: decodeSchedule(result),
    approval:
      result.tokenApproval === undefined
        ? 'unknown'
        : state(record(result.tokenApproval).status, ['revoked', 'kept', 'revoking']),
  };
}
