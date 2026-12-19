import assert from 'node:assert/strict';
import { HERO_DEFINITIONS } from '../src/engine/data';
import { OPENING_GATE_TOWER } from '../src/engine/opening';
import { callNextWaveEarly, createGameState, issueOpeningOrder, stepSimulation } from '../src/engine/simulation';
import type { DifficultyId, HeroId, InputState, ProjectileEntity } from '../src/engine/types';
import type { OpeningChoice } from '../src/engine/opening';

const botCount = process.argv[2] ? Number(process.argv[2]) as 1 | 2 | 3 : undefined;
if (botCount !== undefined) assert.ok([1,2,3].includes(botCount));
const INPUT: InputState = { up: false, down: false, left: false, right: false, mouseWorldX: 0, mouseWorldY: 0 };
const STEP = 1 / 60;
const DIFFICULTIES = ['casual', 'standard', 'hell'] as const;
const SEEDS = Array.from({ length: 20 }, (_, index) => index + 1);

function run(difficulty: DifficultyId, heroId: HeroId, seed: number, orderStep: number, choice: OpeningChoice | 'call') {
  const scenario = { botCount, difficulty, heroId, seed, orderInputSeconds: orderStep * STEP, choice };
  const state = createGameState({ botCount, difficulty, heroId, seed });
  const ranged = HERO_DEFINITIONS[heroId].attackRange > 180;
  const shots: ProjectileEntity[] = [];
  const seenTowerKills = [];
  state.projectiles.push = (...projectiles) => {
    for (const shot of projectiles) {
      const source = shot.damageAction?.source;
      if (!state.opening?.firstHit &&
          ((choice === 'tower' && source?.kind === 'tower' && source.id === OPENING_GATE_TOWER) ||
           (choice === 'hero' && source?.kind === 'hero' && source.id === heroId))) {
        shots.push(shot);
      }
    }
    return Array.prototype.push.apply(state.projectiles, projectiles);
  };

  let firstSwing: number | null = null;
  let firstContact: number | null = null;
  let firstProjectileId: string | null = null;
  let waveClear: number | null = null;
  let diedInFirstWave = false;
  let lowestHpFraction = 1;
  let killsAt15 = 0;

  for (let step = 0; step < 90 / STEP; step++) {
    if (step === orderStep) {
      assert.ok(choice === 'call' ? callNextWaveEarly(state, 1) : issueOpeningOrder(state, choice, 1).ok, JSON.stringify(scenario));
    }
    const awaitingHit = choice !== 'call' && step >= orderStep && !state.opening?.firstHit;
    const priorHp = awaitingHit ? new Map(state.enemies.map(enemy => [enemy.id, enemy.hp])) : undefined;
    const previousEventId = state.enemyDamageEvents.at(-1)?.id ?? 0;
    stepSimulation(state, INPUT, STEP);

    const swung = state.soundQueue.some(sound => sound.type === 'swing');
    if (swung && firstSwing === null) firstSwing = state.elapsed;
    state.soundQueue.length = 0;
    const recentEvents = [];
    for (let i = state.enemyDamageEvents.length - 1; i >= 0; i--) {
      const event = state.enemyDamageEvents[i];
      if (event.id <= previousEventId) break;
      recentEvents.unshift(event);
    }
    if (state.opening && choice === 'tower' && state.elapsed <= state.opening.elapsed + 60) {
      seenTowerKills.push(...recentEvents.filter(event =>
        event.killed && event.source.kind === 'tower' && event.source.id === OPENING_GATE_TOWER,
      ));
    }

    const shot = awaitingHit ? shots.find(projectile => projectile.hitIds.length > 0) : undefined;
    const meleeContact = awaitingHit && choice === 'hero' && !ranged && swung;
    if (shot || meleeContact) {
      firstContact = (step + 1 - orderStep) * STEP;
      firstProjectileId = shot?.id ?? null;
      const hit = state.opening?.firstHit;
      assert.ok(hit && hit.event.id > previousEventId, JSON.stringify({ ...scenario, firstContact, firstProjectileId }));
      const { event } = hit;
      if (shot) {
        assert.equal(event.actionId, shot.damageAction?.id);
        assert.ok(shot.hitIds.includes(event.targetId));
      }
      const target = state.enemies.find(enemy => enemy.id === event.targetId);
      assert.ok(target);
      const otherEvents = recentEvents.filter(record => record.targetId === event.targetId && record.id < event.id);
      const oldHealth = (priorHp?.get(event.targetId) ?? target.maxHp) -
        otherEvents.reduce((total, record) => total + record.actualDamage, 0);
      assert.equal(event.hpBefore, oldHealth);
      assert.ok(event.actualDamage > 0);
      assert.equal(event.hpBefore - event.hpAfter, event.actualDamage);
      assert.ok(target.hp <= event.hpAfter);
      assert.equal(hit.target.id, event.targetId);
      assert.equal(hit.target.hp, event.hpAfter);
      assert.equal(event.elapsed, state.elapsed);
      assert.ok(firstContact <= 8, JSON.stringify({ ...scenario, firstContact }));
    } else if (awaitingHit) {
      assert.equal(state.opening?.firstHit, null, JSON.stringify(scenario));
    }

    if (waveClear === null) {
      diedInFirstWave ||= state.hero.dead;
      lowestHpFraction = Math.min(lowestHpFraction, state.hero.hp / state.hero.derived.maxHp);
      if (state.wave > 1) waveClear = state.elapsed;
    }
    if (step === 15 / STEP - 1) killsAt15 = state.kills;

    const finishAt = choice === 'tower' && state.opening ? state.opening.elapsed + 60 : 15;
    if (waveClear !== null && (step + 1) * STEP >= 15 && state.elapsed > finishAt) break;
  }

  assert.ok(waveClear !== null, JSON.stringify(scenario));
  if (choice !== 'call') assert.ok(firstContact && !diedInFirstWave, JSON.stringify(scenario));
  if (choice === 'hero' && orderStep === 120) assert.ok(firstSwing && firstSwing <= 10, JSON.stringify({ ...scenario, firstSwing }));
  if (choice === 'tower') assert.deepEqual(state.opening?.towerKills, seenTowerKills, JSON.stringify(scenario));

  return {
    ...scenario, firstSwing, firstContact, firstProjectileId, waveClear, diedInFirstWave, lowestHpFraction,
    killsAt15, firstHit: state.opening?.firstHit?.event ?? null, towerKills: seenTowerKills,
  };
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2;
}

const rows: ReturnType<typeof run>[] = [];
for (const difficulty of DIFFICULTIES) {
  for (const heroId of Object.keys(HERO_DEFINITIONS) as HeroId[]) {
    for (const seed of SEEDS) {
      for (const orderStep of [120, 654]) {
        for (const choice of ['hero', 'tower'] as const) {
          const row = run(difficulty, heroId, seed, orderStep, choice);
          rows.push(row);
          console.log(JSON.stringify(row));
        }
        if (difficulty === 'standard' && orderStep === 120) {
          const row = run(difficulty, heroId, seed, orderStep, 'call');
          rows.push(row);
          console.log(JSON.stringify(row));
        }
      }
    }
  }
}
const initialStandard = rows.filter(row => row.difficulty === 'standard' && row.orderInputSeconds === 2);
const towerMedian = median(initialStandard.filter(row => row.choice === 'tower').map(row => row.killsAt15));
const callMedian = median(initialStandard.filter(row => row.choice === 'call').map(row => row.killsAt15));
assert.ok(towerMedian >= callMedian + 1);
assert.equal(rows.filter(row => row.choice !== 'call').length, 1200);

console.error(JSON.stringify({
  botCount, openingCases: 1200,
  comparisonCases: 100,
  towerMedian,
  callMedian,
  maxContact: Object.fromEntries(DIFFICULTIES.map(difficulty => [difficulty, Object.fromEntries(
    (['hero', 'tower'] as const).map(choice => [choice,
      Math.max(...rows.filter(row => row.difficulty === difficulty && row.choice === choice).map(row => row.firstContact ?? 0)),
    ]),
  )])),
  comparedTowerKills: rows.reduce((sum, row) => sum + row.towerKills.length, 0),
}));
