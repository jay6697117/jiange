import {
  HERO_DEFINITIONS,
  KONGMING_POS,
  STEALTH_LEFT_WAYPOINTS,
  STEALTH_RIGHT_WAYPOINTS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  ZONE_WARPS,
} from '../engine/data';
import {
  AllySummon,
  BeastSpiritId,
  EnemyEntity,
  GameState,
  HeroEntity,
  NpcEntity,
  TowerEntity,
} from '../engine/types';

const INK = '#2A1A12';

export class DioramaRenderer {
  private terrainCache: HTMLCanvasElement | null = null;

  private ensureTerrainCache(): HTMLCanvasElement {
    if (this.terrainCache) return this.terrainCache;

    const c = document.createElement('canvas');
    c.width = WORLD_WIDTH;
    c.height = WORLD_HEIGHT;
    const ctx = c.getContext('2d')!;

    // 1. Base celadon Shu mountain meadow (60% calm mid-low saturation canvas)
    const bgGrad = ctx.createLinearGradient(0, 0, 0, WORLD_HEIGHT);
    bgGrad.addColorStop(0, '#588652');
    bgGrad.addColorStop(0.5, '#68985B');
    bgGrad.addColorStop(1, '#4C7648');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    // Sculpted terraced meadow stripes & sunlit grass tufts
    ctx.fillStyle = 'rgba(255, 246, 200, 0.065)';
    for (let y = 0; y < WORLD_HEIGHT; y += 84) {
      ctx.fillRect(0, y, WORLD_WIDTH, 38);
    }
    this.drawGrassTufts(ctx);

    // 2. Sculpted zone platforms & regional ground textures
    this.drawZonePlatform(ctx, 410, 520, 350, 330, '#8BAE63', '#608042', '西翼 · 猎户村');
    this.drawZonePlatform(ctx, 440, 1340, 340, 260, '#C4A274', '#8B693F', '西南 · 孟达新城 & 观星台');
    this.drawZonePlatform(ctx, 2010, 1170, 360, 480, '#558F7B', '#356152', '东翼 · 五灵神兽秘境');
    this.drawZonePlatform(ctx, 2000, 390, 350, 280, '#5D5A76', '#3A384F', '东北 · 上古英灵墓穴');

    // Cozy cartoon village cottages & golden wheat field in West Wing
    this.drawVillageDecor(ctx);
    // Mengda fortress arch & Guanlu astrolabe star floor in Southwest Wing
    this.drawNewCityDecor(ctx);

    // Connecting sandstone mountain footpaths to all 4 adventure wings
    this.drawFootpath(
      ctx,
      [
        { x: 1120, y: 1210 },
        { x: 800, y: 1280 },
        { x: 540, y: 1320 },
      ],
      54,
    );
    this.drawFootpath(
      ctx,
      [
        { x: 1120, y: 800 },
        { x: 780, y: 600 },
        { x: 460, y: 450 },
      ],
      50,
    );
    this.drawFootpath(
      ctx,
      [
        { x: 1280, y: 1080 },
        { x: 1620, y: 1040 },
        { x: 1900, y: 1020 },
      ],
      54,
    );
    this.drawFootpath(
      ctx,
      [
        { x: 1280, y: 500 },
        { x: 1640, y: 420 },
        { x: 1880, y: 400 },
      ],
      50,
    );

    // 3. Stealth Assassin Flank Mountain Ledges (Left & Right)
    this.drawStealthTrail(ctx, STEALTH_LEFT_WAYPOINTS);
    this.drawStealthTrail(ctx, STEALTH_RIGHT_WAYPOINTS);

    // 4. Main Jiange Pass Carved Sandstone Canyon Road (Center Focal Anchor)
    this.drawJiangeMainPass(ctx);

    // 5. Five Divine Beast Elemental Shrine Circles in East Wing
    this.drawShrineCircle(ctx, 1860, 830, 72, '#E2E8F0', '#38BDF8', '白虎崖');
    this.drawShrineCircle(ctx, 2160, 920, 74, '#0284C7', '#67E8F9', '玄武潭');
    this.drawShrineCircle(ctx, 1850, 1240, 74, '#059669', '#6EE7B7', '青龙林');
    this.drawShrineCircle(ctx, 2170, 1260, 74, '#DC2626', '#FDE047', '朱雀台');
    this.drawShrineCircle(ctx, 2040, 1530, 86, '#D97706', '#FEF08A', '麒麟峰');

    // Tomb Monolith Pads in Northeast Wing
    this.drawShrineCircle(ctx, 1840, 260, 68, '#4F46E5', '#C7D2FE', '心魔镜台');
    this.drawShrineCircle(ctx, 2150, 260, 78, '#1E3A8A', '#93C5FD', '项羽墓 · 蜚');
    this.drawShrineCircle(ctx, 2160, 540, 78, '#92400E', '#FDE047', '刑天墓 · 魃');

    // 6. Decorative Shu Mountain Pine Clusters & Mossy Boulders
    const treeSpots: [number, number, number][] = [
      [150, 160, 1.2], [290, 190, 1.0], [720, 260, 1.15], [760, 440, 1.0],
      [750, 940, 1.2], [790, 1140, 0.95], [1620, 240, 1.1], [1610, 660, 1.15],
      [1640, 860, 1.0], [1630, 1380, 1.2], [1480, 1580, 1.1], [920, 1560, 1.15],
      [210, 960, 1.1], [230, 1590, 1.2], [680, 1610, 1.05], [2290, 720, 1.1],
      [2310, 1450, 1.15], [140, 430, 1.0], [1025, 310, 0.95], [1375, 310, 0.95],
    ];
    for (const [tx, ty, sc] of treeSpots) {
      this.drawCartoonPine(ctx, tx, ty, sc);
    }

    const rocks: [number, number, number][] = [
      [980, 520, 18], [1410, 540, 20], [990, 980, 17], [1415, 980, 19],
      [660, 1120, 22], [1710, 1120, 20], [1740, 620, 22],
    ];
    for (const [rx, ry, rr] of rocks) {
      this.drawCartoonBoulder(ctx, rx, ry, rr);
    }

    // Wooden diorama tabletop frame edge with golden corner bosses
    ctx.strokeStyle = '#3B2216';
    ctx.lineWidth = 28;
    ctx.strokeRect(14, 14, WORLD_WIDTH - 28, WORLD_HEIGHT - 28);
    ctx.strokeStyle = '#C89B54';
    ctx.lineWidth = 5;
    ctx.strokeRect(28, 28, WORLD_WIDTH - 56, WORLD_HEIGHT - 56);

    this.terrainCache = c;
    return c;
  }

  private drawGrassTufts(ctx: CanvasRenderingContext2D): void {
    ctx.strokeStyle = 'rgba(42, 74, 38, 0.42)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    for (let i = 0; i < 95; i++) {
      const gx = ((i * 251) % (WORLD_WIDTH - 160)) + 80;
      const gy = ((i * 173) % (WORLD_HEIGHT - 160)) + 80;
      if (gx > 1050 && gx < 1350) continue;
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx - 5, gy - 8);
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx + 5, gy - 9);
      ctx.stroke();
    }
  }

  private drawVillageDecor(ctx: CanvasRenderingContext2D): void {
    // Stylized miniature thatched cottage behind Village Chief
    const drawCottage = (x: number, y: number) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = 'rgba(20,12,6,0.28)';
      ctx.beginPath();
      ctx.ellipse(6, 20, 44, 18, 0, 0, Math.PI * 2);
      ctx.fill();
      // Walls
      ctx.fillStyle = '#F2E3C6';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.roundRect(-30, -14, 60, 34, 6);
      ctx.fill();
      ctx.stroke();
      // Door
      ctx.fillStyle = '#6B3E22';
      ctx.fillRect(-9, 2, 18, 18);
      ctx.strokeRect(-9, 2, 18, 18);
      // Warm straw roof
      ctx.fillStyle = '#D99B2B';
      ctx.beginPath();
      ctx.moveTo(-42, -10);
      ctx.quadraticCurveTo(0, -48, 42, -10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };
    drawCottage(240, 275);
    drawCottage(610, 290);
  }

  private drawNewCityDecor(ctx: CanvasRenderingContext2D): void {
    // Guanlu Golden Star Astrolabe etched into floor
    ctx.save();
    ctx.translate(560, 1320);
    ctx.strokeStyle = 'rgba(124, 58, 237, 0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 74, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 50, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI / 4) * i;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 50, Math.sin(a) * 50);
      ctx.lineTo(Math.cos(a) * 74, Math.sin(a) * 74);
      ctx.stroke();
    }
    ctx.restore();

    // Mengda Fortress Gatehouse
    ctx.save();
    ctx.translate(230, 1185);
    ctx.fillStyle = '#8E2B25';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.roundRect(-42, -22, 84, 44, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#D99B2B';
    ctx.beginPath();
    ctx.moveTo(-52, -20);
    ctx.quadraticCurveTo(0, -50, 52, -20);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawCartoonBoulder(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = 'rgba(20,12,6,0.28)';
    ctx.beginPath();
    ctx.ellipse(4, r * 0.55, r * 1.1, r * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7E8782';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 0, r, r * 0.78, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#A9B5AE';
    ctx.beginPath();
    ctx.ellipse(-r * 0.22, -r * 0.22, r * 0.45, r * 0.28, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawZonePlatform(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    topColor: string,
    cliffColor: string,
    label: string,
  ): void {
    ctx.fillStyle = 'rgba(22, 16, 10, 0.28)';
    ctx.beginPath();
    ctx.roundRect(cx - rx + 10, cy - ry + 26, rx * 2, ry * 2, 42);
    ctx.fill();

    ctx.fillStyle = cliffColor;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(cx - rx, cy - ry + 16, rx * 2, ry * 2, 40);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = topColor;
    ctx.beginPath();
    ctx.roundRect(cx - rx, cy - ry, rx * 2, ry * 2 - 12, 38);
    ctx.fill();
    ctx.stroke();

    ctx.save();
    ctx.font = '700 22px "Noto Sans SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(42, 26, 18, 0.45)';
    ctx.fillText(label, cx, cy - ry + 42);
    ctx.restore();
  }

  private drawFootpath(ctx: CanvasRenderingContext2D, pts: { x: number; y: number }[], width: number): void {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.strokeStyle = '#73583D';
    ctx.lineWidth = width + 8;
    ctx.stroke();
    ctx.strokeStyle = '#CBB389';
    ctx.lineWidth = width;
    ctx.stroke();
    ctx.restore();
  }

  private drawStealthTrail(ctx: CanvasRenderingContext2D, pts: { x: number; y: number }[]): void {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.setLineDash([14, 12]);
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.strokeStyle = 'rgba(109, 40, 217, 0.34)';
    ctx.lineWidth = 22;
    ctx.stroke();
    ctx.restore();
  }

  private drawJiangeMainPass(ctx: CanvasRenderingContext2D): void {
    // Raised sandstone canyon pass wall
    ctx.fillStyle = '#7A6345';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(1080, 90, 240, 1370, 26);
    ctx.fill();
    ctx.stroke();

    // Sunlit cobblestone avenue
    ctx.fillStyle = '#D7C096';
    ctx.beginPath();
    ctx.roundRect(1096, 100, 208, 1340, 20);
    ctx.fill();

    // Carved step tiles + subtle sunlit stone seam along pass
    ctx.strokeStyle = 'rgba(108, 79, 47, 0.36)';
    ctx.lineWidth = 2;
    for (let y = 140; y < 1380; y += 44) {
      ctx.beginPath();
      ctx.moveTo(1104, y);
      ctx.lineTo(1296, y);
      ctx.stroke();
    }

    // Warm golden lanterns flanking Jiange pass
    for (const ly of [320, 620, 960, 1230]) {
      for (const lx of [1086, 1314]) {
        ctx.fillStyle = 'rgba(253, 224, 71, 0.22)';
        ctx.beginPath();
        ctx.arc(lx, ly, 20, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#F59E0B';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(lx, ly, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // North Wei War Gate Archway
    ctx.fillStyle = '#334168';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(1060, 74, 280, 56, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#F5B027';
    ctx.font = '900 22px "Noto Sans SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('魏 军 进 攻 口', 1200, 110);

    // Vermilion Jiange Fortress Battlement Mid-Wall
    ctx.fillStyle = '#8E2B25';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.fillRect(1020, 760, 75, 42);
    ctx.strokeRect(1020, 760, 75, 42);
    ctx.fillRect(1305, 760, 75, 42);
    ctx.strokeRect(1305, 760, 75, 42);

    // Kongming Octagonal Jade Terrace base
    const kx = KONGMING_POS.x;
    const ky = KONGMING_POS.y;
    ctx.fillStyle = '#2B5B4A';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    this.drawOctagon(ctx, kx, ky + 12, 148);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#58B58F';
    this.drawOctagon(ctx, kx, ky, 134);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#A7F3D0';
    this.drawOctagon(ctx, kx, ky, 92);
    ctx.fill();
    ctx.stroke();

    // Sparkling mountain stream pond
    ctx.fillStyle = '#3B8EA5';
    ctx.strokeStyle = '#255563';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(1420, 1470, 260, 290, 48);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(1510, 1560, 32, 0.2, 2.2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(1590, 1650, 26, 0.4, 2.4);
    ctx.stroke();
  }

  private drawOctagon(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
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

  private drawShrineCircle(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    r: number,
    fill: string,
    ring: string,
    label: string,
  ): void {
    ctx.save();
    ctx.fillStyle = 'rgba(20, 14, 10, 0.25)';
    ctx.beginPath();
    ctx.ellipse(x, y + 6, r + 4, (r + 4) * 0.84, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = fill;
    ctx.globalAlpha = 0.28;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.84, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.strokeStyle = ring;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.84, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.font = '700 15px "Noto Sans SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#F8EED8';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.strokeText(label, x, y + r * 0.84 + 18);
    ctx.fillText(label, x, y + r * 0.84 + 18);
    ctx.restore();
  }

  private drawCartoonPine(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    ctx.fillStyle = 'rgba(20, 14, 8, 0.28)';
    ctx.beginPath();
    ctx.ellipse(6, 18, 28, 14, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#6B4226';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.fillRect(-7, 0, 14, 20);
    ctx.strokeRect(-7, 0, 14, 20);

    const tiers = [
      { y: -4, r: 28, c: '#2E6A40' },
      { y: -22, r: 23, c: '#3D874B' },
      { y: -38, r: 17, c: '#59A958' },
    ];
    for (const t of tiers) {
      ctx.fillStyle = t.c;
      ctx.beginPath();
      ctx.arc(0, t.y, t.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 248, 180, 0.24)';
      ctx.beginPath();
      ctx.arc(-t.r * 0.25, t.y - t.r * 0.25, t.r * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  render(ctx: CanvasRenderingContext2D, state: GameState, viewW: number, viewH: number): void {
    const terrain = this.ensureTerrainCache();

    const shakeMag = state.cameraTrauma * state.cameraTrauma * 14;
    const shakeX = shakeMag > 0.2 ? Math.sin(state.elapsed * 67) * shakeMag : 0;
    const shakeY = shakeMag > 0.2 ? Math.cos(state.elapsed * 59) * shakeMag : 0;

    const camLeft = Math.max(0, Math.min(WORLD_WIDTH - viewW, state.cameraX - viewW / 2)) + shakeX;
    const camTop = Math.max(0, Math.min(WORLD_HEIGHT - viewH, state.cameraY - viewH / 2)) + shakeY;

    ctx.save();
    ctx.fillStyle = '#24160F';
    ctx.fillRect(0, 0, viewW, viewH);
    ctx.translate(-camLeft, -camTop);

    // 1. Static Diorama
    ctx.drawImage(terrain, 0, 0);

    // 2. Animated Bagua runes on Kongming Altar
    this.drawKongmingRunes(ctx, state);

    // 3. Ground hazards
    this.drawHazards(ctx, state);

    // 4. Enemy telegraphed danger rings
    this.drawTelegraphs(ctx, state);

    // 5. Warp pads indicators
    for (const z of Object.values(ZONE_WARPS)) {
      ctx.save();
      ctx.strokeStyle = z.color;
      ctx.globalAlpha = 0.44 + Math.sin(state.elapsed * 3) * 0.14;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(z.x, z.y, 26, 18, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 6. Click-move target beacon
    if (state.hero.targetX !== null && state.hero.targetY !== null && !state.hero.dead) {
      ctx.save();
      ctx.strokeStyle = '#FDE047';
      ctx.lineWidth = 3;
      const pulse = 12 + Math.sin(state.elapsed * 12) * 4;
      ctx.beginPath();
      ctx.ellipse(state.hero.targetX, state.hero.targetY, pulse, pulse * 0.72, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 7. Y-Sorted Dynamic Entities
    type DrawItem = { y: number; draw: () => void };
    const drawList: DrawItem[] = [];

    for (const t of state.towers) {
      drawList.push({ y: t.y, draw: () => this.drawTower(ctx, t, state.elapsed) });
    }
    for (const npc of state.npcs) {
      drawList.push({ y: npc.y, draw: () => this.drawNpc(ctx, npc, state) });
    }
    drawList.push({ y: state.kongming.y, draw: () => this.drawKongming(ctx, state) });

    for (const ally of state.allies) {
      drawList.push({ y: ally.y, draw: () => this.drawAlly(ctx, ally) });
    }
    for (const enemy of state.enemies) {
      if (
        enemy.x < camLeft - 140 ||
        enemy.x > camLeft + viewW + 140 ||
        enemy.y < camTop - 140 ||
        enemy.y > camTop + viewH + 140
      ) {
        continue;
      }
      drawList.push({ y: enemy.y, draw: () => this.drawEnemy(ctx, enemy, state.elapsed) });
    }
    if (!state.hero.dead) {
      drawList.push({ y: state.hero.y, draw: () => this.drawHero(ctx, state.hero, state.elapsed) });
    }

    drawList.sort((a, b) => a.y - b.y);
    for (const item of drawList) item.draw();

    // 8. Projectiles
    this.drawProjectiles(ctx, state);

    // 9. Pooled Particles
    this.drawParticles(ctx, state);

    // 10. Pooled Comic Floating Damage Numbers
    this.drawFloatingTexts(ctx, state);

    ctx.restore();

    // 11. Screen-space overlays
    this.drawScreenOverlays(ctx, state, viewW, viewH, camLeft, camTop);
  }

  private drawKongmingRunes(ctx: CanvasRenderingContext2D, state: GameState): void {
    const { x, y } = KONGMING_POS;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(state.elapsed * 0.35);
    ctx.strokeStyle = state.kongming.guanluBlessed ? '#FDE047' : 'rgba(255, 250, 210, 0.65)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 74, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI / 4) * i;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 56, Math.sin(a) * 56);
      ctx.lineTo(Math.cos(a) * 72, Math.sin(a) * 72);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawHazards(ctx: CanvasRenderingContext2D, state: GameState): void {
    for (const hz of state.hazards) {
      const alpha = Math.min(1, hz.ttl / 0.8) * 0.45;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = hz.color;
      ctx.beginPath();
      ctx.ellipse(hz.x, hz.y, hz.radius, hz.radius * 0.82, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = Math.min(1, hz.ttl / 0.5) * 0.85;
      ctx.strokeStyle = hz.kind === 'fire_oil' ? '#FDE047' : '#6EE7B7';
      ctx.lineWidth = 4;
      ctx.setLineDash([12, 8]);
      ctx.beginPath();
      ctx.ellipse(hz.x, hz.y, hz.radius, hz.radius * 0.82, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawTelegraphs(ctx: CanvasRenderingContext2D, state: GameState): void {
    for (const e of state.enemies) {
      if (e.dying || e.telegraphTimer <= 0) continue;
      const pct = 1 - e.telegraphTimer / e.telegraphMax;
      ctx.save();
      ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
      ctx.beginPath();
      ctx.ellipse(e.telegraphX, e.telegraphY, e.telegraphRadius, e.telegraphRadius * 0.82, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(250, 204, 21, 0.38)';
      ctx.beginPath();
      ctx.ellipse(
        e.telegraphX,
        e.telegraphY,
        e.telegraphRadius * pct,
        e.telegraphRadius * 0.82 * pct,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();

      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(e.telegraphX, e.telegraphY, e.telegraphRadius, e.telegraphRadius * 0.82, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawTower(ctx: CanvasRenderingContext2D, t: TowerEntity, time: number): void {
    ctx.save();
    ctx.translate(t.x, t.y);
    const dead = t.hp <= 0;
    if (dead) ctx.globalAlpha = 0.45;

    ctx.fillStyle = 'rgba(20, 12, 6, 0.35)';
    ctx.beginPath();
    ctx.ellipse(0, 14, 34, 18, 0, 0, Math.PI * 2);
    ctx.fill();

    // Stone base with bevel
    ctx.fillStyle = '#9C8B74';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.roundRect(-24, -18, 48, 34, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(-20, -14, 40, 6);

    // Vermilion lacquer turret body
    ctx.fillStyle = t.kind === 'bagua' ? '#0D7A5F' : '#A62B24';
    ctx.beginPath();
    ctx.roundRect(-20, -46, 40, 34, 6);
    ctx.fill();
    ctx.stroke();
    // Window slits
    ctx.fillStyle = '#24160F';
    ctx.fillRect(-10, -34, 6, 12);
    ctx.fillRect(4, -34, 6, 12);

    // Upturned cartoon bronze pagoda roof
    ctx.fillStyle = '#D99B2B';
    ctx.beginPath();
    ctx.moveTo(-36, -40);
    ctx.quadraticCurveTo(0, -70, 36, -40);
    ctx.lineTo(25, -36);
    ctx.lineTo(-25, -36);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Roof specular highlight
    ctx.strokeStyle = 'rgba(255, 248, 200, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-22, -45);
    ctx.quadraticCurveTo(0, -61, 22, -45);
    ctx.stroke();

    if (t.kind === 'bagua' && !dead) {
      const bob = Math.sin(time * 4) * 4;
      ctx.fillStyle = '#34D399';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, -66 + bob, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    this.drawUnitHpBar(ctx, 0, -80, 52, t.hp / t.maxHp, '#22C55E', `Lv.${t.level}`);
    ctx.restore();
  }

  private drawNpc(ctx: CanvasRenderingContext2D, npc: NpcEntity, state: GameState): void {
    ctx.save();
    ctx.translate(npc.x, npc.y);

    const bob = Math.sin(state.elapsed * 3.5 + npc.x) * 2.5;
    ctx.fillStyle = 'rgba(20, 12, 6, 0.3)';
    ctx.beginPath();
    ctx.ellipse(0, 14, 21, 11, 0, 0, Math.PI * 2);
    ctx.fill();

    // Flowing robe + gold trim
    ctx.fillStyle = npc.color;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(-15, -14 + bob, 30, 29, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#F5B027';
    ctx.fillRect(-13, 4 + bob, 26, 4);

    // Head
    ctx.fillStyle = '#FCD9B6';
    ctx.beginPath();
    ctx.arc(0, -23 + bob, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Beard for Village Chief & Guanlu
    if (npc.id === 'village_chief' || npc.id === 'guanlu') {
      ctx.fillStyle = '#E2E8F0';
      ctx.beginPath();
      ctx.moveTo(-6, -13 + bob);
      ctx.lineTo(0, -4 + bob);
      ctx.lineTo(6, -13 + bob);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Hat
    ctx.fillStyle = '#3B241A';
    ctx.beginPath();
    ctx.roundRect(-14, -38 + bob, 28, 10, 4);
    ctx.fill();
    ctx.stroke();

    // Eyes
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(-5, -23 + bob, 2.3, 0, Math.PI * 2);
    ctx.arc(5, -23 + bob, 2.3, 0, Math.PI * 2);
    ctx.fill();

    const hasQuest =
      (npc.id === 'village_chief' &&
        (state.quests.quizAnswered < state.quests.quizMax ||
          (!state.quests.turtleEyeDone && state.quests.baihuSlain && state.quests.xuanwuSlain))) ||
      (npc.id === 'mengda' && !state.quests.newCityOpened && state.quests.yadanLetterObtained) ||
      (npc.id === 'guanlu' &&
        ((!state.quests.guanluFourBeastsDone && state.hero.derived.hasFourBeastsSet) ||
          (!state.quests.guanluDemonGodDone && state.hero.derived.hasDemonGodSet)));

    if (hasQuest) {
      const qBob = Math.sin(state.elapsed * 7) * 4;
      ctx.fillStyle = '#FDE047';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3.5;
      ctx.font = '900 24px "Lilita One", sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeText('!', 0, -49 + qBob);
      ctx.fillText('!', 0, -49 + qBob);
    }

    ctx.font = '700 13px "Noto Sans SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.strokeText(npc.name, 0, 30);
    ctx.fillStyle = '#FDE68A';
    ctx.fillText(npc.name, 0, 30);
    ctx.restore();
  }

  private drawKongming(ctx: CanvasRenderingContext2D, state: GameState): void {
    const k = state.kongming;
    ctx.save();
    ctx.translate(k.x, k.y);
    const bob = Math.sin(state.elapsed * 3) * 3;

    if (k.invulnTimer > 0 || k.shield > 0) {
      ctx.fillStyle = k.invulnTimer > 0 ? 'rgba(250, 204, 21, 0.25)' : 'rgba(56, 189, 248, 0.18)';
      ctx.strokeStyle = k.invulnTimer > 0 ? '#FDE047' : '#38BDF8';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, -14, 48, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(20, 12, 6, 0.35)';
    ctx.beginPath();
    ctx.ellipse(0, 19, 30, 15, 0, 0, Math.PI * 2);
    ctx.fill();

    // Flowing silk robe with wide sleeves & gold trim
    ctx.fillStyle = k.hitFlash > 0 ? '#FFFFFF' : '#F8FAFC';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(-24, 16 + bob);
    ctx.lineTo(-18, -18 + bob);
    ctx.lineTo(18, -18 + bob);
    ctx.lineTo(24, 16 + bob);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Emerald Daoist vest & golden Bagua badge
    ctx.fillStyle = '#059669';
    ctx.fillRect(-10, -16 + bob, 20, 31);
    ctx.fillStyle = '#F5B027';
    ctx.beginPath();
    ctx.arc(0, -2 + bob, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Chibi Head + Wise Beard
    ctx.fillStyle = '#FDE2C4';
    ctx.beginPath();
    ctx.arc(0, -29 + bob, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.moveTo(-5, -15 + bob);
    ctx.lineTo(0, -5 + bob);
    ctx.lineTo(5, -15 + bob);
    ctx.closePath();
    ctx.fill();

    // Iconic tall Lun-Jin Scholar Crown
    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.roundRect(-14, -54 + bob, 28, 19, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#F5B027';
    ctx.fillRect(-13, -42 + bob, 26, 4.5);

    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(-6, -29 + bob, 2.5, 0, Math.PI * 2);
    ctx.arc(6, -29 + bob, 2.5, 0, Math.PI * 2);
    ctx.fill();

    // Plumed White Feather Fan
    const fanWave = Math.sin(state.elapsed * 5) * 0.25;
    ctx.save();
    ctx.translate(22, -8 + bob);
    ctx.rotate(fanWave);
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.ellipse(9, -9, 17, 11, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(14, -12);
    ctx.stroke();
    ctx.restore();

    this.drawUnitHpBar(
      ctx,
      0,
      -68,
      88,
      k.hp / k.maxHp,
      k.invulnTimer > 0 ? '#FDE047' : '#10B981',
      '诸葛亮',
    );
    ctx.restore();
  }

  private drawHero(ctx: CanvasRenderingContext2D, h: HeroEntity, time: number): void {
    const def = HERO_DEFINITIONS[h.id];
    ctx.save();
    ctx.translate(h.x, h.y);

    // Golden-jade selection ring
    ctx.strokeStyle = h.musouTimer > 0 ? '#EF4444' : h.invulnTimer > 0 ? '#FDE047' : '#34D399';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(0, 13, 32, 19, 0, 0, Math.PI * 2);
    ctx.stroke();

    if (h.spirits.length > 0) {
      this.drawOrbitingSpirits(ctx, h.spirits, time);
    }

    if (h.invulnTimer > 0) {
      ctx.fillStyle = 'rgba(253, 224, 71, 0.25)';
      ctx.strokeStyle = '#FDE047';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, -14, 40, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    if (h.whirlwindTimer > 0) {
      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(0, -10, 66, time * 14, time * 14 + Math.PI * 1.45);
      ctx.stroke();
    }

    const walkBob = Math.abs(Math.sin(h.walkPhase)) * 5.5;
    ctx.scale(h.squashX, h.squashY);

    // Ground shadow
    ctx.fillStyle = 'rgba(20, 12, 6, 0.36)';
    ctx.beginPath();
    ctx.ellipse(0, 15, 24, 13, 0, 0, Math.PI * 2);
    ctx.fill();

    // Fluttering hero battle cape behind torso
    const capeSway = Math.sin(time * 8 + h.walkPhase) * 6;
    ctx.fillStyle = def.colorPrimary;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-14, -14 - walkBob);
    ctx.lineTo(14, -14 - walkBob);
    ctx.lineTo(22 + capeSway, 14 - walkBob * 0.4);
    ctx.lineTo(-22 + capeSway, 14 - walkBob * 0.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Sculpted Armored Torso + Gold Belt
    ctx.fillStyle = h.hitFlash > 0 ? '#FFFFFF' : def.colorPrimary;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.roundRect(-18, -18 - walkBob, 36, 31, 11);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#F5B027';
    ctx.fillRect(-16, 1 - walkBob, 32, 6);
    ctx.strokeRect(-16, 1 - walkBob, 32, 6);

    // Chunky Clash Pauldrons with rim highlights
    ctx.fillStyle = def.colorSecondary;
    ctx.beginPath();
    ctx.arc(-19, -11 - walkBob, 10, 0, Math.PI * 2);
    ctx.arc(19, -11 - walkBob, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.beginPath();
    ctx.arc(-21, -14 - walkBob, 3.5, 0, Math.PI * 2);
    ctx.arc(17, -14 - walkBob, 3.5, 0, Math.PI * 2);
    ctx.fill();

    // Chibi Hero Head
    ctx.fillStyle = '#FCD9B6';
    ctx.beginPath();
    ctx.arc(0, -30 - walkBob, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Sculpted Hair + Ornate Crown + Flowing Plume
    ctx.fillStyle = '#2B1B14';
    ctx.beginPath();
    ctx.arc(0, -35 - walkBob, 16, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#F5B027';
    ctx.beginPath();
    ctx.roundRect(-11, -50 - walkBob, 22, 10, 4);
    ctx.fill();
    ctx.stroke();

    // Heroic Plume Ribbon
    ctx.strokeStyle = def.colorPrimary;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -50 - walkBob);
    ctx.quadraticCurveTo(-12 + capeSway, -64 - walkBob, -24 + capeSway, -52 - walkBob);
    ctx.stroke();

    // Expressive Bold Eyebrows & Eyes
    const lookX = Math.cos(h.facing) * 3;
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(-5.5 + lookX, -29 - walkBob, 2.8, 0, Math.PI * 2);
    ctx.arc(5.5 + lookX, -29 - walkBob, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-9 + lookX, -34 - walkBob);
    ctx.lineTo(-2 + lookX, -33 - walkBob);
    ctx.moveTo(9 + lookX, -34 - walkBob);
    ctx.lineTo(2 + lookX, -33 - walkBob);
    ctx.stroke();

    // Oversized Signature Cartoon Weapon
    ctx.save();
    ctx.translate(0, -10 - walkBob);
    const swingOffset = h.attackAnim > 0 ? Math.sin(h.attackAnim * Math.PI) * 1.55 : 0;
    ctx.rotate(h.facing + swingOffset - 0.35);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;

    if (def.weaponType === 'guandao') {
      ctx.fillStyle = '#78350F';
      ctx.fillRect(6, -3.5, 30, 7);
      ctx.strokeRect(6, -3.5, 30, 7);
      ctx.fillStyle = '#F5B027';
      ctx.beginPath();
      ctx.moveTo(32, -14);
      ctx.quadraticCurveTo(58, -5, 52, 14);
      ctx.lineTo(32, 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (def.weaponType === 'talisman') {
      ctx.fillStyle = '#A855F7';
      ctx.beginPath();
      ctx.arc(30, 0, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FDE047';
      ctx.beginPath();
      ctx.arc(30, 0, 5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#94A3B8';
      ctx.fillRect(4, -3, 36, 6);
      ctx.strokeRect(4, -3, 36, 6);
      ctx.fillStyle = def.weaponType === 'dragonspear' ? '#38BDF8' : '#E2E8F0';
      ctx.beginPath();
      ctx.moveTo(38, -10);
      ctx.lineTo(60, 0);
      ctx.lineTo(38, 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();

    this.drawUnitHpBar(ctx, 0, -64, 66, h.hp / h.derived.maxHp, '#22C55E', `${h.name} Lv.${h.level}`);
    ctx.restore();
  }

  private drawOrbitingSpirits(ctx: CanvasRenderingContext2D, spirits: BeastSpiritId[], time: number): void {
    const colors: Record<BeastSpiritId, string> = {
      qinglong: '#10B981',
      baihu: '#F8FAFC',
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
      const ang = time * 2.4 + (Math.PI * 2 * i) / spirits.length;
      const sx = Math.cos(ang) * 46;
      const sy = Math.sin(ang) * 26 - 24;
      ctx.fillStyle = colors[sp];
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(sx, sy, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = sp === 'baihu' ? INK : '#FFFFFF';
      ctx.font = '900 11px "Noto Sans SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(glyphs[sp], sx, sy + 4);
    }
  }

  private drawAlly(ctx: CanvasRenderingContext2D, a: AllySummon): void {
    ctx.save();
    ctx.translate(a.x, a.y);
    const bob = Math.abs(Math.sin(a.walkPhase)) * 4;

    ctx.fillStyle = 'rgba(20, 12, 6, 0.32)';
    ctx.beginPath();
    ctx.ellipse(0, 12, 22, 12, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    if (a.kind === 'xuanwu_card') {
      // Sculpted Cartoon Black Tortoise with armored shell + head!
      ctx.fillStyle = '#0369A1';
      ctx.beginPath();
      ctx.ellipse(0, -4 - bob, 26, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.arc(0, -6 - bob, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#7DD3FC';
      ctx.beginPath();
      ctx.arc(0, -24 - bob, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillStyle = a.hitFlash > 0 ? '#FFFFFF' : a.color;
      ctx.beginPath();
      ctx.roundRect(-14, -18 - bob, 28, 30, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = a.accentColor;
      ctx.beginPath();
      ctx.arc(0, -26 - bob, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    this.drawUnitHpBar(ctx, 0, -46, 48, a.hp / a.maxHp, '#38BDF8', a.name);
    ctx.restore();
  }

  private drawEnemy(ctx: CanvasRenderingContext2D, e: EnemyEntity, time: number): void {
    ctx.save();
    ctx.translate(e.x, e.y);

    if (e.dying) {
      const t = Math.max(0, e.deathTimer / (e.isBoss ? 0.55 : 0.3));
      ctx.globalAlpha = t;
      ctx.rotate((1 - t) * 1.3);
      ctx.scale(0.8 + t * 0.2, 0.8 + t * 0.2);
    } else if (e.policy === 'stealth_assassin') {
      ctx.globalAlpha = 0.78 + Math.sin(time * 10) * 0.14;
    }

    const r = e.radius;
    const bob = Math.abs(Math.sin(e.walkPhase)) * (e.isBoss ? 5.5 : 3.8);

    // Shadow
    ctx.fillStyle = 'rgba(20, 12, 6, 0.35)';
    ctx.beginPath();
    ctx.ellipse(0, r * 0.65, r * 1.08, r * 0.56, 0, 0, Math.PI * 2);
    ctx.fill();

    // Magic Immunity purple-gold ring
    if (e.magicImmune && !e.dying) {
      ctx.strokeStyle = '#C084FC';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.ellipse(0, r * 0.5, r * 1.28, r * 0.76, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.strokeStyle = INK;
    ctx.lineWidth = e.isBoss ? 3.8 : 3;

    // Custom Iconic Clash-Style Creature Silhouettes!
    if (e.spiritId === 'baihu' || e.templateId === 'wild_tiger') {
      this.drawTigerSilhouette(ctx, r, bob, e.hitFlash > 0 ? '#FFFFFF' : e.color, e.accentColor);
    } else if (e.spiritId === 'xuanwu') {
      this.drawTortoiseSilhouette(ctx, r, bob, e.hitFlash > 0 ? '#FFFFFF' : e.color, e.accentColor);
    } else if (e.spiritId === 'qinglong') {
      this.drawDragonSilhouette(ctx, r, bob, time, e.hitFlash > 0 ? '#FFFFFF' : e.color, e.accentColor);
    } else if (e.spiritId === 'zhuque') {
      this.drawPhoenixSilhouette(ctx, r, bob, time, e.hitFlash > 0 ? '#FFFFFF' : e.color, e.accentColor);
    } else if (e.spiritId === 'qilin') {
      this.drawQilinSilhouette(ctx, r, bob, e.hitFlash > 0 ? '#FFFFFF' : e.color, e.accentColor);
    } else if (e.templateId === 'wild_boar') {
      this.drawBoarSilhouette(ctx, r, bob, e.hitFlash > 0 ? '#FFFFFF' : e.color);
    } else {
      this.drawHumanoidEnemySilhouette(ctx, e, r, bob);
    }

    // Status indicators & HP Bar
    if (!e.dying) {
      if (e.stunTimer > 0) {
        ctx.fillStyle = '#FDE047';
        ctx.font = '900 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('★ 晕', 0, -r * 1.75);
      } else if (e.silenceTimer > 0) {
        ctx.fillStyle = '#E879F9';
        ctx.font = '900 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('沉默', 0, -r * 1.75);
      }
      if (e.isBoss || e.hp < e.maxHp || e.isWild) {
        this.drawUnitHpBar(
          ctx,
          0,
          -r * 1.55 - (e.isBoss ? 18 : 8),
          e.isBoss ? 82 : 44,
          e.hp / e.maxHp,
          e.isWild ? '#F59E0B' : '#EF4444',
          e.isBoss || e.isWild ? e.name : undefined,
        );
      }
    }

    ctx.restore();
  }

  private drawTigerSilhouette(
    ctx: CanvasRenderingContext2D,
    r: number,
    bob: number,
    bodyColor: string,
    stripeColor: string,
  ): void {
    // Ears
    ctx.fillStyle = bodyColor;
    ctx.beginPath();
    ctx.arc(-r * 0.62, -r * 0.82 - bob, r * 0.34, 0, Math.PI * 2);
    ctx.arc(r * 0.62, -r * 0.82 - bob, r * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Round tiger head/body
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.12 - bob, r * 0.95, r * 0.82, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Tiger forehead stripes
    ctx.strokeStyle = stripeColor === '#38BDF8' ? '#1E3A8A' : '#2A1A12';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-6, -r * 0.72 - bob);
    ctx.lineTo(6, -r * 0.72 - bob);
    ctx.moveTo(-8, -r * 0.56 - bob);
    ctx.lineTo(8, -r * 0.56 - bob);
    ctx.stroke();
    // Fierce eyes & snout
    ctx.fillStyle = '#FDE047';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(-r * 0.32, -r * 0.22 - bob, 4.5, 0, Math.PI * 2);
    ctx.arc(r * 0.32, -r * 0.22 - bob, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#F43F5E';
    ctx.beginPath();
    ctx.arc(0, 2 - bob, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawTortoiseSilhouette(
    ctx: CanvasRenderingContext2D,
    r: number,
    bob: number,
    shellColor: string,
    glowColor: string,
  ): void {
    // 4 chunky legs
    ctx.fillStyle = '#0F766E';
    for (const [lx, ly] of [
      [-r * 0.72, r * 0.35],
      [r * 0.72, r * 0.35],
      [-r * 0.72, -r * 0.35],
      [r * 0.72, -r * 0.35],
    ]) {
      ctx.beginPath();
      ctx.arc(lx, ly - bob * 0.5, r * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    // Domed octagonal shell
    ctx.fillStyle = shellColor;
    ctx.beginPath();
    ctx.ellipse(0, -bob, r * 1.05, r * 0.85, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Glowing center hexagon rune
    ctx.fillStyle = glowColor;
    ctx.beginPath();
    ctx.ellipse(0, -4 - bob, r * 0.52, r * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Dragon-turtle head peeking out
    ctx.fillStyle = '#38BDF8';
    ctx.beginPath();
    ctx.arc(0, r * 0.78 - bob, r * 0.36, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FDE047';
    ctx.beginPath();
    ctx.arc(-5, r * 0.82 - bob, 3, 0, Math.PI * 2);
    ctx.arc(5, r * 0.82 - bob, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawDragonSilhouette(
    ctx: CanvasRenderingContext2D,
    r: number,
    bob: number,
    time: number,
    bodyColor: string,
    glowColor: string,
  ): void {
    const wave = Math.sin(time * 5) * 8;
    // Coiled serpentine tail
    ctx.strokeStyle = INK;
    ctx.lineWidth = 18;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-r * 0.9, r * 0.3 - bob);
    ctx.quadraticCurveTo(wave, r * 0.9, r * 0.95, 0 - bob);
    ctx.stroke();
    ctx.strokeStyle = bodyColor;
    ctx.lineWidth = 12;
    ctx.stroke();

    // Dragon horned head
    ctx.fillStyle = bodyColor;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(0, -r * 0.35 - bob, r * 0.72, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Golden antlers
    ctx.strokeStyle = '#FDE047';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-10, -r * 0.9 - bob);
    ctx.lineTo(-22, -r * 1.45 - bob);
    ctx.moveTo(10, -r * 0.9 - bob);
    ctx.lineTo(22, -r * 1.45 - bob);
    ctx.stroke();
    // Glowing jade mane & eyes
    ctx.fillStyle = glowColor;
    ctx.beginPath();
    ctx.arc(-8, -r * 0.42 - bob, 4.5, 0, Math.PI * 2);
    ctx.arc(8, -r * 0.42 - bob, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawPhoenixSilhouette(
    ctx: CanvasRenderingContext2D,
    r: number,
    bob: number,
    time: number,
    bodyColor: string,
    flameColor: string,
  ): void {
    const flap = Math.sin(time * 10) * 10;
    // Wide flaming wings
    ctx.fillStyle = bodyColor;
    ctx.beginPath();
    ctx.moveTo(-6, -12 - bob);
    ctx.quadraticCurveTo(-r * 1.7, -r * 0.9 - flap, -r * 1.4, r * 0.3 - bob);
    ctx.lineTo(-6, 4 - bob);
    ctx.moveTo(6, -12 - bob);
    ctx.quadraticCurveTo(r * 1.7, -r * 0.9 - flap, r * 1.4, r * 0.3 - bob);
    ctx.lineTo(6, 4 - bob);
    ctx.fill();
    ctx.stroke();
    // Golden body + crest
    ctx.fillStyle = flameColor;
    ctx.beginPath();
    ctx.arc(0, -10 - bob, r * 0.62, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FDE047';
    ctx.beginPath();
    ctx.moveTo(-5, -2 - bob);
    ctx.lineTo(0, 10 - bob);
    ctx.lineTo(5, -2 - bob);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  private drawQilinSilhouette(
    ctx: CanvasRenderingContext2D,
    r: number,
    bob: number,
    bodyColor: string,
    goldColor: string,
  ): void {
    // Majestic Qilin mane aura
    ctx.fillStyle = goldColor;
    ctx.beginPath();
    ctx.arc(0, -r * 0.25 - bob, r * 0.98, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = bodyColor;
    ctx.beginPath();
    ctx.arc(0, -r * 0.28 - bob, r * 0.72, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Twin golden horns
    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.moveTo(-14, -r * 0.85 - bob);
    ctx.lineTo(-24, -r * 1.55 - bob);
    ctx.lineTo(-4, -r * 0.95 - bob);
    ctx.moveTo(14, -r * 0.85 - bob);
    ctx.lineTo(24, -r * 1.55 - bob);
    ctx.lineTo(4, -r * 0.95 - bob);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.arc(-9, -r * 0.32 - bob, 5, 0, Math.PI * 2);
    ctx.arc(9, -r * 0.32 - bob, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawBoarSilhouette(
    ctx: CanvasRenderingContext2D,
    r: number,
    bob: number,
    bodyColor: string,
  ): void {
    ctx.fillStyle = bodyColor;
    ctx.beginPath();
    ctx.ellipse(0, -4 - bob, r * 1.05, r * 0.78, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Pinkish snout & ivory tusks
    ctx.fillStyle = '#FDBA74';
    ctx.beginPath();
    ctx.ellipse(0, 4 - bob, 9, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFFBEB';
    ctx.beginPath();
    ctx.moveTo(-9, 5 - bob);
    ctx.lineTo(-16, -5 - bob);
    ctx.lineTo(-5, 1 - bob);
    ctx.moveTo(9, 5 - bob);
    ctx.lineTo(16, -5 - bob);
    ctx.lineTo(5, 1 - bob);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(-6, -6 - bob, 3, 0, Math.PI * 2);
    ctx.arc(6, -6 - bob, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawHumanoidEnemySilhouette(
    ctx: CanvasRenderingContext2D,
    e: EnemyEntity,
    r: number,
    bob: number,
  ): void {
    const fill = e.hitFlash > 0 ? '#FFFFFF' : e.color;
    // Torso armor
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(-r * 0.75, -r * 0.55 - bob, r * 1.5, r * 1.2, r * 0.38);
    ctx.fill();
    ctx.stroke();

    // Head + helmet
    ctx.fillStyle = e.policy === 'stealth_assassin' ? '#3B0764' : '#F3CFAF';
    ctx.beginPath();
    ctx.arc(0, -r * 0.92 - bob, r * 0.58, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Helmet dome
    ctx.fillStyle = e.isBoss ? '#7F1D1D' : '#1E293B';
    ctx.beginPath();
    ctx.arc(0, -r * 1.06 - bob, r * 0.58, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Role accessories
    ctx.fillStyle = e.hitFlash > 0 ? '#FFFFFF' : e.accentColor;
    if (e.isBoss) {
      // Grand Boss horned war-crown + crimson feathers
      ctx.beginPath();
      ctx.moveTo(-r * 0.55, -r * 1.15 - bob);
      ctx.lineTo(-r * 1.15, -r * 2.05 - bob);
      ctx.lineTo(-r * 0.2, -r * 1.35 - bob);
      ctx.lineTo(0, -r * 1.85 - bob);
      ctx.lineTo(r * 0.2, -r * 1.35 - bob);
      ctx.lineTo(r * 1.15, -r * 2.05 - bob);
      ctx.lineTo(r * 0.55, -r * 1.15 - bob);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (e.policy === 'shield_front') {
      // Studded iron kite shield
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.roundRect(-r * 1.15, -r * 0.48 - bob, r * 0.72, r * 1.18, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#F5B027';
      ctx.beginPath();
      ctx.arc(-r * 0.79, r * 0.1 - bob, 3.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (e.policy === 'ranged_kiter') {
      // Crossbow arc
      ctx.strokeStyle = '#D97706';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(r * 0.78, -r * 0.1 - bob, r * 0.55, -1.1, 1.1);
      ctx.stroke();
    } else if (e.policy === 'stealth_assassin') {
      // Twin violet daggers
      ctx.fillStyle = '#C4B5FD';
      ctx.beginPath();
      ctx.moveTo(r * 0.68, -bob);
      ctx.lineTo(r * 1.5, -7 - bob);
      ctx.lineTo(r * 0.85, 6 - bob);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (e.policy === 'cavalry_charger') {
      // Crimson war-lance
      ctx.fillStyle = '#EF4444';
      ctx.beginPath();
      ctx.moveTo(r * 0.7, -r * 0.6 - bob);
      ctx.lineTo(r * 1.6, -r * 0.2 - bob);
      ctx.lineTo(r * 0.7, r * 0.2 - bob);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Angry slanted cartoon eyes
    ctx.fillStyle = e.isBoss || e.policy === 'stealth_assassin' ? '#FDE047' : INK;
    ctx.beginPath();
    ctx.arc(-r * 0.22, -r * 0.88 - bob, e.isBoss ? 4 : 2.5, 0, Math.PI * 2);
    ctx.arc(r * 0.22, -r * 0.88 - bob, e.isBoss ? 4 : 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawUnitHpBar(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    ratio: number,
    fillColor: string,
    label?: string,
  ): void {
    const clamped = Math.max(0, Math.min(1, ratio));
    const h = 7;
    if (label) {
      ctx.font = '700 12px "Noto Sans SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.strokeText(label, x, y - 5);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(label, x, y - 5);
    }
    ctx.fillStyle = '#24160F';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y, w, h, 3);
    ctx.fill();
    ctx.stroke();

    if (clamped > 0) {
      ctx.fillStyle = fillColor;
      ctx.beginPath();
      ctx.roundRect(x - w / 2 + 1, y + 1, (w - 2) * clamped, h - 2, 2);
      ctx.fill();
    }
  }

  private drawProjectiles(ctx: CanvasRenderingContext2D, state: GameState): void {
    for (const p of state.projectiles) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(Math.atan2(p.vy, p.vx));
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.5;
      ctx.fillStyle = p.color;

      if (p.kind === 'frost_wave') {
        ctx.beginPath();
        ctx.arc(0, 0, 28, -0.95, 0.95);
        ctx.lineWidth = 7;
        ctx.strokeStyle = '#E0F2FE';
        ctx.stroke();
      } else if (p.kind === 'arrow') {
        ctx.beginPath();
        ctx.moveTo(-12, 0);
        ctx.lineTo(12, 0);
        ctx.lineTo(5, -5);
        ctx.moveTo(12, 0);
        ctx.lineTo(5, 5);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 3.5;
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawParticles(ctx: CanvasRenderingContext2D, state: GameState): void {
    for (let i = 0; i < state.particles.length; i++) {
      const p = state.particles[i];
      if (!p.active) continue;
      ctx.save();
      ctx.globalAlpha = p.alpha;
      if (p.shape === 'ring') {
        const progress = 1 - p.life / p.maxLife;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 5 * p.alpha;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.size * progress, p.size * 0.82 * progress, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.shape === 'slash') {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 8 * p.alpha;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, p.size, -1.05, 1.05);
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * p.alpha, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawFloatingTexts(ctx: CanvasRenderingContext2D, state: GameState): void {
    ctx.save();
    ctx.textAlign = 'center';
    for (let i = 0; i < state.floatingTexts.length; i++) {
      const ft = state.floatingTexts[i];
      if (!ft.active) continue;
      const alpha = Math.min(1, ft.life / (ft.maxLife * 0.45));
      ctx.globalAlpha = alpha;
      const px = Math.round((ft.isCrit ? 20 : 14) * ft.scale);
      ctx.font = `900 ${px}px "Lilita One", "Noto Sans SC", sans-serif`;
      ctx.strokeStyle = INK;
      ctx.lineWidth = ft.isCrit ? 4.5 : 3;
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.restore();
  }

  private drawScreenOverlays(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    viewW: number,
    viewH: number,
    camLeft: number,
    camTop: number,
  ): void {
    const hpRatio = state.hero.hp / state.hero.derived.maxHp;
    if (!state.hero.dead && hpRatio < 0.3) {
      const intensity = (0.3 - hpRatio) * 1.1;
      const grad = ctx.createRadialGradient(
        viewW / 2,
        viewH / 2,
        Math.min(viewW, viewH) * 0.32,
        viewW / 2,
        viewH / 2,
        Math.max(viewW, viewH) * 0.65,
      );
      grad.addColorStop(0, 'rgba(185, 28, 28, 0)');
      grad.addColorStop(1, `rgba(185, 28, 28, ${intensity.toFixed(2)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, viewW, viewH);
    }

    if (state.assassinAlertTimer > 0 && state.assassinLastPos) {
      const sx = state.assassinLastPos.x - camLeft;
      const sy = state.assassinLastPos.y - camTop;
      if (sx < 40 || sx > viewW - 40 || sy < 40 || sy > viewH - 40) {
        const cx = Math.max(60, Math.min(viewW - 60, sx));
        const cy = Math.max(96, Math.min(viewH - 140, sy));
        ctx.save();
        ctx.translate(cx, cy);
        ctx.fillStyle = '#7C3AED';
        ctx.strokeStyle = '#FDE047';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(-48, -18, 96, 36, 10);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '900 13px "Noto Sans SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('⚠ 刺客偷袭', 0, 5);
        ctx.restore();
      }
    }
  }
}
