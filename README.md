# Tier Zero benchmarks

Every Tier Zero benchmark, with the data and code to rerun it.

| Benchmark | App | Requests | Cost before → after | Saved | Same answer | Link |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| 01 | Vercel AI Chatbot | 25 | $0.22 → $0.05 | 76% | 96% | [Write-up](benchmarks/01-vercel-ai-chatbot/) |

We ran the same app with the same five models twice. For Benchmark 01, “same answer” means both replies gave the recorded Celsius value. This happened in 24 of 25 pairs. See the [one mismatch](benchmarks/01-vercel-ai-chatbot/mismatches.md).

![Two cars following the same requests. Direct used 75 model calls and Tier Zero used 25.](assets/race.png)

Each stop represents a model call. The race illustrates how many calls each route made. We did not measure latency.

## Rerun it

Run this command from the repository root with Node.js 24 or newer.

```sh
node harness/run.mjs replay
```

Replay works offline with no packages or keys. It checks token charges, totals both ledgers, scores the replies and prints the table above. Use `--json` for exact costs, counts and the routing breakdown.

Read the [methodology](METHODOLOGY.md), [make a new paid run](benchmarks/01-vercel-ai-chatbot/#live) or [suggest a benchmark](https://github.com/madanarnav2004/tier-zero-benchmarks/issues/new?template=suggest-a-benchmark.md).

The [harness](harness/) is [MIT licensed](LICENSE). The [data notes](benchmarks/01-vercel-ai-chatbot/#sources-and-licences) cover the prompts, requests and weather readings.

Built in Bengaluru by [Arnav Madan](https://www.linkedin.com/in/arnavmadan1/) and [Varun Murpani](https://www.linkedin.com/in/varun-murpani/).

Want this run on your own traffic? Get early access at [Tier Zero](https://tier-zero-landing.vercel.app/).
