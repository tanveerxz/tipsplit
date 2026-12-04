# Alfrd track starters

Three track-specific browser starters with independent UI code and a shared client, workflow and in-memory demo server.

First time here? Start at the kit root with `npm run guide`. When you have chosen a track, stop the guide server with `Ctrl+C`, then use one of the commands below.

Run one command from the kit root. It starts the local server and opens the selected starter:

| Track                 | Command            | Kit implementation                                      |
| --------------------- | ------------------ | ------------------------------------------------------- |
| Payouts               | `npm run payouts`  | `src/payments/payouts.ts`, `recipients.ts`              |
| Programmable payments | `npm run payments` | `src/payments/invoices.ts`, `subscriptions.ts`          |
| Agentic payments      | `npm run agents`   | `integrations/pay-sh/agentic.ts`, example `evidence.ts` |

**Copy the selected app and all of `shared/` together, as siblings.** The selected folder alone is not portable. For live mode, keep the rest of the kit or implement the same server contracts.

Payment apps use `?live` to switch from memory to the local SDP-backed server. The agentic app uses that flag only to persist evidence. Actual pay.sh charge approval is terminal-only.

```text
Browser (kit.js)
  -> same-origin /api
  -> examples/stablecoin-ops-desk/handler.ts
  -> operations.ts
  -> src/payments/* (SDP devnet)

Agentic browser (kit.js)
  -> evidence routes
  -> evidence.ts (unverified records)

Interactive terminal (npm run agentic)
  -> integrations/pay-sh/agentic.ts
  -> official pay.sh CLI (separate sandbox)
```

No browser credentials, direct provider calls or signing.
