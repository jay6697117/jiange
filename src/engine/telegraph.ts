import { WORLD_HEIGHT, WORLD_WIDTH } from './data';
import { clamp } from './math';
import type { EnemyEntity, GameState } from './types';

type Point = { x: number; y: number };
export type DangerZone = Point & { radius: number } & (
  | { kind: 'circle' | 'line' }
  | { kind: 'ring'; innerRadius: number }
  | { kind: 'capsule'; fromX: number; fromY: number }
);

export const HERO_PADDING = 22;
const CLEARANCE = 16;
const REACTION_SECONDS = 0.3;
const BASE_SPEED = 285;
const WALK_MARGIN = 70;
const EPSILON = 1e-9;

export function zoneOf(e: EnemyEntity): DangerZone {
  const end = { x: e.telegraphX, y: e.telegraphY, radius: e.telegraphRadius };
  if (e.telegraphKind === 'capsule') {
    return { ...end, kind: 'capsule', fromX: e.telegraphStart!.x, fromY: e.telegraphStart!.y };
  }
  if (e.telegraphKind === 'ring') return { ...end, kind: 'ring', innerRadius: e.telegraphInnerRadius! };
  return { ...end, kind: e.telegraphKind ?? 'circle' };
}

export function zoneCenter(zone: DangerZone): Point {
  if (zone.kind !== 'capsule') return zone;
  return { x: (zone.fromX + zone.x) / 2, y: (zone.fromY + zone.y) / 2 };
}

function axisDistance(zone: DangerZone, x: number, y: number): number {
  const dx = x - zone.x;
  const dy = y - zone.y;
  if (zone.kind !== 'capsule') return Math.hypot(dx, dy);
  const vx = zone.fromX - zone.x;
  const vy = zone.fromY - zone.y;
  const lengthSq = vx * vx + vy * vy;
  const t = lengthSq ? clamp((dx * vx + dy * vy) / lengthSq, 0, 1) : 0;
  return Math.hypot(dx - t * vx, dy - t * vy);
}

export function containsPoint(zone: DangerZone, p: Point, padding = HERO_PADDING): boolean {
  const d = axisDistance(zone, p.x, p.y);
  return d <= zone.radius + padding + EPSILON && (zone.kind !== 'ring' || d + padding + EPSILON >= zone.innerRadius);
}

export function escapeBudget(zone: DangerZone, p: Point): number {
  const outer = zone.radius + HERO_PADDING + CLEARANCE;
  const base = zone.kind === 'ring' ? (zone.radius - zone.innerRadius) / 2 + HERO_PADDING + CLEARANCE : outer;
  if (!containsPoint(zone, p)) return base;

  // A continuous run must clear the outside of the ring, even when the hole is nearer.
  for (let d = 1; d <= 512; d++) {
    if (
      (p.y - d >= WALK_MARGIN && axisDistance(zone, p.x, p.y - d) >= outer - EPSILON) ||
      (p.y + d <= WORLD_HEIGHT - WALK_MARGIN && axisDistance(zone, p.x, p.y + d) >= outer - EPSILON) ||
      (p.x - d >= WALK_MARGIN && axisDistance(zone, p.x - d, p.y) >= outer - EPSILON) ||
      (p.x + d <= WORLD_WIDTH - WALK_MARGIN && axisDistance(zone, p.x + d, p.y) >= outer - EPSILON)
    ) return Math.max(base, d);
  }
  throw new RangeError('No legal escape within the maximum warning span');
}

export function beginTelegraph(state: GameState, e: EnemyEntity, zone: DangerZone): void {
  const used = new Set<number>();
  for (const other of state.enemies) {
    if (other !== e && !other.dying && (other.telegraphTimer > 0 || other.bossCast) && other.telegraphNumber) {
      used.add(other.telegraphNumber);
    }
  }
  let number = 1;
  while (used.has(number)) number++;
  e.castId = state.nextCastId++;
  e.telegraphNumber = number;
  lockTelegraphZone(state, e, zone);
}

export function lockTelegraphZone(state: GameState, e: EnemyEntity, zone: DangerZone): void {
  e.telegraphKind = zone.kind;
  e.telegraphX = zone.x;
  e.telegraphY = zone.y;
  e.telegraphRadius = zone.radius;
  e.telegraphStart = zone.kind === 'capsule' ? { x: zone.fromX, y: zone.fromY } : undefined;
  e.telegraphInnerRadius = zone.kind === 'ring' ? zone.innerRadius : undefined;
  e.telegraphReaction = REACTION_SECONDS;
  e.telegraphMax = escapeBudget(zone, state.hero) / BASE_SPEED;
  e.telegraphTimer = e.telegraphMax;
}

export function cancelTelegraph(e: EnemyEntity): void {
  e.telegraphTimer = 0;
  e.telegraphReaction = 0;
  e.bossCast = undefined;
}

export function advanceTelegraph(e: EnemyEntity, gameDt: number, scale: number): void {
  const reaction = e.telegraphReaction ?? 0;
  const spent = Math.min(reaction, gameDt / scale);
  e.telegraphReaction = reaction - spent;
  const left = e.telegraphTimer - Math.max(0, gameDt - spent * scale);
  e.telegraphTimer = left < EPSILON ? 0 : left;
}

export function remainingSeconds(e: EnemyEntity, scale: number): number {
  return (e.telegraphReaction ?? 0) + e.telegraphTimer / scale;
}

// Equal arc lengths, ordered around the outside, followed by the hole for a ring.
export function sampleBoundary(zone: DangerZone, count = 360, padding = HERO_PADDING): Point[][] {
  const r = zone.radius + padding;
  const circle = (radius: number) => Array.from({ length: count }, (_, i) => {
    const a = 2 * Math.PI * i / count;
    return { x: zone.x + radius * Math.cos(a), y: zone.y + radius * Math.sin(a) };
  });
  if (zone.kind === 'ring' && zone.innerRadius > padding) return [circle(r), circle(zone.innerRadius - padding)];
  if (zone.kind !== 'capsule') return [circle(r)];

  const length = Math.hypot(zone.x - zone.fromX, zone.y - zone.fromY);
  if (!length) return [circle(r)];
  const ux = (zone.x - zone.fromX) / length;
  const uy = (zone.y - zone.fromY) / length;
  const half = length + Math.PI * r;
  return [Array.from({ length: count }, (_, i) => {
    const d = 2 * half * i / count;
    const forward = d < half;
    const t = forward ? d : d - half;
    const turn = Math.max(0, t - length) / r;
    const along = Math.min(t, length) + r * Math.sin(turn);
    const x = forward ? along : length - along;
    const y = (forward ? -r : r) * Math.cos(turn);
    return { x: zone.fromX + ux * x - uy * y, y: zone.fromY + uy * x + ux * y };
  })];
}
