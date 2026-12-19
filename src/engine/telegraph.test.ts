import assert from 'node:assert/strict';
import test from 'node:test';
import { beginTelegraph, containsPoint, escapeBudget, remainingSeconds, sampleBoundary, zoneOf, type DangerZone } from './telegraph';
import { castMandateCard, createGameState, setTimeScale, stepSimulation } from './simulation';
import type { GameState, InputState } from './types';

const idle: InputState = { up: false, down: false, left: false, right: false, mouseWorldX: 0, mouseWorldY: 0 };
const center = { x: 1200, y: 900 };
const circle: DangerZone = { ...center, kind: 'circle', radius: 150 };
const ring: DangerZone = { ...center, kind: 'ring', innerRadius: 130, radius: 195 };
const charge: DangerZone = { ...center, kind: 'capsule', radius: 65, fromX: 1000, fromY: 900 };
const landing: DangerZone = { ...center, kind: 'line', radius: 75 };

function battle(wave = 15) {
  const s = createGameState({ heroId: 'guanping', difficulty: 'standard', seed: 1 });
  s.wave = wave;
  s.waveState = 'spawning';
  s.towers = [];
  s.enemies = [];
  s.spawnQueue = [{ kind: 'boss_epic', isBoss: true, delay: 0 }, { kind: 'cavalry_charger', delay: 0 }];
  stepSimulation(s, idle, 1 / 60);
  stepSimulation(s, idle, 1 / 60);
  Object.assign(s.hero, center, { attackTimer: 99 });
  Object.assign(s.kongming, { attackTimer: 99, shield: 0 });
  for (const e of s.enemies) Object.assign(e, { attackTimer: 99, skillTimer: 99, speed: 0 });
  return { s, boss: s.enemies[0], rider: s.enemies[1] };
}

test('circle, landing, capsule and both ring edges use inclusive foot contacts', () => {
  for (const padding of [20, 22, 30]) for (const delta of [-1, 0, 1]) {
    const shapes: DangerZone[] = [circle, landing, ring, charge];
    for (const z of shapes) {
      const d = z.radius + padding + delta;
      for (const a of [0, Math.PI / 4, Math.PI / 2]) {
        assert.equal(containsPoint(z, { x: z.x + Math.cos(a) * d, y: z.y + Math.sin(a) * d }, padding), delta <= 0);
      }
    }
    const d = 65 + padding + delta;
    assert.equal(containsPoint(charge, { x: 1000 - d, y: 900 }, padding), delta <= 0);
    assert.equal(containsPoint(charge, { x: 1100, y: 900 + d }, padding), delta <= 0);
    const diagonal: DangerZone = { ...charge, fromY: 700 };
    assert.equal(containsPoint(diagonal, { x: 1100 - d / Math.SQRT2, y: 800 + d / Math.SQRT2 }, padding), delta <= 0);
    assert.equal(containsPoint(ring, { x: 1200, y: 900 - 130 + padding + delta }, padding), delta <= 0);
  }
  assert.equal(containsPoint(landing, { x: 1050, y: 900 }), false);
  const [outside, hole] = sampleBoundary(ring);
  assert.equal(outside.length, 360);
  assert.equal(hole.length, 360);
  assert.deepEqual([outside[0].x, hole[0].x], [1417, 1308]);
  const [capsule] = sampleBoundary(charge);
  assert.deepEqual(capsule[0], { x: 1000, y: 813 });
  assert.ok(Math.abs(capsule[180].x - 1200) < 1e-8);
  assert.equal(capsule[180].y, 987);
});

test('stationary units take exactly one hit only up to their own expanded boundary', () => {
  for (const z of [circle, charge, landing, ring]) for (const delta of [-1, 0, 1]) {
    const { s, boss } = battle();
    assert.ok(castMandateCard(s, 0).ok);
    const a = s.allies[0];
    Object.assign(a, { speed: 0, hp: 1000, maxHp: 1000, attackTimer: 10 });
    for (const [target, pad] of [[s.hero, 22], [a, 20], [s.kongming, 30]] as const) {
      target.x = z.x;
      target.y = z.y + z.radius + pad + delta;
    }
    const initial = [s.hero.hp, a.hp, s.kongming.hp];
    beginTelegraph(s, boss, z);
    boss.telegraphReaction = 0;
    boss.telegraphTimer = 0.001;
    stepSimulation(s, idle, 1 / 60);
    assert.deepEqual([s.hero.hp, a.hp, s.kongming.hp].map((hp, i) => hp < initial[i]), Array(3).fill(delta <= 0));
    assert.equal(s.kongmingDamageHistory.length, delta <= 0 ? 1 : 0);
  }
});

test('run budgets include a legal outward route at the wall and reject an inner shortcut', () => {
  assert.equal(escapeBudget(circle, center), 188);
  assert.equal(escapeBudget({ ...circle, radius: 90 }, center), 128);
  assert.equal(escapeBudget(landing, center), 113);
  assert.equal(escapeBudget(charge, center), 103);
  assert.equal(escapeBudget(ring, center), 70.5);
  assert.equal(escapeBudget(ring, { x: 1200, y: 1008 }), 125);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const x = sx > 0 ? 70 : 2330;
    const y = sy > 0 ? 70 : 1730;
    assert.equal(escapeBudget({ ...charge, x, y, fromX: x + sx * 137, fromY: y + sy * 137 }, { x, y }), 146);
    assert.equal(escapeBudget({ ...ring, x: x + sx * 196, y: y + sy * 92 }, { x, y }), 218);
  }
});

test('a fresh cast grants real reaction time before scaled running, independent of camera and freezes', () => {
  for (const scale of [1, 1.5, 2] as const) {
    const { s, boss } = battle();
    Object.assign(boss, { x: 1200, y: 740, skillTimer: 0 });
    setTimeScale(s, scale);
    stepSimulation(s, idle, 1 / 60);
    assert.deepEqual(zoneOf(boss), circle);
    assert.equal(remainingSeconds(boss, scale), 0.3 + 188 / 285 / scale);
    s.hitstop = 0.05;
    stepSimulation(s, idle, 0.05);
    boss.stunTimer = 0.05 * scale;
    stepSimulation(s, idle, 0.05);
    assert.equal(remainingSeconds(boss, scale), 0.3 + 188 / 285 / scale);
    const hp = s.hero.hp;
    for (let i = 1; i <= 18; i++) {
      s.cameraX = i % 2 ? 0 : 1200;
      stepSimulation(s, idle, 1 / 60);
      assert.ok(Math.abs(remainingSeconds(boss, scale) - (0.3 - i / 60 + 188 / 285 / scale)) < 1e-8);
      assert.equal(s.hero.hp, hp);
    }
    const n = Math.ceil(188 / 285 * 60 / scale);
    for (let i = 1; i <= n; i++) {
      s.cameraX = 0;
      stepSimulation(s, idle, 1 / 60);
      assert.equal(s.hero.hp < hp, i === n);
    }
    assert.equal(boss.telegraphTimer, 0);
  }
});

test('switching speed and fractional stun spend only active time in each phase', () => {
  const { s, boss } = battle();
  beginTelegraph(s, boss, circle);
  const runTime = 188 / 285;
  boss.stunTimer = 0.025;
  for (let i = 0; i < 6; i++) stepSimulation(s, idle, 0.05);
  setTimeScale(s, 2);
  assert.ok(Math.abs(remainingSeconds(boss, 2) - (0.025 + runTime / 2)) < 1e-8);
  stepSimulation(s, idle, 0.05);
  setTimeScale(s, 1.5);
  assert.ok(Math.abs(remainingSeconds(boss, 1.5) - (runTime - 0.05) / 1.5) < 1e-8);
  boss.stunTimer = 0.025;
  stepSimulation(s, idle, 0.05);
  assert.ok(Math.abs(remainingSeconds(boss, 1.5) - (runTime - 0.1) / 1.5) < 1e-8);
});

function overlap(s: GameState, input: InputState) {
  const [boss, rider] = s.enemies;
  Object.assign(s.hero, { x: 1200, y: 1210 });
  Object.assign(boss, { x: 1200, y: 1031.6, atk: 588, skillTimer: 0 });
  Object.assign(rider, { x: 1200, y: 1360, atk: 543 });
  stepSimulation(s, idle, 1 / 60);
  const firstHP = s.hero.hp;
  const hits = [];
  for (let step = 1; step <= 58; step++) {
    if (step === 13) rider.skillTimer = 0;
    const before = s.hero.hp;
    stepSimulation(s, step <= 18 ? idle : input, 1 / 60);
    if (step === 13) assert.deepEqual(zoneOf(rider), { ...landing, y: 1360 });
    if (s.hero.hp < before) hits.push({ step, y: s.hero.y });
  }
  assert.equal(boss.telegraphTimer, 0);
  assert.equal(rider.telegraphTimer, 0);
  assert.equal(firstHP === s.hero.hp, hits.length === 0);
  return hits;
}

test('two overlapping casts at wave fifteen punish running into the rider but leave three escapes', () => {
  assert.deepEqual(overlap(battle().s, { ...idle, down: true }), [{ step: 55, y: 1385.75 }]);
  for (const direction of ['up', 'left', 'right']) {
    assert.deepEqual(overlap(battle().s, { ...idle, [direction]: true }), []);
  }
});

test('50 ms of hitstop at 60 Hz holds exactly three simulation steps', () => {
  const s = createGameState({ heroId: 'guanping', difficulty: 'standard', seed: 1 });
  s.hitstop = 0.05;
  for (let frame = 0; frame < 3; frame++) {
    stepSimulation(s, idle, 1 / 60);
    assert.equal(s.elapsed, 0);
  }
  assert.equal(s.hitstop, 0);
  stepSimulation(s, idle, 1 / 60);
  assert.equal(s.elapsed, 1 / 60);
});
