import test from 'node:test';
import assert from 'node:assert/strict';
import { buyAttributeTome, createGameState } from './simulation';

for (const attr of ['str', 'agi', 'int'] as const) {
  test(`five ${attr} books equal five single purchases and retry once`, () => {
    const batch = createGameState({ heroId: 'jiangwei', difficulty: 'standard', seed: 123 });
    const singles = createGameState({ heroId: 'jiangwei', difficulty: 'standard', seed: 123 });
    for (const state of [batch, singles]) {
      state.gold = 4750;
      state.hero.hp = Math.floor(state.hero.hp * 0.37);
      state.hero.mp = Math.floor(state.hero.mp * 0.41);
    }
    assert.equal(buyAttributeTome(batch, attr, 5, 'purchase').ok, true);
    for (let i = 0; i < 5; i++) assert.equal(buyAttributeTome(singles, attr).ok, true);
    assert.equal(batch.gold, 0);
    assert.deepEqual(batch.hero.derived, singles.hero.derived);
    assert.equal(batch.hero.hp, singles.hero.hp);
    assert.equal(batch.hero.mp, singles.hero.mp);
    assert.equal(batch.hero.bonusStr, singles.hero.bonusStr);
    assert.equal(batch.hero.bonusAgi, singles.hero.bonusAgi);
    assert.equal(batch.hero.bonusInt, singles.hero.bonusInt);
    const sounds = batch.soundQueue.length;
    assert.equal(buyAttributeTome(batch, attr, 5, 'purchase').ok, true);
    assert.equal(batch.gold, 0);
    assert.equal(batch.soundQueue.length, sounds);
    assert.deepEqual(batch.hero.derived, singles.hero.derived);
    assert.equal(buyAttributeTome(batch, attr === 'str' ? 'agi' : 'str', 5, 'purchase').ok, false);
  });
}

test('five books require full payment and retain the outcome of the same request', () => {
  const state = createGameState({ heroId: 'jiangwei', difficulty: 'standard', seed: 5 });
  state.gold = 4749;
  const before = { ...state.hero.derived };
  const failed = buyAttributeTome(state, 'str', 5, 'rejected');
  assert.equal(failed.ok, false);
  assert.equal(state.gold, 4749);
  assert.deepEqual(state.hero.derived, before);
  state.gold = 4750;
  assert.deepEqual(buyAttributeTome(state, 'str', 5, 'rejected'), failed);
  assert.equal(state.gold, 4750);
  assert.equal(buyAttributeTome(state, 'str', 5).ok, false);
  assert.equal(buyAttributeTome(state, 'str', 5, 'new-request').ok, true);
  assert.equal(state.gold, 0);
});
