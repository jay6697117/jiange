import { drawWarningGround, drawWarningOverlay, warningPath } from './warningOverlay';
import type { Camera } from './viewport';
import type { GameState, Particle } from '../engine/types';

const INK = '#24140D';
const TAU = Math.PI * 2;

function drawDangerImpact(
  ctx: CanvasRenderingContext2D, { zone, skillType }: NonNullable<Particle['dangerImpact']>, progress: number,
) {
  const { x, y, radius } = zone;
  const blast = warningPath(zone, 0);
  ctx.clip(blast);
  ctx.fillStyle = skillType === 'poison_nova' ? '#b634ba55' : '#ff63202b';
  ctx.fill(blast);
  ctx.lineWidth = 13;
  ctx.strokeStyle = '#ffb261b3';
  ctx.stroke(blast);
  ctx.translate(x, y);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.strokeStyle = '#fff1ae';
  ctx.lineWidth = 5;

  if (zone.kind === 'capsule') {
    const dx = x - zone.fromX;
    const dy = y - zone.fromY;
    ctx.rotate(Math.atan2(dy, dx));
    const length = Math.hypot(dx, dy);
    for (let i = -2; i <= 2; i++) {
      ctx.moveTo(-length - radius * .5 + length * progress, i * 22);
      ctx.lineTo(radius * (.86 - .16 * Math.abs(i)), i * 22);
    }
  } else if (skillType === 'whirlwind') {
    ctx.rotate(progress * Math.PI);
    for (let i = 0; i < 3; i++) {
      ctx.moveTo(0, -radius * .92);
      ctx.bezierCurveTo(radius * .86, -radius * .85, radius, radius * .25, 0, radius * .22);
      ctx.rotate(TAU / 3);
    }
  } else if (skillType === 'thunder_storm') {
    ctx.strokeStyle = '#a5ceff';
    ctx.lineWidth = 8;
    for (let i = -1; i <= 1; i++) {
      ctx.moveTo(i * 90 + 30, -radius);
      ctx.lineTo(i * 82 - 18, -18);
      ctx.lineTo(i * 82 + 20, -30);
      ctx.lineTo(i * 78 - 24, radius * (.6 + progress));
    }
  } else if (skillType === 'poison_nova') {
    ctx.strokeStyle = '#f59cff';
    for (let i = 0; i < 17; i++) {
      const distance = radius * (.27 + (i % 4) * .18);
      const r = 4 + (7 + i % 5) * progress;
      const offset = i * 2.4;
      const cx = distance * Math.cos(offset);
      const cy = distance * Math.sin(offset) - progress * 20;
      ctx.moveTo(cx + r, cy);
      ctx.arc(cx, cy, r, 0, TAU);
    }
  } else if (skillType === 'meteor_silence') {
    ctx.strokeStyle = '#ff9ea5';
    ctx.arc(0, 0, radius * .45, 0, TAU);
    ctx.moveTo(-radius * .33, -radius * .33);
    ctx.lineTo(radius * .33, radius * .33);
    for (const side of [-1, 1]) {
      ctx.moveTo(side * 105 - 26, -radius);
      ctx.lineTo(side * 105 + 26, radius * (.5 + progress));
    }
  } else {
    const spokes = skillType === 'bahuang_cataclysm' ? 8 : 12;
    const inner = zone.kind === 'ring' ? zone.innerRadius : radius * .3;
    const start = inner + (radius - inner) * progress * .75;
    for (let i = 0; i < spokes; i++) {
      ctx.moveTo(start, 0);
      ctx.lineTo(radius, 0);
      ctx.rotate(TAU / spokes);
    }
  }
  ctx.stroke();
}

export class VfxRenderer {
  private vignetteCache: HTMLCanvasElement | null = null;
  private vigW = 0;
  private vigH = 0;

  private getVignette(w: number, h: number): HTMLCanvasElement {
    if (this.vignetteCache && this.vigW === w && this.vigH === h) return this.vignetteCache;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const gctx = c.getContext('2d')!;
    const vig = gctx.createRadialGradient(
      w * 0.5,
      h * 0.5,
      Math.min(w, h) * 0.38,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.72,
    );
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(1, 'rgba(24, 14, 8, 0.28)');
    gctx.fillStyle = vig;
    gctx.fillRect(0, 0, w, h);
    this.vignetteCache = c;
    this.vigW = w;
    this.vigH = h;
    return c;
  }
  /**
   * Multi-layered animated Ground Hazards (Fire Oil flames, Bagua Trigram Array, Toxic Pool, Thunder Scar)
   */
  drawHazards(ctx: CanvasRenderingContext2D, state: GameState): void {
    const t = state.elapsed;
    for (const hz of state.hazards) {
      const fade = Math.min(1, hz.ttl / 0.6);
      ctx.save();
      ctx.translate(hz.x, hz.y);

      if (hz.kind === 'fire_oil') {
        // Scorched oil pool base + glowing magma edge
        ctx.globalAlpha = fade * 0.55;
        const oilGrad = ctx.createRadialGradient(0, 0, hz.radius * 0.12, 0, 0, hz.radius);
        oilGrad.addColorStop(0, '#FEF08A');
        oilGrad.addColorStop(0.45, '#EA580C');
        oilGrad.addColorStop(0.85, '#7C2D12');
        oilGrad.addColorStop(1, 'rgba(67, 20, 7, 0)');
        ctx.fillStyle = oilGrad;
        ctx.beginPath();
        ctx.ellipse(0, 0, hz.radius, hz.radius * 0.8, 0, 0, Math.PI * 2);
        ctx.fill();

        // Additive flickering flame tongues across the burning oil!
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = fade * 0.88;
        const count = Math.max(7, Math.floor(hz.radius / 14));
        for (let i = 0; i < count; i++) {
          const a = (Math.PI * 2 * i) / count + Math.sin(t * 2 + i) * 0.25;
          const dist = ((i * 37) % 100) / 100 * hz.radius * 0.76;
          const fx = Math.cos(a) * dist;
          const fy = Math.sin(a) * dist * 0.78;
          const fh = 16 + Math.sin(t * 14 + i * 2.1) * 8;
          const fw = 9 + Math.cos(t * 11 + i) * 2;

          ctx.fillStyle = '#F97316';
          ctx.beginPath();
          ctx.moveTo(fx - fw, fy);
          ctx.quadraticCurveTo(fx - fw * 0.4, fy - fh * 0.7, fx + Math.sin(t * 16 + i) * 4, fy - fh);
          ctx.quadraticCurveTo(fx + fw * 0.4, fy - fh * 0.7, fx + fw, fy);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = '#FEF08A';
          ctx.beginPath();
          ctx.moveTo(fx - fw * 0.45, fy);
          ctx.quadraticCurveTo(fx, fy - fh * 0.65, fx + fw * 0.45, fy);
          ctx.closePath();
          ctx.fill();
        }
      } else if (hz.kind === 'bagua_field') {
        // Luminous jade-gold rotating Bagua tactical formation!
        ctx.scale(1, 0.82);
        ctx.globalAlpha = fade * 0.34;
        const g = ctx.createRadialGradient(0, 0, 10, 0, 0, hz.radius);
        g.addColorStop(0, '#A7F3D0');
        g.addColorStop(0.7, '#059669');
        g.addColorStop(1, 'rgba(5, 150, 105, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, hz.radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = fade * 0.9;
        ctx.rotate(t * 1.15);
        ctx.strokeStyle = '#6EE7B7';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(0, 0, hz.radius, 0, Math.PI * 2);
        ctx.stroke();

        // Inner octagon & trigrams
        ctx.strokeStyle = '#FDE047';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = (Math.PI / 4) * i;
          const px = Math.cos(a) * hz.radius * 0.74;
          const py = Math.sin(a) * hz.radius * 0.74;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();

        for (let i = 0; i < 8; i++) {
          ctx.save();
          ctx.rotate((Math.PI / 4) * i);
          ctx.fillStyle = '#FEF08A';
          ctx.fillRect(-10, -hz.radius * 0.9, 20, 3);
          ctx.fillRect(-10, -hz.radius * 0.83, 8, 3);
          ctx.fillRect(2, -hz.radius * 0.83, 8, 3);
          ctx.restore();
        }
      } else {
        // Poison pool / thunder scar / slash ring
        ctx.globalAlpha = fade * 0.48;
        const radGrad = ctx.createRadialGradient(0, 0, 4, 0, 0, hz.radius);
        radGrad.addColorStop(0, hz.color);
        radGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = radGrad;
        ctx.beginPath();
        ctx.ellipse(0, 0, hz.radius, hz.radius * 0.82, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = fade * 0.85;
        ctx.strokeStyle = hz.color;
        ctx.lineWidth = 3.5;
        ctx.setLineDash([12, 8]);
        ctx.beginPath();
        ctx.ellipse(0, 0, hz.radius, hz.radius * 0.82, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  drawTelegraphs(ctx: CanvasRenderingContext2D, state: GameState): void {
    // Keep the blast under character silhouettes and any newly locked danger.
    for (const p of state.particles) {
      if (!p.active || !p.dangerImpact) continue;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = p.alpha;
      drawDangerImpact(ctx, p.dangerImpact, 1 - p.life / p.maxLife);
      ctx.restore();
    }
    for (const e of state.enemies) {
      if (!e.dying && e.telegraphTimer > 0) drawWarningGround(ctx, e);
    }
  }

  drawWarningOverlay(ctx: CanvasRenderingContext2D, state: GameState, camera: Camera): void {
    drawWarningOverlay(ctx, state, camera);
  }

  /**
   * Commercial-Grade Projectiles with Luminous Motion Trails & Elemental Geometry
   */
  drawProjectiles(ctx: CanvasRenderingContext2D, state: GameState): void {
    const t = state.elapsed;
    for (const p of state.projectiles) {
      const ang = Math.atan2(p.vy, p.vx);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(ang);

      if (p.kind === 'frost_wave') {
        // Luminous Ice-Dragon Crescent Slash Wave!
        ctx.globalCompositeOperation = 'lighter';
        const aura = ctx.createRadialGradient(0, 0, 4, 0, 0, 44);
        aura.addColorStop(0, 'rgba(186, 230, 253, 0.7)');
        aura.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(0, 0, 44, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#38BDF8';
        ctx.beginPath();
        ctx.arc(0, 0, 34, -1.05, 1.05);
        ctx.quadraticCurveTo(8, 0, Math.cos(-1.05) * 34, Math.sin(-1.05) * 34);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#F0F9FF';
        ctx.beginPath();
        ctx.arc(3, 0, 26, -0.85, 0.85);
        ctx.quadraticCurveTo(10, 0, 3 + Math.cos(-0.85) * 26, Math.sin(-0.85) * 26);
        ctx.closePath();
        ctx.fill();
      } else if (p.kind === 'arrow') {
        // Glowing speed streak behind arrow
        const trail = ctx.createLinearGradient(-34, 0, 10, 0);
        trail.addColorStop(0, 'rgba(255, 240, 180, 0)');
        trail.addColorStop(1, p.fromPlayer ? 'rgba(253, 224, 71, 0.72)' : 'rgba(248, 113, 113, 0.65)');
        ctx.strokeStyle = trail;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(-34, 0);
        ctx.lineTo(10, 0);
        ctx.stroke();

        // Wooden shaft + feathered fletching + steel broadhead
        ctx.strokeStyle = INK;
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.moveTo(-14, 0);
        ctx.lineTo(12, 0);
        ctx.stroke();
        ctx.strokeStyle = '#E5C697';
        ctx.lineWidth = 2.4;
        ctx.stroke();

        // Fletching feathers
        ctx.fillStyle = p.fromPlayer ? '#FDE047' : '#EF4444';
        ctx.beginPath();
        ctx.moveTo(-16, -5);
        ctx.lineTo(-9, 0);
        ctx.lineTo(-16, 5);
        ctx.lineTo(-12, 0);
        ctx.closePath();
        ctx.fill();

        // Gleaming arrowhead
        ctx.fillStyle = '#F8FAFC';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(16, 0);
        ctx.lineTo(7, -5);
        ctx.lineTo(9, 0);
        ctx.lineTo(7, 5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (p.kind === 'bagua_bolt') {
        // Spinning Emerald-Gold Bagua Energy Talisman Orb
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 22);
        g.addColorStop(0, '#FFFFFF');
        g.addColorStop(0.35, '#34D399');
        g.addColorStop(1, 'rgba(16, 185, 129, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, 22, 0, Math.PI * 2);
        ctx.fill();

        // Comet tail
        const tail = ctx.createLinearGradient(-34, 0, 0, 0);
        tail.addColorStop(0, 'rgba(52, 211, 153, 0)');
        tail.addColorStop(1, 'rgba(110, 231, 183, 0.85)');
        ctx.fillStyle = tail;
        ctx.beginPath();
        ctx.moveTo(-34, 0);
        ctx.lineTo(0, -7);
        ctx.lineTo(0, 7);
        ctx.closePath();
        ctx.fill();

        ctx.rotate(t * 14);
        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 2.2;
        ctx.strokeRect(-7, -7, 14, 14);
      } else {
        // Fire Orb / Boulder / Lightning Orb with blazing comet ribbon
        ctx.globalCompositeOperation = 'lighter';
        const tail = ctx.createLinearGradient(-32, 0, 4, 0);
        tail.addColorStop(0, 'rgba(255, 180, 50, 0)');
        tail.addColorStop(1, p.color);
        ctx.fillStyle = tail;
        ctx.beginPath();
        ctx.moveTo(-32, 0);
        ctx.lineTo(4, -9);
        ctx.lineTo(4, 9);
        ctx.closePath();
        ctx.fill();

        const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 18);
        glow.addColorStop(0, '#FFFFFF');
        glow.addColorStop(0.45, p.color);
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, 18, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  /**
   * Pooled Additive-Glow Particles:
   * - Tapered Weapon Slash Arcs (outer colored ribbon + white-hot core)
   * - Expanding Double Shockwave Rings
   * - Directional Velocity-Stretched Impact Sparks
   * - Glowing Floating Embers / Energy Orbs
   */
  drawParticles(ctx: CanvasRenderingContext2D, state: GameState): void {
    ctx.save();
    for (let i = 0; i < state.particles.length; i++) {
      const p = state.particles[i];
      if (!p.active || p.dangerImpact) continue;
      const progress = 1 - p.life / p.maxLife;
      const a = Math.max(0, Math.min(1, p.alpha));

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = a;

      if (p.shape === 'ring') {
        // Expanding glowing shockwave + inner secondary ripple
        const rx = Math.max(4, p.size * (0.2 + progress * 0.95));
        const ry = rx * 0.8;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.5, 9 * (1 - progress));
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = '#FFFFFF';
        ctx.globalAlpha = a * 0.7;
        ctx.lineWidth = Math.max(1, 3.5 * (1 - progress));
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, rx * 0.92, ry * 0.92, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.shape === 'slash') {
        // High-impact Curved Anime/Clash Crescent Blade Smear Ribbon!
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        const radius = p.size * (0.85 + progress * 0.28);
        const sweep = 1.25 * (1 - progress * 0.2);

        // Outer colored bloom ribbon
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(0, 0, radius, -sweep, sweep);
        ctx.arc(-radius * 0.24, 0, radius * 0.88, sweep, -sweep, true);
        ctx.closePath();
        ctx.fill();

        // White-hot inner crescent edge
        ctx.fillStyle = '#FFFDF0';
        ctx.globalAlpha = a * 0.92;
        ctx.beginPath();
        ctx.arc(0, 0, radius * 0.98, -sweep * 0.8, sweep * 0.8);
        ctx.arc(-radius * 0.12, 0, radius * 0.9, sweep * 0.8, -sweep * 0.8, true);
        ctx.closePath();
        ctx.fill();
      } else if (p.shape === 'spark') {
        // Velocity-stretched glowing diamond spark needle!
        const ang = Math.atan2(p.vy, p.vx);
        const len = Math.max(6, Math.hypot(p.vx, p.vy) * 0.065 + p.size * 1.4);
        const w = Math.max(1.8, p.size * 0.45 * a);
        ctx.translate(p.x, p.y);
        ctx.rotate(ang);

        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(len, 0);
        ctx.lineTo(0, -w);
        ctx.lineTo(-len * 0.6, 0);
        ctx.lineTo(0, w);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.moveTo(len * 0.7, 0);
        ctx.lineTo(0, -w * 0.45);
        ctx.lineTo(-len * 0.3, 0);
        ctx.lineTo(0, w * 0.45);
        ctx.closePath();
        ctx.fill();
      } else {
        // Soft glowing energy mote / ember orb
        const r = Math.max(2, p.size * (0.4 + a * 0.8));
        const g = ctx.createRadialGradient(p.x, p.y, 0.5, p.x, p.y, r * 1.7);
        g.addColorStop(0, '#FFFFFF');
        g.addColorStop(0.4, p.color);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 1.7, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
    ctx.restore();
  }

  /**
   * Elastic Pop-In Comic Damage Numbers with Golden Crit Starburst Backdrop
   */
  drawFloatingTexts(ctx: CanvasRenderingContext2D, state: GameState): void {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let i = 0; i < state.floatingTexts.length; i++) {
      const ft = state.floatingTexts[i];
      if (!ft.active) continue;
      const age = ft.maxLife - ft.life;
      // Elastic pop-in scale in first 0.14s
      const pop = age < 0.14 ? 0.65 + Math.sin((age / 0.14) * Math.PI * 0.75) * 0.65 : 1.0;
      const alpha = Math.min(1, ft.life / (ft.maxLife * 0.38));

      ctx.save();
      ctx.translate(ft.x, ft.y);
      ctx.scale(pop, pop);
      ctx.globalAlpha = alpha;

      // Golden comic impact starburst behind critical hits!
      if (ft.isCrit) {
        ctx.fillStyle = 'rgba(239, 68, 68, 0.85)';
        ctx.strokeStyle = '#FDE047';
        ctx.lineWidth = 2;
        ctx.beginPath();
        const spikes = 10;
        for (let k = 0; k < spikes * 2; k++) {
          const rad = k % 2 === 0 ? 28 : 15;
          const a = (Math.PI * k) / spikes;
          const sx = Math.cos(a) * rad * 1.35;
          const sy = Math.sin(a) * rad * 0.78;
          if (k === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      const px = Math.round((ft.isCrit ? 22 : 15) * ft.scale);
      ctx.font = `900 ${px}px "Lilita One", "Noto Sans SC", sans-serif`;
      ctx.strokeStyle = INK;
      ctx.lineWidth = ft.isCrit ? 5 : 3.5;
      ctx.lineJoin = 'round';
      ctx.strokeText(ft.text, 0, 0);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  /**
   * Screen-Space Ambient Atmosphere & Cinematic Polish:
   * - Drifting Shu mountain peach-blossom petals & golden dust motes
   * - Subtle golden-hour atmospheric edge vignette
   * - Low-HP heartbeat pulse & offscreen assassin tactical alert pointer
   */
  drawScreenAtmosphere(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    viewW: number,
    viewH: number,
    camLeft: number,
    camTop: number,
    scale = 1,
  ): void {
    const t = state.elapsed;

    // 1. Drifting Shu Mountain Petals & Sunlit Dust Motes (24 lightweight ambient particles)
    ctx.save();
    for (let i = 0; i < 24; i++) {
      const seed = i * 91.7;
      const speedX = 18 + (i % 5) * 6;
      const speedY = 12 + (i % 4) * 5;
      const px = ((seed * 17 + t * speedX - camLeft * 0.35) % (viewW + 80) + (viewW + 80)) % (viewW + 80) - 40;
      const py = ((seed * 29 + t * speedY - camTop * 0.35) % (viewH + 80) + (viewH + 80)) % (viewH + 80) - 40;

      if (i % 3 === 0) {
        // Soft sakura/peach blossom petal tumbling gently
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(t * 1.4 + seed);
        ctx.fillStyle = 'rgba(255, 224, 232, 0.62)';
        ctx.beginPath();
        ctx.ellipse(0, 0, 4.5, 2.4, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        // Warm golden sunlit dust mote
        const twinkle = 0.22 + Math.sin(t * 3 + seed) * 0.16;
        ctx.fillStyle = `rgba(255, 245, 195, ${twinkle.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(px, py, 1.8 + (i % 3) * 0.7, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // 2. Subtle warm tabletop depth vignette around viewport perimeter (cached offscreen!)
    ctx.drawImage(this.getVignette(viewW, viewH), 0, 0);

    // 3. Low-HP crimson heartbeat vignette
    const hpRatio = state.hero.hp / state.hero.derived.maxHp;
    if (!state.hero.dead && hpRatio < 0.3) {
      const pulse = 0.8 + Math.sin(t * 9) * 0.2;
      const intensity = (0.3 - hpRatio) * 1.2 * pulse;
      const grad = ctx.createRadialGradient(
        viewW / 2,
        viewH / 2,
        Math.min(viewW, viewH) * 0.3,
        viewW / 2,
        viewH / 2,
        Math.max(viewW, viewH) * 0.66,
      );
      grad.addColorStop(0, 'rgba(185, 28, 28, 0)');
      grad.addColorStop(1, `rgba(185, 28, 28, ${intensity.toFixed(2)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, viewW, viewH);
    }

    // 4. Offscreen Assassin Ambush Tactical Pointer
    if (state.assassinAlertTimer > 0 && state.assassinLastPos) {
      const sx = (state.assassinLastPos.x - camLeft) * scale;
      const sy = (state.assassinLastPos.y - camTop) * scale;
      if (sx < 40 || sx > viewW - 40 || sy < 40 || sy > viewH - 40) {
        const cx = Math.max(66, Math.min(viewW - 66, sx));
        const cy = Math.max(96, Math.min(viewH - 140, sy));
        ctx.save();
        ctx.translate(cx, cy);
        const bob = Math.sin(t * 10) * 3;
        ctx.fillStyle = '#581C87';
        ctx.strokeStyle = '#FDE047';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(-52, -18 + bob, 104, 36, 10);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FFF7DC';
        ctx.font = '900 13px "Noto Sans SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('⚠ 刺客偷袭', 0, bob + 1);
        ctx.restore();
      }
    }
  }
}
