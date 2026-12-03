# Invoice studio

Prepare a payer invoice or manage a recurring schedule.

## Run

From the repository root, run `python3 -m http.server --bind 127.0.0.1 --directory templates 8000` and open http://127.0.0.1:8000/invoices/. Only local static assets are loaded; API responses come from memory. No keys, packages or build step required. Reloading clears demo records.

For live devnet use the configured example server (`npm run web`) and open http://localhost:8787/template/invoices/?live. Never expose a key to the browser. Do not use a real recipient or real funds in a demo.

## Routes

`GET /api/readiness`, `POST /api/invoices/preview`, `POST /api/subscriptions/preview`, `POST /api/subscription-actions/preview`, `POST /api/ops/execute`, `GET /api/invoices/REF`, `GET /api/subscriptions/REF`.

## Make it yours

Copy this folder together with the sibling `shared/` folder, preserving their relative locations. Adapt this app's HTML, CSS and track module to your use case; keep validation, policy, signing and idempotency on the server. `shared/kit.js` is generated from the example client, not edited by hand.

Provider status is not proof of on-chain success or payment attribution. Keep the original reference after an uncertain outcome. Copy the private payer link only when first returned; it is not retained or recovered.
