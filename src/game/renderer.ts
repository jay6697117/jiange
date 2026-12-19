import { WORLD_HEIGHT, WORLD_WIDTH } from '../engine/data';
import { GameState } from '../engine/types';
import { CharacterRenderer } from './characterRenderer';
import { drawMysticHealLinks } from './mysticHealingRenderer';
import { OpeningHitRenderer } from './openingHitRenderer';
import { drawPartyLabels } from './partyLabels';
import { TerrainRenderer } from './terrainRenderer';
import { VfxRenderer } from './vfxRenderer';
import { getCamera } from './viewport';

export class DioramaRenderer {
  private terrain = new TerrainRenderer();
  private characters = new CharacterRenderer();
  private vfx = new VfxRenderer();
  private openingHit = new OpeningHitRenderer();

  render(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    viewW: number,
    viewH: number,
    camera = getCamera(state, viewW, viewH),
  ): void {
    const terrainCanvas = this.terrain.ensureTerrainCache();
    const { left: camLeft, top: camTop, scale } = camera;
    const worldW = viewW / scale;
    const worldH = viewH / scale;

    ctx.save();
    ctx.fillStyle = '#24160F';
    ctx.fillRect(0, 0, viewW, viewH);
    ctx.scale(scale, scale);
    ctx.translate(-camLeft, -camTop);

    // 1. Pre-baked Hand-Painted 2.5D Diorama Terrain (viewport-clipped blit for 60fps speed)
    const sx = Math.max(0, Math.floor(camLeft));
    const sy = Math.max(0, Math.floor(camTop));
    const sw = Math.min(WORLD_WIDTH - sx, Math.ceil(worldW) + 2);
    const sh = Math.min(WORLD_HEIGHT - sy, Math.ceil(worldH) + 2);
    if (sw > 0 && sh > 0) {
      ctx.drawImage(terrainCanvas, sx, sy, sw, sh, sx, sy, sw, sh);
    }

    // 2. Live 60fps World Props (Water ripples, rotating Bagua & Astrolabe, flickering lanterns, fluttering flags, smoke)
    this.terrain.renderDynamicWorldLayer(ctx, state, camLeft, camTop, worldW, worldH);

    // 3. Animated Ground Hazards (Burning Fire Oil, Rotating Bagua Array, Toxic Pools)
    this.vfx.drawHazards(ctx, state);

    // 4. Boss / Elite Danger Telegraphs
    this.vfx.drawTelegraphs(ctx, state);

    const lockedEnemy = !state.hero.dead && state.hero.attackTargetId
      ? state.enemies.find((enemy) => enemy.id === state.hero.attackTargetId && !enemy.dying && enemy.hp > 0)
      : undefined;
    if (lockedEnemy) {
      const radius = lockedEnemy.radius + 9;
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(lockedEnemy.x, lockedEnemy.y, radius, radius * 0.57, 0, 0, Math.PI * 2);
      ctx.strokeStyle = '#261B12';
      ctx.lineWidth = 7 / scale;
      ctx.stroke();
      ctx.strokeStyle = '#FFE079';
      ctx.lineWidth = 3 / scale;
      ctx.stroke();
      ctx.restore();
    } else if (state.hero.targetX !== null && state.hero.targetY !== null && !state.hero.dead) {
      ctx.save();
      const pulse = 13 + Math.sin(state.elapsed * 12) * 4;
      ctx.strokeStyle = '#FDE047';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(state.hero.targetX, state.hero.targetY, pulse, pulse * 0.7, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(253, 224, 71, 0.22)';
      ctx.fill();
      ctx.restore();
    }

    // 6. Y-Sorted Volumetric 2.5D Entities (Towers, NPCs, Kongming, Summons, Enemies, Hero)
    type DrawItem = { y: number; draw: () => void };
    const drawList: DrawItem[] = [];
    const pad = 160;

    for (const t of state.towers) {
      if (t.x < camLeft - pad || t.x > camLeft + worldW + pad || t.y < camTop - pad || t.y > camTop + worldH + pad) continue;
      drawList.push({ y: t.y, draw: () => this.characters.drawTower(ctx, t, state) });
    }
    for (const npc of state.npcs) {
      if (npc.x < camLeft - pad || npc.x > camLeft + worldW + pad || npc.y < camTop - pad || npc.y > camTop + worldH + pad) continue;
      drawList.push({ y: npc.y, draw: () => this.characters.drawNpc(ctx, npc, state) });
    }
    drawList.push({ y: state.kongming.y, draw: () => this.characters.drawKongming(ctx, state) });

    const inParty = state.allies.some(ally => ally.kind === 'teammate');
    for (const ally of state.allies) {
      if (ally.x < camLeft - pad || ally.x > camLeft + worldW + pad || ally.y < camTop - pad || ally.y > camTop + worldH + pad) continue;
      const overlapsHero = ally.kind === 'teammate' && !state.hero.dead &&
        Math.abs(ally.x - state.hero.x) < 55 && Math.abs(ally.y - state.hero.y) < 80;
      drawList.push({ y: overlapsHero ? Math.min(state.hero.y, ally.y) : ally.y, draw: () => this.characters.drawAlly(ctx, ally, state.elapsed) });
    }
    for (const enemy of state.enemies) {
      if (
        enemy.x < camLeft - pad ||
        enemy.x > camLeft + worldW + pad ||
        enemy.y < camTop - pad ||
        enemy.y > camTop + worldH + pad
      ) {
        continue;
      }
      drawList.push({ y: enemy.y, draw: () => this.characters.drawEnemy(ctx, enemy, state.elapsed, scale) });
    }
    if (!state.hero.dead) {
      drawList.push({ y: state.hero.y, draw: () => this.characters.drawHero(ctx, state.hero, state.elapsed, inParty) });
    }

    drawList.sort((a, b) => a.y - b.y);
    for (const item of drawList) item.draw();

    drawMysticHealLinks(ctx, state, scale);

    // 7. Projectiles with Luminous Motion Trails
    this.vfx.drawProjectiles(ctx, state);

    // 8. Pooled Additive-Glow Particles (Slash Ribbons, Shockwaves, Sparks, Embers)
    this.vfx.drawParticles(ctx, state);

    // 9. Elastic Comic Floating Damage Numbers & Crit Starbursts
    this.vfx.drawFloatingTexts(ctx, state);

    ctx.restore();

    // 10. Screen-Space Ambient Atmosphere (Drifting Petals, Vignette, Heartbeat, Assassin Alert)
    this.vfx.drawScreenAtmosphere(ctx, state, viewW, viewH, camLeft, camTop, scale);
    if (inParty) drawPartyLabels(ctx, state, camera);
    this.openingHit.draw(ctx, state, camera, this.characters);
    this.vfx.drawWarningOverlay(ctx, state, camera);
  }
}
