import { replay, verify } from './replay.mjs';
import { table } from './report.mjs';

const [mode = 'replay', flag, ...rest] = process.argv.slice(2);
try {
  if (rest.length) throw Error('Unexpected command arguments.');
  if (mode === 'replay' && (!flag || flag === '--json')) {
    const report = replay();
    verify(report);
    console.log(flag === '--json' ? JSON.stringify(report.results, null, 2) : table(report.config, report.results));
  } else if (mode === 'live' && (!flag || flag === '--with-tier-zero')) {
    const { live } = await import('./live.mjs');
    const paired = flag === '--with-tier-zero';
    const { config, results } = await live(paired);
    console.log(table(config, results));
    if (!paired) console.log('Direct only. Use --with-tier-zero for a paired live run.');
    else {
      const missed = results.direct.answers.flatMap((ok, i) =>
        ok && results.with_tier_zero.answers[i] ? [] : [i + 1]);
      if (missed.length) console.log('Temperature mismatches at requests.jsonl lines:', missed.join(', '));
    }
  } else {
    throw Error('Usage: node harness/run.mjs replay [--json] | live [--with-tier-zero]');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
