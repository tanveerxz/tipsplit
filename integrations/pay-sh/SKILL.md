---
name: alfrd-agentic-payments
description: Use when helping a participant build an agentic payment flow in the Alfrd Solana Kit. Covers the pay.sh x402 sandbox, what the agent may and may not do, and how it stays separate from the SDP payment code.
---

# Agentic payments in the Alfrd Solana Kit

An agent buys something from a paid HTTP service inside a funded sandbox. A person approves every charge. Nothing here moves real funds.

## Two separate systems

|                   | SDP (payouts, invoices, subscriptions)               | pay.sh sandbox (agentic payments)              |
| ----------------- | ---------------------------------------------------- | ---------------------------------------------- |
| Where the code is | `src/payments/`                                      | `integrations/pay-sh/agentic.ts`               |
| Network           | Solana devnet, fixed SDP origin and devnet USDC mint | Hosted Surfpool sandbox                        |
| Wallet            | An SDP custody wallet you create                     | An ephemeral sandbox wallet that `pay` creates |
| Credentials       | `SDP_API_KEY` in `.env`, server-side only            | None. `pay` holds its own sandbox wallet.      |

Never mix them. A sandbox payment is not an SDP payment, and the sandbox wallet is not an SDP wallet. Do not use one's identifiers, keys or addresses in the other.

## How to start a session

1. Install `pay` 0.17.0.
2. Run `npm run agentic` in an interactive terminal. It starts `pay --sandbox --x402 codex`.
3. The launcher refuses to run if `CI`, `NO_DNA` or any `PAY_*` variable is set. Unset it and try again.
4. Read each quoted charge in the `pay` session and approve or decline it yourself.

## Rules for the agent

- Never implement x402 in this package. Use the official `pay` CLI.
- Every charge needs an interactive operator approval. Do not try to bypass, pre-approve or automate the approval.
- Do not run `pay` outside the sandbox, and do not top up with real funds.
- Keep keys and wallet material out of prompts, logs, client bundles and Git.
- Do not read `.env`. To check the SDP configuration, run `npm run setup -- check`.
- If a charge's outcome is unknown, check before doing anything else. Never create a replacement purchase while an outcome is unknown.
- Provider status, on-chain success and payment attribution are different guarantees. Report which one you have.

## Evidence

The workspace accepts imported agentic evidence on the agentic example page. It is stored as **unverified** with sandbox provenance, because nothing in this package can prove a sandbox transcript is real. Say so when you present it.

An agent that wants to show a public devnet transaction needs an SDP flow as well, and the participant should confirm the requirement with the judges.

## What the agent can add

- A spending policy written down for the operator to read, such as a per-session limit or an allowed list of services. These are examples, not enforced by this package.
- A short write-up of what was bought, why, and what the operator approved.
- A tested wrapper around anything that is not the payment itself.

## What not to claim

- SDP transfers, payouts and standing orders were run live on devnet. No paid pay.sh sandbox call has been made, so do not call the agentic flow proven.
- The sandbox session is separate from SDP and has no real value.
- There is no exactly-once guarantee.
