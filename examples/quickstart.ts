import { sendPayment } from '../payments/transfers.ts';
import { balance } from '../payments/wallets.ts';
import { address, demoAmount, formatUnits, units } from '../payments/values.ts';
import { inspectTransaction } from '../solana/transactions.ts';
import { arg, client, execute, print, run, selectedWallet } from './common.ts';
await run(async () => {
  const [ref, recipient, value, flag] = process.argv.slice(2);
  const usage = 'Usage: quickstart REFERENCE ADDRESS AMOUNT [--execute]';
  const reference = arg(ref, usage);
  const destination = address(arg(recipient, usage));
  const amount = demoAmount(arg(value, usage));
  const c = client();
  const wallet = await selectedWallet(c);
  const available = await balance(c, wallet);
  print({
    from: wallet.address,
    destination,
    amount,
    available: formatUnits(available),
    network: 'devnet',
  });
  if (!execute(flag)) return;
  if (available < units(amount)) throw new Error('Insufficient test USDC');
  const result = await sendPayment(c, wallet, { reference, destination, amount });
  print(result);
  if (result.signature) print(await inspectTransaction(result.signature, { destination, amount }));
});
