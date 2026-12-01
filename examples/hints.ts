import { type ApiError } from '../payments/client.ts';
import { type Wallet } from '../payments/wallets.ts';

export function hint(error: ApiError): string | null {
  const { code, action, reason } = error.detail;
  if (error.status === 401)
    return 'Check SDP_API_KEY in .env: use the whole key, created on the devnet dashboard, not expired or deleted.';
  if (code === 'INSUFFICIENT_PERMISSIONS') {
    const [area, verb] = action?.split('.') ?? [];
    return area && verb
      ? `Edit the API key in the dashboard and tick "${verb}" for "${area.replaceAll('_', ' ')}".`
      : 'Edit the API key in the dashboard and compare its permissions with the table in README.md.';
  }
  if (reason === 'wallet_out_of_scope')
    return 'Edit the API key in the dashboard and select this wallet under Access.';
  if (code === 'CUSTODY_POLICY_REFUSED')
    return 'The wallet provider refused to sign. Review the wallet policy at your custody provider.';
  if (code === 'TRANSACTION_FAILED')
    return 'Check the test USDC balance and this record in the dashboard. Use a new reference only once the record shows failed.';
  if (error.status === 429) return 'Rate limited. Wait, then retry with the same reference.';
  return null;
}

export function nextStep(
  selected: string | undefined,
  wallets: (Wallet & { usdc: bigint })[],
): string {
  if (!wallets.length)
    return "This key sees no wallets. Create one in the dashboard and select it under the key's Access.";
  if (!selected)
    return 'Set SDP_WALLET_ID in .env to the custodyId (not providerId) of your sending wallet.';
  const wallet = wallets.find((w) => w.custodyId === selected);
  if (!wallet)
    return 'SDP_WALLET_ID matches no wallet above. Use a custodyId value, not providerId.';
  if (!wallet.canExecute)
    return 'The selected wallet cannot send. Check its provider setup in the dashboard.';
  if (wallet.usdc === 0n)
    return `Get devnet USDC at https://faucet.circle.com/ (Solana Devnet) for ${wallet.address}`;
  return 'Ready. Preview a payment: npm run quickstart -- demo-001 RECIPIENT_ADDRESS 0.10';
}
