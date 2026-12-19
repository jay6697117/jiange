import assert from 'node:assert/strict';
import test from 'node:test';
import { MANDATE_CARDS } from './data';
import { mandatePreview, mandateReserve, normalizeElixir, thunderTarget } from './mandates';
import {
  buildHudSnapshot, castMandateCard, createGameState, selectMandateReserve, stepSimulation, upgradeMandateLevel,
} from './simulation';
import { beginTelegraph, cancelTelegraph } from './telegraph';
import type { EnemyEntity, GameState, InputState, MandateCardId } from './types';

const deck: MandateCardId[] = ['xuanwu_taunt', 'fire_barrels', 'wooden_ox', 'swift_march', 'sky_thunder'];
const idle: InputState = { up: false, down: false, left: false, right: false, mouseWorldX: 0, mouseWorldY: 0 };
const game = () => createGameState({ heroId: 'guanping', difficulty: 'standard', seed: 1 });

function battle() {
  const state = game();
  const template = state.enemies[0];
  state.enemies = [];
  state.wave = 3;
  state.waveState = 'fighting';
  state.mandateHand[1] = 'sky_thunder';
  state.elixir = 10;
  state.hero.attackTimer = state.kongming.attackTimer = 99;
  for (const tower of state.towers) tower.attackTimer = 99;
  function add(overrides: Partial<EnemyEntity> = {}) {
    const enemy: EnemyEntity = {
      ...template, id: `unit_${state.enemies.length}`, policy: 'boss_epic',
      x: state.kongming.x, y: state.kongming.y - 100, radius: 20,
      hp: 20_000, maxHp: 20_000, speed: 0, attackTimer: 99, skillTimer: 99,
      isWild: false, isBoss: false, magicImmune: true, baseArmor: 0,
      wildCampId: undefined, dropItemId: undefined, xpBounty: 0, ...overrides,
    };
    state.enemies.push(enemy);
    return enemy;
  }
  return { state, add };
}

test('default draws match all 72 legacy transitions and either reserve reaches 360 transitions', () => {
  for (const selectable of [false, true]) {
    const start = game().mandateHand;
    assert.deepEqual(start, deck.slice(0, 3));
    const queue = [start];
    const seen = new Set([start.join()]);
    let edges = 0;
    for (const hand of queue) {
      const reserve = deck.filter(id => !hand.includes(id));
      assert.deepEqual(mandateReserve(hand), reserve);
      for (const slot of [0, 1, 2] as const) for (const choice of [0, 1] as const) {
        if (!selectable && choice) continue;
        const { state, add } = battle();
        add();
        state.mandateHand = [...hand];
        const rng = state.rngState;
        const used = hand[slot];
        const expected = [...hand];
        expected[slot] = reserve[choice];
        if (selectable) assert.ok(selectMandateReserve(state, choice, 0));
        assert.ok(castMandateCard(state, slot, 0).ok);
        assert.deepEqual(state.mandateHand, expected);
        assert.equal(state.mandateVersion, 1);
        assert.equal(state.mandateChoice, 0);
        assert.equal(state.rngState, rng);
        assert.equal(state.elixir, 10 - MANDATE_CARDS[used].cost);
        assert.equal(state.mandateCds[used], MANDATE_CARDS[used].cooldown);
        const remaining = mandateReserve(state.mandateHand);
        assert.deepEqual(remaining, deck.filter(id => !expected.includes(id)));
        assert.equal(new Set([...state.mandateHand, ...remaining]).size, 5);
        if (!seen.has(expected.join())) {
          seen.add(expected.join());
          queue.push(state.mandateHand);
        }
        edges++;
      }
    }
    assert.deepEqual([seen.size, edges], selectable ? [60, 360] : [24, 72]);
    assert.equal(queue.some(hand => hand.includes('sky_thunder')), selectable);
  }
});

test('selection and undo are free, stale commands fail, and cooldown follows the returning card', () => {
  const state = game();
  const original = structuredClone(state);
  assert.ok(selectMandateReserve(state, 1, 0));
  assert.equal(buildHudSnapshot(state).mandateChoice, 1);
  assert.ok(selectMandateReserve(state, 0, 0));
  assert.deepEqual(state, original);
  assert.ok(selectMandateReserve(state, 1, 0));
  assert.ok(castMandateCard(state, 1, 0).ok);
  const hud = buildHudSnapshot(state);
  assert.deepEqual(hud.mandateHand, ['xuanwu_taunt', 'sky_thunder', 'wooden_ox']);
  assert.deepEqual([hud.mandateChoice, hud.mandateVersion, hud.elixir], [0, 1, 2]);
  state.elixir = 10;
  const snapshot = structuredClone(state);
  assert.equal(selectMandateReserve(state, 1, 0), false);
  assert.equal(castMandateCard(state, 2, 0).ok, false);
  assert.deepEqual(state, snapshot);
  assert.ok(castMandateCard(state, 0, 1).ok);
  assert.equal(state.mandateHand[0], 'fire_barrels');
  assert.equal(buildHudSnapshot(state).mandateCds.fire_barrels, 8);
  assert.equal(castMandateCard(state, 0, 2).ok, false);
});

test('wrong slot, depleted charge, cooldown, unavailable targets and finished games preserve the choice', () => {
  for (const reason of ['slot', 'charge', 'cooldown', 'wild', 'finished']) {
    const setup = battle();
    const state = reason === 'wild' ? game() : setup.state;
    if (reason !== 'wild') setup.add();
    state.mandateHand[1] = 'sky_thunder';
    state.elixir = reason === 'charge' ? 5 : 10;
    if (reason === 'cooldown') state.mandateCds.sky_thunder = 2;
    assert.ok(selectMandateReserve(state, 1, 0));
    if (reason === 'finished') state.outcome = 'defeat';
    const snapshot = structuredClone(state);
    assert.equal(selectMandateReserve(state, 2 as never, 0), false);
    const result = castMandateCard(state, reason === 'slot' ? 3 as never : 1);
    assert.equal(result.ok, false);
    if (reason === 'finished') assert.equal(selectMandateReserve(state, 0, 0), false);
    if (reason === 'wild') assert.match(result.reason!, /主线/);
    assert.deepEqual(state, snapshot);
  }
});

test('charge, HUD and spending share the inclusive 1e-9 boundary at every cost', () => {
  for (const amount of [3, 4, 6]) for (const delta of [-1.01e-9, -1e-9, 0, 1e-9, 1.01e-9]) {
    const { state, add } = battle();
    add();
    if (amount === 3) state.mandateHand[1] = 'fire_barrels';
    state.elixir = amount + delta;
    const expected = Math.abs(delta) <= 1e-9 ? amount : state.elixir;
    assert.equal(normalizeElixir(state.elixir), expected);
    assert.equal(buildHudSnapshot(state).elixir, expected);
    const paid = castMandateCard(state, amount === 4 ? 2 : 1).ok;
    assert.equal(paid, delta >= -1e-9);
    assert.equal(state.elixir, paid ? expected - amount : expected);
    assert.ok(state.elixir >= 0);
  }
});

test('thunder refunds only kills, so exactly 9.68 plus a mob kill funds repair', () => {
  for (const [start, kill, remaining, canRepair] of [
    [9.67, 'mob', 3.99, false], [9.68, 'mob', 4, true],
    [9.7, 'none', 3.7, false], [9.7, 'mob', 4.02, true],
    [7.5, 'boss', 4, true], [10, 'none', 4, true],
  ] as const) {
    const { state, add } = battle();
    add({ hp: kill === 'none' ? 10000 : 1, isBoss: kill === 'boss' });
    state.elixir = start;
    assert.ok(castMandateCard(state, 1).ok);
    assert.ok(Math.abs(state.elixir - remaining) < 1e-12);
    assert.equal(Math.floor(buildHudSnapshot(state).elixir), Math.floor(remaining));
    assert.equal(castMandateCard(state, 2).ok, canRepair);
    assert.ok(Math.abs(state.elixir - (canRepair ? remaining - 4 : remaining)) < 1e-12);
  }
  for (const start of [6, 9.7, 9.99999, 10]) {
    const { state, add } = battle();
    add();
    state.elixir = start;
    assert.ok(castMandateCard(state, 2).ok);
    assert.equal(castMandateCard(state, 1).ok, start === 10);
    assert.equal(state.elixir, start === 10 ? 0 : start - 4);
  }
});

function warn(state: GameState, enemy: EnemyEntity) {
  beginTelegraph(state, enemy, { kind: 'circle', x: state.kongming.x, y: state.kongming.y, radius: 150 });
}

test('thunder chooses casting bosses before nearer units, then distance to Kongming and ID', () => {
  const { state, add } = battle();
  Object.assign(state.hero, { x: 2000, y: 700 });
  const mob = add({ y: 1360 });
  const far = add({ isBoss: true, x: 2020, y: 700 });
  const right = add({ isBoss: true, id: 'b', x: 2100, y: 1360 });
  const left = add({ isBoss: true, id: 'a', x: 300, y: 1360 });
  for (const e of [mob, far, right, left]) warn(state, e);
  for (const reverse of [false, true]) {
    if (reverse) state.enemies.reverse();
    assert.equal(thunderTarget(state), left);
  }
  left.x -= 0.01;
  assert.equal(thunderTarget(state), right);
  right.dying = true;
  assert.equal(thunderTarget(state), far);
  cancelTelegraph(far);
  assert.equal(thunderTarget(state), mob);
  mob.hp = 0;
  far.x = 2000;
  state.hero.y = 1350;
  assert.equal(thunderTarget(state), far);
  far.y -= 0.01;
  assert.equal(thunderTarget(state), undefined);
  far.y = 700;
  state.hero.dead = true;
  assert.equal(thunderTarget(state), undefined);
  assert.equal(castMandateCard(state, 1).ok, false);
});

test('thunder ignores adjacent wild units, pierces immunity and stuns all living lane victims in range', () => {
  const { state, add } = battle();
  const nearer = add({ y: 1350 });
  const boss = add({ isBoss: true, y: 600 });
  const edge = add({ y: 600, x: boss.x + 230 });
  const outside = add({ y: 600, x: boss.x + 230.01 });
  const wild = add({ isWild: true, isBoss: true, y: 601 });
  for (const enemy of [boss, edge, outside, wild]) warn(state, enemy);
  assert.ok(castMandateCard(state, 1).ok);
  assert.equal(state.mandateCds.sky_thunder, 12);
  assert.equal(state.elixir, 4);
  for (const enemy of [boss, edge]) {
    assert.equal(enemy.maxHp - enemy.hp, 2393);
    assert.deepEqual([enemy.stunTimer, enemy.telegraphTimer, enemy.telegraphReaction], [1.8, 0, 0]);
  }
  for (const enemy of [nearer, wild, outside]) {
    assert.equal(enemy.maxHp, enemy.hp);
    assert.equal(enemy.stunTimer, 0);
    if (enemy !== nearer) assert.ok(enemy.telegraphTimer > 0);
  }
  assert.deepEqual(state.thunderInterrupts.map(e => e.enemyId), [boss.id]);
});

test('one thunder command records each interrupted boss cast exactly once including lethal hits', () => {
  const { state, add } = battle();
  const survivor = add({ isBoss: true });
  const killed = add({ isBoss: true, hp: 1 });
  const stopped = add({ isBoss: true });
  for (const enemy of [stopped, survivor, killed]) warn(state, enemy);
  cancelTelegraph(stopped);
  const firstId = survivor.castId!;
  const number = survivor.telegraphNumber;
  assert.ok(castMandateCard(state, 1, 0).ok);
  const actionId = state.enemyDamageEvents[0].actionId;
  assert.deepEqual(state.thunderInterrupts.map(e => [e.castId, e.actionId, e.killed]), [
    [firstId, actionId, false], [killed.castId, actionId, true],
  ]);
  assert.equal(killed.dying, true);
  assert.equal(killed.telegraphTimer, 0);
  assert.equal(castMandateCard(state, 1, 0).ok, false);
  stepSimulation(state, idle, 1 / 60);
  assert.equal(state.thunderInterrupts.length, 2);
  const second = add({ isBoss: true });
  warn(state, second);
  warn(state, survivor);
  assert.equal(survivor.telegraphNumber, number);
  assert.ok(survivor.castId! > second.castId! && second.castId! > killed.castId! && killed.castId! > firstId);
  const next = battle();
  const boss = next.add();
  warn(next.state, boss);
  assert.equal(boss.castId, stopped.castId);
});

test('an interrupted cast cannot land after stun recovery, while a later cast can land', () => {
  for (const interrupt of [true, false]) {
    const { state, add } = battle();
    const boss = add({ isBoss: true, atk: 300, skillType: 'whirlwind', skillTimer: 0 });
    state.kongming.shield = 0;
    stepSimulation(state, idle, 1 / 60);
    assert.ok(boss.telegraphTimer > 0 && boss.castId);
    const first = boss.castId;
    boss.skillTimer = 99;
    if (interrupt) assert.ok(castMandateCard(state, 1).ok);
    for (let frame = 0; frame < 160; frame++) stepSimulation(state, idle, 1 / 60);
    assert.equal(boss.stunTimer, 0);
    assert.equal(state.kongmingDamageHistory.length, interrupt ? 0 : 1);
    boss.skillTimer = 0;
    for (let frame = 0; frame < 90; frame++) stepSimulation(state, idle, 1 / 60);
    assert.ok(boss.castId > first);
    assert.equal(state.kongmingDamageHistory.length, interrupt ? 1 : 2);
  }
});

test('card damage uses the original per-victim lifesteal even on overkill, without hero contact feedback', () => {
  for (const [targets, initialHp, expectedHeal] of [
    [[20000], 10, 335], [[20000, 20000], 10, 670], [[1], 10, 335],
    [[20000], 1650, 2], [[20000], 0, 0],
  ] as const) {
    const { state, add } = battle();
    for (const hp of targets) add({ hp });
    state.hero.hp = initialHp;
    state.hero.dead = initialHp === 0;
    assert.ok(castMandateCard(state, 1).ok);
    assert.equal(state.hero.hp - initialHp, expectedHeal);
    assert.equal(state.kills, Number(targets[0] === 1));
    assert.equal(state.hitstop, 0);
    assert.deepEqual(state.enemyDamageEvents.map(e => e.actualDamage), targets.map(hp => Math.min(hp, 2393)));
    assert.ok(state.enemyDamageEvents.every(e => e.source.kind === 'card' && e.source.id === 'sky_thunder'));
    assert.equal(state.hero.impactPose, undefined);
    assert.ok(state.enemies.every(e => !e.impactPose));
    stepSimulation(state, idle, 1 / 60);
    assert.equal(state.soundQueue.some(e => e.type === 'contact' || e.type === 'contact_heavy'), false);
  }
});

test('arrow tower projectiles retain physical lifesteal and tower attribution', () => {
  const { state, add } = battle();
  const tower = state.towers[0];
  const enemy = add({ x: tower.x, y: tower.y - 28 });
  tower.attackTimer = 0;
  state.hero.hp = 20;
  state.hero.derived.hpRegen = 0;
  stepSimulation(state, idle, 1 / 60);
  assert.equal(enemy.maxHp - enemy.hp, 54);
  assert.equal(state.hero.hp, 28);
  assert.equal(state.hero.impactPose, undefined);
  assert.deepEqual(state.enemyDamageEvents.map(e => [e.source.kind, e.source.id]), [['tower', tower.id]]);
});

test('all five levels show current and next receipts using the same wave and hero attack', () => {
  const wood = [0, 12, 36, 72, 120];
  const hp = [6150, 7725, 9300, 10875, 12450];
  const atk = [212, 261, 310, 359, 408];
  const tick = [258, 348, 438, 528, 618];
  const gold = [450, 608, 765, 922, 1080];
  const damage = [2393, 3231, 4068, 4906, 5744];
  for (const [index, total] of wood.entries()) {
    const { state, add } = battle();
    const target = add({ y: 950 });
    stepSimulation(state, idle, 1 / 60);
    state.wood = 120;
    while (state.mandateLevel <= index) assert.ok(upgradeMandateLevel(state).ok);
    assert.equal(state.wood, 120 - total);
    const hud = buildHudSnapshot(state);
    const preview = (card: MandateCardId) => mandatePreview(card, hud.mandateLevel, hud.wave, hud.hero.atk);
    const pair = (values: number[]) => values.slice(index, index + 2).join('→');
    assert.ok(preview('xuanwu_taunt').includes(`生命${pair(hp)} · 攻击${pair(atk)}`));
    assert.ok(preview('fire_barrels').includes(`每0.5秒纯伤${pair(tick)}`));
    assert.ok(preview('wooden_ox').includes(`赏金${pair(gold)}金`));
    assert.match(preview('wooden_ox'), /孔明回25%、塔修35%不变/);
    assert.match(preview('swift_march'), /6\.5秒.*不变/);
    assert.ok(preview('sky_thunder').includes(`一击纯伤${pair(damage)}`));
    assert.match(preview('sky_thunder'), /眩晕1\.8秒不变/);
    if (index === 4) assert.ok(deck.every(card => !preview(card).includes('→')));

    state.kongming.hp = 100;
    state.towers[0].hp = 0;
    state.towers[1].hp -= 7;
    const initialGold = state.gold;
    assert.ok(selectMandateReserve(state, 1, state.mandateVersion));
    assert.ok(castMandateCard(state, 2).ok);
    assert.equal(state.gold - initialGold, gold[index]);
    assert.equal(state.kongming.hp, 2225);
    assert.equal(state.towers[0].hp, 910);
    assert.equal(state.towers[1].hp, state.towers[1].maxHp);

    assert.ok(castMandateCard(state, 1).ok);
    assert.equal(target.maxHp - target.hp, damage[index]);
    assert.equal(target.stunTimer, 1.8);
    state.elixir = 10;
    assert.ok(castMandateCard(state, 0).ok);
    const ally = state.allies[0];
    assert.deepEqual([ally.hp, ally.maxHp, ally.atk, ally.ttl], [hp[index], hp[index], atk[index], 11]);
    assert.match(preview('xuanwu_taunt'), /11秒不变/);

    assert.equal(state.mandateHand[2], 'swift_march');
    assert.ok(castMandateCard(state, 2).ok);
    assert.equal(state.hero.hasteTimer, 6.5);
    assert.equal(state.mandateHand[1], 'fire_barrels');
    assert.ok(castMandateCard(state, 1).ok);
    assert.equal(state.hazards[0].ttl, 5.5);
    assert.match(preview('fire_barrels'), /5\.5秒不变/);
    const before = target.hp;
    stepSimulation(state, idle, 1 / 60);
    assert.equal(before - target.hp, tick[index]);
  }
});

test('insufficient wood and max rank never consume wood, and repair caps at max health', () => {
  const state = game();
  for (let level = 1; level <= 5; level++) {
    state.wood = level === 5 ? 1000 : level * 12 - 1;
    const before = state.wood;
    assert.equal(upgradeMandateLevel(state).ok, false);
    assert.deepEqual([state.wood, state.mandateLevel], [before, level]);
    state.wood++;
    if (level < 5) assert.ok(upgradeMandateLevel(state).ok);
  }
  state.kongming.hp -= 1;
  assert.ok(castMandateCard(state, 2).ok);
  assert.equal(state.kongming.hp, state.kongming.maxHp);
});
