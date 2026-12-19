import { clamp } from '../engine/math';
import { HERO_PADDING, remainingSeconds, sampleBoundary, zoneCenter, zoneOf } from '../engine/telegraph';
import type { DangerZone } from '../engine/telegraph';
import type { EnemyEntity, GameState } from '../engine/types';
import { project, type Camera } from './viewport';
import { activeTeammate, partyLabels } from './partyLabels';

const COLORS = ['#ff6656', '#ffc04e', '#ff86d2', '#de9aff', '#ff8952'];
const TAU = Math.PI * 2;
const HEIGHT = 26;
const GAP = 4;
type Point = { x: number; y: number };
type Rect = Point & { width: number; height: number };

function color(number: number) {
  return COLORS[(number - 1) % COLORS.length];
}

export function warningPath(zone: DangerZone, pad: number): Path2D {
  const path = new Path2D();
  const r = zone.radius + pad;
  if (zone.kind === 'capsule' && (zone.fromX !== zone.x || zone.fromY !== zone.y)) {
    const a = Math.atan2(zone.y - zone.fromY, zone.x - zone.fromX);
    path.arc(zone.x, zone.y, r, a - Math.PI / 2, a + Math.PI / 2);
    path.arc(zone.fromX, zone.fromY, r, a + Math.PI / 2, a + 1.5 * Math.PI);
    path.closePath();
  } else {
    path.arc(zone.x, zone.y, r, 0, TAU);
    if (zone.kind === 'ring' && zone.innerRadius > pad) {
      const inner = zone.innerRadius - pad;
      path.moveTo(zone.x + inner, zone.y);
      path.arc(zone.x, zone.y, inner, 0, -TAU, true);
    }
  }
  return path;
}

export function drawWarningGround(ctx: CanvasRenderingContext2D, e: EnemyEntity) {
  const zone = zoneOf(e);
  const ink = color(e.telegraphNumber ?? 1);
  const danger = warningPath(zone, HERO_PADDING);
  const blast = warningPath(zone, 0);
  ctx.save();
  if (zone.kind === 'line') {
    ctx.strokeStyle = '#ffe4ab';
    ctx.lineWidth = 3;
    ctx.setLineDash([9, 9]);
    ctx.beginPath();
    ctx.moveTo(e.x, e.y);
    ctx.lineTo(zone.x, zone.y);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.fillStyle = '#ae0c245e';
  ctx.fill(danger);
  ctx.fillStyle = e.skillType === 'poison_nova' ? '#a2129d70' : ink + '40';
  ctx.fill(blast);
  ctx.strokeStyle = '#ffe0b5c4';
  ctx.lineWidth = 1.6;
  ctx.stroke(blast);
  if (zone.kind === 'capsule' || zone.kind === 'line') {
    ctx.beginPath();
    ctx.arc(zone.x, zone.y, 16, 0, TAU);
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(zone.x, zone.y, 5, 0, TAU);
    ctx.fillStyle = '#fff0c5';
    ctx.fill();
  }
  ctx.clip(danger);
  const r = zone.radius + HERO_PADDING;
  const fromX = zone.kind === 'capsule' ? zone.fromX : zone.x;
  const fromY = zone.kind === 'capsule' ? zone.fromY : zone.y;
  const left = Math.min(zone.x, fromX) - r;
  const right = Math.max(zone.x, fromX) + r;
  const bottom = Math.max(zone.y, fromY) + r;
  const top = Math.min(zone.y, fromY) - r;
  ctx.beginPath();
  for (let x = left; x < right + bottom - top; x += 16) {
    ctx.moveTo(x, top);
    ctx.lineTo(x - (bottom - top), bottom);
  }
  ctx.strokeStyle = '#ffda9545';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
}

function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width + GAP && b.x < a.x + a.width + GAP &&
    a.y < b.y + b.height + GAP && b.y < a.y + a.height + GAP;
}

function labelPosition(
  camera: Camera, occupied: Rect[], bodies: Rect[], edges: Point[], anchors: Point[], center: Point, width: number,
): Rect & { anchor?: Point } {
  const left = camera.x + GAP;
  const right = camera.x + camera.width - width - GAP;
  const top = camera.y + GAP;
  const bottom = camera.y + camera.height - HEIGHT - GAP;
  const rect = (x: number, y: number) => ({
    x: clamp(Math.round(x), left, right), y: clamp(Math.round(y), top, bottom), width, height: HEIGHT,
  });
  let fallback: Rect | undefined;
  let bestCost = Infinity;
  function free(r: Rect): boolean {
    if (occupied.some(other => overlaps(other, r))) return false;
    let cost = bodies.some(body => overlaps(body, r)) ? 1 : 0;
    for (const p of edges) {
      if (p.x < r.x - 8 || p.x > r.x + width + 8 || p.y < r.y - 8 || p.y > r.y + HEIGHT + 8) continue;
      cost += p.x >= r.x && p.x <= r.x + width && p.y >= r.y && p.y <= r.y + HEIGHT ? 10 : .5;
      if (cost >= bestCost) return false;
    }
    if (cost < bestCost) {
      fallback = r;
      bestCost = cost;
    }
    return cost === 0;
  }

  // Keep the numbered tab close to the edge it names, even in a pile-up.
  for (const anchor of anchors) {
    const dx = anchor.x - center.x;
    const dy = anchor.y - center.y;
    const vertical = Math.abs(dy) > Math.abs(dx) * 0.4;
    const offset = Math.abs(dx) < 8 ? 0 : Math.sign(dx) * (width / 2 - 6);
    const x = vertical ? anchor.x - width / 2 + offset : anchor.x + (dx > 0 ? 10 : -10 - width);
    const y = vertical ? anchor.y + (dy > 0 ? 16 : -16 - HEIGHT) : anchor.y - HEIGHT / 2;
    const next = rect(x, y);
    if (Math.abs(next.y - y) < 2 && Math.abs(next.x - x) < width / 3 && free(next)) return { ...next, anchor };
  }

  const mx = (left + right) / 2;
  const my = (top + bottom) / 2;
  const dx = center.x - width / 2 - mx;
  const dy = center.y - HEIGHT / 2 - my;
  const ratio = Math.max(1, Math.abs(dx) / (right - mx), Math.abs(dy) / (bottom - my));
  const slot = rect(mx + dx / ratio, my + dy / ratio);
  const step = HEIGHT + GAP;
  if (!anchors.length) {
    // Keep a shared bearing on one column, as close to its actual direction as space allows.
    const first = Math.round((slot.y - top) / step);
    const last = Math.floor((bottom - top) / step);
    for (let d = 0; d <= last + 1; d++) {
      for (const i of [first + d, first - d]) {
        if (i < 0 || i > last) continue;
        const row = rect(slot.x, dy > 0 ? bottom - (last - i) * step : top + i * step);
        if (free(row)) return row;
      }
    }
    if (fallback && bestCost < 10) return fallback;
  }
  for (let shift = 0; shift < Math.max(right - left, bottom - top) + step; shift += step) {
    for (const offset of [shift, -shift]) {
      const row = rect(slot.x, slot.y + offset);
      if (free(row)) return row;
      const column = rect(slot.x + offset, slot.y);
      if (free(column)) return column;
    }
  }
  for (let d = 0; d < bottom - top + GAP; d += GAP) {
    for (const x of [left, right]) {
      for (const y of [slot.y + d, slot.y - d]) {
        if (y < top - GAP || y > bottom + GAP) continue;
        const candidate = rect(x, y);
        if (free(candidate)) return candidate;
      }
    }
  }
  return fallback ?? slot;
}

function remainingStages(e: EnemyEntity): string {
  if (!e.bossCast) return '';
  const { stage } = e.bossCast;
  switch (e.skillType) {
    case 'poison_nova': return `余${4 - stage}跳`;
    case 'thunder_storm': return `余${3 - stage}雷`;
    case 'bahuang_cataclysm': return `余${3 - stage}段`;
    default: return '';
  }
}

export function warningLabels(state: GameState, camera: Camera) {
  const active = state.enemies.filter(e => !e.dying && e.telegraphTimer > 0);
  if (!active.length) return [];
  // At most 7.2 CSS px between the curve and its nearest sample at full scale.
  const edges: Point[] = [];
  active.sort((a, b) => (a.telegraphNumber ?? 0) - (b.telegraphNumber ?? 0));
  const zones = active.map(zoneOf);
  const anchors = zones.map(zone => {
    const candidates: Point[] = [];
    for (const [layer, points] of sampleBoundary(zone, 96).entries()) {
      for (const [i, p] of points.entries()) {
        const point = project(camera, p.x, p.y);
        if (point.x < camera.x - 8 || point.x > camera.x + camera.width + 8 ||
            point.y < camera.y - 8 || point.y > camera.y + camera.height + 8) continue;
        edges.push(point);
        if (!layer && i % 4 === 0) candidates.push(point);
      }
    }
    return candidates.sort((a, b) => a.y - b.y);
  });
  const teammates = state.allies?.filter(activeTeammate) ?? [];
  const bodies = [state.hero, state.kongming, ...active, ...teammates].map(entity => {
    const p = project(camera, entity.x, entity.y);
    const height = 90 * camera.scale;
    return { x: p.x - 26 * camera.scale, y: p.y - height, width: 52 * camera.scale, height: height + 7 };
  });
  if (teammates.length) bodies.push(...partyLabels(state, camera));
  const foot = project(camera, state.hero.x, state.hero.y);
  const occupied: Rect[] = [{ x: foot.x - 10, y: foot.y - 65 * camera.scale, width: 20, height: 75 * camera.scale }];
  const columns = new Map<number, Point & { width: number }>();
  const rows = active.map((e, i) => {
    const zone = zones[i];
    const center = zoneCenter(zone);
    const projected = project(camera, center.x, center.y);
    const dx = projected.x - (camera.x + camera.width / 2);
    const dy = projected.y - (camera.y + camera.height / 2);
    const offscreen = Math.abs(dx) > camera.width / 2 || Math.abs(dy) > camera.height / 2;
    const name = e.policy === 'cavalry_charger' ? '铁骑' : e.name.split('·').at(-1)!.replace(/丞相$/, '').slice(-3);
    const detail = remainingStages(e);
    const width = 74 + 14 * name.length + (detail ? 40 : 0) + (offscreen ? 55 : 0);
    const angle = Math.atan2(dy, dx);
    const bearing = (Math.round(angle / TAU * 16) + 16) % 16;
    const position = (offscreen && columns.get(bearing)) || { ...projected, width };
    if (offscreen) {
      position.width = Math.max(position.width, width);
      columns.set(bearing, position);
    }
    const pulse = e.skillType === 'poison_nova' && (e.bossCast?.stage ?? 1) > 1;
    return {
      id: e.id, castId: e.castId, number: e.telegraphNumber ?? i + 1, name, detail, zone, offscreen, position,
      angle, distance: Math.hypot(dx, dy) / camera.scale,
      seconds: remainingSeconds(e, state.timeScale), frozen: e.stunTimer > 0,
      progress: 1 - remainingSeconds(e, 1) / (e.telegraphMax + (pulse ? 0 : 0.3)),
    };
  });
  return rows.map(({ position, ...row }, i) => {
    const rect = labelPosition(camera, occupied, bodies, edges, row.offscreen ? [] : anchors[i], position, position.width);
    occupied.push(rect);
    // Keep a leader to the nearest boundary without putting an opaque badge over the arc.
    if (!row.offscreen && !rect.anchor) {
      let distance = Infinity;
      for (const point of anchors[i]) {
        const dx = point.x - clamp(point.x, rect.x, rect.x + rect.width);
        const dy = point.y - clamp(point.y, rect.y, rect.y + rect.height);
        if (dx * dx + dy * dy < distance) {
          rect.anchor = point;
          distance = dx * dx + dy * dy;
        }
      }
    }
    return { ...rect, ...row };
  });
}

type Label = ReturnType<typeof warningLabels>[number];

function drawLeader(ctx: CanvasRenderingContext2D, { anchor, x, y, width, height, number }: Label) {
  if (!anchor) return;
  const { x: ax, y: ay } = anchor;
  ctx.beginPath();
  ctx.moveTo(clamp(ax, x + 6, x + width - 6), clamp(ay, y + 6, y + height - 6));
  ctx.lineTo(ax, ay);
  ctx.strokeStyle = color(number);
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(ax, ay, 2, 0, TAU);
  ctx.fillStyle = color(number);
  ctx.fill();
}

function drawLabel(ctx: CanvasRenderingContext2D, label: Label) {
  const { x, y, width, height, number, name, angle, offscreen } = label;
  const ink = color(number);
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.roundRect(0, 0, width, height, 7);
  ctx.fillStyle = '#250e14f2';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = ink;
  ctx.stroke();
  ctx.beginPath();
  ctx.roundRect(3, 3, 21, 20, 5);
  ctx.fillStyle = ink;
  ctx.fill();
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#280c0a';
  ctx.fillText(String(number), 13.5, 13, 20);
  ctx.fillStyle = '#fff4e3';
  ctx.textAlign = 'left';
  ctx.fillText(name, 28, 13);
  if (label.detail) {
    ctx.fillStyle = '#ffd5bd';
    ctx.fillText(label.detail, 32 + 14 * name.length, 13);
  }
  if (offscreen) {
    ctx.save();
    ctx.translate(width - 89, 13);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(8, 0);
    ctx.lineTo(-7, -7);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-7, 7);
    ctx.closePath();
    ctx.fillStyle = ink;
    ctx.fill();
    ctx.restore();
    ctx.fillText(String(Math.round(label.distance)), width - 78, 13, 35);
  }
  ctx.textAlign = 'right';
  ctx.fillStyle = label.frozen ? '#9deaff' : '#ffe68d';
  ctx.fillText((Math.ceil(label.seconds * 10) / 10).toFixed(1) + '秒', width - 5, 13);
  ctx.fillStyle = ink;
  ctx.fillRect(7, height - 2, (width - 14) * label.progress, 2);
  ctx.restore();
}

export function drawWarningOverlay(ctx: CanvasRenderingContext2D, state: GameState, camera: Camera) {
  const labels = warningLabels(state, camera);
  if (!labels.length) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(camera.x, camera.y, camera.width, camera.height);
  ctx.clip();
  ctx.save();
  ctx.scale(camera.scale, camera.scale);
  ctx.translate(-camera.left, -camera.top);
  const paths = labels.map(label => warningPath(label.zone, HERO_PADDING));
  ctx.lineWidth = 5 / camera.scale;
  ctx.strokeStyle = '#51081de0';
  for (const path of paths) ctx.stroke(path);
  ctx.lineWidth = 3 / camera.scale;
  for (const [i, path] of paths.entries()) {
    ctx.strokeStyle = color(labels[i].number);
    ctx.stroke(path);
  }
  ctx.lineWidth = 1.6 / camera.scale;
  ctx.setLineDash([9 / camera.scale, 13 / camera.scale]);
  ctx.strokeStyle = '#fff3ae';
  for (const [i, path] of paths.entries()) {
    ctx.lineDashOffset = -labels[i].progress * 110 / camera.scale;
    ctx.stroke(path);
  }
  ctx.restore();
  for (const label of labels) drawLeader(ctx, label);
  for (const label of labels) drawLabel(ctx, label);
  ctx.restore();
}
