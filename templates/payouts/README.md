# Payout desk

Review a batch of recipients and distribute devnet test USDC.

## Run from the kit

From the repository root, run:

```sh
npm run payouts
```

The command opens http://localhost:8787/template/payouts/. Demo API responses come from memory; no key or external API call is needed. Reloading clears demo records. Use the unconfigured kit for a strictly offline demonstration.

After configuring SDP devnet, run `npm run setup -- check` and restart the web server. Add `?live` to the URL to use the real kit routes with test USDC.

## Copy into your project

**Copy both folders.** This is an independent app, not a single-folder bundle. Preserve the sibling layout:

```text
your-project/
  payouts/
  shared/
```

Copy the entire `shared/` folder, including the generated client, demo server, approval workflow and CSS. Do not edit `shared/kit.js` by hand. Serve the two folders over same-origin HTTP; ES modules are not intended to run by opening a file directly.

## Kit calls

- `GET /api/readiness`
- `POST /api/payouts/preview`
- `POST /api/ops/execute`
- `GET /api/payouts/REF`

The handler delegates to operations.ts, which calls registerRecipient in src/payments/recipients.ts and preparePayout, executePayout and getPayout in src/payments/payouts.ts. The browser submits the returned preview token, not a new payment instruction.

The browser uses `../shared/kit.js`, a verbatim copy of the example client. Credentials and signing remain server-side. No new routes are required.

## Make it yours

Adapt the track HTML, CSS and `payouts.js`; put business policy, payment validation, signing and idempotency on your server using the existing kit.

Try a recipient named `fail-ben` in demo mode. Never rerun a batch whose outcome is uncertain.

Provider status is distinct from on-chain success and payment attribution.
