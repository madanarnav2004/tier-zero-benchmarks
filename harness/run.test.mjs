import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { replay, verify } from './replay.mjs';
import { containsCelsius, folder, table } from './report.mjs';
import { live } from './live.mjs';

test('offline numbers, disagreements and README agree', () => {
  const report = replay();
  verify(report);
  assert.equal(report.results.requests, 25);
  assert.equal(report.results.direct.model_calls, 75);
  assert.equal(report.results.with_tier_zero.model_calls, 25);
  assert.deepEqual(report.results.mismatches, ['01-14']);
});

test('temperature scoring requires the expected value in Celsius', () => {
  assert(containsCelsius('Reading: **10.70 ° C**', 10.7));
  assert(!containsCelsius('51.3°F', 10.7));
  assert(!containsCelsius('-10.7°C', 10.7));
  assert(!containsCelsius('110.7°C', 10.7));
});

// Respond from the published ledgers. No network, API keys or billable calls.
test('both live routes send the same requests and keep credentials separate', async () => {
  const env = {
    OPENROUTER_API_KEY: randomUUID(),
    TIER_ZERO_API_KEY: randomUUID(),
    TIER_ZERO_CHAT_URL: 'https://example.org/chat/completions',
  };
  const rows = ['direct', 'tier-zero'].map(route =>
    readFileSync(new URL(`recorded/${route}.jsonl`, folder), 'utf8').trim().split('\n').map(JSON.parse));
  const position = [0, 0];
  const mock = async (url, options) => {
    const route = Number(url === env.TIER_ZERO_CHAT_URL);
    if (!route) assert.equal(url, 'https://openrouter.ai/api/v1/chat/completions');
    assert.equal(options.headers.Authorization, 'Bearer ' + (route ? env.TIER_ZERO_API_KEY : env.OPENROUTER_API_KEY));
    assert.equal(options.redirect, 'error');
    const body = JSON.parse(options.body);
    const step = !body.tools ? 'title' : body.messages.at(-1).role === 'tool' ? 'reply' : 'tool_choice';
    const row = rows[route][position[route]];
    assert.equal(row.model, body.model);
    assert.equal(body.messages[1].content, `What is the current temperature in ${row.city}?`);
    if (step === 'reply') {
      assert.equal(JSON.parse(body.messages.at(-1).content).cityName, row.city);
      position[route]++;
    }
    const message = step === 'tool_choice'
      ? { tool_calls: [{ id: 'choice', type: 'function', function: {
          name: row.tool_choice.name, arguments: JSON.stringify(row.tool_choice.arguments),
        } }] }
      : { content: row[step].text };
    const cost = Number(row[step].receipt?.cost_usd ?? 0);
    return Response.json({ choices: [{ message }], usage: { cost } });
  };
  const { config, results } = await live(true, env, mock);
  assert.deepEqual(position, [25, 25]);
  assert.equal(table(config, results), table(config, replay().results));
});

test('incomplete settings or missing charges cannot produce a live result', async () => {
  const env = { OPENROUTER_API_KEY: randomUUID(), TIER_ZERO_API_KEY: randomUUID() };
  let attempts = 0;
  const empty = async () => { attempts++; return Response.json({}); };
  await assert.rejects(live(false, {}, empty), /OPENROUTER_API_KEY/);
  await assert.rejects(live(true, env, empty), /TIER_ZERO_CHAT_URL/);
  assert.equal(attempts, 0);
  await assert.rejects(live(false, env, empty), /usage.cost/);
  assert.equal(attempts, 1);
});
