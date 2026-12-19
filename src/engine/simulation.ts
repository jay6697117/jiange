import {
  canCallWaveEarly, earlyBonus, getOpeningFeedback, isOpeningAvailable, isOpeningTowerReady,
  OPENING_GATE_TOWER, OPENING_RALLY, recordOpeningDamage, type OpeningChoice,
} from './opening';
import {
  DIFFICULTY_CONFIG,
  HERO_DEFINITIONS,
  HERO_SPAWN_POS,
  ITEMS,
  KONGMING_POS,
  MAIN_WAYPOINTS,
  MANDATE_CARDS,
  MYSTIC_HEAL,
  NPCS,
  QUIZ_QUESTIONS,
  RECIPES,
  SHOP_ITEM_IDS,
  STEALTH_LEFT_WAYPOINTS,
  STEALTH_RIGHT_WAYPOINTS,
  WAVES,
  WILD_CAMPS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  ZONE_WARPS,
} from './data';
import { beginDamageAction, finishCombatFeedbackFrame, queueSound, recordEnemyDamage } from './combatFeedback';
import { MANDATE_DECK, MAX_MANDATE_LEVEL, mandateReserve, mandateValues, normalizeElixir, thunderTarget } from './mandates';
import {
  calculateFinalDamage,
  canTargetTower,
  clamp,
  computeArmorMultiplier,
  computeDerivedHeroStats,
  dist,
  distSq,
  HAZARD_TICK_SECONDS,
  hazardTickDamage,
  nextRandom,
  SpatialHashGrid,
} from './math';
import { clearQilinGuard, fortifyLimit, protectKongming, qilinLimited } from './protection';
import { advanceTeammate, createTeammates, damageAlly, teammatesReady } from './teammates';
import { advanceBossCast, armoredDamage, beginBossCast, finishBossStage, stageDamage } from './bossCast';
import { advanceTelegraph, beginTelegraph, cancelTelegraph, containsPoint, zoneOf } from './telegraph';
import {
  AllySummon,
  BeastSpiritId,
  DamageAction,
  DamageType,
  DifficultyId,
  EnemyDamageSource,
  EnemyEntity,
  EnemyPolicy,
  FloatingText,
  GameState,
  HeroId,
  HudSnapshot,
  InputState,
  KongmingDamageTotal,
  MandateCardId,
  Particle,
  NpcEntity,
  TowerEntity,
  WildCampDef,
  ZoneId,
} from './types';

const PARTICLE_POOL_SIZE = 512;
const FLOATING_TEXT_POOL_SIZE = 128;
const KONGMING_DAMAGE_WINDOW = 10;

const enemySpatialGrid = new SpatialHashGrid<EnemyEntity>(96);
const queryScratch: EnemyEntity[] = [];

function createEmptyParticlePool(): Particle[] {
  const pool: Particle[] = new Array(PARTICLE_POOL_SIZE);
  for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
    pool[i] = {
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      size: 4,
      color: '#FFFFFF',
      alpha: 1,
      life: 0,
      maxLife: 0.4,
      gravity: 0,
      shape: 'circle',
      angle: 0,
    };
  }
  return pool;
}

function createEmptyTextPool(): FloatingText[] {
  const pool: FloatingText[] = new Array(FLOATING_TEXT_POOL_SIZE);
  for (let i = 0; i < FLOATING_TEXT_POOL_SIZE; i++) {
    pool[i] = {
      active: false,
      x: 0,
      y: 0,
      vy: -45,
      text: '',
      color: '#FFFFFF',
      scale: 1,
      life: 0,
      maxLife: 0.9,
      isCrit: false,
    };
  }
  return pool;
}

export function spawnParticle(
  state: GameState,
  opts: Omit<Particle, 'active' | 'alpha' | 'life'>,
): void {
  const p = state.particles[state.particleCursor];
  state.particleCursor = (state.particleCursor + 1) % PARTICLE_POOL_SIZE;
  p.active = true;
  p.x = opts.x;
  p.y = opts.y;
  p.vx = opts.vx;
  p.vy = opts.vy;
  p.size = opts.size;
  p.color = opts.color;
  p.alpha = 1;
  p.life = opts.maxLife;
  p.maxLife = opts.maxLife;
  p.gravity = opts.gravity;
  p.shape = opts.shape;
  p.angle = opts.angle;
  p.dangerImpact = opts.dangerImpact;
}

export function spawnBurst(
  state: GameState,
  x: number,
  y: number,
  color: string,
  count: number,
  speed = 150,
  size = 6,
): void {
  for (let i = 0; i < count; i++) {
    const a = nextRandom(state.effects) * Math.PI * 2;
    const spd = speed * (0.35 + nextRandom(state.effects) * 0.75);
    spawnParticle(state, {
      x,
      y,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd - 20,
      size: size * (0.65 + nextRandom(state.effects) * 0.65),
      color,
      maxLife: 0.28 + nextRandom(state.effects) * 0.34,
      gravity: 160,
      shape: i % 3 === 0 ? 'spark' : 'circle',
      angle: a,
    });
  }
}

export function spawnFloatingText(
  state: GameState,
  x: number,
  y: number,
  text: string,
  color: string,
  isCrit = false,
): void {
  const ft = state.floatingTexts[state.floatingTextCursor];
  state.floatingTextCursor = (state.floatingTextCursor + 1) % FLOATING_TEXT_POOL_SIZE;
  ft.active = true;
  ft.x = x + (nextRandom(state.effects) - 0.5) * 24;
  ft.y = y - 18;
  ft.vy = isCrit ? -68 : -44;
  ft.text = text;
  ft.color = color;
  ft.scale = isCrit ? 1.32 : 1.0;
  ft.life = isCrit ? 1.05 : 0.78;
  ft.maxLife = ft.life;
  ft.isCrit = isCrit;
}

export function pushBanner(
  state: GameState,
  title: string,
  subtitle: string,
  tone: 'gold' | 'crimson' | 'jade' | 'purple' = 'gold',
  ttl = 3.8,
): void {
  state.banners.push({
    id: state.nextBannerId++,
    title,
    subtitle,
    tone,
    ttl,
  });
  if (state.banners.length > 3) {
    state.banners.shift();
  }
}

function pushSound(state: GameState, type: GameState['soundQueue'][number]['type'], weight = 1): void {
  queueSound(state, { type, weight });
}

function nextId(state: GameState, prefix: string): string {
  return `${prefix}_${state.nextEntityId++}`;
}

function hasArtifactInEitherBag(state: GameState, itemId: string): boolean {
  return state.hero.bags[0].includes(itemId) || state.hero.bags[1].includes(itemId);
}

export function recalcHeroStats(state: GameState): void {
  const def = HERO_DEFINITIONS[state.hero.id];
  const prevMaxHp = state.hero.derived.maxHp || def.baseHp;
  const prevMaxMp = state.hero.derived.maxMp || def.baseMp;
  const hasMirror = hasArtifactInEitherBag(state, 'kunlun_mirror');
  const hasTower = hasArtifactInEitherBag(state, 'haotian_tower');

  // Grant beast spirits automatically if hero owns beast items in active bag
  for (const itemId of state.hero.bags[state.hero.activeBag]) {
    if (!itemId) continue;
    const item = ITEMS[itemId];
    if (item?.spiritGrant && !state.hero.spirits.includes(item.spiritGrant)) {
      state.hero.spirits.push(item.spiritGrant);
    }
  }

  state.hero.derived = computeDerivedHeroStats(state.hero, def, ITEMS, hasMirror, hasTower);
  const hpRatio = prevMaxHp > 0 ? state.hero.hp / prevMaxHp : 1;
  const mpRatio = prevMaxMp > 0 ? state.hero.mp / prevMaxMp : 1;
  if (!state.hero.dead) {
    state.hero.hp = clamp(
      Math.round(hpRatio * state.hero.derived.maxHp),
      1,
      state.hero.derived.maxHp,
    );
    state.hero.mp = clamp(
      Math.round(mpRatio * state.hero.derived.maxMp),
      0,
      state.hero.derived.maxMp,
    );
  }
}

function spawnWildEnemy(state: GameState, camp: WildCampDef): EnemyEntity {
  const diff = DIFFICULTY_CONFIG[state.difficulty];
  const enemy: EnemyEntity = {
    id: nextId(state, 'wild'),
    templateId: camp.id,
    name: camp.name,
    policy: 'wild_beast',
    x: camp.x,
    y: camp.y,
    vx: 0,
    vy: 0,
    radius: camp.radius,
    hp: Math.round(camp.hp * (camp.isBoss ? diff.enemyHpMult : 1)),
    maxHp: Math.round(camp.hp * (camp.isBoss ? diff.enemyHpMult : 1)),
    atk: Math.round(camp.atk * (camp.isBoss ? diff.enemyAtkMult : 1)),
    baseArmor: camp.armor,
    armorShred: 0,
    speed: camp.speed,
    range: camp.radius + 46,
    attackInterval: 1.25,
    attackTimer: 0.4,
    goldBounty: Math.round(camp.goldBounty * diff.rewardMult),
    woodBounty: Math.round(camp.woodBounty * diff.rewardMult),
    xpBounty: camp.xpBounty,
    color: camp.color,
    accentColor: camp.accentColor,
    isBoss: camp.isBoss,
    isWild: true,
    wildCampId: camp.id,
    magicImmune: !!camp.magicImmune,
    dropItemId: camp.dropItemId,
    dropChance: camp.dropChance,
    spiritId: camp.spiritId,
    waypointIdx: 0,
    facing: Math.PI / 2,
    walkPhase: 0,
    hitFlash: 0,
    attackAnim: 0,
    slowTimer: 0,
    burnTimer: 0,
    burnDps: 0,
    silenceTimer: 0,
    stunTimer: 0,
    skillTimer: 5.5,
    skillInterval: camp.isBoss ? 7.5 : 99,
    skillType: camp.telegraphType,
    telegraphTimer: 0,
    telegraphMax: 0.7,
    telegraphX: camp.x,
    telegraphY: camp.y,
    telegraphRadius: 110,
    dying: false,
    deathTimer: 0,
    homeX: camp.x,
    homeY: camp.y,
  };
  state.enemies.push(enemy);
  return enemy;
}

export function createGameState(options: {
  heroId: HeroId;
  difficulty: DifficultyId;
  seed?: number;
  bonusGift?: boolean;
  botCount?: 1 | 2 | 3;
}): GameState {
  const { heroId, difficulty, seed = 20260808, bonusGift = false } = options;
  const def = HERO_DEFINITIONS[heroId];

  const towers: TowerEntity[] = [
    {
      id: 'tower_gate_l',
      name: '剑阁左箭塔',
      x: 1068,
      y: 785,
      level: 1,
      maxLevel: 5,
      hp: 2600,
      maxHp: 2600,
      atk: 54,
      range: 310,
      attackCooldown: 0.9,
      attackTimer: 0,
      kind: 'arrow',
    },
    {
      id: 'tower_gate_r',
      name: '剑阁右箭塔',
      x: 1332,
      y: 785,
      level: 1,
      maxLevel: 5,
      hp: 2600,
      maxHp: 2600,
      atk: 54,
      range: 310,
      attackCooldown: 0.9,
      attackTimer: 0,
      kind: 'arrow',
    },
    {
      id: 'tower_inner_l',
      name: '八卦左灵塔',
      x: 1080,
      y: 1120,
      level: 1,
      maxLevel: 5,
      hp: 3200,
      maxHp: 3200,
      atk: 64,
      range: 330,
      attackCooldown: 0.85,
      attackTimer: 0,
      kind: 'bagua',
    },
    {
      id: 'tower_inner_r',
      name: '八卦右灵塔',
      x: 1320,
      y: 1120,
      level: 1,
      maxLevel: 5,
      hp: 3200,
      maxHp: 3200,
      atk: 64,
      range: 330,
      attackCooldown: 0.85,
      attackTimer: 0,
      kind: 'bagua',
    },
  ];

  const initialMainBag: (string | null)[] = ['steel_blade', null, null, null, null, null];
  const initialSubBag: (string | null)[] = ['hp_elixir', 'kongming_aegis', null, null, null, null];

  const state: GameState = {
    seed,
    rngState: seed >>> 0,
    effects: { rngState: (seed ^ 0xa511e9b3) >>> 0 },
    difficulty,
    elapsed: 0,
    timeScale: 1,
    hitstop: 0,
    cameraX: HERO_SPAWN_POS.x,
    cameraY: HERO_SPAWN_POS.y - 60,
    cameraTrauma: 0,
    wave: 1,
    totalWaves: WAVES.length,
    waveState: 'countdown',
    waveTimer: 11,
    opening: null,
    openingFeedback: null,
    spawnQueue: [],
    gold: bonusGift ? 1750 : 750,
    wood: bonusGift ? 18 : 8,
    elixir: 5,
    maxElixir: 10,
    mandateDeck: [...MANDATE_DECK],
    mandateHand: ['xuanwu_taunt', 'fire_barrels', 'wooden_ox'],
    mandateChoice: 0,
    mandateVersion: 0,
    nextCastId: 1,
    lastTelegraphHits: [],
    thunderInterrupts: [],
    mandateCds: {
      xuanwu_taunt: 0,
      fire_barrels: 0,
      wooden_ox: 0,
      swift_march: 0,
      sky_thunder: 0,
    },
    mandateLevel: 1,
    kills: 0,
    bossesSlain: 0,
    artifactsForged: 0,
    forgedItemIds: [],
    comboCount: 0,
    comboTimer: 0,
    hero: {
      id: heroId,
      name: def.name,
      title: def.title,
      x: HERO_SPAWN_POS.x,
      y: HERO_SPAWN_POS.y,
      vx: 0,
      vy: 0,
      targetX: null,
      targetY: null,
      attackTargetId: null,
      facing: -Math.PI / 2,
      level: 1,
      xp: 0,
      xpToNext: 220,
      hp: def.baseHp,
      mp: def.baseMp,
      bonusStr: 0,
      bonusAgi: 0,
      bonusInt: 0,
      derived: {
        maxHp: def.baseHp,
        maxMp: def.baseMp,
        hpRegen: 4,
        mpRegen: 3,
        atk: def.baseAtk,
        armor: def.baseArmor,
        moveSpeed: def.baseMoveSpeed,
        attackInterval: def.baseAttackInterval,
        critChance: 0.1,
        critMult: 2,
        lifesteal: 0,
        cleavePct: 0,
        armorShred: 0,
        cdrPct: 0,
        skillAmp: 1,
        str: def.baseStr,
        agi: def.baseAgi,
        int: def.baseInt,
        hasFourBeastsSet: false,
        hasDemonGodSet: false,
        hasExclusive: false,
        hasKunlunMirror: false,
        hasHaotianTower: false,
      },
      skillCooldowns: [0, 0, 0, 0],
      attackTimer: 0,
      attackAnim: 0,
      walkPhase: 0,
      squashX: 1,
      squashY: 1,
      hitFlash: 0,
      invulnTimer: 0,
      hasteTimer: 0,
      whirlwindTimer: 0,
      rage: 25,
      musouTimer: 0,
      dead: false,
      respawnTimer: 0,
      activeBag: 0,
      bagSwapLock: 0,
      bags: [initialMainBag, initialSubBag],
      consumableCds: {},
      recallCd: 0,
      spirits: [],
      spiritAttackTimer: 0,
      jiangweiPassiveStacks: 0,
      zhaoyunKillStacks: 0,
      fazhengStealAtk: 0,
      fazhengStealTimer: 0,
      fazhengReversalCd: 0,
      dashingTimer: 0,
      dashVx: 0,
      dashVy: 0,
    },
    kongming: {
      x: KONGMING_POS.x,
      y: KONGMING_POS.y,
      hp: 8500,
      maxHp: 8500,
      shield: 600,
      qilinGuard: null,
      armor: 12,
      level: 1,
      fortifyLevel: 0,
      invulnTimer: 0,
      hitFlash: 0,
      attackTimer: 0,
      reflectPct: 0.1,
      guanluBlessed: false,
      hurtAlertTimer: 0,
    },
    kongmingDamageHistory: [],
    towers,
    allies: createTeammates(seed, heroId, options.botCount),
    enemies: [],
    projectiles: [],
    hazards: [],
    npcs: NPCS.map((n) => ({ ...n })),
    npcSession: null,
    nextNpcSessionId: 1,
    wildRespawns: {},
    quests: {
      quizAnswered: 0,
      quizCorrect: 0,
      quizMax: 3,
      peltsTurnedIn: 0,
      baihuSlain: false,
      xuanwuSlain: false,
      qinglongSlain: false,
      zhuqueSlain: false,
      qilinSlain: false,
      turtleEyeDone: false,
      letter: 'missing',
      quizOrder: shuffledQuizOrder(seed),
      quizBandsAnswered: [],
      newCityOpened: false,
      newCityLevel: 0,
      guanluFourBeastsDone: false,
      guanluDemonGodDone: false,
      mirrorSlain: false,
      feiSlain: false,
      baSlain: false,
      waveSkipUsed: false,
      pendingSkip: null,
    },
    banners: [],
    nextBannerId: 1,
    nextEntityId: 1,
    assassinAlertTimer: 0,
    assassinLastPos: null,
    particles: createEmptyParticlePool(),
    particleCursor: 0,
    floatingTexts: createEmptyTextPool(),
    floatingTextCursor: 0,
    soundQueue: [],
    combatFeedback: {
      clockMs: 0,
      nextActionId: 1,
      nextDamageId: 1,
      lastNormalSoundMs: -Infinity,
      pendingContacts: new Map(),
    },
    enemyDamageEvents: [],
    outcome: 'playing',
    summary: null,
  };

  recalcHeroStats(state);
  state.hero.hp = state.hero.derived.maxHp;
  state.hero.mp = state.hero.derived.maxMp;

  // Populate all wild camps on the diorama
  for (const camp of WILD_CAMPS) {
    spawnWildEnemy(state, camp);
  }

  pushBanner(
    state,
    `${def.name} · 镇守剑阁`,
    bonusGift ? '虎符密令生效！额外获赐 1000 金 10 木！' : '可先前往西翼村长答题打猎，11 秒后魏军先锋抵达！',
    'gold',
    4.5,
  );

  return state;
}

export function addItemToBags(state: GameState, itemId: string): boolean {
  if (state.outcome !== 'playing') return false;
  const item = ITEMS[itemId];
  if (!item || itemId === 'yadan_letter') return false;
  // Consumables prefer sub-bag first if active bag is combat bag, else any open slot
  const order: (0 | 1)[] = item.category === 'consumable' ? [1, 0] : [0, 1];
  for (const bIdx of order) {
    const bag = state.hero.bags[bIdx];
    const emptyIdx = bag.findIndex((s) => s === null);
    if (emptyIdx !== -1) {
      bag[emptyIdx] = itemId;
      recalcHeroStats(state);
      return true;
    }
  }
  return false;
}

export function countItemInBags(state: GameState, itemId: string): number {
  let c = 0;
  for (const b of state.hero.bags) {
    for (const s of b) {
      if (s === itemId) c++;
    }
  }
  return c;
}

function consumeItemFromBags(state: GameState, itemId: string, count = 1): boolean {
  if (countItemInBags(state, itemId) < count) return false;
  let rem = count;
  for (const b of state.hero.bags) {
    for (let i = 0; i < b.length && rem > 0; i++) {
      if (b[i] === itemId) {
        b[i] = null;
        rem--;
      }
    }
  }
  recalcHeroStats(state);
  return true;
}

export function swapBags(state: GameState): boolean {
  if (state.hero.bagSwapLock > 0 || state.outcome !== 'playing') return false;
  state.hero.activeBag = state.hero.activeBag === 0 ? 1 : 0;
  state.hero.bagSwapLock = 0.3; // 0.3s anti-exploit lock
  recalcHeroStats(state);
  spawnFloatingText(
    state,
    state.hero.x,
    state.hero.y - 26,
    state.hero.activeBag === 0 ? '切换：主战神装包' : '切换：战术副包',
    '#FDE047',
    false,
  );
  pushSound(state, 'bag_swap', 0.8);
  return true;
}

export function moveBagItem(
  state: GameState,
  fromBag: 0 | 1,
  fromIdx: number,
  toBag: 0 | 1,
  toIdx: number,
): boolean {
  if (state.outcome !== 'playing') return false;
  if (fromIdx < 0 || fromIdx >= 6 || toIdx < 0 || toIdx >= 6) return false;
  const temp = state.hero.bags[toBag][toIdx];
  state.hero.bags[toBag][toIdx] = state.hero.bags[fromBag][fromIdx];
  state.hero.bags[fromBag][fromIdx] = temp;
  recalcHeroStats(state);
  pushSound(state, 'bag_swap', 0.5);
  return true;
}

export function sellBagItem(state: GameState, bagIdx: 0 | 1, slotIdx: number): boolean {
  if (state.outcome !== 'playing') return false;
  const itemId = state.hero.bags[bagIdx][slotIdx];
  if (!itemId) return false;
  const item = ITEMS[itemId];
  const refund = Math.max(150, Math.round((item?.goldCost ?? 500) * 0.5));
  state.hero.bags[bagIdx][slotIdx] = null;
  state.gold += refund;
  recalcHeroStats(state);
  spawnFloatingText(state, state.hero.x, state.hero.y, `+${refund} 金`, '#FBBF24');
  pushSound(state, 'gold', 0.6);
  return true;
}

export function useConsumableItem(state: GameState, itemId: string): { ok: boolean; reason?: string } {
  if (state.outcome !== 'playing') return { ok: false, reason: '非战斗状态' };
  const item = ITEMS[itemId];
  if (!item || !item.consumableEffect) return { ok: false, reason: '不可使用' };
  if (countItemInBags(state, itemId) <= 0) return { ok: false, reason: '背包未持有此道具' };

  const cdLeft = state.hero.consumableCds[itemId] ?? 0;
  if (cdLeft > 0) return { ok: false, reason: `冷却中 ${cdLeft.toFixed(1)}s` };

  const effect = item.consumableEffect;
  if (effect === 'revive_ankh') return { ok: false, reason: '阵亡时自动触发' };
  if (state.hero.dead && effect !== 'kongming_shield') {
    return { ok: false, reason: '英雄阵亡中' };
  }

  state.hero.consumableCds[itemId] = item.consumableCd ?? 15;

  if (effect === 'heal_hp') {
    const healHp = Math.round(state.hero.derived.maxHp * 0.65);
    const healMp = Math.round(state.hero.derived.maxMp * 0.45);
    state.hero.hp = Math.min(state.hero.derived.maxHp, state.hero.hp + healHp);
    state.hero.mp = Math.min(state.hero.derived.maxMp, state.hero.mp + healMp);
    spawnBurst(state, state.hero.x, state.hero.y, '#22C55E', 14, 130, 6);
    spawnFloatingText(state, state.hero.x, state.hero.y, `大还丹 +${healHp}`, '#4ADE80', true);
    pushSound(state, 'heal', 1);
  } else if (effect === 'invuln_hero') {
    state.hero.invulnTimer = Math.max(state.hero.invulnTimer, 4.5);
    spawnBurst(state, state.hero.x, state.hero.y, '#FDE047', 20, 170, 7);
    spawnFloatingText(state, state.hero.x, state.hero.y, '金蝉无敌 4.5s!', '#FDE047', true);
    pushSound(state, 'skill', 1.2);
  } else if (effect === 'kongming_shield') {
    state.kongming.invulnTimer = Math.max(state.kongming.invulnTimer, 5.0);
    const kHeal = Math.round(state.kongming.maxHp * 0.25);
    state.kongming.hp = Math.min(state.kongming.maxHp, state.kongming.hp + kHeal);
    state.kongming.shield += 1800;
    spawnBurst(state, state.kongming.x, state.kongming.y, '#38BDF8', 22, 180, 7);
    spawnFloatingText(state, state.kongming.x, state.kongming.y, '天盾护阁 · 孔明无敌!', '#38BDF8', true);
    pushSound(state, 'skill', 1.2);
  } else if (effect === 'sun_moon_cleanse') {
    const silenced = (state.hero.silenceTimer ?? 0) > 0;
    state.hero.silenceTimer = 0;
    const healHp = Math.round(state.hero.derived.maxHp * 0.45);
    state.hero.hp = Math.min(state.hero.derived.maxHp, state.hero.hp + healHp);
    dealAoeDamage(
      state,
      state.hero.x,
      state.hero.y,
      240,
      state.hero.derived.atk * 3.5,
      'pure',
      true,
      '#F472B6',
      { action: beginDamageAction(state, 'item', { ...state.hero, id: itemId, name: item.name }) },
    );
    spawnFloatingText(state, state.hero.x, state.hero.y, silenced ? '日月轮 · 沉默解除' : '日月轮', '#F472B6', true);
    pushSound(state, 'skill', 1);
  }

  return { ok: true };
}

export function buyShopItem(state: GameState, itemId: string): { ok: boolean; reason?: string } {
  if (state.outcome !== 'playing') return { ok: false, reason: '战局已结束' };
  const item = ITEMS[itemId];
  if (!item || !SHOP_ITEM_IDS.includes(itemId)) return { ok: false, reason: '军需处不出售此物品' };
  if (item.requiresBlackMarket && !state.quests.turtleEyeDone) {
    return { ok: false, reason: '需先完成【乌龟开眼】开启神秘黑市' };
  }
  const gCost = item.goldCost ?? 0;
  const wCost = item.woodCost ?? 0;
  if (state.gold < gCost) return { ok: false, reason: `金币不足（需 ${gCost} 金）` };
  if (state.wood < wCost) return { ok: false, reason: `木材不足（需 ${wCost} 木）` };
  if (!addItemToBags(state, itemId)) return { ok: false, reason: '主副背包均已满（请先合成或出售）' };

  state.gold -= gCost;
  state.wood -= wCost;
  spawnFloatingText(state, state.hero.x, state.hero.y, `购入 ${item.shortName}`, '#FDE047');
  pushSound(state, 'gold', 0.8);
  return { ok: true };
}

type TomeAttribute = 'str' | 'agi' | 'int';
type TomeResult = { ok: boolean; reason?: string };
const tomeRequests = new WeakMap<GameState, Map<string, { attr: TomeAttribute; result: TomeResult }>>();

export function buyAttributeTome(
  state: GameState,
  attr: TomeAttribute,
  count: 1 | 5 = 1,
  requestId?: string,
): TomeResult {
  if (state.outcome !== 'playing') return { ok: false, reason: '战局已结束' };
  if (!['str', 'agi', 'int'].includes(attr) || (count !== 1 && count !== 5)) return { ok: false, reason: '无效的购买请求' };
  if (count === 5 && !requestId) return { ok: false, reason: '缺少购买请求编号' };
  let requests = tomeRequests.get(state);
  if (count === 5 && requestId) {
    const previous = requests?.get(requestId);
    if (previous) return previous.attr === attr ? { ...previous.result } : { ok: false, reason: '购买请求编号已被使用' };
    if (!requests) { requests = new Map(); tomeRequests.set(state, requests); }
  }
  const cost = 950 * count;
  if (state.gold < cost) {
    const result = { ok: false, reason: `金币不足（需 ${cost} 金）` };
    if (count === 5 && requestId) requests!.set(requestId, { attr, result });
    return result;
  }
  state.gold -= cost;
  for (let i = 0; i < count; i++) {
    if (attr === 'str') state.hero.bonusStr += 12;
    if (attr === 'agi') state.hero.bonusAgi += 12;
    if (attr === 'int') state.hero.bonusInt += 12;
    recalcHeroStats(state);
  }
  const label = attr === 'str' ? '力量' : attr === 'agi' ? '敏捷' : '智力';
  spawnBurst(state, state.hero.x, state.hero.y, '#FBBF24', 12, 120, 5);
  spawnFloatingText(state, state.hero.x, state.hero.y, `研读兵书 ${label}+${12 * count}`, '#FBBF24', true);
  pushSound(state, 'level_up', 0.9);
  const result = { ok: true };
  if (count === 5 && requestId) requests!.set(requestId, { attr, result });
  return result;
}

export function canForgeRecipe(state: GameState, recipeId: string): { ok: boolean; reason?: string } {
  if (state.outcome !== 'playing') return { ok: false, reason: '战局已结束' };
  const rec = RECIPES.find((r) => r.id === recipeId);
  if (!rec) return { ok: false, reason: '无此配方' };
  if (rec.heroExclusive && rec.heroExclusive !== state.hero.id) {
    return { ok: false, reason: '非本英雄专属配方' };
  }
  if (rec.minLevel && state.hero.level < rec.minLevel) {
    return { ok: false, reason: `需英雄达到 ${rec.minLevel} 级` };
  }
  if (state.gold < rec.goldCost) return { ok: false, reason: `需 ${rec.goldCost} 金` };
  if (state.wood < rec.woodCost) return { ok: false, reason: `需 ${rec.woodCost} 木` };

  const needed = new Map<string, number>();
  for (const ing of rec.ingredients) {
    needed.set(ing, (needed.get(ing) ?? 0) + 1);
  }
  for (const [ing, qty] of needed.entries()) {
    if (countItemInBags(state, ing) < qty) {
      return { ok: false, reason: `缺少 ${ITEMS[ing]?.name ?? ing}` };
    }
  }
  return { ok: true };
}

export function forgeRecipe(state: GameState, recipeId: string): { ok: boolean; reason?: string } {
  const check = canForgeRecipe(state, recipeId);
  if (!check.ok) return check;
  const rec = RECIPES.find((r) => r.id === recipeId)!;

  for (const ing of rec.ingredients) {
    consumeItemFromBags(state, ing, 1);
  }
  state.gold -= rec.goldCost;
  state.wood -= rec.woodCost;
  addItemToBags(state, rec.resultItemId);
  state.artifactsForged++;
  state.forgedItemIds.push(rec.resultItemId);

  const result = ITEMS[rec.resultItemId];
  state.hitstop = Math.max(state.hitstop, 0.05);
  state.cameraTrauma = Math.min(1, state.cameraTrauma + 0.45);
  spawnBurst(state, state.hero.x, state.hero.y, '#F5B027', 26, 210, 7);
  spawnFloatingText(state, state.hero.x, state.hero.y, `神兵铸成：${result.name}!`, '#FDE047', true);
  pushBanner(state, `神兵出世 · ${result.name}`, result.description, 'gold', 4.2);
  pushSound(state, 'forge', 1.3);
  return { ok: true };
}

export function upgradeTower(state: GameState, towerId: string): { ok: boolean; reason?: string } {
  if (state.outcome !== 'playing') return { ok: false, reason: '战局已结束' };
  const t = state.towers.find((x) => x.id === towerId);
  if (!t) return { ok: false, reason: '防御塔不存在' };
  if (t.level >= t.maxLevel) return { ok: false, reason: '已达最高等级' };
  const goldCost = 450 * t.level;
  const woodCost = 4 * t.level;
  if (state.gold < goldCost || state.wood < woodCost) {
    return { ok: false, reason: `需要 ${goldCost} 金 + ${woodCost} 木` };
  }
  state.gold -= goldCost;
  state.wood -= woodCost;
  t.level++;
  t.maxHp += 1500;
  t.hp = t.maxHp;
  t.atk = Math.round(t.atk * 1.55 + 32);
  t.range += 25;
  t.attackCooldown = Math.max(0.45, t.attackCooldown - 0.08);
  spawnBurst(state, t.x, t.y, '#F5B027', 16, 140, 6);
  spawnFloatingText(state, t.x, t.y, `${t.name} Lv.${t.level}`, '#FDE047', true);
  pushSound(state, 'forge', 0.9);
  return { ok: true };
}

export function fortifyKongming(state: GameState): { ok: boolean; reason?: string } {
  if (state.outcome !== 'playing') return { ok: false, reason: '战局已结束' };
  const nextLvl = state.kongming.fortifyLevel + 1;
  if (nextLvl > fortifyLimit(state.difficulty, state.hero.id)) {
    return { ok: false, reason: '修罗加固已达上限' };
  }
  const goldCost = 600 * nextLvl;
  const woodCost = 10 * nextLvl;
  if (state.gold < goldCost || state.wood < woodCost) {
    return { ok: false, reason: `需要 ${goldCost} 金 + ${woodCost} 木` };
  }
  state.gold -= goldCost;
  state.wood -= woodCost;
  state.kongming.fortifyLevel = nextLvl;
  state.kongming.maxHp += 3200;
  state.kongming.hp = Math.min(state.kongming.maxHp, state.kongming.hp + 3800);
  state.kongming.armor += 5;
  state.kongming.shield += 1400;
  state.kongming.reflectPct = state.kongming.guanluBlessed ? 0.5 : Math.min(0.45, state.kongming.reflectPct + 0.05);
  spawnBurst(state, state.kongming.x, state.kongming.y, '#34D399', 22, 160, 7);
  spawnFloatingText(state, state.kongming.x, state.kongming.y, `剑阁加固 Lv.${nextLvl}`, '#34D399', true);
  pushSound(state, 'forge', 1.0);
  return { ok: true };
}

export function upgradeMandateLevel(state: GameState): { ok: boolean; reason?: string } {
  if (state.outcome !== 'playing') return { ok: false, reason: '战局已结束' };
  if (state.mandateLevel >= MAX_MANDATE_LEVEL) return { ok: false, reason: '军令已满级' };
  const woodCost = 12 * state.mandateLevel;
  if (state.wood < woodCost) return { ok: false, reason: `需要 ${woodCost} 木材` };
  state.wood -= woodCost;
  state.mandateLevel++;
  spawnFloatingText(state, state.kongming.x, state.kongming.y, `军令锦囊 Lv.${state.mandateLevel}`, '#F59E0B', true);
  pushSound(state, 'level_up', 1.0);
  return { ok: true };
}

export function warpToZone(state: GameState, zone: ZoneId): boolean {
  if (state.hero.dead || state.outcome !== 'playing') return false;
  if (zone === 'jiange' && state.hero.recallCd > 0) return false;
  closeNpcSession(state);
  const target = ZONE_WARPS[zone];
  spawnBurst(state, state.hero.x, state.hero.y, '#38BDF8', 12, 110, 5);
  state.hero.x = target.x;
  state.hero.y = target.y;
  state.hero.targetX = null;
  state.hero.targetY = null;
  state.hero.attackTargetId = null;
  state.cameraX = target.x;
  state.cameraY = target.y;
  if (zone === 'jiange') state.hero.recallCd = 4;
  spawnBurst(state, target.x, target.y, target.color, 18, 150, 6);
  spawnFloatingText(state, target.x, target.y, `瞬移：${target.name}`, target.color, false);
  pushSound(state, 'skill', 0.7);
  return true;
}

function claimEarlyWave(state: GameState, expectedWave: number): number | null {
  if (!canCallWaveEarly(state, expectedWave)) return null;
  const bonus = earlyBonus(state.waveTimer);
  state.waveState = 'spawning';
  state.waveTimer = 0;
  return bonus;
}

function finishEarlyWave(state: GameState, bonus: number): void {
  buildWaveQueue(state);
  state.gold += bonus;
  spawnFloatingText(state, state.hero.x, state.hero.y, `提前宣战 +${bonus}金`, '#FDE047', true);
  pushSound(state, 'boss', 0.8);
}

export function callNextWaveEarly(state: GameState, expectedWave: number): boolean {
  const bonus = claimEarlyWave(state, expectedWave);
  if (bonus === null) return false;
  finishEarlyWave(state, bonus);
  return true;
}

export function issueOpeningOrder(state: GameState, choice: OpeningChoice, expectedWave: number): { ok: boolean; reason?: string } {
  if (expectedWave !== 1 || !isOpeningAvailable(state)) return { ok: false, reason: '开局指令已失效' };
  if (choice === 'tower' && !isOpeningTowerReady(state)) {
    return { ok: false, reason: '需要 450 金、4 木与仍可作战的一级左箭塔' };
  }

  const bonus = claimEarlyWave(state, expectedWave);
  if (bonus === null) return { ok: false, reason: '开局指令已失效' };
  state.opening = { choice, elapsed: state.elapsed, firstHit: null, towerKills: [] };
  if (choice === 'hero') issueMoveOrder(state, OPENING_RALLY.x, OPENING_RALLY.y, true);
  else upgradeTower(state, OPENING_GATE_TOWER);
  finishEarlyWave(state, bonus);
  return { ok: true };
}

export function setTimeScale(state: GameState, scale: 1 | 1.5 | 2): void {
  if (state.outcome !== 'playing') return;
  state.timeScale = scale;
}

const HERO_WORLD_INSET = 70;

export function cancelMoveOrder(state: GameState): void {
  state.hero.targetX = null;
  state.hero.targetY = null;
  state.hero.attackTargetId = null;
}

export function issueMoveOrder(state: GameState, worldX: number, worldY: number, moveOnly = false): void {
  if (state.hero.dead || state.outcome !== 'playing') return;
  closeNpcSession(state);

  let selected: EnemyEntity | null = null;
  let selectedDistance = Infinity;
  const lockedId = state.hero.attackTargetId;
  if (!moveOnly) {
    for (const enemy of state.enemies) {
      if (enemy.dying || enemy.hp <= 0) continue;
      const distance = dist(worldX, worldY, enemy.x, enemy.y);
      if (distance >= Math.max(54, enemy.radius + 16)) continue;
      const winsTie = selected && (
        enemy.id === lockedId || (selected.id !== lockedId && enemy.id < selected.id)
      );
      if (distance < selectedDistance || (distance === selectedDistance && winsTie)) {
        selected = enemy;
        selectedDistance = distance;
      }
    }
  }

  state.hero.attackTargetId = selected?.id ?? null;
  state.hero.targetX = clamp(selected?.x ?? worldX, HERO_WORLD_INSET, WORLD_WIDTH - HERO_WORLD_INSET);
  state.hero.targetY = clamp(selected?.y ?? worldY, HERO_WORLD_INSET, WORLD_HEIGHT - HERO_WORLD_INSET);
}

function grantHeroXp(state: GameState, amount: number): void {
  const h = state.hero;
  if (h.level >= 50) return;
  h.xp += amount;
  while (h.xp >= h.xpToNext && h.level < 50) {
    h.xp -= h.xpToNext;
    h.level++;
    h.xpToNext = Math.round(220 + h.level * 135 + h.level * h.level * 12);
    recalcHeroStats(state);
    if (!h.dead) {
      h.hp = h.derived.maxHp;
      h.mp = h.derived.maxMp;
    }
    spawnBurst(state, h.x, h.y, '#FDE047', 22, 190, 7);
    spawnFloatingText(state, h.x, h.y - 12, `升级 Lv.${h.level}!`, '#FDE047', true);
    pushSound(state, 'level_up', 1.1);
  }
}

export function applyDamageToEnemy(
  state: GameState,
  enemy: EnemyEntity,
  rawDamage: number,
  damageType: DamageType,
  piercesMagicImmunity: boolean,
  isCrit = false,
  armorShred = 0,
  canLifesteal = true,
  pendingDeaths?: EnemyEntity[],
  action?: DamageAction,
): number {
  if (state.outcome !== 'playing' || enemy.dying || enemy.hp <= 0) return 0;

  if (armorShred > 0) {
    enemy.armorShred = Math.min(35, enemy.armorShred + armorShred);
  }
  const globalArmorPenalty = state.hero.derived.hasHaotianTower ? 15 : 0;
  const effArmor = enemy.baseArmor - enemy.armorShred - globalArmorPenalty;

  // Front shield mitigation on shield_front creeps
  const shieldFactor = enemy.policy === 'shield_front' && damageType === 'physical' ? 0.78 : 1.0;

  const res = calculateFinalDamage({
    rawDamage: rawDamage * shieldFactor,
    damageType,
    targetArmor: effArmor,
    targetMagicImmune: enemy.magicImmune,
    piercesMagicImmunity,
    critMultiplier: 1,
  });

  if (res.blockedByImmunity) {
    spawnFloatingText(state, enemy.x, enemy.y, '魔免!', '#A855F7', false);
    return 0;
  }

  if (res.damage === 0) return 0;

  const actualDamage = Math.min(enemy.hp, res.damage);
  enemy.hp -= res.damage;
  enemy.hitFlash = 0.07;
  const hit = action ?? beginDamageAction(
    state,
    'unattributed',
    { id: 'unknown', name: '未知来源', x: enemy.x, y: enemy.y },
    isCrit ? 'critical' : 'normal',
  );
  const event = recordEnemyDamage(state, enemy, actualDamage, hit);
  recordOpeningDamage(state, enemy, event);

  if (canLifesteal && state.hero.derived.lifesteal > 0 && damageType !== 'magic' && !state.hero.dead) {
    const heal = Math.round(res.damage * state.hero.derived.lifesteal);
    if (heal > 0) {
      state.hero.hp = Math.min(state.hero.derived.maxHp, state.hero.hp + heal);
    }
  }

  const emphasized = hit.impact !== 'normal';
  const color = hit.impact === 'critical' ? '#FDE047'
    : hit.impact === 'heavy' ? '#FBBF24'
      : damageType === 'pure' ? '#38BDF8'
        : damageType === 'magic' ? '#C084FC' : '#FFFFFF';
  const damageLabel = hit.impact === 'critical' ? `暴击 ${res.damage}!`
    : hit.impact === 'heavy' ? `重击 ${res.damage}!` : `${res.damage}`;

  spawnFloatingText(state, enemy.x, enemy.y, damageLabel, color, emphasized);

  if (emphasized) {
    state.cameraTrauma = Math.min(1, state.cameraTrauma + 0.16);
    spawnBurst(state, enemy.x, enemy.y, color, 14, 195, 6.5);
    spawnParticle(state, {
      x: enemy.x,
      y: enemy.y,
      vx: 0,
      vy: 0,
      size: 64,
      color,
      maxLife: 0.24,
      gravity: 0,
      shape: 'ring',
      angle: 0,
    });
  } else {
    spawnBurst(state, enemy.x, enemy.y, '#FEF08A', 5, 115, 4.5);
  }

  if (enemy.hp <= 0) {
    if (pendingDeaths) {
      enemy.hp = 0;
      pendingDeaths.push(enemy);
    } else {
      handleEnemyDeath(state, enemy, hit.source.kind === 'teammate');
    }
  }
  return res.damage;
}

function dealAoeDamage(
  state: GameState,
  x: number,
  y: number,
  radius: number,
  rawDamage: number,
  damageType: DamageType,
  piercesMagicImmunity: boolean,
  burstColor: string,
  extra?: {
    armorShred?: number;
    slow?: number;
    silence?: number;
    stun?: number;
    thunder?: boolean;
    action?: DamageAction;
    pendingDeaths?: EnemyEntity[];
  },
): number {
  spawnBurst(state, x, y, burstColor, 18, 190, 7);
  spawnParticle(state, {
    x,
    y,
    vx: 0,
    vy: 0,
    size: radius,
    color: burstColor,
    maxLife: 0.34,
    gravity: 0,
    shape: 'ring',
    angle: 0,
  });
  let total = 0;
  const targets = extra?.pendingDeaths ? [...state.enemies].sort(compareEnemyId) : state.enemies;
  for (const e of targets) {
    if (e.dying || e.hp <= 0 || (extra?.thunder && e.isWild)) continue;
    if (distSq(x, y, e.x, e.y) <= (radius + e.radius) * (radius + e.radius)) {
      const interrupted = extra?.thunder && (e.telegraphTimer > 0 || !!e.bossCast);
      total += applyDamageToEnemy(
        state,
        e,
        rawDamage,
        damageType,
        piercesMagicImmunity,
        false,
        extra?.armorShred ?? 0,
        true,
        extra?.pendingDeaths,
        extra?.action,
      );
      if (interrupted && e.isBoss && e.castId !== undefined && extra.action) {
        state.thunderInterrupts.push({
          castId: e.castId,
          enemyId: e.id,
          targetName: e.name,
          actionId: extra.action.id,
          killed: e.hp <= 0,
          elapsed: state.elapsed,
        });
      }
      if (e.hp > 0 && (!e.magicImmune || piercesMagicImmunity)) {
        if (extra?.slow) e.slowTimer = Math.max(e.slowTimer, extra.slow);
        if (extra?.silence) e.silenceTimer = Math.max(e.silenceTimer, extra.silence);
        if (extra?.stun) e.stunTimer = Math.max(e.stunTimer, extra.stun);
        if (interrupted) {
          cancelTelegraph(e);
          spawnFloatingText(state, e.x, e.y - 26, '蓄力打断!', '#FDE047', true);
        }
      }
    }
  }
  return total;
}

function handleEnemyDeath(state: GameState, enemy: EnemyEntity, teammateKill = false): void {
  if (enemy.dying) return;
  enemy.dying = true;
  cancelTelegraph(enemy);
  enemy.hp = 0;
  enemy.deathTimer = enemy.isBoss ? 0.55 : 0.3;

  state.kills++;
  state.comboCount++;
  state.comboTimer = 4.5;
  state.gold += enemy.goldBounty;
  state.wood += enemy.woodBounty;
  state.elixir = normalizeElixir(Math.min(state.maxElixir, state.elixir + (enemy.isBoss ? 2.5 : 0.32)));
  if (!teammateKill) state.hero.rage = Math.min(100, state.hero.rage + (enemy.isBoss ? 28 : 4.2));
  grantHeroXp(state, enemy.xpBounty);

  // Zhao Yun passive stack every 10 kills
  if (!teammateKill && state.hero.id === 'zhaoyun') {
    const botKills = state.allies.reduce((n, a) => n + (a.teammate?.kills ?? 0), 0);
    if ((state.kills - botKills) % 10 === 0) {
      state.hero.zhaoyunKillStacks = Math.min(60, state.hero.zhaoyunKillStacks + 1);
      recalcHeroStats(state);
    }
  }

  // Trigger Musou fever automatically when rage reaches 100
  if (!teammateKill && state.hero.rage >= 100 && state.hero.musouTimer <= 0 && !state.hero.dead) {
    state.hero.rage = 0;
    state.hero.musouTimer = 6.0;
    recalcHeroStats(state);
    state.hitstop = Math.max(state.hitstop, 0.055);
    state.cameraTrauma = Math.min(1, state.cameraTrauma + 0.5);
    pushBanner(state, '横扫八荒 · 无双狂潮！', '6 秒全属性狂暴、广域刀光分裂与极速攻速！', 'crimson', 3.4);
    pushSound(state, 'ultimate', 1.3);
  }

  spawnBurst(state, enemy.x, enemy.y, enemy.isBoss ? '#F5B027' : enemy.color, enemy.isBoss ? 28 : 10, 180, enemy.isBoss ? 8 : 5);
  if (enemy.isBoss) {
    state.bossesSlain++;
    if (!teammateKill) state.hitstop = Math.max(state.hitstop, 0.065);
    state.cameraTrauma = Math.min(1, state.cameraTrauma + 0.65);
    pushSound(state, 'boss', 1.3);
  } else {
    pushSound(state, 'death', 0.6);
  }

  // Drops
  if (enemy.dropItemId && nextRandom(state) <= (enemy.dropChance ?? 1)) {
    const isLetter = enemy.dropItemId === 'yadan_letter';
    const added = isLetter || addItemToBags(state, enemy.dropItemId);
    const item = ITEMS[enemy.dropItemId];
    if (item) {
      if (added) {
        spawnFloatingText(state, enemy.x, enemy.y - 26, `掉落：${item.name}!`, '#FDE047', true);
      } else {
        // Auto-sell overflow if both bags full
        const value = enemy.dropItemId === 'beast_pelt' ? 175 : 600;
        state.gold += value;
        spawnFloatingText(state, enemy.x, enemy.y - 26, `背包已满，折现 +${value}金`, '#FBBF24', false);
      }
      if (enemy.dropItemId === 'yadan_letter') {
        if (state.quests.letter === 'missing') state.quests.letter = 'carried';
        pushBanner(state, '缴获【雅丹密信】！', '速前往西南新城交给孟达，开启每波资源进贡！', 'gold', 5.0);
      }
    }
  }

  // Wild boss quests & spirit taming
  if (enemy.wildCampId) {
    const camp = WILD_CAMPS.find((c) => c.id === enemy.wildCampId);
    if (camp) {
      state.wildRespawns[camp.id] = camp.respawnTime;
    }
    if (enemy.wildCampId === 'beast_baihu') state.quests.baihuSlain = true;
    if (enemy.wildCampId === 'beast_xuanwu') state.quests.xuanwuSlain = true;
    if (enemy.wildCampId === 'beast_qinglong') state.quests.qinglongSlain = true;
    if (enemy.wildCampId === 'beast_zhuque') state.quests.zhuqueSlain = true;
    if (enemy.wildCampId === 'beast_qilin') state.quests.qilinSlain = true;
    if (enemy.wildCampId === 'boss_mirror') state.quests.mirrorSlain = true;
    if (enemy.wildCampId === 'tomb_fei') state.quests.feiSlain = true;
    if (enemy.wildCampId === 'tomb_ba') state.quests.baSlain = true;

    if (enemy.spiritId && !state.hero.spirits.includes(enemy.spiritId)) {
      state.hero.spirits.push(enemy.spiritId);
      recalcHeroStats(state);
      pushBanner(state, `灵兽归心 · ${enemy.name}`, '迷你神兽已环绕护体并赋予永久灵兽光环！', 'jade', 4.0);
    }
  }

  if (
    enemy.isBoss && !enemy.isWild && !state.quests.waveSkipUsed &&
    state.wave + 1 < state.totalWaves && !WAVES[state.wave].boss &&
    nextRandom(state) < 0.1
  ) {
    state.quests.waveSkipUsed = true;
    state.quests.pendingSkip = state.wave + 1;
  }
}

export function castHeroSkill(state: GameState, skillIdx: 0 | 1 | 2 | 3): { ok: boolean; reason?: string } {
  if (state.hero.dead || state.outcome !== 'playing') return { ok: false, reason: '无法施法' };
  const def = HERO_DEFINITIONS[state.hero.id];
  const skill = def.skills[skillIdx];
  if (skill.isPassive) return { ok: false, reason: '此为被动技能' };
  if ((state.hero.silenceTimer ?? 0) > 0) return { ok: false, reason: '沉默中' };
  if (state.hero.skillCooldowns[skillIdx] > 0) {
    return { ok: false, reason: `冷却中 ${state.hero.skillCooldowns[skillIdx].toFixed(1)}s` };
  }
  if (state.hero.mp < skill.manaCost) {
    return { ok: false, reason: '法力不足' };
  }

  state.hero.mp -= skill.manaCost;
  const minCooldown = state.hero.id === 'jiangwei' && skillIdx === 1 && qilinLimited(state.difficulty) ? 8 : 1.2;
  state.hero.skillCooldowns[skillIdx] = Math.max(minCooldown, skill.cooldown * (1 - state.hero.derived.cdrPct));

  // Jiangwei passive stack on cast
  if (state.hero.id === 'jiangwei') {
    state.hero.jiangweiPassiveStacks = Math.min(40, state.hero.jiangweiPassiveStacks + 1);
    recalcHeroStats(state);
  }

  const h = state.hero;
  const s = h.derived;
  const aimAngle = h.facing;
  h.attackAnim = Math.max(h.attackAnim, 0.9);
  const action = beginDamageAction(state, 'hero', h);
  const heavy = { ...action, impact: 'heavy' } as const;

  if (skillIdx === 3) {
    state.hitstop = Math.max(state.hitstop, 0.055);
    state.cameraTrauma = Math.min(1, state.cameraTrauma + 0.55);
    pushSound(state, 'ultimate', 1.3);
  } else {
    state.cameraTrauma = Math.min(1, state.cameraTrauma + 0.2);
    pushSound(state, 'skill', 1.0);
  }

  // Hero-specific skill executions
  if (h.id === 'guanping') {
    if (skillIdx === 0) {
      // Q 武神斩
      const cx = h.x + Math.cos(aimAngle) * 90;
      const cy = h.y + Math.sin(aimAngle) * 90;
      dealAoeDamage(state, cx, cy, 155, s.atk * 2.8 + s.str * 5.5, 'physical', true, '#F59E0B', {
        armorShred: 5,
        action,
      });
      spawnFloatingText(state, h.x, h.y - 24, '武神斩!', '#F59E0B', true);
    } else if (skillIdx === 1) {
      // W 多重分身 (Magic immune)
      const count = s.hasExclusive ? 3 : 2;
      for (let i = 0; i < count; i++) {
        const ang = (Math.PI * 2 * i) / count;
        state.allies.push({
          id: nextId(state, 'ally'),
          kind: 'illusion',
          name: '关平幻象',
          x: h.x + Math.cos(ang) * 52,
          y: h.y + Math.sin(ang) * 52,
          vx: 0,
          vy: 0,
          hp: Math.round(s.maxHp * 0.7),
          maxHp: Math.round(s.maxHp * 0.7),
          atk: Math.round(s.atk * 0.58),
          armor: s.armor,
          range: 92,
          speed: s.moveSpeed,
          attackTimer: 0.2,
          ttl: 16,
          maxTtl: 16,
          tauntRadius: 0,
          reflectPct: 0,
          magicImmune: true,
          color: '#10B981',
          accentColor: '#FDE047',
          facing: h.facing,
          walkPhase: 0,
          hitFlash: 0,
          attackAnim: 0,
        });
      }
      spawnFloatingText(state, h.x, h.y - 24, `魔免分身 ×${count}!`, '#34D399', true);
    } else if (skillIdx === 3) {
      // R 横扫八荒
      h.whirlwindTimer = 4.0;
      h.whirlwindAction = { ...action, source: { ...action.source, kind: 'ongoing', name: skill.name } };
      spawnFloatingText(state, h.x, h.y - 28, '横扫八荒!!', '#EF4444', true);
    }
  } else if (h.id === 'zhaotong' || h.id === 'zhaoyun') {
    if (skillIdx === 0) {
      // Q 突进穿刺 + 攻速暴涨
      h.dashingTimer = 0.22;
      h.dashVx = Math.cos(aimAngle) * 820;
      h.dashVy = Math.sin(aimAngle) * 820;
      h.hasteTimer = Math.max(h.hasteTimer, 3.8);
      recalcHeroStats(state);
      const dmg = s.atk * 2.5 + s.agi * 6;
      dealAoeDamage(
        state,
        h.x + Math.cos(aimAngle) * 115,
        h.y + Math.sin(aimAngle) * 115,
        145,
        dmg,
        h.id === 'zhaoyun' ? 'pure' : 'physical',
        true,
        '#38BDF8',
        { armorShred: h.id === 'zhaoyun' ? 8 : 4, action },
      );
      spawnFloatingText(state, h.x, h.y - 24, h.id === 'zhaoyun' ? '银龙破阵!' : '七探蛇盘!', '#38BDF8', true);
    } else if (skillIdx === 1) {
      if (h.id === 'zhaoyun') {
        // W 七进七出 无敌斩
        h.invulnTimer = Math.max(h.invulnTimer, 1.8);
        dealAoeDamage(state, h.x, h.y, 260, s.atk * 4.2 + s.agi * 9, 'pure', true, '#E0F2FE', {
          armorShred: 6,
          action: heavy,
        });
        spawnFloatingText(state, h.x, h.y - 24, '七进七出 · 无敌!', '#E0F2FE', true);
      } else {
        // W 冰魄剑气 projectile
        state.projectiles.push({
          id: nextId(state, 'proj'),
          fromPlayer: true,
          damageAction: action,
          x: h.x,
          y: h.y,
          vx: Math.cos(aimAngle) * 580,
          vy: Math.sin(aimAngle) * 580,
          targetX: h.x + Math.cos(aimAngle) * 460,
          targetY: h.y + Math.sin(aimAngle) * 460,
          speed: 580,
          damage: s.atk * 2.1 + s.agi * 5.5,
          damageType: 'physical',
          piercesMagicImmunity: true,
          radius: 42,
          aoeRadius: 0,
          color: '#60A5FA',
          kind: 'frost_wave',
          ttl: 0.85,
          hitIds: [],
          slowDuration: 3.5,
          armorShred: 4,
        });
        spawnFloatingText(state, h.x, h.y - 24, '冰魄剑气!', '#60A5FA', true);
      }
    } else if (skillIdx === 3) {
      // R 百鸟朝凤 / 龙魂灭世
      const mult = h.id === 'zhaoyun' ? (s.hasExclusive ? 11.5 : 8.5) : s.hasExclusive ? 10.0 : 7.2;
      const rad = h.id === 'zhaoyun' ? 320 : 220;
      const raw = s.atk * mult + s.agi * 14;
      dealAoeDamage(state, h.x, h.y, rad, raw, 'pure', true, '#0EA5E9', {
        armorShred: 10,
        stun: h.id === 'zhaoyun' ? 2.2 : 1.0,
        action: heavy,
      });
      spawnFloatingText(state, h.x, h.y - 28, h.id === 'zhaoyun' ? '龙魂灭世!!' : '百鸟朝凤!!', '#38BDF8', true);
    }
  } else if (h.id === 'jiangwei') {
    if (skillIdx === 0) {
      // Q 麟火八阵
      const cx = h.x + Math.cos(aimAngle) * 120;
      const cy = h.y + Math.sin(aimAngle) * 120;
      state.hazards.push({
        id: nextId(state, 'haz'),
        fromPlayer: true,
        kind: 'bagua_field',
        damageAction: { ...action, source: { ...action.source, kind: 'ongoing', name: skill.name } },
        x: cx,
        y: cy,
        radius: s.hasExclusive ? 225 : 165,
        ttl: 5.5,
        maxTtl: 5.5,
        dps: Math.round((s.atk * 1.4 + s.int * 4.5) * s.skillAmp),
        tickTimer: 0,
        color: '#10B981',
        piercesMagicImmunity: s.hasExclusive,
        slowPct: 0.4,
      });
      spawnFloatingText(state, cx, cy, '麟火八阵!', '#10B981', true);
    } else if (skillIdx === 1) {
      // W 麒麟护佑
      const heal = Math.round((480 + s.int * 14) * s.skillAmp);
      h.hp = Math.min(s.maxHp, h.hp + heal);
      protectKongming(state.kongming, heal, state.elapsed, state.difficulty);
      spawnBurst(state, h.x, h.y, '#FBBF24', 18, 150, 6);
      spawnBurst(state, state.kongming.x, state.kongming.y, '#FBBF24', 18, 150, 6);
      spawnFloatingText(state, h.x, h.y - 24, `麒麟护佑 +${heal}`, '#FDE047', true);
    } else if (skillIdx === 3) {
      // R 天降奇兵
      const raw = (s.atk * 3.8 + s.int * 14) * s.skillAmp;
      dealAoeDamage(state, h.x, h.y, s.hasExclusive ? 360 : 270, raw, 'pure', true, '#F59E0B', {
        stun: 1.8,
        action: heavy,
      });
      if (s.hasExclusive) {
        state.allies.push({
          id: nextId(state, 'ally'),
          kind: 'qilin_summon',
          name: '圣兽麒麟',
          x: h.x + 50,
          y: h.y - 30,
          vx: 0,
          vy: 0,
          hp: Math.round(s.maxHp * 1.6),
          maxHp: Math.round(s.maxHp * 1.6),
          atk: Math.round(s.atk * 1.15),
          armor: 25,
          range: 110,
          speed: 280,
          attackTimer: 0.1,
          ttl: 15,
          maxTtl: 15,
          tauntRadius: 190,
          reflectPct: 0.25,
          magicImmune: true,
          color: '#F59E0B',
          accentColor: '#FEF08A',
          facing: h.facing,
          walkPhase: 0,
          hitFlash: 0,
          attackAnim: 0,
        });
      }
      spawnFloatingText(state, h.x, h.y - 28, '天降奇兵!!', '#FDE047', true);
    }
  } else if (h.id === 'fazheng') {
    if (skillIdx === 0) {
      // Q 勾魂夺命
      const target = findNearestEnemy(state, h.x, h.y, 440);
      const tx = target ? target.x : h.x + Math.cos(aimAngle) * 180;
      const ty = target ? target.y : h.y + Math.sin(aimAngle) * 180;
      const dmg = (s.atk * 3.2 + s.int * 9) * s.skillAmp;
      dealAoeDamage(state, tx, ty, 115, dmg, 'pure', true, '#A855F7', { action: heavy });
      if (target) {
        h.fazhengStealAtk = Math.min(380, Math.round(target.atk * 0.25) + 40);
        h.fazhengStealTimer = 8;
        recalcHeroStats(state);
      }
      spawnFloatingText(state, tx, ty - 24, '勾魂夺命!', '#C084FC', true);
    } else if (skillIdx === 1) {
      // W 沉默禁域
      const rad = s.hasExclusive ? 340 : 230;
      dealAoeDamage(state, h.x, h.y, rad, (s.atk * 1.6 + s.int * 5) * s.skillAmp, 'magic', true, '#C084FC', {
        silence: 4.5,
        armorShred: 8,
        action,
      });
      spawnFloatingText(state, h.x, h.y - 24, '沉默禁域!', '#C084FC', true);
    } else if (skillIdx === 3) {
      // R 天地同寿
      const target = findNearestEnemy(state, h.x, h.y, 520);
      const tx = target ? target.x : h.x;
      const ty = target ? target.y : h.y;
      const dmg = (s.atk * 6.5 + s.int * 18) * s.skillAmp;
      dealAoeDamage(state, tx, ty, 240, dmg, 'pure', true, '#F59E0B', {
        stun: 2.2,
        armorShred: 12,
        action: heavy,
      });
      if (s.hasExclusive) {
        h.invulnTimer = Math.max(h.invulnTimer, 3.5);
      }
      h.skillCooldowns[0] = 0;
      h.skillCooldowns[1] = 0;
      spawnFloatingText(state, tx, ty - 30, '天地同寿!!', '#FDE047', true);
    }
  }

  return { ok: true };
}

export function selectMandateReserve(state: GameState, choice: 0 | 1, expectedVersion: number): boolean {
  if (state.outcome !== 'playing' || expectedVersion !== state.mandateVersion || (choice !== 0 && choice !== 1)) return false;
  state.mandateChoice = choice;
  return true;
}

export function castMandateCard(
  state: GameState,
  handIdx: 0 | 1 | 2,
  expectedVersion = state.mandateVersion,
): { ok: boolean; reason?: string } {
  if (state.outcome !== 'playing') return { ok: false, reason: '非实战状态' };
  if (expectedVersion !== state.mandateVersion) return { ok: false, reason: '手牌已更新' };
  const cardId = state.mandateHand[handIdx];
  const card = MANDATE_CARDS[cardId];
  if (!card) return { ok: false, reason: '无此军令' };
  if (state.mandateCds[cardId] > 0) {
    return { ok: false, reason: `冷却中 ${state.mandateCds[cardId].toFixed(1)}s` };
  }
  const elixir = normalizeElixir(state.elixir);
  if (elixir < card.cost) {
    return { ok: false, reason: `玉珠不足\n需${card.cost}颗` };
  }

  const target = cardId === 'sky_thunder' ? thunderTarget(state) : undefined;
  if (cardId === 'sky_thunder' && !target) return { ok: false, reason: '范围内无主线敌军' };
  const reserve = mandateReserve(state.mandateHand, state.mandateDeck);
  const values = mandateValues(state.mandateLevel, state.wave, state.hero.derived.atk);

  state.elixir = Math.max(0, normalizeElixir(elixir - card.cost));
  state.mandateCds[cardId] = card.cooldown;
  state.mandateHand[handIdx] = reserve[state.mandateChoice];
  state.mandateChoice = 0;
  state.mandateVersion++;

  state.cameraTrauma = Math.min(1, state.cameraTrauma + 0.32);
  pushSound(state, 'card', 1.1);

  if (cardId === 'xuanwu_taunt') {
    const sx = state.kongming.x;
    const sy = state.kongming.y - 110;
    state.allies.push({
      id: nextId(state, 'xuanwu'),
      kind: 'xuanwu_card',
      name: '玄武石灵',
      x: sx,
      y: sy,
      vx: 0,
      vy: 0,
      hp: values.xuanwuHp,
      maxHp: values.xuanwuHp,
      atk: values.xuanwuAtk,
      armor: 26,
      range: 96,
      speed: 145,
      attackTimer: 0.2,
      ttl: values.xuanwuSeconds,
      maxTtl: values.xuanwuSeconds,
      tauntRadius: 280,
      reflectPct: 0.45,
      magicImmune: true,
      color: '#0EA5E9',
      accentColor: '#BAE6FD',
      facing: -Math.PI / 2,
      walkPhase: 0,
      hitFlash: 0,
      attackAnim: 0,
    });
    spawnBurst(state, sx, sy, '#38BDF8', 26, 200, 7.5);
    spawnParticle(state, {
      x: sx,
      y: sy,
      vx: 0,
      vy: 0,
      size: 165,
      color: '#38BDF8',
      maxLife: 0.42,
      gravity: 0,
      shape: 'ring',
      angle: 0,
    });
    spawnFloatingText(state, sx, sy - 20, '军令·玄武镇岳!', '#38BDF8', true);
  } else if (cardId === 'fire_barrels') {
    // Drop on nearest enemy threat to Kongming or hero
    const threat = findNearestEnemy(state, state.kongming.x, state.kongming.y, 700) ??
      findNearestEnemy(state, state.hero.x, state.hero.y, 500);
    const fx = threat ? threat.x : 1200;
    const fy = threat ? threat.y : 950;
    state.hazards.push({
      id: nextId(state, 'fire'),
      fromPlayer: true,
      kind: 'fire_oil',
      damageAction: beginDamageAction(state, 'ongoing', { id: cardId, name: card.name, x: fx, y: fy }),
      x: fx,
      y: fy,
      radius: 175,
      ttl: values.fireSeconds,
      maxTtl: values.fireSeconds,
      dps: values.fireDps,
      tickTimer: 0,
      color: '#EF4444',
      piercesMagicImmunity: true,
      slowPct: 0.38,
    });
    spawnBurst(state, fx, fy, '#F97316', 30, 220, 8);
    spawnParticle(state, {
      x: fx,
      y: fy,
      vx: 0,
      vy: 0,
      size: 190,
      color: '#FB923C',
      maxLife: 0.42,
      gravity: 0,
      shape: 'ring',
      angle: 0,
    });
    spawnFloatingText(state, fx, fy - 20, '军令·八阵火油!', '#FB923C', true);
  } else if (cardId === 'wooden_ox') {
    const kHeal = Math.round(state.kongming.maxHp * values.healRate);
    state.kongming.hp = Math.min(state.kongming.maxHp, state.kongming.hp + kHeal);
    for (const t of state.towers) {
      t.hp = Math.min(t.maxHp, t.hp + Math.round(t.maxHp * values.repairRate));
    }
    const goldBonus = values.oxGold;
    state.gold += goldBonus;
    spawnBurst(state, state.kongming.x, state.kongming.y, '#FDE047', 24, 170, 7);
    spawnParticle(state, {
      x: state.kongming.x,
      y: state.kongming.y,
      vx: 0,
      vy: 0,
      size: 150,
      color: '#FDE047',
      maxLife: 0.4,
      gravity: 0,
      shape: 'ring',
      angle: 0,
    });
    spawnFloatingText(state, state.kongming.x, state.kongming.y - 24, `木牛流马 +${goldBonus}金 修城!`, '#FDE047', true);
  } else if (cardId === 'swift_march') {
    state.hero.hasteTimer = Math.max(state.hero.hasteTimer, values.hasteSeconds);
    recalcHeroStats(state);
    spawnBurst(state, state.hero.x, state.hero.y, '#34D399', 22, 180, 6.5);
    spawnParticle(state, {
      x: state.hero.x,
      y: state.hero.y,
      vx: 0,
      vy: 0,
      size: 110,
      color: '#34D399',
      maxLife: 0.36,
      gravity: 0,
      shape: 'ring',
      angle: 0,
    });
    spawnFloatingText(state, state.hero.x, state.hero.y - 24, '奇门疾行 · 攻速狂飙!', '#34D399', true);
  } else if (target) {
    const { x: tx, y: ty } = target;
    dealAoeDamage(state, tx, ty, 210, values.thunderDamage, 'pure', true, '#8B5CF6', {
      stun: values.thunderStun,
      thunder: true,
      action: beginDamageAction(state, 'card', { id: cardId, name: card.name, x: tx, y: ty }, 'heavy'),
    });
    spawnFloatingText(state, tx, ty - 28, '军令·天雷神罚!', '#C084FC', true);
  }

  return { ok: true };
}

function shuffledQuizOrder(seed: number): number[] {
  let rng = (seed ^ 0x9e3779b9) >>> 0;
  const order = QUIZ_QUESTIONS.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    const j = rng % (i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

function quizBand(wave: number): number {
  return wave <= 3 ? 0 : wave <= 6 ? 1 : 2;
}

export function currentVillageQuestion(state: Pick<GameState, 'wave' | 'quests'>): number | null {
  const band = quizBand(state.wave);
  return state.quests.quizBandsAnswered.includes(band) ? null : state.quests.quizOrder[band];
}

export function validNpcSession(state: GameState, id: number | undefined, npcId?: NpcEntity['id']): boolean {
  const session = state.npcSession;
  const npc = state.npcs.find((n) => n.id === session?.npcId);
  const valid = !!session && session.id === id && (!npcId || session.npcId === npcId) && !!npc &&
    state.outcome === 'playing' && !state.hero.dead && state.hero.hp > 0 && state.kongming.hp > 0 &&
    state.hero.x === session.x && state.hero.y === session.y && dist(state.hero.x, state.hero.y, npc.x, npc.y) < 135;
  if (!valid && session && session.id === id) state.npcSession = null;
  return valid;
}

export function openNpcSession(state: GameState, npcId: NpcEntity['id']): number | null {
  const npc = state.npcs.find((n) => n.id === npcId);
  if (!npc || state.outcome !== 'playing' || state.hero.dead || state.hero.hp <= 0 || state.kongming.hp <= 0 || dist(state.hero.x, state.hero.y, npc.x, npc.y) >= 135) return null;
  const id = state.nextNpcSessionId++;
  state.npcSession = { id, npcId, x: state.hero.x, y: state.hero.y };
  return id;
}

export function closeNpcSession(state: GameState): void { state.npcSession = null; }

export function answerVillageQuiz(state: GameState, questionIdx: number, choiceIdx: number, sessionId?: number): { ok: boolean; correct: boolean; message: string } {
  const expected = currentVillageQuestion(state);
  if (!validNpcSession(state, sessionId, 'village_chief') || expected === null || questionIdx !== expected || !Number.isInteger(choiceIdx) || choiceIdx < 0 || choiceIdx >= QUIZ_QUESTIONS[expected].options.length) {
    return { ok: false, correct: false, message: '对话或题目已失效，请重新靠近村长。' };
  }
  const q = QUIZ_QUESTIONS[expected];
  state.quests.quizBandsAnswered.push(quizBand(state.wave));
  state.quests.quizAnswered++;
  if (choiceIdx === q.correctIdx) {
    state.quests.quizCorrect++;
    state.gold += 400;
    return { ok: true, correct: true, message: '回答正确，获得 400 金！' };
  }
  return { ok: true, correct: false, message: `回答错误。正确答案：${q.options[q.correctIdx]}。${q.tip}` };
}

export function turnInHunterPelts(state: GameState, sessionId?: number): { ok: boolean; message: string } {
  if (!validNpcSession(state, sessionId, 'hunter')) return { ok: false, message: '请靠近猎户重新对话。' };
  const count = countItemInBags(state, 'beast_pelt');
  if (count <= 0) {
    return { ok: false, message: '背包暂无【猛兽兽皮】，请先击杀西翼的野猪或猛虎！' };
  }
  consumeItemFromBags(state, 'beast_pelt', count);
  const gold = count * 350;
  const wood = count * 3;
  state.gold += gold;
  state.wood += wood;
  state.quests.peltsTurnedIn += count;
  spawnFloatingText(state, state.hero.x, state.hero.y, `交皮 +${gold}金 +${wood}木`, '#4ADE80', true);
  pushSound(state, 'gold', 1.1);
  return { ok: true, message: `交付 ${count} 张兽皮，猎户爽快付给你 ${gold} 金 + ${wood} 木！` };
}

export function triggerTurtleEye(state: GameState, sessionId?: number): { ok: boolean; message: string } {
  if (!validNpcSession(state, sessionId, 'village_chief')) return { ok: false, message: '请靠近村长重新对话。' };
  if (state.quests.turtleEyeDone) {
    return { ok: false, message: '【乌龟开眼】已完成，神秘黑市已全面营业！' };
  }
  if (!state.quests.baihuSlain || !state.quests.xuanwuSlain) {
    return {
      ok: false,
      message: '需先击杀东翼【白虎】与【玄武】，方能触发乌龟开眼！',
    };
  }
  state.quests.turtleEyeDone = true;
  state.gold += 1200;
  state.wood += 12;
  pushBanner(state, '玄武开眼 · 神秘黑市开启！', '商店现已开放【复活十字章】【日月轮】等珍稀奇宝！', 'jade', 5.0);
  pushSound(state, 'level_up', 1.2);
  return { ok: true, message: '玄武金光冲霄！神秘黑市正式营业，并获赠 1200 金 + 12 木！' };
}

export function deliverMengdaLetter(state: GameState, sessionId?: number): { ok: boolean; message: string } {
  if (!validNpcSession(state, sessionId, 'mengda')) return { ok: false, message: '请靠近孟达重新对话。' };
  if (!state.quests.newCityOpened) {
    if (state.quests.letter !== 'carried') {
      return { ok: false, message: '需击败第 8 波【雅丹丞相】夺取密信，方可开启孟达新城！' };
    }
    closeNpcSession(state);
    state.quests.letter = 'delivered';
    state.quests.newCityOpened = true;
    state.quests.newCityLevel = 1;
    state.gold += 1500;
    state.wood += 15;
    state.kongming.maxHp += 3500;
    state.kongming.hp += 3500;
    state.kongming.armor += 6;
    pushBanner(state, '孟达归心 · 新城大开！', '每实守一波每级进贡 1200 金 + 12 木，孔明生命和护甲已提升。', 'gold', 5.0);
    pushSound(state, 'forge', 1.2);
    return { ok: true, message: '孟达率新城来投！每波自动发放金木进贡，孔明大幅强化！' };
  }

  return { ok: false, message: '密信已呈交。' };
}

export function upgradeMengdaCity(state: GameState, sessionId?: number): { ok: boolean; message: string } {
  if (!validNpcSession(state, sessionId, 'mengda') || !state.quests.newCityOpened) return { ok: false, message: '请先靠近孟达呈交密信。' };
  const lvl = state.quests.newCityLevel;
  if (lvl >= 3) return { ok: false, message: '新城城防已达顶峰！' };
  const gCost = 1800 * lvl;
  const wCost = 16 * lvl;
  if (state.gold < gCost || state.wood < wCost) {
    return { ok: false, message: `扩建新城需 ${gCost} 金 + ${wCost} 木` };
  }
  state.gold -= gCost;
  state.wood -= wCost;
  state.quests.newCityLevel++;
  closeNpcSession(state);
  state.kongming.maxHp += 4000;
  state.kongming.hp += 4000;
  state.kongming.armor += 5;
  pushSound(state, 'forge', 1.1);
  return { ok: true, message: `新城升至 Lv.${state.quests.newCityLevel}！每波进贡暴涨，孔明血甲再登高峰！` };
}

export function interactGuanlu(state: GameState, action: 'four_beasts' | 'demon_god', sessionId?: number): { ok: boolean; message: string } {
  if (!validNpcSession(state, sessionId, 'guanlu')) return { ok: false, message: '请靠近管辂重新对话。' };
  if (action === 'four_beasts') {
    if (state.quests.guanluFourBeastsDone) return { ok: false, message: '四象秘术已赐福完毕！' };
    if (!state.hero.derived.hasFourBeastsSet) {
      return { ok: false, message: '需在当前启用的背包中穿戴至少 3 件四圣兽装备或【四象圣灵戒】！' };
    }
    state.quests.guanluFourBeastsDone = true;
    state.hero.bonusStr += 40;
    state.hero.bonusAgi += 40;
    state.hero.bonusInt += 40;
    recalcHeroStats(state);
    pushBanner(state, '管辂观星 · 四象共鸣！', '英雄永久获得全属性 +40！', 'purple', 4.5);
    pushSound(state, 'level_up', 1.3);
    return { ok: true, message: '星辰垂青！英雄永久全属性 +40！' };
  }

  if (state.quests.guanluDemonGodDone) return { ok: false, message: '孔明魔神加护已生效！' };
  if (!state.hero.derived.hasDemonGodSet) {
    return { ok: false, message: '需穿戴【横扫八荒·魔神战铠】方可引动管辂天命强化孔明！' };
  }
  state.quests.guanluDemonGodDone = true;
  state.kongming.guanluBlessed = true;
  state.kongming.maxHp = Math.round(state.kongming.maxHp * 2.5);
  state.kongming.hp = state.kongming.maxHp;
  state.kongming.armor += 25;
  state.kongming.reflectPct = 0.5;
  pushBanner(state, '天命神算 · 孔明生命上限提升至 2.5 倍！', '诸葛亮获得金刚护体与 50% 强力反伤光环！', 'gold', 5.5);
  pushSound(state, 'ultimate', 1.4);
  return { ok: true, message: '紫微星降！诸葛亮血量暴涨、护甲+25并觉醒 50% 反伤神光！' };
}

function findNearestEnemy(state: GameState, x: number, y: number, maxRange: number): EnemyEntity | null {
  let best: EnemyEntity | null = null;
  let bestDSq = maxRange * maxRange;
  for (const e of state.enemies) {
    if (e.dying) continue;
    const d2 = distSq(x, y, e.x, e.y);
    if (d2 < bestDSq) {
      bestDSq = d2;
      best = e;
    }
  }
  return best;
}

function buildWaveQueue(state: GameState): void {
  const waveDef = WAVES[state.wave - 1];
  if (!waveDef) return;
  const diff = DIFFICULTY_CONFIG[state.difficulty];
  state.spawnQueue = [];

  for (let i = 0; i < waveDef.count; i++) {
    const r = nextRandom(state);
    let kind = 'shield_front';
    if (r < waveDef.rangedRatio) kind = 'ranged_kiter';
    else if (r < waveDef.rangedRatio + waveDef.cavalryRatio) kind = 'cavalry_charger';
    else if (r < waveDef.rangedRatio + waveDef.cavalryRatio + waveDef.mysticRatio) kind = 'mystic_support';

    state.spawnQueue.push({
      delay: 0.72,
      kind,
    });
  }

  // A pair of leading archers can kite every melee hero outside the opening rally.
  // Preserve the draw count and composition unless the whole wave rolled archers.
  const queue = state.spawnQueue;
  if (state.wave === 1 && queue[0]?.kind === 'ranged_kiter' && queue[1]?.kind === 'ranged_kiter') {
    const front = queue.find(entry => entry.kind === 'shield_front');
    if (front) front.kind = 'ranged_kiter';
    queue[1].kind = 'shield_front';
  }

  // Assassins flank mid-wave
  const totalAssassins = waveDef.assassinCount * diff.assassinMult;
  for (let i = 0; i < totalAssassins; i++) {
    state.spawnQueue.push({
      delay: 0.9,
      kind: 'stealth_assassin',
      isStealth: true,
    });
  }

  if (waveDef.boss) {
    state.spawnQueue.push({
      delay: 1.5,
      kind: 'boss_epic',
      isBoss: true,
    });
  }

  state.waveState = 'spawning';
  const healCap = mysticHealingLimit(state);
  pushBanner(
    state,
    `第 ${waveDef.wave} 波 · ${waveDef.name}`,
    healCap !== null
      ? `优先斩杀妖道 · 每敌累计受疗上限${healCap}%，耗尽标「疗尽」`
      : waveDef.subtitle,
    waveDef.boss ? 'crimson' : waveDef.assassinCount > 0 ? 'purple' : 'gold',
    4.2,
  );
  pushSound(state, waveDef.boss ? 'boss' : 'alarm', 1.0);
}

function spawnWaveUnit(
  state: GameState,
  entry: { kind: string; isStealth?: boolean; isBoss?: boolean },
): void {
  const waveDef = WAVES[state.wave - 1];
  const diff = DIFFICULTY_CONFIG[state.difficulty];

  if (entry.isBoss && waveDef.boss) {
    const b = waveDef.boss;
    const enemy: EnemyEntity = {
      id: nextId(state, 'boss'),
      spawnedAt: state.elapsed,
      templateId: b.id,
      name: b.name,
      policy: 'boss_epic',
      x: MAIN_WAYPOINTS[0].x,
      y: MAIN_WAYPOINTS[0].y,
      vx: 0,
      vy: 0,
      radius: 34,
      hp: Math.round(b.hp * diff.enemyHpMult),
      maxHp: Math.round(b.hp * diff.enemyHpMult),
      atk: Math.round(b.atk * diff.enemyAtkMult),
      baseArmor: b.armor,
      armorShred: 0,
      speed: b.speed,
      range: 100,
      attackInterval: 1.15,
      attackTimer: 0.4,
      goldBounty: Math.round(waveDef.rewardGold * 0.65 * diff.rewardMult),
      woodBounty: Math.round(waveDef.rewardWood * 0.5 * diff.rewardMult),
      xpBounty: 480 + state.wave * 190,
      color: b.color,
      accentColor: '#FDE047',
      isBoss: true,
      isWild: false,
      magicImmune: b.magicImmune,
      dropItemId: b.dropItemId,
      dropChance: b.dropItemId ? 1.0 : 0,
      waypointIdx: 1,
      facing: Math.PI / 2,
      walkPhase: 0,
      hitFlash: 0,
      attackAnim: 0,
      slowTimer: 0,
      burnTimer: 0,
      burnDps: 0,
      silenceTimer: 0,
      stunTimer: 0,
      skillTimer: 3.5,
      skillInterval: b.skillInterval * diff.bossCdMult,
      skillType: b.skillType,
      telegraphTimer: 0,
      telegraphMax: 0.72,
      telegraphX: 1200,
      telegraphY: 400,
      telegraphRadius: 155,
      dying: false,
      deathTimer: 0,
      homeX: 1200,
      homeY: 150,
    };
    state.enemies.push(enemy);
    enemySpatialGrid.insert(enemy);
    return;
  }

  const policy = entry.kind as EnemyPolicy;
  const useLeftStealth = nextRandom(state) < 0.5;
  const startPt = entry.isStealth
    ? useLeftStealth
      ? STEALTH_LEFT_WAYPOINTS[0]
      : STEALTH_RIGHT_WAYPOINTS[0]
    : MAIN_WAYPOINTS[0];

  const jitterX = (nextRandom(state) - 0.5) * 76;

  let hpMult = 1.0;
  let atkMult = 1.0;
  let spdMult = 1.0;
  let range = 66;
  let color = '#334168';
  let accent = '#94A3B8';
  let name = '魏国刀盾兵';

  if (policy === 'ranged_kiter') {
    hpMult = 0.72;
    atkMult = 1.15;
    range = 255;
    color = '#475569';
    accent = '#F59E0B';
    name = '连弩弓手';
  } else if (policy === 'cavalry_charger') {
    hpMult = 1.2;
    atkMult = 1.25;
    spdMult = 1.32;
    range = 76;
    color = '#7F1D1D';
    accent = '#FCA5A5';
    name = '西凉铁骑';
  } else if (policy === 'mystic_support') {
    hpMult = 0.85;
    atkMult = 0.9;
    range = 240;
    color = '#6B21A8';
    accent = '#E9D5FF';
    name = '黄巾妖道';
  } else if (policy === 'stealth_assassin') {
    hpMult = 0.68;
    atkMult = 1.45;
    spdMult = 1.42;
    range = 64;
    color = '#5B21B6';
    accent = '#C4B5FD';
    name = '幽影刺客';
    state.assassinAlertTimer = 6.5;
    state.assassinLastPos = { x: startPt.x, y: startPt.y };
    pushSound(state, 'alarm', 1.1);
  }

  const variant = state.difficulty === 'standard' ? waveDef.standardCreeps :
    state.difficulty === 'hell' ? waveDef.hellCreeps : undefined;
  const maxHp = Math.round((variant?.hp ?? waveDef.creepHp) * hpMult * diff.enemyHpMult);
  const enemy: EnemyEntity = {
    id: nextId(state, 'mob'),
    templateId: policy,
    name,
    policy,
    x: startPt.x + jitterX,
    y: startPt.y,
    vx: 0,
    vy: 0,
    radius: policy === 'cavalry_charger' ? 20 : 16,
    hp: maxHp,
    maxHp,
    atk: Math.round((variant?.atk ?? waveDef.creepAtk) * atkMult * diff.enemyAtkMult),
    baseArmor: waveDef.creepArmor,
    armorShred: 0,
    speed: waveDef.creepSpeed * spdMult,
    range,
    attackInterval: policy === 'stealth_assassin' ? 0.82 : 1.18,
    attackTimer: 0.3,
    goldBounty: Math.round((26 + state.wave * 11) * diff.rewardMult),
    woodBounty: 0,
    xpBounty: 48 + state.wave * 24,
    color,
    accentColor: accent,
    isBoss: false,
    isWild: false,
    magicImmune: false,
    waypointIdx: 1,
    isStealthLane: entry.isStealth ? (useLeftStealth ? true : false) : undefined,
    facing: Math.PI / 2,
    walkPhase: 0,
    hitFlash: 0,
    attackAnim: 0,
    slowTimer: 0,
    burnTimer: 0,
    burnDps: 0,
    silenceTimer: 0,
    stunTimer: 0,
    skillTimer: 4.5,
    skillInterval: policy === 'mystic_support' ? MYSTIC_HEAL.interval : policy === 'cavalry_charger' ? 6.5 : 99,
    skillType: policy === 'mystic_support' ? 'heal_ally' : policy === 'cavalry_charger' ? 'charge' : undefined,
    telegraphTimer: 0,
    telegraphMax: 0.55,
    telegraphX: startPt.x,
    telegraphY: startPt.y,
    telegraphRadius: 85,
    dying: false,
    deathTimer: 0,
    homeX: startPt.x,
    homeY: startPt.y,
  };
  state.enemies.push(enemy);
  enemySpatialGrid.insert(enemy);
}

function hurtHero(state: GameState, rawDmg: number, attacker?: EnemyEntity): void {
  const h = state.hero;
  if (h.dead || h.invulnTimer > 0) return;

  const damage = applyHeroHit(state, armoredDamage(rawDmg, h.derived.armor));
  resolveHeroHits(state, damage, attacker);
}

function applyHeroHit(state: GameState, damage: number): number {
  const h = state.hero;
  const dmg = Math.min(h.hp, damage);
  h.hp -= dmg;
  if (dmg > 0) {
    h.hitFlash = 0.08;
    state.cameraTrauma = Math.min(1, state.cameraTrauma + 0.14);
  }
  return dmg;
}

function resolveHeroHits(
  state: GameState,
  largestHit: number,
  attacker?: EnemyEntity,
  pendingDeaths?: EnemyEntity[],
): void {
  if (largestHit <= 0) return;
  const h = state.hero;
  if (h.id === 'fazheng' && h.hp > 0 && h.hp / h.derived.maxHp < 0.28 && h.fazhengReversalCd <= 0) {
    h.fazhengReversalCd = 18;
    h.hp = Math.min(h.derived.maxHp, h.hp + Math.round(h.derived.maxHp * 0.28));
    dealAoeDamage(state, h.x, h.y, 230, largestHit * 4 + h.derived.int * 10, 'pure', true, '#E879F9', {
      stun: 1.4,
      action: beginDamageAction(state, 'reflect', h),
      pendingDeaths,
    });
    spawnFloatingText(state, h.x, h.y - 26, '扭转乾坤!', '#E879F9', true);
    pushSound(state, 'skill', 1.1);
  }

  if (h.hp <= 0) {
    h.silenceTimer = 0;
    // Auto-trigger Revive Ankh in either bag!
    const ankhCd = h.consumableCds['revive_ankh'] ?? 0;
    if (countItemInBags(state, 'revive_ankh') > 0 && ankhCd <= 0) {
      h.consumableCds['revive_ankh'] = ITEMS['revive_ankh'].consumableCd ?? 80;
      h.hp = h.derived.maxHp;
      h.mp = h.derived.maxMp;
      h.invulnTimer = 2.4;
      spawnBurst(state, h.x, h.y, '#FDE047', 26, 200, 7);
      spawnFloatingText(state, h.x, h.y - 26, '还魂十字章 · 原地复活!', '#FDE047', true);
      pushSound(state, 'level_up', 1.3);
      return;
    }

    h.hp = 0;
    closeNpcSession(state);
    h.dead = true;
    h.respawnTimer =
      state.difficulty === 'casual' ? 4 : clamp(5 + Math.floor(state.wave * 0.4), 5, 12);
    spawnBurst(state, h.x, h.y, '#EF4444', 20, 160, 7);
    spawnFloatingText(state, h.x, h.y - 20, `阵亡 (${h.respawnTimer}s复活)`, '#EF4444', true);
    if (attacker) {
      pushBanner(state, `${h.name} 暂时力竭`, `被 ${attacker.name} 击退，${h.respawnTimer} 秒后于孔明坛重整旗鼓！`, 'crimson', 3.5);
    }
  }
}

function hurtKongming(
  state: GameState,
  rawDmg: number,
  attacker?: EnemyEntity,
  source?: EnemyDamageSource,
): void {
  const k = state.kongming;
  if (k.hp <= 0 || k.invulnTimer > 0 || state.outcome !== 'playing') return;
  applyKongmingHit(state, armoredDamage(rawDmg, k.armor), source ?? attacker);
  reflectKongmingHit(state, Math.round(rawDmg * k.reflectPct), attacker);
  if (k.hp <= 0) finalizeOutcome(state, 'defeat');
}

function applyKongmingHit(state: GameState, damage: number, source?: EnemyDamageSource): void {
  const k = state.kongming;
  const shieldDamage = Math.min(k.shield, damage);
  const hpDamage = Math.min(k.hp, damage - shieldDamage);
  if (k.qilinGuard) {
    k.qilinGuard.remaining = Math.max(0, k.qilinGuard.remaining - shieldDamage);
    if (!k.qilinGuard.remaining) k.qilinGuard = null;
  }
  k.shield -= shieldDamage;
  k.hp -= hpDamage;

  if (hpDamage > 0) {
    k.hitFlash = 0.09;
    k.hurtAlertTimer = 2.5;
    spawnFloatingText(state, k.x, k.y - 24, `孔明 -${hpDamage}`, '#F87171', false);
  }

  if (hpDamage + shieldDamage > 0) {
    const history = state.kongmingDamageHistory;
    const firstRecent = history.findIndex((event) => event.elapsed >= state.elapsed - KONGMING_DAMAGE_WINDOW);
    history.splice(0, firstRecent === -1 ? history.length : firstRecent);
    history.push({
      elapsed: state.elapsed,
      source: source ? { id: source.id, name: source.name } : null,
      hpDamage,
      shieldDamage,
    });
  }
}

function reflectKongmingHit(
  state: GameState,
  damage: number,
  attacker?: EnemyEntity,
  pendingDeaths?: EnemyEntity[],
): void {
  if (attacker && !attacker.dying && attacker.hp > 0 && damage > 0) {
    const action = beginDamageAction(state, 'reflect', { ...state.kongming, id: 'kongming', name: '诸葛亮' });
    applyDamageToEnemy(state, attacker, damage, 'pure', true, false, 0, false, pendingDeaths, action);
  }
}

function getKongmingTopDamageSource(state: GameState): KongmingDamageTotal | null {
  const totals = new Map<string | null, KongmingDamageTotal>();
  for (const event of state.kongmingDamageHistory) {
    if (event.elapsed < state.elapsed - KONGMING_DAMAGE_WINDOW) continue;
    const key = event.source?.id ?? null;
    const total = totals.get(key) ?? { source: event.source, hpDamage: 0, shieldDamage: 0 };
    total.hpDamage += event.hpDamage;
    total.shieldDamage += event.shieldDamage;
    totals.set(key, total);
  }

  let top: KongmingDamageTotal | null = null;
  for (const total of totals.values()) {
    const damage = total.hpDamage + total.shieldDamage;
    const topDamage = top ? top.hpDamage + top.shieldDamage : 0;
    if (damage > topDamage || (damage === topDamage && (total.source?.id ?? '') < (top?.source?.id ?? ''))) {
      top = total;
    }
  }
  return top;
}

function finalizeOutcome(state: GameState, outcome: 'victory' | 'defeat'): void {
  if (state.outcome !== 'playing') return;
  state.outcome = outcome;
  for (const enemy of state.enemies) {
    if (enemy.bossCast) cancelTelegraph(enemy);
  }
  const kPct = Math.round((state.kongming.hp / state.kongming.maxHp) * 100);
  const diffBonus = state.difficulty === 'hell' ? 1.6 : state.difficulty === 'standard' ? 1.2 : 1.0;
  const score = Math.round(
    (state.kills * 25 +
      state.bossesSlain * 1200 +
      state.wave * 600 +
      state.artifactsForged * 800 +
      state.hero.spirits.length * 900 +
      (outcome === 'victory' ? 10000 + kPct * 60 : 0)) *
      diffBonus,
  );
  state.summary = {
    outcome,
    heroId: state.hero.id,
    heroName: state.hero.name,
    difficulty: state.difficulty,
    waveReached: state.wave,
    totalWaves: state.totalWaves,
    kills: state.kills,
    bossesSlain: state.bossesSlain,
    elapsedSeconds: Math.round(state.elapsed),
    kongmingHpPct: kPct,
    kongmingTopDamageSource: getKongmingTopDamageSource(state),
    score,
    artifactsForged: state.artifactsForged,
    beastsTamed: state.hero.spirits.length,
  };
  pushSound(state, outcome === 'victory' ? 'victory' : 'defeat', 1.5);
}

/** Main pure fixed-step simulation tick */
export function stepSimulation(state: GameState, input: InputState, rawDt: number): void {
  state.combatFeedback.clockMs += rawDt * 1000;
  advanceSimulation(state, input, rawDt);
  const guard = state.kongming.qilinGuard;
  if (guard && state.elapsed + 1e-9 >= guard.expiresAt) clearQilinGuard(state.kongming);
  finishCombatFeedbackFrame(state);
}

function advanceSimulation(state: GameState, input: InputState, rawDt: number): void {
  if (state.npcSession && (input.up || input.down || input.left || input.right)) closeNpcSession(state);
  const dt = Math.min(rawDt, 0.05);

  // Real-time visual decays always tick even during hitstop
  state.cameraTrauma = Math.max(0, state.cameraTrauma - dt * 1.9);
  for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
    const p = state.particles[i];
    if (!p.active) continue;
    p.life -= dt;
    if (p.life <= 0) {
      p.active = false;
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += p.gravity * dt;
    p.alpha = clamp(p.life / p.maxLife, 0, 1);
  }
  for (let i = 0; i < FLOATING_TEXT_POOL_SIZE; i++) {
    const ft = state.floatingTexts[i];
    if (!ft.active) continue;
    ft.life -= dt;
    if (ft.life <= 0) {
      ft.active = false;
      continue;
    }
    ft.y += ft.vy * dt;
    ft.vy *= 0.94;
  }

  for (let i = state.banners.length - 1; i >= 0; i--) {
    state.banners[i].ttl -= dt;
    if (state.banners[i].ttl <= 0) state.banners.splice(i, 1);
  }

  if (state.outcome !== 'playing') return;

  if (state.hitstop > 0) {
    state.hitstop = state.hitstop > dt + 1e-9 ? state.hitstop - dt : 0;
    return;
  }

  const simDt = dt * state.timeScale;
  state.elapsed += simDt;

  // Global timers
  state.elixir = normalizeElixir(Math.min(state.maxElixir, state.elixir + simDt * 0.36));
  state.assassinAlertTimer = Math.max(0, state.assassinAlertTimer - simDt);
  state.kongming.hurtAlertTimer = Math.max(0, state.kongming.hurtAlertTimer - simDt);
  state.kongming.invulnTimer = Math.max(0, state.kongming.invulnTimer - simDt);
  state.kongming.hitFlash = Math.max(0, state.kongming.hitFlash - simDt);

  if (state.comboTimer > 0) {
    state.comboTimer -= simDt;
    if (state.comboTimer <= 0) state.comboCount = 0;
  }

  for (const k of Object.keys(state.mandateCds) as MandateCardId[]) {
    if (state.mandateCds[k] > 0) state.mandateCds[k] = Math.max(0, state.mandateCds[k] - simDt);
  }

  // Wild camp respawns
  for (const campId of Object.keys(state.wildRespawns)) {
    state.wildRespawns[campId] -= simDt;
    if (state.wildRespawns[campId] <= 0) {
      delete state.wildRespawns[campId];
      const camp = WILD_CAMPS.find((c) => c.id === campId);
      if (camp) spawnWildEnemy(state, camp);
    }
  }

  refreshEnemyGrid(state);

  // 1. Update Hero
  updateHero(state, input, simDt);
  if (state.npcSession) validNpcSession(state, state.npcSession.id);

  // 2. Update Wave Spawner & Progression
  updateWaveSystem(state, simDt);

  // 3. Update Towers & Kongming Defense
  updateDefenses(state, simDt);

  // 4. Update Allies
  updateAllies(state, simDt);

  // 5. Update Enemies (with attack token pool of max 5 simultaneous melee swings)
  updateEnemies(state, simDt);
  if (state.outcome !== 'playing') return;

  // 6. Update Projectiles & Ground Hazards
  updateProjectilesAndHazards(state, simDt);
  if (state.outcome !== 'playing') return;
  settleWave(state);

  // Smooth camera follow hero
  const lerpFactor = 1 - Math.exp(-7.5 * dt);
  state.cameraX += (state.hero.x - state.cameraX) * lerpFactor;
  state.cameraY += (state.hero.y - state.cameraY) * lerpFactor;
}

function updateHero(state: GameState, input: InputState, dt: number): void {
  const h = state.hero;
  const def = HERO_DEFINITIONS[h.id];

  h.hitFlash = Math.max(0, h.hitFlash - dt);
  h.attackAnim = Math.max(0, h.attackAnim - dt * 4.5);
  h.bagSwapLock = Math.max(0, h.bagSwapLock - dt);
  h.recallCd = Math.max(0, h.recallCd - dt);
  h.invulnTimer = Math.max(0, h.invulnTimer - dt);
  if (h.silenceTimer) {
    const remaining = h.silenceTimer - dt;
    h.silenceTimer = remaining > 1e-9 ? remaining : 0;
  }
  h.fazhengReversalCd = Math.max(0, h.fazhengReversalCd - dt);

  const prevHaste = h.hasteTimer > 0;
  const prevMusou = h.musouTimer > 0;
  const prevSteal = h.fazhengStealTimer > 0;
  h.hasteTimer = Math.max(0, h.hasteTimer - dt);
  h.musouTimer = Math.max(0, h.musouTimer - dt);
  h.fazhengStealTimer = Math.max(0, h.fazhengStealTimer - dt);
  if ((prevHaste && h.hasteTimer <= 0) || (prevMusou && h.musouTimer <= 0) || (prevSteal && h.fazhengStealTimer <= 0)) {
    recalcHeroStats(state);
  }

  for (let i = 0; i < 4; i++) {
    if (h.skillCooldowns[i] > 0) h.skillCooldowns[i] = Math.max(0, h.skillCooldowns[i] - dt);
  }
  if (h.id === 'jiangwei' && h.skillCooldowns[1] < 1e-9 && qilinLimited(state.difficulty)) h.skillCooldowns[1] = 0;
  for (const key of Object.keys(h.consumableCds)) {
    if (h.consumableCds[key] > 0) h.consumableCds[key] = Math.max(0, h.consumableCds[key] - dt);
  }

  // Squash & stretch recovery
  h.squashX += (1 - h.squashX) * Math.min(1, dt * 12);
  h.squashY += (1 - h.squashY) * Math.min(1, dt * 12);

  if (h.dead) {
    h.respawnTimer -= dt;
    if (h.respawnTimer <= 0) {
      h.dead = false;
      h.silenceTimer = 0;
      h.x = HERO_SPAWN_POS.x;
      h.y = HERO_SPAWN_POS.y;
      h.hp = h.derived.maxHp;
      h.mp = h.derived.maxMp;
      h.invulnTimer = 2.0;
      spawnBurst(state, h.x, h.y, '#34D399', 20, 160, 6);
      spawnFloatingText(state, h.x, h.y - 24, '重返战场!', '#34D399', true);
    }
    return;
  }

  // Natural regeneration (+ fountain regen near Kongming)
  const nearAltar = dist(h.x, h.y, KONGMING_POS.x, KONGMING_POS.y) < 220;
  const regenBoost = nearAltar ? 3.5 : 1;
  h.hp = Math.min(h.derived.maxHp, h.hp + h.derived.hpRegen * regenBoost * dt);
  h.mp = Math.min(h.derived.maxMp, h.mp + h.derived.mpRegen * regenBoost * dt);

  // Guan Ping Whirlwind ultimate tick
  if (h.whirlwindTimer > 0) {
    h.whirlwindTimer -= dt;
    h.facing += dt * 15;
    if (Math.floor((h.whirlwindTimer + dt) * 4) !== Math.floor(h.whirlwindTimer * 4)) {
      const tickDmg = h.derived.atk * 1.1 + h.derived.str * 3.2;
      dealAoeDamage(state, h.x, h.y, 175, tickDmg, 'pure', true, '#EF4444', {
        stun: h.derived.hasExclusive ? 0.45 : 0,
        action: h.whirlwindAction,
      });
    }
  }

  // Dash motion
  if (h.dashingTimer > 0) {
    h.dashingTimer -= dt;
    h.x = clamp(h.x + h.dashVx * dt, HERO_WORLD_INSET, WORLD_WIDTH - HERO_WORLD_INSET);
    h.y = clamp(h.y + h.dashVy * dt, HERO_WORLD_INSET, WORLD_HEIGHT - HERO_WORLD_INSET);
    spawnParticle(state, {
      x: h.x,
      y: h.y,
      vx: 0,
      vy: 0,
      size: 16,
      color: '#38BDF8',
      maxLife: 0.22,
      gravity: 0,
      shape: 'circle',
      angle: 0,
    });
    return;
  }

  // Held movement overrides a destination.
  let mx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  let my = (input.down ? 1 : 0) - (input.up ? 1 : 0);

  if (mx === 0 && my === 0 && input.direction) {
    ({ x: mx, y: my } = input.direction);
  }

  if (mx !== 0 || my !== 0) {
    cancelMoveOrder(state);
    const len = Math.hypot(mx, my);
    mx /= len;
    my /= len;
    h.vx = mx * h.derived.moveSpeed;
    h.vy = my * h.derived.moveSpeed;
    h.x = clamp(h.x + h.vx * dt, HERO_WORLD_INSET, WORLD_WIDTH - HERO_WORLD_INSET);
    h.y = clamp(h.y + h.vy * dt, HERO_WORLD_INSET, WORLD_HEIGHT - HERO_WORLD_INSET);
    h.facing = Math.atan2(my, mx);
    h.walkPhase += Math.hypot(h.vx * dt, h.vy * dt) * 0.065;
  } else {
    // Follow attack target or click destination
    if (h.attackTargetId) {
      const target = state.enemies.find((e) => e.id === h.attackTargetId && !e.dying && e.hp > 0);
      if (target) {
        const d = dist(h.x, h.y, target.x, target.y);
        if (d > def.attackRange + target.radius - 10) {
          h.targetX = clamp(target.x, HERO_WORLD_INSET, WORLD_WIDTH - HERO_WORLD_INSET);
          h.targetY = clamp(target.y, HERO_WORLD_INSET, WORLD_HEIGHT - HERO_WORLD_INSET);
        } else {
          h.targetX = null;
          h.targetY = null;
          h.facing = Math.atan2(target.y - h.y, target.x - h.x);
        }
      } else {
        cancelMoveOrder(state);
      }
    }

    if (h.targetX !== null && h.targetY !== null) {
      const dx = h.targetX - h.x;
      const dy = h.targetY - h.y;
      const d = Math.hypot(dx, dy);
      if (d <= h.derived.moveSpeed * dt) {
        h.x = h.targetX;
        h.y = h.targetY;
        h.targetX = null;
        h.targetY = null;
        h.vx = 0;
        h.vy = 0;
        h.walkPhase += d * 0.065;
      } else {
        h.vx = (dx / d) * h.derived.moveSpeed;
        h.vy = (dy / d) * h.derived.moveSpeed;
        h.x += h.vx * dt;
        h.y += h.vy * dt;
        h.facing = Math.atan2(dy, dx);
        h.walkPhase += h.derived.moveSpeed * dt * 0.065;
      }
    } else {
      h.vx = 0;
      h.vy = 0;
    }
  }

  // Hero Auto-Attack in range (responsive ARPG feel!)
  h.attackTimer -= dt;
  if (h.attackTimer <= 0) {
    let target: EnemyEntity | null = null;
    if (h.attackTargetId) {
      const chosen = state.enemies.find((e) => e.id === h.attackTargetId && !e.dying);
      if (chosen && dist(h.x, h.y, chosen.x, chosen.y) <= def.attackRange + chosen.radius + 14) {
        target = chosen;
      }
    }
    if (!target) {
      target = findNearestEnemy(state, h.x, h.y, def.attackRange + 36);
    }

    if (target) {
      h.attackTimer = h.derived.attackInterval;
      h.attackAnim = 1.0;
      h.facing = Math.atan2(target.y - h.y, target.x - h.x);
      h.squashX = 1.18;
      h.squashY = 0.86;

      const isCrit = nextRandom(state) < h.derived.critChance;
      const dmg = Math.round(h.derived.atk * (isCrit ? h.derived.critMult : 1));
      const action = beginDamageAction(state, 'hero', h, isCrit ? 'critical' : 'normal');

      if (def.attackRange > 180) {
        // Ranged hero bolt (Fa Zheng)
        state.projectiles.push({
          id: nextId(state, 'hproj'),
          fromPlayer: true,
          damageAction: action,
          x: h.x,
          y: h.y,
          vx: Math.cos(h.facing) * 640,
          vy: Math.sin(h.facing) * 640,
          targetX: target.x,
          targetY: target.y,
          speed: 640,
          damage: dmg,
          damageType: 'physical',
          piercesMagicImmunity: true,
          radius: 16,
          aoeRadius: 48,
          color: '#A855F7',
          kind: 'bagua_bolt',
          ttl: 0.7,
          hitIds: [],
          armorShred: h.derived.armorShred,
        });
      } else {
        // Melee swing + slash arc + Cleave!
        applyDamageToEnemy(
          state,
          target,
          dmg,
          'physical',
          true,
          isCrit,
          h.derived.armorShred,
          true,
          undefined,
          action,
        );
        spawnParticle(state, {
          x: h.x + Math.cos(h.facing) * 38,
          y: h.y + Math.sin(h.facing) * 38,
          vx: Math.cos(h.facing) * 24,
          vy: Math.sin(h.facing) * 24,
          size: h.musouTimer > 0 ? 84 : 62,
          color: h.musouTimer > 0 ? '#FDE047' : def.colorSecondary,
          maxLife: 0.22,
          gravity: 0,
          shape: 'slash',
          angle: h.facing,
        });
        spawnBurst(
          state,
          target.x,
          target.y - 8,
          isCrit ? '#FDE047' : def.colorSecondary,
          isCrit ? 10 : 5,
          170,
          5.5,
        );

        if (h.derived.cleavePct > 0) {
          const cleaveAction = { ...action, impact: 'normal' } as const;
          const nearby = enemySpatialGrid.queryRadius(target.x, target.y, 125, queryScratch);
          for (const other of nearby) {
            if (other.id === target.id || other.dying) continue;
            applyDamageToEnemy(
              state,
              other,
              Math.round(dmg * h.derived.cleavePct),
              'physical',
              true,
              false,
              0,
              true,
              undefined,
              cleaveAction,
            );
          }
        }
      }
      pushSound(state, 'swing', 0.55);
    }
  }

  // Orbiting Five-Beast spirit companions attack nearby foes!
  if (h.spirits.length > 0) {
    h.spiritAttackTimer -= dt;
    if (h.spiritAttackTimer <= 0) {
      h.spiritAttackTimer = 1.65;
      const foe = findNearestEnemy(state, h.x, h.y, 260);
      if (foe) {
        const spiritDmg = Math.round(h.derived.atk * 0.65 * h.spirits.length);
        const action = beginDamageAction(state, 'ally', { ...h, id: `${h.id}:spirits`, name: '五兽灵' });
        applyDamageToEnemy(state, foe, spiritDmg, 'pure', true, false, 1, true, undefined, action);
        spawnBurst(state, foe.x, foe.y, '#34D399', 6, 110, 4);
      }
    }
  }
}

function updateWaveSystem(state: GameState, dt: number): void {
  if (state.waveState === 'countdown') {
    const remaining = state.waveTimer - dt;
    state.waveTimer = remaining > 1e-9 ? remaining : 0;
    if (state.waveTimer === 0) {
      buildWaveQueue(state);
    }
    return;
  }

  if (state.waveState === 'spawning') {
    if (state.spawnQueue.length === 0) {
      state.waveState = 'fighting';
      return;
    }
    state.spawnQueue[0].delay -= dt;
    if (state.spawnQueue[0].delay <= 0) {
      const next = state.spawnQueue.shift()!;
      spawnWaveUnit(state, next);
      if (!state.spawnQueue.length) state.waveState = 'fighting';
    }
    return;
  }
}

function settleWave(state: GameState): void {
  if (state.waveState !== 'fighting' || state.spawnQueue.length ||
      state.enemies.some(e => !e.isWild && !e.dying)) return;

  const cleared = state.wave;
  const skip = state.quests.pendingSkip === cleared + 1 &&
    cleared + 1 < state.totalWaves && !WAVES[cleared].boss;
  state.quests.pendingSkip = null;
  const last = cleared + Number(skip);
  const factor = DIFFICULTY_CONFIG[state.difficulty].rewardMult;
  let gold = 0;
  let wood = 0;
  for (let wave = cleared; wave <= last; wave++) {
    gold += Math.round(WAVES[wave - 1].rewardGold * factor);
    wood += Math.round(WAVES[wave - 1].rewardWood * factor);
  }
  state.gold += gold;
  state.wood += wood;
  if (state.quests.newCityOpened) {
    const level = state.quests.newCityLevel;
    state.gold += level * 1200;
    state.wood += level * 12;
    spawnFloatingText(state, state.kongming.x, state.kongming.y - 36,
      `孟达进贡 +${1200 * level}金 +${12 * level}木`, '#F59E0B', true);
  }
  pushSound(state, 'gold', 1.1);
  if (cleared === state.totalWaves) {
    state.waveState = 'cleared';
    finalizeOutcome(state, 'victory');
    return;
  }
  pushBanner(state, skip ? `第 ${cleared} 波告捷 · 跳过第 ${last} 波` : `第 ${cleared} 波告捷！`,
    `赏金 +${gold}金 +${wood}木，12 秒后下一波来袭`, skip ? 'purple' : 'jade', 4.2);
  state.wave = last + 1;
  if (state.npcSession?.npcId === 'village_chief' && quizBand(cleared) !== quizBand(state.wave)) closeNpcSession(state);
  state.waveState = 'countdown';
  state.waveTimer = 12;
}

function updateDefenses(state: GameState, dt: number): void {
  const globalAtkSpeedMult = state.hero.derived.hasKunlunMirror ? 1.35 : 1.0;

  // Towers shoot nearest enemy
  for (const t of state.towers) {
    if (t.hp <= 0) continue;
    t.attackTimer -= dt * globalAtkSpeedMult;
    if (t.attackTimer <= 0) {
      const foe = findNearestEnemy(state, t.x, t.y, t.range);
      if (foe) {
        t.attackTimer = t.attackCooldown;
        const ang = Math.atan2(foe.y - t.y, foe.x - t.x);
        state.projectiles.push({
          id: nextId(state, 'tproj'),
          fromPlayer: true,
          damageAction: beginDamageAction(state, 'tower', t),
          x: t.x,
          y: t.y - 18,
          vx: Math.cos(ang) * 560,
          vy: Math.sin(ang) * 560,
          targetX: foe.x,
          targetY: foe.y,
          speed: 560,
          damage: t.atk,
          damageType: t.kind === 'bagua' ? 'magic' : 'physical',
          piercesMagicImmunity: t.kind === 'arrow',
          radius: 12,
          aoeRadius: t.kind === 'bagua' ? 68 : 0,
          color: t.kind === 'bagua' ? '#10B981' : '#F59E0B',
          kind: t.kind === 'bagua' ? 'bagua_bolt' : 'arrow',
          ttl: 0.75,
          hitIds: [],
          slowDuration: t.kind === 'bagua' ? 1.8 : 0,
        });
      }
    }
  }

  // Kongming self-defense Bagua beam against close attackers!
  state.kongming.attackTimer -= dt * globalAtkSpeedMult;
  if (state.kongming.attackTimer <= 0) {
    const closeFoe = findNearestEnemy(state, state.kongming.x, state.kongming.y, 260);
    if (closeFoe) {
      state.kongming.attackTimer = 1.05;
      const kDmg = 95 + state.kongming.fortifyLevel * 65 + (state.kongming.guanluBlessed ? 280 : 0);
      const action = beginDamageAction(state, 'defense', { ...state.kongming, id: 'kongming', name: '诸葛亮' });
      applyDamageToEnemy(state, closeFoe, kDmg, 'pure', true, false, 0, false, undefined, action);
      spawnBurst(state, closeFoe.x, closeFoe.y, '#34D399', 6, 100, 5);
    }
  }
}

function updateAllies(state: GameState, dt: number): void {
  const globalAtkSpeedMult = state.hero.derived.hasKunlunMirror ? 1.35 : 1.0;

  for (let i = state.allies.length - 1; i >= 0; i--) {
    const a = state.allies[i];
    a.hitFlash = Math.max(0, a.hitFlash - dt);
    a.attackAnim = Math.max(0, a.attackAnim - dt * 4);
    if (a.teammate) {
      const strike = advanceTeammate(state, a, dt);
      if (strike) {
        const { target, damage, type, shred } = strike;
        const action = beginDamageAction(state, 'teammate', a);
        const before = target.hp;
        applyDamageToEnemy(state, target, damage, type, true, false, shred, false, undefined, action);
        a.teammate.damage += before - target.hp;
        if (target.dying) a.teammate.kills++;
      }
      continue;
    }
    a.ttl -= dt;
    if (a.ttl <= 0 || a.hp <= 0) {
      spawnBurst(state, a.x, a.y, a.color, 10, 120, 5);
      state.allies.splice(i, 1);
      continue;
    }

    // Taunt nearby enemies if tauntRadius > 0
    if (a.tauntRadius > 0) {
      const near = enemySpatialGrid.queryRadius(a.x, a.y, a.tauntRadius, queryScratch);
      for (const e of near) {
        if (!e.isWild) e.tauntTargetId = a.id;
      }
    }

    const foe = findNearestEnemy(state, a.x, a.y, 380);
    if (foe) {
      const d = dist(a.x, a.y, foe.x, foe.y);
      a.facing = Math.atan2(foe.y - a.y, foe.x - a.x);
      if (d > a.range + foe.radius - 10) {
        const step = a.speed * dt;
        a.x += Math.cos(a.facing) * step;
        a.y += Math.sin(a.facing) * step;
        a.walkPhase += step * 0.065;
      } else {
        a.attackTimer -= dt * globalAtkSpeedMult;
        if (a.attackTimer <= 0) {
          a.attackTimer = 0.85;
          a.attackAnim = 1.0;
          const action = beginDamageAction(state, 'ally', a);
          applyDamageToEnemy(state, foe, a.atk, 'physical', true, false, 0, false, undefined, action);
        }
      }
    } else if (a.kind === 'illusion' && !state.hero.dead) {
      // Follow hero loosely
      const d = dist(a.x, a.y, state.hero.x, state.hero.y);
      if (d > 95) {
        const ang = Math.atan2(state.hero.y - a.y, state.hero.x - a.x);
        a.x += Math.cos(ang) * a.speed * 0.85 * dt;
        a.y += Math.sin(ang) * a.speed * 0.85 * dt;
        a.facing = ang;
        a.walkPhase += a.speed * dt * 0.05;
      }
    }
  }
}

function compareEnemyId(left: EnemyEntity, right: EnemyEntity): number {
  return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
}

function updateEnemyStatus(state: GameState, dt: number): void {
  const burnHits: EnemyEntity[] = [];
  for (let i = state.enemies.length - 1; i >= 0; i--) {
    const e = state.enemies[i];
    e.hitFlash = Math.max(0, e.hitFlash - dt);
    e.attackAnim = Math.max(0, e.attackAnim - dt * 4);
    e.slowTimer = Math.max(0, e.slowTimer - dt);
    e.silenceTimer = Math.max(0, e.silenceTimer - dt);

    if (e.dying) {
      e.deathTimer -= dt;
      if (e.deathTimer <= 0) state.enemies.splice(i, 1);
      continue;
    }

    if (e.burnTimer > 0) {
      e.burnTimer -= dt;
      if (Math.floor((e.burnTimer + dt) * 2) !== Math.floor(e.burnTimer * 2)) {
        burnHits.push(e);
      }
    }
  }

  burnHits.sort(compareEnemyId);
  for (const e of burnHits) {
    const action = beginDamageAction(state, 'ongoing', { id: 'burn', name: '灼烧', x: e.x, y: e.y });
    applyDamageToEnemy(state, e, Math.round(e.burnDps * 0.5), 'magic', true, false, 0, false, undefined, action);
  }
}

function mysticHealingLimit(state: GameState): number | null {
  if (state.wave === WAVES.length && state.difficulty !== 'casual') return MYSTIC_HEAL.finalWaveCapPercent;
  if (state.difficulty === 'standard' && (state.wave === 16 || state.wave === 17)) return MYSTIC_HEAL.lateWaveCapPercent;
  return null;
}

function healNearbyEnemies(state: GameState, caster: EnemyEntity): void {
  const limit = mysticHealingLimit(state);
  const nearby = enemySpatialGrid.queryRadius(caster.x, caster.y, MYSTIC_HEAL.radius, queryScratch);
  for (const target of nearby) {
    if (target.isWild || target.dying || target.hp <= 0 || target.hp >= target.maxHp) continue;

    const healing = target.mysticHealing;
    const cap = limit === null ? null : Math.floor(target.maxHp * limit / 100);
    const received = healing?.received ?? 0;
    const restored = Math.min(
      target.maxHp - target.hp,
      Math.round(target.maxHp * MYSTIC_HEAL.healPercent / 100),
      cap === null ? Infinity : cap - received,
    );
    if (restored <= 0) continue;

    target.hp += restored;
    if (healing) {
      healing.received += restored;
    } else {
      target.mysticHealing = {
        received: restored,
        cap,
        firstLink: {
          sourceId: caster.id,
          x: caster.x,
          y: caster.y,
          expiresAt: state.elapsed + MYSTIC_HEAL.linkSeconds,
        },
      };
    }
  }
  spawnBurst(state, caster.x, caster.y, '#C084FC', 8, 95, 5);
}

function updateEnemies(state: GameState, dt: number): void {
  updateEnemyStatus(state, dt);
  const due: EnemyEntity[] = [];
  for (const e of state.enemies) {
    if (e.dying || e.hp <= 0) continue;
    const activeDt = Math.max(0, dt - e.stunTimer);
    e.stunTimer = Math.max(0, e.stunTimer - dt);
    // A late entrant locks armor on arrival even while the caster is stunned.
    if (e.stunTimer > 0) {
      if (e.bossCast) advanceBossCast(state, e, e.bossCast, 0);
      continue;
    }

    // Boss phase-2 rage at 45% HP
    if (e.isBoss && !e.isWild && !e.phase2Triggered && e.hp / e.maxHp < 0.45) {
      e.phase2Triggered = true;
      e.atk = Math.round(e.atk * 1.25);
      e.speed *= 1.15;
      spawnBurst(state, e.x, e.y, '#EF4444', 24, 210, 7);
      pushBanner(state, `${e.name} · 狂暴二阶段！`, '生命低于45%，攻击提高25%，移速提高15%！', 'crimson', 3.5);
    }

    if (e.bossCast) {
      const result = advanceBossCast(state, e, e.bossCast, activeDt);
      if (result === 'relocked') pushSound(state, 'warning');
      if (result === 'due') due.push(e);
    } else if (e.telegraphTimer > 0) {
      advanceTelegraph(e, activeDt, state.timeScale);
      if (e.telegraphTimer === 0) due.push(e);
    }
  }

  const fired = due.length > 0 ? new Set(due) : undefined;
  if (fired) {
    resolveEnemyTelegraphBatch(state, due);
    if (state.outcome !== 'playing') return;
  }

  // Crowd attack token pool (max 5 simultaneous melee attackers for fair readability)
  let meleeTokens = 5;
  for (let i = state.enemies.length - 1; i >= 0; i--) {
    const e = state.enemies[i];
    if (e.dying || e.hp <= 0 || e.stunTimer > 0 || e.bossCast || e.telegraphTimer > 0 || fired?.has(e)) continue;

    // Wild camps stay home until hero provokes or enters leash radius
    if (e.isWild) {
      const dHero = dist(e.x, e.y, state.hero.x, state.hero.y);
      const dHome = dist(e.x, e.y, e.homeX, e.homeY);
      const aggro = !state.hero.dead && (dHero < 210 || e.hp < e.maxHp) && dHome < 390;

      if (!aggro) {
        if (dHome > 12) {
          const ang = Math.atan2(e.homeY - e.y, e.homeX - e.x);
          e.x += Math.cos(ang) * e.speed * dt;
          e.y += Math.sin(ang) * e.speed * dt;
          e.facing = ang;
          e.walkPhase += e.speed * dt * 0.05;
        } else {
          e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.08 * dt);
        }
        continue;
      }

      // Engage hero
      e.facing = Math.atan2(state.hero.y - e.y, state.hero.x - e.x);
      if (e.isBoss && e.silenceTimer <= 0) {
        e.skillTimer -= dt;
        if (e.skillTimer <= 0 && dHero < 260) {
          e.skillTimer = e.skillInterval;
          beginTelegraph(state, e, { kind: 'circle', x: state.hero.x, y: state.hero.y, radius: 115 });
          pushSound(state, 'warning');
          continue;
        }
      }

      if (dHero > e.range) {
        const spd = e.speed * (e.slowTimer > 0 ? 0.6 : 1);
        e.x += Math.cos(e.facing) * spd * dt;
        e.y += Math.sin(e.facing) * spd * dt;
        e.walkPhase += spd * dt * 0.055;
      } else {
        e.attackTimer -= dt;
        if (e.attackTimer <= 0) {
          e.attackTimer = e.attackInterval;
          e.attackAnim = 1.0;
          hurtHero(state, e.atk, e);
        }
      }
      continue;
    }

    // Wave enemies AI policies
    // Update assassin tracker position
    if (e.policy === 'stealth_assassin') {
      state.assassinLastPos = { x: e.x, y: e.y };
      state.assassinAlertTimer = Math.max(state.assassinAlertTimer, 1.0);
    }

    // Determine target: Taunt Ally > (Non-assassin) Hero/Ally in aggro > Towers (for ranged/siege) > Kongming
    let targetKind: 'hero' | 'ally' | 'tower' | 'kongming' | 'waypoint' = 'waypoint';
    let targetObj: { x: number; y: number } = state.kongming;
    let chosenAlly: AllySummon | null = null;
    let chosenTower: TowerEntity | null = null;

    if (e.tauntTargetId) {
      const taunter = state.allies.find((a) => a.id === e.tauntTargetId && a.hp > 0);
      if (taunter && dist(e.x, e.y, taunter.x, taunter.y) < 320) {
        targetKind = 'ally';
        targetObj = taunter;
        chosenAlly = taunter;
      } else {
        e.tauntTargetId = undefined;
      }
    }

    if (targetKind === 'waypoint' && e.policy !== 'stealth_assassin') {
      // Check hero or allies close by
      if (!state.hero.dead && dist(e.x, e.y, state.hero.x, state.hero.y) < 195) {
        targetKind = 'hero';
        targetObj = state.hero;
      } else {
        for (const a of state.allies) {
          if (a.hp > 0 && (!a.teammate || teammatesReady(state)) && dist(e.x, e.y, a.x, a.y) < 180) {
            targetKind = 'ally';
            targetObj = a;
            chosenAlly = a;
            break;
          }
        }
      }

      // Ranged / front units attack blocking towers
      if (targetKind === 'waypoint') {
        for (const t of state.towers) {
          if (canTargetTower(e, t)) {
            targetKind = 'tower';
            targetObj = t;
            chosenTower = t;
            break;
          }
        }
      }
    }

    // Check Kongming direct distance
    const dKongming = dist(e.x, e.y, state.kongming.x, state.kongming.y);
    if (dKongming < Math.max(145, e.range + 20) && targetKind !== 'ally') {
      targetKind = 'kongming';
      targetObj = state.kongming;
    }

    // Special enemy skills (Mystic heal, Boss telegraphed casts, Cavalry charge)
    if (e.silenceTimer <= 0 && e.skillType) {
      e.skillTimer -= dt;
      if (e.skillTimer <= 0) {
        if (e.policy === 'mystic_support') {
          e.skillTimer = e.skillInterval;
          healNearbyEnemies(state, e);
        } else if (e.isBoss && targetKind !== 'waypoint') {
          e.skillTimer = e.skillInterval;
          beginBossCast(state, e, targetObj);
          pushSound(state, 'warning');
          continue;
        } else if (e.policy === 'cavalry_charger' && targetKind !== 'waypoint') {
          e.skillTimer = e.skillInterval;
          beginTelegraph(state, e, { kind: 'line', x: targetObj.x, y: targetObj.y, radius: 75 });
          pushSound(state, 'warning');
          continue;
        }
      }
    }

    const spd = e.speed * (e.slowTimer > 0 ? 0.58 : 1.0);

    if (targetKind === 'waypoint') {
      const wps =
        e.isStealthLane === true
          ? STEALTH_LEFT_WAYPOINTS
          : e.isStealthLane === false
            ? STEALTH_RIGHT_WAYPOINTS
            : MAIN_WAYPOINTS;
      const wp = wps[Math.min(e.waypointIdx, wps.length - 1)];
      const dx = wp.x - e.x;
      const dy = wp.y - e.y;
      const d = Math.hypot(dx, dy);
      if (d < 28 && e.waypointIdx < wps.length - 1) {
        e.waypointIdx++;
      }
      if (d > 1) {
        e.facing = Math.atan2(dy, dx);
        e.x += (dx / d) * spd * dt;
        e.y += (dy / d) * spd * dt;
        e.walkPhase += spd * dt * 0.06;
      }
    } else {
      const d = dist(e.x, e.y, targetObj.x, targetObj.y);
      e.facing = Math.atan2(targetObj.y - e.y, targetObj.x - e.x);
      if (d > e.range) {
        e.x += Math.cos(e.facing) * spd * dt;
        e.y += Math.sin(e.facing) * spd * dt;
        e.walkPhase += spd * dt * 0.06;
      } else {
        e.attackTimer -= dt;
        const isRanged = e.range > 140;
        if (e.attackTimer <= 0 && (isRanged || e.isBoss || meleeTokens > 0)) {
          if (!isRanged && !e.isBoss) meleeTokens--;
          e.attackTimer = e.attackInterval;
          e.attackAnim = 1.0;

          if (isRanged) {
            state.projectiles.push({
              id: nextId(state, 'eproj'),
              fromPlayer: false,
              source: { id: e.id, name: e.name },
              x: e.x,
              y: e.y,
              vx: Math.cos(e.facing) * 370,
              vy: Math.sin(e.facing) * 370,
              targetX: targetObj.x,
              targetY: targetObj.y,
              speed: 370,
              damage: e.atk,
              damageType: 'physical',
              piercesMagicImmunity: false,
              radius: 10,
              aoeRadius: 0,
              color: e.accentColor,
              kind: 'arrow',
              ttl: 1.0,
              hitIds: [],
            });
          } else if (targetKind === 'hero') {
            hurtHero(state, e.atk, e);
          } else if (targetKind === 'kongming') {
            hurtKongming(state, e.atk, e);
            if (state.outcome !== 'playing') return;
          } else if (targetKind === 'ally' && chosenAlly) {
            const mult = computeArmorMultiplier(chosenAlly.armor);
            const dmg = Math.max(1, Math.round(e.atk * mult));
            damageAlly(chosenAlly, dmg);
            if (chosenAlly.reflectPct > 0) {
              const action = beginDamageAction(state, 'reflect', chosenAlly);
              applyDamageToEnemy(state, e, Math.round(e.atk * chosenAlly.reflectPct), 'pure', true, false, 0, false, undefined, action);
            }
          } else if (targetKind === 'tower' && chosenTower) {
            chosenTower.hp = Math.max(0, chosenTower.hp - e.atk);
          }
        }
      }
    }
  }
}

type TelegraphImpact = {
  attacker: EnemyEntity;
  heroDamage: number;
  kongmingDamage: number;
  reflection: number;
  allyDamage: number;
  allies: AllySummon[];
};

function resolveEnemyTelegraphBatch(state: GameState, due: EnemyEntity[]): void {
  due.sort(compareEnemyId);
  let moved = false;
  for (const e of due) {
    if (e.telegraphKind !== 'line' && e.telegraphKind !== 'capsule') continue;
    e.x = e.telegraphKind === 'capsule' ? e.telegraphX : clamp(e.telegraphX, 90, WORLD_WIDTH - 90);
    e.y = e.telegraphKind === 'capsule' ? e.telegraphY : clamp(e.telegraphY, 90, WORLD_HEIGHT - 90);
    moved = true;
  }
  if (moved) refreshEnemyGrid(state);

  const impacts = due.map((e) => executeEnemyTelegraphedSkill(state, e));
  const hits: GameState['lastTelegraphHits'] = [];
  state.lastTelegraphHits = hits;
  const record = (source: EnemyEntity, targetId: string, hpDamage: number, shieldDamage = 0) => {
    if (hpDamage + shieldDamage <= 0) return;
    hits.push({
      sourceId: source.id, castId: source.castId, stage: source.bossCast?.stage ?? 1,
      targetId, hpDamage, shieldDamage, elapsed: state.elapsed,
    });
  };
  let largestHeroHit = 0;
  let lethalHeroAttacker: EnemyEntity | undefined;
  for (const impact of impacts) {
    if (impact.heroDamage > 0) {
      if (impact.attacker.bossCast && impact.attacker.skillType === 'meteor_silence') {
        state.hero.silenceTimer = 1.2;
      }
      const actual = applyHeroHit(state, impact.heroDamage);
      record(impact.attacker, state.hero.id, actual);
      largestHeroHit = Math.max(largestHeroHit, actual);
      if (actual > 0 && state.hero.hp === 0) lethalHeroAttacker = impact.attacker;
    }
    if (impact.kongmingDamage > 0) {
      const { hp, shield } = state.kongming;
      applyKongmingHit(state, impact.kongmingDamage, impact.attacker);
      record(impact.attacker, 'kongming', hp - state.kongming.hp, shield - state.kongming.shield);
    }
    for (const ally of impact.allies) {
      const before = ally.hp;
      damageAlly(ally, impact.allyDamage);
      record(impact.attacker, ally.id, before - ally.hp);
    }
  }

  const pendingDeaths: EnemyEntity[] = [];
  resolveHeroHits(state, largestHeroHit, lethalHeroAttacker, pendingDeaths);
  for (const impact of impacts) {
    reflectKongmingHit(state, impact.reflection, impact.attacker, pendingDeaths);
  }
  pendingDeaths.sort(compareEnemyId);
  for (const e of pendingDeaths) handleEnemyDeath(state, e);
  for (const e of due) finishBossStage(e);
  if (state.kongming.hp <= 0) finalizeOutcome(state, 'defeat');
}

function executeEnemyTelegraphedSkill(state: GameState, e: EnemyEntity): TelegraphImpact {
  const zone = zoneOf(e);
  const { x: tx, y: ty, radius: rad } = zone;
  pushSound(state, 'danger_impact');
  const damage = stageDamage(state, e);
  if (zone.kind === 'ring') {
    const r = (rad + zone.innerRadius) / 2;
    for (const offset of [-r, r]) {
      spawnBurst(state, tx + offset, ty, '#EF4444', 5, 90, 7);
      spawnBurst(state, tx, ty + offset, '#EF4444', 5, 90, 7);
    }
  } else {
    spawnBurst(state, tx, ty, '#EF4444', 20, 190, 7);
  }
  spawnParticle(state, {
    x: tx,
    y: ty,
    vx: 0,
    vy: 0,
    size: rad,
    dangerImpact: { skillType: e.skillType, zone },
    color: '#EF4444',
    maxLife: 0.35,
    gravity: 0,
    shape: 'ring',
    angle: 0,
  });
  state.cameraTrauma = Math.min(1, state.cameraTrauma + 0.32);

  const hero = state.hero;
  const kongming = state.kongming;
  const hitsHero = !hero.dead && hero.hp > 0 && hero.invulnTimer <= 0 && containsPoint(zone, hero);
  const hitsKongming = kongming.hp > 0 && kongming.invulnTimer <= 0 && containsPoint(zone, kongming, 30);
  return {
    attacker: e,
    heroDamage: hitsHero ? damage.heroDamage ?? 0 : 0,
    kongmingDamage: hitsKongming ? damage.kongmingDamage : 0,
    reflection: hitsKongming ? damage.reflection : 0,
    allyDamage: damage.allyDamage,
    allies: state.allies.filter(ally => ally.hp > 0 && (!ally.teammate || teammatesReady(state)) && containsPoint(zone, ally, 20))
      .sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  };
}

function refreshEnemyGrid(state: GameState): void {
  enemySpatialGrid.clear();
  for (const e of state.enemies) {
    if (!e.dying) enemySpatialGrid.insert(e);
  }
}

function updateProjectilesAndHazards(state: GameState, dt: number): void {
  if (state.projectiles.length || state.hazards.length) refreshEnemyGrid(state);
  for (let i = state.projectiles.length - 1; i >= 0; i--) {
    const p = state.projectiles[i];
    p.ttl -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;

    if (p.ttl <= 0) {
      state.projectiles.splice(i, 1);
      continue;
    }

    if (p.fromPlayer) {
      const hits = enemySpatialGrid.queryRadius(p.x, p.y, p.radius + 26, queryScratch);
      let consumed = false;
      for (const e of hits) {
        if (e.dying || p.hitIds.includes(e.id)) continue;
        p.hitIds.push(e.id);
        if (p.aoeRadius > 0) {
          dealAoeDamage(state, p.x, p.y, p.aoeRadius, p.damage, p.damageType, p.piercesMagicImmunity, p.color, {
            slow: p.slowDuration,
            armorShred: p.armorShred,
            action: p.damageAction,
          });
          consumed = true;
          break;
        } else {
          applyDamageToEnemy(
            state,
            e,
            p.damage,
            p.damageType,
            p.piercesMagicImmunity,
            false,
            p.armorShred ?? 0,
            true,
            undefined,
            p.damageAction,
          );
          if (p.slowDuration) e.slowTimer = Math.max(e.slowTimer, p.slowDuration);
          if (p.kind !== 'frost_wave') {
            consumed = true;
            break;
          }
        }
      }
      if (consumed) state.projectiles.splice(i, 1);
    } else {
      let hit = false;
      if (!state.hero.dead && dist(p.x, p.y, state.hero.x, state.hero.y) < 28) {
        hurtHero(state, p.damage);
        hit = true;
      } else if (dist(p.x, p.y, state.kongming.x, state.kongming.y) < 42) {
        hurtKongming(state, p.damage, undefined, p.source);
        if (state.outcome !== 'playing') return;
        hit = true;
      } else {
        for (const a of state.allies) {
          if (a.teammate && a.hp > 0 && teammatesReady(state) && dist(p.x, p.y, a.x, a.y) < 26) {
            damageAlly(a, Math.max(1, Math.round(p.damage * computeArmorMultiplier(a.armor))));
            hit = true;
            break;
          }
        }
        if (!hit) for (const t of state.towers) {
          if (t.hp > 0 && dist(p.x, p.y, t.x, t.y) < 34) {
            t.hp = Math.max(0, t.hp - p.damage);
            hit = true;
            break;
          }
        }
      }
      if (hit) state.projectiles.splice(i, 1);
    }
  }

  for (let i = state.hazards.length - 1; i >= 0; i--) {
    const hz = state.hazards[i];
    hz.ttl -= dt;
    hz.tickTimer -= dt;
    if (hz.ttl <= 0) {
      state.hazards.splice(i, 1);
      continue;
    }
    if (hz.tickTimer <= 0) {
      hz.tickTimer = HAZARD_TICK_SECONDS;
      const near = enemySpatialGrid.queryRadius(hz.x, hz.y, hz.radius + 20, queryScratch);
      for (const e of near) {
        if (e.dying) continue;
        applyDamageToEnemy(
          state,
          e,
          hazardTickDamage(hz.dps),
          hz.kind === 'fire_oil' ? 'pure' : 'magic',
          !!hz.piercesMagicImmunity,
          false,
          hz.kind === 'bagua_field' ? 2 : 0,
          true,
          undefined,
          hz.damageAction,
        );
        if (hz.slowPct) e.slowTimer = Math.max(e.slowTimer, 0.75);
      }
    }
  }
}

export function buildHudSnapshot(state: GameState): HudSnapshot {
  const waveDef = WAVES[Math.min(state.wave - 1, WAVES.length - 1)];
  const activeBoss = state.enemies.find((e) => e.isBoss && !e.isWild && !e.dying) ?? null;

  let nearbyNpcId: HudSnapshot['nearbyNpcId'] = null;
  let bestNpcD = 135;
  for (const npc of state.npcs) {
    const d = dist(state.hero.x, state.hero.y, npc.x, npc.y);
    if (d < bestNpcD) {
      bestNpcD = d;
      nearbyNpcId = npc.id;
    }
  }

  return {
    difficulty: state.difficulty,
    wave: state.wave,
    totalWaves: state.totalWaves,
    waveName: waveDef?.name ?? '',
    waveState: state.waveState,
    waveTimer: state.waveTimer,
    openingAvailable: isOpeningAvailable(state),
    openingTowerReady: isOpeningTowerReady(state),
    openingChoice: state.opening?.choice ?? null,
    openingTowerKills: state.opening?.towerKills.length ?? 0,
    openingFeedback: getOpeningFeedback(state),
    timeScale: state.timeScale,
    elapsed: state.elapsed,
    gold: Math.round(state.gold),
    wood: Math.round(state.wood),
    elixir: normalizeElixir(state.elixir),
    maxElixir: state.maxElixir,
    mandateHand: [...state.mandateHand] as [MandateCardId, MandateCardId, MandateCardId],
    mandateChoice: state.mandateChoice,
    mandateVersion: state.mandateVersion,
    mandateCds: { ...state.mandateCds },
    mandateLevel: state.mandateLevel,
    kills: state.kills,
    comboCount: state.comboCount,
    assassinAlert: state.assassinAlertTimer > 0,
    kongming: {
      hp: Math.round(state.kongming.hp),
      maxHp: Math.round(state.kongming.maxHp),
      shield: Math.round(state.kongming.shield),
      armor: Math.round(state.kongming.armor),
      fortifyLevel: state.kongming.fortifyLevel,
      invulnTimer: state.kongming.invulnTimer,
      hurtAlert: state.kongming.hurtAlertTimer > 0,
      guanluBlessed: state.kongming.guanluBlessed,
    },
    hero: {
      id: state.hero.id,
      name: state.hero.name,
      title: state.hero.title,
      level: state.hero.level,
      xp: Math.round(state.hero.xp),
      xpToNext: Math.round(state.hero.xpToNext),
      hp: Math.round(state.hero.hp),
      maxHp: Math.round(state.hero.derived.maxHp),
      mp: Math.round(state.hero.mp),
      maxMp: Math.round(state.hero.derived.maxMp),
      atk: Math.round(state.hero.derived.atk),
      armor: Math.round(state.hero.derived.armor),
      str: state.hero.derived.str,
      agi: state.hero.derived.agi,
      int: state.hero.derived.int,
      critChance: Math.round(state.hero.derived.critChance * 100),
      critMult: state.hero.derived.critMult,
      lifesteal: Math.round(state.hero.derived.lifesteal * 100),
      rage: Math.round(state.hero.rage),
      musouTimer: state.hero.musouTimer,
      invulnTimer: state.hero.invulnTimer,
      silenceTimer: state.hero.silenceTimer ?? 0,
      dead: state.hero.dead,
      respawnTimer: state.hero.respawnTimer,
      skillCooldowns: [...state.hero.skillCooldowns] as [number, number, number, number],
      activeBag: state.hero.activeBag,
      bags: [[...state.hero.bags[0]], [...state.hero.bags[1]]],
      consumableCds: { ...state.hero.consumableCds },
      recallCd: state.hero.recallCd,
      spirits: [...state.hero.spirits] as BeastSpiritId[],
      x: state.hero.x,
      y: state.hero.y,
      hasFourBeastsSet: state.hero.derived.hasFourBeastsSet,
      hasDemonGodSet: state.hero.derived.hasDemonGodSet,
      hasExclusive: state.hero.derived.hasExclusive,
    },
    towers: state.towers.map((t) => ({
      id: t.id,
      name: t.name,
      level: t.level,
      maxLevel: t.maxLevel,
      hp: Math.round(t.hp),
      maxHp: Math.round(t.maxHp),
    })),
    quests: { ...state.quests },
    activeBoss: activeBoss
      ? {
          name: activeBoss.name,
          title: activeBoss.isBoss ? (WAVES[state.wave - 1]?.boss?.title ?? '关底主将') : '',
          hp: Math.round(activeBoss.hp),
          maxHp: Math.round(activeBoss.maxHp),
          magicImmune: activeBoss.magicImmune,
          stage: activeBoss.bossCast?.stage ?? 0,
          betweenStages: (activeBoss.bossCast?.gap ?? 0) > 0,
        }
      : null,
    banners: state.banners.map((b) => ({ ...b })),
    nearbyNpcId,
    outcome: state.outcome,
    summary: state.summary ? { ...state.summary } : null,
  };
}
