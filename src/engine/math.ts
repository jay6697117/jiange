import {
  DamageType,
  EnemyEntity,
  TowerEntity,
  DerivedHeroStats,
  HeroDefinition,
  HeroEntity,
  ItemDefinition,
  ItemStats,
} from './types';

/** Deterministic seeded PRNG (Mulberry32) */
export function nextRandom(state: { rngState: number }): number {
  let t = (state.rngState += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function clamp(val: number, min: number, max: number): number {
  return val < min ? min : val > max ? max : val;
}

export function canTargetTower(e: EnemyEntity, t: TowerEntity): boolean {
  return t.hp > 0 && dist(e.x, e.y, t.x, t.y) < Math.max(150, e.range);
}

export function distSq(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

export function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

export const HAZARD_TICK_SECONDS = 0.5;

export function hazardTickDamage(dps: number): number {
  return Math.round(dps * HAZARD_TICK_SECONDS);
}

/**
 * Classic Warcraft III Armor Formula:
 * Positive armor A >= 0 -> Damage Multiplier = 1 - (0.06 * A) / (1 + 0.06 * A) = 1 / (1 + 0.06 * A)
 * Negative armor A < 0  -> Damage Multiplier = min(1.71, 2 - 0.94^|A|)
 */
export function computeArmorMultiplier(armor: number): number {
  if (armor >= 0) {
    return 1 / (1 + 0.06 * armor);
  }
  const amp = 2 - Math.pow(0.94, Math.abs(armor));
  return Math.min(1.71, amp);
}

/**
 * Resolves final damage accounting for:
 * - Physical armor / negative-armor shred amplification
 * - Magic resistance (15%) & Magic Immunity
 * - Pure/Chaos damage & piercesMagicImmunity override
 */
export function calculateFinalDamage(params: {
  rawDamage: number;
  damageType: DamageType;
  targetArmor: number;
  targetMagicImmune: boolean;
  piercesMagicImmunity?: boolean;
  critMultiplier?: number;
}): { damage: number; blockedByImmunity: boolean } {
  const {
    rawDamage,
    damageType,
    targetArmor,
    targetMagicImmune,
    piercesMagicImmunity = false,
    critMultiplier = 1,
  } = params;

  if (rawDamage <= 0) return { damage: 0, blockedByImmunity: false };

  if (damageType === 'magic' && targetMagicImmune && !piercesMagicImmunity) {
    return { damage: 0, blockedByImmunity: true };
  }

  if (damageType === 'pure') {
    return {
      damage: Math.max(1, Math.round(rawDamage * critMultiplier)),
      blockedByImmunity: false,
    };
  }

  if (damageType === 'magic') {
    const resMult = piercesMagicImmunity ? 1.0 : 0.85;
    return {
      damage: Math.max(1, Math.round(rawDamage * critMultiplier * resMult)),
      blockedByImmunity: false,
    };
  }

  // Physical damage
  const armMult = computeArmorMultiplier(targetArmor);
  return {
    damage: Math.max(1, Math.round(rawDamage * critMultiplier * armMult)),
    blockedByImmunity: false,
  };
}

/** Recomputes full Hero Derived Stats strictly from the Active Bag (prevents dual-bag stat double-dipping) */
export function computeDerivedHeroStats(
  hero: HeroEntity,
  def: HeroDefinition,
  itemMap: Record<string, ItemDefinition>,
  hasGlobalKunlunMirror: boolean,
  hasGlobalHaotianTower: boolean,
): DerivedHeroStats {
  const lvlBonus = hero.level - 1;
  let str = def.baseStr + lvlBonus * def.strPerLvl + hero.bonusStr;
  let agi = def.baseAgi + lvlBonus * def.agiPerLvl + hero.bonusAgi;
  let int = def.baseInt + lvlBonus * def.intPerLvl + hero.bonusInt;

  // Jiangwei passive & Zhaoyun kill stacks
  if (hero.id === 'jiangwei') {
    str += hero.jiangweiPassiveStacks * 2;
    agi += hero.jiangweiPassiveStacks * 2;
    int += hero.jiangweiPassiveStacks * 2;
  }
  if (hero.id === 'zhaoyun') {
    str += hero.zhaoyunKillStacks * 2;
    agi += hero.zhaoyunKillStacks * 2;
    int += hero.zhaoyunKillStacks * 2;
  }

  let bonusAtk = hero.fazhengStealTimer > 0 ? hero.fazhengStealAtk : 0;
  let bonusArmor = 0;
  let bonusHp = 0;
  let bonusMp = 0;
  let bonusHpRegen = 0;
  let attackSpeedPct = 0;
  let bonusMoveSpeed = 0;
  let critChance = hero.id === 'zhaotong' ? 0.25 : hero.id === 'zhaoyun' ? 0.28 : 0.08;
  let critMult = hero.id === 'zhaotong' ? 3.5 : hero.id === 'zhaoyun' ? 4.0 : 2.0;
  let lifesteal = hero.id === 'guanping' ? 0.14 : 0;
  let cleavePct = hero.id === 'guanping' ? 0.35 : hero.id === 'zhaoyun' ? 0.3 : 0;
  let armorShred = 0;
  let cdrPct = 0;

  let fourBeastsCount = 0;
  let hasDemonGodSet = false;
  let hasExclusive = false;
  let hasKunlunMirror = hasGlobalKunlunMirror;
  let hasHaotianTower = hasGlobalHaotianTower;

  const activeSlots = hero.bags[hero.activeBag];
  const seenSetItems = new Set<string>();

  for (const itemId of activeSlots) {
    if (!itemId) continue;
    const item = itemMap[itemId];
    if (!item) continue;

    if (item.id === def.exclusiveItemId) hasExclusive = true;
    if (item.id === 'kunlun_mirror') hasKunlunMirror = true;
    if (item.id === 'haotian_tower') hasHaotianTower = true;
    if (item.setGroup === 'four_beasts' && !seenSetItems.has(item.id)) {
      seenSetItems.add(item.id);
      fourBeastsCount++;
    }
    if (item.setGroup === 'demon_god') {
      hasDemonGodSet = true;
    }

    const s: ItemStats | undefined = item.stats;
    if (!s) continue;
    if (s.str) str += s.str;
    if (s.agi) agi += s.agi;
    if (s.int) int += s.int;
    if (s.atk) bonusAtk += s.atk;
    if (s.armor) bonusArmor += s.armor;
    if (s.maxHp) bonusHp += s.maxHp;
    if (s.maxMp) bonusMp += s.maxMp;
    if (s.hpRegen) bonusHpRegen += s.hpRegen;
    if (s.attackSpeedPct) attackSpeedPct += s.attackSpeedPct;
    if (s.moveSpeed) bonusMoveSpeed += s.moveSpeed;
    if (s.critChance) critChance += s.critChance;
    if (s.critMult) critMult = Math.max(critMult, s.critMult);
    if (s.lifesteal) lifesteal += s.lifesteal;
    if (s.cleavePct) cleavePct += s.cleavePct;
    if (s.armorShred) armorShred += s.armorShred;
    if (s.cdrPct) cdrPct += s.cdrPct;
  }

  // Five-beast spirit companion passives
  if (hero.spirits.includes('qinglong')) attackSpeedPct += 18;
  if (hero.spirits.includes('baihu')) {
    critChance += 0.1;
    armorShred += 4;
  }
  if (hero.spirits.includes('zhuque')) bonusAtk += 65;
  if (hero.spirits.includes('xuanwu')) {
    bonusArmor += 10;
    bonusHp += 900;
  }
  if (hero.spirits.includes('qilin')) {
    str += 25;
    agi += 25;
    int += 25;
    lifesteal += 0.08;
  }

  // Set bonuses
  const hasFourBeastsSet = fourBeastsCount >= 3 || activeSlots.includes('four_beasts_ring');
  if (hasFourBeastsSet) {
    str += 45;
    agi += 45;
    int += 45;
    bonusArmor += 12;
  }
  if (hasDemonGodSet) {
    bonusAtk += 240;
    lifesteal += 0.18;
    critChance += 0.15;
  }

  // Exclusive weapon hero synergies
  if (hasExclusive && hero.id === 'zhaotong') {
    critMult = Math.max(critMult, 5.5);
    armorShred += 6;
  }
  if (hasExclusive && hero.id === 'guanping') {
    lifesteal += 0.12;
    cleavePct += 0.25;
  }

  // Global artifact auras
  if (hasKunlunMirror) {
    attackSpeedPct += 35;
    cdrPct += 0.25;
  }

  // Temporary buffs (haste / musou fever)
  if (hero.hasteTimer > 0) {
    attackSpeedPct += 55;
    bonusMoveSpeed += 95;
  }
  if (hero.musouTimer > 0) {
    attackSpeedPct += 45;
    bonusAtk += 140;
    cleavePct += 0.4;
    bonusMoveSpeed += 60;
  }

  const primaryVal =
    def.primaryAttr === 'str' ? str : def.primaryAttr === 'agi' ? agi : int;

  const maxHp = Math.round(def.baseHp + str * 24 + bonusHp);
  const maxMp = Math.round(def.baseMp + int * 15 + bonusMp);
  const hpRegen = 2.5 + str * 0.15 + bonusHpRegen;
  const mpRegen = 2.2 + int * 0.18;
  const atk = Math.round(def.baseAtk + primaryVal * 1.45 + bonusAtk);
  const armor = Math.round((def.baseArmor + agi * 0.18 + bonusArmor) * 10) / 10;

  const totalAtkSpeed = 1 + (agi * 1.2 + attackSpeedPct) / 100;
  const attackInterval = Math.max(0.22, def.baseAttackInterval / totalAtkSpeed);
  const moveSpeed = Math.min(480, def.baseMoveSpeed + bonusMoveSpeed);

  return {
    maxHp,
    maxMp,
    hpRegen,
    mpRegen,
    atk,
    armor,
    moveSpeed,
    attackInterval,
    critChance: Math.min(0.85, critChance),
    critMult,
    lifesteal: Math.min(0.65, lifesteal),
    cleavePct: Math.min(1.0, cleavePct),
    armorShred,
    cdrPct: Math.min(0.55, cdrPct),
    skillAmp: 1 + int * 0.015,
    str: Math.round(str),
    agi: Math.round(agi),
    int: Math.round(int),
    hasFourBeastsSet,
    hasDemonGodSet,
    hasExclusive,
    hasKunlunMirror,
    hasHaotianTower,
  };
}

/** Uniform Spatial Hash Grid for O(1) neighbor queries in large wave battles */
export class SpatialHashGrid<T extends { x: number; y: number }> {
  private readonly cellSize: number;
  private readonly buckets = new Map<number, T[]>();

  constructor(cellSize = 96) {
    this.cellSize = cellSize;
  }

  clear(): void {
    this.buckets.clear();
  }

  private key(cx: number, cy: number): number {
    return ((cx + 512) << 12) | (cy + 512);
  }

  insert(item: T): void {
    const cx = Math.floor(item.x / this.cellSize);
    const cy = Math.floor(item.y / this.cellSize);
    const k = this.key(cx, cy);
    let bucket = this.buckets.get(k);
    if (!bucket) {
      bucket = [];
      this.buckets.set(k, bucket);
    }
    bucket.push(item);
  }

  queryRadius(x: number, y: number, radius: number, out: T[] = []): T[] {
    out.length = 0;
    const minX = Math.floor((x - radius) / this.cellSize);
    const maxX = Math.floor((x + radius) / this.cellSize);
    const minY = Math.floor((y - radius) / this.cellSize);
    const maxY = Math.floor((y + radius) / this.cellSize);
    const rSq = radius * radius;
    for (let cy = minY; cy <= maxY; cy++) {
      for (let cx = minX; cx <= maxX; cx++) {
        const bucket = this.buckets.get(this.key(cx, cy));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const item = bucket[i];
          if (distSq(x, y, item.x, item.y) <= rSq) {
            out.push(item);
          }
        }
      }
    }
    return out;
  }
}
