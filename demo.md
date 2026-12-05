# TipSplit demo

A 2-minute video script, then a separate 60-second pitch.

All names and numbers are synthetic, from `data/tipsplit.json`. The restaurant is The Lantern, Hackney (made up).

## Before you record

**Honesty rule:** payouts are MOCKED unless `live.ts` is wired and `TIPSPLIT_MOCK=0`. If the page shows the MOCK badge, say "mock payment" on camera and do not call it on-chain. Do not show the Explorer unless you have a real devnet signature.

Set up:

1. Start the server: `npm run tipsplit` with `TIPSPLIT_TOOL_KEY` and `TIPSPLIT_AGENT_ID` set in `.env`. Leave `TIPSPLIT_MOCK_FAIL` unset for this take.
2. Start the tunnel: `cloudflared tunnel --url http://localhost:8787`. Put the new URL into the n8n workflow and the three ElevenLabs tools.
3. Clear earlier takes:
   - Mock batches: `curl -X POST -H "X-TipSplit-Key: YOUR_TOOL_KEY" http://localhost:8787/api/tipsplit/mock/reset`
   - Disputes: delete `runs/tipsplit/disputes.json`
4. Open these tabs in order: n8n workflow, Slack channel, manager page (`http://localhost:8787/template/tipsplit/`), staff page (`http://localhost:8787/template/tipsplit/staff.html`), and the Explorer only if live.
5. Test the microphone in the staff page widget once, then reset disputes again.
6. Check the button and label names in this script against the final pages. Labels in [square brackets] are guesses made before the pages were finished.

Numbers you will see (from the split rule, checked against the code):

|                             | 2026-W48       | 2026-W49       |
| --------------------------- | -------------- | -------------- |
| Tip pool (card tips export) | 84.00 USDC     | 90.00 USDC     |
| Priya Shah hours (rota)     | 32             | 20             |
| Priya Shah share            | 22.9%          | 15.0%          |
| Priya Shah amount           | 19.255014 USDC | 13.473053 USDC |
| Tom Byrne hours (rota)      | 30             | 36             |

Spoken amounts are rounded to two decimals, so the agent says "19 point 26" and "13 point 47".

## Video script (2:00)

### 1. Problem (0:00 to 0:15)

**Voiceover:** "In UK restaurants, card tips go into a pool and get split in a spreadsheet staff never see. Since the Tips Act, that split has to be fair, written down, and open to staff. TipSplit does all three, and pays everyone in one go."

**Shot list:**

- Title card: "TipSplit: tips you can check".
- A cluttered spreadsheet of names and amounts (synthetic), slow zoom.
- Cut to the manager page header showing "The Lantern, Hackney (demo restaurant)".

**Clicks:** none.

### 2. n8n run and manager approval in Slack (0:15 to 0:40)

**Voiceover:** "Every week n8n pulls the card tips and the rota, works out each share by hours times role points, and sends it to the manager in Slack. Nothing is paid until she approves."

**Shot list:**

- n8n canvas with the TipSplit workflow.
- Nodes turning green one by one.
- Slack message: week 2026-W49, pool 90 USDC, one line per person with hours and amount.

**Clicks:**

1. n8n tab: click **Execute workflow** (older n8n: **Test workflow**).
2. Wait for all nodes to go green. Hover the Code node for one second so the split output is visible.
3. Slack tab: show the approval message for 2026-W49. Click **Approve**.

### 3. One-click payout (0:40 to 1:05)

**Voiceover (if MOCK):** "One approval, one batch payout to every staff wallet, with the week as its reference. This build runs in mock mode: no money moves yet, and the page says so."

**Voiceover (only if live and the batch is confirmed):** "One approval, one Solana devnet batch payout of test USDC to every staff wallet. Here it is on the Explorer."

**Shot list:**

- Manager page, week 2026-W49: per-person rows with amount, status and signature.
- Status moving from `processing` to `confirmed` (about 4 seconds in mock mode).
- The reference `tips-lantern-2026-W49` on screen.
- If MOCK: zoom on the **MOCK** badge and a `MOCK-xxxxxx-1` signature. No Explorer.
- If live: the Explorer page with "cluster: devnet" and the USDC transfer visible.

**Clicks:**

1. Manager tab: select week **2026-W49**.
2. If the payout is started from the page: click **Approve and pay 4 staff**. If n8n already started it from Slack, click **Check payment status**.
3. Wait for every row to show `confirmed`.
4. If MOCK: hover the MOCK badge. Do not click any signature.
5. If live: click the Explorer link on Priya Shah's row and show it for 3 seconds.

### 4. Pay the same week again (1:05 to 1:20)

**Voiceover:** "What if someone approves the same week twice? The week reference is the idempotency key. TipSplit returns the existing batch. Nobody is paid twice."

**Shot list:**

- Slack (or the manager page) with a second approval for 2026-W49.
- The **"Already paid"** message, with the same batch ID as before.
- The manager page still showing one batch for 2026-W49.

**Clicks:**

1. Slack tab: click **Approve** on the 2026-W49 message again (or on the manager page, click **Preview split** then **Approve and pay 4 staff** for 2026-W49 again).
2. Show the "Already paid" result.
3. Manager tab: point at the unchanged batch ID.

### 5. Staff voice question and dispute (1:20 to 1:50)

**Voiceover (one line, over the staff page):** "Staff can ask why their tips changed, and get the answer with its sources."

**Shot list:**

- Staff page as Priya Shah, ElevenLabs widget open.
- Live captions or transcript of the conversation on screen.
- Manager page, Disputes panel, new row.

**Clicks:**

1. Staff tab: choose **Priya Shah** **[name picker]**.
2. Click the voice widget's call button and allow the microphone.

**Dialogue** (agent lines are the expected shape, not word for word):

> **Priya:** Why did I get less this week?
>
> **Agent:** In week 49 you got 13 point 47 USDC, down from 19 point 26 in week 48. The rota sheet shows 20 hours for you in week 49, down from 32. The rota note says Tom Byrne covered your Friday and Saturday evening shifts. The card tips export shows the pool went up, from 84 to 90 USDC, so your share went from 22.9 to 15 percent. This payment is a mock, so there is no transaction.
>
> **Priya:** I actually worked 24 hours.
>
> **Agent:** I can log a dispute for your manager. Just to check: Priya Shah, week 2026-W49, you worked 24 hours, not 20, because the rota is missing hours. Is that right?
>
> **Priya:** Sorry, 23, not 24.
>
> **Agent:** Thanks. So: Priya Shah, week 2026-W49, 23 hours, rota missing hours. Shall I log it?
>
> **Priya:** Yes.
>
> **Agent:** Done. Your dispute is logged for the manager to review. A dispute does not move any money.

3. Hang up in the widget.
4. Manager tab: the disputes list refreshes itself every 5 seconds. Show the dispute row: Priya Shah, 2026-W49, claimed 23 hours, rota 20 hours, status open.

If the take runs long, trim the agent's first answer in the edit. Keep the confirm, the correction and the re-confirm: that is the point of the segment.

### 6. Close (1:50 to 2:00)

**Voiceover:** "Our first customer is an independent London restaurant. TipSplit is a per-site monthly subscription. Fair splits, a record staff can check, and one payout a week."

**Shot list:**

- Manager page, both weeks, one dispute.
- End card: "TipSplit. Alfrd x Solana, ElevenLabs, n8n."

**Clicks:** none.

## 60-second pitch

> Restaurants in the UK pool card tips every week. Most split them in a spreadsheet the staff never see. Since the Tips Act, the split has to be fair, recorded, and open to staff.
>
> TipSplit runs that week for the manager. n8n pulls the card tips and the rota, splits the pool by hours times role points, and sends it to the manager in Slack. One approval sends one batch payout to every staff wallet. On Solana devnet that is test USDC, and the week reference is the batch key, so the same week can never be paid twice. Today our payouts run in mock mode, and we label them that way; the live batch payout is being wired to the Alfrd kit.
>
> Staff do not have to read a spreadsheet. They ask a voice agent, "why did I get less this week?", and it answers with its sources: rota hours, role points, the tip total and the payment. If the hours are wrong, it confirms the details and logs a dispute for the manager. No money moves until a person checks it.
>
> Our first customer is an independent restaurant in London. We charge a monthly subscription per site.

Change the mock sentence once a real devnet payout is confirmed.
