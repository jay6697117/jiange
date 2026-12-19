import assert from 'node:assert/strict';
import test from 'node:test';
import { createGameState, stepSimulation } from './simulation';
import type { DifficultyId, EnemyEntity, EnemyPolicy, GameState } from './types';
import { CharacterRenderer } from '../game/characterRenderer';
import { drawMysticHealLinks } from '../game/mysticHealingRenderer';

const idle = { up: false, down: false, left: false, right: false, mouseWorldX: 0, mouseWorldY: 0 };
const tick = (state: GameState, dt = 1 / 60) => stepSimulation(state, idle, dt);
const difficulties = ['casual', 'standard', 'hell'] as const;

function setup(wave: number, difficulty: DifficultyId) {
  const state = createGameState({ heroId: 'guanping', difficulty, seed: 17 });
  state.wave = wave;
  state.enemies = [];
  state.towers = [];
  state.kongming.attackTimer = 100;
  return state;
}

function spawn(state: GameState, ...policies: EnemyPolicy[]) {
  state.waveState = 'spawning';
  state.spawnQueue = policies.map(kind => ({
    kind,
    delay: 0,
    isStealth: kind === 'stealth_assassin',
    isBoss: kind === 'boss_epic',
  }));
  for (let i = 0; i < policies.length; i++) tick(state);
  return state.enemies;
}

test('the adjusted creep templates apply before each troop policy multiplier', () => {
  const changes = [
    { wave: 7, base: [1550, 74], standard: [1550, 52] },
    { wave: 8, base: [1900, 90], standard: [1600, 58] },
    { wave: 16, base: [11200, 380], standard: [8000, 185] },
    { wave: 17, base: [14200, 455], standard: [10200, 260] },
    { wave: 18, base: [16000, 510], standard: [11600, 270], hell: [16000, 540] },
  ];
  const troops = [
    ['shield_front', 1, 1],
    ['ranged_kiter', 0.72, 1.15],
    ['cavalry_charger', 1.2, 1.25],
    ['mystic_support', 0.85, 0.9],
    ['stealth_assassin', 0.68, 1.45],
  ] as const;
  const difficultyMultipliers = { casual: [0.72, 0.75], standard: [1, 1], hell: [1.55, 1.4] };
  for (const { wave, base, standard, hell } of changes) {
    for (const difficulty of difficulties) {
      const state = setup(wave, difficulty);
      const [health, attack] = difficulty === 'standard' ? standard : difficulty === 'hell' && hell ? hell : base;
      const [hpFactor, attackFactor] = difficultyMultipliers[difficulty];
      spawn(state, ...troops.map(([policy]) => policy));
      for (const [policy, hpMultiplier, attackMultiplier] of troops) {
        const troop = state.enemies.find(enemy => enemy.policy === policy)!;
        const expectedHp = Math.round(health * hpMultiplier * hpFactor);
        assert.deepEqual([troop.hp, troop.maxHp, troop.atk], [
          expectedHp, expectedHp, Math.round(attack * attackMultiplier * attackFactor),
        ], `${difficulty}, wave ${wave}, ${policy}`);
      }
    }
  }
});

test('wave queues keep their troop mix, assassin counts and Lu Bu stats', () => {
  for (const [wave, count, assassins] of [[7, 15, 3], [16, 20, 5], [17, 20, 6], [18, 18, 5]]) {
    let standardPolicies: string[] = [];
    for (const difficulty of ['standard', 'casual', 'hell'] as const) {
      const state = setup(wave, difficulty);
      state.waveTimer = 0;
      tick(state);
      const bossCount = Number(wave === 18);
      const assassinCount = difficulty === 'hell' ? assassins * 2 : assassins;
      assert.equal(state.spawnQueue.length, count + assassinCount + bossCount);
      assert.equal(state.spawnQueue.filter(entry => entry.isStealth).length, assassinCount);
      assert.equal(state.spawnQueue.filter(entry => entry.isBoss).length, bossCount);
      const policies = state.spawnQueue.filter(entry => !entry.isStealth).map(entry => entry.kind);
      if (difficulty === 'standard') standardPolicies = policies;
      else assert.deepEqual(policies, standardPolicies);
    }
  }
  for (const [difficulty, hp, attack, gold, wood] of [
    ['casual', 223200, 540, 7222, 63],
    ['standard', 310000, 720, 5777, 50],
    ['hell', 480500, 1008, 6066, 53],
  ] as const) {
    const [boss] = spawn(setup(18, difficulty), 'boss_epic');
    assert.deepEqual([boss.maxHp, boss.atk, boss.goldBounty, boss.woodBounty], [hp, attack, gold, wood]);
  }
});

function healingFixture(wave: number, difficulty: DifficultyId) {
  const state = setup(wave, difficulty);
  const [target, primary, secondary] = spawn(state, 'shield_front', 'mystic_support', 'mystic_support');
  Object.assign(target, { x: 1200, y: 500, speed: 0, hp: 1005, maxHp: 1005 });
  Object.assign(primary, { x: 1100, y: 530, speed: 0, skillTimer: 100 });
  Object.assign(secondary, { x: 1300, y: 530, speed: 0, skillTimer: 100 });
  return { state, target, primary, secondary };
}

function pulse(state: GameState, ...casters: EnemyEntity[]) {
  for (const caster of casters) caster.skillTimer = 0;
  tick(state);
}

test('final wave mystics share a rounded-down target cap and spend it only on health restored', () => {
  for (const difficulty of ['standard', 'hell'] as const) {
    const { state, target, primary, secondary } = healingFixture(18, difficulty);

    pulse(state, primary, secondary);
    assert.equal(target.hp, 1005);
    assert.equal(Object.hasOwn(target, 'mysticHealing'), false);
    assert.equal(primary.skillTimer, 5.5);

    target.hp = 1002;
    pulse(state, primary);
    assert.equal(target.hp, 1005);
    assert.equal(target.mysticHealing?.received, 3);
    const firstLink = target.mysticHealing?.firstLink;
    assert.equal(firstLink?.sourceId, primary.id);
    assert.equal(firstLink?.expiresAt, state.elapsed + 0.6);

    target.hp = 200;
    pulse(state, primary, secondary);
    assert.equal(target.hp, 478);
    assert.equal(target.mysticHealing?.received, 281);
    assert.deepEqual(target.mysticHealing?.firstLink, firstLink);

    target.hp = 100;
    pulse(state, primary, secondary);
    assert.equal(target.hp, 100);
    assert.equal(target.mysticHealing?.received, 281);
  }
});

test('late standard waves allow eight full pulses but cannot stall on mutual healing', () => {
  for (const wave of [16, 17]) {
    const { state, target, primary, secondary } = healingFixture(wave, 'standard');
    for (let i = 0; i < 4; i++) {
      target.hp = 1;
      pulse(state, primary, secondary);
    }
    assert.equal(target.mysticHealing?.received, 1125);
    assert.equal(target.mysticHealing?.cap, 1125);
    target.hp = 1;
    pulse(state, primary, secondary);
    assert.equal(target.hp, 1);
  }
});

test('mystic recovery stays uncapped in earlier waves and in casual', () => {
  for (const [wave, difficulty] of [[15, 'standard'], [17, 'hell'], [18, 'casual']] as const) {
    const { state, target, primary, secondary } = healingFixture(wave, difficulty);
    target.hp = 100;
    pulse(state, primary, secondary);
    pulse(state, primary, secondary);
    assert.equal(target.hp, 664);
    assert.equal(target.mysticHealing?.cap, null);
  }
});

test('mystics still heal themselves and the boss within 200 units and skip wild or fallen targets', () => {
  const state = createGameState({ heroId: 'guanping', difficulty: 'hell', seed: 17 });
  state.wave = 18;
  const [wild] = state.enemies;
  state.enemies = [wild];
  const [, caster, boss, remote, fallen] = spawn(state, 'mystic_support', 'boss_epic', 'shield_front', 'shield_front');
  Object.assign(caster, { x: 1200, y: 500, speed: 0, hp: 200, maxHp: 1000 });
  Object.assign(boss, { x: 1400, y: 500, speed: 0, hp: 200, maxHp: 1000, phase2Triggered: true });
  Object.assign(remote, { x: 1401, y: 500, speed: 0, hp: 200, maxHp: 1000 });
  Object.assign(fallen, { x: 1170, y: 500, deathTimer: 0.3, dying: true, hp: 0 });
  Object.assign(wild, { x: 1230, y: 500, homeX: 1230, homeY: 500, speed: 0, hp: 200 });
  pulse(state, caster);
  assert.deepEqual([caster.hp, boss.hp, remote.hp, wild.hp, fallen.hp], [340, 340, 200, 200, 0]);
  assert.equal(caster.mysticHealing?.firstLink.sourceId, caster.id);
  assert.equal(boss.mysticHealing?.firstLink.sourceId, caster.id);
});

test('the briefing introduces the mystic skill and explains the capped final-wave status', () => {
  for (const [difficulty, wave, expected] of [
    ['standard', 5, /每5\.5秒回复附近敌军14%生命/],
    ['standard', 17, /受疗上限112%.*疗尽/],
    ['standard', 18, /受疗上限28%.*疗尽/],
    ['hell', 18, /受疗上限28%.*疗尽/],
  ] as const) {
    const state = setup(wave, difficulty);
    state.waveTimer = 0;
    tick(state);
    const banner = state.banners.find(banner => banner.title.startsWith(`第 ${wave} 波`));
    assert.match(banner?.subtitle ?? '', expected);
  }
});

test('the visible link points to the moving first caster and disappears after 0.6 game seconds', () => {
  const { state, target, primary, secondary } = healingFixture(18, 'standard');
  target.hp = 200;
  pulse(state, primary);
  primary.x += 12;
  const starts: [number, number][] = [];
  const ends: [number, number][] = [];
  const ctx = {
    save() {}, restore() {}, beginPath() {}, stroke() {},
    moveTo(x: number, y: number) { starts.push([x, y]); },
    quadraticCurveTo(_controlX: number, _controlY: number, x: number, y: number) { ends.push([x, y]); },
  } as unknown as CanvasRenderingContext2D;
  drawMysticHealLinks(ctx, state, 0.5);
  assert.deepEqual(starts, [[primary.x, primary.y - 12]]);
  assert.deepEqual(ends, [[target.x, target.y - 12]]);

  state.timeScale = 2;
  for (let frame = 0; frame < 17; frame++) tick(state);
  drawMysticHealLinks(ctx, state, 0.5);
  assert.equal(starts.length, 2);
  tick(state);
  drawMysticHealLinks(ctx, state, 0.5);
  assert.equal(starts.length, 2);
  pulse(state, secondary);
  drawMysticHealLinks(ctx, state, 0.5);
  assert.equal(starts.length, 2);
});

test('a filled recovery budget stays visibly marked even at full health', () => {
  const { state, target, primary, secondary } = healingFixture(18, 'standard');
  const labels: string[] = [];
  const canvas = {
    fillText: (label: string) => labels.push(label),
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
  };
  const ctx = new Proxy(canvas, {
    get(object, key) { return Reflect.get(object, key) ?? (() => {}); },
  }) as unknown as CanvasRenderingContext2D;
  const renderer = new CharacterRenderer();
  target.hp = 724;
  pulse(state, primary);
  renderer.drawEnemy(ctx, target, state.elapsed, 0.5);
  assert.deepEqual(labels, []);
  pulse(state, secondary);
  renderer.drawEnemy(ctx, target, state.elapsed, 0.5);
  assert.equal(target.hp, target.maxHp);
  assert.deepEqual(labels, ['疗尽']);
});
