# TipSplit demo

A 2-minute video script, then a separate 60-second pitch.

All names and numbers are synthetic, from `data/tipsplit.json`. The restaurant is The Lantern, Hackney (made up).

## Before you record

**Honesty rule:** live devnet payouts work (`TIPSPLIT_MOCK=0`). If the sidebar shows the MOCK badge instead of "Live, devnet test USDC", say "mock payment" on camera and do not show the Explorer. Live payouts are test USDC on devnet: say "test USDC", never pounds.

**Which week to pay on camera:** 2026-W49 is already paid, so use it for the "Already paid" segment. Pay 2026-W48 live in the take (8.40 test USDC). Each live take uses up an unpaid week: for another take, add 2026-W50 on the Rota and tips page or in the sheet, and top the wallet up from the Circle faucet (20 test USDC per 2 hours). The Payouts page shows the wallet balance and warns before approving if it is short.

Set up:

1. Start the server: `npm run tipsplit` with `TIPSPLIT_TOOL_KEY` and `TIPSPLIT_AGENT_ID` set in `.env`. Leave `TIPSPLIT_MOCK_FAIL` unset for this take.
2. Start the tunnel: `cloudflared tunnel --url http://localhost:8787`. Put the new URL into the n8n workflow and the three ElevenLabs tools.
3. Clear earlier takes:
   - Mock batches: `curl -X POST -H "X-TipSplit-Key: YOUR_TOOL_KEY" http://localhost:8787/api/tipsplit/mock/reset`
   - Disputes: delete `runs/tipsplit/disputes.json`
4. Open these tabs in order: n8n workflow, Payouts page (`http://localhost:8787/template/tipsplit/`), staff page (`http://localhost:8787/template/tipsplit/staff.html`), and the Explorer.
5. Test the microphone in the staff page widget once, then reset disputes again.
6. On the n8n **Week** node, set `week` to the unpaid week you will pay (2026-W48).

Numbers you will see (from the split rule, checked against the code):

|                             | 2026-W48      | 2026-W49      |
| --------------------------- | ------------- | ------------- |
| Tip pool (card tips export) | 8.40 USDC     | 9.00 USDC     |
| Priya Shah hours (rota)     | 32            | 20            |
| Priya Shah share            | 22.9%         | 15.0%         |
| Priya Shah amount           | 1.925501 USDC | 1.347305 USDC |
| Tom Byrne hours (rota)      | 30            | 36            |

Spoken amounts are rounded to two decimals, so the agent says "1 point 93" and "1 point 35".

## Video script (2:00)

### 1. Problem (0:00 to 0:15)

**Voiceover:** "In UK restaurants, card tips go into a pool and get split in a spreadsheet staff never see. Since the Tips Act, that split has to be fair, written down, and open to staff. TipSplit does all three, and pays everyone in one go."

**Shot list:**

- Title card: "TipSplit: tips you can check".
- A cluttered spreadsheet of names and amounts (synthetic), slow zoom.
- Cut to the manager page header showing "The Lantern, Hackney (demo restaurant)".

**Clicks:** none.

### 2. n8n run (0:15 to 0:40)

**Voiceover:** "Every Monday n8n reads the card tips and the rota from the restaurant's sheet, works out each share by hours times role points, and hands the week to TipSplit. TipSplit checks it gets exactly the same split. n8n never moves money: nothing is paid until the manager approves."

**Shot list:**

- n8n canvas with the TipSplit workflow.
- Nodes turning green one by one, ending at **Approve in TipSplit**.
- The output of **Check match**: the split for 2026-W48 and the link to the Payouts page.

**Clicks:**

1. n8n tab: click **Execute workflow**.
2. Wait for the nodes to go green. Click **Check match** for one second so the split and the link are visible.

### 3. One-click payout (0:40 to 1:05)

**Voiceover:** "The manager checks the split and approves once. That sends one Solana devnet batch payout of test USDC to every staff wallet, with the week as its reference. Here it is on the Explorer."

**Shot list:**

- Payouts page, week 2026-W48 preview: per-person rows with hours, points, amount and share, and the wallet balance on the right.
- Status moving to `confirmed`, with an Explorer link per person.
- The reference `tips-lantern-2026-W48` on screen.
- The Explorer page with "cluster: devnet" and the USDC transfers visible.

**Clicks:**

1. Payouts tab: open the link from n8n, or pick **2026-W48** and click **Preview split**.
2. Click **Approve and pay 4 staff**.
3. Wait for every row to show `confirmed`. The Weeks table now shows 2026-W48 as paid.
4. Click **View on Explorer** on Priya Shah's row and show it for 3 seconds.

### 4. Pay the same week again (1:05 to 1:20)

**Voiceover:** "What if someone approves the same week twice? The week reference is the idempotency key. TipSplit returns the existing batch. Nobody is paid twice."

**Shot list:**

- The Payouts page with a second approval for 2026-W48.
- The **"Already paid"** message, with the same batch ID as before.
- Optional: the n8n run on the paid week, where TipSplit refuses the update because the week is locked.

**Clicks:**

1. Payouts tab: click **Preview split** for 2026-W48 again, then **Approve and pay 4 staff**.
2. Show the "Already paid. No second payment was made." message.
3. Point at the unchanged batch ID in the Weeks table.

### 5. Staff voice question and dispute (1:20 to 1:50)

**Voiceover (one line, over the staff page):** "Staff can ask why their tips changed, and get the answer with its sources."

**Shot list:**

- Staff page as Priya Shah, ElevenLabs widget open.
- Live captions or transcript of the conversation on screen.
- Manager page, Disputes panel, new row.

**Clicks:**

1. Staff tab: choose **Priya Shah** in **Staff member**.
2. Click **Ask about my pay**, then the widget's call button, and allow the microphone.

**Dialogue** (agent lines are the expected shape, not word for word):

> **Priya:** Why did I get less this week?
>
> **Agent:** In week 49 you got 1 point 35 USDC, down from 1 point 93 in week 48. The rota sheet shows 20 hours for you in week 49, down from 32. The rota note says Tom Byrne covered your Friday and Saturday evening shifts. The card tips export shows the pool went up, from 8.40 to 9 USDC, so your share went from 22.9 to 15 percent. It was paid in the transaction ending in xofk.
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
4. Payouts tab: the Disputes panel refreshes itself every 5 seconds. Show the new dispute: Priya Shah, 2026-W49, says 23 hours, rota shows 20. Type a note and click **Accept**: week 49 is paid, so it is recorded to settle in a later pool. No money moves.
5. Staff tab: the dispute now shows **Accepted** with the manager's note.

If the take runs long, trim the agent's first answer in the edit. Keep the confirm, the correction and the re-confirm: that is the point of the segment.

### 6. Close (1:50 to 2:00)

**Voiceover:** "TipSplit is a flat monthly price per site. We never take a cut of tips. Fair splits, a record staff can check, and one payout a week."

**Shot list:**

- Product page pricing section: "TipSplit never takes a cut of tips."
- Payouts page, both weeks paid, one dispute resolved.
- End card: "TipSplit. Alfrd x Solana, ElevenLabs, n8n."

**Clicks:** none.

## 60-second pitch

> Restaurants in the UK pool card tips every week. Most split them in a spreadsheet the staff never see. Since the Tips Act, the split has to be fair, recorded, and open to staff.
>
> TipSplit runs that week for the manager. n8n reads the card tips and the rota from the restaurant's sheet, splits the pool by hours times role points, and checks TipSplit gets the same split. The manager approves once, and one batch payout goes to every staff wallet. On Solana devnet that is test USDC, and the week reference is the batch key, so the same week can never be paid twice. A paid week is locked, so its record cannot be rewritten. That runs live on devnet today, with a transaction per person on the Explorer.
>
> Staff do not have to read a spreadsheet. They ask a voice agent, "why did I get less this week?", and it answers with its sources: rota hours, role points, the tip total and the payment. If the hours are wrong, it confirms the details and logs a dispute for the manager. No money moves until a person checks it.
>
> We charge a flat monthly price per site, from 19 pounds. We never take a cut of tips: the law says staff get all of them.
