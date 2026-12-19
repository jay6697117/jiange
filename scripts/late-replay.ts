// Full reruns of the stalled campaign fixtures, with the original investment rules.
import assert from 'node:assert/strict';
import { playRoute } from './routes';

for (const seed of [120, 113, 121, 123, 109, 115]) {
  const hero = seed === 120 ? 'guanping' : 'zhaotong';
  const difficulty = seed === 109 ? 'standard' : 'hell';
  const result = playRoute(seed, 'hold', 'default', hero, difficulty, Infinity, undefined, undefined, false);
  console.log(JSON.stringify(result));
  assert.equal(result.timeout, false);
  assert.equal(result.outcome, 'victory');
  assert(result.clock - result.waveEnds[17] < 240 * 60);
}
