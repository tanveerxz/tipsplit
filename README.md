# Alfrd Solana Kit

**Build the future of stablecoins.** A TypeScript starter for Alfrd's Payments & Money Movement track. Build payroll, revenue sharing, merchant checkout, invoices, recurring payments or your own financial product. The kit handles the payment API calls; your team decides what to build and why it matters.

## Start here

Use Node.js 22.18+ (Node 22 LTS recommended). Create a [Solana Developer Platform devnet project](https://platform-devnet.solana.com/docs/guides/setup-organization), configure its custody provider and create a transfer wallet. Create a scoped sandbox API key. Fund the wallet with test USDC from the [Circle faucet](https://faucet.circle.com/). Use a devnet wallet for the payer of hosted invoices. No mainnet funds are needed. Ask the organisers if provisioning or funding fails.

Copy `.env.example` to `.env` locally and fill in your API key, project ID and exact SDP wallet record ID. Never commit this file or paste it into an AI assistant.

```sh
npm ci
npm test
npm run setup -- check
```

`setup check` lists wallet IDs and test USDC balances. If necessary, the optional `setup wallet` and `setup recipient` commands provision a wallet and register a beneficiary. They require explicit `--execute` and the necessary API grants. Use the same operation reference on repeat attempts.

## Make your first payment

Substitute a real devnet recipient owner address for `ADDRESS`. Review the output before adding `--execute`:

```sh
npm run quickstart -- demo-001 ADDRESS 0.10
npm run quickstart -- demo-001 ADDRESS 0.10 --execute
```

Copy the returned transaction signature into `npm run inspect -- SIGNATURE` or open its Explorer link. A missing finalised RPC result is not evidence that a payment failed. Do not send a replacement payment when the result is uncertain.

## Pick a direction

**Payouts:** register each recipient (`npm run setup -- recipient contact-001 ADDRESS --execute`). Copy the returned IDs and address into a local JSON file using the shape in `examples/payout.example.json`. Choose a unique business run reference. `npm run payouts -- run payout.local.json` estimates the batch; append `--execute` after review. `npm run payouts -- status BATCH_ID` shows individual results. A batch may settle in several transactions.

**Invoices:** `npm run invoice -- create inv-001 0.10 FUTURE_ISO_TIMESTAMP` previews a request. Append `--execute` to create it. Privately send the hosted link to the payer, who must approve payment. `npm run invoice -- status REQUEST_ID` checks provider status and available chain evidence. Do not publish link tokens. Record invoice IDs in your application.

**Subscriptions:** copy `examples/subscription.example.json` to `subscription.local.json` and fill in the registered recipient. `npm run subscription -- create subscription.local.json --execute` stores a schedule; it does not pay. Use `npm run subscription -- status ID` to review terms and its `updatedAt` value. Activate with `npm run subscription -- activate ID UPDATED_AT activation-001 --execute`. The first collection is due on activation by default; check whether it has already been collected before trying a manual collection. `npm run subscription -- collect ID UPDATED_AT collection-001 --execute` requests a due collection only. Cancel with `npm run subscription -- cancel ID cancellation-001 --execute`; check cancellation and approval status. These are outgoing schedules from a managed wallet, not arbitrary charges against external wallets.

## Build your product

Import the functions in `payments/` into your own server-side application. Use a UI if it helps your demo. Do not expose the SDP key to a browser. Add your own business rules, customer experience and approval workflow. The starter deliberately does not solve any product use case. For AI-assisted development, read `AGENTS.md`; optional project MCP configuration connects supported coding assistants to official Solana documentation. See [Solana Skills](https://solana.com/skills) for current setup instructions.

## Submission

Show a working devnet prototype, a public transaction signature, a repository with reproducible instructions and a credible financial use case. Explain who needs it, why existing products are insufficient and how you would deploy it. Cap and Tino score real-world importance, prototype quality, originality, technical and research depth, and commercial or deployment potential. No points merely for running the starter.

## Limits

Devnet test USDC only, ten recipients per demonstration and a 100-USDC per-operation cap. These are example safeguards, not a security boundary or an aggregate budget. No automatic mutation retries. Keep original operation IDs and request inputs. SDP APIs are changing; check the dashboard and current docs when errors occur. Read-only RPC inspection reports finality and optional net credit/reference presence, not comprehensive invoice or ledger verification. Live validation is required before distributing this reference implementation.

Resources: [payments.org](https://payments.org/), [SDP API](https://platform-devnet.solana.com/docs/reference/api), [Solana Pay](https://solana.com/developers/docs/tools/solana-pay), [Request for Startups](https://solana.com/request-for-startups).
