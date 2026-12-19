import assert from 'node:assert/strict';
import test from 'node:test';
import { WAVES } from '../engine/data';
import { createGameState } from '../engine/simulation';
import { beginTelegraph, cancelTelegraph, sampleBoundary } from '../engine/telegraph';
import type { GameState } from '../engine/types';
import { getCamera, project } from './viewport';
import { warningLabels } from './warningOverlay';

const sizes = [[320,568], [360,740], [390,844], [568,320], [844,390], [1100,600], [1280,720], [1440,900]];

function battle(wave: number) {
  const state = createGameState({ heroId: 'guanping', difficulty: 'standard', seed: 2, botCount: 3 });
  const { name, skillType } = WAVES[wave - 1].boss!;
  const boss = Object.assign(state.enemies[0], {
    name, skillType, isWild: false, isBoss: true, x: 1200, y: 1080,
    bossCast: { stage: 1, gap: 0 },
  });
  state.wave = wave;
  state.cameraX = state.hero.x = 1200;
  state.cameraY = state.hero.y = 1210;
  state.enemies = [boss];
  beginTelegraph(state, boss, { kind: 'circle', x: 1200, y: 1210, radius: wave === 18 ? 90 : 150 });
  const labels = () => warningLabels(state, getCamera(state, 390, 844));
  return { state, boss, labels };
}

test('poison has one warning followed by two one-second pulses on the original footprint', () => {
  const { state, boss, labels } = battle(8);
  const first = labels()[0];
  assert.equal(first.name, '雅丹');
  assert.equal(first.detail, '余3跳');
  assert.equal(first.progress, 0);
  for (const stage of [2, 3]) {
    Object.assign(boss, { bossCast: { stage, gap: 0 }, telegraphTimer: 1, telegraphMax: 1, telegraphReaction: 0 });
    const next = labels()[0];
    assert.equal(next.detail, stage === 2 ? '余2跳' : '余1跳');
    assert.equal(next.progress, 0);
    assert.deepEqual(next.zone, first.zone);
    state.timeScale = 2;
    boss.telegraphTimer = .5;
    assert.equal(labels()[0].progress, .5);
    assert.equal(labels()[0].seconds, .25);
    state.hero.y -= 200;
    state.timeScale = 1;
    assert.equal(labels()[0].seconds, .5);
  }
  cancelTelegraph(boss);
  assert.deepEqual(labels(), []);
});

test('unlocked follow-ups have no stale danger and a relock replaces the footprint immediately', () => {
  for (const wave of [6, 18]) {
    const { boss, labels } = battle(wave);
    const first = labels()[0];
    assert.equal(first.detail, wave === 6 ? '余2雷' : '余2段');
    Object.assign(boss, { bossCast: { stage: 2, gap: .4 }, telegraphTimer: 0 });
    assert.deepEqual(labels(), []);
    Object.assign(boss, { bossCast: { stage: 2, gap: 0 }, telegraphTimer: .4 });
    if (wave === 6) boss.telegraphX = 1370;
    else Object.assign(boss, { telegraphKind: 'ring', telegraphInnerRadius: 130, telegraphRadius: 195 });
    const second = labels()[0];
    assert.equal(second.number, first.number);
    assert.equal(second.castId, first.castId);
    assert.equal(second.detail, wave === 6 ? '余1雷' : '余1段');
    assert.deepEqual(second.zone, wave === 6
      ? { kind: 'circle', x: 1370, y: 1210, radius: 150 }
      : { kind: 'ring', x: 1200, y: 1210, radius: 195, innerRadius: 130 });
    boss.dying = true;
    assert.deepEqual(labels(), []);
  }
});

test('a legacy single impact never promises a second strike', () => {
  const { boss, labels } = battle(18);
  Object.assign(boss, { bossCast: undefined });
  assert.equal(labels()[0].detail, '');
});

function charge(s: GameState, x: number, y: number) {
  const enemy = { ...s.enemies[0], id: `rider_${s.enemies.length}`, policy: 'cavalry_charger' as const,
    isBoss: false, bossCast: undefined, skillType: 'charge', x: x - 120, y: y - 130 };
  s.enemies.push(enemy);
  beginTelegraph(s, enemy, { kind: 'line', x, y, radius: 75 });
  return enemy;
}

test('same-bearing warnings share a column and retain independent bearings and times', () => {
  const { state, boss, labels } = battle(8);
  boss.telegraphX = 1800;
  const rider = charge(state, 1900, 1300);
  charge(state, 1820, 1150);
  rider.telegraphTimer = .04;
  const rows = labels();
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map(row => row.number), [1, 2, 3]);
  assert.ok(rows.every(row => row.offscreen && row.x === rows[0].x));
  assert.ok(rows[0].angle === 0 && rows[1].angle > 0 && rows[2].angle < 0);
  assert.ok(Math.abs(rows[1].seconds - .34) < 1e-6);
  assert.ok(rows[1].seconds < rows[2].seconds);
  for (const [width, height] of sizes) {
    const camera = getCamera(state, width, height);
    for (const [i, e] of state.enemies.entries()) {
      e.telegraphX = state.cameraX + 725;
      e.telegraphY = state.cameraY + (i - 1) * 62;
    }
    const stack = warningLabels(state, camera);
    assert.ok(stack.every(row => row.offscreen && row.x === stack[0].x), `${width}x${height}`);
  }
  cancelTelegraph(rider);
  assert.deepEqual(labels().map(row => row.number), [1, 3]);
});

test('overlap keeps each edge visible and every timer clear of the hero foot and the HUD', () => {
  for (const wave of [8, 15, 18]) {
    const { state, boss } = battle(wave);
    if (wave === 18) Object.assign(boss, { telegraphKind: 'ring', telegraphRadius: 195,
      telegraphInnerRadius: 130, bossCast: { stage: 2, gap: 0 } });
    charge(state, 1200, 1360);
    charge(state, 1120, 1180);
    for (const [width, height] of sizes) {
      const camera = getCamera(state, width, height);
      const labels = warningLabels(state, camera);
      const id = `wave=${wave}, ${width}x${height}`;
      assert.equal(labels.length, 3, id);
      const covered = (p: {x: number; y: number}) => labels.some(r => p.x >= r.x && p.x < r.x + r.width &&
        p.y >= r.y && p.y < r.y + r.height);
      assert.ok(!covered(project(camera, state.hero.x, state.hero.y)), id);
      for (const [i, a] of labels.entries()) {
        assert.ok(a.x >= camera.x && a.y >= camera.y && a.x + a.width <= camera.x + camera.width &&
          a.y + a.height <= camera.y + camera.height, id);
        for (const b of labels.slice(i + 1)) {
          assert.ok(a.x >= b.x + b.width || a.y >= b.y + b.height || b.x >= a.x + a.width || b.y >= a.y + a.height, id);
        }
        for (const path of sampleBoundary(a.zone)) {
          const points = path.map(p => project(camera, p.x, p.y));
          const hidden = points.filter(covered).length;
          assert.ok(hidden <= 54, `${id}, ${a.id} hidden=${hidden}/360`);
        }
      }
    }
  }
});
