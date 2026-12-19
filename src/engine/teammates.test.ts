import { advanceTeammate } from './teammates';
import assert from 'node:assert/strict';
import test from 'node:test';
import { HERO_DEFINITIONS } from './data';
import { applyDamageToEnemy, createGameState, issueOpeningOrder, stepSimulation } from './simulation';
import { beginTelegraph, containsPoint, zoneOf } from './telegraph';
import type { EnemyEntity, GameState, HeroId, InputState } from './types';

const idle: InputState = { up: false, down: false, left: false, right: false, mouseWorldX: 0, mouseWorldY: 0 };
const heroes = Object.values(HERO_DEFINITIONS).map(d => d.id);

function game(botCount?: 1 | 2 | 3, seed = 1, heroId: HeroId = 'guanping') {
  return createGameState({ seed, heroId, difficulty: 'standard', botCount });
}

function run(state: GameState, frames: number) {
  for (let i = 0; i < frames; i++) stepSimulation(state, idle, 1 / 60);
}

function battle(state = game(1)) {
  const template = state.enemies[0];
  state.wave = 3;
  state.waveState = 'fighting';
  state.elapsed = 90;
  state.towers = [];
  state.enemies = [];
  state.hero.derived.hpRegen = 0;
  state.hero.attackTimer = state.kongming.attackTimer = 99;
  const bot = state.allies[0];
  Object.assign(bot, { x: 1200, y: 850 });
  function add(changes: Partial<EnemyEntity> = {}) {
    const enemy: EnemyEntity = {
      ...template, id: `test_${state.enemies.length}`, x: 1200, y: 804,
      hp: 6000, maxHp: 6000, speed: 0, attackTimer: 99, skillTimer: 99, radius: 16,
      isWild: false, isBoss: false, magicImmune: false, policy: 'ranged_kiter',
      baseArmor: 0, wildCampId: undefined, dropItemId: undefined, xpBounty: 1, ...changes,
    };
    state.enemies.push(enemy);
    return enemy;
  }
  return { state, bot, add };
}

test('seeded roster samples the four other generals without changing combat, effect or entity streams', () => {
  assert.equal(game().allies.length, 0);
  for (const invalid of [0, -1, 4, 2.5, null, '3', NaN]) assert.equal(game(invalid as never).allies.length, 2);
  for (const player of heroes) {
    const seen = new Set<HeroId>();
    for (let seed = 1; seed <= 16; seed++) {
      const solo = game(undefined, seed, player);
      for (const count of [1, 2, 3] as const) {
        const team = game(count, seed, player);
        const ids = team.allies.map(a => a.teammate!.heroId);
        for (const id of ids) seen.add(id);
        assert.equal(ids.length, count);
        assert.equal(new Set([player, ...ids]).size, count + 1);
        assert.equal(new Set(team.allies.map(a => a.teammate!.role)).size, count);
        assert.deepEqual(team.allies.map(a => a.name), ids.map(id => HERO_DEFINITIONS[id].name));
        assert.deepEqual(game(count, seed, player).allies, team.allies);
        assert.equal(team.rngState, solo.rngState);
        assert.equal(team.effects.rngState, solo.effects.rngState);
        assert.equal(team.nextEntityId, solo.nextEntityId);
        assert.deepEqual(team.hero, solo.hero);
      }
    }
    assert.equal(seen.size, 4);
  }
});

test('early and late opening choices keep the solo first contact before each team joins battle', () => {
  for (const choice of ['hero', 'tower'] as const) for (const frame of [120, 654]) {
    const solo = game();
    run(solo, frame);
    assert.ok(issueOpeningOrder(solo, choice, 1).ok);
    run(solo, 600);
    const first = solo.opening?.firstHit?.event;
    assert.ok(first);
    for (const count of [1, 2, 3] as const) {
      const team = game(count);
      run(team, frame);
      assert.ok(team.allies.every(a => a.teammate?.status === '待命'));
      assert.ok(issueOpeningOrder(team, choice, 1).ok);
      run(team, 60 * 45);
      assert.deepEqual(team.opening?.firstHit?.event, first);
      const hits = team.enemyDamageEvents.filter(e => e.source.kind === 'teammate');
      assert.ok(first.elapsed - frame / 60 <= 8);
      assert.ok(hits.every(e => e.elapsed > first.elapsed && e.elapsed >= 10));
      assert.ok(team.allies.every(a => a.teammate!.damage > 0));
    }
  }
});

test('the starting formation draws no attacks while waiting for the player opening', () => {
  const { state, add } = battle(game(3));
  state.wave = 1;
  state.elapsed = 8;
  const front = state.allies[1];
  const positions = state.allies.map(a => [a.x, a.y, a.hp]);
  add({ x: front.x, y: front.y - 65, attackTimer: 0, atk: 2400 });
  run(state, 90);
  assert.deepEqual(state.allies.map(a => [a.x, a.y, a.hp]), positions);
  assert.ok(state.allies.every(a => a.teammate?.status === '待命'));
});

test('guard intercepts an assassin, vanguard pressures the archer, both return for a gate breach', () => {
  const { state, bot, add } = battle(game(2));
  const front = state.allies[1];
  Object.assign(front, { x: 1200, y: 650 });
  const assassin = add({ x: 900, y: 820, policy: 'stealth_assassin' });
  const archer = add({ x: 1500, y: 540 });
  run(state, 1);
  assert.ok(bot.vx < 0 && front.vx > 0);
  assert.equal(bot.teammate!.status, '截刺客');
  assassin.hp = 0;
  archer.y = 490;
  add({ x: 1140, y: 1310, policy: 'shield_front' });
  run(state, 1);
  assert.ok(bot.vy > 0 && front.vy > 0);
  assert.equal(front.teammate!.status, '回援');
});

test('each general has a distinct active skill and cooldown independent of the player', () => {
  for (const id of heroes) {
    let choice: GameState | undefined;
    for (let seed = 1; seed <= 64; seed++) {
      const state = game(1, seed, id === 'guanping' ? 'zhaotong' : 'guanping');
      if (state.allies[0].teammate!.heroId === id) { choice = state; break; }
    }
    assert.ok(choice);
    const { state, bot, add } = battle(choice);
    const target = add();
    state.hero.hp = 100;
    state.hero.y = 1080;
    const beforeMana = state.hero.mp;
    run(state, 1);
    const skill = bot.teammate!;
    assert.ok(HERO_DEFINITIONS[id].skills.some(s => s.name === skill.status));
    const cooldown = skill.skillCd;
    assert.ok(cooldown > 1);
    if (id === 'guanping') assert.equal(target.armorShred, 3);
    if (id === 'zhaoyun') assert.equal(target.armorShred, 4);
    if (id === 'jiangwei') assert.ok(state.hero.hp > 100);
    if (id === 'zhaotong') assert.ok(target.slowTimer > 0);
    if (id === 'fazheng') assert.ok(target.silenceTimer > 0);
    run(state, 60);
    assert.ok(Math.abs(skill.skillCd - cooldown + 1) < 1e-9);
    assert.equal(state.hero.mp, beforeMana);
    assert.deepEqual(state.hero.skillCooldowns, [0, 0, 0, 0]);
  }
});

test('a teammate kill credits the shared bounty and actual damage without player on-hit or kill passives', () => {
  for (const hero of ['zhaoyun', 'guanping'] as const) {
    const { state, bot, add } = battle(game(1, 1, hero));
    state.kills = 9;
    state.hero.hp = 1000;
    state.hero.rage = 99;
    state.elixir = 2;
    const before = { gold: state.gold, wood: state.wood, xp: state.hero.xp };
    const victim = add({ hp: 1, goldBounty: 111, woodBounty: 3 });
    const next = add({ hp: 10, x: 1500 });
    run(state, 1);
    assert.ok(victim.dying);
    assert.deepEqual([state.kills, bot.teammate!.kills, bot.teammate!.damage], [10, 1, 1]);
    assert.deepEqual([state.gold, state.wood, state.hero.xp], [before.gold + 111, before.wood + 3, before.xp + 1]);
    assert.ok(Math.abs(state.elixir - 2.326) < 1e-9);
    assert.equal(state.enemyDamageEvents[0].source.id, bot.id);
    assert.equal(state.enemyDamageEvents[0].source.kind, 'teammate');
    assert.equal(state.hero.hp, 1000);
    assert.equal(state.hero.rage, 99);
    assert.equal(state.hero.zhaoyunKillStacks, 0);
    assert.equal(state.hitstop, 0);
    assert.equal(state.hero.impactPose, undefined);
    assert.equal(state.soundQueue.some(e => e.type === 'contact' || e.type === 'contact_heavy'), false);
    applyDamageToEnemy(state, next, 20, 'pure', true);
    assert.equal(state.hero.zhaoyunKillStacks, hero === 'zhaoyun' ? 1 : 0);
  }
});

test('nearby wild units stay untouched and allies do not spend player resources or open quests', () => {
  const { state, add } = battle(game(3));
  const wild = add({ isWild: true, isBoss: true, wildCampId: 'beast_qinglong', homeX: 1200, homeY: 804 });
  state.waveState = 'countdown';
  state.waveTimer = 30;
  const resources = () => [state.gold, state.wood, state.hero.bags, state.quests, state.hero.spirits, state.mandateHand];
  const before = structuredClone(resources());
  run(state, 1200);
  assert.deepEqual(resources(), before);
  assert.equal(wild.hp, wild.maxHp);
  assert.equal(state.npcSession, null);
  assert.ok(state.allies.every(a => !a.teammate!.damage));
});

test('teammates take melee and arrow damage, respawn on their own timer and preserve their score', () => {
  for (const range of [66, 255]) {
    const { state, bot, add } = battle();
    const enemy = add({ attackTimer: 0, atk: 500, range });
    bot.hp = 1;
    bot.teammate!.damage = 123;
    bot.attackTimer = 99;
    run(state, 8);
    assert.equal(bot.hp, 0);
    assert.ok(bot.teammate!.respawnTimer > 13);
    assert.equal(state.hero.dead, false);
    enemy.attackTimer = 99;
    run(state, 13 * 60);
    assert.equal(bot.hp, 0);
    run(state, 60);
    assert.equal(state.allies[0], bot);
    assert.equal(bot.hp, bot.maxHp);
    assert.equal(bot.teammate!.damage, 123);
    assert.equal(bot.teammate!.respawnTimer, 0);
  }
});

test('a teammate escapes a full warning but can be killed by an imminent impact', () => {
  for (const imminent of [false, true]) {
    const { state, bot, add } = battle();
    const boss = add({ isBoss: true, atk: 5000 });
    beginTelegraph(state, boss, { kind: 'circle', x: bot.x, y: bot.y, radius: 150 });
    const zone = zoneOf(boss);
    if (imminent) {
      boss.telegraphReaction = 0;
      boss.telegraphTimer = 0.001;
    }
    run(state, 1);
    if (imminent) {
      assert.equal(bot.hp, 0);
      assert.equal(bot.teammate!.respawnTimer, 14);
    } else {
      assert.equal(bot.teammate!.status, '闪避');
      run(state, 55);
      assert.equal(containsPoint(zone, bot, 20), false);
      run(state, 5);
      assert.ok(bot.hp > 0);
    }
  }
});

test('a lone final boss is led back to a defending hero, not away from a pursuing hero', () => {
  for (const situation of ['keep', 'pursuit', 'another', 'pending', 'dead', 'in-range', 'earlier']) {
    const { state, bot, add } = battle();
    state.wave = situation === 'earlier' ? 15 : state.totalWaves;
    if (situation === 'another') add({ y: 900 });
    if (situation === 'pending') {
      state.spawnQueue = [{ kind: 'shield_front', delay: 1 }];
      state.waveState = 'spawning';
    }
    if (situation === 'dead') Object.assign(state.hero, { dead: true, respawnTimer: 1, hp: 0 });
    if (situation === 'pursuit') state.hero.y = 650;
    add({ isBoss: true, y: situation === 'in-range' ? 1120 : 750 });
    run(state, 1);
    assert.equal(bot.teammate!.status === '诱敌', situation === 'keep', situation);
    if (situation === 'keep') assert.ok(bot.y > 850);
  }
});

test('a single guard covers exposed towers without abandoning immediate threats to the keep', () => {
  for (const policy of ['ranged_kiter', 'mystic_support'] as const) {
    for (const situation of ['in-range', 'boundary', 'out-of-range', 'tower-down', 'keep', 'vanguard']) {
      const state = game(situation === 'vanguard' ? 2 : 1);
      const gate = state.towers[0];
      const { bot, add } = battle(state);
      state.towers = [gate];
      if (situation === 'tower-down') gate.hp = 0;
      Object.assign(bot, { range: 1000, attackTimer: 0 });
      const front = add({ policy: 'shield_front', y: situation === 'keep' ? 1120 : 810 });
      const range = policy === 'ranged_kiter' ? 255 : 240;
      const offset = situation === 'boundary' ? 0 : situation === 'out-of-range' ? -1 : 1;
      const shooter = add({ policy, x: gate.x, y: gate.y - range + offset, range });
      const attack = advanceTeammate(state, bot, 1 / 60);
      assert.equal(attack?.target.id, situation === 'in-range' ? shooter.id : front.id, policy + ' ' + situation);
    }
  }
});

test('a guard reacts to real arrows even beyond its normal pursuit radius', () => {
  for (const range of [255, 310]) {
    const s = game(1);
    const gate = s.towers[0];
    gate.attackTimer = 90;
    const { bot, add } = battle(s);
    s.wave = 7;
    s.towers = [gate];
    add({ x: gate.x, y: gate.y - range + 1, policy: 'ranged_kiter', range, attackTimer: 0 });
    run(s, 1);
    assert(s.projectiles.some(p => !p.fromPlayer));
    assert(bot.vy < 0);
    assert.notEqual(bot.teammate!.status, '驻防');
  }
});
