import {
  KONGMING_POS,
  STEALTH_LEFT_WAYPOINTS,
  STEALTH_RIGHT_WAYPOINTS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  ZONE_WARPS,
} from '../engine/data';
import { GameState } from '../engine/types';

const INK = '#24140D';

// Deterministic hash for organic hand-painted diorama variation
function hash2(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothNoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x: number, y: number): number {
  return (
    smoothNoise(x, y) * 0.55 +
    smoothNoise(x * 2.1 + 11.3, y * 2.1 + 7.7) * 0.3 +
    smoothNoise(x * 4.3 + 23.1, y * 4.3 + 19.4) * 0.15
  );
}

export class TerrainRenderer {
  private terrainCache: HTMLCanvasElement | null = null;
  private glowSprite: HTMLCanvasElement | null = null;

  private getGlowSprite(): HTMLCanvasElement {
    if (this.glowSprite) return this.glowSprite;
    const g = document.createElement('canvas');
    g.width = 96;
    g.height = 96;
    const gctx = g.getContext('2d')!;
    const grad = gctx.createRadialGradient(48, 48, 2, 48, 48, 46);
    grad.addColorStop(0, 'rgba(255, 224, 110, 0.5)');
    grad.addColorStop(0.5, 'rgba(249, 115, 22, 0.2)');
    grad.addColorStop(1, 'rgba(249, 115, 22, 0)');
    gctx.fillStyle = grad;
    gctx.fillRect(0, 0, 96, 96);
    this.glowSprite = g;
    return g;
  }

  ensureTerrainCache(): HTMLCanvasElement {
    if (this.terrainCache) return this.terrainCache;

    const c = document.createElement('canvas');
    c.width = WORLD_WIDTH;
    c.height = WORLD_HEIGHT;
    const ctx = c.getContext('2d')!;

    // 1. Rich painterly Shu mountain meadow base with organic sunlight & shadow pockets
    this.paintMeadowBase(ctx);

    // 2. Sculpted 3D-extruded natural cliff plateaus for all 4 adventure wings
    this.drawOrganicPlateau(ctx, {
      cx: 415,
      cy: 515,
      rx: 345,
      ry: 325,
      topLight: '#8CB55A',
      topDark: '#6A9345',
      rimGrass: '#9EC968',
      cliffLight: '#7D634A',
      cliffDark: '#523E2E',
      seed: 11,
      signTitle: '西翼 · 猎户村',
      signAccent: '#4ADE80',
    });

    this.drawOrganicPlateau(ctx, {
      cx: 445,
      cy: 1335,
      rx: 335,
      ry: 255,
      topLight: '#C9AA79',
      topDark: '#A58355',
      rimGrass: '#DEC293',
      cliffLight: '#816244',
      cliffDark: '#563D28',
      seed: 23,
      signTitle: '西南 · 孟达新城 & 观星台',
      signAccent: '#FBBF24',
    });

    this.drawOrganicPlateau(ctx, {
      cx: 2010,
      cy: 1170,
      rx: 355,
      ry: 475,
      topLight: '#4C927E',
      topDark: '#356E61',
      rimGrass: '#6CB89E',
      cliffLight: '#3B5C5A',
      cliffDark: '#233B3D',
      seed: 37,
      signTitle: '东翼 · 五灵神兽秘境',
      signAccent: '#38BDF8',
    });

    this.drawOrganicPlateau(ctx, {
      cx: 2005,
      cy: 390,
      rx: 345,
      ry: 275,
      topLight: '#595575',
      topDark: '#3D3954',
      rimGrass: '#777199',
      cliffLight: '#3C3650',
      cliffDark: '#252034',
      seed: 53,
      signTitle: '东北 · 上古英灵墓穴',
      signAccent: '#C084FC',
    });

    // 3. Hand-laid stone mountain footpaths connecting Jiange Pass to every wing
    this.drawFlagstoneRoad(
      ctx,
      [
        { x: 1110, y: 1215 },
        { x: 840, y: 1272 },
        { x: 560, y: 1320 },
      ],
      56,
    );
    this.drawFlagstoneRoad(
      ctx,
      [
        { x: 1110, y: 805 },
        { x: 790, y: 605 },
        { x: 470, y: 455 },
      ],
      52,
    );
    this.drawFlagstoneRoad(
      ctx,
      [
        { x: 1290, y: 1085 },
        { x: 1625, y: 1045 },
        { x: 1895, y: 1020 },
      ],
      56,
    );
    this.drawFlagstoneRoad(
      ctx,
      [
        { x: 1290, y: 505 },
        { x: 1640, y: 425 },
        { x: 1885, y: 405 },
      ],
      52,
    );

    // 4. Shadow Assassin flanking cliffside mountain ledges
    this.drawStealthTrail(ctx, STEALTH_LEFT_WAYPOINTS);
    this.drawStealthTrail(ctx, STEALTH_RIGHT_WAYPOINTS);

    // 5. Sparkling Shu Mountain Stream & Wooden Footbridge
    this.drawMountainStream(ctx);

    // 6. Heroic Centerpiece: 剑阁雄关 (Jiange Pass, Wei Gate, Mid-Walls, Kongming Jade Altar, Blacksmith Hearth)
    this.drawJiangeMainPass(ctx);
    this.drawBlacksmithForgeYard(ctx, 1020, 1285);

    // 7. Rich 2.5D Architecture & Regional Landmarks
    this.drawVillageArchitecture(ctx);
    this.drawNewCityArchitecture(ctx);
    this.drawFiveBeastsBiomes(ctx);
    this.drawAncientTombsDecor(ctx);

    // 8. Layered Mountain Pines, Flowering Shrubs & Mossy Granite Boulders
    this.drawFoliageAndRocks(ctx);

    // 9. Diagonal warm sunlight rays baked subtly into terrain + Carved Wooden Tabletop Diorama Frame
    this.drawSunShaftsAndFrame(ctx);

    this.terrainCache = c;
    return c;
  }

  private paintMeadowBase(ctx: CanvasRenderingContext2D): void {
    // Rich sunlit celadon-emerald vertical gradient
    const bgGrad = ctx.createLinearGradient(0, 0, WORLD_WIDTH * 0.25, WORLD_HEIGHT);
    bgGrad.addColorStop(0, '#5B9248');
    bgGrad.addColorStop(0.45, '#68A150');
    bgGrad.addColorStop(0.85, '#4F8442');
    bgGrad.addColorStop(1, '#3F6E39');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    // Organic painterly color patches (Clash Royale / Kingdom Rush hand-painted meadow feel)
    const step = 48;
    for (let gy = 0; gy < WORLD_HEIGHT; gy += step) {
      for (let gx = 0; gx < WORLD_WIDTH; gx += step) {
        const n = fbm(gx / 240, gy / 240);
        if (n > 0.56) {
          ctx.fillStyle = `rgba(176, 224, 108, ${((n - 0.56) * 0.36).toFixed(3)})`;
          ctx.beginPath();
          ctx.ellipse(gx + 24, gy + 24, 42, 32, (n - 0.5) * 2, 0, Math.PI * 2);
          ctx.fill();
        } else if (n < 0.44) {
          ctx.fillStyle = `rgba(34, 72, 42, ${((0.44 - n) * 0.4).toFixed(3)})`;
          ctx.beginPath();
          ctx.ellipse(gx + 24, gy + 24, 46, 34, n * 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Subtle contoured hillside terraces
    ctx.strokeStyle = 'rgba(255, 248, 205, 0.08)';
    ctx.lineWidth = 14;
    for (let y = 110; y < WORLD_HEIGHT; y += 140) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 0; x <= WORLD_WIDTH; x += 160) {
        ctx.lineTo(x, y + Math.sin(x * 0.006 + y * 0.01) * 18);
      }
      ctx.stroke();
    }

    // Painterly grass blade clumps & wildflowers
    for (let i = 0; i < 420; i++) {
      const gx = 60 + hash2(i, 1.3) * (WORLD_WIDTH - 120);
      const gy = 60 + hash2(i, 7.9) * (WORLD_HEIGHT - 120);
      if (gx > 1030 && gx < 1370) continue;

      const scale = 0.75 + hash2(i, 3.7) * 0.65;
      // Soft dark shadow dot beneath grass tuft
      ctx.fillStyle = 'rgba(28, 56, 26, 0.28)';
      ctx.beginPath();
      ctx.ellipse(gx, gy + 2, 7 * scale, 3 * scale, 0, 0, Math.PI * 2);
      ctx.fill();

      // 3-blade stylized grass fan
      ctx.strokeStyle = i % 3 === 0 ? '#7EC259' : '#3C6E35';
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.quadraticCurveTo(gx - 4 * scale, gy - 6 * scale, gx - 7 * scale, gy - 9 * scale);
      ctx.moveTo(gx, gy);
      ctx.quadraticCurveTo(gx + 1, gy - 8 * scale, gx + 1 * scale, gy - 12 * scale);
      ctx.moveTo(gx, gy);
      ctx.quadraticCurveTo(gx + 4 * scale, gy - 6 * scale, gx + 7 * scale, gy - 8 * scale);
      ctx.stroke();

      // Tiny bright mountain wildflowers on 22% of clumps
      if (i % 5 === 0) {
        const flowerColors = ['#FEF08A', '#FFF7ED', '#FDA4AF', '#BAE6FD'];
        ctx.fillStyle = flowerColors[i % flowerColors.length];
        ctx.beginPath();
        ctx.arc(gx + 6 * scale, gy - 5 * scale, 2.6, 0, Math.PI * 2);
        ctx.arc(gx - 5 * scale, gy - 3 * scale, 2.0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private buildOrganicPolygon(
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    seed: number,
    segments = 28,
  ): { x: number; y: number }[] {
    const pts: { x: number; y: number }[] = [];
    for (let i = 0; i < segments; i++) {
      const a = (Math.PI * 2 * i) / segments;
      // Squircle-ish natural mountain plateau with subtle rocky bumpiness
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      const sq = 1 / Math.pow(Math.pow(Math.abs(cos), 3.4) + Math.pow(Math.abs(sin), 3.4), 1 / 3.4);
      const bump = 0.94 + Math.sin(a * 5 + seed) * 0.035 + Math.cos(a * 9 - seed * 2) * 0.025;
      pts.push({
        x: cx + cos * rx * sq * 0.86 * bump,
        y: cy + sin * ry * sq * 0.86 * bump,
      });
    }
    return pts;
  }

  private traceSmoothClosed(ctx: CanvasRenderingContext2D, pts: { x: number; y: number }[], dy = 0, dx = 0): void {
    const n = pts.length;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const curr = pts[i];
      const next = pts[(i + 1) % n];
      const mx = (curr.x + next.x) * 0.5 + dx;
      const my = (curr.y + next.y) * 0.5 + dy;
      if (i === 0) {
        const prev = pts[n - 1];
        ctx.moveTo((prev.x + curr.x) * 0.5 + dx, (prev.y + curr.y) * 0.5 + dy);
      }
      ctx.quadraticCurveTo(curr.x + dx, curr.y + dy, mx, my);
    }
    ctx.closePath();
  }

  private drawOrganicPlateau(
    ctx: CanvasRenderingContext2D,
    cfg: {
      cx: number;
      cy: number;
      rx: number;
      ry: number;
      topLight: string;
      topDark: string;
      rimGrass: string;
      cliffLight: string;
      cliffDark: string;
      seed: number;
      signTitle: string;
      signAccent: string;
    },
  ): void {
    const pts = this.buildOrganicPolygon(cfg.cx, cfg.cy, cfg.rx, cfg.ry, cfg.seed);

    // 1. Deep soft ambient-occlusion drop shadow onto valley floor
    ctx.save();
    this.traceSmoothClosed(ctx, pts, 34, 14);
    ctx.fillStyle = 'rgba(18, 12, 8, 0.34)';
    ctx.fill();

    // 2. 3D Extruded Rocky Cliff Skirt
    this.traceSmoothClosed(ctx, pts, 22, 0);
    const cliffGrad = ctx.createLinearGradient(
      cfg.cx,
      cfg.cy - cfg.ry,
      cfg.cx,
      cfg.cy + cfg.ry + 24,
    );
    cliffGrad.addColorStop(0, cfg.cliffLight);
    cliffGrad.addColorStop(1, cfg.cliffDark);
    ctx.fillStyle = cliffGrad;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.stroke();

    // Cliff vertical stone strata ribs along southern face
    ctx.save();
    ctx.clip();
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (p.y > cfg.cy - 20) {
        ctx.strokeStyle = i % 2 === 0 ? 'rgba(255, 240, 210, 0.14)' : 'rgba(18, 10, 6, 0.25)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - 4);
        ctx.lineTo(p.x + (hash2(i, cfg.seed) - 0.5) * 10, p.y + 24);
        ctx.stroke();
      }
    }
    ctx.restore();

    // 3. Top Plateau Surface with Painterly Radial Gradient & Surface Micro-Detail
    this.traceSmoothClosed(ctx, pts, 0, 0);
    const topGrad = ctx.createRadialGradient(
      cfg.cx - cfg.rx * 0.25,
      cfg.cy - cfg.ry * 0.25,
      30,
      cfg.cx,
      cfg.cy,
      Math.max(cfg.rx, cfg.ry) * 1.1,
    );
    topGrad.addColorStop(0, cfg.topLight);
    topGrad.addColorStop(1, cfg.topDark);
    ctx.fillStyle = topGrad;
    ctx.fill();

    // Clipped internal surface texture (dappled stone/earth flecks + inner sunlit rim)
    ctx.save();
    ctx.clip();
    for (let i = 0; i < 65; i++) {
      const px = cfg.cx + (hash2(i, cfg.seed + 1) - 0.5) * cfg.rx * 1.75;
      const py = cfg.cy + (hash2(i, cfg.seed + 2) - 0.5) * cfg.ry * 1.75;
      const rad = 14 + hash2(i, cfg.seed + 3) * 34;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 248, 220, 0.08)' : 'rgba(26, 18, 12, 0.07)';
      ctx.beginPath();
      ctx.ellipse(px, py, rad, rad * 0.65, hash2(i, cfg.seed + 4) * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    // Warm sunlit inner bevel highlight on top-left rim
    ctx.strokeStyle = cfg.rimGrass;
    ctx.lineWidth = 8;
    ctx.globalAlpha = 0.55;
    this.traceSmoothClosed(ctx, pts, 4, 4);
    ctx.stroke();
    ctx.restore();

    // Crisp cartoon sepia border around plateau rim
    this.traceSmoothClosed(ctx, pts, 0, 0);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.5;
    ctx.stroke();

    // Hanging moss / grass overhang tufts along bottom edge
    ctx.fillStyle = cfg.rimGrass;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    for (let i = 0; i < pts.length; i += 2) {
      const p = pts[i];
      if (p.y > cfg.cy + cfg.ry * 0.35) {
        ctx.beginPath();
        ctx.moveTo(p.x - 10, p.y - 2);
        ctx.quadraticCurveTo(p.x, p.y + 11, p.x + 10, p.y - 2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }

    // Carved Wooden Banner Plaque at North Edge of Plateau (replaces ugly raw grey text!)
    const px = cfg.cx;
    const py = cfg.cy - cfg.ry * 0.78;
    ctx.font = '800 18px "Noto Sans SC", sans-serif';
    const textW = ctx.measureText(cfg.signTitle).width;
    const plaqueW = textW + 38;
    const plaqueH = 34;

    ctx.fillStyle = 'rgba(18, 10, 6, 0.32)';
    ctx.beginPath();
    ctx.roundRect(px - plaqueW / 2 + 3, py - plaqueH / 2 + 5, plaqueW, plaqueH, 9);
    ctx.fill();

    const pGrad = ctx.createLinearGradient(px, py - plaqueH / 2, px, py + plaqueH / 2);
    pGrad.addColorStop(0, '#5A3620');
    pGrad.addColorStop(1, '#3A2113');
    ctx.fillStyle = pGrad;
    ctx.strokeStyle = '#C89B54';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(px - plaqueW / 2, py - plaqueH / 2, plaqueW, plaqueH, 8);
    ctx.fill();
    ctx.stroke();

    // Gold rivets
    ctx.fillStyle = cfg.signAccent;
    ctx.beginPath();
    ctx.arc(px - plaqueW / 2 + 10, py, 3, 0, Math.PI * 2);
    ctx.arc(px + plaqueW / 2 - 10, py, 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FFF5DC';
    ctx.fillText(cfg.signTitle, px, py + 1);
    ctx.restore();
  }

  private drawFlagstoneRoad(
    ctx: CanvasRenderingContext2D,
    pts: { x: number; y: number }[],
    width: number,
  ): void {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Outer recessed earthen shoulder
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.strokeStyle = 'rgba(42, 26, 16, 0.45)';
    ctx.lineWidth = width + 14;
    ctx.stroke();

    // Packed dirt bed
    ctx.strokeStyle = '#8E704C';
    ctx.lineWidth = width + 6;
    ctx.stroke();

    // Sunlit sandstone path body
    ctx.strokeStyle = '#CEB58A';
    ctx.lineWidth = width - 4;
    ctx.stroke();

    // Individual hand-placed stepping stones along each segment
    for (let s = 0; s < pts.length - 1; s++) {
      const a = pts[s];
      const b = pts[s + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);
      const count = Math.floor(len / 28);
      for (let i = 0; i <= count; i++) {
        const t = i / Math.max(1, count);
        const cx = a.x + dx * t;
        const cy = a.y + dy * t;
        const sideOffset = (i % 2 === 0 ? -1 : 1) * (width * 0.16);
        const nx = -Math.sin(ang) * sideOffset;
        const ny = Math.cos(ang) * sideOffset;
        const sw = 18 + hash2(s * 31 + i, 2.1) * 12;
        const sh = 14 + hash2(s * 31 + i, 5.4) * 9;

        ctx.save();
        ctx.translate(cx + nx, cy + ny);
        ctx.rotate(ang + (hash2(i, s + 9) - 0.5) * 0.25);
        ctx.fillStyle = i % 3 === 0 ? '#DFC9A1' : i % 3 === 1 ? '#D3BA8E' : '#C7AC7E';
        ctx.strokeStyle = 'rgba(72, 49, 28, 0.55)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.roundRect(-sw / 2, -sh / 2, sw, sh, 5);
        ctx.fill();
        ctx.stroke();
        // Top highlight glint
        ctx.fillStyle = 'rgba(255, 250, 232, 0.32)';
        ctx.fillRect(-sw / 2 + 2, -sh / 2 + 2, sw - 4, 3);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  private drawStealthTrail(ctx: CanvasRenderingContext2D, pts: { x: number; y: number }[]): void {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Subtle shaded earthen ambush gully
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.strokeStyle = 'rgba(32, 44, 28, 0.32)';
    ctx.lineWidth = 22;
    ctx.stroke();

    // Organic weathered dark-slate stepping stones with faint violet shadow-assassin warning rune tint
    for (let s = 0; s < pts.length - 1; s++) {
      const a = pts[s];
      const b = pts[s + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      const steps = Math.max(2, Math.floor(len / 34));
      for (let i = 0; i < steps; i++) {
        const t = i / steps;
        const sx = a.x + dx * t + (i % 2 === 0 ? -4 : 4);
        const sy = a.y + dy * t;
        ctx.fillStyle = 'rgba(66, 56, 78, 0.72)';
        ctx.strokeStyle = 'rgba(28, 18, 36, 0.55)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(sx, sy, 8, 5.5, (i % 3) * 0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Faint mystic violet glyph speck every 3rd stone
        if (i % 3 === 0) {
          ctx.fillStyle = 'rgba(192, 132, 252, 0.55)';
          ctx.beginPath();
          ctx.arc(sx, sy, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  private drawMountainStream(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    // Soft riverbank mud/sand edge
    ctx.fillStyle = '#8B7958';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(1430, 1465);
    ctx.bezierCurveTo(1560, 1445, 1695, 1495, 1715, 1605);
    ctx.bezierCurveTo(1735, 1710, 1630, 1768, 1515, 1765);
    ctx.bezierCurveTo(1405, 1762, 1365, 1660, 1390, 1560);
    ctx.bezierCurveTo(1400, 1515, 1405, 1475, 1430, 1465);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Rich graded mountain turquoise water
    const waterGrad = ctx.createRadialGradient(1535, 1585, 25, 1550, 1615, 185);
    waterGrad.addColorStop(0, '#5EEAD4');
    waterGrad.addColorStop(0.45, '#0EA5E9');
    waterGrad.addColorStop(1, '#1E4E79');
    ctx.fillStyle = waterGrad;
    ctx.beginPath();
    ctx.moveTo(1442, 1478);
    ctx.bezierCurveTo(1558, 1462, 1680, 1506, 1698, 1605);
    ctx.bezierCurveTo(1715, 1698, 1622, 1752, 1518, 1750);
    ctx.bezierCurveTo(1420, 1748, 1384, 1656, 1406, 1564);
    ctx.bezierCurveTo(1414, 1525, 1420, 1488, 1442, 1478);
    ctx.closePath();
    ctx.fill();

    // Floating emerald lily pads & pink lotus
    const pads = [
      { x: 1472, y: 1545, r: 16, bloom: true },
      { x: 1498, y: 1564, r: 12, bloom: false },
      { x: 1625, y: 1672, r: 18, bloom: true },
      { x: 1602, y: 1692, r: 13, bloom: false },
    ];
    for (const p of pads) {
      ctx.fillStyle = '#15803D';
      ctx.strokeStyle = '#0F3D24';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0.3, Math.PI * 2 - 0.2);
      ctx.lineTo(p.x, p.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (p.bloom) {
        ctx.fillStyle = '#FDA4AF';
        for (let k = 0; k < 5; k++) {
          const a = (Math.PI * 2 * k) / 5;
          ctx.beginPath();
          ctx.ellipse(p.x + Math.cos(a) * 5, p.y + Math.sin(a) * 5, 4.5, 2.5, a, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#FDE047';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawJiangeMainPass(ctx: CanvasRenderingContext2D): void {
    // 1. Cast shadow beneath canyon causeway
    ctx.fillStyle = 'rgba(18, 12, 8, 0.34)';
    ctx.beginPath();
    ctx.roundRect(1086, 98, 250, 1378, 28);
    ctx.fill();

    // 2. Sculpted Stone Parapet Walls flanking the pass
    const wallGrad = ctx.createLinearGradient(1072, 0, 1328, 0);
    wallGrad.addColorStop(0, '#5E4934');
    wallGrad.addColorStop(0.12, '#8F7352');
    wallGrad.addColorStop(0.5, '#765D42');
    wallGrad.addColorStop(0.88, '#8F7352');
    wallGrad.addColorStop(1, '#4E3B2A');
    ctx.fillStyle = wallGrad;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(1072, 86, 256, 1380, 22);
    ctx.fill();
    ctx.stroke();

    // 3. Sunlit Hand-Laid Sandstone Flagstone Roadway
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(1094, 98, 212, 1348, 16);
    ctx.fillStyle = '#C9B186';
    ctx.fill();
    ctx.clip();

    // Hand-laid staggered ashlar sandstone flagstones
    const rowH = 38;
    for (let row = 0; row < 36; row++) {
      const ry = 100 + row * rowH;
      const cols = row % 2 === 0 ? 4 : 5;
      const offsetX = row % 2 === 0 ? 0 : -16;
      const tileW = 224 / cols;
      for (let col = 0; col <= cols; col++) {
        const rx = 1092 + offsetX + col * tileW;
        const shade = hash2(col * 7 + row, row * 13);
        ctx.fillStyle =
          shade > 0.68
            ? '#DFC99E'
            : shade > 0.36
              ? '#D3BA8E'
              : '#C3A87C';
        ctx.strokeStyle = 'rgba(84, 59, 34, 0.45)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(rx + 2, ry + 2, tileW - 4, rowH - 4, 4);
        ctx.fill();
        ctx.stroke();

        // Crisp top-left sunlit stone chamfer
        ctx.fillStyle = 'rgba(255, 251, 232, 0.28)';
        ctx.fillRect(rx + 4, ry + 4, tileW - 10, 3);
      }
    }

    // Subtle crimson-gold imperial center runner carpet strip down the approach to Kongming
    const carpetGrad = ctx.createLinearGradient(1176, 0, 1224, 0);
    carpetGrad.addColorStop(0, 'rgba(138, 34, 28, 0.14)');
    carpetGrad.addColorStop(0.5, 'rgba(180, 48, 38, 0.22)');
    carpetGrad.addColorStop(1, 'rgba(138, 34, 28, 0.14)');
    ctx.fillStyle = carpetGrad;
    ctx.fillRect(1176, 180, 48, 1080);
    ctx.strokeStyle = 'rgba(245, 176, 39, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(1178, 180);
    ctx.lineTo(1178, 1260);
    ctx.moveTo(1222, 180);
    ctx.lineTo(1222, 1260);
    ctx.stroke();

    // Inner parapet cast shadow along left edge
    ctx.fillStyle = 'rgba(34, 20, 12, 0.16)';
    ctx.fillRect(1094, 98, 14, 1348);
    ctx.restore();

    // Parapet stone merlons & recessed masonry joints on left and right rims
    ctx.fillStyle = '#9C8362';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5;
    for (let y = 160; y < 1340; y += 64) {
      for (const bx of [1074, 1308]) {
        ctx.beginPath();
        ctx.roundRect(bx, y, 18, 36, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,248,225,0.28)';
        ctx.fillRect(bx + 2, y + 2, 14, 5);
        ctx.fillStyle = '#9C8362';
      }
    }

    // 4. Mid-Pass Fortified Jiange Vermilion Gate Bastions (y=740..810)
    for (const side of [-1, 1]) {
      const bx = side < 0 ? 1002 : 1316;
      const by = 744;
      ctx.save();
      ctx.fillStyle = 'rgba(18, 10, 6, 0.34)';
      ctx.beginPath();
      ctx.roundRect(bx + 5, by + 12, 86, 62, 10);
      ctx.fill();

      // Stone base block
      ctx.fillStyle = '#7D6A56';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.roundRect(bx, by + 14, 84, 52, 8);
      ctx.fill();
      ctx.stroke();

      // Vermilion fortified wall face
      const vGrad = ctx.createLinearGradient(bx, by, bx, by + 44);
      vGrad.addColorStop(0, '#B83227');
      vGrad.addColorStop(1, '#7A1C16');
      ctx.fillStyle = vGrad;
      ctx.beginPath();
      ctx.roundRect(bx + 4, by, 76, 44, 6);
      ctx.fill();
      ctx.stroke();

      // Timber beam + brass studs
      ctx.fillStyle = '#F5B027';
      ctx.fillRect(bx + 8, by + 10, 68, 5);
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.arc(bx + 16 + i * 17, by + 28, 3, 0, Math.PI * 2);
        ctx.fill();
      }
      // Upturned golden-tile parapet roof cap
      ctx.fillStyle = '#D4942A';
      ctx.beginPath();
      ctx.moveTo(bx - 10, by + 4);
      ctx.quadraticCurveTo(bx + 42, by - 22, bx + 94, by + 4);
      ctx.lineTo(bx + 82, by + 10);
      ctx.lineTo(bx + 2, by + 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 5. Grand North Wei Siege Gatehouse (`魏军进攻口`)
    this.drawWeiWarGate(ctx, 1200, 96);

    // 6. Kongming's Multi-Tiered Octagonal Jade & Marble Bagua Terrace
    this.drawKongmingAltar(ctx, KONGMING_POS.x, KONGMING_POS.y);
  }

  private drawWeiWarGate(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
    ctx.save();
    ctx.translate(cx, cy);

    // Drop shadow
    ctx.fillStyle = 'rgba(15, 10, 8, 0.42)';
    ctx.beginPath();
    ctx.roundRect(-156, -16, 312, 74, 14);
    ctx.fill();

    // Twin Iron-Slate Bastion Pillars
    for (const sx of [-128, 128]) {
      const pGrad = ctx.createLinearGradient(sx - 28, -32, sx + 28, 38);
      pGrad.addColorStop(0, '#475569');
      pGrad.addColorStop(1, '#1E293B');
      ctx.fillStyle = pGrad;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.roundRect(sx - 28, -32, 56, 76, 8);
      ctx.fill();
      ctx.stroke();

      // Pillar glazed dark-indigo roof cap
      ctx.fillStyle = '#25396B';
      ctx.beginPath();
      ctx.moveTo(sx - 38, -28);
      ctx.quadraticCurveTo(sx, -56, sx + 38, -28);
      ctx.lineTo(sx + 28, -20);
      ctx.lineTo(sx - 28, -20);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Central Archway Beam & Dark Spiked Portcullis
    const beamGrad = ctx.createLinearGradient(0, -34, 0, 32);
    beamGrad.addColorStop(0, '#334878');
    beamGrad.addColorStop(1, '#1B2848');
    ctx.fillStyle = beamGrad;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(-108, -30, 216, 62, 10);
    ctx.fill();
    ctx.stroke();

    // Spiked Iron Portcullis teeth under arch
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(-84, 18, 168, 14);
    ctx.fillStyle = '#94A3B8';
    for (let x = -74; x <= 74; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x - 5, 22);
      ctx.lineTo(x, 36);
      ctx.lineTo(x + 5, 22);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Sweeping Curved War-Gate Pagoda Roof
    const roofGrad = ctx.createLinearGradient(0, -64, 0, -24);
    roofGrad.addColorStop(0, '#1D335F');
    roofGrad.addColorStop(1, '#3B5998');
    ctx.fillStyle = roofGrad;
    ctx.beginPath();
    ctx.moveTo(-132, -24);
    ctx.quadraticCurveTo(0, -68, 132, -24);
    ctx.lineTo(112, -16);
    ctx.lineTo(-112, -16);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Gold Plaque Title
    ctx.fillStyle = '#1E1410';
    ctx.strokeStyle = '#F5B027';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(-78, -14, 156, 30, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FDE047';
    ctx.font = '900 18px "Noto Sans SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('魏 军 进 攻 口', 0, 2);
    ctx.restore();
  }

  private drawKongmingAltar(ctx: CanvasRenderingContext2D, kx: number, ky: number): void {
    ctx.save();
    ctx.translate(kx, ky);

    // Deep octagon shadow
    ctx.fillStyle = 'rgba(14, 10, 8, 0.38)';
    this.traceOctagon(ctx, 8, 22, 164);
    ctx.fill();

    // Tier 1: Carved Dark-Jade Foundation Rim
    const rimGrad = ctx.createLinearGradient(0, -140, 0, 160);
    rimGrad.addColorStop(0, '#3D7A62');
    rimGrad.addColorStop(1, '#1E4235');
    ctx.fillStyle = rimGrad;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4.5;
    this.traceOctagon(ctx, 0, 14, 156);
    ctx.fill();
    ctx.stroke();

    // Tier 2: Polished White-Marble & Celadon Outer Terrace
    const midGrad = ctx.createRadialGradient(-30, -30, 10, 0, 0, 150);
    midGrad.addColorStop(0, '#78D4AA');
    midGrad.addColorStop(0.65, '#3E9B77');
    midGrad.addColorStop(1, '#266B52');
    ctx.fillStyle = midGrad;
    this.traceOctagon(ctx, 0, 0, 144);
    ctx.fill();
    ctx.stroke();

    // Gold Octagonal Trim Ring
    ctx.strokeStyle = '#F5B027';
    ctx.lineWidth = 3.5;
    this.traceOctagon(ctx, 0, 0, 126);
    ctx.stroke();

    // Radial Bagua sector dividers
    ctx.strokeStyle = 'rgba(255, 244, 198, 0.45)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI / 4) * i + Math.PI / 8;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 94, Math.sin(a) * 94 * 0.86);
      ctx.lineTo(Math.cos(a) * 126, Math.sin(a) * 126 * 0.86);
      ctx.stroke();
    }

    // Tier 3: Luminous Pale-Jade Inner Sanctum
    const innerGrad = ctx.createRadialGradient(0, -10, 6, 0, 0, 96);
    innerGrad.addColorStop(0, '#ECFDF5');
    innerGrad.addColorStop(0.6, '#A7F3D0');
    innerGrad.addColorStop(1, '#34D399');
    ctx.fillStyle = innerGrad;
    ctx.strokeStyle = '#1E5B45';
    ctx.lineWidth = 3.5;
    this.traceOctagon(ctx, 0, 0, 94);
    ctx.fill();
    ctx.stroke();

    // Subtle Etched Taiji (Yin-Yang) Medallion in Center Floor
    ctx.save();
    ctx.scale(1, 0.86);
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = '#065F46';
    ctx.beginPath();
    ctx.arc(0, 0, 52, -Math.PI / 2, Math.PI / 2);
    ctx.arc(0, 26, 26, Math.PI / 2, -Math.PI / 2, true);
    ctx.arc(0, -26, 26, Math.PI / 2, -Math.PI / 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(0, -26, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#065F46';
    ctx.beginPath();
    ctx.arc(0, 26, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 4 Corner Bronze Incense Tripods on Altar Edge
    for (const a of [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75]) {
      const tx = Math.cos(a) * 134;
      const ty = Math.sin(a) * 134 * 0.86;
      ctx.fillStyle = '#8A5B2A';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(tx, ty, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FDE047';
      ctx.beginPath();
      ctx.arc(tx, ty - 2, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Northern Marble Steps linking Pass to Altar
    for (let s = 0; s < 3; s++) {
      ctx.fillStyle = s === 0 ? '#E2D2B4' : s === 1 ? '#D3BE97' : '#C2A87C';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-48 + s * 4, -148 + s * 10, 96 - s * 8, 12, 3);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawBlacksmithForgeYard(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    ctx.save();
    ctx.translate(x, y);

    // Cobblestone work pad
    ctx.fillStyle = 'rgba(22, 14, 10, 0.28)';
    ctx.beginPath();
    ctx.ellipse(0, 12, 68, 42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7C7066';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 6, 62, 36, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Stone Smelting Hearth Furnace (left of Pu Yuan)
    ctx.fillStyle = '#57534E';
    ctx.beginPath();
    ctx.roundRect(-52, -26, 36, 36, 8);
    ctx.fill();
    ctx.stroke();
    // Glowing molten furnace mouth
    const fireGrad = ctx.createRadialGradient(-34, -4, 2, -34, -4, 14);
    fireGrad.addColorStop(0, '#FEF08A');
    fireGrad.addColorStop(0.5, '#F97316');
    fireGrad.addColorStop(1, '#991B1B');
    ctx.fillStyle = fireGrad;
    ctx.beginPath();
    ctx.arc(-34, -2, 11, Math.PI, Math.PI * 2);
    ctx.lineTo(-23, 6);
    ctx.lineTo(-45, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Iron Anvil on timber stump (right)
    ctx.fillStyle = '#6B4226';
    ctx.fillRect(22, 2, 18, 16);
    ctx.strokeRect(22, 2, 18, 16);
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.moveTo(15, 2);
    ctx.lineTo(44, 2);
    ctx.lineTo(49, -6);
    ctx.lineTo(20, -6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Specular edge on anvil
    ctx.fillStyle = '#94A3B8';
    ctx.fillRect(22, -5, 22, 2.5);

    ctx.restore();
  }

  private drawVillageArchitecture(ctx: CanvasRenderingContext2D): void {
    // Golden ripening wheat field + timber fence on left
    ctx.save();
    ctx.fillStyle = '#B8893A';
    ctx.strokeStyle = '#6B471C';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(145, 385, 118, 86, 12);
    ctx.fill();
    ctx.stroke();
    // Wheat furrows
    for (let row = 0; row < 5; row++) {
      const wy = 398 + row * 15;
      ctx.strokeStyle = '#FDE047';
      ctx.lineWidth = 4;
      ctx.setLineDash([8, 5]);
      ctx.beginPath();
      ctx.moveTo(156, wy);
      ctx.lineTo(252, wy);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();

    // 2 Hand-Crafted 2.5D Thatched Shu Mountain Cottages
    this.drawShuCottage(ctx, 245, 285, 1.08);
    this.drawShuCottage(ctx, 605, 305, 0.96);

    // Village Stone Well near center
    ctx.save();
    ctx.translate(475, 445);
    ctx.fillStyle = 'rgba(20,12,6,0.28)';
    ctx.beginPath();
    ctx.ellipse(3, 12, 22, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#8E887E';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(0, 6, 18, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#1E3A5F';
    ctx.beginPath();
    ctx.ellipse(0, 2, 12, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawShuCottage(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    // Ground cast shadow
    ctx.fillStyle = 'rgba(20, 12, 6, 0.34)';
    ctx.beginPath();
    ctx.ellipse(8, 24, 58, 24, 0, 0, Math.PI * 2);
    ctx.fill();

    // Stone plinth foundation
    ctx.fillStyle = '#7E7A72';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(-42, 10, 84, 16, 4);
    ctx.fill();
    ctx.stroke();

    // Plaster & timber-framed walls (two-tone sunlit left / shaded right)
    const wallGrad = ctx.createLinearGradient(-38, -20, 38, 14);
    wallGrad.addColorStop(0, '#FFF3DA');
    wallGrad.addColorStop(0.65, '#EBD6B2');
    wallGrad.addColorStop(1, '#CCB086');
    ctx.fillStyle = wallGrad;
    ctx.beginPath();
    ctx.roundRect(-38, -22, 76, 36, 4);
    ctx.fill();
    ctx.stroke();

    // Dark timber beams & corner posts
    ctx.fillStyle = '#6B3E22';
    ctx.fillRect(-38, -22, 6, 36);
    ctx.fillRect(32, -22, 6, 36);
    ctx.fillRect(-38, -22, 76, 5);

    // Arched wooden doorway
    ctx.fillStyle = '#532E19';
    ctx.beginPath();
    ctx.roundRect(-10, -4, 20, 20, [8, 8, 0, 0]);
    ctx.fill();
    ctx.stroke();

    // Warm glowing lattice paper windows!
    for (const wx of [-28, 16]) {
      ctx.fillStyle = '#FDBA4D';
      ctx.fillRect(wx, -10, 12, 12);
      ctx.strokeRect(wx, -10, 12, 12);
      ctx.strokeStyle = '#6B3E22';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(wx + 6, -10);
      ctx.lineTo(wx + 6, 2);
      ctx.moveTo(wx, -4);
      ctx.lineTo(wx + 12, -4);
      ctx.stroke();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
    }

    // Stone chimney on right side
    ctx.fillStyle = '#78716C';
    ctx.fillRect(20, -56, 12, 26);
    ctx.strokeRect(20, -56, 12, 26);

    // Thick Layered Golden-Straw Gable Roof with Ribbed Eaves
    const roofGrad = ctx.createLinearGradient(0, -64, 0, -14);
    roofGrad.addColorStop(0, '#F5BD41');
    roofGrad.addColorStop(0.55, '#D49123');
    roofGrad.addColorStop(1, '#9E6312');
    ctx.fillStyle = roofGrad;
    ctx.beginPath();
    ctx.moveTo(-54, -14);
    ctx.quadraticCurveTo(-22, -46, 0, -62);
    ctx.quadraticCurveTo(22, -46, 54, -14);
    ctx.quadraticCurveTo(0, -8, -54, -14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Straw thatch texture ribs & top ridge log
    ctx.strokeStyle = 'rgba(116, 62, 12, 0.45)';
    ctx.lineWidth = 2;
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 4, -56 + Math.abs(i) * 2);
      ctx.lineTo(i * 14, -15);
      ctx.stroke();
    }
    ctx.fillStyle = '#5C3317';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(-24, -64, 48, 8, 4);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  private drawNewCityArchitecture(ctx: CanvasRenderingContext2D): void {
    // 1. Mengda 2-Tier Vermilion & Jade-Tile Fortress Pagoda Gatehouse
    ctx.save();
    ctx.translate(235, 1180);

    // Cast shadow
    ctx.fillStyle = 'rgba(20, 12, 6, 0.36)';
    ctx.beginPath();
    ctx.ellipse(10, 32, 72, 28, 0, 0, Math.PI * 2);
    ctx.fill();

    // Cut-stone fortress plinth
    ctx.fillStyle = '#786D62';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.roundRect(-56, -4, 112, 34, 6);
    ctx.fill();
    ctx.stroke();

    // Fortified arched wooden gate
    ctx.fillStyle = '#3B1D12';
    ctx.beginPath();
    ctx.roundRect(-16, 4, 32, 26, [14, 14, 0, 0]);
    ctx.fill();
    ctx.stroke();

    // Vermilion First-Floor Hall
    const hallGrad = ctx.createLinearGradient(-48, -36, 48, 0);
    hallGrad.addColorStop(0, '#C5362A');
    hallGrad.addColorStop(1, '#7D1B14');
    ctx.fillStyle = hallGrad;
    ctx.beginPath();
    ctx.roundRect(-48, -38, 96, 38, 4);
    ctx.fill();
    ctx.stroke();

    // Timber colonnade posts & golden eaves trim
    ctx.fillStyle = '#F5B027';
    ctx.fillRect(-46, -34, 92, 5);
    for (const px of [-36, -14, 14, 36]) {
      ctx.fillStyle = '#4A1812';
      ctx.fillRect(px - 3, -30, 6, 26);
    }

    // Lower Sweeping Jade-Glazed Pagoda Roof
    const r1Grad = ctx.createLinearGradient(0, -68, 0, -32);
    r1Grad.addColorStop(0, '#1D6B57');
    r1Grad.addColorStop(1, '#104437');
    ctx.fillStyle = r1Grad;
    ctx.beginPath();
    ctx.moveTo(-68, -32);
    ctx.quadraticCurveTo(-26, -54, 0, -66);
    ctx.quadraticCurveTo(26, -54, 68, -32);
    ctx.lineTo(54, -26);
    ctx.lineTo(-54, -26);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Upper Watch Pavilion + Curved Golden-Finial Roof
    ctx.fillStyle = '#A82920';
    ctx.beginPath();
    ctx.roundRect(-28, -80, 56, 24, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FDBA4D';
    ctx.fillRect(-10, -73, 20, 11);
    ctx.strokeRect(-10, -73, 20, 11);

    ctx.fillStyle = '#1E7A62';
    ctx.beginPath();
    ctx.moveTo(-46, -74);
    ctx.quadraticCurveTo(0, -110, 46, -74);
    ctx.lineTo(34, -68);
    ctx.lineTo(-34, -68);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Gilded Roof Ridge & Finial Pearl
    ctx.fillStyle = '#FDE047';
    ctx.beginPath();
    ctx.arc(0, -96, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // 2. Guanlu Celestial Star Observatory Floor Inlay (static marble base; rotating brass astrolabe in dynamic layer)
    ctx.save();
    ctx.translate(560, 1320);
    ctx.fillStyle = 'rgba(24, 14, 38, 0.34)';
    ctx.beginPath();
    ctx.ellipse(0, 6, 92, 76, 0, 0, Math.PI * 2);
    ctx.fill();

    const obsGrad = ctx.createRadialGradient(0, -8, 10, 0, 0, 88);
    obsGrad.addColorStop(0, '#3B2569');
    obsGrad.addColorStop(0.7, '#241744');
    obsGrad.addColorStop(1, '#170E2D');
    ctx.fillStyle = obsGrad;
    ctx.strokeStyle = '#D49B38';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(0, 0, 86, 70, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Starlight dots on obsidian sky-floor
    ctx.fillStyle = '#FEF08A';
    for (let i = 0; i < 18; i++) {
      const a = (Math.PI * 2 * i) / 18;
      const dist = 26 + (i % 3) * 18;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * dist, Math.sin(a) * dist * 0.8, i % 3 === 0 ? 2.4 : 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawFiveBeastsBiomes(ctx: CanvasRenderingContext2D): void {
    this.drawElementalShrine(ctx, 1860, 830, 74, '#E0F2FE', '#38BDF8', '#0C4A6E', '白虎崖', 'ice');
    this.drawElementalShrine(ctx, 2160, 920, 76, '#0284C7', '#67E8F9', '#083344', '玄武潭', 'water');
    this.drawElementalShrine(ctx, 1850, 1240, 76, '#059669', '#6EE7B7', '#064E3B', '青龙林', 'wind');
    this.drawElementalShrine(ctx, 2170, 1260, 76, '#B91C1C', '#FDE047', '#450A0A', '朱雀台', 'fire');
    this.drawElementalShrine(ctx, 2040, 1530, 88, '#D97706', '#FEF08A', '#78350F', '麒麟峰', 'gold');
  }

  private drawAncientTombsDecor(ctx: CanvasRenderingContext2D): void {
    this.drawElementalShrine(ctx, 1840, 260, 70, '#4338CA', '#C7D2FE', '#1E1B4B', '心魔镜台', 'mirror');
    this.drawElementalShrine(ctx, 2150, 260, 80, '#1D4ED8', '#93C5FD', '#172554', '项羽墓 · 蜚', 'tomb');
    this.drawElementalShrine(ctx, 2160, 540, 80, '#B45309', '#FDE047', '#451A03', '刑天墓 · 魃', 'tomb');

    // Ancient ruined stone obelisks framing the tomb area
    const obelisks = [
      [1720, 210],
      [2275, 220],
      [2280, 595],
      [1735, 575],
    ];
    for (const [ox, oy] of obelisks) {
      ctx.save();
      ctx.translate(ox, oy);
      ctx.fillStyle = 'rgba(12, 8, 22, 0.36)';
      ctx.beginPath();
      ctx.ellipse(5, 14, 18, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4C4668';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-12, 12);
      ctx.lineTo(-9, -28);
      ctx.lineTo(0, -38);
      ctx.lineTo(9, -28);
      ctx.lineTo(12, 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Glowing rune etched on obelisk
      ctx.strokeStyle = '#C084FC';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(0, -22);
      ctx.lineTo(0, -4);
      ctx.moveTo(-5, -14);
      ctx.lineTo(5, -14);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawElementalShrine(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    r: number,
    coreColor: string,
    ringColor: string,
    darkColor: string,
    label: string,
    theme: 'ice' | 'water' | 'wind' | 'fire' | 'gold' | 'mirror' | 'tomb',
  ): void {
    ctx.save();
    ctx.translate(x, y);

    // Outer recessed bevel ring
    ctx.fillStyle = 'rgba(14, 10, 8, 0.35)';
    ctx.beginPath();
    ctx.ellipse(0, 8, r + 8, (r + 8) * 0.84, 0, 0, Math.PI * 2);
    ctx.fill();

    // Carved stone altar slab
    const slabGrad = ctx.createRadialGradient(-r * 0.25, -r * 0.25, 6, 0, 0, r);
    slabGrad.addColorStop(0, coreColor);
    slabGrad.addColorStop(0.75, darkColor);
    slabGrad.addColorStop(1, '#1B1410');
    ctx.fillStyle = slabGrad;
    ctx.globalAlpha = 0.82;
    ctx.beginPath();
    ctx.ellipse(0, 0, r, r * 0.84, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Elemental surface details
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, r, r * 0.84, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.68, r * 0.68 * 0.84, 0, 0, Math.PI * 2);
    ctx.stroke();

    if (theme === 'fire' || theme === 'tomb') {
      // Cracked volcanic / ancient fissures
      ctx.strokeStyle = ringColor;
      ctx.lineWidth = 2;
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI * 2 * i) / 6 + 0.3;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r * 0.25, Math.sin(a) * r * 0.2);
        ctx.lineTo(Math.cos(a + 0.15) * r * 0.6, Math.sin(a + 0.15) * r * 0.5);
        ctx.lineTo(Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.74);
        ctx.stroke();
      }
    } else if (theme === 'ice') {
      // Crystal shards around rim
      ctx.fillStyle = '#BAE6FD';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      for (const a of [-2.4, -0.7, 0.7, 2.4]) {
        const cx = Math.cos(a) * (r - 2);
        const cy = Math.sin(a) * (r - 2) * 0.84;
        ctx.beginPath();
        ctx.moveTo(cx - 7, cy + 4);
        ctx.lineTo(cx, cy - 16);
        ctx.lineTo(cx + 7, cy + 4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }

    // Crisp dark nameplate below shrine
    ctx.font = '800 14px "Noto Sans SC", sans-serif';
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = 'rgba(26, 15, 10, 0.82)';
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(-tw / 2 - 10, r * 0.84 + 4, tw + 20, 22, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFF7E0';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, r * 0.84 + 15);
    ctx.restore();
  }

  private drawFoliageAndRocks(ctx: CanvasRenderingContext2D): void {
    const treeSpots: [number, number, number][] = [
      [150, 160, 1.22], [295, 175, 1.05], [735, 255, 1.18], [785, 445, 1.02],
      [755, 935, 1.24], [815, 1135, 0.98], [1615, 235, 1.12], [1605, 655, 1.18],
      [1645, 860, 1.05], [1625, 1385, 1.22], [1465, 1435, 1.05], [915, 1565, 1.18],
      [195, 955, 1.15], [220, 1615, 1.22], [695, 1625, 1.08], [2295, 725, 1.12],
      [2315, 1455, 1.18], [140, 440, 1.02], [1010, 305, 0.95], [1390, 305, 0.95],
      [1005, 610, 0.92], [1395, 610, 0.92], [975, 1120, 0.96], [1415, 1120, 0.96],
      [148, 760, 1.05], [840, 1450, 1.02], [1560, 1170, 0.95], [1740, 1650, 1.15],
    ];
    // Sort Y for proper pine overlap!
    treeSpots.sort((a, b) => a[1] - b[1]);
    for (const [tx, ty, sc] of treeSpots) {
      this.drawSculptedPine(ctx, tx, ty, sc);
    }

    const rocks: [number, number, number][] = [
      [975, 515, 20], [1415, 535, 22], [985, 975, 18], [1420, 975, 21],
      [665, 1115, 24], [1710, 1115, 21], [1745, 620, 23], [845, 1390, 18],
      [1390, 1495, 22], [1675, 1490, 19],
    ];
    for (const [rx, ry, rr] of rocks) {
      this.drawMossyBoulder(ctx, rx, ry, rr);
    }
  }

  private drawSculptedPine(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    // Directional soft ground shadow (bottom-right)
    ctx.fillStyle = 'rgba(16, 22, 12, 0.34)';
    ctx.beginPath();
    ctx.ellipse(10, 19, 34, 16, 0.1, 0, Math.PI * 2);
    ctx.fill();

    // Gnarled tapered bark trunk with sunlit left rim
    ctx.fillStyle = '#5D361E';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-10, 20);
    ctx.lineTo(-6, -6);
    ctx.lineTo(6, -6);
    ctx.lineTo(10, 20);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#8C5835';
    ctx.fillRect(-5, -2, 4, 20);

    // Multi-lobe painterly Shu pine canopy (3 lush ruffled tiers with 3-tone shading)
    const tiers = [
      { y: -4, w: 34, h: 20, dark: '#1C4D33', mid: '#2D7346', light: '#54A356' },
      { y: -23, w: 28, h: 18, dark: '#235E3B', mid: '#3A8B50', light: '#73BE63' },
      { y: -41, w: 20, h: 15, dark: '#2E7644', mid: '#50A559', light: '#9BE076' },
    ];
    for (const t of tiers) {
      // Base canopy lobe silhouette (3 overlapping rounded puffs per tier)
      ctx.fillStyle = t.dark;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(-t.w * 0.42, t.y + 4, t.h * 0.72, 0, Math.PI * 2);
      ctx.arc(t.w * 0.42, t.y + 4, t.h * 0.72, 0, Math.PI * 2);
      ctx.arc(0, t.y - 3, t.h * 0.92, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Rich midtone interior fill (cleans inner strokes for unified cartoon cloud look)
      ctx.fillStyle = t.mid;
      ctx.beginPath();
      ctx.arc(-t.w * 0.38, t.y + 1, t.h * 0.62, 0, Math.PI * 2);
      ctx.arc(t.w * 0.35, t.y + 1, t.h * 0.58, 0, Math.PI * 2);
      ctx.arc(-1, t.y - 5, t.h * 0.82, 0, Math.PI * 2);
      ctx.fill();

      // Sunlit golden-lime top-left crown highlight
      ctx.fillStyle = t.light;
      ctx.beginPath();
      ctx.ellipse(-t.w * 0.2, t.y - t.h * 0.36, t.w * 0.34, t.h * 0.35, -0.25, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawMossyBoulder(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
    ctx.save();
    ctx.translate(x, y);

    ctx.fillStyle = 'rgba(18, 12, 8, 0.32)';
    ctx.beginPath();
    ctx.ellipse(5, r * 0.52, r * 1.15, r * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();

    // Faceted rock silhouette
    const rockGrad = ctx.createLinearGradient(-r, -r, r, r);
    rockGrad.addColorStop(0, '#A8B1AB');
    rockGrad.addColorStop(0.55, '#7A837E');
    rockGrad.addColorStop(1, '#4C5450');
    ctx.fillStyle = rockGrad;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-r, r * 0.25);
    ctx.lineTo(-r * 0.72, -r * 0.58);
    ctx.lineTo(r * 0.15, -r * 0.78);
    ctx.lineTo(r * 0.88, -r * 0.3);
    ctx.lineTo(r * 0.96, r * 0.35);
    ctx.lineTo(r * 0.2, r * 0.62);
    ctx.lineTo(-r * 0.78, r * 0.52);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Top-left sunlit rock facet
    ctx.fillStyle = 'rgba(255, 252, 236, 0.3)';
    ctx.beginPath();
    ctx.moveTo(-r * 0.66, -r * 0.48);
    ctx.lineTo(r * 0.12, -r * 0.68);
    ctx.lineTo(r * 0.25, -r * 0.18);
    ctx.lineTo(-r * 0.45, -r * 0.08);
    ctx.closePath();
    ctx.fill();

    // Lush emerald moss cap
    ctx.fillStyle = '#5CA44E';
    ctx.beginPath();
    ctx.ellipse(-r * 0.15, -r * 0.5, r * 0.42, r * 0.2, -0.18, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawSunShaftsAndFrame(ctx: CanvasRenderingContext2D): void {
    // Subtle diagonal golden-hour sunlight bands across the canyon diorama
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const shaftGrad = ctx.createLinearGradient(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    shaftGrad.addColorStop(0, 'rgba(255, 240, 190, 0.08)');
    shaftGrad.addColorStop(0.5, 'rgba(255, 240, 190, 0.02)');
    shaftGrad.addColorStop(1, 'rgba(30, 40, 80, 0)');
    ctx.fillStyle = shaftGrad;
    ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    ctx.restore();

    // Ornate carved wooden diorama tabletop border with brass corner clasps
    ctx.strokeStyle = '#3B2216';
    ctx.lineWidth = 30;
    ctx.strokeRect(15, 15, WORLD_WIDTH - 30, WORLD_HEIGHT - 30);
    ctx.strokeStyle = '#C89B54';
    ctx.lineWidth = 5;
    ctx.strokeRect(29, 29, WORLD_WIDTH - 58, WORLD_HEIGHT - 58);
  }

  private traceOctagon(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI / 4) * i + Math.PI / 8;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r * 0.86;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  /**
   * 60fps Live World Life Layer:
   * - Animated water caustics & lily ripples
   * - Counter-rotating luminous Kongming Bagua runes & Guanlu golden astrolabe
   * - Flickering warm lantern & brazier pools + sparks
   * - Fluttering crimson 蜀 & indigo 魏 war banners
   * - Rising cottage chimney smoke & Blacksmith hearth embers
   * - Ornate pulsing Zone Warp Compass Seals
   */
  renderDynamicWorldLayer(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    camLeft: number,
    camTop: number,
    viewW: number,
    viewH: number,
  ): void {
    const t = state.elapsed;
    const inView = (x: number, y: number, pad = 160) =>
      x >= camLeft - pad && x <= camLeft + viewW + pad && y >= camTop - pad && y <= camTop + viewH + pad;

    // 1. Animated water shimmer ripples in Mountain Stream & Xuanwu Pond
    if (inView(1550, 1610, 220)) {
      ctx.save();
      ctx.strokeStyle = 'rgba(224, 249, 255, 0.5)';
      ctx.lineWidth = 2.5;
      for (let i = 0; i < 4; i++) {
        const phase = (t * 0.55 + i * 0.25) % 1;
        const rx = 1495 + (i % 2) * 85;
        const ry = 1565 + Math.floor(i / 2) * 90;
        ctx.globalAlpha = (1 - phase) * 0.55;
        ctx.beginPath();
        ctx.ellipse(rx, ry, 10 + phase * 32, 6 + phase * 20, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 2. Guanlu Rotating Golden-Violet Celestial Astrolabe (Southwest New City)
    if (inView(560, 1320, 140)) {
      ctx.save();
      ctx.translate(560, 1320);
      ctx.scale(1, 0.82);

      ctx.save();
      ctx.rotate(t * 0.42);
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.65)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, 68, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 8; i++) {
        const a = (Math.PI / 4) * i;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 52, Math.sin(a) * 52);
        ctx.lineTo(Math.cos(a) * 68, Math.sin(a) * 68);
        ctx.stroke();
      }
      ctx.restore();

      ctx.save();
      ctx.rotate(-t * 0.65);
      ctx.strokeStyle = 'rgba(192, 132, 252, 0.7)';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, 44, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.restore();
    }

    // 3. Kongming Counter-Rotating Luminous Bagua Array
    if (inView(KONGMING_POS.x, KONGMING_POS.y, 180)) {
      ctx.save();
      ctx.translate(KONGMING_POS.x, KONGMING_POS.y);
      ctx.scale(1, 0.86);

      // Outer rune ring
      ctx.save();
      ctx.rotate(t * 0.35);
      ctx.strokeStyle = state.kongming.guanluBlessed
        ? 'rgba(253, 224, 71, 0.85)'
        : 'rgba(255, 250, 215, 0.72)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 82, 0, Math.PI * 2);
      ctx.stroke();

      // 8 Bagua trigram dashes around ring
      for (let i = 0; i < 8; i++) {
        ctx.save();
        ctx.rotate((Math.PI / 4) * i);
        ctx.fillStyle = state.kongming.guanluBlessed ? '#FDE047' : '#A7F3D0';
        ctx.fillRect(-10, -78, 20, 3);
        ctx.fillRect(-10, -72, 8, 3);
        ctx.fillRect(2, -72, 8, 3);
        ctx.restore();
      }
      ctx.restore();

      // Inner counter-rotating ring
      ctx.save();
      ctx.rotate(-t * 0.55);
      ctx.strokeStyle = state.kongming.guanluBlessed
        ? 'rgba(251, 191, 36, 0.75)'
        : 'rgba(52, 211, 153, 0.7)';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([12, 8]);
      ctx.beginPath();
      ctx.arc(0, 0, 58, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.restore();
    }

    // 4. Ornate Pulsing Zone Warp Compass Seals
    for (const z of Object.values(ZONE_WARPS)) {
      if (!inView(z.x, z.y, 60)) continue;
      ctx.save();
      ctx.translate(z.x, z.y);
      const pulse = 0.88 + Math.sin(t * 3.4) * 0.12;
      ctx.strokeStyle = z.color;
      ctx.globalAlpha = 0.45 + Math.sin(t * 3.4) * 0.15;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, 28 * pulse, 20 * pulse, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.ellipse(0, 0, 20, 14, t * 0.7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 5. Flickering Jiange Pass Lanterns & Braziers (with warm additive glow!)
    const lanternPositions: [number, number][] = [
      [1082, 320], [1318, 320],
      [1082, 620], [1318, 620],
      [1082, 960], [1318, 960],
      [1082, 1230], [1318, 1230],
      [1072, 122], [1328, 122], // North Wei gate braziers
      [986, 1282], // Blacksmith furnace glow
    ];
    for (let i = 0; i < lanternPositions.length; i++) {
      const [lx, ly] = lanternPositions[i];
      if (!inView(lx, ly, 70)) continue;
      const flicker = 0.86 + Math.sin(t * 11 + i * 2.7) * 0.14;

      // Soft warm additive light pool on ground (pre-baked sprite stamp!)
      const glowSpr = this.getGlowSprite();
      const glowR = (i === 10 ? 44 : 34) * flicker;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(glowSpr, lx - glowR, ly - glowR, glowR * 2, glowR * 2);
      ctx.restore();

      if (i < 10) {
        // Sculpted stone-and-gold lantern pillar
        ctx.save();
        ctx.translate(lx, ly);
        ctx.fillStyle = '#4A3628';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2;
        ctx.fillRect(-4, -2, 8, 10);
        ctx.strokeRect(-4, -2, 8, 10);
        ctx.fillStyle = i >= 8 ? '#F97316' : '#FDE047';
        ctx.beginPath();
        ctx.arc(0, -6, 6.5 * flicker, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // 6. Animated Fluttering War Banners (蜀 crimson-gold & 魏 indigo-silver)
    const banners: { x: number; y: number; color: string; trim: string; text: string }[] = [
      { x: 1044, y: 744, color: '#C82820', trim: '#FDE047', text: '蜀' },
      { x: 1358, y: 744, color: '#C82820', trim: '#FDE047', text: '蜀' },
      { x: 288, y: 1152, color: '#C82820', trim: '#FDE047', text: '蜀' },
      { x: 1094, y: 54, color: '#1E3A8A', trim: '#CBD5E1', text: '魏' },
      { x: 1306, y: 54, color: '#1E3A8A', trim: '#CBD5E1', text: '魏' },
    ];
    for (let i = 0; i < banners.length; i++) {
      const b = banners[i];
      if (!inView(b.x, b.y, 90)) continue;
      this.drawFlutteringBanner(ctx, b.x, b.y, b.color, b.trim, b.text, t + i * 1.1);
    }

    // 7. Rising Village Chimney Smoke Puffs (West Wing Cottages)
    const chimneys: [number, number][] = [
      [273, 224],
      [630, 250],
    ];
    for (const [cx, cy] of chimneys) {
      if (!inView(cx, cy, 80)) continue;
      ctx.save();
      for (let k = 0; k < 4; k++) {
        const p = (t * 0.45 + k * 0.25) % 1;
        const sx = cx + Math.sin(p * 4 + k) * 9 + p * 14;
        const sy = cy - p * 44;
        ctx.fillStyle = `rgba(248, 244, 236, ${((1 - p) * 0.36).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, 4 + p * 10, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 8. Live Blacksmith Forge Sparks & Anvil-Strike Glow (Pu Yuan Forge Yard)
    if (inView(1020, 1285, 110)) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let k = 0; k < 5; k++) {
        const p = (t * 1.35 + k * 0.2) % 1;
        const sx = 986 + Math.sin(p * 9 + k * 2) * 10;
        const sy = 1280 - p * 38;
        ctx.fillStyle = k % 2 === 0 ? `rgba(254, 240, 138, ${(1 - p).toFixed(2)})` : `rgba(249, 115, 22, ${(1 - p).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, 2.8 * (1 - p * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
      // Anvil strike spark burst synced to Pu Yuan's hammer swing!
      const hammerBeat = (t * 7.5) % (Math.PI * 2);
      if (hammerBeat < 0.75) {
        const a = 1 - hammerBeat / 0.75;
        for (let i = 0; i < 4; i++) {
          const ang = -0.6 - i * 0.55;
          const dist = hammerBeat * 34;
          ctx.fillStyle = `rgba(254, 240, 138, ${a.toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(1050 + Math.cos(ang) * dist, 1282 + Math.sin(ang) * dist, 2.4 * a, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // 9. Rising Jade Spirit Wisps around Kongming's Altar
    if (inView(KONGMING_POS.x, KONGMING_POS.y, 180)) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 6; i++) {
        const p = (t * 0.48 + i * 0.166) % 1;
        const ang = i * 1.05 + t * 0.5;
        const wx = KONGMING_POS.x + Math.cos(ang) * 96;
        const wy = KONGMING_POS.y + Math.sin(ang) * 80 - p * 36;
        const alpha = Math.sin(p * Math.PI) * 0.7;
        ctx.fillStyle = state.kongming.guanluBlessed
          ? `rgba(253, 224, 71, ${alpha.toFixed(2)})`
          : `rgba(110, 231, 183, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(wx, wy, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 10. Five Divine Beast Elemental Ambient Shrines (Frost, Ripples, Wind, Embers, Gold Motes)
    const shrines: { x: number; y: number; color: string; r: number }[] = [
      { x: 1860, y: 830, color: 'rgba(186, 230, 253,', r: 68 },
      { x: 2160, y: 920, color: 'rgba(56, 189, 248,', r: 70 },
      { x: 1850, y: 1240, color: 'rgba(110, 231, 183,', r: 70 },
      { x: 2170, y: 1260, color: 'rgba(251, 146, 60,', r: 70 },
      { x: 2040, y: 1530, color: 'rgba(254, 240, 138,', r: 82 },
    ];
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let s = 0; s < shrines.length; s++) {
      const sh = shrines[s];
      if (!inView(sh.x, sh.y, 110)) continue;
      for (let k = 0; k < 4; k++) {
        const p = (t * 0.55 + k * 0.25 + s * 0.13) % 1;
        const a = t * 1.3 + k * 1.57 + s;
        const px = sh.x + Math.cos(a) * sh.r * 0.72;
        const py = sh.y + Math.sin(a) * sh.r * 0.58 - p * 26;
        const al = Math.sin(p * Math.PI) * 0.72;
        ctx.fillStyle = `${sh.color} ${al.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(px, py, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawFlutteringBanner(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    color: string,
    trim: string,
    glyph: string,
    phase: number,
  ): void {
    const wave1 = Math.sin(phase * 5.2) * 5;
    const wave2 = Math.sin(phase * 5.2 - 1.2) * 9;

    ctx.save();
    ctx.translate(x, y);
    // Pole
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 6);
    ctx.lineTo(0, -44);
    ctx.stroke();
    // Gold finial spearhead
    ctx.fillStyle = '#F5B027';
    ctx.beginPath();
    ctx.arc(0, -46, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Waving silk pennant
    ctx.fillStyle = color;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(2, -41);
    ctx.quadraticCurveTo(16, -42 + wave1, 32, -36 + wave2);
    ctx.lineTo(25, -28 + wave2 * 0.8);
    ctx.lineTo(32, -19 + wave2);
    ctx.quadraticCurveTo(16, -21 + wave1, 2, -18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = trim;
    ctx.font = '900 11px "Noto Sans SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(glyph, 14, -29 + wave1 * 0.45);
    ctx.restore();
  }
}
