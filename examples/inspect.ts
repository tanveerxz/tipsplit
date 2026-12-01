import { inspectTransaction } from '../solana/transactions.ts';
import { arg, print, run } from './common.ts';
await run(async () => {
  const [sig, destination, amount, reference] = process.argv.slice(2);
  print(
    await inspectTransaction(
      arg(sig, 'inspect SIGNATURE [DESTINATION AMOUNT [REFERENCE]]'),
      destination && amount
        ? { destination, amount, ...(reference ? { reference } : {}) }
        : undefined,
    ),
  );
});
