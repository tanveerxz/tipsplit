# Stablecoin frontend template

A copyable starting page for the three tracks. It runs with no key and no network, then connects to the kit's server with one flag. It holds no payment logic and never touches a key.

## Try it

```sh
npm run web
```

Open http://localhost:8787/template/. Demo mode answers from memory and nothing is sent. Add `?live` to the address to talk to the kit's server instead (set it up first on `/sdp/`).

## What is in it

| File                                 | What it does                                                                                                   |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `tracks/payouts.js`                  | Up to ten recipients in one batch, with one outcome per recipient and a partial-failure warning.               |
| `tracks/invoices.js`                 | An invoice whose payer link is shown once, and a recurring schedule with Activate, Collect and Cancel.         |
| `tracks/agentic.js`                  | The `npm run agentic` command and an unverified evidence form. It never starts a process.                      |
| `kit.js`                             | Shared helpers: `api`, `showSlip`, `statusBadge`, `applyReadiness`. A verbatim copy of the example's `lib.js`. |
| `demo-server.js`                     | The in-memory stand-in for the server routes, used in demo mode.                                               |
| `app.js`, `index.html`, `styles.css` | The page shell and track switcher.                                                                             |

Every track follows one flow: **preview** the exact values, **approve** once, then **track** the original operation. Editing any input withdraws the approval.

## Make it yours

1. Copy this folder. Pick a track and delete the others.
2. Change the rules and the look. Your own rules belong on the server, in `examples/stablecoin-ops-desk/policy.ts`.
3. Run your own server with the same routes, built on `src/payments/`. The routes the page calls are:
   - `GET /api/readiness`
   - `POST /api/payouts/preview`, `/api/invoices/preview`, `/api/subscriptions/preview` and `/api/subscription-actions/preview`
   - `POST /api/ops/execute` with the token a preview returned
   - `GET /api/payouts/REF`, `/api/invoices/REF` and `/api/subscriptions/REF` to track
   - `POST /api/evidence/import` and `GET /api/imported-evidence`

Keep scripts in files: the server's Content Security Policy allows only same-origin scripts and styles.

## Rules

- Never put keys or signing authority in browser code.
- Amounts are decimal strings, never floats.
- Provider status is not proof of payment. Say which guarantee you are showing.
- Never replace an operation whose outcome is unknown. Check it, keeping the same reference.

`kit.js` is generated: run `npm run build:web` after editing the example's `lib.js`. A test checks that the demo server answers with the same shapes as the real routes.
