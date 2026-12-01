@AGENTS.md

## Working in this repository

- Code map: `payments/` holds the SDP calls, `solana/` the read-only transaction inspection, `examples/` the command-line scripts and `tests/` the offline tests. `README.md` has setup and usage steps.
- Never open, print or search `.env`. To check the configuration, run `npm run setup -- check`.
- Commands change state or move test USDC only with `--execute`. Run the preview first and get the participant's approval for each execution.
- The payment workflows have not been validated end to end against a live SDP project. Do not describe them as proven.
