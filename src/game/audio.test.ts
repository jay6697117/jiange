import assert from 'node:assert/strict';
import test from 'node:test';
import { secondaryGain, soundGain } from '../engine/combatFeedback';
import type { SoundEvent } from '../engine/types';

test('contact reduces simultaneous secondary cues while keeping warnings and results intact', () => {
  const gold: SoundEvent = { type: 'gold', weight: 1 };
  const contact: SoundEvent = { type: 'contact', weight: 1 };
  const pile = Array(15).fill(gold);
  assert.equal(secondaryGain(pile), 1);
  const level = secondaryGain([contact, ...pile]);
  assert(level > 0 && level < secondaryGain([contact, gold]));
  assert.equal(soundGain(gold, level), level);
  for (const type of ['warning', 'alarm', 'boss', 'danger_impact', 'victory', 'defeat', 'contact', 'contact_heavy'] as const) {
    assert.equal(soundGain({ type, weight: 1 }, level), 1);
  }
});
