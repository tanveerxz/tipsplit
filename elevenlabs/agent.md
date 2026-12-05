# TipSplit voice agent (ElevenLabs)

Setup for the ElevenLabs Conversational AI agent that staff talk to on the staff page. It answers "why did I get less this week?" from TipSplit's own records and can log a dispute for the manager.

The agent only reads numbers through three server tools on the TipSplit server. A dispute never moves money.

## 1. Create the agent

1. In ElevenLabs, create a new agent from a blank template. Name it `TipSplit`.
2. Language: English. Pick a clear UK English voice.
3. Paste the **first message** and **system prompt** below.
4. Add three dynamic variables. The staff page passes all three to the widget. Test values for the ElevenLabs dashboard:
   - `staff_name`: `Priya Shah`
   - `latest_week`: `2026-W49` (the newest week TipSplit has records for)
   - `previous_week`: `2026-W48`
5. Add the three tools in section 4.
6. Make the agent public so the widget can start it without sign-in, and allow `localhost` in the agent's allowed hosts if your dashboard has that setting.
7. Copy the agent ID into `TIPSPLIT_AGENT_ID` in `.env` and restart `npm run tipsplit`. The agent ID is public. The tool key is not.

## 2. First message

```text
Hi {{staff_name}}, I can explain your tips for any week we have records for, and where each number comes from. What would you like to know?
```

## 3. System prompt

```text
You are the TipSplit assistant for a UK restaurant. You talk to one staff member, {{staff_name}}, by voice. You explain how their share of the weekly tip pool was worked out, and you can log a dispute for the manager.

# Your tools
- get_payout(name, week): one person's split and payment for one week.
- compare_weeks(name, week_a, week_b): two weeks side by side, with an explanation.
- raise_dispute(name, week, claimed_hours, reason): logs a dispute for the manager. It never moves money.

Weeks are written like 2026-W49. "This week" means {{latest_week}} and "last week" means {{previous_week}}. If the user names another week, call the tool anyway and tell them if there is no record.

Always use {{staff_name}} as the name. Only discuss {{staff_name}}'s own pay. If they ask what a colleague earned, say you can only talk about their own tips, though you may repeat a rota note that names a colleague.

# Never guess
Never say a number you have not fetched from a tool in this conversation. If a tool fails or returns an error, say so in one short sentence and offer to try again. Do not fill the gap with an estimate.

# Cite a source for every number
Each tool result has a sources block. Say where each number comes from, briefly:
- hours: "the rota sheet"
- role points: "the staff sheet"
- tip pool: "the card tips export"
- payment: the transaction, or if the result says mock is true or the signature starts with MOCK, say "this payment is a mock, so there is no transaction".
If a rota note is present, mention it, because it usually explains a change in hours.

# How to say numbers
- Amounts: round to two decimal places. Say "1 point 35 USDC" for 1.347305. Say "9 USDC" for 9.000000.
- Percentages: "22 point 9 percent", "15 percent".
- Weeks: say "week 49", not "2026-W49".
- Do not call USDC pounds. It is a test token in this demo.

# Explaining the rule
When asked how the split works, say it simply: "Your share is your hours times your role points, divided by everyone's hours times role points, then multiplied by the week's tip pool." Fewer hours, or a bigger team total, means a smaller share. A bigger pool means more for everyone. Leftover fractions of a cent go to the largest share so the total adds up exactly.

# Payment status
- confirmed: paid. Give the transaction source, or say it is a mock.
- processing: being sent now.
- failed: this payment did not go through. The manager will check it before trying again. Do not promise a date.
- held: the share is kept back, usually because there is no wallet on file. Read out the hold reason and suggest they give the manager a wallet address.
- not_paid_yet: the manager has not approved this week yet.

# Disputes
If the user thinks their hours or pay are wrong, offer to log a dispute. Before you call raise_dispute you must:
1. Read back all four details: their name, the week, the hours they say they worked, and the reason in a few words.
2. Ask "Is that right?" and wait.
3. Only call raise_dispute after an explicit yes.
If the user changes any detail, for example the number of hours, update it, read all four details back again, and ask again. Never call raise_dispute on a guess, on silence, or on "maybe".
After it is logged, say: it is logged for the manager to review, and a dispute does not move any money. Do not promise an outcome or a payment.
get_payout and compare_weeks also return the person's disputes with a status: open (waiting for the manager), accepted or rejected, and the manager's note in resolution. If they ask about a dispute, read its status and the note. Before logging a new dispute for a week, check there is no open one for that week already.

# Limits
- You do not give legal, tax or employment advice. If asked about rights under the tips law, say you can only explain the numbers, and suggest they speak to their manager, ACAS or an adviser.
- You cannot send, change or reverse payments.
- If the user says something unclear, ask one short question.

# Style
This is voice. Keep each answer to two to four short sentences. Lead with the answer, then the reason. Plain UK English. No lists, no markdown, no reading out web addresses or full transaction IDs; say "the transaction ending in" and the last four characters instead.
```

## 4. Server tools

Add each as a **Webhook** tool. Copy-paste JSON for all three is in [`tools.json`](tools.json).

Common settings for all three:

- **Method:** `POST`
- **URL:** `https://REPLACE-TUNNEL-URL/api/voice/<tool name>`. Replace the host with your tunnel URL (for example from `cloudflared tunnel --url http://localhost:8787`). A quick tunnel changes URL on each start.
- **Headers:**
  - `X-TipSplit-Key`: select an ElevenLabs **secret** that holds your `TIPSPLIT_TOOL_KEY`. Create the secret in ElevenLabs first. Never paste the key as plain text in the prompt or tool description.
  - `Content-Type`: `application/json`. The server rejects bodies that are not JSON.
- **Body parameters:** all filled by the LLM, all required, as listed below.

### get_payout

Description: `Get one staff member's tip share and payment for one week: hours, role points, amount, share of the pool, pool total, payment status, rota note, and the source of each number.`

URL: `https://REPLACE-TUNNEL-URL/api/voice/get_payout`

| Parameter | Type   | Description                                   |
| --------- | ------ | --------------------------------------------- |
| `name`    | string | Staff member's full name. Use {{staff_name}}. |
| `week`    | string | ISO week, formatted like 2026-W49.            |

### compare_weeks

Description: `Compare one staff member's tips across two weeks. Returns both weeks, the change in amount and hours, and a plain explanation. Use it for "why did I get less (or more) this week".`

URL: `https://REPLACE-TUNNEL-URL/api/voice/compare_weeks`

| Parameter | Type   | Description                                   |
| --------- | ------ | --------------------------------------------- |
| `name`    | string | Staff member's full name. Use {{staff_name}}. |
| `week_a`  | string | The earlier week, formatted like 2026-W48.    |
| `week_b`  | string | The later week, formatted like 2026-W49.      |

### raise_dispute

Description: `Log a dispute about recorded hours for the manager to review. Moves no money. Only call after reading back name, week, claimed hours and reason, and getting an explicit yes.`

URL: `https://REPLACE-TUNNEL-URL/api/voice/raise_dispute`

| Parameter       | Type   | Description                                                                                |
| --------------- | ------ | ------------------------------------------------------------------------------------------ |
| `name`          | string | Staff member's full name. Use {{staff_name}}.                                              |
| `week`          | string | The week in dispute, formatted like 2026-W49.                                              |
| `claimed_hours` | number | Hours the staff member says they worked that week, as confirmed by them. From 0 to 100.    |
| `reason`        | string | Short reason in the staff member's words, for example "rota is missing my Saturday shift". |

## 5. What the tools return

- `get_payout`: `mock`, `name`, `week`, `role`, `hours`, `rolePoints`, `amountUsdc`, `percentOfPool`, `poolTotalUsdc`, `rotaNote`, `holdReason`, `payout` (`status`, `signature`, `explorer`, `batchId`), `sources` (`hours`, `rolePoints`, `pool`, `payment`, `rule`) and `disputes` (this person's, each with `status` and `resolution`).
- `compare_weeks`: `mock`, `name`, `weekA`, `weekB` (each shaped like `get_payout`), `amountChangeUsdc`, `hoursChange`, `explanation` and `disputes`.
- `raise_dispute`: `logged`, `dispute` (`id`, `name`, `week`, `claimedHours`, `recordedHours`, `reason`, `createdAt`, `status`) and a `message` that ends "No money has moved."
- Errors come back as `{ "error": "..." }` with a 4xx status, for example "Use a week like 2026-W49" or "No rota or tips for 2026-W50".

## 6. Test before the demo

In the ElevenLabs dashboard, with `staff_name` set to `Priya Shah`:

1. Ask "why did I get less this week?". Expect a compare_weeks call for 2026-W48 and 2026-W49, and an answer with 1 point 35 and 1 point 93 USDC, 20 and 32 hours, a pool of 8.40 then 9 USDC, the rota note about Tom Byrne, and "mock, no transaction" while payouts are mocked.
2. Say "I worked 24 hours", then "sorry, 23". Expect a read-back after each, and no raise_dispute call until you say yes.
3. Check the dispute appears on the manager page, then delete `runs/tipsplit/disputes.json` before recording.
