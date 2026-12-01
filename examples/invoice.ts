import { createInvoice, invoiceStatus } from '../payments/invoices.ts';
import { demoAmount, date } from '../payments/values.ts';
import { inspectTransaction } from '../solana/transactions.ts';
import { arg, client, execute, print, run, selectedWallet } from './common.ts';
await run(async () => {
  const [action, a, b, expiry, flag] = process.argv.slice(2);
  const c = client();
  if (action === 'status') {
    const { invoice, transfer } = await invoiceStatus(c, arg(a, 'invoice status REQUEST_ID'));
    print({ invoice, transfer });
    if (transfer?.signature)
      print(
        await inspectTransaction(transfer.signature, {
          destination: invoice.destination,
          amount: invoice.amount,
          reference: invoice.reference,
        }),
      );
    return;
  }
  const usage =
    'Usage: invoice create REFERENCE AMOUNT EXPIRY [--execute] (EXPIRY like 2027-01-31T18:00:00Z) ' +
    'or invoice status REQUEST_ID';
  if (action !== 'create') throw new Error(usage);
  const input = {
    reference: arg(a, usage),
    amount: demoAmount(arg(b, usage)),
    expiresAt: date(arg(expiry, usage)),
  };
  const wallet = await selectedWallet(c);
  print({ ...input, destination: wallet.address });
  if (!execute(flag)) return;
  const invoice = await createInvoice(c, wallet, input);
  print({ ...invoice, paymentUrl: '(shared separately with payer)' });
  console.log(`Private payer link: ${invoice.paymentUrl}`);
});
