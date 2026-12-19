import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addItemToBags, buildHudSnapshot, castHeroSkill, createGameState, fortifyKongming, interactGuanlu,
  openNpcSession, setTimeScale, stepSimulation, swapBags, useConsumableItem,
} from './simulation';
import type { DifficultyId, GameState } from './types';

function battle(difficulty: DifficultyId = 'hell') {
  const state = createGameState({ heroId: 'jiangwei', difficulty, seed: 37 });
  state.gold = 10000;
  state.wood = 200;
  return state;
}

function tick(state: GameState, frames = 1) {
  const idle = { up: false, down: false, left: false, right: false, mouseWorldX: 1200, mouseWorldY: 700 };
  for (let i = 0; i < frames; i++) stepSimulation(state, idle, 1 / 60);
}

function arrow(state: GameState, damage: number) {
  const { x, y } = state.kongming;
  state.projectiles.push({
    id: 'incoming', kind: 'arrow', fromPlayer: false, x, y, targetX: x, targetY: y,
    damage, damageType: 'physical', piercesMagicImmunity: false, radius: 8, aoeRadius: 0,
    speed: 300, vx: 0, vy: 300, color: '#FFF', ttl: 1, hitIds: [],
  });
}

function cast(state: GameState) {
  assert.ok(castHeroSkill(state, 1).ok);
}

test('Qilin keeps the full self-heal and passive, caps recovery and rounds the uncapped shield', () => {
  for (const difficulty of ['standard', 'hell'] as const) {
    const s = battle(difficulty);
    s.hero.hp = 1;
    s.kongming.hp = 1000;
    cast(s);
    const hud = buildHudSnapshot(s);
    assert.equal(hud.difficulty, difficulty);
    assert.equal(s.hero.jiangweiPassiveStacks, 1);
    assert.equal(s.hero.derived.int, 32);
    assert.equal(hud.hero.hp, 1374);
    assert.equal(hud.kongming.hp, 2020);
    assert.equal(hud.kongming.shield, 600 + 1098);
    assert.equal(castHeroSkill(s, 1).ok, false);
    assert.equal(s.hero.jiangweiPassiveStacks, 1);

    const high = battle(difficulty);
    assert.ok(addItemToBags(high, 'kunlun_mirror'));
    high.kongming.hp = 1000;
    high.kongming.maxHp = 8508;
    cast(high);
    assert.equal(high.kongming.hp, 2020);
    assert.equal(high.kongming.shield, 600 + 1701);
  }
});

test('Qilin snapshots the cooldown before bag swaps, including both mirror auras and max reduction', () => {
  for (const difficulty of ['standard', 'hell'] as const) {
    for (const [cdr, seconds] of [[0, 11], [.25, 8.25], [.5, 8], [.55, 8]]) {
      const s = battle(difficulty);
      if (cdr) assert.ok(addItemToBags(s, 'kunlun_mirror'));
      if (cdr === .55) assert.ok(addItemToBags(s, 'bamboo_scroll'));
      if (cdr === .25) assert.ok(swapBags(s));
      assert.equal(s.hero.derived.cdrPct, cdr);
      cast(s);
      assert.equal(s.hero.skillCooldowns[1], seconds);
      tick(s, 30);
      assert.ok(swapBags(s));
      tick(s, seconds * 60 - 31);
      assert.equal(castHeroSkill(s, 1).ok, false);
      tick(s);
      assert.equal(s.hero.skillCooldowns[1], 0);
      cast(s);
    }
  }
});

test('casual keeps persistent stackable shields, full healing and the existing cooldown', () => {
  const s = battle('casual');
  assert.ok(addItemToBags(s, 'kunlun_mirror'));
  assert.ok(addItemToBags(s, 'bamboo_scroll'));
  s.kongming.hp = 100;
  cast(s);
  assert.ok(Math.abs(s.hero.skillCooldowns[1] - 4.95) < 1e-9);
  assert.equal(s.kongming.hp, 8500);
  const shield = s.kongming.shield;
  assert.ok(shield > 2300);
  tick(s, 361);
  assert.equal(s.kongming.shield, shield);
  cast(s);
  assert.ok(s.kongming.shield > shield);
});

test('recasting replaces just the unspent guard while fortification and the aegis persist', () => {
  const s = battle();
  assert.ok(addItemToBags(s, 'kunlun_mirror'));
  cast(s);
  s.kongming.armor = 0;
  arrow(s, 400);
  tick(s);
  assert.equal(s.kongming.shield, 1900);
  assert.ok(fortifyKongming(s).ok);
  assert.ok(useConsumableItem(s, 'kongming_aegis').ok);
  assert.equal(s.kongming.shield, 1900 + 1400 + 1800);
  tick(s, 60);
  s.hero.skillCooldowns[1] = 0;
  cast(s);
  assert.equal(s.kongming.shield, 600 + 1400 + 1800 + 2340);
  arrow(s, 5000);
  tick(s, 359);
  assert.equal(s.kongming.shield, 6140);
  assert.equal(s.kongmingDamageHistory.length, 1);
  tick(s);
  assert.equal(s.kongming.shield, 3800);
});

test('hitstop pauses the guard and its last double-speed step absorbs all three damage paths before expiry', () => {
  const s = battle();
  assert.ok(addItemToBags(s, 'kunlun_mirror'));
  cast(s);
  s.hitstop = .04;
  setTimeScale(s, 2);
  tick(s, 3);
  assert.equal(s.elapsed, 0);
  tick(s, 179);
  assert.equal(buildHudSnapshot(s).kongming.shield, 2300);
  const k = s.kongming;
  k.armor = 0;
  k.attackTimer = s.hero.attackTimer = 10;
  const [melee, warning] = s.enemies;
  s.enemies = [melee, warning];
  for (const enemy of s.enemies) {
    Object.assign(enemy, { x: k.x, y: k.y, isWild: false, range: 75, atk: 200, attackTimer: 0, hp: 10000, maxHp: 10000 });
  }
  Object.assign(warning, { attackTimer: 10, telegraphTimer: .001, telegraphX: k.x, telegraphY: k.y, telegraphRadius: 30 });
  arrow(s, 350);
  tick(s);
  assert.deepEqual(s.kongmingDamageHistory.map(hit => hit.shieldDamage), [315, 200, 350]);
  assert.equal(k.shield, 600);
  assert.equal(k.hp, 8500);
  assert.deepEqual([melee.hp, warning.hp], [9980, 9968]);
  arrow(s, 700);
  tick(s);
  assert.equal(k.shield, 0);
  assert.equal(k.hp, 8400);
});

test('damage spills from Qilin to persistent shields and then HP, with no expiry damage', () => {
  const s = battle();
  cast(s);
  s.kongming.armor = 0;
  arrow(s, 1500);
  tick(s);
  assert.equal(s.kongming.shield, 198);
  arrow(s, 348);
  tick(s, 360);
  assert.equal(s.kongming.shield, 0);
  assert.equal(s.kongming.hp, 8350);
  assert.deepEqual(s.kongmingDamageHistory.map(hit => [hit.shieldDamage, hit.hpDamage]), [[1500, 0], [198, 150]]);
});

test('blessing does not resize an existing guard, and later shields use the new maximum', () => {
  for (const before of [true, false]) {
    const s = battle();
    assert.ok(addItemToBags(s, 'demon_god_set'));
    const npc = s.npcs.find(n => n.id === 'guanlu')!;
    s.hero.x = npc.x;
    s.hero.y = npc.y;
    if (before) cast(s);
    assert.ok(interactGuanlu(s, 'demon_god', openNpcSession(s, 'guanlu')!).ok);
    if (!before) cast(s);
    assert.ok(fortifyKongming(s).ok);
    assert.equal(s.kongming.shield, 600 + 1400 + (before ? 1700 : 4250));
    assert.equal(s.kongming.reflectPct, .5);
    tick(s, 360);
    assert.equal(s.kongming.shield, 2000);
  }
});

test('the fourth fortification rejects payment only for Jiang Wei in hell', () => {
  for (const difficulty of ['casual', 'standard', 'hell'] as const) {
    for (const heroId of ['jiangwei', 'zhaotong', 'zhaoyun', 'fazheng', 'guanping'] as const) {
      const s = createGameState({ heroId, difficulty });
      s.gold = 6000;
      s.wood = 100;
      for (let i = 0; i < 3; i++) assert.ok(fortifyKongming(s).ok);
      const snapshot = structuredClone(s.kongming);
      const limited = difficulty === 'hell' && heroId === 'jiangwei';
      assert.equal(fortifyKongming(s).ok, !limited);
      assert.deepEqual([s.gold, s.wood], limited ? [2400, 40] : [0, 0]);
      if (limited) assert.deepEqual(s.kongming, snapshot);
    }
  }
});
