import type { GameState } from '../engine/types';

export function drawMysticHealLinks(ctx: CanvasRenderingContext2D, state: GameState, scale: number): void {
  for (const target of state.enemies) {
    const link = target.mysticHealing?.firstLink;
    if (!link || link.expiresAt - state.elapsed <= 1e-9 || target.dying) continue;

    ctx.save();
    ctx.globalAlpha = Math.min(1, (link.expiresAt - state.elapsed) / 0.2);
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (link.sourceId === target.id) {
      ctx.ellipse(target.x, target.y - 10, target.radius + 6, target.radius * 0.73, 0, 0, Math.PI * 2);
    } else {
      const source = state.enemies.find(enemy => enemy.id === link.sourceId) ?? link;
      const fromY = source.y - 12;
      const toY = target.y - 12;
      ctx.moveTo(source.x, fromY);
      ctx.quadraticCurveTo((source.x + target.x) / 2, (fromY + toY) / 2 - 20, target.x, toY);
    }
    ctx.strokeStyle = '#14352F';
    ctx.lineWidth = 4 / scale;
    ctx.stroke();
    ctx.strokeStyle = '#A7F3D0';
    ctx.lineWidth = 2 / scale;
    ctx.stroke();
    ctx.restore();
  }
}
