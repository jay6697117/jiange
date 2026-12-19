import { HERO_SPAWN_POS } from './data';
import type { EnemyDamageEvent, EnemyEntity, GameState } from './types';

export const OPENING_GATE_TOWER = 'tower_gate_l';
export const OPENING_RALLY = { x: 1200, y: 700 };
const DEBRIEF_END = 180;
const TOWER_TRACKING_SECONDS = 60;
const BOSS_QUICK_KILL_SECONDS = 12;
const ASSASSIN_DEFENSE_RADIUS = 260;

export type OpeningChoice = 'hero' | 'tower';

export interface OpeningHit {
  event: EnemyDamageEvent;
  target: EnemyEntity;
  startedAtMs: number;
}

export interface OpeningFeedback {
  kind: 'assassin_rescue' | 'boss_interrupt' | 'boss_quick_kill';
  targetName: string;
  sourceName: string;
  elapsed: number;
}

export interface OpeningOrder {
  choice: OpeningChoice;
  elapsed: number;
  firstHit: OpeningHit | null;
  towerKills: EnemyDamageEvent[];
}

export function earlyBonus(seconds: number): number {
  return Math.max(80, Math.round(seconds * 25));
}

export function canCallWaveEarly(state: GameState, expectedWave: number): boolean {
  return expectedWave === state.wave && state.waveTimer > 0 &&
    state.waveState === 'countdown' && state.outcome === 'playing';
}

export function isOpeningAvailable(state: GameState): boolean {
  return canCallWaveEarly(state, 1) && !state.hero.dead && state.hero.hp > 0 &&
    Math.hypot(state.hero.x - HERO_SPAWN_POS.x, state.hero.y - HERO_SPAWN_POS.y) <= 100;
}

export function isOpeningTowerReady(state: GameState): boolean {
  const tower = state.towers.find((candidate) => candidate.id === OPENING_GATE_TOWER);
  return !!tower && tower.level === 1 && tower.level < tower.maxLevel &&
    tower.hp > 0 && state.gold >= 450 && state.wood >= 4;
}

export function recordOpeningDamage(state: GameState, target: EnemyEntity, event: EnemyDamageEvent): void {
  if (target.isWild) return;
  const opening = state.opening;
  const fromLeftTower = event.source.kind === 'tower' && event.source.id === OPENING_GATE_TOWER;
  if (opening) {
    if (opening.choice === 'tower' && fromLeftTower && event.killed &&
        event.elapsed <= opening.elapsed + TOWER_TRACKING_SECONDS) {
      opening.towerKills.push(event);
    }
    const isOpeningSource = opening.choice === 'tower' ? fromLeftTower :
      event.source.kind === 'hero' && event.source.id === state.hero.id;
    if (state.wave === 1 && isOpeningSource && opening.firstHit === null) {
      opening.firstHit = { event, target: { ...target, hp: event.hpAfter, impactPose: undefined }, startedAtMs: state.combatFeedback.clockMs };
    }
  }

  if (event.elapsed > DEBRIEF_END || !event.killed) return;
  if (target.policy === 'stealth_assassin' && event.source.kind !== 'unattributed' &&
      event.source.kind !== 'defense' && event.source.kind !== 'reflect' &&
      Math.hypot(target.x - state.kongming.x, target.y - state.kongming.y) <= ASSASSIN_DEFENSE_RADIUS) {
    recordOpeningFeedback(state, 'assassin_rescue', target.name, event.source.name);
  }
  if (target.isBoss && target.spawnedAt !== undefined && event.elapsed - target.spawnedAt <= BOSS_QUICK_KILL_SECONDS) {
    recordOpeningFeedback(state, 'boss_quick_kill', target.name, event.source.name);
  }
}

function recordOpeningFeedback(
  state: GameState,
  kind: OpeningFeedback['kind'],
  targetName: string,
  sourceName: string,
): void {
  if (state.elapsed > DEBRIEF_END) return;
  state.openingFeedback = { kind, targetName, sourceName, elapsed: state.elapsed };
}

type OpeningFeedbackState = GameState & {
  thunderInterrupts?: readonly { targetName: string; elapsed: number }[];
};

export function getOpeningFeedback(state: OpeningFeedbackState): OpeningFeedback | null {
  if (state.elapsed > DEBRIEF_END) return null;
  const thunder = state.thunderInterrupts?.at(-1);
  if (thunder && (!state.openingFeedback || thunder.elapsed >= state.openingFeedback.elapsed)) {
    return { kind: 'boss_interrupt', targetName: thunder.targetName, sourceName: '天雷神罚', elapsed: thunder.elapsed };
  }
  return state.openingFeedback;
}
