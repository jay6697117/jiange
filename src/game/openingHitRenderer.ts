import type { OpeningHit } from '../engine/opening';
import type { EnemyEntity, GameState } from '../engine/types';
import type { CharacterRenderer } from './characterRenderer';
import { activeTeammate } from './partyLabels';
import { project, type Camera } from './viewport';

const DURATION_MS = 800;
const INSET = 8;
const CARD_HEIGHT = 88;
const CARD_WIDTH = 174;
const GOLD = '#ffe394';
const INK = '#21160f';

type Point = { x: number; y: number };
type Body = Point & { halfWidth: number; height: number };

function coversTarget(body: Body, target: EnemyEntity): boolean {
  return body.y > target.y && body.y - body.height < target.y - target.radius &&
    Math.abs(target.x - body.x) < body.halfWidth + target.radius;
}

function visibleTarget(state: GameState, target: EnemyEntity, camera: Camera): boolean {
  const { x, y } = project(camera, target.x, target.y);
  const margin = target.radius * 2.4 * camera.scale + 8;
  if (x - margin < camera.x || x + margin > camera.x + camera.width ||
      y - Math.max(64, target.radius * 3.5 * camera.scale) < camera.y ||
      y + margin * 0.5 > camera.y + camera.height) return false;

  // The world uses Y order. A nearer body can hide the damaged sprite.
  return !state.enemies.some(other => other.id !== target.id && !other.dying &&
    coversTarget({ ...other, halfWidth: other.radius * 1.6, height: other.radius * 2.5 }, target)) &&
    !state.towers.some(tower => coversTarget({ ...tower, halfWidth: 40, height: 96 }, target)) &&
    !state.allies.some(ally => activeTeammate(ally) &&
      coversTarget({ ...ally, halfWidth: 23, height: 52 }, target)) &&
    (state.hero.dead || !coversTarget({ ...state.hero, halfWidth: 23, height: 53 }, target)) &&
    !coversTarget({ ...state.kongming, halfWidth: 34, height: 80 }, target);
}

function label(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number, y: number, size: number,
  color: string,
  maxWidth?: number,
): void {
  ctx.font = `800 ${size}px "Noto Sans SC", sans-serif`;
  ctx.fillStyle = color;
  if (ctx.textAlign === 'center') {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.strokeText(text, x, y, maxWidth);
  }
  ctx.fillText(text, x, y, maxWidth);
}

function cardAnchor(camera: Camera, hero: Point, width: number): Point {
  const x = hero.x >= camera.x + camera.width / 2
    ? camera.x + INSET
    : camera.x + camera.width - width - INSET;
  const y = hero.y >= camera.y + camera.height / 2
    ? camera.y + INSET
    : camera.y + camera.height - CARD_HEIGHT - INSET;
  return { x, y };
}

export class OpeningHitRenderer {
  private active: OpeningHit | null = null;
  private began = 0;
  private obscured = false;

  draw(ctx: CanvasRenderingContext2D, state: GameState, camera: Camera, characters: CharacterRenderer): void {
    const hit = state.opening?.firstHit ?? null;
    const now = performance.now();
    if (hit !== this.active) {
      this.active = hit;
      this.began = now;
      this.obscured = false;
    }
    const age = now - this.began;
    if (!hit || age >= DURATION_MS) {
      if (ctx.canvas.dataset.openingHitId) {
        delete ctx.canvas.dataset.openingHitId;
        delete ctx.canvas.dataset.openingHitMode;
        delete ctx.canvas.dataset.openingHitDamage;
      }
      return;
    }

    const { event } = hit;
    const target = state.enemies.find(enemy => enemy.id === event.targetId);
    this.obscured ||= !target || !visibleTarget(state, target, camera);

    ctx.save();
    ctx.beginPath();
    ctx.rect(camera.x, camera.y, camera.width, camera.height);
    ctx.clip();
    if (!this.obscured && target) {
      const screen = project(camera, target.x, target.y);
      const radius = target.radius * camera.scale + 6 + Math.min(7, age * 0.04);
      ctx.beginPath();
      ctx.ellipse(screen.x, screen.y + 3, radius, radius * 0.53, 0, 0, Math.PI * 2);
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.textAlign = 'center';
      const labelX = Math.min(camera.x + camera.width - 77, Math.max(camera.x + 77, screen.x));
      const labelY = screen.y - Math.max(44, target.radius * 2.4 * camera.scale);
      label(ctx, event.source.name, labelX, labelY, 14, GOLD);
      label(ctx, `${event.targetName} −${event.actualDamage}`, labelX, labelY - 17, 14, '#fff5df');
    } else {
      this.drawCloseup(ctx, state, camera, characters, hit, age);
    }
    ctx.restore();

    const { dataset } = ctx.canvas;
    const mode = this.obscured ? 'closeup' : 'world';
    if (dataset.openingHitId !== String(event.id) || dataset.openingHitMode !== mode) {
      dataset.openingHitId = String(event.id);
      dataset.openingHitMode = mode;
      dataset.openingHitDamage = String(event.actualDamage);
    }
  }

  private drawCloseup(
    ctx: CanvasRenderingContext2D, state: GameState, camera: Camera,
    characters: CharacterRenderer, hit: OpeningHit, age: number,
  ): void {
    const { event, target } = hit;
    const width = Math.min(CARD_WIDTH, camera.width - 2 * INSET);
    const hero = project(camera, state.hero.x, state.hero.y);
    const { x, y } = cardAnchor(camera, hero, width);
    ctx.translate(x, y);
    ctx.beginPath();
    ctx.roundRect(0, 0, width, CARD_HEIGHT, 8);
    const wash = ctx.createLinearGradient(0, 0, width, CARD_HEIGHT);
    wash.addColorStop(0, '#382820');
    wash.addColorStop(1, '#191e1a');
    ctx.fillStyle = wash;
    ctx.fill();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.clip();

    const targetFacing = Math.cos(target.facing);
    const spriteScale = Math.min(1.3, 21 / target.radius);
    const recoil = Math.max(0, 1 - age / 160) * 6;
    const spriteX = 39 + (targetFacing < 0 ? 1 : -1) * recoil;
    ctx.save();
    ctx.translate(spriteX, 63);
    ctx.scale(spriteScale, spriteScale);
    // Replay the hit pose of the exact enemy. The card draws its own damage bar.
    characters.drawEnemy(ctx, {
      ...target, x: 0, y: 0, hitFlash: age < 48 ? 1 : 0,
      hp: target.maxHp,
    }, event.elapsed);
    ctx.restore();

    if (age < 220) {
      ctx.strokeStyle = GOLD;
      ctx.globalAlpha = 1 - age / 260;
      ctx.lineWidth = 2;
      for (let i = 0; i < 5; i++) {
        const angle = i * Math.PI * 2 / 5 - Math.PI / 4;
        const length = 15 + age * 0.09;
        ctx.beginPath();
        ctx.moveTo(spriteX + Math.cos(angle) * length, 47 + Math.sin(angle) * length);
        ctx.lineTo(spriteX + Math.cos(angle) * (length + 8), 47 + Math.sin(angle) * (length + 8));
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    const textX = 74;
    const labelWidth = width - textX - 9;
    ctx.textAlign = 'left';
    label(ctx, event.source.name, textX, 23, 14, GOLD, labelWidth);
    label(ctx, event.targetName, textX, 43, 13, '#fff5df', labelWidth);
    label(ctx, `−${event.actualDamage}`, textX, 66, 19, '#ff9a71', labelWidth);
    ctx.fillStyle = '#130e0b';
    ctx.fillRect(textX, 73, labelWidth, 5);
    ctx.fillStyle = '#ff9a71';
    ctx.fillRect(textX, 73, labelWidth * event.hpBefore / target.maxHp, 5);
    ctx.fillStyle = '#a7de91';
    ctx.fillRect(textX, 73, labelWidth * event.hpAfter / target.maxHp, 5);
  }
}
