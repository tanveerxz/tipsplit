import { balance, wallets, createWallet, type Wallet } from '../payments/wallets.ts';
import { nextStep } from './hints.ts';
import { registerRecipient } from '../payments/recipients.ts';
import { formatUnits } from '../payments/values.ts';
import { arg, client, env, execute, print, run } from './common.ts';
await run(async () => {
  const [action = 'check', a, b, flag] = process.argv.slice(2);
  const c = client();
  if (action === 'check') {
    const funded: (Wallet & { usdc: bigint })[] = [];
    for (const w of await wallets(c)) {
      const usdc = await balance(c, w);
      funded.push({ ...w, usdc });
      print({ ...w, usdc: formatUnits(usdc) });
    }
    console.log(`Next: ${nextStep(process.env.SDP_WALLET_ID, funded)}`);
  } else if (action === 'wallet') {
    const provider = arg(a, 'setup wallet PROVIDER REFERENCE [--execute]');
    const reference = arg(b, 'Missing reference');
    print({ provider, reference });
    if (!execute(flag)) return;
    print(await createWallet(c, env('SDP_PROJECT_ID'), provider, reference));
  } else if (action === 'recipient') {
    const reference = arg(a, 'setup recipient REFERENCE ADDRESS [--execute]');
    const destination = arg(b, 'Missing wallet address');
    print({ reference, destination });
    if (!execute(flag)) return;
    print(await registerRecipient(c, env('SDP_PROJECT_ID'), reference, destination));
  } else throw new Error('Use check, wallet or recipient');
});
