import assert from 'node:assert/strict';
import test from 'node:test';
import { WORLD_HEIGHT, WORLD_WIDTH } from './data';
import { createGameState, issueMoveOrder, stepSimulation } from './simulation';
import type { InputState } from './types';

const idle: InputState = { up: false, down: false, left: false, right: false, mouseWorldX: 0, mouseWorldY: 0 };

function createState() {
  const state = createGameState({ heroId: 'guanping', difficulty: 'standard', seed: 5 });
  state.hero.x = 1000;
  state.hero.y = 1100;
  state.enemies = [];
  return state;
}

test('selection picks the nearest eligible live center regardless of radius or list order', () => {
  const state = createGameState({ heroId: 'guanping', difficulty: 'standard', seed: 5 });
  assert.ok(state.enemies.length >= 2);
  const [first, second] = state.enemies;
  const boar = { ...first, id: 'boar', x: 1350, y: 1300, radius: 22 };
  const tiger = { ...second, id: 'tiger', x: 1378, y: 1300, radius: 52 };
  const dead = { ...first, id: 'dead', x: 1350, y: 1300, dying: true };
  const noHealth = { ...first, id: 'no-health', x: 1350, y: 1300, hp: 0 };

  for (const enemies of [[boar, tiger, dead, noHealth], [noHealth, dead, tiger, boar]]) {
    state.enemies = enemies;
    issueMoveOrder(state, boar.x, boar.y);
    assert.equal(state.hero.attackTargetId, 'boar');
    issueMoveOrder(state, tiger.x, tiger.y);
    assert.equal(state.hero.attackTargetId, 'tiger');
  }

  issueMoveOrder(state, tiger.x + tiger.radius + 16, tiger.y);
  assert.equal(state.hero.attackTargetId, null);
  issueMoveOrder(state, tiger.x + tiger.radius + 15, tiger.y);
  assert.equal(state.hero.attackTargetId, 'tiger');
});

test('ties favor the current lock, then ID, and empty or pure movement clears the lock', () => {
  const state = createGameState({ heroId: 'guanping', difficulty: 'standard', seed: 5 });
  const [first, second] = state.enemies;
  const high = { ...first, id: 'z', x: 1420, y: 1380 };
  const low = { ...second, id: 'a', x: high.x, y: high.y };
  state.enemies = [high, low];

  issueMoveOrder(state, high.x, high.y);
  assert.equal(state.hero.attackTargetId, low.id);
  state.hero.attackTargetId = high.id;
  state.enemies.reverse();
  issueMoveOrder(state, high.x, high.y);
  assert.equal(state.hero.attackTargetId, high.id);
  issueMoveOrder(state, high.x, high.y, true);
  assert.equal(state.hero.attackTargetId, null);
  assert.deepEqual([state.hero.targetX, state.hero.targetY], [high.x, high.y]);

  issueMoveOrder(state, high.x, high.y);
  issueMoveOrder(state, high.x - 180, high.y);
  assert.equal(state.hero.attackTargetId, null);
  assert.deepEqual([state.hero.targetX, state.hero.targetY], [high.x - 180, high.y]);
});

test('a dead enemy clears pursuit and a dead hero cannot start a new order', () => {
  const state = createGameState({ heroId: 'guanping', difficulty: 'standard', seed: 5 });
  const enemy = state.enemies[0];
  const before = [state.hero.x, state.hero.y];
  issueMoveOrder(state, enemy.x, enemy.y);
  assert.equal(state.hero.attackTargetId, enemy.id);
  enemy.dying = true;
  stepSimulation(state, idle, 1 / 60);
  assert.deepEqual([state.hero.x, state.hero.y], before);
  assert.deepEqual([state.hero.attackTargetId, state.hero.targetX, state.hero.targetY], [null, null, null]);

  state.hero.dead = true;
  issueMoveOrder(state, 200, 200);
  assert.deepEqual([state.hero.targetX, state.hero.targetY], [null, null]);
});

test('ground orders reach their exact destination and both kinds of movement share world limits', () => {
  const state = createState();
  const h = state.hero;
  issueMoveOrder(state, h.x + 7, h.y, true);
  for (let i = 0; i < 4; i++) stepSimulation(state, idle, 1 / 60);
  assert.deepEqual([h.x, h.y, h.vx, h.targetX], [1007, 1100, 0, null]);

  issueMoveOrder(state, 0, WORLD_HEIGHT, true);
  assert.deepEqual([h.targetX, h.targetY], [70, WORLD_HEIGHT - 70]);
  issueMoveOrder(state, WORLD_WIDTH, 0, true);
  assert.deepEqual([h.targetX, h.targetY], [WORLD_WIDTH - 70, 70]);

  h.x = WORLD_WIDTH - 71;
  h.y = 71;
  stepSimulation(state, { ...idle, direction: { x: 1, y: -1 } }, 1 / 30);
  assert.deepEqual([h.x, h.y, h.targetX, h.targetY], [WORLD_WIDTH - 70, 70, null, null]);
});

test('held movement stops on release and cancels the previous order', () => {
  const state = createState();
  const h = state.hero;
  issueMoveOrder(state, 1200, 1100);
  for (let i = 0; i < 12; i++) stepSimulation(state, { ...idle, direction: { x: 0, y: -1 } }, 1 / 60);
  assert.equal(h.x, 1000);
  assert.ok(h.y < 1100);
  const afterDrag = h.y;
  for (let i = 0; i < 12; i++) stepSimulation(state, idle, 1 / 60);
  assert.deepEqual([h.x, h.y, h.targetX, h.targetY], [1000, afterDrag, null, null]);
});
