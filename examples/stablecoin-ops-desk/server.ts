import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { client, run, selectedWallet } from '../../tools/cli/common.ts';
import { createHandler, type WebDeps } from './handler.ts';
import { createJournal } from './journal.ts';

await run(async () => {
  const port = Number(process.env.WEB_PORT ?? 8787);
  if (!Number.isInteger(port) || port < 1024 || port > 65535)
    throw new Error('Set WEB_PORT to a whole number from 1024 to 65535');
  let payments: Pick<WebDeps, 'client' | 'wallet'> = {};
  let setupError = '';
  try {
    const c = client();
    payments = { client: c, wallet: await selectedWallet(c) };
  } catch (e) {
    setupError = e instanceof Error ? e.message : 'Payments are not configured';
  }
  const handler = createHandler({
    ...payments,
    journal: createJournal(fileURLToPath(new URL('../../runs/', import.meta.url))),
    publicDir: new URL('./public/', import.meta.url),
  });
  const server = createServer((req, res) => void handler(req, res));
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  console.log(
    payments.wallet
      ? `Open http://localhost:${port} (devnet, wallet ${payments.wallet.address}). Stop with Ctrl+C.`
      : `Open http://localhost:${port} (guide only; payments are disabled: ${setupError}). Stop with Ctrl+C.`,
  );
});
