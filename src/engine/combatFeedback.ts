import type { DamageAction, DamageImpact, DamageSource, EnemyDamageEvent, EnemyEntity, GameState, HeroEntity, SoundEvent } from './types';

const SOUND_CAPACITY = 16;
const DAMAGE_HISTORY_CAPACITY = 128;
const NORMAL_CONTACT_INTERVAL_MS = 80;
export const IMPACT_RECOVERY_MS = 64;

const SOUND_PRIORITY: Partial<Record<SoundEvent['type'], number>> = {
  warning: 4,
  danger_impact: 4,
  alarm: 4,
  boss: 4,
  victory: 4,
  defeat: 4,
  contact_heavy: 3,
  contact: 2,
  skill: 1,
  ultimate: 1,
  card: 1,
};

// Leave room for contact transients when secondary cues arrive in the same frame.
export function secondaryGain(events: readonly SoundEvent[]): number {
  if (!events.some(e => e.type === 'contact' || e.type === 'contact_heavy')) return 1;
  const count = events.reduce((n, e) => n + Number(!SOUND_PRIORITY[e.type]), 0);
  return count ? Math.min(0.72, 0.92 / Math.sqrt(count)) : 1;
}

export function soundGain(event: SoundEvent, secondary: number): number {
  return SOUND_PRIORITY[event.type] ? 1 : secondary;
}

export function queueSound(state: GameState, event: SoundEvent): boolean {
  const queue = state.soundQueue;
  if (queue.length === SOUND_CAPACITY) {
    const priority = SOUND_PRIORITY[event.type] ?? 0;
    let lowest = priority;
    let replace = -1;
    for (let i = queue.length - 1; i >= 0; i--) {
      const candidate = SOUND_PRIORITY[queue[i].type] ?? 0;
      if (candidate < lowest) {
        lowest = candidate;
        replace = i;
      }
    }
    if (replace === -1) return false;
    queue.splice(replace, 1);
  }
  queue.push(event);
  return true;
}

export function beginDamageAction(
  state: GameState,
  kind: DamageSource['kind'],
  actor: { id: string; name: string; x: number; y: number },
  impact: DamageImpact = 'normal',
): DamageAction {
  return {
    id: state.combatFeedback.nextActionId++,
    source: { kind, id: actor.id, name: actor.name },
    impact,
    originX: actor.x,
    originY: actor.y,
  };
}

function setImpactPose(
  actor: HeroEntity | EnemyEntity,
  state: GameState,
  holdMs: number,
  dx: number,
  dy: number,
): void {
  const previous = actor.impactPose;
  const now = state.combatFeedback.clockMs;
  if (previous && previous.holdMs - (now - (previous.startedAtMs ?? now)) >= holdMs) return;
  const { facing, walkPhase, vx, vy } = actor;
  const attackAnim = 'squashX' in actor ? Math.min(actor.attackAnim, 0.9) : actor.attackAnim;
  actor.impactPose = {
    ageMs: 0,
    holdMs,
    startedAtMs: null,
    dx,
    dy,
    time: state.elapsed,
    animation: {
      facing, walkPhase, attackAnim, vx, vy,
      ...('squashX' in actor ? { squashX: actor.squashX, squashY: actor.squashY } : {}),
    },
  };
}

export function recordEnemyDamage(
  state: GameState,
  enemy: EnemyEntity,
  actualDamage: number,
  action: DamageAction,
): EnemyDamageEvent {
  const feedback = state.combatFeedback;
  if (state.enemyDamageEvents.length === DAMAGE_HISTORY_CAPACITY) state.enemyDamageEvents.shift();
  const hpAfter = Math.max(0, enemy.hp);
  const event: EnemyDamageEvent = {
    id: feedback.nextDamageId++,
    actionId: action.id,
    source: action.source,
    targetId: enemy.id,
    targetName: enemy.name,
    x: enemy.x,
    y: enemy.y,
    actualDamage,
    hpBefore: hpAfter + actualDamage,
    hpAfter,
    killed: hpAfter === 0,
    impact: action.impact,
    elapsed: state.elapsed,
  };
  state.enemyDamageEvents.push(event);

  if (action.source.kind !== 'hero') return event;
  const heavy = action.impact !== 'normal';
  if (!feedback.pendingContacts.has(action.id) || heavy) {
    feedback.pendingContacts.set(action.id, action.impact);
  }

  const hero = state.hero;
  const x = enemy.x - action.originX;
  const y = enemy.y - action.originY;
  const angle = x === 0 && y === 0 ? hero.facing : Math.atan2(y, x);
  const holdMs = heavy ? 33 : 17;
  const distance = heavy ? 6 : 3;
  const dx = Math.cos(angle) * distance;
  const dy = Math.sin(angle) * distance;
  setImpactPose(enemy, state, holdMs, dx, dy);
  if (!hero.dead) setImpactPose(hero, state, holdMs, -dx * 0.5, -dy * 0.5);
  return event;
}

function ageImpact(actor: HeroEntity | EnemyEntity, now: number): void {
  const pose = actor.impactPose;
  if (!pose) return;
  pose.startedAtMs ??= now;
  pose.ageMs = now - pose.startedAtMs;
  if (pose.ageMs >= pose.holdMs + IMPACT_RECOVERY_MS) actor.impactPose = undefined;
}

export function finishCombatFeedbackFrame(state: GameState): void {
  const { combatFeedback: feedback } = state;
  ageImpact(state.hero, feedback.clockMs);
  for (const enemy of state.enemies) ageImpact(enemy, feedback.clockMs);

  let normalActionId: number | undefined;
  for (const [actionId, impact] of feedback.pendingContacts) {
    if (impact !== 'normal') queueSound(state, { type: 'contact_heavy', actionId, weight: 1 });
    else normalActionId ??= actionId;
  }
  feedback.pendingContacts.clear();

  if (
    normalActionId !== undefined &&
    feedback.clockMs - feedback.lastNormalSoundMs + 1e-7 >= NORMAL_CONTACT_INTERVAL_MS &&
    queueSound(state, { type: 'contact', actionId: normalActionId, weight: 1 })
  ) {
    feedback.lastNormalSoundMs = feedback.clockMs;
  }
}
