import assert from 'node:assert/strict';
import test from 'node:test';
import { beginDamageAction } from './combatFeedback';
import { OPENING_GATE_TOWER, earlyBonus } from './opening';
import {
  applyDamageToEnemy, buildHudSnapshot, callNextWaveEarly, createGameState,
  issueOpeningOrder, setTimeScale, stepSimulation,
} from './simulation';
import type { EnemyEntity, GameState, InputState } from './types';

const INPUT: InputState = { up: false, down: false, left: false, right: false, mouseWorldX: 0, mouseWorldY: 0 };
const fresh = () => createGameState({ heroId: 'guanping', difficulty: 'standard', seed: 1 });
const leftTower = (state: GameState) => state.towers.find(tower => tower.id === OPENING_GATE_TOWER)!;

test('opening is visible and actionable up to 100 units from spawn', () => {
  for (const distance of [99, 100, 101]) {
    const state = fresh();
    state.hero.x += distance;
    assert.equal(buildHudSnapshot(state).openingAvailable, distance <= 100);
    assert.equal(issueOpeningOrder(state, 'hero', 1).ok, distance <= 100);
    assert.equal(state.hero.targetX, distance <= 100 ? 1200 : null);
    assert.equal(state.hero.targetY, distance <= 100 ? 700 : null);
  }
  const state = fresh();
  state.hero.dead = true;
  assert.equal(buildHudSnapshot(state).openingAvailable, false);
  assert.equal(issueOpeningOrder(state, 'hero', 1).ok, false);
});

test('opening and original declaration share one reward and a wave-local lock', () => {
  const state = fresh();
  state.waveTimer = 10.68;
  assert.equal(issueOpeningOrder(state, 'tower', 2).ok, false);
  assert.equal(issueOpeningOrder(state, 'tower', 1).ok, true);
  assert.equal(callNextWaveEarly(state, 1), false);
  assert.equal(issueOpeningOrder(state, 'hero', 1).ok, false);
  assert.equal(issueOpeningOrder(state, 'tower', 1).ok, false);
  assert.equal(state.gold, 750 - 450 + 267);
  assert.equal(state.wood, 4);
  assert.equal(leftTower(state).level, 2);
  assert.equal(state.waveState, 'spawning');
  assert.equal(state.waveTimer, 0);
  assert.equal(buildHudSnapshot(state).openingAvailable, false);
  const plain = fresh();
  assert.equal(callNextWaveEarly(plain, 1), true);
  assert.equal(callNextWaveEarly(plain, 1), false);
  assert.equal(issueOpeningOrder(plain, 'tower', 1).ok, false);
  assert.equal(leftTower(plain).level, 1);
  assert.equal(plain.gold, 1025);
  plain.wave = 2;
  plain.waveState = 'countdown';
  plain.waveTimer = 12;
  assert.equal(callNextWaveEarly(plain, 1), false);
  assert.equal(issueOpeningOrder(plain, 'hero', 2).ok, false);
  assert.equal(callNextWaveEarly(plain, 2), true);
  assert.equal(plain.gold, 1325);
});

test('left tower is revalidated before the lock and before any reward changes affordability', () => {
  for (const invalidate of [
    (state: GameState) => { state.gold = 449; },
    (state: GameState) => { state.wood = 3; },
    (state: GameState) => { leftTower(state).level = 2; },
    (state: GameState) => { leftTower(state).hp = 0; },
    (state: GameState) => { state.towers = state.towers.filter(tower => tower.id !== OPENING_GATE_TOWER); },
  ]) {
    const state = fresh();
    invalidate(state);
    const before = { gold: state.gold, wood: state.wood, waveTimer: state.waveTimer, rng: state.rngState };
    assert.equal(buildHudSnapshot(state).openingTowerReady, false);
    assert.equal(issueOpeningOrder(state, 'tower', 1).ok, false);
    assert.deepEqual({ gold: state.gold, wood: state.wood, waveTimer: state.waveTimer, rng: state.rngState }, before);
    assert.equal(state.waveState, 'countdown');
    assert.equal(state.opening, null);
    assert.equal(issueOpeningOrder(state, 'hero', 1).ok, true);
  }
  const exact = fresh();
  exact.gold = 450;
  exact.wood = 4;
  assert.equal(buildHudSnapshot(exact).openingTowerReady, true);
  assert.equal(issueOpeningOrder(exact, 'tower', 1).ok, true);
  assert.equal(exact.gold, 275);
  assert.equal(exact.wood, 0);
});

test('natural expiry and near-expiry rewards follow the game clock at all three speeds', () => {
  for (const speed of [1, 1.5, 2] as const) {
    const state = fresh();
    setTimeScale(state, speed);
    assert.equal(state.waveTimer, 11);
    while (state.elapsed < 10.9) stepSimulation(state, INPUT, 1 / 60);
    assert.equal(buildHudSnapshot(state).openingAvailable, true);
    assert.equal(earlyBonus(state.waveTimer), 80);
    assert.equal(issueOpeningOrder(state, 'hero', 1).ok, true);
    assert.equal(state.gold, 830);

    const skipped = fresh();
    setTimeScale(skipped, speed);
    for (let step = 0; step < 11 * 60 / speed; step++) stepSimulation(skipped, INPUT, 1 / 60);
    assert.equal(buildHudSnapshot(skipped).openingAvailable, false, `speed ${speed}, remaining ${skipped.waveTimer}`);
    assert.equal(issueOpeningOrder(skipped, 'hero', 1).ok, false);
    assert.equal(callNextWaveEarly(skipped, 1), false);
    assert.equal(skipped.gold, 750);
  }
});

function enemyFixture(state: GameState, overrides: Partial<EnemyEntity> = {}): EnemyEntity {
  return {
    ...state.enemies[0], id: 'wave_fixture', name: '魏国刀盾兵',
    x: 1120, y: 490, hp: 300, maxHp: 300, baseArmor: 0,
    isWild: false, isBoss: false, magicImmune: false,
    ...overrides,
  };
}

test('opening hit ignores immunity and non-route damage and preserves the contacted target', () => {
  const state = fresh();
  assert.equal(issueOpeningOrder(state, 'tower', 1).ok, true);
  const enemy = enemyFixture(state, { magicImmune: true });
  const source = beginDamageAction(state, 'tower', leftTower(state));
  assert.equal(applyDamageToEnemy(state, enemy, 50, 'magic', false, false, 0, false, undefined, source), 0);
  assert.equal(state.opening?.firstHit, null);
  const right = beginDamageAction(state, 'tower', state.towers[1]);
  applyDamageToEnemy(state, enemy, 50, 'pure', true, false, 0, false, undefined, right);
  assert.equal(state.opening?.firstHit, null);
  const prior = enemy.hp;
  applyDamageToEnemy(state, enemy, 120, 'pure', true, false, 0, false, undefined, source);
  const hit = state.opening!.firstHit!;
  assert.equal(hit.event, state.enemyDamageEvents.at(-1));
  assert.deepEqual([hit.event.source.id, hit.event.targetId, hit.event.actualDamage], [OPENING_GATE_TOWER, enemy.id, 120]);
  assert.deepEqual([hit.event.hpBefore, hit.event.hpAfter, hit.target.hp], [prior, prior - 120, prior - 120]);
  enemy.y += 9;
  assert.equal(hit.target.y, 490);
});

test('only fatal left tower damage within the first minute increments the route ledger', () => {
  const state = fresh();
  state.elapsed = 2;
  assert.equal(issueOpeningOrder(state, 'tower', 1).ok, true);
  const hit = (target: EnemyEntity, tower = leftTower(state)) => applyDamageToEnemy(
    state, target, 500, 'pure', true, false, 0, false, undefined, beginDamageAction(state, 'tower', tower),
  );
  const victim = enemyFixture(state);
  hit(victim, state.towers[1]);
  hit(victim);
  hit(enemyFixture(state, { isWild: true }));
  assert.equal(buildHudSnapshot(state).openingTowerKills, 0);
  state.elapsed = 62;
  hit(enemyFixture(state, { hp: 112 }));
  state.elapsed = 62.01;
  hit(enemyFixture(state));
  assert.equal(buildHudSnapshot(state).openingTowerKills, 1);
  assert.equal(state.opening?.towerKills[0].actualDamage, 112);
});

test('early feedback requires a real qualifying assassin or boss kill', () => {
  const state = fresh();
  state.elapsed = 170;
  const hit = (target: EnemyEntity) => applyDamageToEnemy(
    state, target, 500, 'pure', true, false, 0, true, undefined, beginDamageAction(state, 'hero', state.hero),
  );
  hit(enemyFixture(state, { policy: 'stealth_assassin' }));
  assert.equal(buildHudSnapshot(state).openingFeedback, null);
  hit(enemyFixture(state, { x: state.kongming.x, y: state.kongming.y - 100, name: '幽影刺客', policy: 'stealth_assassin' }));
  assert.deepEqual(buildHudSnapshot(state).openingFeedback, {
    kind: 'assassin_rescue', sourceName: '关平', targetName: '幽影刺客', elapsed: 170,
  });
  state.elapsed = 175;
  hit(enemyFixture(state, { name: '华雄', policy: 'boss_epic', isBoss: true, spawnedAt: 162 }));
  assert.equal(buildHudSnapshot(state).openingFeedback?.kind, 'assassin_rescue');
  hit(enemyFixture(state, { name: '华雄', policy: 'boss_epic', isBoss: true, spawnedAt: 164 }));
  assert.deepEqual(buildHudSnapshot(state).openingFeedback, {
    kind: 'boss_quick_kill', sourceName: '关平', targetName: '华雄', elapsed: 175,
  });
  state.elapsed = 180.01;
  assert.equal(buildHudSnapshot(state).openingFeedback, null);
});

test('archer streaks and an all-ranged roll still give a real hit within eight seconds', () => {
  for (const seed of [7, 51, 146, 816, 4341, 44699, 80069]) {
    for (const heroId of ['guanping','zhaotong','zhaoyun','jiangwei','fazheng'] as const) {
      for (const tick of [120, 654]) {
        const s = createGameState({heroId, difficulty:'standard', seed, botCount:2});
        for (let i=0; i<tick; i++) stepSimulation(s, INPUT, 1/60);
        assert(issueOpeningOrder(s, 'hero', 1).ok);
        assert.equal(s.spawnQueue.length, 9);
        assert.equal(s.spawnQueue[1].kind, 'shield_front');
        if (seed === 80069) assert.equal(s.spawnQueue.filter(e=>e.kind==='ranged_kiter').length,8);
        for (let i=0; i<480 && !s.opening?.firstHit; i++) stepSimulation(s, INPUT, 1/60);
        const event = s.opening?.firstHit?.event;
        assert(event && event.actualDamage > 0, JSON.stringify({seed, heroId, tick}));
        assert.equal(event.source.id, heroId);
      }
    }
  }
});
