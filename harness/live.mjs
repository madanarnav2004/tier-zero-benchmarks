import { readFileSync } from 'node:fs';
import { inputs } from './replay.mjs';
import { compare, containsCelsius, folder } from './report.mjs';

const read = file => JSON.parse(readFileSync(new URL(file, folder), 'utf8'));
const openRouter = 'https://openrouter.ai/api/v1/chat/completions';

function routes(paired, env) {
  const { OPENROUTER_API_KEY: direct, TIER_ZERO_API_KEY: tier, TIER_ZERO_CHAT_URL: url } = env;
  if (!direct?.trim()) throw Error('Set OPENROUTER_API_KEY before a live run.');
  const targets = [{ name: 'Direct', url: openRouter, key: direct }];
  if (paired) {
    if (!tier?.trim() || tier.trim() === direct.trim()) {
      throw Error('Set a separate TIER_ZERO_API_KEY for early access.');
    }
    if (!URL.canParse(url)) throw Error('Set TIER_ZERO_CHAT_URL to the full HTTPS chat endpoint.');
    const target = new URL(url);
    if (target.protocol !== 'https:' || target.username || target.password || target.search || target.hash) {
      throw Error('Use an HTTPS endpoint without credentials, query or fragment.');
    }
    targets.push({ name: 'Tier Zero', url: target.href, key: tier });
  }
  return targets;
}

// Never print credentials, upstream error bodies or a private endpoint.
async function post(target, body, send) {
  let data;
  try {
    const response = await send(target.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + target.key },
      body: JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(105_000),
    });
    if (response.ok) data = await response.json();
  } catch {
    throw Error(`${target.name} request failed. Check the connection and access settings.`);
  }
  const cost = data?.usage?.cost;
  if (!Number.isFinite(cost) || cost < 0 || !data?.choices?.[0]?.message) {
    throw Error(`${target.name} did not return a completion with a USD usage.cost. Stopping.`);
  }
  return { message: data.choices[0].message, units: Math.round(cost * 1e10) };
}

// Models see the whole tool menu. Only an exact getWeather request can read
// a fixture. No tool is allowed to perform an external action.
function weatherResult(call, city, snapshot) {
  if (call.function?.name === 'getWeather') {
    try {
      if (JSON.parse(call.function.arguments).city === city) return snapshot;
    } catch { /* Malformed arguments receive the same tool error. */ }
  }
  return { error: 'Tool outside benchmark scope' };
}

async function runRoute(target, input, send) {
  const { config, requests, weather } = input;
  const prompts = read('prompts.json');
  const tools = read('tools.json');
  const answers = [];
  let spent = 0;
  for (const { model, prompt, city } of requests) {
    async function complete(messages, kind) {
      if (spent >= 4_000_000_000) throw Error(`${target.name} reached the $0.40 stop. No more calls.`);
      const body = {
        model, messages, max_tokens: config.max_output_tokens[kind],
        provider: { max_price: config.openrouter.provider_max_price },
        reasoning: config.openrouter.reasoning[model],
        usage: { include: true },
      };
      if (kind === 'chat') body.tools = tools;
      const { message, units } = await post(target, body, send);
      spent += units;
      return message;
    }

    const user = { role: 'user', content: prompt };
    await complete([{ role: 'system', content: prompts.title }, user], 'title');
    const messages = [{ role: 'system', content: prompts.chat }, user];
    const snapshot = weather[city].result;
    let text = '';
    for (let step = 0; step < 5; step++) {
      const message = await complete(messages, 'chat');
      text = message.content ?? '';
      if (!message.tool_calls?.length) break;
      messages.push({ role: 'assistant', content: text, tool_calls: message.tool_calls });
      for (const call of message.tool_calls) {
        messages.push({
          role: 'tool', tool_call_id: call.id,
          content: JSON.stringify(weatherResult(call, city, snapshot)),
        });
      }
    }
    answers.push(containsCelsius(text, snapshot.current.temperature_2m));
  }
  return { cost_usd: (spent / 1e10).toFixed(10), answers };
}

export async function live(paired, env = process.env, send = fetch) {
  const targets = routes(paired, env); // Validate both configurations before spending anything.
  const input = inputs();
  const direct = await runRoute(targets[0], input, send);
  const requests = input.requests.length;
  if (!paired) return { config: input.config, results: { requests, direct } };
  const routed = await runRoute(targets[1], input, send);
  const matches = direct.answers.filter((ok, index) => ok && routed.answers[index]).length;
  return { config: input.config, results: compare(direct, routed, requests, matches) };
}
