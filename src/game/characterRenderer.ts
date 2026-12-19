import { activeTeammate } from './partyLabels';
import { IMPACT_RECOVERY_MS } from '../engine/combatFeedback';
import { currentVillageQuestion } from '../engine/simulation';
import { HERO_DEFINITIONS } from '../engine/data';
import {
  AllySummon,
  BeastSpiritId,
  EnemyEntity,
  GameState,
  HeroEntity,
  HeroId,
  ImpactPose,
  NpcEntity,
  TowerEntity,
} from '../engine/types';

const INK = '#24140D';

type WarriorPose = Pick<HeroEntity, 'vx' | 'vy' | 'walkPhase' | 'facing' | 'attackAnim' | 'hitFlash'> &
  Partial<Pick<HeroEntity, 'impactPose' | 'squashX' | 'squashY' | 'invulnTimer'>>;

function recoilScale(pose: ImpactPose): number {
  const recovery = Math.max(0, pose.ageMs - pose.holdMs) / IMPACT_RECOVERY_MS;
  return Math.max(0, 1 - recovery) ** 2;
}

export class CharacterRenderer {
  /**
   * Sculpted Clash-style Volumetric Cartoon Face (sclera + colored iris + specular catchlight + expressive brows)
   */
  private drawExpressiveFace(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    r: number,
    lookX: number,
    opts: {
      skinLight?: string;
      skinShadow?: string;
      eyeColor?: string;
      fierce?: boolean;
      beard?: 'white_long' | 'black_wise' | 'none';
      blush?: boolean;
    } = {},
  ): void {
    const skinLight = opts.skinLight ?? '#FFE4C4';
    const skinShadow = opts.skinShadow ?? '#E2AE83';

    // Sculpted head with soft 3D radial shading
    const headGrad = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.15, cx, cy, r * 1.1);
    headGrad.addColorStop(0, skinLight);
    headGrad.addColorStop(0.75, '#F8CCA4');
    headGrad.addColorStop(1, skinShadow);
    ctx.fillStyle = headGrad;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.ellipse(cx, cy, r * 1.02, r * 0.96, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Ears
    ctx.fillStyle = skinShadow;
    ctx.beginPath();
    ctx.arc(cx - r * 0.96, cy + 1, r * 0.24, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.96, cy + 1, r * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Subtle rosy cartoon cheeks
    if (opts.blush !== false) {
      ctx.fillStyle = 'rgba(244, 114, 114, 0.26)';
      ctx.beginPath();
      ctx.ellipse(cx - r * 0.52 + lookX * 0.5, cy + r * 0.22, r * 0.22, r * 0.12, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + r * 0.52 + lookX * 0.5, cy + r * 0.22, r * 0.22, r * 0.12, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Expressive Cartoon Eyes (white sclera + dark iris + bright glint!)
    const exOff = r * 0.36;
    const ey = cy + r * 0.02;
    for (const side of [-1, 1]) {
      const ex = cx + side * exOff + lookX;
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(ex, ey, r * 0.22, r * 0.25, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = opts.eyeColor ?? '#1E1510';
      ctx.beginPath();
      ctx.arc(ex + lookX * 0.25, ey + 0.5, r * 0.13, 0, Math.PI * 2);
      ctx.fill();

      // Catchlight sparkle
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(ex - r * 0.05 + lookX * 0.2, ey - r * 0.07, r * 0.055, 0, Math.PI * 2);
      ctx.fill();
    }

    // Bold expressive eyebrows
    ctx.strokeStyle = opts.beard === 'white_long' ? '#CBD5E1' : '#24140D';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    const browSlope = opts.fierce ? 2.8 : -0.8;
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.58 + lookX, ey - r * 0.36 - browSlope * 0.5);
    ctx.lineTo(cx - r * 0.16 + lookX, ey - r * 0.34 + browSlope);
    ctx.moveTo(cx + r * 0.58 + lookX, ey - r * 0.36 - browSlope * 0.5);
    ctx.lineTo(cx + r * 0.16 + lookX, ey - r * 0.34 + browSlope);
    ctx.stroke();

    // Nose & Mouth / Beard
    if (opts.beard === 'white_long') {
      const bGrad = ctx.createLinearGradient(cx, cy + r * 0.35, cx, cy + r * 1.45);
      bGrad.addColorStop(0, '#FFFFFF');
      bGrad.addColorStop(1, '#CBD5E1');
      ctx.fillStyle = bGrad;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.55, cy + r * 0.42);
      ctx.quadraticCurveTo(cx - r * 0.45, cy + r * 1.15, cx, cy + r * 1.42);
      ctx.quadraticCurveTo(cx + r * 0.45, cy + r * 1.15, cx + r * 0.55, cy + r * 0.42);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (opts.beard === 'black_wise') {
      ctx.fillStyle = '#1E293B';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.32, cy + r * 0.55);
      ctx.quadraticCurveTo(cx, cy + r * 1.35, cx + r * 0.32, cy + r * 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Mustache
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.44, cy + r * 0.48);
      ctx.quadraticCurveTo(cx, cy + r * 0.32, cx + r * 0.44, cy + r * 0.48);
      ctx.stroke();
    } else {
      // Confident smirk / determined mouth
      ctx.strokeStyle = '#7C3E2A';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx + lookX * 0.5, cy + r * 0.42, r * 0.2, 0.15, Math.PI - 0.15);
      ctx.stroke();
    }
  }

  /**
   * 2.5D Multi-Tiered Upgradable Defense Towers (Arrow Ballista Tower & Floating Bagua Crystal Tower)
   */
  drawTower(ctx: CanvasRenderingContext2D, t: TowerEntity, state: GameState): void {
    const time = state.elapsed;
    ctx.save();
    ctx.translate(t.x, t.y);
    const dead = t.hp <= 0;
    if (dead) ctx.globalAlpha = 0.45;

    // Ground cast shadow
    ctx.fillStyle = 'rgba(18, 12, 8, 0.4)';
    ctx.beginPath();
    ctx.ellipse(6, 18, 38, 20, 0, 0, Math.PI * 2);
    ctx.fill();

    // Tier 1: Carved Stone Bastion Foundation with Masonry Blocks
    const stoneGrad = ctx.createLinearGradient(-28, -18, 28, 20);
    stoneGrad.addColorStop(0, '#BFB099');
    stoneGrad.addColorStop(0.55, '#96846C');
    stoneGrad.addColorStop(1, '#685946');
    ctx.fillStyle = stoneGrad;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-29, 18);
    ctx.lineTo(-24, -18);
    ctx.lineTo(24, -18);
    ctx.lineTo(29, 18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Stone masonry seams & highlight lip
    ctx.strokeStyle = 'rgba(42, 26, 18, 0.35)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-26, 0);
    ctx.lineTo(26, 0);
    ctx.moveTo(0, -18);
    ctx.lineTo(0, 0);
    ctx.moveTo(-12, 0);
    ctx.lineTo(-14, 18);
    ctx.moveTo(12, 0);
    ctx.lineTo(14, 18);
    ctx.stroke();

    // Tier 2: Fortified Lacquer Turret Body (grows taller/fancier with level!)
    const extraH = (t.level - 1) * 4;
    const bodyGrad = ctx.createLinearGradient(-22, -48 - extraH, 22, -14);
    if (t.kind === 'bagua') {
      bodyGrad.addColorStop(0, '#10B981');
      bodyGrad.addColorStop(0.6, '#0D7A5F');
      bodyGrad.addColorStop(1, '#064E3B');
    } else {
      bodyGrad.addColorStop(0, '#DC3C30');
      bodyGrad.addColorStop(0.6, '#9B241D');
      bodyGrad.addColorStop(1, '#631410');
    }
    ctx.fillStyle = bodyGrad;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.roundRect(-21, -50 - extraH, 42, 36 + extraH, 5);
    ctx.fill();
    ctx.stroke();

    // Timber corner pillars & golden horizontal trim band
    ctx.fillStyle = '#4B2816';
    ctx.fillRect(-20, -49 - extraH, 5, 34 + extraH);
    ctx.fillRect(15, -49 - extraH, 5, 34 + extraH);
    ctx.fillStyle = '#F5B027';
    ctx.fillRect(-19, -24, 38, 4.5);

    // Warm glowing arrow slits / lantern windows
    ctx.fillStyle = '#FDBA4D';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.fillRect(-10, -40 - extraH * 0.5, 6, 12);
    ctx.strokeRect(-10, -40 - extraH * 0.5, 6, 12);
    ctx.fillRect(4, -40 - extraH * 0.5, 6, 12);
    ctx.strokeRect(4, -40 - extraH * 0.5, 6, 12);

    // Tier 3: Sweeping Upturned Ribbed Pagoda Roof
    const roofY = -46 - extraH;
    const roofGrad = ctx.createLinearGradient(0, roofY - 32, 0, roofY + 8);
    if (t.level >= 3) {
      roofGrad.addColorStop(0, '#FDE047');
      roofGrad.addColorStop(0.55, '#D98E1E');
      roofGrad.addColorStop(1, '#8C520D');
    } else {
      roofGrad.addColorStop(0, '#E8A838');
      roofGrad.addColorStop(0.55, '#B8741B');
      roofGrad.addColorStop(1, '#784610');
    }
    ctx.fillStyle = roofGrad;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-40, roofY + 4);
    ctx.quadraticCurveTo(-18, roofY - 12, 0, roofY - 32);
    ctx.quadraticCurveTo(18, roofY - 12, 40, roofY + 4);
    ctx.quadraticCurveTo(0, roofY + 12, -40, roofY + 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Roof tile ribs + bright rim specular
    ctx.strokeStyle = 'rgba(255, 250, 215, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-24, roofY - 4);
    ctx.quadraticCurveTo(0, roofY - 22, 24, roofY - 4);
    ctx.stroke();

    // Top Weapon Turret / Floating Bagua Crystal
    if (!dead) {
      if (t.kind === 'bagua') {
        const bob = Math.sin(time * 4.2 + t.x) * 4.5;
        // Additive emerald energy aura
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(0, roofY - 38 + bob, 2, 0, roofY - 38 + bob, 26);
        g.addColorStop(0, 'rgba(167, 243, 208, 0.95)');
        g.addColorStop(0.5, 'rgba(16, 185, 129, 0.45)');
        g.addColorStop(1, 'rgba(16, 185, 129, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, roofY - 38 + bob, 26, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Orbiting brass rune ring
        ctx.strokeStyle = '#FDE047';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(0, roofY - 38 + bob, 17, 7, time * 1.8, 0, Math.PI * 2);
        ctx.stroke();

        // Faceted jade diamond crystal
        ctx.fillStyle = '#34D399';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(0, roofY - 52 + bob);
        ctx.lineTo(10, roofY - 38 + bob);
        ctx.lineTo(0, roofY - 24 + bob);
        ctx.lineTo(-10, roofY - 38 + bob);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ECFDF5';
        ctx.beginPath();
        ctx.moveTo(0, roofY - 48 + bob);
        ctx.lineTo(4, roofY - 38 + bob);
        ctx.lineTo(-4, roofY - 38 + bob);
        ctx.closePath();
        ctx.fill();
      } else {
        // Rotating Aiming Repeating Crossbow Ballista mounted on apex!
        let aimAng = -Math.PI / 2;
        let bestD = t.range * t.range;
        for (const e of state.enemies) {
          if (e.dying || e.isWild) continue;
          const d2 = (e.x - t.x) ** 2 + (e.y - t.y) ** 2;
          if (d2 < bestD) {
            bestD = d2;
            aimAng = Math.atan2(e.y - t.y, e.x - t.x);
          }
        }
        ctx.save();
        ctx.translate(0, roofY - 30);
        ctx.rotate(aimAng);
        // Bow arms
        ctx.strokeStyle = '#5C3317';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.arc(2, 0, 15, -1.15, 1.15);
        ctx.stroke();
        // Crossbow stock & glowing iron bolt
        ctx.fillStyle = '#78350F';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2;
        ctx.fillRect(-10, -3, 24, 6);
        ctx.strokeRect(-10, -3, 24, 6);
        ctx.fillStyle = '#FDE047';
        ctx.beginPath();
        ctx.moveTo(19, 0);
        ctx.lineTo(11, -4);
        ctx.lineTo(11, 4);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    this.drawUnitHpBar(ctx, 0, roofY - 62, 56, t.hp / t.maxHp, '#22C55E', `Lv.${t.level}`);
    ctx.restore();
  }

  /**
   * 6 Totally Unique Hand-Crafted 2.5D NPCs (Village Chief, Hunter, Mengda, Guanlu, Blacksmith Pu Yuan, Mirror Altar)
   */
  drawNpc(ctx: CanvasRenderingContext2D, npc: NpcEntity, state: GameState): void {
    const t = state.elapsed;
    const bob = Math.sin(t * 3.2 + npc.x * 0.05) * 2.2;
    ctx.save();
    ctx.translate(npc.x, npc.y);

    // Subtle interactive warm golden ground ring so player knows NPCs are talkable
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.38)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(0, 14, 24, 13, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Soft cast shadow
    ctx.fillStyle = 'rgba(18, 12, 8, 0.34)';
    ctx.beginPath();
    ctx.ellipse(2, 14, 22, 11, 0, 0, Math.PI * 2);
    ctx.fill();

    // Boots
    ctx.fillStyle = '#3B2316';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(-7, 12, 6, 4, 0, 0, Math.PI * 2);
    ctx.ellipse(7, 12, 6, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (npc.id === 'guanlu') {
      // 神算管辂: Star-spangled indigo celestial robe, wide sleeves, orbiting glowing Taiji star-disk!
      const robeGrad = ctx.createLinearGradient(-20, -16, 20, 16);
      robeGrad.addColorStop(0, '#6D28D9');
      robeGrad.addColorStop(0.55, '#4C1D95');
      robeGrad.addColorStop(1, '#2E1065');
      ctx.fillStyle = robeGrad;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-22, 13 + bob);
      ctx.lineTo(-15, -16 + bob);
      ctx.lineTo(15, -16 + bob);
      ctx.lineTo(22, 13 + bob);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Gold celestial shawl & sash
      ctx.fillStyle = '#F5B027';
      ctx.beginPath();
      ctx.moveTo(-14, -15 + bob);
      ctx.lineTo(0, 2 + bob);
      ctx.lineTo(14, -15 + bob);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Orbiting miniature golden divination disk in hand
      const orbX = 22 + Math.cos(t * 3) * 3;
      const orbY = -10 + bob + Math.sin(t * 4) * 4;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(orbX, orbY, 2, orbX, orbY, 16);
      g.addColorStop(0, 'rgba(253, 224, 71, 0.9)');
      g.addColorStop(1, 'rgba(168, 85, 247, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(orbX, orbY, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#FDE047';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(orbX, orbY, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      this.drawExpressiveFace(ctx, 0, -28 + bob, 14, 0, { beard: 'white_long', eyeColor: '#4C1D95' });

      // Tall Daoist Star Crown with jade hairpin
      ctx.fillStyle = '#312E81';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.roundRect(-12, -52 + bob, 24, 16, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FDE047';
      ctx.beginPath();
      ctx.arc(0, -44 + bob, 4, 0, Math.PI * 2);
      ctx.fill();
    } else if (npc.id === 'mengda') {
      // 新城孟达: Crimson-iron general brigandine armor, dark cloak, plumed commander helmet, sword hilt
      // Flowing dark-red general cape
      ctx.fillStyle = '#7F1D1D';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(-14, -14 + bob);
      ctx.lineTo(14, -14 + bob);
      ctx.lineTo(22, 13 + bob * 0.5);
      ctx.lineTo(-22, 13 + bob * 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Lamellar general cuirass
      const aGrad = ctx.createLinearGradient(-16, -18, 16, 12);
      aGrad.addColorStop(0, '#EA580C');
      aGrad.addColorStop(0.55, '#9A3412');
      aGrad.addColorStop(1, '#431407');
      ctx.fillStyle = aGrad;
      ctx.beginPath();
      ctx.roundRect(-16, -16 + bob, 32, 28, 8);
      ctx.fill();
      ctx.stroke();

      // Iron-gold shoulder pauldrons & waist belt
      ctx.fillStyle = '#CBD5E1';
      ctx.beginPath();
      ctx.arc(-17, -10 + bob, 8.5, 0, Math.PI * 2);
      ctx.arc(17, -10 + bob, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#F5B027';
      ctx.fillRect(-15, 2 + bob, 30, 5);

      // Sheathed general sword at side
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(15, 4 + bob);
      ctx.lineTo(27, -12 + bob);
      ctx.stroke();
      ctx.fillStyle = '#F5B027';
      ctx.beginPath();
      ctx.arc(27, -12 + bob, 4, 0, Math.PI * 2);
      ctx.fill();

      this.drawExpressiveFace(ctx, 0, -28 + bob, 14, 0, { fierce: true, beard: 'black_wise' });

      // Iron Commander Helmet with crimson crest
      ctx.fillStyle = '#475569';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, -33 + bob, 15, Math.PI, Math.PI * 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#EF4444';
      ctx.beginPath();
      ctx.moveTo(-4, -47 + bob);
      ctx.quadraticCurveTo(0, -60 + bob, 12, -52 + bob);
      ctx.lineTo(4, -46 + bob);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (npc.id === 'blacksmith') {
      // 蒲元铁匠: Muscular master smith, leather apron, raised glowing red-hot hammer!
      // Bare muscular arms
      ctx.fillStyle = '#E6A87C';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(-18, -4 + bob, 7, 10, 0.3, 0, Math.PI * 2);
      ctx.ellipse(18, -8 + bob, 7, 10, -0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Red tunic + dark leather smith apron
      ctx.fillStyle = '#B91C1C';
      ctx.beginPath();
      ctx.roundRect(-16, -16 + bob, 32, 28, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#4A2B18';
      ctx.beginPath();
      ctx.roundRect(-11, -12 + bob, 22, 24, 4);
      ctx.fill();
      ctx.stroke();

      // Hammering animation!
      const swing = Math.sin(t * 7.5) * 0.45;
      ctx.save();
      ctx.translate(20, -10 + bob);
      ctx.rotate(-0.6 + swing);
      ctx.fillStyle = '#78350F';
      ctx.fillRect(-2.5, -24, 5, 26);
      ctx.strokeRect(-2.5, -24, 5, 26);
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.roundRect(-10, -32, 20, 12, 3);
      ctx.fill();
      ctx.stroke();
      // Red-hot glowing hammer face
      ctx.fillStyle = '#FB923C';
      ctx.fillRect(6, -30, 3, 8);
      ctx.restore();

      this.drawExpressiveFace(ctx, 0, -28 + bob, 14, 0, {
        skinLight: '#F3B68D',
        fierce: true,
        beard: 'black_wise',
      });

      // Crimson artisan headband + tied knot
      ctx.fillStyle = '#DC2626';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.fillRect(-14, -40 + bob, 28, 7);
      ctx.strokeRect(-14, -40 + bob, 28, 7);
    } else if (npc.id === 'hunter') {
      // 猎户: Rugged fur-trimmed green-brown ranger vest, arrow quiver, curved bow!
      // Arrow quiver behind shoulder
      ctx.fillStyle = '#78350F';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.save();
      ctx.rotate(0.28);
      ctx.fillRect(6, -34 + bob, 9, 26);
      ctx.strokeRect(6, -34 + bob, 9, 26);
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(7, -38 + bob, 3, 5);
      ctx.fillRect(11, -39 + bob, 3, 5);
      ctx.restore();

      // Forest-green tunic + fur collar
      ctx.fillStyle = '#2F6E3D';
      ctx.beginPath();
      ctx.roundRect(-15, -16 + bob, 30, 28, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#D6B892';
      ctx.beginPath();
      ctx.ellipse(0, -14 + bob, 17, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Curved hunting bow in left hand
      ctx.strokeStyle = '#78350F';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(-18, -6 + bob, 18, 1.9, 4.4);
      ctx.stroke();

      this.drawExpressiveFace(ctx, 0, -28 + bob, 14, 0, { fierce: true });
      // Fur ranger hat
      ctx.fillStyle = '#854D0E';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, -34 + bob, 15, Math.PI, Math.PI * 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      // 村长 (Village Chief): Warm quilted scholar robe, bamboo staff with red gourd, kindly white beard!
      const robeGrad = ctx.createLinearGradient(-18, -16, 18, 14);
      robeGrad.addColorStop(0, '#D97706');
      robeGrad.addColorStop(0.6, '#B45309');
      robeGrad.addColorStop(1, '#78350F');
      ctx.fillStyle = robeGrad;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-20, 13 + bob);
      ctx.lineTo(-14, -15 + bob);
      ctx.lineTo(14, -15 + bob);
      ctx.lineTo(20, 13 + bob);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Gold embroidered collar & belt
      ctx.fillStyle = '#FDE047';
      ctx.fillRect(-14, 1 + bob, 28, 4.5);

      // Curved bamboo staff with dangling crimson gourd
      ctx.strokeStyle = '#92400E';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(21, 14);
      ctx.lineTo(21, -36 + bob);
      ctx.arc(16, -36 + bob, 5, 0, Math.PI, true);
      ctx.stroke();
      ctx.fillStyle = '#EF4444';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(26, -24 + bob, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      this.drawExpressiveFace(ctx, 0, -28 + bob, 14, 0, { beard: 'white_long' });

      // Traditional round scholar melon cap with jade button
      ctx.fillStyle = '#3B241A';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, -34 + bob, 15, Math.PI, Math.PI * 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#10B981';
      ctx.beginPath();
      ctx.arc(0, -49 + bob, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Floating Golden Quest Exclamation Mark!
    const hasQuest =
      (npc.id === 'village_chief' &&
        (currentVillageQuestion(state) !== null ||
          (!state.quests.turtleEyeDone && state.quests.baihuSlain && state.quests.xuanwuSlain))) ||
      (npc.id === 'mengda' && !state.quests.newCityOpened && state.quests.letter === 'carried') ||
      (npc.id === 'guanlu' &&
        ((!state.quests.guanluFourBeastsDone && state.hero.derived.hasFourBeastsSet) ||
          (!state.quests.guanluDemonGodDone && state.hero.derived.hasDemonGodSet)));

    if (hasQuest) {
      const qBob = Math.sin(t * 7) * 5;
      ctx.fillStyle = '#FDE047';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 4;
      ctx.font = '900 26px "Lilita One", sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeText('!', 0, -58 + qBob);
      ctx.fillText('!', 0, -58 + qBob);
    }

    // Crisp carved nameplate pill below NPC
    ctx.font = '800 12px "Noto Sans SC", sans-serif';
    const nw = ctx.measureText(npc.name).width;
    ctx.fillStyle = 'rgba(28, 16, 10, 0.8)';
    ctx.strokeStyle = '#C89B54';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(-nw / 2 - 8, 20, nw + 16, 20, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFF5DC';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(npc.name, 0, 30);

    ctx.restore();
  }

  /**
   * 诸葛亮 (Prime Minister Kongming) — Regal White Crane Silk Robes, Animated Feather Fan & Floating Jade Shield
   */
  drawKongming(ctx: CanvasRenderingContext2D, state: GameState): void {
    const k = state.kongming;
    const t = state.elapsed;
    const bob = Math.sin(t * 2.8) * 3;
    ctx.save();
    ctx.translate(k.x, k.y);

    // Luminous Protective Barrier / Guanlu Celestial Halo
    if (k.invulnTimer > 0 || k.shield > 0 || k.guanluBlessed) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const auraColor = k.invulnTimer > 0 ? '#FDE047' : k.shield > 0 ? '#38BDF8' : '#34D399';
      const g = ctx.createRadialGradient(0, -14, 16, 0, -14, 58);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.72, k.invulnTimer > 0 ? 'rgba(253, 224, 71, 0.25)' : 'rgba(56, 189, 248, 0.22)');
      g.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, -14, 58, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = auraColor;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, -14, 50, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Cast shadow
    ctx.fillStyle = 'rgba(18, 12, 8, 0.36)';
    ctx.beginPath();
    ctx.ellipse(3, 20, 32, 15, 0, 0, Math.PI * 2);
    ctx.fill();

    // Flowing Multi-Layered White & Jade Daoist Silk Robe
    const robeGrad = ctx.createLinearGradient(-26, -20, 26, 18);
    robeGrad.addColorStop(0, k.hitFlash > 0 ? '#FFFFFF' : '#FFFFFF');
    robeGrad.addColorStop(0.65, k.hitFlash > 0 ? '#FFFFFF' : '#E2E8F0');
    robeGrad.addColorStop(1, '#CBD5E1');
    ctx.fillStyle = robeGrad;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-27, 17 + bob);
    ctx.quadraticCurveTo(-24, -4 + bob, -18, -18 + bob);
    ctx.lineTo(18, -18 + bob);
    ctx.quadraticCurveTo(24, -4 + bob, 27, 17 + bob);
    ctx.quadraticCurveTo(0, 22 + bob, -27, 17 + bob);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Wide Draped Sleeves
    ctx.fillStyle = '#F1F5F9';
    ctx.beginPath();
    ctx.ellipse(-22, -2 + bob, 11, 14, 0.35, 0, Math.PI * 2);
    ctx.ellipse(22, -2 + bob, 11, 14, -0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Emerald-Jade Crossed Scholar Lapel + Gilded Bagua Medallion
    ctx.fillStyle = '#047857';
    ctx.beginPath();
    ctx.moveTo(-14, -18 + bob);
    ctx.lineTo(0, 4 + bob);
    ctx.lineTo(14, -18 + bob);
    ctx.lineTo(10, 17 + bob);
    ctx.lineTo(-10, 17 + bob);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#F5B027';
    ctx.beginPath();
    ctx.arc(0, -1 + bob, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#065F46';
    ctx.beginPath();
    ctx.arc(0, -1 + bob, 3.5, 0, Math.PI * 2);
    ctx.fill();

    // Wise Expressive Face + Refined Goatee
    this.drawExpressiveFace(ctx, 0, -31 + bob, 16, 0, {
      beard: 'black_wise',
      eyeColor: '#064E3B',
    });

    // Iconic Ribbed Tall Lun-Jin Scholar Crown (诸葛纶巾) with Jade Buckle & Flowing Back Ribbons
    const ribbonWave = Math.sin(t * 4) * 5;
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-12, -38 + bob);
    ctx.quadraticCurveTo(-22 + ribbonWave, -24 + bob, -26 + ribbonWave, -12 + bob);
    ctx.stroke();

    const crownGrad = ctx.createLinearGradient(-15, -58 + bob, 15, -36 + bob);
    crownGrad.addColorStop(0, '#334155');
    crownGrad.addColorStop(1, '#0F172A');
    ctx.fillStyle = crownGrad;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-15, -38 + bob);
    ctx.lineTo(-13, -58 + bob);
    ctx.quadraticCurveTo(0, -64 + bob, 13, -58 + bob);
    ctx.lineTo(15, -38 + bob);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Golden crown band & jade centerpiece
    ctx.fillStyle = '#F5B027';
    ctx.fillRect(-14, -44 + bob, 28, 4.5);
    ctx.fillStyle = '#34D399';
    ctx.beginPath();
    ctx.arc(0, -49 + bob, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Plumed White Goose-Feather Fan (5 sculpted overlapping feathers!)
    const fanWave = Math.sin(t * 4.5) * 0.28;
    ctx.save();
    ctx.translate(24, -10 + bob);
    ctx.rotate(fanWave - 0.3);
    // Bamboo handle
    ctx.strokeStyle = '#78350F';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(-2, 6);
    ctx.lineTo(6, -6);
    ctx.stroke();
    // 5 crisp white feathers
    for (let f = -2; f <= 2; f++) {
      ctx.save();
      ctx.rotate(f * 0.24 - 0.35);
      ctx.fillStyle = f % 2 === 0 ? '#FFFFFF' : '#F1F5F9';
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(12, -8, 12, 4.5, -0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    // 2 Floating Emerald Spirit Orbs orbiting Kongming
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 2; i++) {
      const a = t * 2.2 + i * Math.PI;
      const ox = Math.cos(a) * 42;
      const oy = Math.sin(a) * 18 - 22;
      const og = ctx.createRadialGradient(ox, oy, 1, ox, oy, 11);
      og.addColorStop(0, '#FFFFFF');
      og.addColorStop(0.45, '#34D399');
      og.addColorStop(1, 'rgba(16, 185, 129, 0)');
      ctx.fillStyle = og;
      ctx.beginPath();
      ctx.arc(ox, oy, 11, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    this.drawUnitHpBar(
      ctx,
      0,
      -74,
      92,
      k.hp / k.maxHp,
      k.invulnTimer > 0 ? '#FDE047' : '#10B981',
      '诸葛亮',
    );
    ctx.restore();
  }

  /**
   * 5 Playable Heroes — Articulated Stepping Boots, Physics Cape, Volumetric Layered Armor, Plumed Crowns & Dynamic Weapons!
   */
  drawHero(ctx: CanvasRenderingContext2D, h: HeroEntity, time: number, inParty = false): void {
    ctx.save();
    ctx.translate(h.x, h.y);

    // 1. Tactical Hero Selection Ground Ring with Subtle Glow
    const ringColor = h.musouTimer > 0 ? '#EF4444' : h.invulnTimer > 0 ? '#FDE047' : '#34D399';
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const rg = ctx.createRadialGradient(0, 12, 16, 0, 12, 42);
    rg.addColorStop(0, 'rgba(0,0,0,0)');
    rg.addColorStop(0.75, h.musouTimer > 0 ? 'rgba(239, 68, 68, 0.35)' : 'rgba(52, 211, 153, 0.25)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.ellipse(0, 12, 42, 26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = ringColor;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.ellipse(0, 13, 33, 19, 0, 0, Math.PI * 2);
    ctx.stroke();

    // 2. Orbiting Five-Beast Chibi Spirit Medallions
    if (h.spirits.length > 0) {
      this.drawOrbitingSpirits(ctx, h.spirits, time);
    }

    // 3. Whirlwind / Musou Blazing Vortex Aura
    if (h.whirlwindTimer > 0 || h.musouTimer > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 3; i++) {
        const start = time * (h.whirlwindTimer > 0 ? 15 : 6) + (i * Math.PI * 2) / 3;
        ctx.strokeStyle = i % 2 === 0 ? '#EF4444' : '#FDE047';
        ctx.lineWidth = h.whirlwindTimer > 0 ? 9 : 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.ellipse(0, -8, h.whirlwindTimer > 0 ? 74 : 46, h.whirlwindTimer > 0 ? 52 : 30, 0, start, start + 1.5);
        ctx.stroke();
      }
      ctx.restore();
    }

    this.drawWarrior(ctx, h, h.id, time);
    if (!inParty) this.drawUnitHpBar(ctx, 0, -72, 70, h.hp / h.derived.maxHp, '#22C55E', `${h.name} Lv.${h.level}`);
    ctx.restore();
  }

  private drawWarrior(ctx: CanvasRenderingContext2D, h: WarriorPose, id: HeroId, time: number): void {
    const pose = h.impactPose;
    const held = pose && pose.ageMs < pose.holdMs;
    const poseTime = held ? pose.time : time;
    const animation = held ? pose.animation : h;
    const { facing, walkPhase, attackAnim, vx, vy } = animation;
    const def = HERO_DEFINITIONS[id];
    const moving = Math.hypot(vx, vy) > 12;
    const stepL = moving ? Math.sin(walkPhase) * 7 : 0;
    const stepR = moving ? -Math.sin(walkPhase) * 7 : 0;
    const walkBob = moving ? Math.abs(Math.sin(walkPhase)) * 5.5 : Math.sin(poseTime * 3.5) * 1.6;
    const tilt = moving ? Math.max(-0.1, Math.min(0.1, vx / 1800)) : 0;

    // Kinetic footstep dust puffs when sprinting across the battlefield
    if (moving) {
      const dirX = -Math.cos(facing);
      const dirY = -Math.sin(facing);
      ctx.save();
      for (let d = 0; d < 2; d++) {
        const p = ((walkPhase * 0.45) + d * 0.5) % 1;
        const dx = dirX * (12 + p * 20) + (d === 0 ? -5 : 5);
        const dy = 14 + dirY * (8 + p * 12) - p * 4;
        ctx.fillStyle = `rgba(235, 220, 185, ${((1 - p) * 0.42).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(dx, dy, 4 + p * 5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Cast ground shadow
    ctx.fillStyle = 'rgba(18, 12, 8, 0.38)';
    ctx.beginPath();
    ctx.ellipse(2, 16, 26, 13, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    if (pose) {
      const recoil = recoilScale(pose);
      ctx.translate(pose.dx * recoil, pose.dy * recoil);
    }
    ctx.scale(animation.squashX ?? h.squashX ?? 1, animation.squashY ?? h.squashY ?? 1);
    ctx.rotate(tilt);

    // 4. Multi-Segment Flowing Hero Battle Cape
    const capeSway = Math.sin(poseTime * 8 + walkPhase) * 7 - vx * 0.035;
    const capeGrad = ctx.createLinearGradient(0, -18 - walkBob, capeSway, 18);
    capeGrad.addColorStop(0, id === 'zhaoyun' ? '#E0F2FE' : def.colorPrimary);
    capeGrad.addColorStop(1, id === 'zhaoyun' ? '#38BDF8' : '#5E1310');
    ctx.fillStyle = capeGrad;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(-15, -15 - walkBob);
    ctx.lineTo(15, -15 - walkBob);
    ctx.quadraticCurveTo(22 + capeSway * 0.6, 2 - walkBob * 0.5, 25 + capeSway, 15 - walkBob * 0.3);
    ctx.quadraticCurveTo(capeSway * 0.7, 20 - walkBob * 0.2, -25 + capeSway, 15 - walkBob * 0.3);
    ctx.quadraticCurveTo(-22 + capeSway * 0.6, 2 - walkBob * 0.5, -15, -15 - walkBob);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 5. Articulated Stepping Armored Boots
    ctx.fillStyle = '#3B2316';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(-8, 12 + stepL * 0.5, 7, 5, 0, 0, Math.PI * 2);
    ctx.ellipse(8, 12 + stepR * 0.5, 7, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 6. Sculpted Volumetric Armored Torso + Scale-Mail Tassets + Gold Belt Medallion
    const torsoGrad = ctx.createLinearGradient(-19, -22 - walkBob, 19, 14 - walkBob);
    if (h.hitFlash > 0) {
      torsoGrad.addColorStop(0, '#FFFFFF');
      torsoGrad.addColorStop(1, '#FFF7DC');
    } else {
      torsoGrad.addColorStop(0, def.colorPrimary);
      torsoGrad.addColorStop(0.55, def.colorPrimary);
      torsoGrad.addColorStop(1, '#1E1410');
    }
    ctx.fillStyle = torsoGrad;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.roundRect(-18, -20 - walkBob, 36, 31, 10);
    ctx.fill();
    ctx.stroke();

    // Armored breastplate specular V-trim & carved gold waist buckle
    ctx.fillStyle = def.colorSecondary;
    ctx.beginPath();
    ctx.moveTo(-12, -18 - walkBob);
    ctx.lineTo(0, -4 - walkBob);
    ctx.lineTo(12, -18 - walkBob);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#F5B027';
    ctx.fillRect(-17, 1 - walkBob, 34, 6);
    ctx.strokeRect(-17, 1 - walkBob, 34, 6);
    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.arc(0, 4 - walkBob, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 7. Chunky Clash-Style Layered Shoulder Pauldrons with Metallic Rim Highlights
    for (const side of [-1, 1]) {
      const px = side * 20;
      const py = -12 - walkBob;
      const pGrad = ctx.createRadialGradient(px - 3, py - 4, 2, px, py, 12);
      pGrad.addColorStop(0, '#FEF08A');
      pGrad.addColorStop(0.45, def.colorSecondary);
      pGrad.addColorStop(1, '#4A2B12');
      ctx.fillStyle = pGrad;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.ellipse(px, py, 11, 9.5, side * 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 8. Sculpted Hero Face + Hair + Ornate Helmet / Plume Coronet
    const lookX = Math.cos(facing) * 3.2;
    this.drawExpressiveFace(ctx, 0, -32 - walkBob, 16, lookX, {
      fierce: true,
      eyeColor: id === 'zhaoyun' ? '#0284C7' : '#24140D',
    });

    // Layered Hair Bangs framing forehead
    ctx.fillStyle = '#241610';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, -37 - walkBob, 16.5, Math.PI * 0.96, Math.PI * 2.04);
    ctx.lineTo(12, -33 - walkBob);
    ctx.lineTo(5, -39 - walkBob);
    ctx.lineTo(0, -32 - walkBob);
    ctx.lineTo(-6, -39 - walkBob);
    ctx.lineTo(-12, -33 - walkBob);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Gilded Commander Coronet / Dragon Helm
    const crownGrad = ctx.createLinearGradient(-12, -56 - walkBob, 12, -42 - walkBob);
    crownGrad.addColorStop(0, '#FEF08A');
    crownGrad.addColorStop(0.55, '#F5B027');
    crownGrad.addColorStop(1, '#92400E');
    ctx.fillStyle = crownGrad;
    ctx.beginPath();
    ctx.moveTo(-12, -44 - walkBob);
    ctx.lineTo(-10, -56 - walkBob);
    ctx.lineTo(-3, -52 - walkBob);
    ctx.lineTo(0, -60 - walkBob);
    ctx.lineTo(3, -52 - walkBob);
    ctx.lineTo(10, -56 - walkBob);
    ctx.lineTo(12, -44 - walkBob);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Twin Flowing Pheasant-Tail War Plumes!
    ctx.strokeStyle = id === 'zhaoyun' ? '#38BDF8' : def.colorPrimary;
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-3, -57 - walkBob);
    ctx.quadraticCurveTo(-18 + capeSway * 0.8, -74 - walkBob, -32 + capeSway, -56 - walkBob);
    ctx.moveTo(3, -57 - walkBob);
    ctx.quadraticCurveTo(-8 + capeSway * 0.7, -70 - walkBob, -22 + capeSway * 0.9, -48 - walkBob);
    ctx.stroke();

    // 9. Oversized Signature Sculpted Cartoon Weapon with Live Swing-Smear Arc!
    ctx.save();
    ctx.translate(0, -10 - walkBob);
    // 3-phase attack swing (quick pullback -> sweeping strike -> settle)
    const swingAngle =
      attackAnim > 0
        ? Math.sin(attackAnim * Math.PI) * 1.9 - (1 - attackAnim) * 0.65
        : Math.sin(poseTime * 3.5) * 0.08;
    ctx.rotate(facing + swingAngle - 0.55);

    // Live weapon motion smear arc during active attack!
    if (attackAnim > 0.22) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = attackAnim * 0.75;
      ctx.fillStyle = id === 'zhaoyun' ? '#38BDF8' : def.colorSecondary;
      ctx.beginPath();
      ctx.arc(0, 0, 62, -1.1, 0.2);
      ctx.arc(0, 0, 38, 0.2, -1.1, true);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;

    if (def.weaponType === 'guandao') {
      // 青龙偃月刀: Bronze-capped hardwood pole + dragon-maw hilt + gleaming curved jade-gold crescent blade!
      ctx.fillStyle = '#78350F';
      ctx.beginPath();
      ctx.roundRect(-8, -3.5, 42, 7, 3);
      ctx.fill();
      ctx.stroke();
      // Dragon hilt collar
      ctx.fillStyle = '#F5B027';
      ctx.beginPath();
      ctx.arc(34, 0, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Sweeping gleaming heavy crescent blade
      const bGrad = ctx.createLinearGradient(32, -18, 66, 16);
      bGrad.addColorStop(0, '#F8FAFC');
      bGrad.addColorStop(0.55, '#34D399');
      bGrad.addColorStop(1, '#065F46');
      ctx.fillStyle = bGrad;
      ctx.beginPath();
      ctx.moveTo(33, -15);
      ctx.quadraticCurveTo(68, -10, 62, 16);
      ctx.quadraticCurveTo(46, 10, 33, 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (def.weaponType === 'talisman') {
      // 法正: Floating Purple-Gold Qimen Astrolabe Orb + Orbiting Lightning Talismans
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(34, 0, 3, 34, 0, 24);
      g.addColorStop(0, '#FFFFFF');
      g.addColorStop(0.45, '#C084FC');
      g.addColorStop(1, 'rgba(168, 85, 247, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(34, 0, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#9333EA';
      ctx.beginPath();
      ctx.arc(34, 0, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FDE047';
      ctx.beginPath();
      ctx.arc(34, 0, 5.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (def.weaponType === 'halberd') {
      // 姜维: 麒麟火尖方天画戟 — red-gold shaft + glowing twin crescent side-blades + flame spearpoint!
      ctx.fillStyle = '#92400E';
      ctx.fillRect(-10, -3, 52, 6);
      ctx.strokeRect(-10, -3, 52, 6);
      // Crimson tassel
      ctx.fillStyle = '#EF4444';
      ctx.beginPath();
      ctx.moveTo(36, 2);
      ctx.lineTo(28, 12);
      ctx.lineTo(38, 10);
      ctx.closePath();
      ctx.fill();
      // Crescent side blade
      ctx.fillStyle = '#F5B027';
      ctx.beginPath();
      ctx.moveTo(36, -18);
      ctx.quadraticCurveTo(50, -8, 42, 0);
      ctx.quadraticCurveTo(44, -10, 34, -14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Gleaming steel halberd tip
      const sGrad = ctx.createLinearGradient(40, -9, 68, 9);
      sGrad.addColorStop(0, '#FFFFFF');
      sGrad.addColorStop(0.55, '#FDE047');
      sGrad.addColorStop(1, '#D97706');
      ctx.fillStyle = sGrad;
      ctx.beginPath();
      ctx.moveTo(40, -8);
      ctx.lineTo(68, 0);
      ctx.lineTo(40, 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      // 赵统 / 赵子龙: Silver Dragon-Gall Spear with fluttering red/cyan silk tassel & glowing blade!
      ctx.fillStyle = '#94A3B8';
      ctx.fillRect(-10, -3, 52, 6);
      ctx.strokeRect(-10, -3, 52, 6);
      // Fluttering silk spear tassel
      ctx.fillStyle = def.weaponType === 'dragonspear' ? '#38BDF8' : '#EF4444';
      ctx.beginPath();
      ctx.moveTo(40, 3);
      ctx.quadraticCurveTo(32, 13, 24, 9);
      ctx.lineTo(36, 0);
      ctx.closePath();
      ctx.fill();
      // Leaf-shaped steel/lightning spearhead
      const spGrad = ctx.createLinearGradient(38, -10, 68, 10);
      spGrad.addColorStop(0, '#FFFFFF');
      spGrad.addColorStop(0.5, def.weaponType === 'dragonspear' ? '#38BDF8' : '#E2E8F0');
      spGrad.addColorStop(1, def.weaponType === 'dragonspear' ? '#0284C7' : '#64748B');
      ctx.fillStyle = spGrad;
      ctx.beginPath();
      ctx.moveTo(38, -10);
      ctx.lineTo(68, 0);
      ctx.lineTo(38, 10);
      ctx.lineTo(43, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();

    // Invulnerability Golden Aegis Sphere
    if (h.invulnTimer && h.invulnTimer > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(253, 224, 71, 0.22)';
      ctx.strokeStyle = '#FEF08A';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, -16, 44, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore(); // end squash/tilt
  }

  private drawOrbitingSpirits(ctx: CanvasRenderingContext2D, spirits: BeastSpiritId[], time: number): void {
    const colors: Record<BeastSpiritId, string> = {
      qinglong: '#10B981',
      baihu: '#E0F2FE',
      zhuque: '#EF4444',
      xuanwu: '#0EA5E9',
      qilin: '#F59E0B',
    };
    const glyphs: Record<BeastSpiritId, string> = {
      qinglong: '龙',
      baihu: '虎',
      zhuque: '雀',
      xuanwu: '玄',
      qilin: '麒',
    };
    for (let i = 0; i < spirits.length; i++) {
      const sp = spirits[i];
      const ang = time * 2.5 + (Math.PI * 2 * i) / spirits.length;
      const sx = Math.cos(ang) * 48;
      const sy = Math.sin(ang) * 26 - 24;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(sx, sy, 2, sx, sy, 18);
      g.addColorStop(0, colors[sp]);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(sx, sy, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = colors[sp];
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(sx, sy, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = sp === 'baihu' ? INK : '#FFFFFF';
      ctx.font = '900 11px "Noto Sans SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(glyphs[sp], sx, sy + 0.5);
    }
  }

  /**
   * Allied Summons (Xuanwu Guardian Tortoise & Hero Shadow Clones / Qilin)
   */
  drawAlly(ctx: CanvasRenderingContext2D, a: AllySummon, time: number): void {
    if (a.kind === 'teammate') {
      if (!activeTeammate(a)) return;
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.scale(.85, .85);
      ctx.save();
      ctx.translate(0, 13);
      ctx.scale(1, .58);
      ctx.rotate(a.facing);
      ctx.beginPath();
      ctx.arc(0, 0, 33, .32, Math.PI * 2 - .32);
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#103348';
      ctx.stroke();
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = '#82E9FF';
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(46, 0);
      ctx.lineTo(30, 10);
      ctx.lineTo(34, 0);
      ctx.lineTo(30, -10);
      ctx.closePath();
      ctx.fillStyle = a.attackAnim > .2 ? '#FFDA78' : '#82E9FF';
      ctx.fill();
      ctx.strokeStyle = '#103348';
      ctx.stroke();
      ctx.restore();
      this.drawWarrior(ctx, a, a.teammate.heroId, time);
      ctx.restore();
      return;
    }

    const bob = Math.abs(Math.sin(a.walkPhase)) * 4;
    ctx.save();
    ctx.translate(a.x, a.y);

    // Friendly cyan-gold ground aura
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(0, 13, 28, 15, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(18, 12, 8, 0.34)';
    ctx.beginPath();
    ctx.ellipse(2, 13, 24, 12, 0, 0, Math.PI * 2);
    ctx.fill();

    if (a.kind === 'xuanwu_card') {
      this.drawTortoiseBeast(ctx, 27, bob, time, a.hitFlash > 0 ? '#FFFFFF' : '#0369A1', '#38BDF8');
    } else {
      // Translucent jade-gold Warrior Illusion Clone!
      ctx.globalAlpha = 0.86;
      ctx.fillStyle = a.hitFlash > 0 ? '#FFFFFF' : a.color;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.roundRect(-15, -18 - bob, 30, 28, 9);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#F5B027';
      ctx.fillRect(-14, 0 - bob, 28, 5);
      this.drawExpressiveFace(ctx, 0, -29 - bob, 13, Math.cos(a.facing) * 2.5, {
        fierce: true,
        eyeColor: '#0284C7',
      });
      ctx.fillStyle = a.accentColor;
      ctx.beginPath();
      ctx.roundRect(-10, -47 - bob, 20, 9, 4);
      ctx.fill();
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    this.drawUnitHpBar(ctx, 0, -54, 52, a.hp / a.maxHp, '#38BDF8', a.name);
    ctx.restore();
  }

  /**
   * Enemies, Cavalry Horses, Epic Bosses & Five Mythic Divine Beasts
   */
  drawEnemy(ctx: CanvasRenderingContext2D, e: EnemyEntity, time: number, scale = 1): void {
    const pose = e.impactPose;
    const held = pose && pose.ageMs < pose.holdMs;
    if (held) e = { ...e, ...pose.animation, hitFlash: Math.max(e.hitFlash, 0.01) };
    const poseTime = held ? pose.time : time;
    ctx.save();
    ctx.translate(e.x, e.y);

    if (e.dying) {
      const t = Math.max(0, e.deathTimer / (e.isBoss ? 0.55 : 0.3));
      ctx.globalAlpha = t;
      ctx.rotate((1 - t) * 1.4);
      ctx.scale(0.75 + t * 0.25, 0.75 + t * 0.25);
    } else if (e.policy === 'stealth_assassin') {
      ctx.globalAlpha = 0.72 + Math.sin(time * 10) * 0.16;
    }

    const r = e.radius;
    const bob = Math.abs(Math.sin(e.walkPhase)) * (e.isBoss ? 5.5 : 4.0);

    // Boss pulsing crimson ground danger aura
    if (e.isBoss && !e.dying) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const pulse = 0.85 + Math.sin(time * 6) * 0.15;
      const g = ctx.createRadialGradient(0, r * 0.4, r * 0.4, 0, r * 0.4, r * 1.85 * pulse);
      g.addColorStop(0, 'rgba(239, 68, 68, 0.35)');
      g.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, r * 0.45, r * 1.85 * pulse, r * 1.1 * pulse, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Cast ground shadow
    ctx.fillStyle = 'rgba(18, 12, 8, 0.38)';
    ctx.beginPath();
    ctx.ellipse(3, r * 0.68, r * 1.15, r * 0.58, 0, 0, Math.PI * 2);
    ctx.fill();

    // Magic Immunity glowing violet-gold seal ring
    if (e.magicImmune && !e.dying) {
      ctx.strokeStyle = '#C084FC';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.ellipse(0, r * 0.52, r * 1.32, r * 0.78, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.save();
    if (pose) {
      const recoil = recoilScale(pose);
      ctx.translate(pose.dx * recoil, pose.dy * recoil);
    }
    ctx.strokeStyle = INK;
    ctx.lineWidth = e.isBoss ? 3.4 : 2.8;

    const fill = e.hitFlash > 0 ? '#FFFFFF' : e.color;
    if (e.spiritId === 'baihu' || e.templateId === 'wild_tiger') {
      this.drawTigerBeast(ctx, r, bob, poseTime, fill, e.accentColor);
    } else if (e.spiritId === 'xuanwu') {
      this.drawTortoiseBeast(ctx, r, bob, poseTime, fill, e.accentColor);
    } else if (e.spiritId === 'qinglong') {
      this.drawDragonBeast(ctx, r, bob, poseTime, fill, e.accentColor);
    } else if (e.spiritId === 'zhuque') {
      this.drawPhoenixBeast(ctx, r, bob, poseTime, fill, e.accentColor);
    } else if (e.spiritId === 'qilin') {
      this.drawQilinBeast(ctx, r, bob, poseTime, fill, e.accentColor);
    } else if (e.templateId === 'wild_boar') {
      this.drawWildBoar(ctx, r, bob, fill);
    } else if (e.policy === 'cavalry_charger' && !e.isBoss) {
      this.drawMountedCavalry(ctx, e, r, bob, poseTime);
    } else {
      this.drawWeiWarrior(ctx, e, r, bob, poseTime);
    }

    ctx.restore();

    // Status badges & HP bar
    if (!e.dying) {
      if (e.stunTimer > 0) {
        // Spinning golden dizzy stars!
        ctx.fillStyle = '#FDE047';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2;
        for (let i = 0; i < 3; i++) {
          const a = time * 8 + (i * Math.PI * 2) / 3;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * 16, -r * 1.75 + Math.sin(a) * 5, 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      } else if (e.silenceTimer > 0) {
        ctx.fillStyle = '#E879F9';
        ctx.font = '900 12px "Noto Sans SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('沉默', 0, -r * 1.85);
      }

      const healing = e.mysticHealing;
      const healingExhausted = healing !== undefined && healing.cap !== null && healing.received >= healing.cap;
      const barY = -r * 1.65 - (e.isBoss ? 22 : 10);
      const barWidth = e.isBoss ? 86 : 46;
      if (e.isBoss || e.hp < e.maxHp || e.isWild || healingExhausted) {
        this.drawUnitHpBar(
          ctx,
          0,
          barY,
          barWidth,
          e.hp / e.maxHp,
          e.isWild ? '#F59E0B' : '#EF4444',
          e.isBoss || e.isWild ? e.name : undefined,
        );
      }
      if (healingExhausted) {
        const x = barWidth / 2 + 4 / scale;
        ctx.globalAlpha = 1;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.font = `800 ${12 / scale}px "Noto Sans SC", sans-serif`;
        ctx.lineWidth = 3 / scale;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = INK;
        ctx.fillStyle = '#D1FAE5';
        ctx.strokeText('疗尽', x, barY + 4);
        ctx.fillText('疗尽', x, barY + 4);
      }
    }

    ctx.restore();
  }

  private drawMountedCavalry(
    ctx: CanvasRenderingContext2D,
    e: EnemyEntity,
    r: number,
    bob: number,
    time: number,
  ): void {
    const gallop = Math.sin(e.walkPhase * 1.4) * 7;
    const fill = e.hitFlash > 0 ? '#FFFFFF' : e.color;

    // Galloping Armored Warhorse Legs
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-10, 4 - bob * 0.5);
    ctx.lineTo(-14 - gallop, 16);
    ctx.moveTo(10, 4 - bob * 0.5);
    ctx.lineTo(14 + gallop, 16);
    ctx.stroke();

    // Muscular Armored Warhorse Body + Crimson Barding
    const horseGrad = ctx.createLinearGradient(-r, -12 - bob, r, 10 - bob);
    horseGrad.addColorStop(0, '#573624');
    horseGrad.addColorStop(1, '#2D1A10');
    ctx.fillStyle = horseGrad;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.ellipse(0, 0 - bob, r * 1.15, r * 0.65, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Steel horse chest-plate & saddle cloth
    ctx.fillStyle = '#7F1D1D';
    ctx.beginPath();
    ctx.roundRect(-r * 0.55, -r * 0.45 - bob, r * 1.1, r * 0.72, 6);
    ctx.fill();
    ctx.stroke();

    // Horse head & iron chamfron
    ctx.fillStyle = '#3E2518';
    ctx.beginPath();
    ctx.ellipse(r * 0.85, -r * 0.35 - bob, r * 0.44, r * 0.32, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#CBD5E1';
    ctx.fillRect(r * 0.78, -r * 0.52 - bob, 10, 6);

    // Armored Tiger-Leopard Rider on Saddle
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(-r * 0.48, -r * 1.12 - bob, r * 0.96, r * 0.86, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.arc(0, -r * 1.38 - bob, r * 0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Couched Crimson-Pennant War Lance!
    const sway = Math.sin(time * 8) * 3;
    ctx.strokeStyle = '#78350F';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-r * 0.4, -r * 0.72 - bob);
    ctx.lineTo(r * 1.75, -r * 0.55 - bob);
    ctx.stroke();
    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.moveTo(r * 1.15, -r * 0.6 - bob);
    ctx.lineTo(r * 1.5, -r * 0.25 + sway - bob);
    ctx.lineTo(r * 0.85, -r * 0.32 + sway - bob);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#F8FAFC';
    ctx.beginPath();
    ctx.moveTo(r * 1.65, -r * 0.65 - bob);
    ctx.lineTo(r * 2.05, -r * 0.54 - bob);
    ctx.lineTo(r * 1.65, -r * 0.43 - bob);
    ctx.closePath();
    ctx.fill();
  }

  private drawWeiWarrior(
    ctx: CanvasRenderingContext2D,
    e: EnemyEntity,
    r: number,
    bob: number,
    time: number,
  ): void {
    const fill = e.hitFlash > 0 ? '#FFFFFF' : e.color;
    const step = Math.sin(e.walkPhase) * 4.5;

    // Boss Dual Back War-Pennants (魏 flags!)
    if (e.isBoss) {
      const wave = Math.sin(time * 7) * 6;
      for (const side of [-1, 1]) {
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(side * r * 0.45, -r * 0.6 - bob);
        ctx.lineTo(side * r * 0.95, -r * 2.25 - bob);
        ctx.stroke();
        ctx.fillStyle = '#7F1D1D';
        ctx.beginPath();
        ctx.moveTo(side * r * 0.95, -r * 2.2 - bob);
        ctx.quadraticCurveTo(side * r * 1.45 + wave, -r * 2.05 - bob, side * r * 1.5 + wave, -r * 1.55 - bob);
        ctx.lineTo(side * r * 0.78, -r * 1.5 - bob);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }

    // Stepping armored boots
    ctx.fillStyle = '#1E1B18';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(-r * 0.35, r * 0.58 + step * 0.5, r * 0.28, r * 0.2, 0, 0, Math.PI * 2);
    ctx.ellipse(r * 0.35, r * 0.58 - step * 0.5, r * 0.28, r * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Volumetric Armored Torso
    const bodyGrad = ctx.createLinearGradient(-r * 0.8, -r * 0.65 - bob, r * 0.8, r * 0.6 - bob);
    bodyGrad.addColorStop(0, fill);
    bodyGrad.addColorStop(0.65, fill);
    bodyGrad.addColorStop(1, '#111827');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.roundRect(-r * 0.76, -r * 0.62 - bob, r * 1.52, r * 1.24, r * 0.34);
    ctx.fill();
    ctx.stroke();

    // Metallic chest trim & shoulder pads
    ctx.fillStyle = e.accentColor;
    ctx.fillRect(-r * 0.68, r * 0.1 - bob, r * 1.36, r * 0.2);
    ctx.beginPath();
    ctx.arc(-r * 0.76, -r * 0.38 - bob, r * 0.34, 0, Math.PI * 2);
    ctx.arc(r * 0.76, -r * 0.38 - bob, r * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Sculpted Head + Fierce Eyes
    if (e.policy === 'stealth_assassin') {
      // Hooded Violet Shadow Ninja Head with glowing yellow eyes!
      ctx.fillStyle = '#3B0764';
      ctx.beginPath();
      ctx.arc(0, -r * 0.96 - bob, r * 0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FDE047';
      ctx.beginPath();
      ctx.ellipse(-r * 0.22, -r * 0.94 - bob, 3.6, 2.2, 0.25, 0, Math.PI * 2);
      ctx.ellipse(r * 0.22, -r * 0.94 - bob, 3.6, 2.2, -0.25, 0, Math.PI * 2);
      ctx.fill();
    } else {
      this.drawExpressiveFace(ctx, 0, -r * 0.98 - bob, r * 0.56, Math.cos(e.facing) * 2.2, {
        fierce: true,
        eyeColor: e.isBoss ? '#DC2626' : '#1E1510',
        beard: e.isBoss ? 'black_wise' : 'none',
        blush: false,
      });

      // Armored Iron / Boss Horned War Helmet
      const helmGrad = ctx.createLinearGradient(0, -r * 1.65 - bob, 0, -r * 0.9 - bob);
      helmGrad.addColorStop(0, e.isBoss ? '#991B1B' : '#475569');
      helmGrad.addColorStop(1, e.isBoss ? '#450A0A' : '#1E293B');
      ctx.fillStyle = helmGrad;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, -r * 1.12 - bob, r * 0.6, Math.PI * 0.95, Math.PI * 2.05);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Class-Specific Iconic Equipment
    const swing = e.attackAnim > 0 ? Math.sin(e.attackAnim * Math.PI) * 0.9 : 0;
    if (e.isBoss) {
      // Grand Golden Horned Boss Crown + Massive Glowing Halberd/Greatsword
      ctx.fillStyle = '#F5B027';
      ctx.beginPath();
      ctx.moveTo(-r * 0.52, -r * 1.25 - bob);
      ctx.lineTo(-r * 1.12, -r * 2.15 - bob);
      ctx.lineTo(-r * 0.22, -r * 1.48 - bob);
      ctx.lineTo(0, -r * 2.0 - bob);
      ctx.lineTo(r * 0.22, -r * 1.48 - bob);
      ctx.lineTo(r * 1.12, -r * 2.15 - bob);
      ctx.lineTo(r * 0.52, -r * 1.25 - bob);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.save();
      ctx.translate(r * 0.72, -r * 0.15 - bob);
      ctx.rotate(-0.45 + swing);
      ctx.fillStyle = '#E2E8F0';
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.35);
      ctx.lineTo(r * 0.55, -r * 0.45);
      ctx.lineTo(0, r * 0.35);
      ctx.lineTo(-r * 0.22, -r * 0.45);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (e.policy === 'shield_front') {
      // Heavy Embossed Iron Tower Shield + Gladius
      const shGrad = ctx.createLinearGradient(-r * 1.25, -r * 0.5, -r * 0.45, r * 0.75);
      shGrad.addColorStop(0, '#64748B');
      shGrad.addColorStop(1, '#1E293B');
      ctx.fillStyle = shGrad;
      ctx.beginPath();
      ctx.roundRect(-r * 1.24, -r * 0.52 - bob, r * 0.82, r * 1.24, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#F5B027';
      ctx.beginPath();
      ctx.arc(-r * 0.83, r * 0.08 - bob, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (e.policy === 'ranged_kiter') {
      // Repeating Wooden Crossbow
      ctx.strokeStyle = '#D97706';
      ctx.lineWidth = 3.8;
      ctx.beginPath();
      ctx.arc(r * 0.82, -r * 0.1 - bob, r * 0.58, -1.1, 1.1);
      ctx.stroke();
      ctx.fillStyle = '#FEF08A';
      ctx.fillRect(r * 0.6, -r * 0.14 - bob, r * 0.85, 3.5);
    } else if (e.policy === 'stealth_assassin') {
      // Twin Curved Glowing Violet Shadow-Daggers
      ctx.fillStyle = '#DDD6FE';
      ctx.beginPath();
      ctx.moveTo(r * 0.65, -bob);
      ctx.quadraticCurveTo(r * 1.35, -10 - bob, r * 1.65, -4 - bob);
      ctx.lineTo(r * 0.85, 7 - bob);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (e.policy === 'mystic_support') {
      // Levitating Sorcerer Lantern Staff
      ctx.strokeStyle = '#78350F';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(r * 0.85, r * 0.5 - bob);
      ctx.lineTo(r * 0.92, -r * 1.3 - bob);
      ctx.stroke();
      ctx.fillStyle = '#F97316';
      ctx.beginPath();
      ctx.arc(r * 0.92, -r * 1.4 - bob, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  private drawTigerBeast(
    ctx: CanvasRenderingContext2D,
    r: number,
    bob: number,
    time: number,
    bodyColor: string,
    stripeColor: string,
  ): void {
    const tailWag = Math.sin(time * 6) * 10;
    // Swishing striped tail
    ctx.strokeStyle = INK;
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-r * 0.7, r * 0.1 - bob);
    ctx.quadraticCurveTo(-r * 1.45, -r * 0.35 + tailWag, -r * 1.25, -r * 0.95 + tailWag);
    ctx.stroke();
    ctx.strokeStyle = bodyColor;
    ctx.lineWidth = 5;
    ctx.stroke();

    // Muscular feline torso & paws
    const bGrad = ctx.createRadialGradient(-r * 0.2, -r * 0.35 - bob, 4, 0, -bob, r * 1.1);
    bGrad.addColorStop(0, '#FFFFFF');
    bGrad.addColorStop(0.65, bodyColor);
    bGrad.addColorStop(1, stripeColor === '#38BDF8' ? '#94A3B8' : '#9A3412');
    ctx.fillStyle = bGrad;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 0 - bob, r * 1.05, r * 0.76, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Paws
    ctx.fillStyle = bodyColor;
    ctx.beginPath();
    ctx.ellipse(-r * 0.55, r * 0.58 - bob * 0.3, r * 0.32, r * 0.22, 0, 0, Math.PI * 2);
    ctx.ellipse(r * 0.55, r * 0.58 - bob * 0.3, r * 0.32, r * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Rounded Tiger Ears & Fierce Sculpted Head
    ctx.beginPath();
    ctx.arc(-r * 0.62, -r * 0.98 - bob, r * 0.3, 0, Math.PI * 2);
    ctx.arc(r * 0.62, -r * 0.98 - bob, r * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = bGrad;
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.45 - bob, r * 0.84, r * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Iconic "王" Tiger Forehead Stripes
    ctx.strokeStyle = stripeColor === '#38BDF8' ? '#0284C7' : '#24140D';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-8, -r * 0.96 - bob);
    ctx.lineTo(8, -r * 0.96 - bob);
    ctx.moveTo(-10, -r * 0.78 - bob);
    ctx.lineTo(10, -r * 0.78 - bob);
    ctx.moveTo(0, -r * 1.02 - bob);
    ctx.lineTo(0, -r * 0.72 - bob);
    ctx.stroke();

    // Glowing fierce tiger eyes & fangs
    ctx.fillStyle = stripeColor === '#38BDF8' ? '#38BDF8' : '#FDE047';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(-r * 0.32, -r * 0.48 - bob, 5.5, 4, 0.25, 0, Math.PI * 2);
    ctx.ellipse(r * 0.32, -r * 0.48 - bob, 5.5, 4, -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FB7185';
    ctx.beginPath();
    ctx.moveTo(-5, -r * 0.24 - bob);
    ctx.lineTo(5, -r * 0.24 - bob);
    ctx.lineTo(0, -r * 0.12 - bob);
    ctx.closePath();
    ctx.fill();
  }

  private drawTortoiseBeast(
    ctx: CanvasRenderingContext2D,
    r: number,
    bob: number,
    time: number,
    shellColor: string,
    glowColor: string,
  ): void {
    // 4 Armored Legs
    ctx.fillStyle = '#0F766E';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    for (const [lx, ly] of [
      [-r * 0.78, r * 0.36],
      [r * 0.78, r * 0.36],
      [-r * 0.78, -r * 0.32],
      [r * 0.78, -r * 0.32],
    ]) {
      ctx.beginPath();
      ctx.ellipse(lx, ly - bob * 0.4, r * 0.32, r * 0.25, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Domed Obsidian-Sapphire Shell with Highlight
    const shGrad = ctx.createRadialGradient(-r * 0.28, -r * 0.3 - bob, 4, 0, -bob, r * 1.15);
    shGrad.addColorStop(0, glowColor);
    shGrad.addColorStop(0.45, shellColor);
    shGrad.addColorStop(1, '#082F49');
    ctx.fillStyle = shGrad;
    ctx.beginPath();
    ctx.ellipse(0, -bob, r * 1.08, r * 0.88, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Luminous Hexagonal Carapace Rune Plate
    ctx.strokeStyle = '#BAE6FD';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i;
      const hx = Math.cos(a) * r * 0.55;
      const hy = Math.sin(a) * r * 0.44 - 4 - bob;
      if (i === 0) ctx.moveTo(hx, hy);
      else ctx.lineTo(hx, hy);
    }
    ctx.closePath();
    ctx.stroke();

    // Rearing Spirit Serpent coiled beside Xuanwu's shell!
    const sway = Math.sin(time * 5) * 6;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 11;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(r * 0.5, -r * 0.3 - bob);
    ctx.quadraticCurveTo(r * 1.25 + sway, -r * 0.9 - bob, r * 0.8 + sway, -r * 1.45 - bob);
    ctx.stroke();
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 6.5;
    ctx.stroke();

    // Dragon-Turtle Armored Head
    ctx.fillStyle = '#0284C7';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.ellipse(0, r * 0.8 - bob, r * 0.42, r * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FDE047';
    ctx.beginPath();
    ctx.arc(-6, r * 0.82 - bob, 3.5, 0, Math.PI * 2);
    ctx.arc(6, r * 0.82 - bob, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawDragonBeast(
    ctx: CanvasRenderingContext2D,
    r: number,
    bob: number,
    time: number,
    bodyColor: string,
    glowColor: string,
  ): void {
    // 6-Segment Sinusoidally Undulating Serpentine Azure Dragon Body!
    for (let s = 5; s >= 1; s--) {
      const phase = time * 5.2 - s * 0.72;
      const sx = Math.sin(phase) * (r * 0.72);
      const sy = s * (r * 0.24) - r * 0.1 - bob;
      const sr = r * (0.64 - s * 0.06);
      const segGrad = ctx.createRadialGradient(sx - 4, sy - 4, 2, sx, sy, sr);
      segGrad.addColorStop(0, glowColor);
      segGrad.addColorStop(0.55, bodyColor);
      segGrad.addColorStop(1, '#064E3B');
      ctx.fillStyle = segGrad;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Majestic Horned Azure Dragon Head + Whiskers + Golden Antlers
    const headGrad = ctx.createRadialGradient(-6, -r * 0.55 - bob, 4, 0, -r * 0.35 - bob, r * 0.8);
    headGrad.addColorStop(0, '#6EE7B7');
    headGrad.addColorStop(0.55, bodyColor);
    headGrad.addColorStop(1, '#064E3B');
    ctx.fillStyle = headGrad;
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.35 - bob, r * 0.78, r * 0.66, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Branched Golden Antlers
    ctx.strokeStyle = '#FDE047';
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-10, -r * 0.88 - bob);
    ctx.lineTo(-24, -r * 1.55 - bob);
    ctx.moveTo(-16, -r * 1.18 - bob);
    ctx.lineTo(-28, -r * 1.25 - bob);
    ctx.moveTo(10, -r * 0.88 - bob);
    ctx.lineTo(24, -r * 1.55 - bob);
    ctx.moveTo(16, -r * 1.18 - bob);
    ctx.lineTo(28, -r * 1.25 - bob);
    ctx.stroke();

    // Flowing Dragon Whiskers
    const wWave = Math.sin(time * 7) * 5;
    ctx.strokeStyle = '#A7F3D0';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-14, -r * 0.15 - bob);
    ctx.quadraticCurveTo(-34, -r * 0.05 + wWave - bob, -44, -r * 0.3 + wWave - bob);
    ctx.moveTo(14, -r * 0.15 - bob);
    ctx.quadraticCurveTo(34, -r * 0.05 - wWave - bob, 44, -r * 0.3 - wWave - bob);
    ctx.stroke();

    // Luminous Golden Dragon Eyes
    ctx.fillStyle = '#FEF08A';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(-10, -r * 0.42 - bob, 6, 4, 0.25, 0, Math.PI * 2);
    ctx.ellipse(10, -r * 0.42 - bob, 6, 4, -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  private drawPhoenixBeast(
    ctx: CanvasRenderingContext2D,
    r: number,
    bob: number,
    time: number,
    bodyColor: string,
    flameColor: string,
  ): void {
    const flap = Math.sin(time * 9.5) * 14;
    // Radiant fiery halo behind phoenix
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(0, -12 - bob, 6, 0, -12 - bob, r * 1.75);
    g.addColorStop(0, 'rgba(253, 224, 71, 0.55)');
    g.addColorStop(0.55, 'rgba(239, 68, 68, 0.25)');
    g.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, -12 - bob, r * 1.75, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Trailing triple fiery tail plumes
    for (const side of [-1, 0, 1]) {
      ctx.fillStyle = side === 0 ? '#FDE047' : '#F97316';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(side * 6, 4 - bob);
      ctx.quadraticCurveTo(side * 22 + Math.sin(time * 8 + side) * 6, r * 0.9 - bob, side * 14, r * 1.25 - bob);
      ctx.quadraticCurveTo(side * 4, r * 0.7 - bob, side * 2, 4 - bob);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Sweeping Multi-Feathered Crimson-Gold Flapping Wings
    const wingGrad = ctx.createLinearGradient(-r * 1.8, -r - flap, r * 1.8, r * 0.4);
    wingGrad.addColorStop(0, '#FDE047');
    wingGrad.addColorStop(0.35, bodyColor);
    wingGrad.addColorStop(0.65, bodyColor);
    wingGrad.addColorStop(1, '#FDE047');
    ctx.fillStyle = wingGrad;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-6, -16 - bob);
    ctx.quadraticCurveTo(-r * 1.4, -r * 1.35 - flap, -r * 1.85, -r * 0.2 - flap * 0.5);
    ctx.lineTo(-r * 1.45, r * 0.25 - bob);
    ctx.lineTo(-r * 1.1, r * 0.05 - bob);
    ctx.lineTo(-r * 0.8, r * 0.42 - bob);
    ctx.lineTo(-6, 6 - bob);
    ctx.moveTo(6, -16 - bob);
    ctx.quadraticCurveTo(r * 1.4, -r * 1.35 - flap, r * 1.85, -r * 0.2 - flap * 0.5);
    ctx.lineTo(r * 1.45, r * 0.25 - bob);
    ctx.lineTo(r * 1.1, r * 0.05 - bob);
    ctx.lineTo(r * 0.8, r * 0.42 - bob);
    ctx.lineTo(6, 6 - bob);
    ctx.fill();
    ctx.stroke();

    // Sculpted Phoenix Body, Crown Crest & Golden Beak
    ctx.fillStyle = flameColor;
    ctx.beginPath();
    ctx.ellipse(0, -10 - bob, r * 0.58, r * 0.68, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.moveTo(-7, -4 - bob);
    ctx.lineTo(0, 12 - bob);
    ctx.lineTo(7, -4 - bob);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  private drawQilinBeast(
    ctx: CanvasRenderingContext2D,
    r: number,
    bob: number,
    time: number,
    bodyColor: string,
    goldColor: string,
  ): void {
    // Blazing Imperial Sun-Halo behind Qilin!
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.rotate(time * 0.8);
    ctx.strokeStyle = 'rgba(254, 240, 138, 0.72)';
    ctx.lineWidth = 4;
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.arc(0, -r * 0.3 - bob, r * 1.3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Flaming Golden Mane
    const maneGrad = ctx.createRadialGradient(0, -r * 0.3 - bob, r * 0.4, 0, -r * 0.3 - bob, r * 1.15);
    maneGrad.addColorStop(0, '#FEF08A');
    maneGrad.addColorStop(0.65, goldColor);
    maneGrad.addColorStop(1, '#EA580C');
    ctx.fillStyle = maneGrad;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    for (let i = 0; i < 12; i++) {
      const a = (Math.PI * 2 * i) / 12 + Math.sin(time * 5 + i) * 0.06;
      const rad = i % 2 === 0 ? r * 1.14 : r * 0.86;
      const px = Math.cos(a) * rad;
      const py = Math.sin(a) * rad * 0.92 - r * 0.28 - bob;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Golden-Scaled Qilin Head
    ctx.fillStyle = bodyColor;
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.28 - bob, r * 0.74, r * 0.68, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Twin Curved Imperial Horns
    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.moveTo(-14, -r * 0.82 - bob);
    ctx.quadraticCurveTo(-28, -r * 1.35 - bob, -18, -r * 1.72 - bob);
    ctx.lineTo(-4, -r * 0.92 - bob);
    ctx.moveTo(14, -r * 0.82 - bob);
    ctx.quadraticCurveTo(28, -r * 1.35 - bob, 18, -r * 1.72 - bob);
    ctx.lineTo(4, -r * 0.92 - bob);
    ctx.fill();
    ctx.stroke();

    // Radiant Eyes
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(-10, -r * 0.34 - bob, 6, 4.5, 0.2, 0, Math.PI * 2);
    ctx.ellipse(10, -r * 0.34 - bob, 6, 4.5, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  private drawWildBoar(
    ctx: CanvasRenderingContext2D,
    r: number,
    bob: number,
    bodyColor: string,
  ): void {
    const grad = ctx.createRadialGradient(-5, -8 - bob, 3, 0, -4 - bob, r * 1.15);
    grad.addColorStop(0, '#A16236');
    grad.addColorStop(0.65, bodyColor);
    grad.addColorStop(1, '#432412');
    ctx.fillStyle = grad;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.ellipse(0, -4 - bob, r * 1.08, r * 0.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Bristled spine mohawk
    ctx.fillStyle = '#3B2316';
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.72 - bob, r * 0.45, r * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Snout & curved ivory tusks
    ctx.fillStyle = '#FDBA74';
    ctx.beginPath();
    ctx.ellipse(0, 6 - bob, 10, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFFBEB';
    ctx.beginPath();
    ctx.moveTo(-10, 6 - bob);
    ctx.quadraticCurveTo(-19, 0 - bob, -16, -8 - bob);
    ctx.lineTo(-6, 1 - bob);
    ctx.moveTo(10, 6 - bob);
    ctx.quadraticCurveTo(19, 0 - bob, 16, -8 - bob);
    ctx.lineTo(6, 1 - bob);
    ctx.fill();
    ctx.stroke();

    // Fierce eyes
    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.arc(-7, -7 - bob, 3.2, 0, Math.PI * 2);
    ctx.arc(7, -7 - bob, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  /**
   * Polished Clash-Style Beveled Health Bar with Crisp Typography
   */
  drawUnitHpBar(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    ratio: number,
    fillColor: string,
    label?: string,
  ): void {
    const clamped = Math.max(0, Math.min(1, ratio));
    const h = 8;
    if (label) {
      ctx.font = '800 12px "Noto Sans SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3.5;
      ctx.lineJoin = 'round';
      ctx.strokeText(label, x, y - 5);
      ctx.fillStyle = '#FFF7E0';
      ctx.fillText(label, x, y - 5);
    }

    // Outer recessed wood/iron frame
    ctx.fillStyle = '#1D110A';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y, w, h, 4);
    ctx.fill();
    ctx.stroke();

    if (clamped > 0) {
      const fillW = Math.max(3, (w - 2) * clamped);
      ctx.fillStyle = fillColor;
      ctx.beginPath();
      ctx.roundRect(x - w / 2 + 1, y + 1, fillW, h - 2, 3);
      ctx.fill();

      // Glossy top specular strip on HP bar (Supercell style!)
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.fillRect(x - w / 2 + 2, y + 1.5, Math.max(1, fillW - 2), 2);
    }
  }
}
