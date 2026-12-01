# Alfrd Solana Kit

**Build the future of stablecoins.** A TypeScript starter for Alfrd's Payments & Money Movement track. Build payroll, revenue sharing, merchant checkout, invoices, recurring payments or your own financial product. The kit handles the payment API calls; your team decides what to build and why it matters.

## Start here

You need Node.js 22.18+ (Node 22 LTS recommended) and an email address. Everything runs on devnet, so no real money is needed. If possible, do steps 1–4 before the event.

### 1. Install

```sh
npm ci
npm test
```

Copy `.env.example` to a new file named `.env`. It is ignored by Git. You will fill it in below.

### 2. Create a workspace and wallet

1. Open the [devnet dashboard](https://platform-devnet.solana.com), click **Create account** and name your organisation. Use the **Default Sandbox Project**. Each team needs its own project.
2. Open **Wallets** and click **Create wallet**. Choose Privy, then **SDP's Privy account**, which needs no provider setup.

### 3. Fund the wallet

At the [Circle faucet](https://faucet.circle.com/), choose USDC on Solana Devnet and paste your wallet's address.

### 4. Create an API key

Open **API keys** and click **Create new API key**. Tick these permissions:

| Permission         | Tick                   | Needed for               |
| ------------------ | ---------------------- | ------------------------ |
| Wallets            | Read                   | Wallet list and balances |
| Transfers          | Execute                | First payment            |
| Transfer batches   | Execute                | Payouts                  |
| Counterparties     | **Manage and Execute** | Registering recipients   |
| Payment requests   | Manage                 | Invoices                 |
| Recurring payments | **Manage and Execute** | Subscriptions (outgoing) |

Under **Access**, choose **Selected wallets** and select your wallet. Copy the key when it appears: it is shown only once.

### 5. Fill in `.env`

| Variable         | Where to find it                                                                |
| ---------------- | ------------------------------------------------------------------------------- |
| `SDP_API_KEY`    | The key from step 4                                                             |
| `SDP_PROJECT_ID` | The part of the dashboard address after `/dashboard/`                           |
| `SDP_WALLET_ID`  | The `custodyId` (not `providerId`) of your wallet, printed by the command below |

Never commit `.env` or paste your key into an AI assistant. Selecting text in an editor can share it with some assistants.

```sh
npm run setup -- check
```

This lists your wallets and test USDC balances, then tells you what to do next. It is ready when the last line starts with `Next: Ready`.

### If something fails

| Message                        | What to do                                                                            |
| ------------------------------ | ------------------------------------------------------------------------------------- |
| `401`                          | Check that the whole key is in `.env` and that it was created on the devnet dashboard |
| `403 INSUFFICIENT_PERMISSIONS` | Edit the key and tick the permission named below the error                            |
| `403` about wallet access      | Edit the key and select the wallet under **Access**                                   |
| `400 TRANSACTION_FAILED`       | Check the balance and the dashboard record before sending under a new reference       |
| `429`                          | Wait, then retry with the same reference                                              |
| Anything else                  | Check the dashboard, then ask the organisers                                          |

The optional `setup wallet` command creates another wallet through the API. It needs Wallets **Manage**, and you must then add the new wallet to your key under **Access**. `setup recipient` registers a beneficiary. Both need `--execute`; use the same operation reference on repeat attempts.

## Make your first payment

Substitute the address of a second devnet wallet that should receive the payment for `ADDRESS`. Review the output before adding `--execute`:

```sh
npm run quickstart -- demo-001 ADDRESS 0.10
npm run quickstart -- demo-001 ADDRESS 0.10 --execute
```

Copy the returned transaction signature into `npm run inspect -- SIGNATURE` or open its Explorer link. A missing finalised RPC result is not evidence that a payment failed. Do not send a replacement payment when the result is uncertain.

## Pick a direction

**Payouts:** register each recipient (`npm run setup -- recipient contact-001 ADDRESS --execute`). Copy the returned IDs and address into a local JSON file using the shape in `examples/payout.example.json`. Choose a unique business run reference. `npm run payouts -- run payout.local.json` estimates the batch; append `--execute` after review. `npm run payouts -- status BATCH_ID` shows individual results. A batch may settle in several transactions.

**Invoices:** `npm run invoice -- create inv-001 0.10 EXPIRY` previews a request; replace `EXPIRY` with a future time such as `2027-01-31T18:00:00Z`. The payer needs their own devnet wallet with test USDC. Append `--execute` to create it. Privately send the hosted link to the payer, who must approve payment. `npm run invoice -- status REQUEST_ID` checks provider status and available chain evidence. Do not publish link tokens. Record invoice IDs in your application.

**Subscriptions:** copy `examples/subscription.example.json` to `subscription.local.json` and fill in the registered recipient. `npm run subscription -- create subscription.local.json --execute` stores a schedule; it does not pay. Use `npm run subscription -- status ID` to review terms and its `updatedAt` value. Activate with `npm run subscription -- activate ID UPDATED_AT activation-001 --execute`. The first collection is due on activation by default; check whether it has already been collected before trying a manual collection. `npm run subscription -- collect ID UPDATED_AT collection-001 --execute` requests a due collection only. Cancel with `npm run subscription -- cancel ID cancellation-001 --execute`; check cancellation and approval status. These are outgoing schedules from a managed wallet, not arbitrary charges against external wallets.

## Build your product

Import the functions in `payments/` into your own server-side application. Use a UI if it helps your demo. Do not expose the SDP key to a browser. Add your own business rules, customer experience and approval workflow. The starter deliberately does not solve any product use case. For AI-assisted development, read `AGENTS.md`; optional project MCP configuration connects supported coding assistants to official Solana documentation. See [Solana Skills](https://solana.com/skills) for current setup instructions.

## Submission

Show a working devnet prototype, a public transaction signature, a repository with reproducible instructions and a credible financial use case. Explain who needs it, why existing products are insufficient and how you would deploy it. Cap and Tino score real-world importance, prototype quality, originality, technical and research depth, and commercial or deployment potential. No points merely for running the starter.

## Limits

Devnet test USDC only, ten recipients per demonstration and a 100-USDC per-operation cap. These are example safeguards, not a security boundary or an aggregate budget. No automatic mutation retries. Keep original operation IDs and request inputs. SDP APIs are changing; check the dashboard and current docs when errors occur. Read-only RPC inspection reports finality and optional net credit/reference presence, not comprehensive invoice or ledger verification.
**Validation status:** the tests run offline against synthetic fixtures. The payment workflows and dashboard steps have not yet been validated end to end against a live SDP project, so treat this as a reference implementation and check every result in the dashboard.

Resources: [payments.org](https://payments.org/), [SDP API](https://platform-devnet.solana.com/docs/reference/api), [Solana Pay](https://solana.com/developers/docs/tools/solana-pay), [Request for Startups](https://solana.com/request-for-startups).

## Licence

[MIT](LICENSE).
