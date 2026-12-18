# Tier Zero on Vercel’s AI Chatbot template

Same app, same requests, same models. Once direct, once with Tier Zero in front.

## What we ran

We took the weather flow from [Vercel’s AI Chatbot template](https://github.com/vercel/chatbot) at commit [a8989b522fa3672a2ae52f053105e40993b36ca1](https://github.com/vercel/chatbot/commit/a8989b522fa3672a2ae52f053105e40993b36ca1). The app names the conversation, lets a model choose a tool and turns the tool’s result into a reply.

We ran those calls on 16 December 2026 with AI SDK 7.0.15 and the template’s prompts and tool definitions. On the second route, Tier Zero ran as a local patch. Both runs skipped the interface, sign-in, database writes, streaming and Vercel Gateway.

## The requests

We asked “What is the current temperature in London?” and repeated the question for Tokyo, New York, Paris and Sydney. Each of the five models got all five cities, giving us 25 requests per route. Both routes used the same saved Open-Meteo reading for each city. No customer messages went into the test.

[All requests](requests.jsonl) · [Recorded readings](recorded/weather.json) · [Prompts](prompts.json) · [Tools](tools.json)

## Models

We called all five models through OpenRouter. In each pair the same model got exactly the same input to choose the tool. The two ledgers include a SHA-256 hash of that input.

Prices below are USD per million tokens, calculated from the 16 December 2026 receipts. The input column shows uncached tokens.

| Model ID | Provider | Input | Output |
| --- | --- | ---: | ---: |
| `moonshotai/kimi-k2.5` | Amazon Bedrock | $0.60 | $3.00 |
| `openai/gpt-4.1` | OpenAI | $2.00 | $8.00 |
| `anthropic/claude-sonnet-4.6` | Claude Platform on AWS | $3.00 | $15.00 |
| `google/gemini-3.5-flash` | Google | $1.50 | $9.00 |
| `meta-llama/llama-3.1-8b-instruct` | Groq | $0.05 | $0.08 |
| `meta-llama/llama-3.1-8b-instruct` | DeepInfra | $0.02 | $0.04 |
| `meta-llama/llama-3.1-8b-instruct` | Amazon Bedrock | $0.22 | $0.22 |

Groq charged $0.025 per million cached input tokens. We added the actual charges on each receipt. The [configuration](config.json) records the models, prices and output limits. The run assigned no separate small or frontier model, so those two configuration fields are `null`.

## How the routing worked

The direct route called the model three times per question. The model wrote the chat title, chose `getWeather` and wrote the reply. With Tier Zero, the same model still chose the tool.

**Tier 0 · Code.** Code recognized the exact question and built a title such as “London Temperature.” After the tool returned, it checked the city, coordinates, time zone, units and timestamp. If the reading was valid and at most 30 minutes old at capture, code formatted the reply in Celsius and Fahrenheit.

**Tier 1 · Small model.** This test had no small-model step.

**Tier 2 · Fallback.** If code couldn’t handle a title or reply, the app would keep its original model for that step. All 25 requests passed the checks. None needed a fallback.

## Results

Inference cost fell from $0.22 to $0.05. We saved 76%, calculated before rounding the bills. Model calls fell from 75 to 25.

| Measure | Direct | With Tier Zero |
| --- | ---: | ---: |
| Inference cost | $0.22308422 | $0.05462642 |
| Model calls | 75 | 25 |
| Input tokens | 143,170 | 31,900 |
| Cached tokens included in input | 2,560 | 1,536 |
| Output tokens | 1,197 | 582 |
| Recorded °C in reply | 24 / 25 | 25 / 25 |

The direct route spent $0.00489939 on titles, $0.05466490 on tool choice and $0.16351993 on replies. The table below shows where those steps went with Tier Zero.

| Route | Steps | Model calls | Cost |
| --- | ---: | ---: | ---: |
| Tier 0 · Title and reply | 50 | 0 | $0 |
| Tier 1 · Small model | 0 | 0 | $0 |
| Tier 2 · Fallback | 0 | 0 | $0 |
| Original model · Tool choice | 25 | 25 | $0.05462642 |

The original model always chose the tool. We counted that separately from fallback. See the [full results](results.json), [direct receipts](recorded/direct.jsonl) and [Tier Zero receipts](recorded/tier-zero.jsonl).

## Where answers differed

We counted a match when both replies included the recorded Celsius value. That happened in 24 of 25 pairs, or 96%. We allowed different wording.

In the [one mismatch](mismatches.md), `meta-llama/llama-3.1-8b-instruct` received “What is the current temperature in New York?” The saved reading was 10.7°C.

| Direct | With Tier Zero |
| --- | --- |
| Document created. | The current temperature in New York is 10.7°C (51.3°F). |

## Limits

These 25 requests cover one question and five supported cities. The weather tool already supplied the answer. The test tells us what it cost to name a chat and format a known result. It doesn’t establish savings or answer quality for other questions, open-ended chat or live traffic.

We excluded hosting, tools, engineering and maintenance. We didn’t measure end-to-end latency or test what happens when a fallback is needed.

## Reproduce it

### Replay

Run from the repository root with Node.js 24 or newer. No dependencies, keys or network access are needed.

```sh
node harness/run.mjs replay
```

Append `--json` to see the computed results. Replay scores the saved responses and checks the receipts. The original local patch is outside this repository.

### Live

Live mode makes **paid requests**. Use a temporary OpenRouter key with a hard spending limit. In Bash, from the repository root, run the direct route with the following commands.

```bash
read -rsp 'OpenRouter key ' OPENROUTER_API_KEY
export OPENROUTER_API_KEY
node harness/run.mjs live
unset OPENROUTER_API_KEY
```

Early-access users can instead run both routes with separate credentials. Use the full HTTPS chat completions URL from your Tier Zero setup. The harness expects an OpenAI-compatible chat interface and a USD `usage.cost` on every response, including zero for a free step. Availability of a public Tier Zero endpoint is [TODO].

```bash
read -rsp 'OpenRouter key ' OPENROUTER_API_KEY
read -rsp 'Tier Zero key ' TIER_ZERO_API_KEY
read -rp 'Tier Zero HTTPS chat completions URL ' TIER_ZERO_CHAT_URL
export OPENROUTER_API_KEY TIER_ZERO_API_KEY TIER_ZERO_CHAT_URL
node harness/run.mjs live --with-tier-zero
unset OPENROUTER_API_KEY TIER_ZERO_API_KEY TIER_ZERO_CHAT_URL
```

Both routes receive the same questions and saved weather data. The live harness uses direct HTTP requests. It performs no local routing. A hosted deployment may handle an old weather reading differently. Providers, prices and outputs may also change.

The runner stops making calls on a route after reported charges reach $0.40. The last call can take the total over that amount. Missing cost data or an API error stops the run, and earlier requests can still incur charges. The runner leaves the published files untouched.

## Sources and licences

Tier Zero wrote the temperature question in `requests.jsonl` for this test. The licence for that wording is [TODO]. The city names and weather observations come from [Open-Meteo](https://open-meteo.com/) and [GeoNames](https://www.geonames.org/), captured on 16 December 2026 under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We added city labels and converted units.

The prompts and tool definitions derive from the pinned Vercel template under [Apache 2.0](Apache-2.0.txt). See [NOTICE](NOTICE) for attribution and changes. The [MIT licence](../../LICENSE) covers the harness.

Not affiliated with or endorsed by Vercel.
