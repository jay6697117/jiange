import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addItemToBags, applyDamageToEnemy, castMandateCard, createGameState, setTimeScale, stepSimulation,
} from './simulation';
import { beginTelegraph, remainingSeconds, zoneOf } from './telegraph';
import type { DifficultyId, EnemyEntity, GameState, HeroId } from './types';

const idle = { up: false, down: false, left: false, right: false, mouseWorldX: 0, mouseWorldY: 0 };
const center = { x: 1200, y: 900 };
function tick(s: GameState, frames = 1, dt = 1 / 60) {
  for (let i = 0; i < frames; i++) stepSimulation(s, idle, dt);
}

function encounter(wave: number, heroId: HeroId = 'guanping', difficulty: DifficultyId = 'standard') {
  const s = createGameState({ seed: 1, heroId, difficulty });
  s.wave = wave;
  s.waveState = 'spawning';
  s.spawnQueue = [{ kind: 'boss_epic', isBoss: true, delay: 0 }];
  s.enemies = [];
  s.towers = [];
  s.hero.attackTimer = s.kongming.attackTimer = 99;
  s.hero.derived.hpRegen = 0;
  s.kongming.shield = 0;
  tick(s);
  const boss = s.enemies[0];
  Object.assign(s.hero, center);
  Object.assign(boss, { x: 1200, y: 780, skillTimer: 0, attackTimer: 99 });
  return { s, boss };
}

function summon(s: GameState) {
  assert.ok(castMandateCard(s, 0).ok);
  return Object.assign(s.allies[0], center, { speed: 0, tauntRadius: 0, attackTimer: 99, armor: 100 });
}

function finishStage(s: GameState, boss: EnemyEntity) {
  const stage = boss.bossCast?.stage;
  assert.ok(stage);
  for (let i = 0; i < 120; i++) {
    tick(s);
    if (boss.bossCast?.stage !== stage) return;
  }
  assert.fail('Stage did not finish');
}

// Rows give expected losses for 9.2 armor, 12 armor, an unmitigated summon and 10% reflection.
const attacks = [
  [3, [[99, 62, 115, 11]]],
  [6, [[83, 52, 97, 9], [84, 53, 97, 9]]],
  [8, [[130, 82, 152, 14], [43, 27, 50, 4], [45, 29, 52, 6]]],
  [11, [[384, 242, 447, 42]]],
  [15, [[609, 385, 709, 66]]],
  [18, [[522, 329, 607, 56], [522, 330, 608, 57]]],
] as const;

for (const [wave, stages] of attacks) {
  test('wave ' + wave + ' keeps damage locked across rage, armor swaps and every dodge pattern', () => {
    for (let mask = 0; mask < 1 << stages.length; mask++) {
      const { s, boss } = encounter(wave);
      const ally = summon(s);
      const atk = boss.atk;
      tick(s);
      const cast = boss.castId;
      assert.ok(cast);
      assert.equal(boss.bossCast?.stage, 1);
      assert.equal(boss.telegraphReaction, 0.3);
      if (wave === 3) assert.deepEqual(zoneOf(boss), { kind: 'circle', x: 1200, y: 780, radius: 150 });
      if (wave === 11) assert.deepEqual(zoneOf(boss), { kind: 'capsule', ...center, fromX: 1200, fromY: 780, radius: 65 });
      if (wave === 18) assert.deepEqual(zoneOf(boss), { kind: 'circle', ...center, radius: 90 });
      s.hero.derived.armor = s.kongming.armor = 90;
      s.kongming.reflectPct = 0.5;
      boss.hp = Math.floor(boss.maxHp * 0.44);
      for (const [i, expected] of stages.entries()) {
        const hit = Boolean(mask & (1 << i));
        if (boss.bossCast?.gap) {
          Object.assign(s.hero, center);
          tick(s, 24);
        }
        assert.equal(boss.castId, cast);
        assert.equal(boss.bossCast?.stage, i + 1);
        const x = hit ? 1200 + (wave === 18 && i === 1 ? 150 : 0) : 1700;
        for (const target of [s.hero, s.kongming, ally]) Object.assign(target, { x, y: 900 });
        const hp = () => [s.hero.hp, s.kongming.hp, ally.hp, boss.hp];
        const before = hp();
        finishStage(s, boss);
        const losses = hp().map((value, j) => before[j] - value);
        assert.deepEqual(losses, hit ? expected : [0, 0, 0, 0], 'mask ' + mask + ' stage ' + (i + 1));
        assert.deepEqual(s.lastTelegraphHits.map(event => [
          event.sourceId, event.castId, event.stage, event.targetId, event.hpDamage, event.shieldDamage,
        ]), hit ? [s.hero.id, 'kongming', ally.id].map((target, j) =>
          [boss.id, cast, i + 1, target, expected[j], 0]) : []);
        if (wave === 15) assert.equal(s.hero.silenceTimer ?? 0, hit ? 1.2 : 0);
      }
      assert.equal(boss.atk, Math.round(atk * 1.25));
      assert.equal(boss.bossCast, undefined);
      assert.equal(boss.telegraphTimer, 0);
      assert.equal(boss.skillTimer, boss.skillInterval);
      if (wave === 11) assert.deepEqual([boss.x, boss.y], [1200, 900]);
    }
  });

  test('wave ' + wave + ' respects invulnerability, immediate interruption and a fast kill', () => {
    for (const mode of ['immune', 'interrupt', 'kill']) {
      const { s, boss } = encounter(wave);
      tick(s);
      const id = boss.castId;
      Object.assign(s.kongming, center);
      if (mode === 'immune') {
        s.hero.invulnTimer = s.kongming.invulnTimer = 6;
      } else if (mode === 'interrupt') {
        s.mandateHand[0] = 'sky_thunder';
        s.elixir = 10;
        assert.ok(castMandateCard(s, 0).ok);
        assert.deepEqual(s.thunderInterrupts.map(e => e.castId), [id]);
      } else {
        applyDamageToEnemy(s, boss, boss.hp, 'pure', true);
        assert.equal(s.kills, 1);
      }
      const hp = s.hero.hp;
      const casterHp = boss.hp;
      tick(s, 190);
      assert.equal(boss.hp, casterHp);
      assert.equal(s.kongmingDamageHistory.length, 0);
      assert.equal(s.hero.hp, hp);
      assert.equal(s.hero.silenceTimer ?? 0, 0);
      assert.equal(boss.bossCast, undefined);
      assert.equal(boss.telegraphTimer, 0);
    }
  });
}

test('Zhang Jiao relocks the moved target and Lu Bu keeps the center after a full active gap', () => {
  for (const wave of [6, 18]) for (const scale of [1, 1.5, 2] as const) {
    const { s, boss } = encounter(wave);
    setTimeScale(s, scale);
    tick(s);
    const [id, number] = [boss.castId, boss.telegraphNumber];
    finishStage(s, boss);
    assert.equal(boss.bossCast?.gap, 0.4);
    assert.equal(boss.telegraphTimer, 0);
    const hp = s.hero.hp;
    const cooldown = boss.skillTimer;
    boss.attackTimer = 0;
    s.hero.x += 180;
    boss.stunTimer = 0.1 * scale;
    tick(s, 6);
    s.hitstop = 0.05;
    tick(s, 1, 0.05);
    assert.ok(Math.abs(boss.bossCast!.gap - 0.4) < 1e-9);
    tick(s, 24 / scale - 1);
    assert.equal(boss.telegraphTimer, 0);
    s.hero.x += 30;
    tick(s);
    assert.equal(boss.bossCast?.gap, 0);
    assert.deepEqual([boss.x, boss.y, boss.attackTimer, boss.skillTimer], [1200, 780, 0, cooldown]);
    assert.deepEqual([boss.castId, boss.telegraphNumber], [id, number]);
    assert.equal(s.hero.hp, hp);
    assert.deepEqual(zoneOf(boss), wave === 6
      ? { kind: 'circle', x: 1410, y: 900, radius: 150 }
      : { kind: 'ring', ...center, radius: 195, innerRadius: 130 });
    const run = (wave === 6 ? 188 : 70.5) / 285 / scale;
    assert.equal(remainingSeconds(boss, scale), 0.3 + run);
    tick(s, Math.ceil((0.3 + run) * 60) - 1);
    assert.equal(s.hero.hp, hp);
    tick(s);
    assert.equal(hp - s.hero.hp, wave === 6 ? 84 : 522);
  }
});

test('poison uses one clock through speed changes, fractional stuns, hitstop and re-entry', () => {
  for (const hz of [20, 30, 60, 90, 120]) for (const switching of [true, false]) {
    const { s, boss } = encounter(8);
    setTimeScale(s, 2);
    tick(s);
    const hp = s.hero.hp;
    const id = boss.castId;
    finishStage(s, boss);
    assert.equal(hp - s.hero.hp, 130);
    assert.equal(boss.telegraphTimer, 1);
    s.hitstop = 0.1;
    tick(s, 2, 0.05);
    assert.equal(boss.telegraphTimer, 1);
    boss.stunTimer = 0.133;
    let elapsed = -0.133;
    for (let i = 0; i < hz * 3 && elapsed < 2 - 1e-9; i++) {
      if (switching) setTimeScale(s, ([1, 2, 1.5] as const)[i % 3]);
      s.hero.x = elapsed < 1.3 ? 1600 : 1200;
      elapsed += s.timeScale / hz;
      tick(s, 1, 1 / hz);
      assert.equal(boss.castId, id);
      assert.equal(hp - s.hero.hp, elapsed >= 2 - 1e-9 ? 175 : 130);
      if (elapsed < 2 - 1e-9) {
        const stage = elapsed >= 1 - 1e-9 ? 3 : 2;
        assert.equal(boss.bossCast?.stage, stage);
        assert.equal(boss.telegraphReaction, 0);
        assert.equal(boss.telegraphMax, 1);
        assert.ok(Math.abs(boss.telegraphTimer - (stage - 1 - Math.max(0, elapsed))) < 1e-8);
        assert.deepEqual(zoneOf(boss), { kind: 'circle', ...center, radius: 150 });
      }
    }
    assert.equal(boss.bossCast, undefined);
    assert.equal(boss.telegraphTimer, 0);
  }
});

test('thunder retains priority during both relock gaps and each live poison interval', () => {
  for (const [wave, delay] of [[6, 5], [6, 25], [18, 5], [18, 25], [8, 1], [8, 61]]) {
    const { s, boss } = encounter(wave);
    tick(s);
    const castId = boss.castId;
    finishStage(s, boss);
    tick(s, delay);
    const guard: EnemyEntity = {
      ...boss, id: 'near-guard', x: 1200, y: 1360, isBoss: false, policy: 'shield_front', speed: 0,
      skillType: undefined, bossCast: undefined, telegraphTimer: 0, castId: undefined,
    };
    s.enemies.push(guard);
    const before = s.hero.hp;
    const guardHp = guard.hp;
    s.mandateHand[0] = 'sky_thunder';
    s.elixir = 10;
    assert.ok(castMandateCard(s, 0).ok);
    assert.deepEqual(s.thunderInterrupts.map(e => [e.castId, e.enemyId]), [[castId, boss.id]]);
    assert.equal(boss.bossCast, undefined);
    assert.equal(boss.telegraphTimer, 0);
    assert.equal(boss.stunTimer, 1.8);
    assert.equal(guard.hp, guardHp);
    assert.ok(s.hero.hp >= before);
    const hp = s.hero.hp;
    tick(s, 150);
    assert.equal(s.hero.hp, hp);
    assert.equal(boss.castId, castId);
  }
});

test('a late summon and a returning hero receive only remaining portions, locked on entry', () => {
  const { s, boss } = encounter(8);
  Object.assign(s.hero, { dead: true, hp: 0, respawnTimer: 6 });
  s.hero.derived.armor = 90;
  Object.assign(s.kongming, center);
  tick(s);
  finishStage(s, boss);
  const ally = summon(s);
  const initial = ally.hp;
  s.hero.respawnTimer = 0.001;
  s.hero.derived.armor = 9.2;
  boss.stunTimer = 0.1;
  tick(s);
  assert.equal(s.hero.dead, false);
  s.hero.derived.armor = 90;
  Object.assign(s.hero, center, { invulnTimer: 0 });
  const hp = s.hero.hp;
  finishStage(s, boss);
  assert.deepEqual([hp - s.hero.hp, initial - ally.hp], [43, 50]);
  finishStage(s, boss);
  assert.deepEqual([hp - s.hero.hp, initial - ally.hp], [88, 102]);
});

test('minimum damage and reflected fractions are not reapplied on individual ticks', () => {
  const { s, boss } = encounter(8);
  boss.atk = 1;
  s.hero.derived.armor = s.kongming.armor = 1e6;
  s.kongming.reflectPct = 0.5;
  Object.assign(s.kongming, center);
  tick(s);
  const hp = s.hero.hp;
  for (const total of [0, 0, 1]) {
    finishStage(s, boss);
    assert.deepEqual([hp - s.hero.hp, 8500 - s.kongming.hp, boss.maxHp - boss.hp], [total, total, total]);
  }
});

function poisonDue() {
  const { s, boss } = encounter(8, 'fazheng');
  Object.assign(boss, { id: 'a-poison', y: 1100, atk: 100, xpBounty: 7, dropItemId: undefined });
  s.hero.y = 1210;
  s.hero.derived.armor = 9.2;
  tick(s);
  s.hero.y = 800;
  s.kongming.y = 1600;
  finishStage(s, boss);
  tick(s, 59);
  assert.ok(Math.abs(boss.telegraphTimer - 1 / 60) < 1e-9);
  assert.equal(s.kongmingDamageHistory.length, 0);
  return { s, boss };
}

test('thunder cancels before the batch and poison plus cavalry resolve before reversal, revival or reflection', () => {
  for (const mode of ['counter', 'revive', 'shield', 'thunder']) for (const reverse of [true, false]) {
    const { s, boss } = poisonDue();
    if (mode === 'revive') assert.ok(addItemToBags(s, 'revive_ankh'));
    const ally = summon(s);
    Object.assign(ally, { y: 1210, hp: 1000 });
    Object.assign(s.kongming, { y: 1290, shield: mode === 'shield' ? 110 : 18 });
    Object.assign(s.hero, { y: 1210, hp: mode === 'revive' ? 20 : 400, invulnTimer: mode === 'shield' ? 1 : 0 });
    Object.assign(s.hero.derived, { armor: 9.2, hpRegen: 0 });
    Object.assign(boss, { hp: mode === 'thunder' ? 4900 : 1, phase2Triggered: true });
    const rider: EnemyEntity = {
      ...boss, id: 'z-rider', x: 1650, y: 1210, hp: 1, name: '西凉铁骑', policy: 'cavalry_charger',
      skillType: 'charge', isBoss: false, bossCast: undefined,
    };
    beginTelegraph(s, rider, { x: 1200, y: 1210, kind: 'line', radius: 75 });
    rider.telegraphTimer = 0.001;
    rider.telegraphReaction = 0;
    s.enemies = reverse ? [rider, boss] : [boss, rider];
    const thunder = mode === 'thunder';
    if (thunder) {
      s.elixir = 10;
      s.mandateHand[0] = 'sky_thunder';
      assert.ok(castMandateCard(s, 0).ok);
      assert.equal(s.thunderInterrupts.length, 1);
      assert.equal(boss.hp, 891);
      assert.equal(boss.bossCast, undefined);
    }
    tick(s);
    const counter = mode === 'counter' || thunder;
    assert.equal(s.hero.fazhengReversalCd, counter ? 18 : 0);
    assert.equal(s.hero.hp, mode === 'revive' ? 1212 : mode === 'shield' ? 400 : thunder ? 594 : 565);
    if (mode === 'revive') assert.equal(s.hero.invulnTimer, 2.4);
    assert.equal(ally.hp, thunder ? 831 : 798);
    assert.equal(s.kongming.shield, 0);
    assert.equal(s.kongming.hp, mode === 'shield' ? 8500 : thunder ? 8426 : 8408);
    const history = s.kongmingDamageHistory.map(e => [e.source?.id, e.hpDamage, e.shieldDamage]);
    assert.deepEqual(history, thunder ? [[rider.id, 74, 18]] : [
      [boss.id, 0, 18], [rider.id, mode === 'shield' ? 0 : 92, mode === 'shield' ? 92 : 0],
    ]);
    const losses = (target: string) => s.lastTelegraphHits.filter(e => e.targetId === target);
    assert.deepEqual(losses('kongming').map(e => [e.sourceId, e.hpDamage, e.shieldDamage]), history);
    assert.deepEqual(losses(ally.id).map(e => [e.sourceId, e.hpDamage]),
      thunder ? [[rider.id, 169]] : [[boss.id, 33], [rider.id, 169]]);
    if (mode === 'revive') assert.equal(losses(s.hero.id).reduce((sum, e) => sum + e.hpDamage, 0), 20);
    if (mode === 'shield') assert.equal(losses(s.hero.id).length, 0);
    const kills = s.enemyDamageEvents.filter(e => e.killed).map(e => [e.targetId, e.source.id, e.actualDamage]);
    const killer = counter ? s.hero.id : 'kongming';
    assert.deepEqual(kills, [[boss.id, killer, thunder ? 891 : 1], [rider.id, killer, 1]]);
    assert.deepEqual([s.kills, s.hero.xp, s.wave, boss.bossCast, boss.telegraphTimer], [2, 14, 9, undefined, 0]);
    tick(s, 90);
    assert.deepEqual([s.kills, s.hero.xp, s.kongmingDamageHistory.length], [2, 14, thunder ? 1 : 2]);
  }
});

test('the last Lu Bu ring settles once after concurrent poison and arrows due in this step', () => {
  for (const mode of ['alone', 'arriving', 'future', 'expired', 'mutual', 'poison']) for (const reverse of [true, false]) {
    const { s, boss } = encounter(18, 'guanping', 'hell');
    Object.assign(boss, { x: 1200, y: 1050, phase2Triggered: true });
    s.hero.y = 1210;
    assert.equal(boss.atk, 1008);
    tick(s);
    finishStage(s, boss);
    Object.assign(s.hero, { x: 1800, y: 1600 });
    tick(s, 24 + 32);
    assert.deepEqual(zoneOf(boss), { kind: 'ring', x: 1200, y: 1210, radius: 195, innerRadius: 130 });
    assert.ok(boss.telegraphTimer > 0 && boss.telegraphTimer < 1 / 60);
    boss.hp = 1;
    s.kongming.hp = mode === 'mutual' ? 462 : 463;
    assert.equal(s.kongmingDamageHistory.length, 0);
    if (['arriving', 'future', 'expired'].includes(mode)) {
      s.projectiles.push({
        id: 'arrow', kind: 'arrow', fromPlayer: false, x: 1200, y: mode === 'future' ? 1310 : 1315,
        vx: 0, vy: 370, speed: 370, targetX: 1200, targetY: 1360, damage: 100, damageType: 'physical',
        piercesMagicImmunity: false, radius: 5, aoeRadius: 0, ttl: mode === 'expired' ? 1 / 60 : 1, color: '#fff', hitIds: [],
      });
    }
    if (mode === 'poison') {
      const poison = poisonDue().boss;
      Object.assign(poison, {
        id: 'z-poison', castId: s.nextCastId++, hp: 1, phase2Triggered: true, goldBounty: 0, xpBounty: 0,
      });
      s.enemies = reverse ? [poison, boss] : [boss, poison];
    }
    tick(s);
    const defeat = ['arriving', 'mutual', 'poison'].includes(mode);
    assert.equal(s.outcome, defeat ? 'defeat' : 'victory');
    assert.equal(s.kongming.hp, defeat ? 0 : 1);
    assert.equal(s.summary?.kills, mode === 'poison' ? 2 : 1);
    assert.equal(s.gold, defeat ? 6816 : 16148);
    const hits = s.kongmingDamageHistory.map(e => [e.source?.id, e.hpDamage]);
    const expected = [[boss.id, 462]];
    if (mode === 'poison' || mode === 'arriving') expected.push([mode === 'poison' ? 'z-poison' : '', 1]);
    assert.deepEqual(hits.map(([id, n]) => [id ?? '', n]), expected);
    assert.ok(s.enemies.every(e => !e.bossCast && e.telegraphTimer === 0 && e.dying));
    const final = structuredClone(s.summary);
    tick(s, 60);
    assert.deepEqual(s.summary, final);
    assert.equal(s.gold, defeat ? 6816 : 16148);
  }
});

test('Cao Zhen keeps a 319-unit taunt, drops it at 320 and strikes along the full segment', () => {
  for (const length of [319, 320]) for (const angle of [0, Math.PI / 4, Math.PI / 2]) {
    const { s, boss } = encounter(11);
    const ally = summon(s);
    const x = boss.x + Math.cos(angle) * length;
    const y = boss.y + Math.sin(angle) * length;
    Object.assign(ally, { x, y });
    boss.tauntTargetId = ally.id;
    const { x: fromX, y: fromY } = boss;
    tick(s);
    const target = length === 319 ? { x, y } : center;
    assert.deepEqual(zoneOf(boss), { kind: 'capsule', ...target, fromX, fromY, radius: 65 });
    assert.equal(boss.tauntTargetId, length === 319 ? ally.id : undefined);
    if (length === 319) {
      s.hero.x = (x + fromX) / 2 - Math.sin(angle) * 87;
      s.hero.y = (y + fromY) / 2 + Math.cos(angle) * 87;
    }
    const hp = s.hero.hp;
    finishStage(s, boss);
    assert.equal(hp - s.hero.hp, 384);
    assert.deepEqual({ x: boss.x, y: boss.y }, target);
  }
});

test('Cao Zhen reaches the warned corner and allows the full escape run', () => {
  const { s, boss } = encounter(11);
  Object.assign(boss, { x: 207, y: 207 });
  Object.assign(s.hero, { x: 70, y: 70 });
  tick(s);
  assert.equal(boss.telegraphMax, 146 / 285);
  const hp = s.hero.hp;
  tick(s, 18);
  for (let i = 0; i < 31; i++) stepSimulation(s, { ...idle, right: true }, 1 / 60);
  assert.equal(boss.bossCast, undefined);
  assert.equal(s.hero.hp, hp);
  assert.deepEqual([boss.x, boss.y], [70, 70]);
});

test('each general consumes a single revival and skips follow-up hits during immunity', () => {
  for (const [wave] of attacks) {
    const { s, boss } = encounter(wave);
    assert.ok(addItemToBags(s, 'revive_ankh'));
    s.hero.hp = 1;
    s.hero.derived.hpRegen = 0;
    tick(s);
    finishStage(s, boss);
    assert.equal(s.hero.invulnTimer, 2.4);
    const cd = s.hero.consumableCds.revive_ankh;
    assert.ok(cd > 0);
    if (wave === 18) s.hero.x += 150;
    while (boss.bossCast) finishStage(s, boss);
    assert.equal(s.hero.dead, false);
    assert.equal(s.hero.hp, s.hero.derived.maxHp);
    assert.ok(s.hero.invulnTimer > 0);
    assert.ok(s.hero.consumableCds.revive_ankh <= cd);
  }
});
