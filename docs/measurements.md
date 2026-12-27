# What changed when we reused a workflow?

[한국어](measurements.ko.md) · [Home](../README.md) · [Per-call CSV](measurements.csv) · [Prompts and counts](measurements.json) · [All six final answers](outputs.json)

A saved workflow skips the planning step. Across three pairs of runs, **the app sent 10 jobs on the first runs and 7 on reuse. Reported tokens fell from 174,969 to 114,934.** All 17 reports omitted prices. The change in actual payments or credit deductions is unknown.

## Three requests, each run twice

On December 27, 2026, a test bridge connected the Plum Office 1.0.0-rc.1 interface to its production Windows runner. A signed-in Codex CLI handled fictional bookshop and club tasks. These figures come from that session. The RC4 offline replay checked calculations, outputs and the comparison view using all 17 recorded responses. Three planner prompts and six team prompts for the event page have changed since the measurement. The replay incurred no new model calls and provides no estimate of RC4 savings.

| Observed | A · CEO plans first | B · Saved workflow | Change |
| --- | ---: | ---: | ---: |
| App jobs | 10 | 7 | −30.0% |
| All input | 171,625 | 113,078 | −34.1% |
| Cached portion of input | 7,680 | 16,512 | +115.0% |
| All output | 3,344 | 1,856 | −44.5% |
| Reasoning portion of output | 204 | 225 | +10.3% |
| **Total tokens** | **174,969** | **114,934** | **−34.3%** |
| Jobs with a price report | 0/10 | 0/7 | — |
| Actual bill | Unknown | Unknown | — |

| Calculated equivalent | A | B | Change |
| --- | ---: | ---: | ---: |
| Standard API prices | $0.2255947 | $0.0938861 | −58.4% |
| Standard credits | 5.6398675 | 2.3471525 | −58.4% |
| API prices without the cache discount | $0.2401867 | $0.1095725 | −54.4% |

The two equivalents price the same tokens in different units. Do not add them together or divide a monthly subscription fee by the number of calls. Check your provider for plan allowances, additional credits consumed and billed amounts.

## Results by task

| Task | Calls A → B | Tokens A → B | API equivalent A → B | Change in equivalent |
| --- | --- | --- | --- | ---: |
| Closure notice | 2 → 1 | 33,796 → 14,384 | $0.0273433 → $0.0014588 | −94.7% |
| Venue decision | 3 → 2 | 48,958 → 28,956 | $0.0453711 → $0.0029424 | −93.5% |
| Event page | 5 → 4 | 92,215 → 71,594 | $0.1528803 → $0.0894849 | −41.5% |

- **Closure notice** — Both drafts used a title and two sentences to announce a March 4 closure and reopening at 10 a.m. on March 5. They were 54 and 65 characters long.
- **Venue decision** — Both selected venue B for its 60 seats and ₩240,000 rental fee. Each accommodated 45 people and left ₩10,000 from the ₩250,000 budget. The answers were 114 and 73 characters long.
- **Event page** — Both included a title, meta description, schedule, venue, capacity and instructions for free sign-up. The HTML for [A](images/event-a.png) was 1,387 characters long. [B](images/event-b.png) reached 1,829, exceeding the limit by 29. We counted Unicode code points, including spaces, line breaks and tags.

A met the selected requirements in 3/3 tasks and B in 2/3. We did not score writing quality or aesthetic appeal. For a recurring notice, save the assignment and check changed constraints before approving the next draft. A one-off question can go straight to Quick question. This study did not test that route.

## Why the percentages differ

The three planning jobs requested GPT-6.1 Sol. They accounted for 59,029 tokens and $0.1163700 at API rates, or 51.6% of the A equivalent. The other seven jobs used 115,940 tokens ($0.1092247) in A and 114,934 tokens ($0.0938861) in B. Planning accounted for 59,029 of the 60,035-token difference. Requested models have different prices.

The final author on the event page also reported 16,512 cached input tokens in B. Repricing the same tokens without the cache discount changes the B event page equivalent to $0.1051713. The difference from A moves from −41.5% to −31.2%. This is a sensitivity calculation. We did not run a separate trial with caching disabled.

## Procedure and limits

1. We requested GPT-6.1 Sol at low effort for each A plan. The user prompts specified roles. Department caps were one, two and four. Approval was on. Automatic review, related-room lookup, earlier conversations and attachments were off.
2. After each A, we saved the plan and ran B in a new room with the same Korean request. We kept the teams, requested models, reasoning effort and dependencies. A used CEO-written briefs. B constructed team instructions from the new request. The full prompts sent to the models could differ.
3. One call means one job the app sent to a CLI. Internal provider request counts are unknown. We priced the requested model names because responses omitted actual model IDs. No jobs were interrupted or retried.
4. We always ran A before B, once per task. This design cannot separate order effects, cache hits, answer length or model variability. The 17 jobs are **nested within three pairs**. These results do not predict a savings rate for other work or plans.

## Calculation and verification

Uncached input equals all input minus cache reads. Total tokens equal all input plus all output. Reasoning is already part of output.

```text
Per-call equivalent = (uncached input × input rate + cache reads × cached rate + all output × output rate) / 1,000,000
Percent change = (B total − A total) / A total × 100
```

Rates as of December 27, 2026, per million tokens, in the order **uncached input / cached input / output**. We used standard-speed text rates. Tax, individual agreements, additional cache-write charges, speed premiums and subscription allowances are excluded.

| Requested model | API USD | Standard credits |
| --- | --- | --- |
| GPT-6 Luna | 0.1 / 0.01 / 0.5 | 2.5 / 0.25 / 12.5 |
| GPT-6.1 Terra | 1 / 0.05 / 5 | 25 / 1.25 / 125 |
| GPT-6.1 Sol | 2 / 0.1 / 10 | 50 / 2.5 / 250 |

Sources are [OpenAI API pricing](https://developers.openai.com/api/docs/pricing?context-length=short), the [GPT-6.1 Sol model page](https://developers.openai.com/api/docs/models/gpt-6.1-sol) and the [ChatGPT credit rate card](https://help.openai.com/en/articles/12642688-chatgpt-rate-card-for-plus-pro-and-business). The values used for these calculations are in [cost-core.js](../cost-core.js).

Run these commands with Node.js in the extracted source folder. The first prints aggregate and per-task figures. The second checks the published CSV. Both run offline and require no account.

```sh
node scripts/measurements.cjs
node scripts/measurements.cjs --check
```

Empty `provider_usd` and `billed_usd` cells mean no report. To compare your own work, open **Usage → Compare runs**. Use **Record statement amounts** only when a statement attributes a specific value to each run. See [Read usage correctly](guide.md#read-usage-correctly) for units and storage.
