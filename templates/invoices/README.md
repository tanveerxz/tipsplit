# Invoice studio

Issue a private invoice or manage an outgoing schedule.

## Run from the kit

From the repository root, run:

```sh
npm run payments
```

The command opens http://localhost:8787/template/invoices/. Demo API responses come from memory; no key or external API call is needed. Reloading clears demo records. Use the unconfigured kit for a strictly offline demonstration.

After configuring SDP devnet, run `npm run setup -- check` and restart the web server. Add `?live` to the URL to use the real kit routes with test USDC.

## Copy into your project

**Copy both folders.** This is an independent app, not a single-folder bundle. Preserve the sibling layout:

```text
your-project/
  invoices/
  shared/
```

Copy the entire `shared/` folder, including the generated client, demo server, approval workflow and CSS. Do not edit `shared/kit.js` by hand. Serve the two folders over same-origin HTTP; ES modules are not intended to run by opening a file directly.

## Kit calls

- `GET /api/readiness`
- `POST /api/invoices/preview`
- `POST /api/subscriptions/preview`
- `POST /api/subscription-actions/preview`
- `POST /api/ops/execute`
- `GET /api/invoices/REF`
- `GET /api/subscriptions/REF`

The handler delegates to operations.ts, which uses createInvoice and invoiceStatus in src/payments/invoices.ts and the prepare, create, activate, collect, cancel and get functions in src/payments/subscriptions.ts. Recurring payments are outgoing schedules from a managed wallet, not charges on external payers.

The browser uses `../shared/kit.js`, a verbatim copy of the example client. Credentials and signing remain server-side. No new routes are required.

## Make it yours

Adapt the track HTML, CSS and `invoices.js`; put business policy, payment validation, signing and idempotency on your server using the existing kit.

Copy the private payer link when it first appears. If a collection response is lost, reconcile the original reference rather than collecting again.

Provider status is distinct from on-chain success and payment attribution.
