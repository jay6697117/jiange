import { computeArmorMultiplier, dist } from './math';
import { advanceTelegraph, beginTelegraph, cancelTelegraph, lockTelegraphZone } from './telegraph';
import type { BossCast, EnemyEntity, GameState } from './types';

type Target = { x: number; y: number; id?: string };
const EPSILON = 1e-9;

export function armoredDamage(raw: number, armor: number): number {
  return Math.max(1, Math.round(raw * computeArmorMultiplier(armor)));
}

function lockDamage({ hero, kongming }: GameState, e: EnemyEntity) {
  const baseDamage = Math.round(e.atk * 2.25);
  const raw = Math.round(baseDamage * 0.7);
  return {
    baseDamage,
    heroDamage: hero.dead ? undefined : armoredDamage(baseDamage, hero.derived.armor),
    kongmingDamage: armoredDamage(raw, kongming.armor),
    reflection: Math.round(raw * kongming.reflectPct),
    allyDamage: Math.round(baseDamage * 0.75),
  };
}

export function beginBossCast(state: GameState, e: EnemyEntity, target: Target): void {
  e.bossCast = { stage: 1, gap: 0, poisonElapsed: 0, targetId: target.id, ...lockDamage(state, e) };
  const { x, y } = e.skillType === 'whirlwind' ? e : target;
  beginTelegraph(state, e, e.skillType === 'iron_charge'
    ? { kind: 'capsule', x, y, radius: 65, fromX: e.x, fromY: e.y }
    : { kind: 'circle', x, y, radius: e.skillType === 'bahuang_cataclysm' ? 90 : 150 });
}

function secondBoltTarget(state: GameState, e: EnemyEntity, cast: BossCast): Target {
  const taunter = state.allies.find(a => a.id === e.tauntTargetId && a.hp > 0);
  if (taunter && dist(e.x, e.y, taunter.x, taunter.y) < 320) return taunter;
  if (!cast.targetId) return state.kongming;
  const target = state.allies.find(a => a.id === cast.targetId && a.hp > 0)
    ?? state.towers.find(t => t.id === cast.targetId && t.hp > 0);
  return target ?? (state.hero.dead ? state.kongming : state.hero);
}

export function advanceBossCast(state: GameState, e: EnemyEntity, cast: BossCast, dt: number) {
  if (cast.heroDamage === undefined && !state.hero.dead) {
    cast.heroDamage = armoredDamage(cast.baseDamage, state.hero.derived.armor);
  }
  if (cast.gap > 0) {
    cast.gap -= dt;
    if (cast.gap > EPSILON) return;
    cast.gap = 0;
    if (e.skillType === 'thunder_storm') {
      const { x, y } = secondBoltTarget(state, e, cast);
      lockTelegraphZone(state, e, { kind: 'circle', x, y, radius: 150 });
    } else {
      lockTelegraphZone(state, e, { kind: 'ring', x: e.telegraphX, y: e.telegraphY, radius: 195, innerRadius: 130 });
    }
    return 'relocked';
  }
  if (e.skillType === 'poison_nova' && cast.stage > 1) {
    // Count both ticks from the first impact, including any overshoot on the second tick.
    cast.poisonElapsed += dt;
    const left = cast.stage - 1 - cast.poisonElapsed;
    e.telegraphTimer = left > EPSILON ? left : 0;
  } else {
    advanceTelegraph(e, dt, state.timeScale);
  }
  if (e.telegraphTimer === 0) return 'due';
}

export function finishBossStage(e: EnemyEntity): void {
  const cast = e.bossCast;
  if (!cast) return;
  if (cast.stage === 1 && (e.skillType === 'thunder_storm' || e.skillType === 'bahuang_cataclysm')) {
    cast.stage = 2;
    cast.gap = 0.4;
  } else if (e.skillType === 'poison_nova' && cast.stage < 3) {
    cast.stage = cast.stage === 1 ? 2 : 3;
    e.telegraphReaction = 0;
    e.telegraphMax = 1;
    e.telegraphTimer = cast.stage - 1 - cast.poisonElapsed;
  } else {
    cancelTelegraph(e);
  }
}

export function stageDamage(state: GameState, e: EnemyEntity) {
  const cast = e.bossCast;
  if (!cast) return lockDamage(state, e);

  const portion = (total: number) => {
    if (e.skillType === 'poison_nova') {
      const first = Math.floor(total * 3 / 5);
      const second = Math.floor(total / 5);
      return cast.stage === 1 ? first : cast.stage === 2 ? second : total - first - second;
    }
    if (e.skillType === 'thunder_storm' || e.skillType === 'bahuang_cataclysm') {
      const first = Math.floor(total / 2);
      return cast.stage === 1 ? first : total - first;
    }
    return total;
  };

  return {
    heroDamage: portion(cast.heroDamage ?? 0),
    kongmingDamage: portion(cast.kongmingDamage),
    reflection: portion(cast.reflection),
    allyDamage: portion(cast.allyDamage),
  };
}
