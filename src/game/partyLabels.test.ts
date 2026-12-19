import assert from 'node:assert/strict';
import test from 'node:test';
import { createGameState, issueMoveOrder, issueOpeningOrder, stepSimulation } from '../engine/simulation';
import { damageAlly } from '../engine/teammates';
import type { GameState } from '../engine/types';
import { getCamera, project } from './viewport';
import { partyLabels } from './partyLabels';

const sizes = [[320, 568], [360, 740], [390, 844], [568, 320], [844, 390], [1100, 600], [1280, 720], [1440, 900]];
const idle = { up: false, down: false, left: false, right: false, mouseWorldX: 1200, mouseWorldY: 700 };

function checkLabels(state: GameState) {
  for (const [width, height] of sizes) {
    const camera = getCamera(state, width, height);
    const labels = partyLabels(state, camera);
    const visible = state.allies.filter(a => {
      const p = project(camera, a.x, a.y);
      return a.hp > 0 && p.x >= camera.x && p.x <= camera.x + camera.width &&
        p.y >= camera.y && p.y <= camera.y + camera.height;
    });
    assert.equal(labels.length, visible.length + Number(!state.hero.dead), `${width}×${height} at ${state.elapsed}s`);
    assert.equal(labels.some(l => l.role === 'self'), !state.hero.dead);
    for (const [i, label] of labels.entries()) {
      assert.ok(label.x >= camera.x && label.y >= camera.y);
      assert.ok(label.x + label.width <= camera.x + camera.width && label.y + label.height <= camera.y + camera.height);
      for (const other of labels.slice(i + 1)) {
        assert.ok(label.x >= other.x + other.width || label.x + label.width <= other.x ||
          label.y >= other.y + other.height || label.y + label.height <= other.y);
      }
    }
  }
}

test('the party marks each living hero with the assigned role and live health', () => {
  for (const count of [1, 2, 3] as const) {
    const state = createGameState({ seed: 7, difficulty: 'standard', heroId: 'jiangwei', botCount: count });
    const guard = state.allies.find(a => a.teammate?.role === 'guard')!;
    damageAlly(guard, guard.maxHp / 2);
    const camera = getCamera(state, 1440, 900);
    const labels = partyLabels(state, camera);
    assert.equal(labels.length, count + 1);
    assert.equal(labels.find(l => l.role === 'self')?.name, '姜维 Lv.1');
    for (const ally of state.allies) {
      const label = labels.find(l => l.role === ally.teammate?.role)!;
      assert.equal(label.name, ally.teammate!.heroId === 'zhaoyun' ? '赵云' : ally.name);
      assert.equal(label.health, ally === guard ? .5 : 1);
    }
    damageAlly(guard, guard.hp);
    assert.equal(partyLabels(state, camera).some(l => l.role === 'guard'), false);
    state.hero.dead = true;
    checkLabels(state);
  }
});

test('labels remain distinct in formation, on the march, and in a melee across eight screen sizes', () => {
  const state = createGameState({ seed: 1, difficulty: 'standard', heroId: 'guanping', botCount: 3 });
  for (let tick = 0; tick < 1800; tick++) {
    if (tick === 120) assert.ok(issueOpeningOrder(state, 'hero', 1).ok);
    if (tick === 995) issueMoveOrder(state, 1200, 1210, true);
    checkLabels(state);
    stepSimulation(state, idle, 1 / 60);
  }
  state.allies.forEach((a, i) => {
    a.x = state.hero.x + (i - 1) * 32;
    a.y = state.hero.y + (i === 1 ? -16 : 12);
  });
  checkLabels(state);
});
