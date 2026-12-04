# Alfrd Solana Kit

**Build the future of stablecoins.** A TypeScript starter for Alfrd's Payments & Money Movement track. It sends test USDC on Solana devnet and keeps the risky parts safe. You decide what to build.

## Students: open the hackathon guide first

**`npm run guide` is the front door to the hackathon.** From the kit root, run:

```sh
npm ci
npm run guide
```

You need Node.js 22.18+ and an email address. Nothing here involves real money. The command starts the local server and opens the complete participant guide in your browser; no key or network payment is needed.

Keep that terminal open while you read the guide. When you are ready to build, press `Ctrl+C` to stop the guide server, then run exactly one track command:

```sh
npm run payouts
npm run payments
npm run agents
```

Use the full `npm run ...` command shown above. Each command opens that track's starter. The guide takes you through this path first:

1. **Landing page:** choose a problem and see exactly what the kit provides versus what your team builds.
2. **`/sdp/` and `/guide/quickstart/`:** set up devnet, then preview, send and verify one test-USDC payment.
3. **`/guide/build/`:** choose a starter, study the matching complete example and find the safe extension points for your own product and financial rules.
4. **Standalone starters:** [`/template/payouts/`](http://localhost:8787/template/payouts/), [`/template/invoices/`](http://localhost:8787/template/invoices/) and [`/template/agentic/`](http://localhost:8787/template/agentic/). Each runs in demo mode without a key. Add `?live` after setup. Copy the selected app **and the sibling `templates/shared/` folder** together; see [the template guide](templates/README.md).
5. **`/guide/evidence/`:** shape the demo around the judging criteria and state clearly what your evidence does and does not prove.

Check it worked:

```sh
npm run setup -- check
```

You are ready when the last line starts with `Next: Ready`. Until then it names the next thing to fix.

## Send your first payment

Use the address of a second devnet wallet as `ADDRESS`. The first command only previews. Add `--execute` to send.

```sh
npm run quickstart -- demo-001 ADDRESS 0.10
npm run quickstart -- demo-001 ADDRESS 0.10 --execute
```

Paste the returned signature into `npm run inspect -- SIGNATURE`, or open its explorer link. If the result is unclear, check before sending again. Never send a replacement payment while an outcome is unknown.

## Pick a track

| Track                 | Run                | Start with                                          |
| --------------------- | ------------------ | --------------------------------------------------- |
| Payouts               | `npm run payouts`  | Pay several people in one batch                     |
| Programmable payments | `npm run payments` | Invoices and recurring payments                     |
| Agentic payments      | `npm run agents`   | An agent buys inside a sandbox with pay.sh and x402 |

After using `npm run guide`, stop its server with `Ctrl+C` and run one command from the table. Each command starts the same local server and opens that track's small starter in offline demo mode. Payouts and invoices use your SDP wallet only after setup and adding `?live`. The agent starter is for rehearsal and evidence; actual sandbox purchases still use `npm run agentic` in an interactive terminal. Every operational command is in the reference at the bottom of this page.

## Where things are

| Path                            | What it is                                                 |
| ------------------------------- | ---------------------------------------------------------- |
| `src/payments/`                 | The SDP calls. Import these into your own server.          |
| `src/solana/`                   | Read-only transaction inspection.                          |
| `tools/cli/`                    | The command-line scripts.                                  |
| `integrations/pay-sh/`          | The pay.sh launcher. Agents read `SKILL.md` there.         |
| `examples/stablecoin-ops-desk/` | The local web demo, with a policy file for your own rules. |
| `templates/`                    | Three track apps; copy an app and its shared sibling.      |

How the demo works under the hood, and its limits, are in [LIAM_README.md](LIAM_README.md).

## Ground rules

- Devnet test USDC only. Ten recipients and 100 USDC per operation at most.
- The API key stays on the server. Never put it in the browser, a prompt or Git.
- Commands only send with `--execute`. Preview first.
- Repeat an operation with the same reference. Never pick a new one while the outcome is unknown.
- Transfer states are `processing`, `confirmed`, `finalized` or `failed`. Treat only `finalized` as irreversible, and do not confuse finality with payment attribution.

## Submission

A working devnet demo, a public transaction signature, a repository with a README another person can follow, and a credible financial use case. Cap and Tino score real-world importance, prototype quality, originality, technical and research depth, and commercial or deployment potential. See `/guide/evidence/` for what to show. Running the starter earns no points on its own.

**Validation status:** the tests run offline against synthetic fixtures. The payment workflows have not been validated end to end against a live SDP project, and no paid pay.sh sandbox call has been made. Check every live result yourself.

Building with an AI assistant? Give it [AGENTS.md](AGENTS.md).

## Command reference

<details>
<summary>Every command, by track</summary>

Operational commands preview first and only change state or move test USDC with `--execute`. Setup steps and API-key permissions are on the SDP page opened through `npm run guide`.

### Setup

- `npm run setup -- check` lists your wallets and balances and says what to do next.
- `npm run setup -- wallet PROVIDER REFERENCE` creates another wallet. It needs the Wallets **Manage** permission, and you must then add the new wallet to your key under **Access**.
- `npm run setup -- recipient REFERENCE ADDRESS` registers a beneficiary.

### First payment and inspection

```sh
npm run quickstart -- demo-001 ADDRESS 0.10
npm run quickstart -- demo-001 ADDRESS 0.10 --execute
npm run inspect -- SIGNATURE
npm run inspect -- SIGNATURE ADDRESS 0.10
```

The second `inspect` also checks the recipient's credit. A missing finalised RPC result is not evidence that a payment failed.

### Payouts

1. Register each recipient: `npm run setup -- recipient contact-001 ADDRESS --execute`.
2. Copy the returned IDs and address into a local JSON file shaped like `tools/cli/payout.example.json`.
3. Choose a unique business run reference.
4. `npm run payouts:cli -- run payout.local.json` estimates the batch. Append `--execute` after review.
5. `npm run payouts:cli -- status BATCH_ID` shows each recipient's result.

A batch may settle in several transactions, and each failed recipient shows its reason. A run reference never pays twice, so retry failed recipients from the dashboard.

### Invoices

- `npm run invoice -- create inv-001 0.10 EXPIRY` previews a request. Replace `EXPIRY` with a future time such as `2027-01-31T18:00:00Z`.
- Append `--execute` to create it, then send the hosted link to the payer privately. Do not publish link tokens.
- `npm run invoice -- status REQUEST_ID` checks provider status and any chain evidence.

The payer needs their own devnet wallet with test USDC. Record invoice IDs in your application.

### Subscriptions

These are outgoing schedules from a managed wallet, not charges against external wallets. Copy `tools/cli/subscription.example.json` to `subscription.local.json` and fill in a registered recipient.

```sh
npm run subscription -- create subscription.local.json --execute
npm run subscription -- status ID
npm run subscription -- activate ID UPDATED_AT activation-001 --execute
npm run subscription -- collect ID UPDATED_AT collection-001 --execute
npm run subscription -- cancel ID cancellation-001 --execute
```

- `create` stores a schedule and does not pay. `status` shows its terms and `updatedAt`.
- The first collection is due on activation by default. Check whether it was already collected before trying `collect`, which only requests a due collection.
- Cancelling also works before activation. `status` then shows `tokenApproval`. Check it ends up `revoked`, or `kept` only because another schedule still uses it. A paused schedule shows `pausedReason`.

### Agentic payments

Install the official [pay CLI](https://pay.sh/docs/toolchain/install), then start a session from a real terminal:

```sh
pay --version
npm run agentic
```

The launcher is pinned to the tested `pay 0.17.0`. It forces the funded sandbox and x402, and refuses CI, non-interactive terminals, `NO_DNA` and inherited `PAY_*` variables. pay.sh owns a separate ephemeral wallet and shows each payment for approval. Check the service, recipient, amount and network before you approve, and stop if a quote is unclear or changes.

The launcher keeps the terminal rather than piping `pay` into the web demo, because pay 0.17.0 has no stable quote-binding interface. A browser preview must never imply it authorises a later, different x402 challenge.

### Retrying safely

- Repeat an operation with the same reference and the same inputs. Never choose a new reference while the outcome is unknown.
- SDP keeps idempotency keys for 24 hours. Transfers, payout batches and subscriptions still recognise their reference after that. Invoices and recipient registrations do not, so repeating `invoice create` a day later makes a second invoice.
- A new or rotated API key does not inherit this protection. Check the original record before repeating anything sent with the old key.

</details>

## Licence

[MIT](LICENSE).
