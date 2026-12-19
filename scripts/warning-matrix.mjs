// Run with node --import tsx scripts/warning-matrix.mjs.
import assert from 'node:assert/strict';
import { addItemToBags, createGameState, issueMoveOrder, recalcHeroStats, setTimeScale, stepSimulation, swapBags } from '../src/engine/simulation.ts';
import { beginTelegraph, remainingSeconds } from '../src/engine/telegraph.ts';

const rates = [20, 30, 60, 90, 120];
const scales = [1, 1.5, 2];
const speeds = [285, 350, 380, 445, 480];
const idle = { up: false, down: false, left: false, right: false, mouseWorldX: 0, mouseWorldY: 0 };
const counts = { corners: 0, charges: 0, overlaps: 0, steps: 0 };

function createBattle(x, y, speed, wave) {
  const s = createGameState({ heroId: 'guanping', difficulty: 'hell', seed: 1 });
  s.wave = wave;
  s.waveState = 'spawning';
  s.towers = [];
  s.enemies = [];
  s.spawnQueue = [{ kind: 'boss_epic', isBoss: true, delay: 0 }, { kind: 'cavalry_charger', delay: 0 }];
  stepSimulation(s, idle, 1 / 60);
  stepSimulation(s, idle, 1 / 60);
  Object.assign(s.hero, { x, y, attackTimer: 99 });
  Object.assign(s.kongming, { attackTimer: 99, invulnTimer: 99 });
  for (const e of s.enemies) Object.assign(e, { attackTimer: 99, skillTimer: 99, speed: 0 });
  if ([350, 445, 480, 'bag'].includes(speed)) assert.ok(addItemToBags(s, 'wind_boots'));
  if (speed === 480) assert.ok(addItemToBags(s, 'wind_boots'));
  if ([380, 445, 480, 'buff'].includes(speed)) s.hero.hasteTimer = 9;
  recalcHeroStats(s);
  assert.equal(s.hero.derived.moveSpeed, speed === 'bag' ? 350 : speed === 'buff' ? 380 : speed);
  return s;
}

function step(s, hz, input) {
  stepSimulation(s, input, 1 / hz);
  counts.steps++;
  assert.equal(s.hero.hp, s.hero.derived.maxHp);
  assert.equal(s.hero.dead, false);
}

function escapeCorner(hz, scale, changedScale, speed, dx, dy, route, capsule = false) {
  const x = dx > 0 ? 70 : 2330;
  const y = dy > 0 ? 70 : 1730;
  const s = createBattle(x, y, speed, capsule ? 11 : 18);
  const zone = capsule
    ? { kind: 'capsule', x, y, fromX: x + dx * 137, fromY: y + dy * 137, radius: 65 }
    : { kind: 'ring', x: x + dx * 196, y: y + dy * 92, radius: 195, innerRadius: 130 };
  const boss = s.enemies[0];
  setTimeScale(s, scale);
  beginTelegraph(s, boss, zone);
  const length = capsule ? 146 : 218;
  assert.equal(remainingSeconds(boss, scale), 0.3 + length / 285 / scale);
  for (let i = 0; i < hz * 0.3; i++) step(s, hz, idle);
  const tx = route === 'inside' ? zone.x : x;
  const ty = route === 'inside' ? zone.y : y + dy * length;
  if (route !== 'held') issueMoveOrder(s, tx, ty, true);
  const input = route === 'held' ? { ...idle, down: dy > 0, up: dy < 0 } : idle;
  if (speed === 'buff') s.hero.hasteTimer = 0.12;
  for (let n = 0; boss.telegraphTimer > 0; n++) {
    assert.ok(n <= hz);
    if (n === Math.round(hz * 0.1)) {
      setTimeScale(s, changedScale);
      if (speed === 'bag') assert.ok(swapBags(s));
    }
    step(s, hz, input);
  }
  if (speed === 'bag' || speed === 'buff') assert.equal(s.hero.derived.moveSpeed, 285);
  if (route === 'held') {
    assert.ok((s.hero.y - y) * dy >= length - 1e-6);
    const stopped = s.hero.y;
    step(s, hz, idle);
    assert.equal(s.hero.y, stopped);
  } else {
    assert.ok(Math.hypot(s.hero.y - ty, s.hero.x - tx) < 1e-6);
    step(s, hz, idle);
    assert.deepEqual([s.hero.x, s.hero.y], [tx, ty]);
    assert.equal(s.hero.targetY, null);
  }
  if (capsule) counts.charges++;
  else counts.corners++;
}

function escapeOverlap(wave, hz, scale, speed, dx, dy, held) {
  const s = createBattle(1200, 1210, speed, wave);
  const [boss, rider] = s.enemies;
  const length = wave === 15 ? 188 : 233;
  setTimeScale(s, scale);
  beginTelegraph(s, boss, { kind: 'circle', x: 1200, y: 1210, radius: length - 38 });
  const delay = Math.round((wave === 15 ? 13 : 32) * hz / 60);
  const movement = { ...idle, right: dx > 0, left: dx < 0, up: dy < 0 };
  for (let n = 1; n <= 2 * hz; n++) {
    if (n === 0.3 * hz + 1 && !held) issueMoveOrder(s, 1200 + length * dx, 1210 + length * dy, true);
    step(s, hz, n > 0.3 * hz && held ? movement : idle);
    if (n === delay) beginTelegraph(s, rider, { kind: 'line', x: 1200, y: 1360, radius: 75 });
    if (n > delay && !boss.telegraphTimer && !rider.telegraphTimer) {
      counts.overlaps++;
      assert.deepEqual([rider.x, rider.y], [1200, 1360]);
      return;
    }
  }
  assert.fail('Both casts must finish');
}

for (const hz of rates) for (const scale of scales) {
  for (const dx of [1, -1]) for (const dy of [1, -1]) {
    for (const speed of [...speeds, 'buff', 'bag']) {
      for (const changedScale of scales) for (const route of ['held', 'outside', 'inside']) {
        escapeCorner(hz, scale, changedScale, speed, dx, dy, route);
      }
      for (const route of ['held', 'outside']) escapeCorner(hz, scale, scale, speed, dx, dy, route, true);
    }
  }
  for (const wave of [15, 18]) for (const speed of speeds) {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, -1]]) {
      for (const held of [true, false]) escapeOverlap(wave, hz, scale, speed, dx, dy, held);
    }
  }
}
console.log(JSON.stringify(counts));
