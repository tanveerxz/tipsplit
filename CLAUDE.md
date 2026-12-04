@AGENTS.md

## Working in this repository

- Code map: `src/payments/` holds the SDP calls, `src/solana/` the read-only transaction inspection, `tools/cli/` the command-line scripts, `integrations/pay-sh/` the pay.sh integration, `examples/stablecoin-ops-desk/` the optional local web demo (pages, a localhost-only server, a policy file, typed intents in `operations.ts`, readiness and evidence export), and `tests/` the offline tests. `README.md` is the short front door, the command reference is at the bottom of the README and `LIAM_README.md` explains the whole repo.
- Never open, print or search `.env`. To check the configuration, run `npm run setup -- check`.
- Commands change state or move test USDC only with `--execute`. Run the preview first and get the participant's approval for each execution.
- The payment workflows have not been validated end to end against a live SDP project. Do not describe them as proven.
- Keep `processing`, `confirmed`, `finalized` and `failed` distinct. Treat only `finalized` as irreversible; a provider response still does not prove payment attribution.
- After changing source that a code view quotes, run `npm run build:web`; `npm test` fails on drift. New operation kinds follow `operations.ts`: parse, preview token, save intent, execute under a lock.
- Keep the participant journey coherent across `/guide/`, `/sdp/`, `/guide/quickstart/`, `/guide/build/` and `/guide/evidence/`. The site must distinguish reusable kit code, complete examples and the product or financial rules students own.
- Participant launchers are `npm run guide`, `npm run payouts`, `npm run payments` and `npm run agents`; `npm run payouts:cli` is the separate operational payout CLI, and `npm run agentic` is the interactive pay.sh sandbox launcher.
