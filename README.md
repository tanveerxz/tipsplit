# TipSplit

Weekly tip pooling for UK restaurants, with a record staff can check and a payout they can trace.

Tracks: Alfrd x Solana "Money That Moves", ElevenLabs "Money Talks", n8n "Flow State".

> **Status:** live devnet payouts work. Week 2026-W49 was paid to all four staff wallets in one batch, finalized on Solana devnet ([transaction](https://explorer.solana.com/tx/46zc6PdCxKiaXa5aXguuHHKaSxX239QoWGZCB1umPofwVUX5ba7NXtny92dPkpDaiep9NR9ydy85yQNQkZu4xofk?cluster=devnet)). MOCK mode (`TIPSPLIT_MOCK` unset) is kept for rehearsals: mock payments move no money and are labelled MOCK. See [Mock mode](#mock-mode).

## What it does

Many UK restaurants pool card tips each week and split them in a spreadsheet that staff cannot check. The Employment (Allocation of Tips) Act 2023 expects fair allocation, written records, and that staff can see how tips were split.

TipSplit does this:

1. **n8n** reads the week's card tips and staff hours from a Google Sheet, computes the split, sends the week to TipSplit and checks TipSplit gets the same split. It never sends money.
2. The manager reviews the split on the Payouts page and approves. **One Solana devnet batch payout** sends test USDC to every staff wallet. A paid week is locked.
3. The week reference, `tips-<site>-<week>` (for example `tips-lantern-2026-W49`), is the batch reference and idempotency key. A week can never be paid twice.
4. Staff ask an **ElevenLabs** voice agent "why did I get less this week?". It answers with its sources (rota hours, role points, tip total, transaction) and can log a dispute for the manager.

Pages:

- Payouts (manager): http://localhost:8787/template/tipsplit/ : preview and approve a week, every week's status and records CSV, payout wallet balance, accept or reject disputes.
- Rota and tips (manager): http://localhost:8787/template/tipsplit/setup.html : add a week's hours, notes and tip pool; edit staff, role points and wallets. Paid weeks are read-only.
- Staff: http://localhost:8787/template/tipsplit/staff.html : my weeks, amounts, transactions, my disputes and their outcome, and the voice agent.
- Product and pricing: http://localhost:8787/template/tipsplit/home.html : flat price per site, never a cut of tips. Billing is not live in this build.

Working data starts as a copy of `data/tipsplit.json` and is saved in `runs/tipsplit/data.json` (gitignored) as the manager or n8n edits it. A paid week keeps the staff list and rota it was paid with, so its record cannot be rewritten.

All data is synthetic: The Lantern, Hackney is a made-up restaurant, with four made-up staff and two weeks (2026-W48, 2026-W49) in `data/tipsplit.json` and `data/sheets/*.csv`.

## Who pays and who receives

- **Pays:** the restaurant's SDP devnet wallet (`SDP_WALLET_ID`), funded with test USDC.
- **Receives:** each staff member's Solana devnet wallet, listed in the staff sheet. In the demo these are four SDP sandbox wallets created for the synthetic staff, so every payout is visible in the SDP dashboard.

## Where Solana is used

TipSplit makes **one batched devnet USDC payout per week** through the Alfrd Solana Kit, which calls the Solana Developer Platform (SDP). Code: `examples/tipsplit/live.ts`, using only the kit's `src/payments/` functions.

- **Payer:** the restaurant's SDP devnet wallet (`SDP_WALLET_ID`). **Recipients:** each staff wallet, registered once as an SDP recipient (`registerRecipient`) and cached in `runs/tipsplit/live-recipients.json`.
- **Token:** test USDC, devnet mint `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`. No real money. The kit caps a batch at 10 recipients and 100 test USDC.
- **Week ID as batch reference:** `tips-<site>-<week>`, for example `tips-lantern-2026-W49`, is the batch `externalId` and the scope of the SDP idempotency key. Each line is `tips-<week>-<staff>`.
- **Ledger check before sending:** `runs/tipsplit/live-ledger.json` maps each week reference to its batch. Execute is serialised per week, and the ledger is read before any send.
- **Repeat:** if the week is recorded as `sent`, execute returns the existing batch with `alreadyPaid: true` and sends nothing. SDP's idempotency on the same reference is a second guard.
- **Insufficient funds:** the wallet balance is checked before sending. If it is short: "Insufficient test USDC", nothing sent, nothing recorded.
- **Unknown outcome:** a timeout, a dropped connection or a batch response that does not match the plan is never retried and never gets a new reference. The ledger marks the week `check` (with the batch ID if SDP returned one), the page says "check before retrying", and that week stays locked until someone checks it in the SDP dashboard.
- **Status and proof:** `getPayout` gives per-recipient status and the transaction signature, shown as a devnet Explorer link: `https://explorer.solana.com/tx/<signature>?cluster=devnet`. Check one with `npm run inspect -- <signature>`.

**Devnet transaction, week 2026-W49:** [`46zc6PdC...`](https://explorer.solana.com/tx/46zc6PdCxKiaXa5aXguuHHKaSxX239QoWGZCB1umPofwVUX5ba7NXtny92dPkpDaiep9NR9ydy85yQNQkZu4xofk?cluster=devnet)

- Full signature: `46zc6PdCxKiaXa5aXguuHHKaSxX239QoWGZCB1umPofwVUX5ba7NXtny92dPkpDaiep9NR9ydy85yQNQkZu4xofk`
- Batch `xbatch_c1696d42-bfed-41be-9e54-b264551e5aba`, reference `tips-lantern-2026-W49`, 9.000000 test USDC.
- One transaction, four recipients: Amara 3.071858, Priya 1.347305, Tom 2.425149, Kwame 2.155688 test USDC.
- Checked with `npm run inspect -- <signature> <address> <amount>` for each recipient: `finalized-success`, `matchesExpected: true`.

A second approval of 2026-W49 returns this batch as "Already paid" and sends nothing.

**Devnet transaction, week 2026-W48:** [`51fdeeZU...`](https://explorer.solana.com/tx/51fdeeZUywbymrki4NMcZLcCveS1MUgxGjbdhKG4rJWJ261Fa51nhuS97dkSnnMTqQ5Xm46YE93L6c6ZYPL4gMK3?cluster=devnet), batch `xbatch_39774e94-839a-46fb-a7c0-c068d7a35a69`, reference `tips-lantern-2026-W48`, 8.400000 test USDC to the same four wallets, approved on the Payouts page after the n8n sync.

## How to run

Node 22.18 or newer is recommended. It also works on Node 22.17, because the npm scripts pass `--experimental-strip-types`.

```sh
npm ci
npm run tipsplit        # starts on http://localhost:8787, MOCK payouts by default
npm run test:tipsplit   # split rule, mock and live backend tests (offline, no funds)
```

Settings (put them in `.env`, never commit it):

| Variable                                         | What it does                                                                                                   |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `TIPSPLIT_MOCK`                                  | Mock payouts. On unless set to `0`.                                                                            |
| `TIPSPLIT_TOOL_KEY`                              | Shared key that n8n and ElevenLabs send in the `X-TipSplit-Key` header. Tunnel routes are off until it is set. |
| `TIPSPLIT_AGENT_ID`                              | Public ElevenLabs agent ID for the widget on the staff page.                                                   |
| `TIPSPLIT_MOCK_FAIL`                             | Name of a staff member whose MOCK payment fails, to demo the failure state, for example `Tom Byrne`.           |
| `WEB_PORT`                                       | Port, default `8787`.                                                                                          |
| `SDP_API_KEY`, `SDP_PROJECT_ID`, `SDP_WALLET_ID` | The kit's SDP settings, needed for live mode only. See the kit guide below.                                    |

Live mode: set `TIPSPLIT_MOCK=0`. It needs the three SDP settings, a wallet with test USDC and a little SOL (`npm run setup -- check` must end with `Next: Ready`), and staff wallets in `data/tipsplit.json` that are devnet wallets you control.

### Tunnel for n8n and ElevenLabs

n8n and ElevenLabs need a public URL. For example:

```sh
cloudflared tunnel --url http://localhost:8787
```

Through the tunnel, only `/api/tips/*`, `/api/voice/*` and `POST /api/tipsplit/weeks` answer, and only when the request has the header `X-TipSplit-Key: <your TIPSPLIT_TOOL_KEY>`. Everything else returns 403. Open the manager and staff pages on `localhost`, not through the tunnel. A quick tunnel gets a new URL each time it starts, so update n8n and ElevenLabs when it changes.

### n8n

1. In n8n, import `n8n/tipsplit-workflow.json` (Workflows, Import from file, or paste the JSON on an empty canvas). `node n8n/build-workflow.cjs . SHEET_ID TUNNEL_URL` writes a filled copy to `n8n/tipsplit-workflow.local.json` (gitignored).
2. On the **Week** node set `week`, `baseUrl` (your tunnel URL) and `managerUrl`.
3. Add a Header Auth credential with name `X-TipSplit-Key` and your key as the value, and select it on the three HTTP Request nodes. Add a Google Sheets credential to the four Sheets nodes.
4. Run it. For an unpaid week it sends the week to TipSplit, checks the split matches and ends at **Approve in TipSplit** with a link to the Payouts page. For a paid week TipSplit refuses the update and the workflow writes each payment to the sheet's Payouts tab.

Slack is optional: two Slack notification nodes ship switched off. Staff and wallets can only change on the Rota and tips page, never from n8n, so a leaked key cannot redirect a payout. The split rule in the n8n Code node is the same source as `examples/tipsplit/split.js`.

### ElevenLabs voice agent

Follow [`elevenlabs/agent.md`](elevenlabs/agent.md): first message, system prompt, dynamic variables (`staff_name`, `latest_week`, `previous_week`, filled in by the staff page) and the three server tools. Tool JSON in the dashboard's **Edit as JSON** layout is in [`elevenlabs/tools.json`](elevenlabs/tools.json); `node elevenlabs/build-tools.cjs TUNNEL_URL SECRET_ID` fills it in. Store the key as an ElevenLabs secret, then put the agent ID in `TIPSPLIT_AGENT_ID`.

## The split rule

- Each person's weight is **hours x role points**. Share = their weight / everyone's weight x the pool.
- Money is handled in whole USDC base units (**6 decimals**), with no floating point. Each share is rounded down, and the **rounding remainder goes to the largest share**, so the split adds up exactly to the pool.
- At most **10 recipients** per week, and at most **100 test USDC** per week.
- Staff with a missing or invalid wallet keep their share, but it is **held**, not paid.

Example from the seed data, Priya Shah (Server, 10 points):

| Week     | Hours | Pool      | Share | Amount        |
| -------- | ----- | --------- | ----- | ------------- |
| 2026-W48 | 32    | 8.40 USDC | 22.9% | 1.925501 USDC |
| 2026-W49 | 20    | 9.00 USDC | 15.0% | 1.347305 USDC |

In 2026-W49 her Friday and Saturday evening shifts were covered by Tom Byrne, so the pool went up but her share went down.

## What happens on a repeat payment

- Paying the same week again returns the existing batch marked **"Already paid"**. No second payment is sent.
- The week reference is the idempotency key, so this holds even if the manager clicks twice or two tabs approve at once.
- A paid week is locked: its rota, tip pool and staff list cannot be edited, from the page or from n8n.
- A preview token is **single use** and **expires after 10 minutes**. Approving needs a fresh preview, so an old approval cannot be replayed.

## What happens on a failed payment

- Each recipient has their own status. The batch shows `confirmed`, `failed` or `partially_failed`.
- A failed recipient is shown with the error and the message **"check before retrying"**.
- If the outcome is unknown (for example a timeout), TipSplit never sends again automatically and never makes a new reference. Check the existing batch first.
- Staff with a missing wallet are **held and flagged** for the manager. Everyone else is paid.
- To see the failure state in MOCK mode, start with `TIPSPLIT_MOCK_FAIL="Tom Byrne"`.

## API

The pages call these on localhost. n8n and ElevenLabs call `/api/tips/*` and `/api/voice/*` through the tunnel with the `X-TipSplit-Key` header. All POST bodies are JSON.

| Method and path                 | Body                                                                   | Returns                                                                                                                 |
| ------------------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `POST /api/tips/preview`        | `{ "week": "2026-W49" }`                                               | The split, payable and held totals, a single-use `previewToken` (10 minutes), and `alreadyPaid` if the week ran before. |
| `POST /api/tips/execute`        | `{ "previewToken": "..." }`                                            | The batch. If the week reference already ran: the existing batch with `alreadyPaid: true`, nothing sent.                |
| `GET /api/tips/:week`           |                                                                        | The batch for that week with per-recipient status, signature and Explorer link, or 404 "Not paid yet".                  |
| `POST /api/voice/get_payout`    | `{ "name", "week" }`                                                   | Hours, role points, amount, share, pool, payout status, and a `sources` block for each number.                          |
| `POST /api/voice/compare_weeks` | `{ "name", "week_a", "week_b" }`                                       | Both weeks, the change in amount and hours, and a plain explanation.                                                    |
| `POST /api/voice/raise_dispute` | `{ "name", "week", "claimed_hours", "reason" }`                        | The logged dispute. No money moves.                                                                                     |
| `POST /api/tipsplit/weeks`      | `{ "week", "total", "source", "rota": [{ "name", "hours", "note" }] }` | Adds or updates an unpaid week. A paid week returns 409. Used by the Rota and tips page and by n8n.                     |

Local only (pages on localhost, never through the tunnel):

- `GET /api/tipsplit/overview`: every week with its split, batch and lock, staff and disputes.
- `GET /api/tipsplit/config`: site, weeks, staff names, mock flag, agent ID and the payout wallet's address and test USDC balance.
- `GET /api/tipsplit/records.csv?week=`: the allocation record for one week, or all weeks without `week`. Cells that start like a formula are prefixed with `'`.
- `POST /api/tipsplit/staff` with `{ "staff": [{ "name", "role", "points", "wallet" }] }`: at most 10, unique names and wallets.
- `POST /api/tipsplit/disputes/:id` with `{ "decision": "accepted" | "rejected", "note" }`. Accepting on an unpaid week sets the rota hours to the claimed hours; on a paid week it is recorded to settle in a later pool. No money moves.
- In MOCK mode, `POST /api/tipsplit/mock/reset` clears mock batches between demo takes.

## Built today

- The split rule (`examples/tipsplit/split.js`) and its tests (`tests/tipsplit/`).
- Synthetic seed data (`data/tipsplit.json`) and sheet CSVs (`data/sheets/`).
- The TipSplit server: `server.ts` (wiring), `app.ts` (routes, tunnel key guard, records CSV), `data.ts` (editable weeks and staff, paid weeks locked), `disputes.ts` (raise, accept, reject), `tips.ts` (payout contract and voice answers).
- The live devnet payout backend (`examples/tipsplit/live.ts`): ledger, single-use preview tokens, balance check, unknown-outcome lock.
- The MOCK payout backend (`examples/tipsplit/mock.ts`) for rehearsals.
- Payouts, Rota and tips, Staff and Product pages (`templates/tipsplit/`).
- The n8n workflow and its generator (`n8n/`).
- The ElevenLabs agent setup and tool generator (`elevenlabs/`).

## Reused

From the [Alfrd Solana Kit](https://github.com/trilltino/alfrd-solana-kit), MIT licence, copyright (c) 2026 trilltino. Thank you.

- `templates/shared/` (`kit.js`, `workflow.js`, `base.css`), unchanged.
- `templates/payouts/` as the base for `templates/tipsplit/`.
- `examples/alfrd-kit/` handler for every request TipSplit does not handle itself.
- `src/payments/` for the SDP client, wallet lookup and batch payout.

## Mock mode

- **Payout execution.** With `TIPSPLIT_MOCK` on (the default), approving a week records a mock batch in `runs/tipsplit/mock-batches.json`. No SDP call is made and no money or token moves.
- **Signatures.** Mock signatures look like `MOCK-xxxxxx-1`. They are not Solana transactions and have no Explorer link. The pages and the voice agent label them MOCK.
- **Status.** A mock batch shows `processing` for about 4 seconds, then `confirmed`, or `failed` for the name in `TIPSPLIT_MOCK_FAIL`.

What is real in MOCK mode: the split, the week reference, "Already paid" on a repeat, single-use preview tokens, held staff, the voice tools and disputes.

Set `TIPSPLIT_MOCK=0` to use the live devnet backend instead. The live path is tested offline against a fake SDP (`tests/tipsplit/live.test.ts`) and was run on devnet for week 2026-W49 (see the transaction above).

## Compliance note

This is a hackathon demo, not legal advice and not a payroll product. It shows how allocation, records and payout could be joined up. Real tips in the UK also go through payroll and tax rules. Check the Act and its statutory code of practice before relying on any of this.

---

## About the Alfrd Solana Kit (the starter we built on)

**Build the future of stablecoins.** A TypeScript starter for Alfrd's Payments & Money Movement track. It sends test USDC on Solana devnet and keeps the risky parts safe. You decide what to build.

### Students: open the hackathon guide first

**`npm run guide` is the front door to the hackathon.** Clone the repository, then run:

```sh
git clone https://github.com/trilltino/alfrd-solana-kit.git
cd alfrd-solana-kit
npm ci
npm run guide
```

You need Node.js 22.18 or newer (`node --version`).

Keep that terminal open while you read the guide. When you are ready to build, press `Ctrl+C` to stop the guide server, then run exactly one track command:

```sh
npm run payouts
npm run payments
npm run agents
```

Use the full `npm run ...` command shown above. Each command opens that track's starter. The guide takes you through this path first:

1. **Landing page:** the event, the three track starters and the schedule.
2. **`/sdp/`:** set up devnet, create a wallet, fund it with test USDC and a little SOL, and use it in your example.
   Agentic teams use **`/pay-sh/`** instead; it covers the separate pay.sh sandbox.
3. **`/guide/build/`:** copy starter, frontend and track prompts into your coding assistant so it reads the repo, explains the kit and builds with you.
4. **Standalone starters:** [`/template/payouts/`](http://localhost:8787/template/payouts/), [`/template/invoices/`](http://localhost:8787/template/invoices/) and [`/template/agentic/`](http://localhost:8787/template/agentic/). Each runs live, so finish setup first. Copy the selected app **and the sibling `templates/shared/` folder** together; see [the template guide](templates/README.md).
5. **`/guide/quickstart/`:** QuickStart: compare the three tracks, then preview, send and verify one test-USDC payment.
6. **`/guide/submissions/`:** what to hand in and how the judges score it.

Before you build, copy `.env.example` to `.env` and fill in the three settings it explains: your SDP API key, a project name and your wallet's custody ID. The `/sdp/` page walks through each one. Agentic teams do not need them.

Your wallet needs test USDC from [faucet.circle.com](https://faucet.circle.com) and a little devnet SOL from [faucet.solana.com](https://faucet.solana.com). Standing orders fail without the SOL.

Check it worked:

```sh
npm run setup -- check
```

You are ready when the last line starts with `Next: Ready`. Until then it names the next thing to fix.

### Send your first payment

Use the address of a second devnet wallet as `ADDRESS`. The first command only previews. Add `--execute` to send.

```sh
npm run quickstart -- demo-001 ADDRESS 0.10
npm run quickstart -- demo-001 ADDRESS 0.10 --execute
```

Paste the returned signature into `npm run inspect -- SIGNATURE`, or open its explorer link. If the result is unclear, check before sending again. Never send a replacement payment while an outcome is unknown.

### Pick a track

| Track                 | Run                | Start with                                 |
| --------------------- | ------------------ | ------------------------------------------ |
| Payouts               | `npm run payouts`  | Pay several people in one batch            |
| Programmable payments | `npm run payments` | Invoices and recurring payments            |
| Agentic payments      | `npm run agents`   | An agent buys inside a sandbox with pay.sh |

After using `npm run guide`, stop its server with `Ctrl+C` and run one command from the table. Each command starts the same local server and opens that track's small starter. Payouts and invoices send from your SDP wallet, so finish the SDP setup first. The agent starter reviews proposed purchases and records evidence; actual sandbox purchases still use `npm run agentic` in an interactive terminal. Every operational command is listed at the bottom of this page.

Words used here: a subscription, a standing order and a recurring payment are the same thing. `npm run agents` opens the agent starter page; `npm run agentic` starts the live sandbox session in your terminal.

### Where things are

| Path                   | What it is                                                 |
| ---------------------- | ---------------------------------------------------------- |
| `src/payments/`        | The SDP calls. Import these into your own server.          |
| `src/solana/`          | Read-only transaction inspection.                          |
| `tools/cli/`           | The command-line scripts.                                  |
| `integrations/pay-sh/` | The pay.sh launcher. Agents read `SKILL.md` there.         |
| `examples/alfrd-kit/`  | The local web demo, with a policy file for your own rules. |
| `templates/`           | Three track apps; copy an app and its shared sibling.      |

### Ideas to build

- **Best first pick: creator royalty splitter (payouts).** One sale is divided among writers, producers and a label by percentage, previewed, approved and paid as one batch. The batch payout path is the one confirmed live on devnet, so this has the best chance of a working end-to-end demo. Show the failed-recipient retry as your unhappy path.
- **Group bill (invoices).** One bill is split into several private pay links, and the page shows who has paid, who has not and what has expired.
- **Creator subscription (recurring payments).** Fans start a monthly standing order, the creator sees active and cancelled plans, and every demo order is cancelled afterwards.
- **Research agent that buys data (agentic payments).** The agent buys the sample market brief from `npm run seller`, and you approve each charge. The page shows what was bought and why, with seller receipts labelled unverified.
- **Payout failure console (any track).** One screen that groups payments as processing, confirmed, finalized and failed, and says which guarantee you actually have for each.

More starter ideas are in the guide at `/guide/build/`, or ask your assistant with the prompts below.

### FAQ: starter prompts

Paste any of these into your coding assistant from the repository root. Replace the bracketed parts. The guide at `/guide/build/` has more, each with a copy button.

#### What is in this kit, and what do I build?

```text
Read AGENTS.md and README.md, then look through src/payments/, src/solana/, templates/, tools/cli/ and integrations/pay-sh/.

Explain in plain language what this kit gives me, what my team builds ourselves and how the pieces fit together. Finish with a short map: which folder to open first for payouts, for programmable payments and for agentic payments.

Do not change anything yet.
```

#### What can I build for my track?

```text
I am working on the [payouts / programmable payments / agentic payments] track at a five-and-a-half-hour hackathon.

Read AGENTS.md and the matching starter in templates/. Suggest five product ideas my team could build in the time using what this kit already provides.

For each idea give me: the customer, the payment problem, what the kit supplies, what my team adds and a demo we could show on devnet. Then recommend the one with the best chance of a working end-to-end demo.
```

#### How does SDP fit into my product?

```text
My product idea: [for example: a creator royalty distributor]
Read src/payments/client.ts, src/payments/wallets.ts and the module for my track in src/payments/.
Explain how the Solana Developer Platform fits into my product: what SDP holds (wallets and recipients), what it executes (transfers, batches, invoices and recurring payments), what stays on my own server and what my product decides. Explain the difference between the custody ID and the provider wallet ID.
Trace one payment from my screen to SDP and back, naming the file at each step and the status my screen should show at each step.
```

#### How does pay.sh work?

```text
My product idea: [for example: a research agent that buys paid market data]
Read integrations/pay-sh/agentic.ts, integrations/pay-sh/SKILL.md and templates/agentic/.
Explain how pay.sh works in this kit: what happens from the agent request, to the 402 response with payment requirements, to the payment, to the delivered resource. Say who approves each charge and where, why the sandbox wallet is separate from SDP, what the kit launches and what my team builds.
Finish with how my idea would use this flow and which spending policy it needs.
```

#### Is my setup working?

```text
Run npm run setup -- check and explain the result in plain language.
Tell me the next thing to fix, one step at a time, and how to fix it. Use only the command output; the .env file stays closed. Wait for me to confirm each step before moving to the next.
```

#### I am stuck. What is blocking me?

```text
I am stuck here: [paste the error message or describe the step that fails]
Read AGENTS.md and run npm run setup -- check. Explain in plain language what is blocking me, the most likely cause and the smallest next step.
Consider the usual causes: a wallet with no devnet SOL or USDC, the provider wallet ID used in place of the custody ID, a server that needs a restart after a .env change, and a payment whose outcome is still unknown. Show me how to confirm the cause before changing anything.
```

### Submission

To submit, bring:

- A working devnet demo.
- A public transaction signature.
- A repository with a README another person can follow.
- A credible financial use case.
- Optional but helpful: a Loom or YouTube walkthrough, or a document explaining the product.

The judges score real-world importance, prototype quality, originality, technical and research depth, and commercial or deployment potential. See `/guide/quickstart/#submission` for what to show. The frontend templates are provided and are expected to be intuitive and relevant to the product you choose to build, so adapt them rather than submitting them unchanged. Running the starter earns no points on its own.

Building with an AI assistant? Give it [AGENTS.md](AGENTS.md). The repository's `.mcp.json`, `.cursor/mcp.json` and `.codex/config.toml` connect assistants to the public Solana documentation server at `mcp.solana.com`, so questions you ask there go to that service. Delete those files if you do not want that.

Operational commands preview first and only change state or move test USDC with `--execute`. Setup steps and API-key permissions are on the SDP page opened through `npm run guide`.

#### Setup

- `npm run setup -- check` lists your wallets and balances and says what to do next.
- `npm run setup -- wallet PROVIDER REFERENCE` creates a wallet, such as `privy`. Use it for your first wallet or for another. It needs the Wallets **Manage** permission, and you must then add the new wallet to your key under **Access**.
- `npm run setup -- recipient REFERENCE ADDRESS` registers a beneficiary.

#### First payment and inspection

```sh
npm run quickstart -- demo-001 ADDRESS 0.10
npm run quickstart -- demo-001 ADDRESS 0.10 --execute
npm run inspect -- SIGNATURE
npm run inspect -- SIGNATURE ADDRESS 0.10
npm run inspect -- SIGNATURE ADDRESS 0.10 REFERENCE
```

With an address and amount, `inspect` also checks the recipient's net credit and that an SPL Token transfer of exactly that amount went into one of their token accounts. The optional reference must appear in the transaction. The output has `matchesExpected` and a `rejections` list; each entry has a code (`wrong_recipient`, `wrong_mint`, `wrong_amount`, `wrong_reference`, `not_token_transfer` or `tx_failed`) and a reason. A match is chain evidence only, not proof of who paid. A missing finalised RPC result is not evidence that a payment failed.

#### Payouts

1. Register each recipient: `npm run setup -- recipient contact-001 ADDRESS --execute`.
2. Copy the returned IDs and address into a local JSON file shaped like `tools/cli/payout.example.json`.
3. Choose a unique business run reference.
4. `npm run payouts:cli -- run payout.local.json` estimates the batch. Append `--execute` after review.
5. `npm run payouts:cli -- status BATCH_ID` shows each recipient's result.

A batch may settle in several transactions, and each failed recipient shows its reason. A run reference never pays twice, so retry failed recipients from the dashboard.

#### Invoices

- `npm run invoice -- create inv-001 0.10 EXPIRY` previews a request. Replace `EXPIRY` with a future time such as `2027-01-31T18:00:00Z`.
- Append `--execute` to create it, then send the hosted link to the payer privately. Do not publish link tokens.
- `npm run invoice -- status REQUEST_ID` checks provider status and any chain evidence.

The payer needs their own devnet wallet with test USDC. Record invoice IDs in your application.

#### Subscriptions

These are outgoing schedules from a managed wallet, not charges against external wallets. The wallet needs a little devnet SOL as well as USDC, or activation fails. Copy `tools/cli/subscription.example.json` to `subscription.local.json` and fill in a registered recipient.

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

#### Agentic payments

Install the official [pay CLI](https://pay.sh/docs/toolchain/install), then start a session from a real terminal:

```sh
pay --version
npm run seller      # terminal one: sample paid endpoint, $0.01 per request
npm run agentic     # terminal two: agent session; you approve each charge
```

The seller's gateway answers unpaid requests with HTTP 402 and records a receipt when a request is forwarded. Receipts are unverified (not checked on-chain). Unpaid refusal was checked; a paid call end to end has not been confirmed. Needs the `codex` or `claude` CLI installed. If `pay` says the wallet "does not have enough balance" although the sandbox funded it, the balance lookup on pay.sh's side timed out (HTTP 504). Wait and try again; do not top up. The sandbox funds its own wallet with test money.

The launcher only runs with `pay 0.17.0`, the version its arguments were checked against, and stops on any other. It starts the funded sandbox with `codex` (or `claude`: `npm run agentic claude`) and refuses CI, non-interactive terminals, `NO_DNA` and inherited `PAY_*` variables. pay.sh owns a separate ephemeral wallet and shows each payment for approval. Check the service, recipient, amount and network before you approve, and stop if a quote is unclear or changes.

The launcher keeps the terminal rather than piping `pay` into the web demo, because pay 0.17.0 has no stable quote-binding interface. A browser preview must never suggest it approves a later charge, because that charge could have a different price or payee.

#### Retrying safely

- Repeat an operation with the same reference and the same inputs. Never choose a new reference while the outcome is unknown.
- SDP keeps idempotency keys for 24 hours. Transfers, payout batches and subscriptions still recognise their reference after that. Invoices and recipient registrations do not, so repeating `invoice create` a day later makes a second invoice.
- A new or rotated API key does not inherit this protection. Check the original record before repeating anything sent with the old key.

### Licence

[MIT](LICENSE).
