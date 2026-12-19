import test from 'node:test';
import assert from 'node:assert/strict';
import { applyDamageToEnemy, buyShopItem, castHeroSkill, callNextWaveEarly, createGameState, spawnBurst, spawnFloatingText, stepSimulation } from './simulation';
import type { DifficultyId, GameState } from './types';

const idle = { up: false, down: false, left: false, right: false, mouseWorldX: 0, mouseWorldY: 0 };
const tick = (s: GameState) => stepSimulation(s, idle, 1 / 60);
const game = (difficulty: DifficultyId = 'standard') => createGameState({ heroId: 'guanping', difficulty, seed: 1 });

test('early declaration locks this countdown and rejects stale requests', () => {
  const s = game();
  const initialGold = s.gold;
  assert.ok(callNextWaveEarly(s, 1));
  for (let i = 0; i < 10; i++) assert.equal(callNextWaveEarly(s, 1), false);
  assert.equal(s.gold - initialGold, 275);
  s.wave = 2;
  s.waveState = 'countdown';
  s.waveTimer = 10;
  assert.equal(callNextWaveEarly(s, 1), false);
  assert.ok(callNextWaveEarly(s, 2));
  assert.equal(s.gold - initialGold, 525);
});

test('effects do not alter the random stream, spawn order, crits or loot', () => {
  const a = game();
  const b = game();
  a.wave = b.wave = 7;
  a.waveTimer = b.waveTimer = 0.01;
  for (let i = 0; i < 2400; i++) {
    if (i % 6 === 0) {
      spawnBurst(a, 100, 100, '#fff', 3);
      spawnFloatingText(a, 50, 50, '战报', '#fff');
    }
    tick(a);
    tick(b);
    assert.equal(a.rngState, b.rngState);
    assert.deepEqual(a.spawnQueue, b.spawnQueue);
    assert.deepEqual(a.enemies, b.enemies);
    assert.deepEqual(a.hero.bags, b.hero.bags);
    assert.deepEqual([a.kills, a.gold, a.wood], [b.kills, b.gold, b.wood]);
  }
});

function spawnBoss(wave: number, difficulty: DifficultyId) {
  const s = game(difficulty);
  s.wave = wave;
  s.waveState = 'spawning';
  s.spawnQueue = [{ kind: 'boss_epic', isBoss: true, delay: 0 }];
  tick(s);
  const boss = s.enemies.find(e => !e.isWild)!;
  s.hero.x = 1800;
  s.hero.y = 1600;
  s.towers = [];
  s.kongming.attackTimer = 30;
  s.hero.attackTimer = 30;
  s.kongming.shield = 0;
  s.enemies = [boss];
  return { s, boss };
}

for (const [difficulty, gold, wood] of [
  ['casual', 3251, 39], ['standard', 2600, 31], ['hell', 2731, 33],
] as const) {
  test(difficulty + ' grants each cleared/skipped wave once, tribute only on actual clear', () => {
    const { s, boss } = spawnBoss(6, difficulty);
    s.quests.newCityOpened = true;
    s.quests.newCityLevel = 2;
    const mob = { ...boss, id: 'guard', isBoss: false, dropItemId: undefined, skillTimer: 99, goldBounty: 0, woodBounty: 0 };
    s.enemies.push(mob);
    boss.dropItemId = undefined;
    s.rngState = 7;
    const start = [s.gold + boss.goldBounty, s.wood + boss.woodBounty];
    applyDamageToEnemy(s, boss, 9999999, 'pure', true);
    for (let i = 0; i < 10; i++) tick(s);
    assert.equal(s.wave, 6);
    assert.deepEqual([s.gold, s.wood], start);
    applyDamageToEnemy(s, mob, 9999999, 'pure', true);
    for (let i = 0; i < 15; i++) tick(s);
    assert.deepEqual([s.wave, s.waveState], [8, 'countdown']);
    assert.deepEqual([s.gold - start[0], s.wood - start[1]], [gold + 2400, wood + 24]);
  });
}

for (const [ttl, startY, defeat] of [[0, 1315, false], [1, 1315, true], [0.01, 1315, false], [1, 1307, false]] as const) {
  test('last step resolves existing arrow before victory ' + [ttl, startY], () => {
    const { s, boss } = spawnBoss(18, 'hell');
    s.waveState = 'fighting';
    s.kongming.hp = 924;
    Object.assign(boss, { hp: 1, phase2Triggered: true, telegraphTimer: 0.001, telegraphX: 1200, telegraphY: 1210, telegraphRadius: 195 });
    if (ttl) s.projectiles.push({ id: 'arrow', kind: 'arrow', fromPlayer: false, x: 1200, y: startY, vx: 0, vy: 370, speed: 370,
      targetX: 1200, targetY: 1360, damage: 100, damageType: 'physical', piercesMagicImmunity: false,
      radius: 5, aoeRadius: 0, ttl, color: '#fff', hitIds: [] });
    tick(s);
    assert.equal(s.outcome, defeat ? 'defeat' : 'victory');
    assert.equal(s.kongming.hp, defeat ? 0 : 1);
    assert.equal(s.gold, defeat ? 6816 : 16148);
    const result = structuredClone(s.summary);
    for (let i = 0; i < 20; i++) tick(s);
    assert.deepEqual(s.summary, result);
    assert.equal(s.gold, defeat ? 6816 : 16148);
  });
}

test('a last spawn killed immediately by illusions clears without a future tick', () => {
  const s = createGameState({ difficulty:'standard', heroId:'guanping', seed:1, bonusGift:true });
  for (let i=0; i<2; i++) assert(buyShopItem(s, 'steel_blade').ok);
  Object.assign(s.hero, { x:1200, y:150 });
  assert(castHeroSkill(s, 1).ok);
  for (const ally of s.allies) ally.attackTimer = 0;
  s.waveState = 'spawning';
  s.spawnQueue = [{ kind:'ranged_kiter', delay:0 }];
  const initial = s.gold;
  tick(s);
  assert.equal(s.spawnQueue.length, 0);
  assert.equal(s.enemies.filter(e => !e.isWild && !e.dying).length, 0);
  assert.equal(s.wave, 2);
  assert.equal(s.waveState, 'countdown');
  assert.equal(s.gold - initial, 487);
});

test('extra particles cannot change a rolled hit or probabilistic quest loot', () => {
  const crits = new Set<boolean>(), drops = new Set<boolean>();
  for (let seed=1;seed<=80;seed++) {
    const pair = [false,true].map(noisy => {
      const s = createGameState({heroId:'zhaotong',difficulty:'standard',seed:Math.imul(seed, 0x9e3779b9) >>> 0});
      const e = s.enemies[0];
      s.enemies=[e];s.kongming.attackTimer=100;s.towers=[];
      Object.assign(e,{x:s.hero.x+40,y:s.hero.y,homeX:s.hero.x+40,homeY:s.hero.y,hp:9000,maxHp:9000,baseArmor:0,dropItemId:'beast_pelt',dropChance:0.45});
      s.hero.attackTimer=0;
      if (noisy) spawnBurst(s, 600, 700, '#fff', 80);
      tick(s);
      assert(e.hp < 9000);
      const damage=9000-e.hp;
      crits.add(damage > 1.5*s.hero.derived.atk);
      if (noisy) spawnFloatingText(s, e.x, e.y, 'test', '#fff');
      applyDamageToEnemy(s,e,1e6,'pure',true);
      const drop=s.hero.bags.some(b=>b.includes('beast_pelt'));
      drops.add(drop);
      return {damage,drop,items:s.hero.bags,gold:s.gold,rng:s.rngState};
    });
    assert.deepEqual(pair[0],pair[1]);
  }
  assert.equal(crits.size,2);
  assert.equal(drops.size,2);
});
