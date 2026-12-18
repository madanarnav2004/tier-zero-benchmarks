export const benchmark = '01-vercel-ai-chatbot';
export const folder = new URL(`../benchmarks/${benchmark}/`, import.meta.url);

// This benchmark checks one fact in each reply. Phrasing may differ.
export function containsCelsius(text, expected) {
  const readings = text.matchAll(/(-?\d+(?:\.\d+)?)\s*°\s*C\b/gi);
  return Array.from(readings, match => Number(match[1])).includes(expected);
}

export function compare(direct, routed, pairs, matches) {
  return {
    requests: pairs,
    direct,
    with_tier_zero: routed,
    saved_usd: (Number(direct.cost_usd) - Number(routed.cost_usd)).toFixed(8),
    saved_percent: Number(direct.cost_usd) > 0 ? Number((100 * (1 - routed.cost_usd / direct.cost_usd)).toFixed(3)) : null,
    matching_pairs: matches,
    same_answer_percent: 100 * matches / pairs,
  };
}

export function table(config, result) {
  const usd = amount => '$' + Number(amount).toFixed(2);
  const before = usd(result.direct.cost_usd);
  const after = result.with_tier_zero ? usd(result.with_tier_zero.cost_usd) : '—';
  const percent = n => n == null ? '—' : Math.round(n) + '%';
  return [
    '| Benchmark | App | Requests | Cost before → after | Saved | Same answer | Link |',
    '| --- | --- | ---: | ---: | ---: | ---: | --- |',
    `| ${config.benchmark} | ${config.app} | ${result.requests} | ${before} → ${after} | ${percent(result.saved_percent)} | ${percent(result.same_answer_percent)} | [Write-up](benchmarks/${benchmark}/) |`,
  ].join('\n');
}

export function mismatchTable(mismatches) {
  return [
    '| Request | Original model | Recorded °C | Direct | With Tier Zero |',
    '| --- | --- | ---: | --- | --- |',
    ...mismatches.map(({ request, expected, before, after }) =>
      `| ${request.prompt} | ${request.model} | ${expected} | ${before} | ${after} |`),
  ].join('\n');
}
