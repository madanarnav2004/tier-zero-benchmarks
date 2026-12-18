import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { folder, containsCelsius, compare, mismatchTable, table } from './report.mjs';

const text = name => readFileSync(new URL(name, folder), 'utf8');
const json = name => JSON.parse(text(name));
const lines = name => text(name).trim().split(/\r?\n/).map(JSON.parse);

// Load in requests.jsonl order, but join the two ledgers by ID.
export function inputs() {
  const config = json('config.json');
  const requests = lines('requests.jsonl');
  const weather = json('recorded/weather.json');
  const models = new Set(config.original_models);
  const pairs = new Set();
  const ids = new Set();
  for (const { id, city, model, prompt } of requests) {
    const result = weather[city]?.result;
    assert(result && models.has(model), `Unknown city or model in ${id}`);
    assert.equal(result.cityName, city);
    assert.equal(result.current_units.temperature_2m, '°C');
    assert(Number.isFinite(result.current.temperature_2m));
    assert.equal(prompt, `What is the current temperature in ${city}?`);
    assert(!ids.has(id), `Duplicate request ${id}`);
    ids.add(id);
    pairs.add(`${city}/${model}`);
  }
  assert.equal(pairs.size, requests.length, 'Repeated city/model pair');
  assert.equal(pairs.size, models.size * Object.keys(weather).length, 'Missing city/model pair');
  return { config, requests, weather };
}

function ledger(name, count) {
  const rows = lines(`recorded/${name}.jsonl`);
  const byId = new Map(rows.map(row => [row.id, row]));
  assert.equal(rows.length, count, `Wrong record count for ${name}`);
  assert.equal(byId.size, count, `Repeated ID in ${name}`);
  return byId;
}

// Every archived price is an exact number of thousandths of a dollar per
// million tokens. Use billionths of a dollar for all intermediate sums.
const units = value => {
  const n = Number(value) * 1e9;
  assert(Number.isSafeInteger(Math.round(n)) && n >= 0 && Math.abs(n - Math.round(n)) < 1e-5);
  return Math.round(n);
};
const usd = n => (n / 1e9).toFixed(8);
const rate = value => {
  const n = Number(value) * 1000;
  assert(Number.isSafeInteger(n) && n > 0, 'Missing or invalid historical rate');
  return n;
};

function checkCharge(receipt, prices, seen) {
  const { generation_sha256, request_sha256, model, provider, input_tokens: input,
    output_tokens: output, cached_input_tokens: cached, total_tokens } = receipt;
  for (const hash of [generation_sha256, request_sha256]) assert.match(hash, /^[a-f0-9]{64}$/);
  assert(!seen.has(generation_sha256), 'Duplicate charge');
  seen.add(generation_sha256);
  for (const count of [input, output, cached]) assert(Number.isSafeInteger(count) && count >= 0);
  assert(cached <= input, 'Cached tokens cannot exceed input tokens');
  assert.equal(total_tokens, input + output, 'Inconsistent token counts');

  const price = prices.find(row => row.model === model && row.provider === provider);
  assert(price, `No rate for ${model} via ${provider}`);
  const prompt = (input - cached) * rate(price.input) + (cached ? cached * rate(price.cached_input) : 0);
  const completion = output * rate(price.output);
  assert.equal(prompt, units(receipt.input_usd), 'Input charge differs from the price schedule');
  assert.equal(completion, units(receipt.output_usd), 'Output charge differs from the price schedule');
  assert.equal(prompt + completion, units(receipt.cost_usd), 'Receipt total differs from its parts');
  return prompt + completion;
}

const bucket = () => ({ steps: 0, model_calls: 0, cost: 0 });
function totals(routes) {
  return {
    input_tokens: 0, cached_input_tokens: 0, output_tokens: 0, correct_temperatures: 0,
    routes: Object.fromEntries(routes.map(name => [name, bucket()])),
  };
}

function summarize({ routes, ...counts }) {
  let cost = 0;
  let model_calls = 0;
  const breakdown = {};
  for (const [name, entry] of Object.entries(routes)) {
    cost += entry.cost;
    model_calls += entry.model_calls;
    breakdown[name] = { steps: entry.steps, model_calls: entry.model_calls, cost_usd: usd(entry.cost) };
  }
  return { cost_usd: usd(cost), model_calls, ...counts, breakdown };
}

export function replay() {
  const { config, requests, weather } = inputs();
  const direct = ledger('direct', requests.length);
  const routed = ledger('tier-zero', requests.length);
  const before = totals(['title', 'tool_choice', 'reply']);
  const after = totals(['tier_0_code', 'tier_1_small_model', 'tier_2_fallback', 'original_model_tool_choice']);
  const seen = new Set();
  const mismatches = [];

  function record(row, request, totals, expected, patched) {
    assert(row, `Missing record for ${request.id}`);
    assert.equal(row.model, request.model);
    assert.equal(row.city, request.city);
    assert.equal(row.tool_choice.name, 'getWeather');
    assert.deepEqual(row.tool_choice.arguments, { city: request.city });
    for (const name of ['title', 'tool_choice', 'reply']) {
      const step = row[name];
      if (name !== 'tool_choice') assert(step.text.trim(), `Missing ${name} in ${request.id}`);
      if (patched && name !== 'tool_choice') {
        assert.equal(step.route, 'code');
        assert.equal(step.receipt, undefined, 'Code step has an inference charge');
        totals.routes.tier_0_code.steps++;
        continue;
      }
      assert.equal(step.route, 'original_model');
      const receipt = step.receipt;
      assert.equal(receipt.model, request.model);
      const group = totals.routes[patched ? 'original_model_tool_choice' : name];
      group.steps++;
      group.model_calls++;
      group.cost += checkCharge(receipt, config.openrouter.usd_per_million_tokens, seen);
      for (const field of ['input_tokens', 'cached_input_tokens', 'output_tokens']) {
        totals[field] += receipt[field];
      }
    }
    const ok = containsCelsius(row.reply.text, expected);
    if (ok) totals.correct_temperatures++;
    return ok;
  }

  for (const request of requests) {
    const left = direct.get(request.id);
    const right = routed.get(request.id);
    const expected = weather[request.city].result.current.temperature_2m;
    const a = record(left, request, before, expected, false);
    const b = record(right, request, after, expected, true);
    assert.equal(left.tool_choice.receipt.request_sha256, right.tool_choice.receipt.request_sha256,
      `Different tool-choice input in ${request.id}`);
    if (!a || !b) mismatches.push({ request, expected, before: left.reply.text, after: right.reply.text });
  }
  const results = compare(summarize(before), summarize(after), requests.length, requests.length - mismatches.length);
  results.mismatches = mismatches.map(({ request }) => request.id);
  return { config, results, mismatches };
}

// Expected values are read only after the full calculation.
export function verify({ config, results, mismatches }) {
  assert.deepEqual(results, json('results.json'), 'Computed results differ from results.json');
  assert(text('mismatches.md').includes(mismatchTable(mismatches)), 'Mismatch table is stale');
  assert(text('../../README.md').includes(table(config, results)), 'README results table is stale');
}
