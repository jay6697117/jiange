import { HERO_DEFINITIONS } from './data';
import { canTargetTower, clamp, dist, nextRandom } from './math';
import { containsPoint, zoneOf, type DangerZone } from './telegraph';
import type { AllySummon, DamageType, EnemyEntity, GameState, HeroId, Teammate } from './types';

type Role = Teammate['role'];
type Position = { x: number; y: number };
type Strike = { target: EnemyEntity; damage: number; type: DamageType; shred: number };

const spawn = {
  guard: { x: 1068, y: 1218 },
  vanguard: { x: 1200, y: 1070 },
  support: { x: 1332, y: 1218 },
};
const post = {
  guard: { x: 1068, y: 845 },
  vanguard: { x: 1200, y: 660 },
  support: { x: 1332, y: 980 },
};
const preferred: Record<Role, HeroId[]> = {
  guard: ['guanping', 'jiangwei', 'zhaoyun', 'zhaotong', 'fazheng'],
  vanguard: ['zhaoyun', 'zhaotong', 'guanping', 'jiangwei', 'fazheng'],
  support: ['fazheng', 'jiangwei', 'zhaotong', 'guanping', 'zhaoyun'],
};

export function createTeammates(seed: number, player: HeroId, count?: 1 | 2 | 3): AllySummon[] {
  if (count === undefined) return [];
  const size = count === 1 || count === 3 ? count : 2;
  const pool = Object.values(HERO_DEFINITIONS).map(def => def.id).filter(id => id !== player);
  const draft = { rngState: (seed ^ 0x83d2e75b) >>> 0 };
  const roster = Array.from({ length: size }, () => pool.splice(Math.floor(nextRandom(draft) * pool.length), 1)[0]);
  const roles: Role[] = ['guard', 'vanguard', 'support'];
  return roles.slice(0, size).map(role => {
    const heroId = preferred[role].find(id => roster.includes(id))!;
    roster.splice(roster.indexOf(heroId), 1);
    const def = HERO_DEFINITIONS[heroId];
    const maxHp = def.baseHp + 320;
    return {
      id: `teammate_${heroId}`, kind: 'teammate', name: def.name,
      teammate: { heroId, role, respawnTimer: 0, kills: 0, damage: 0, skillCd: 0, status: '待命' },
      ...spawn[role], vx: 0, vy: 0, hp: maxHp, maxHp, atk: def.baseAtk, armor: def.baseArmor,
      range: def.attackRange, speed: def.baseMoveSpeed, attackTimer: 0, ttl: 0, maxTtl: 0,
      tauntRadius: 0, reflectPct: 0, magicImmune: false, color: def.colorPrimary, accentColor: def.colorSecondary,
      facing: -Math.PI / 2, walkPhase: 0, hitFlash: 0, attackAnim: 0,
    };
  });
}

export function damageAlly(ally: AllySummon, damage: number): void {
  if (ally.hp <= 0) return;
  ally.hp = Math.max(0, ally.hp - damage);
  ally.hitFlash = 0.07;
  if (ally.teammate && ally.hp === 0) {
    ally.teammate.respawnTimer = 14;
    ally.teammate.status = '复活中';
    ally.vx = ally.vy = ally.attackAnim = 0;
  }
}

function lanePoint(x: number, y: number): Position {
  return { x: clamp(x, 760, 1640), y: clamp(y, 340, 1510) };
}

function walk(ally: AllySummon, target: Position, dt: number, zones: DangerZone[]): void {
  const goal = lanePoint(target.x, target.y);
  const d = dist(ally.x, ally.y, goal.x, goal.y);
  if (d < 1 || dt <= 0) return;
  const step = Math.min(ally.speed * dt, d);
  const x = (goal.x - ally.x) * step / d;
  const y = (goal.y - ally.y) * step / d;
  const next = { x: ally.x + x, y: ally.y + y };
  if (zones.some(zone => containsPoint(zone, next, 24))) return;
  ally.vx = (next.x - ally.x) / dt;
  ally.vy = (next.y - ally.y) / dt;
  ally.facing = Math.atan2(y, x);
  ally.x = next.x;
  ally.y = next.y;
  ally.walkPhase += step * 0.055;
}

function escape(ally: AllySummon, zones: DangerZone[], dt: number): boolean {
  if (!zones.some(zone => containsPoint(zone, ally, 24))) return false;
  for (let radius = 32; radius <= 512; radius += 32) {
    for (let i = 0; i < 8; i++) {
      const angle = i * Math.PI / 4;
      const spot = lanePoint(ally.x + Math.cos(angle) * radius, ally.y + Math.sin(angle) * radius);
      if (zones.some(zone => containsPoint(zone, spot, 28))) continue;
      walk(ally, spot, dt, []);
      return true;
    }
  }
  return false;
}

function chooseThreat(state: GameState, ally: AllySummon, role: Role): EnemyEntity | undefined {
  const coversFlank = role === 'guard' && !state.allies.some(a => a.teammate?.role === 'vanguard');
  let best: EnemyEntity | undefined;
  let bestScore = Infinity;
  for (const e of state.enemies) {
    if (e.isWild || e.dying || e.hp <= 0) continue;
    const base = dist(e.x, e.y, state.kongming.x, state.kongming.y);
    const assassin = e.policy === 'stealth_assassin';
    const distance = dist(e.x, e.y, ally.x, ally.y);
    const ranged = e.policy === 'ranged_kiter' || e.policy === 'mystic_support';
    const threatensTower = coversFlank && ranged && state.towers.some(t => canTargetTower(e, t));
    if (e.y < 420 && distance > ally.range + e.radius - 10 && !threatensTower) continue;
    if (role === 'guard' && base > (assassin ? 940 : 830) && !threatensTower) continue;
    if (role === 'support' && base > 940) continue;
    let score = role === 'guard' ? base : distance;
    if (base < 300) score -= 1500;
    if (assassin) score -= role === 'vanguard' ? 180 : 680;
    if (role === 'vanguard' && ranged) score -= 180;
    if (threatensTower) score -= 310;
    if (role === 'support' && !state.hero.dead && dist(e.x, e.y, state.hero.x, state.hero.y) < 200) score -= 320;
    if (score < bestScore) {
      bestScore = score;
      best = e;
    }
  }
  return best;
}

function rescue(state: GameState, ally: AllySummon): boolean {
  let wounded: { hp: number } | undefined;
  let woundLimit = 0;
  let lowest = 0.65;
  for (const unit of [state.hero, ...state.allies]) {
    if (unit.hp <= 0 || ('kind' in unit ? !unit.teammate : unit.dead)) continue;
    if (dist(ally.x, ally.y, unit.x, unit.y) > 320) continue;
    const maxHp = 'kind' in unit ? unit.maxHp : unit.derived.maxHp;
    const ratio = unit.hp / maxHp;
    if (ratio < lowest) {
      lowest = ratio;
      wounded = unit;
      woundLimit = maxHp;
    }
  }
  if (!wounded) return false;
  wounded.hp += Math.min(ally.atk * 2, Math.round(woundLimit * 0.15));
  return true;
}

function strike(ally: AllySummon, bot: Teammate, target: EnemyEntity): Strike {
  const def = HERO_DEFINITIONS[bot.heroId];
  ally.attackTimer = def.baseAttackInterval;
  ally.attackAnim = 1;
  const normal: Strike = { target, damage: ally.atk, type: 'physical', shred: 0 };
  if (bot.skillCd > 0 || bot.heroId === 'jiangwei') return normal;
  if (target.magicImmune && (bot.heroId === 'zhaotong' || bot.heroId === 'fazheng')) return normal;
  const skill = def.skills[bot.heroId === 'zhaotong' || bot.heroId === 'fazheng' ? 1 : 0];
  bot.skillCd = skill.cooldown;
  bot.status = skill.name;
  switch (bot.heroId) {
    case 'guanping':
      return { ...normal, damage: ally.atk * 2.3, shred: 3 };
    case 'zhaoyun':
      return { ...normal, damage: ally.atk * 1.8, type: 'pure', shred: 4 };
    case 'zhaotong':
      target.slowTimer = Math.max(target.slowTimer, 1.8);
      return { ...normal, damage: ally.atk * 2, type: 'magic' };
    case 'fazheng':
      target.silenceTimer = Math.max(target.silenceTimer, 1.5);
      return { ...normal, type: 'magic', shred: 2 };
  }
}

export function teammatesReady(state: GameState): boolean {
  if (state.wave !== 1) return true;
  if (state.waveState === 'countdown' || state.elapsed < 10) return false;
  return !state.opening || !!state.opening.firstHit || state.elapsed >= state.opening.elapsed + 10;
}

export function advanceTeammate(state: GameState, ally: AllySummon, dt: number): Strike | undefined {
  const bot = ally.teammate!;
  const def = HERO_DEFINITIONS[bot.heroId];
  const start = spawn[bot.role];
  const growth = state.wave - 1;
  ally.maxHp = def.baseHp + 320 + 115 * growth;
  ally.atk = Math.round(def.baseAtk * (1 + 0.18 * growth));
  ally.armor = def.baseArmor + 0.65 * growth;
  ally.vx = ally.vy = 0;
  bot.skillCd = Math.max(0, bot.skillCd - dt);
  ally.attackTimer = Math.max(0, ally.attackTimer - dt);
  if (ally.hp <= 0) {
    bot.respawnTimer = Math.max(0, bot.respawnTimer - dt);
    if (bot.respawnTimer > 1e-9) return;
    bot.respawnTimer = 0;
    ally.hp = ally.maxHp;
    ally.x = start.x;
    ally.y = start.y;
    bot.status = '归队';
    return;
  }
  if (!teammatesReady(state)) return;

  const zones = state.enemies.filter(e => !e.dying && e.telegraphTimer > 0).map(zoneOf);
  if (escape(ally, zones, dt)) {
    bot.status = '闪避';
    return;
  }
  if (bot.heroId === 'jiangwei' && bot.skillCd === 0 && rescue(state, ally)) {
    const skill = def.skills[1];
    bot.skillCd = skill.cooldown;
    bot.status = skill.name;
    ally.attackAnim = 1;
    return;
  }
  if (dist(ally.x, ally.y, state.kongming.x, state.kongming.y) <= 250 || state.waveState === 'countdown') {
    ally.hp = Math.min(ally.maxHp, ally.hp + ally.maxHp * 0.025 * dt);
  }
  const target = chooseThreat(state, ally, bot.role);
  if (!target) {
    bot.status = '驻防';
    walk(ally, post[bot.role], dt, zones);
    return;
  }
  const home = dist(target.x, target.y, state.kongming.x, state.kongming.y) < 300;
  // Pull the last general back into the player's reach instead of holding him
  // outside the keep while the defending player is left waiting.
  if (!home && target.isBoss && state.wave === state.totalWaves && !state.hero.dead &&
      dist(state.hero.x, state.hero.y, state.kongming.x, state.kongming.y) < 350 &&
      dist(target.x, target.y, state.hero.x, state.hero.y) > 230 &&
      !state.spawnQueue.length && !state.enemies.some(e => e !== target && !e.isWild && !e.dying && e.hp > 0)) {
    bot.status = '诱敌';
    walk(ally, { x: start.x, y: state.hero.y + 55 }, dt, zones);
    return;
  }
  if (ally.attackAnim <= 0) {
    bot.status = target.policy === 'stealth_assassin' ? '截刺客' : home ? '回援' : bot.role === 'support' ? '掩护' : '迎击';
  }
  if (dist(ally.x, ally.y, target.x, target.y) > ally.range + target.radius - 10) {
    const flank = bot.role === 'guard' ? -48 : bot.role === 'support' ? 48 : 0;
    walk(ally, { x: target.x + flank, y: target.y }, dt, zones);
    return;
  }
  ally.facing = Math.atan2(target.y - ally.y, target.x - ally.x);
  if (ally.attackTimer === 0) return strike(ally, bot, target);
}
