# Agent review

Supervise a local rehearsal and record unverified sandbox evidence.

## Run from the kit

From the repository root, run:

```sh
npm run agents
```

The command opens http://localhost:8787/template/agentic/. Demo API responses come from memory; no key or external API call is needed. Reloading clears demo records. Use the unconfigured kit for a strictly offline demonstration.

Add `?live` to use the local example server's evidence store. This does not launch pay.sh or connect to SDP.

## Copy into your project

**Copy both folders.** This is an independent app, not a single-folder bundle. Preserve the sibling layout:

```text
your-project/
  agentic/
  shared/
```

Copy the entire `shared/` folder, including the generated client, demo server, approval workflow and CSS. Do not edit `shared/kit.js` by hand. Serve the two folders over same-origin HTTP; ES modules are not intended to run by opening a file directly.

## Kit calls

- `POST /api/evidence/import`
- `GET /api/imported-evidence`

These routes call the example server's evidence.ts. Actual payments use integrations/pay-sh/agentic.ts via npm run agentic in an interactive terminal. The pay.sh hosted Surfpool sandbox is separate from SDP devnet. The page does not need SDP readiness, launch the CLI or approve actual x402 charges.

The browser uses `../shared/kit.js`, a verbatim copy of the example client. Credentials and signing remain server-side. No new routes are required.

## Make it yours

Adapt the track HTML, CSS and `agentic.js`; put business policy, payment validation, signing and idempotency on your server using the existing kit.

Approve or decline a proposed local rehearsal, then import separately observed sandbox evidence. Every entry remains Unverified.

Provider status is distinct from on-chain success and payment attribution.
