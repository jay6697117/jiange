import type { AllySummon, GameState, HeroId, Teammate } from '../engine/types';
import { project, type Camera } from './viewport';

type Role = 'self' | Teammate['role'];
type Point = { x: number; y: number };
type Rect = Point & { width: number; height: number };
type Label = Rect & { role: Role; name: string; health: number; anchor: Point };

const badges = {
  self: { text: '我', color: '#FFDF88' },
  guard: { text: '守', color: '#89E3FF' },
  vanguard: { text: '锋', color: '#FFBD8A' },
  support: { text: '援', color: '#9DF5C8' },
};

export function activeTeammate(ally: AllySummon): ally is AllySummon & { teammate: Teammate } {
  return ally.kind === 'teammate' && !!ally.teammate && ally.hp > 0 && ally.teammate.respawnTimer <= 0;
}

function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width + 2 && a.x + a.width + 2 > b.x &&
    a.y < b.y + b.height + 2 && a.y + a.height + 2 > b.y;
}

export function partyLabels(state: GameState, camera: Camera): Label[] {
  const { hero, kongming } = state;
  const { scale } = camera;
  const blocked: Rect[] = [];
  const labels: Label[] = [];
  const members: { point: Point; name: string; role: Role; health: number }[] = [];
  function reserve(unit: Point, width: number, height: number) {
    const point = project(camera, unit.x, unit.y);
    blocked.push({ x: point.x - width * scale / 2, y: point.y - height * scale, width: width * scale, height: (height + 16) * scale });
    return point;
  }
  function member(unit: Point & { name: string }, id: HeroId, role: Role, health: number) {
    const point = reserve(unit, role === 'self' ? 56 : 46, role === 'self' ? 66 : 55);
    if (point.x < camera.x || point.x > camera.x + camera.width || point.y < camera.y || point.y > camera.y + camera.height) return;
    const name = id === 'zhaoyun' ? '赵云' : unit.name;
    members.push({ point, name, role, health });
  }
  if (!hero.dead) member(hero, hero.id, 'self', hero.hp / hero.derived.maxHp);
  for (const ally of state.allies) {
    if (!activeTeammate(ally)) continue;
    member(ally, ally.teammate.heroId, ally.teammate.role, ally.hp / ally.maxHp);
  }
  reserve(kongming, 88, 100);
  for (const enemy of state.enemies) if (enemy.isBoss && !enemy.dying && !enemy.isWild) reserve(enemy, 65, 105);

  const towers = state.towers.filter(t => t.hp > 0).map(t => {
    const point = project(camera, t.x, t.y);
    return { x: point.x - 35 * scale, y: point.y - 130 * scale, width: 70 * scale, height: 146 * scale };
  });

  const compact = scale < .55;
  const height = scale < .35 ? 16 : compact ? 18 : 21;
  for (const { point, name, role, health } of members) {
    const self = role === 'self';
    const head = Math.max(camera.y + 1, point.y - (self ? 70 : 60) * scale);
    const side = role === 'guard' ? -1 : 1;
    const full = self && !compact ? 86 : compact ? 44 : 53;
    for (const width of [full, height]) {
      const dx = (self ? 34 : 29) * scale + width / 2 + 3;
      const options = [[point.x, head - height - 3]];
      for (const offset of [18, 40]) {
        const y = Math.max(camera.y + 1, head + offset * scale - height / 2);
        options.push([point.x + side * dx, y], [point.x - side * dx, y]);
      }
      options.push([point.x, point.y + 27 * scale + 3]);
      if (width === height) {
        for (const shift of [0, -height - 3, height + 3]) {
          const y = head - height - 3 + shift;
          options.push([point.x, y], [point.x + dx, y], [point.x - dx, y]);
        }
      }
      const fits = options.map(([x, y]) => ({ x: Math.round(x - width / 2), y: Math.round(y), width, height }))
        .filter(r => r.x >= camera.x + 1 && r.x + width < camera.x + camera.width &&
          r.y >= camera.y + 1 && r.y + height < camera.y + camera.height && !blocked.some(b => overlaps(r, b)));
      const rect = fits.find(r => !towers.some(t => overlaps(r, t))) ?? (width === height ? fits[0] : undefined);
      if (!rect) continue;
      const text = width === height ? '' : self && !compact ? `${name} Lv.${hero.level}` : name;
      labels.push({ ...rect, name: text, role, health, anchor: { x: point.x, y: head } });
      blocked.push(rect);
      break;
    }
  }
  return labels;
}

export function drawPartyLabels(ctx: CanvasRenderingContext2D, state: GameState, camera: Camera) {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const { x, y, width, height, role, name, health, anchor } of partyLabels(state, camera)) {
    const { color, text } = badges[role];
    const chip = height - 4;
    const left = Math.max(x, Math.min(x + width, anchor.x));
    if (left !== anchor.x) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(left, y + height / 2);
      ctx.lineTo(anchor.x, anchor.y);
      ctx.stroke();
    }
    ctx.fillStyle = role === 'self' ? '#2F1F11' : '#102635';
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x + .5, y + .5, width - 1, height - 1, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x + 1, y + 1, name ? chip : width - 2, chip - 2, 3);
    ctx.fill();
    ctx.fillStyle = '#10202C';
    ctx.font = '900 11px "Noto Sans SC", sans-serif';
    ctx.fillText(text, name ? x + 1 + chip / 2 : x + width / 2, y + chip / 2 + 1);
    if (name) {
      ctx.fillStyle = '#fff9df';
      ctx.font = `800 ${height <= 18 ? 11 : 12}px "Noto Sans SC", sans-serif`;
      ctx.fillText(name, x + (width + chip) / 2, y + chip / 2 + 1, width - chip - 4);
    }
    ctx.fillStyle = health < .25 ? '#FF7857' : role === 'self' ? '#42EA8C' : '#52CEFF';
    ctx.fillRect(x + 2, y + height - 4, (width - 4) * Math.min(1, health), 2.5);
  }
  ctx.restore();
}
