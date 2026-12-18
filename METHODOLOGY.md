# Methodology

## What we compare

A request is one app input paired with one original model. We run that pair twice, once direct and once with Tier Zero. Both routes get the same task and the same saved tool data. The comparison is between two routes through one app.

A model call is one completed inference request with a distinct OpenRouter receipt. A conversation can generate several calls. For example, naming a chat, choosing a tool and writing a final reply took three calls on the direct route in Benchmark 01. Running a tool or formatting text in code adds no model call. We report local work separately from model calls.

We count the receipts associated with the completed requests in the published run. Unrelated calls and any failed attempts outside that set are outside the totals. Each published receipt has a hashed generation ID for duplicate detection.

## How we score answers

Each benchmark defines a check for its own task. A pair counts as a match only if both answers pass that check. The denominator is all paired requests.

**01 · Weather.** Read the recorded current temperature for the city. Search each reply for a signed or unsigned decimal number followed by a degree symbol and C, ignoring spaces around the symbol and letter case. At least one reading must equal the recorded Celsius value exactly. We allow different phrasing and optional Fahrenheit conversions. The check ignores other statements, including extra or contradictory readings. It cannot judge the quality of open-ended answers.

For every failed pair, the benchmark’s `mismatches.md` lists the original question, model ID, expected value and both replies side by side. The full replies remain in `recorded/`, including wording differences in passing pairs.

## Where the prices come from

For Benchmark 01 we used the USD charges OpenRouter returned on **16 December 2026**. We derived the [rates by model and provider](benchmarks/01-vercel-ai-chatbot/config.json) from the prompt and completion charges on the receipts. The same model can have different rates across providers. The count of cached input tokens is part of the input token count.

For each call, multiply uncached input, cached input and output tokens by their respective per-million rates, add the three charges and divide by one million. Replay checks each component against the recorded amounts using integer billionths of a dollar. It then adds the charges for each route.

Savings equal `100 × (direct cost − routed cost) / direct cost`. We use the full charges before rounding. The README shows costs to the nearest cent and percentages to the nearest whole point. `results.json` retains the recorded cost precision and reports savings to three decimal places.

## What replay verifies

Replay checks for a complete set of city and model pairs, missing or duplicate receipts, invalid token totals and mismatched tool-selection input hashes. It recomputes the scores, costs, counts and per-tier breakdown before comparing them with the published results, mismatch list and README table.

The public harness checks saved evidence. It cannot prove the provenance of a provider receipt, certify the routing service or predict the cost of a different workload. A live run makes new paid requests. Outputs, providers, cache hits and prices can change.

## Scope

The numbers cover model inference on the specified requests. They exclude hosting, tool charges, engineering and maintenance. The race illustrates calls. Neither the race nor the recorded costs establish a latency improvement.
