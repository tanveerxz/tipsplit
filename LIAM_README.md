# Liam's readme: understand this repo deeply

For Liam and any AI agent working with him. The student README is short on purpose. This file is the long version: what the repo is, how it is wired, what is proven, what is not, and how to help a stuck team without breaking anything.

## 1. The event in one paragraph

Alfrd's fintech hackathon, Solana track: **Payments & Money Movement (powered by Solana)**, a 5.5-hour version of Solana's "Build the future of stablecoins". Most of the room is finance and business students, not engineers. Three tracks are in scope:

1. **Payouts:** split one payment across many recipients.
2. **Programmable payments:** invoices and recurring payments.
3. **Agentic payments:** an AI agent pays per call with pay.sh and x402.

Reconciliation was dropped. Judging is Cap's set and unchanged: real-world importance, quality of prototype, originality, technical and research depth, commercial or deployment potential. "Done" means a working devnet demo, a repo with a README and a transaction anyone can look up on an explorer. Our role on the floor, in Alfrd's words: wallets, test SOL and USDC, and devnet payments. The starter must never be what wins: teams are scored on research, use case, execution and commercial potential.

## 2. The one idea to hold onto: two separate rails

|            | SDP rail                                    | pay.sh rail                              |
| ---------- | ------------------------------------------- | ---------------------------------------- |
| Tracks     | Payouts, invoices, subscriptions, transfers | Agentic payments                         |
| Network    | Solana devnet                               | Hosted Surfpool sandbox                  |
| Wallet     | An SDP custody wallet the team creates      | An ephemeral wallet `pay` creates itself |
| Credential | `SDP_API_KEY` in `.env`, server-side only   | None                                     |
| Code       | `src/payments/`                             | `integrations/pay-sh/agentic.ts`         |

They never share keys, wallets, addresses or balances. A sandbox payment is not an SDP payment. Most "it doesn't work" reports are one of these mix-ups.

**SDP** (Solana Developer Platform, `platform-devnet.solana.com`) holds the wallet, signs and tracks payments. Teams sign up themselves; the `/sdp/` page walks them through it.

**Identifier traps** (the top source of confusion):

- `custodyId` (`cwlt_...`) is SDP's ID for a wallet. `SDP_WALLET_ID` must be this.
- `providerId` (`privy_...`) is the wallet provider's ID. Balance reads use it. It is **not** the custody ID.
- The public address is what you send USDC to.
- Devnet USDC mint is fixed: `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`. SDP pays the fee for Privy wallets, so teams need USDC but no SOL.

## 3. Repo map

| Path                            | Role                                                                                                                          |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `src/payments/`                 | **The kit.** Typed, minimal SDP calls. Teams import these server-side.                                                        |
| `src/solana/transactions.ts`    | Read-only RPC inspection (finality, net credit, reference presence).                                                          |
| `tools/cli/`                    | Command-line scripts. Everything previews first and only acts with `--execute`.                                               |
| `integrations/pay-sh/`          | `agentic.ts` launcher for the pay.sh sandbox, and `SKILL.md` for agents.                                                      |
| `examples/stablecoin-ops-desk/` | The local web demo: handler, server, operations, intents, readiness, evidence, policy, and `public/` pages.                   |
| `templates/`                    | Three standalone track starters (payouts, invoices, agentic) plus `shared/` helpers and an in-memory demo mode.               |
| `tests/`                        | Offline tests by module (`kit`, `cli`, `web`, `agentic`, `template`) and shared `helpers/` (fake SDP, fixtures, test server). |
| `tools/build-code-views.ts`     | Cuts real source into the site's code views and copies the template helper.                                                   |

### `src/payments/` (the kit)

| File               | What it does                                                                                                                   |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| `client.ts`        | `createClient`, fixed devnet origin, `ApiError`, `operationKey` (the idempotency key).                                         |
| `values.ts`        | Parsing and money: `units`, `formatUnits`, `demoAmount`, `address`, `signature`, `DEMO_MAX`, `USDC_MINT`. **No floats, ever.** |
| `wallets.ts`       | `wallets`, `getWallet`, `balance`, `createWallet`.                                                                             |
| `transfers.ts`     | `sendPayment`, `getTransfer`.                                                                                                  |
| `recipients.ts`    | `registerRecipient`, `checkRecipient`.                                                                                         |
| `payouts.ts`       | `preparePayout`, `estimatePayout`, `executePayout`, `getPayout`.                                                               |
| `invoices.ts`      | `createInvoice`, `invoiceStatus`, `getInvoice`.                                                                                |
| `subscriptions.ts` | create, activate, collect, cancel, status. Outgoing schedules from a managed wallet.                                           |

## 4. How a payment moves: typed operations

The web demo routes transfers, payouts, invoices and subscriptions through one pattern in `examples/stablecoin-ops-desk/operations.ts`:

1. **Parse** the input into a typed shape. Amounts stay decimal strings.
2. **Preview** returns the exact values plus a single-use approval token bound to that input (5-minute expiry). A preview sends nothing and writes nothing.
3. **Approve** with `POST /api/ops/execute { token }`.
4. **Save the intent** to `runs/intent-KIND-REFERENCE.json` _before any SDP call_.
5. **Execute under a per-reference lock**, so two clicks cannot both send.
6. **Settle:** accepted, `unknown` (no answer from SDP) or `error`.

Rules this enforces:

- The saved input hash makes a reused reference with different terms a **409**, not a new payment.
- A repeat of the same reference resumes the same operation with the same idempotency key. It never creates a second one.
- `unknown` means check before doing anything else. There is **no exactly-once claim**.
- The invoice payer link is returned once and never stored or logged.
- Subscription actions bind the `updatedAt` the operator reviewed. A stale approval is refused.
- `policy.ts` is the extension point for a team's own rules. It runs at preview and again at approval, for transfers.

SDP keeps idempotency keys for 24 hours. Transfers, batches and subscriptions still recognise their reference after that. **Invoices and recipient registrations do not**, so repeating `invoice create` a day later makes a second invoice. A rotated API key does not inherit protection.

## 5. Routes (all on the example server, `localhost` only)

| Route                                                                                                                   | Purpose                                                              |
| ----------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `GET /api/readiness`                                                                                                    | Ten-state read-only check. Always available.                         |
| `POST /api/transfers/preview`                                                                                           | Preview one transfer.                                                |
| `POST /api/payouts/preview`, `/api/invoices/preview`, `/api/subscriptions/preview`, `/api/subscription-actions/preview` | Preview the other kinds.                                             |
| `POST /api/ops/execute`                                                                                                 | Run any approved token.                                              |
| `GET /api/transfers/REF`, `/api/payouts/REF`, `/api/invoices/REF`, `/api/subscriptions/REF`                             | Refresh status from SDP and save it.                                 |
| `GET /api/state`, `GET /api/intents`, `GET /api/evidence`                                                               | Wallet and recent transfers, raw intents, sanitised evidence export. |
| `POST /api/evidence/import`, `GET /api/imported-evidence`                                                               | Pasted pay.sh sandbox evidence, always stored as unverified.         |

Everything except readiness and the evidence routes returns 503 until `npm run setup -- check` passes. Pages are served from an explicit allowlist (`PAGE_FILES` in `handler.ts`), so a new page needs an entry there.

Security posture: the server only accepts requests addressed to its own host and origin (so a hostile page cannot drive it), POSTs must be JSON and under 8 KB, and the CSP allows same-origin scripts and styles only. The key never reaches the browser.

## 6. The website

`npm run guide` starts the local server and opens the guide. `npm run payouts`, `npm run payments` and `npm run agents` open the three copyable starters. `npm run web` remains the no-auto-open server command. All serve, on `localhost:8787`:

- `/` landing page, `/guide/` event brief, `/guide/quickstart/`, `/guide/build/` (extension map), `/guide/evidence/` (what to show judges), `/guide/solana-basics/`
- `/sdp/` the setup walkthrough (the main unblocker)
- `/examples/approval-workspace/`, `/examples/payouts/`, `/examples/programmable-payments/`, `/examples/agentic-payments/`
- `/template/payouts/`, `/template/invoices/`, `/template/agentic/` (demo mode by default, `?live` for the real routes)

**Generated files. Do not hand-edit:**

- `public/code-view.js`: a vendored CodeMirror bundle (esbuild).
- `public/code/excerpts.json`: code views cut from real source by `tools/build-code-views.ts`.
- `templates/shared/kit.js`: a verbatim copy of `public/lib.js`.

After changing source that a code view quotes, or `lib.js`, run `npm run build:web`. `npm test` fails on drift.

The nav is duplicated across the HTML pages on purpose (the CSP rules out includes). A test checks every page carries the same nav.

## 7. What is proven and what is not

**Proven (offline):** the full test suite against an in-memory SDP (`tests/helpers/fake-sdp.ts`) covers the routes, status and finality handling, retries, unknown outcomes, partial payout failure, the invoice link never persisting, the evidence export, the readiness states, the pages and assets, the template's demo server matching the real route shapes, and the pay.sh launcher's refusals.

**Not proven:** nothing has run against a live SDP project. No paid pay.sh sandbox call has been made. The fake SDP is our reading of the API, so a real run may differ. Say this plainly to teams and to organisers. Do not call the workflows "validated".

**The first job before the day is a live check** (see section 14): `npm run setup -- check`, then a 0.10 test USDC transfer, a three-recipient payout, an invoice, and a subscription that is activated and cancelled. Preview each, execute only with approval, and write down every difference from the fake.

### Tests, and how they help integrators

Tests run in about two seconds with no network, no key and no funds: `npm test` (add `npm run test:coverage` for a report). They are split by module so a change finds its tests quickly:

| Folder            | Covers                                                                                              |
| ----------------- | --------------------------------------------------------------------------------------------------- |
| `tests/kit/`      | `src/payments` and `src/solana`: values, client, transfers, payouts, invoices, subscriptions, audit |
| `tests/cli/`      | Command helpers: `--execute` gating, input files, exit codes, error advice                          |
| `tests/web/`      | Typed operations, intent store, handler guards, readiness, evidence, pages, code views, end to end  |
| `tests/agentic/`  | The pay.sh launcher's refusals and the SKILL.md contract                                            |
| `tests/template/` | The copyable template, and that its demo server matches the real routes                             |
| `tests/helpers/`  | `fake-sdp.ts` (in-memory SDP), `fixtures.ts` (addresses, wallet, rows), `server.ts` (`startApp`)    |

What this gives someone building on the kit:

- **A test kit, not only tests.** `startApp()` runs the real handler on a real socket against the fake SDP. A team can copy `tests/helpers/`, point it at their own routes or policy, and check a change in seconds without a key.
- **A seam for fakes.** Every payment function takes an injected `Client`, so product code is tested with `fake().client` and never needs a live call.
- **The contract in executable form.** Tests state what an integration must keep: a preview sends nothing; an approval works once; a repeat does not resend; an unknown outcome keeps its reference; the invoice link is never stored; a reference cannot be reused for different terms.
- **Parity for the template.** The demo server is compared to the real handler's response shapes, so a demo-mode page cannot drift from the live one.
- **Drift guards.** Generated code views and `kit.js` fail the suite when stale.

The fake is our reading of the API, not the API. Live checks are reported separately.

## 8. Running it

```sh
npm ci
cp .env.example .env     # then fill in SDP_API_KEY, SDP_PROJECT_ID, SDP_WALLET_ID yourself
npm run guide            # opens the participant guide
npm run setup -- check   # read-only: says what to fix next
```

Gate before any change is shared: `npm run format:check`, `npm run typecheck`, `npm test`, `git diff --check`. Node 22.18+; TypeScript runs through Node's type stripping, so no build step for `.ts`.

## 9. Conventions (so you do not fight the repo)

- **Naming:** kebab-case files, camelCase functions, PascalCase types, UPPER_SNAKE_CASE constants.
- **Minimal dependencies, one small TypeScript package.** No framework, database, smart contract or reconciliation engine. Do not implement x402 here: agentic uses the official `pay` CLI.
- **Comments only for non-obvious protocol or security invariants.** No comments that restate code.
- **Money:** UI values are decimal strings, code uses base-unit bigint. Never mix. Never floats.
- **Finality:** preserve `processing`, `confirmed`, `finalized` and `failed`; only `finalized` is irreversible. Provider acceptance and attribution remain separate questions.
- **Offline tests use an injected fetch or `Client`.** They never spend test funds.
- **New operation kinds** follow `operations.ts`: parse, preview token, save intent, execute under a lock. Add the kind to `KINDS` in `intents.ts`.
- **Check the real API before changing a route or request body.** Use SDP's current devnet API reference. The OpenAPI contract wins over memory.

## 10. Rules for an agent working here

- **Never open, print or search `.env`.** Check configuration with `npm run setup -- check` or `GET /api/readiness`.
- **Never run a command with `--execute`, or approve a payment, without the participant's explicit go-ahead for that one action.** Preview first.
- Do not commit, push or deploy without being asked.
- Keep keys out of prompts, logs, client bundles and Git.
- Do not describe the payment workflows as proven live.
- Imported agentic evidence is unverified. Provider status, on-chain success and payment attribution are three different guarantees; say which one you are showing.

## 11. Helping a stuck team

Start with the readiness panel in the Approval workspace, then the table in section 14, which maps each readiness state to a fix. Quick triage:

| Symptom                                 | Likely cause                                                                                                                                                                   |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `403 INSUFFICIENT_PERMISSIONS`          | The API key lacks a permission. The error names it. Edit the key.                                                                                                              |
| `403` about wallet access               | The key is not scoped to the wallet. Add it under **Access**.                                                                                                                  |
| Balance reads fail or show zero         | Wrong ID. Balances need `providerId`, `SDP_WALLET_ID` needs `custodyId`.                                                                                                       |
| `Next:` line says fund the wallet       | Circle faucet (USDC, Solana Devnet) has per-address limits.                                                                                                                    |
| Agent "payment" has no devnet signature | It ran on the pay.sh sandbox, a different rail. Judges want a public devnet transaction, so an agentic team needs an SDP flow too, or confirm the requirement with the judges. |
| Outcome unclear                         | Do **not** send again. Check status, keep the same reference.                                                                                                                  |
| Agentic launcher refuses                | It needs an interactive terminal and `pay` 0.17.0, and refuses `CI`, `NO_DNA` and any `PAY_*` variable.                                                                        |

## 12. Known limits and honest gaps

- Not validated live (section 7).
- Limits are demo safeguards, not a security boundary: ten recipients and 100 USDC per operation.
- The agentic page cannot start a process from the browser by design. Pay 0.17.0 has no stable quote-binding interface, so a browser preview must never imply it authorises a later x402 challenge.
- Evidence export reports what the provider said. It is not on-chain proof or proof of who paid.
- SDP's API is changing. When something breaks, check the dashboard and the current docs before the code.

## 13. Reading order for an agent

1. [AGENTS.md](AGENTS.md) and [CLAUDE.md](CLAUDE.md) (the rules).
2. `src/payments/values.ts`, `client.ts`, `transfers.ts` (the primitives).
3. `examples/stablecoin-ops-desk/operations.ts` and `intents.ts` (the pattern).
4. `examples/stablecoin-ops-desk/handler.ts` (the routes and the guard).
5. `tests/helpers/fake-sdp.ts`, `tests/web/operations.test.ts`, `tests/web/e2e.test.ts` (the contract in executable form).
6. [integrations/pay-sh/SKILL.md](integrations/pay-sh/SKILL.md) for the agentic track.

## 14. Day-of runbook

Participants sign up for their own SDP projects, and `/sdp/` walks them through it. Both facilitators present the walkthrough and then walk the room.

### Before the event

- [ ] Open `platform-devnet.solana.com` and confirm sign-up works with a fresh account. Check that a project, a wallet-scoped API key and a wallet can be created.
- [ ] Run `npm install`, `npm run format:check`, `npm run typecheck` and `npm test` on a clean checkout. All must pass.
- [ ] Run `npm run web` and open every page from the nav. Check the readiness panel shows "Needs setup" without a key and does not error.
- [ ] Confirm the Circle faucet (`faucet.circle.com`, USDC on Solana Devnet) is up, and note its per-address limit.
- [ ] If anyone will try agentic payments, install `pay` 0.17.0 and run `npm run agentic` once in an interactive terminal.
- [ ] Run the live checks in the next section once with an organiser key, and write down the result. Until that is done, say the payment flows are not validated live.

### Live check (organiser, with approval for each step)

Put your own key in `.env`. Do not paste it into chat, tickets or screenshots.

1. `npm run setup -- check` reports ready.
2. Preview `npm run quickstart -- demo-001 ADDRESS 0.10`. Check the output. Run it again with `--execute` only when you mean to send.
3. Preview a three-recipient payout. Execute it.
4. Create an invoice. The payer link appears once and is never stored.
5. Create a subscription, activate it, then cancel it and check the approval state.

### On the day

Both of us present the walkthrough below and then walk the room. Ask each team which track and which example they started from, and check every team reaches a first finalized devnet transaction or has a plan for one.

### Walkthrough

1. Sign up at `platform-devnet.solana.com` and create a project.
2. Create a wallet-scoped API key. One key per team. Never share a key.
3. Put the key in `.env`, then run `npm run setup -- check`.
4. Create a wallet, copy its address and request USDC from the faucet.
5. Preview a 0.10 payment, approve it, and open the explorer link.

### A participant is blocked

The workspace readiness panel shows one of these states. Start with it.

| State                          | What it means                     | What to do                                                                             |
| ------------------------------ | --------------------------------- | -------------------------------------------------------------------------------------- |
| `configuration_missing`        | No API key, or no project ID.     | Fill `.env`, then restart the server.                                                  |
| `invalid_credentials`          | SDP rejected the key.             | Check the key belongs to this project. Make a new one. Restart.                        |
| `wallet_not_selected`          | No wallet chosen.                 | Run `npm run setup -- wallet PROVIDER REFERENCE` (preview first).                      |
| `wallet_inaccessible`          | The key cannot see that wallet.   | The wallet and key must be in the same project. Check the wallet ID is the custody ID. |
| `insufficient_permissions`     | The key lacks a permission.       | Recreate the key with the permissions the SDP page lists.                              |
| `wallet_execution_unavailable` | The wallet cannot sign transfers. | Use a wallet the key can execute from.                                                 |
| `insufficient_funds`           | Not enough devnet USDC.           | Faucet. If it refuses, wait for the limit to reset or ask the organisers.              |
| `provider_unavailable`         | SDP is down or slow.              | Wait. Do not retry payments by hand. Check status first.                               |
| `network_unavailable`          | The participant's connection.     | Check the network.                                                                     |

Most common mix-ups: custody ID versus provider wallet ID, and a pay.sh sandbox wallet versus an SDP wallet.

### If a payment's outcome is unknown

Do not create a replacement payment. Check the operation status, and then the SDP dashboard. A repeat of the same reference reuses the same idempotency key.

### What to tell participants about validation

The payment workflows pass offline tests against a fake SDP. They have not been validated end to end against a live SDP project. Say so.

### After the event

- Cancel any demo subscriptions and check their approval state.
- Rotate or delete the organiser API keys.

## 15. Resources

[payments.org](https://payments.org/), [SDP API](https://platform-devnet.solana.com/docs/reference/api), [pay.sh](https://pay.sh/), [x402](https://docs.x402.org/), [Solana Pay](https://solana.com/developers/docs/tools/solana-pay), [Request for Startups](https://solana.com/request-for-startups), [Solana Skills](https://solana.com/skills).
