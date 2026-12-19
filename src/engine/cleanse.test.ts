import assert from 'node:assert/strict';
import test from 'node:test';
import { HERO_DEFINITIONS } from './data';
import {
  addItemToBags, buildHudSnapshot, buyShopItem, castHeroSkill, castMandateCard, createGameState,
  setTimeScale, stepSimulation, swapBags, useConsumableItem,
} from './simulation';
import type { GameState, HeroId, InputState } from './types';

const step = 1 / 60;
const idle: InputState = { up: false, down: false, left: false, right: false, mouseWorldX: 0, mouseWorldY: 0 };
const wheel = 'sun_moon_wheel';

function battle(heroId: HeroId = 'guanping') {
  const state = createGameState({ heroId, difficulty: 'standard', seed: 5 });
  state.waveTimer = 300;
  state.enemies = [];
  return state;
}

function arrow(state: GameState, damage: number) {
  state.projectiles.push({
    id: 'test-arrow', kind: 'arrow', fromPlayer: false,
    x: state.hero.x, y: state.hero.y, targetX: state.hero.x, targetY: state.hero.y,
    vx: 0, vy: 0, speed: 370, damage, damageType: 'physical', piercesMagicImmunity: false,
    radius: 10, aoeRadius: 0, color: '#fff', ttl: 1, hitIds: [],
  });
  stepSimulation(state, idle, step);
}

test('silence rejects every active skill without spending mana or starting a cooldown', () => {
  for (const id of Object.keys(HERO_DEFINITIONS) as HeroId[]) {
    const state = battle(id);
    const hero = state.hero;
    hero.silenceTimer = 1.2;
    const mana = hero.mp;
    for (const skill of [0, 1, 3] as const) assert.equal(castHeroSkill(state, skill).ok, false);
    assert.equal(hero.mp, mana);
    assert.deepEqual(hero.skillCooldowns, [0, 0, 0, 0]);
    assert.equal(hero.jiangweiPassiveStacks, 0);
    assert.equal(buildHudSnapshot(state).hero.silenceTimer, 1.2);
    hero.silenceTimer = 0;
    assert.deepEqual(castHeroSkill(state, 2), { ok: false, reason: '此为被动技能' });
    assert.equal(castHeroSkill(state, 0).ok, true);
  }
});

test('silence runs on game time and leaves movement, other items and mandates available', () => {
  const state = battle();
  const hero = state.hero;
  hero.silenceTimer = 1.2;
  state.hitstop = step;
  stepSimulation(state, idle, step);
  assert.equal(hero.silenceTimer, 1.2);
  const y = hero.y;
  for (let frame = 0; frame < 30; frame++) stepSimulation(state, { ...idle, down: true }, step);
  assert(hero.y > y);
  assert(Math.abs((hero.silenceTimer ?? 0) - 0.7) < 1e-9);
  assert(addItemToBags(state, 'invuln_cloak'));
  assert(useConsumableItem(state, 'invuln_cloak').ok);
  assert(hero.invulnTimer > 0);
  assert((hero.silenceTimer ?? 0) > 0);
  assert.equal(castHeroSkill(state, 1).ok, false);
  state.elixir = 10;
  assert(castMandateCard(state, 0).ok);
  setTimeScale(state, 2);
  for (let frame = 0; frame < 20; frame++) stepSimulation(state, idle, step);
  assert.equal(castHeroSkill(state, 1).ok, false);
  stepSimulation(state, idle, step);
  assert.equal(hero.silenceTimer, 0);
  assert(castHeroSkill(state, 1).ok);
});

test('silence leaves basic attacks and their lifesteal available', () => {
  const state = createGameState({ heroId: 'guanping', difficulty: 'standard', seed: 5 });
  const hero = state.hero;
  const enemy = state.enemies[0];
  Object.assign(enemy, { x: hero.x + 70, y: hero.y, hp: 1000, maxHp: 1000, attackTimer: 500 });
  Object.assign(hero, { attackTargetId: enemy.id, attackTimer: 0, hp: 200, silenceTimer: 1.2 });
  state.enemies = [enemy];
  state.towers = [];
  state.kongming.attackTimer = 500;
  stepSimulation(state, idle, step);
  const damage = state.enemyDamageEvents.find(event => event.source.id === hero.id);
  assert(damage && damage.actualDamage > 0);
  assert(hero.hp > 200 + hero.derived.hpRegen * 3.5 * step);
  assert((hero.silenceTimer ?? 0) > 0);
});

test('wheel works across bags, keeps healing and shock damage, and failed use preserves silence', () => {
  const state = createGameState({ heroId: 'guanping', difficulty: 'standard', seed: 5 });
  const hero = state.hero;
  const enemy = state.enemies[0];
  Object.assign(enemy, { x: hero.x + 110, y: hero.y, hp: 10000, maxHp: 10000, attackTimer: 500 });
  state.enemies = [enemy];
  state.towers = [];
  state.kongming.attackTimer = 500;
  hero.attackTimer = 500;
  stepSimulation(state, idle, step);

  state.gold = 2000;
  state.wood = 20;
  assert.equal(buyShopItem(state, wheel).ok, false);
  state.quests.turtleEyeDone = true;
  assert(buyShopItem(state, wheel).ok);
  assert(hero.bags[1].includes(wheel));
  assert.equal(hero.activeBag, 0);
  hero.hp = 200;
  assert(useConsumableItem(state, wheel).ok);
  const shock = Math.round(hero.derived.atk * 3.5);
  assert.equal(enemy.hp, 10000 - shock);
  assert.equal(hero.hp, 200 + Math.round(hero.derived.maxHp * 0.45) + Math.round(shock * hero.derived.lifesteal));
  assert.equal(hero.invulnTimer, 0);
  assert.equal(hero.consumableCds[wheel], 22);

  hero.silenceTimer = 1.2;
  const hp = hero.hp;
  assert.equal(useConsumableItem(state, wheel).ok, false);
  assert.equal(hero.hp, hp);
  assert.equal(hero.silenceTimer, 1.2);
  assert.equal(castHeroSkill(state, 0).ok, false);

  assert(swapBags(state));
  hero.bags[1][hero.bags[1].indexOf(wheel)] = null;
  hero.bags[0][5] = wheel;
  hero.consumableCds[wheel] = 0;
  assert(useConsumableItem(state, wheel).ok);
  assert.equal(hero.silenceTimer, 0);
  assert(castHeroSkill(state, 0).ok);
});

test('silence leaves Fazheng reversal available and clears on either revival path', () => {
  const passive = battle('fazheng');
  passive.hero.silenceTimer = 1.2;
  passive.hero.hp = passive.hero.derived.maxHp * 0.29;
  arrow(passive, 100);
  assert.equal(passive.hero.fazhengReversalCd, 18);
  assert((passive.hero.silenceTimer ?? 0) > 0);

  for (const hasAnkh of [false, true]) {
    const state = battle();
    const hero = state.hero;
    if (hasAnkh) assert(addItemToBags(state, 'revive_ankh'));
    hero.silenceTimer = 1.2;
    arrow(state, 100000);
    assert.equal(hero.silenceTimer, 0);
    assert.equal(hero.dead, !hasAnkh);
    if (!hasAnkh) {
      assert.equal(castHeroSkill(state, 0).ok, false);
      hero.respawnTimer = step;
      stepSimulation(state, idle, step);
    }
    assert.equal(hero.dead, false);
    assert(hero.invulnTimer > 0);
    assert(castHeroSkill(state, 0).ok);
  }
});
