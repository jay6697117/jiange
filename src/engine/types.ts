import type { OpeningChoice, OpeningFeedback, OpeningOrder } from './opening';

export type GameScreenState = 'title' | 'hero_select' | 'playing' | 'paused' | 'gameover';

export type DifficultyId = 'casual' | 'standard' | 'hell';

export type HeroId = 'guanping' | 'zhaotong' | 'jiangwei' | 'fazheng' | 'zhaoyun';

export type PrimaryAttr = 'str' | 'agi' | 'int';

export type ZoneId = 'jiange' | 'village' | 'beasts' | 'newcity' | 'tombs';

export type DamageType = 'physical' | 'magic' | 'pure';

export type EnemyPolicy =
  | 'shield_front'
  | 'ranged_kiter'
  | 'stealth_assassin'
  | 'cavalry_charger'
  | 'mystic_support'
  | 'boss_epic'
  | 'wild_beast';

export type BeastSpiritId = 'qinglong' | 'baihu' | 'zhuque' | 'xuanwu' | 'qilin';

export type MandateCardId =
  | 'xuanwu_taunt'
  | 'fire_barrels'
  | 'wooden_ox'
  | 'swift_march'
  | 'sky_thunder';

export type ItemCategory = 'weapon' | 'armor' | 'accessory' | 'material' | 'consumable' | 'artifact';

export type ItemTier = 'common' | 'rare' | 'epic' | 'legendary' | 'mythic';

export interface ItemStats {
  atk?: number;
  str?: number;
  agi?: number;
  int?: number;
  armor?: number;
  maxHp?: number;
  maxMp?: number;
  hpRegen?: number;
  attackSpeedPct?: number;
  moveSpeed?: number;
  critChance?: number;
  critMult?: number;
  lifesteal?: number;
  cleavePct?: number;
  armorShred?: number;
  cdrPct?: number;
  globalAllyAtkSpeed?: number;
  globalEnemyArmorReduce?: number;
}

export interface ItemDefinition {
  id: string;
  name: string;
  shortName: string;
  category: ItemCategory;
  tier: ItemTier;
  goldCost?: number;
  woodCost?: number;
  requiresBlackMarket?: boolean;
  heroExclusive?: HeroId;
  stats?: ItemStats;
  description: string;
  iconColor: string;
  iconGlyph: string;
  consumableEffect?:
    | 'heal_hp'
    | 'invuln_hero'
    | 'revive_ankh'
    | 'sun_moon_cleanse'
    | 'kongming_shield'
    | 'tome_str'
    | 'tome_agi'
    | 'tome_int';
  consumableCd?: number;
  setGroup?: 'four_beasts' | 'demon_god';
  spiritGrant?: BeastSpiritId;
}

export interface RecipeDefinition {
  id: string;
  resultItemId: string;
  ingredients: string[];
  goldCost: number;
  woodCost: number;
  heroExclusive?: HeroId;
  minLevel?: number;
  hint: string;
}

export interface SkillDef {
  key: 'Q' | 'W' | 'E' | 'R';
  name: string;
  description: string;
  manaCost: number;
  cooldown: number;
  isPassive?: boolean;
  piercesMagicImmunity?: boolean;
  color: string;
}

export interface HeroDefinition {
  id: HeroId;
  name: string;
  title: string;
  role: string;
  primaryAttr: PrimaryAttr;
  baseHp: number;
  baseMp: number;
  baseAtk: number;
  baseArmor: number;
  baseMoveSpeed: number;
  baseAttackInterval: number;
  attackRange: number;
  baseStr: number;
  baseAgi: number;
  baseInt: number;
  strPerLvl: number;
  agiPerLvl: number;
  intPerLvl: number;
  colorPrimary: string;
  colorSecondary: string;
  weaponType: 'guandao' | 'spear' | 'halberd' | 'talisman' | 'dragonspear';
  portraitAsset: string;
  exclusiveItemId: string;
  hidden?: boolean;
  skills: [SkillDef, SkillDef, SkillDef, SkillDef];
}

export interface MandateCardDef {
  id: MandateCardId;
  name: string;
  cost: number;
  key: 'Z' | 'X' | 'C';
  shortEffect: string;
  color: string;
  cooldown: number;
}

export interface WaveDefinition {
  wave: number;
  name: string;
  subtitle: string;
  count: number;
  creepHp: number;
  creepAtk: number;
  hellCreeps?: { hp?: number; atk: number };
  standardCreeps?: { hp?: number; atk: number };
  creepArmor: number;
  creepSpeed: number;
  assassinCount: number;
  rangedRatio: number;
  cavalryRatio: number;
  mysticRatio: number;
  rewardGold: number;
  rewardWood: number;
  boss?: {
    id: string;
    name: string;
    title: string;
    hp: number;
    atk: number;
    armor: number;
    speed: number;
    magicImmune: boolean;
    color: string;
    dropItemId?: string;
    skillInterval: number;
    skillType: 'whirlwind' | 'thunder_storm' | 'poison_nova' | 'iron_charge' | 'meteor_silence' | 'bahuang_cataclysm';
  };
}

export interface WildCampDef {
  id: string;
  zone: ZoneId;
  name: string;
  title: string;
  x: number;
  y: number;
  hp: number;
  atk: number;
  armor: number;
  speed: number;
  radius: number;
  color: string;
  accentColor: string;
  respawnTime: number;
  goldBounty: number;
  woodBounty: number;
  xpBounty: number;
  dropItemId: string;
  dropChance: number;
  isBoss: boolean;
  magicImmune?: boolean;
  spiritId?: BeastSpiritId;
  suggestedLevel: number;
  telegraphType?: 'pounce' | 'spikes' | 'chain_lightning' | 'fire_ring' | 'quake' | 'mirror_slash' | 'tomb_cleave';
}

export interface NpcEntity {
  id: 'village_chief' | 'hunter' | 'mengda' | 'guanlu' | 'blacksmith' | 'mirror_altar';
  name: string;
  title: string;
  zone: ZoneId;
  x: number;
  y: number;
  color: string;
}

export interface TowerEntity {
  id: string;
  name: string;
  x: number;
  y: number;
  level: number;
  maxLevel: number;
  hp: number;
  maxHp: number;
  atk: number;
  range: number;
  attackCooldown: number;
  attackTimer: number;
  kind: 'arrow' | 'bagua';
}

export interface Teammate {
  heroId: HeroId;
  role: 'guard' | 'vanguard' | 'support';
  respawnTimer: number;
  kills: number;
  damage: number;
  skillCd: number;
  status: string;
}

export interface AllySummon {
  id: string;
  kind: 'illusion' | 'xuanwu_card' | 'qilin_summon' | 'teammate';
  teammate?: Teammate;
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  atk: number;
  armor: number;
  range: number;
  speed: number;
  attackTimer: number;
  ttl: number;
  maxTtl: number;
  tauntRadius: number;
  reflectPct: number;
  magicImmune: boolean;
  color: string;
  accentColor: string;
  facing: number;
  walkPhase: number;
  hitFlash: number;
  attackAnim: number;
}

export interface BossCast {
  stage: 1 | 2 | 3;
  gap: number;
  poisonElapsed: number;
  targetId?: string;
  baseDamage: number;
  heroDamage?: number;
  kongmingDamage: number;
  reflection: number;
  allyDamage: number;
}

export interface EnemyEntity {
  spawnedAt?: number;
  id: string;
  templateId: string;
  name: string;
  policy: EnemyPolicy;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  atk: number;
  baseArmor: number;
  armorShred: number;
  speed: number;
  range: number;
  attackInterval: number;
  attackTimer: number;
  goldBounty: number;
  woodBounty: number;
  xpBounty: number;
  color: string;
  accentColor: string;
  isBoss: boolean;
  isWild: boolean;
  wildCampId?: string;
  magicImmune: boolean;
  dropItemId?: string;
  dropChance?: number;
  spiritId?: BeastSpiritId;
  waypointIdx: number;
  isStealthLane?: boolean;
  facing: number;
  walkPhase: number;
  hitFlash: number;
  attackAnim: number;
  impactPose?: ImpactPose;
  slowTimer: number;
  burnTimer: number;
  burnDps: number;
  silenceTimer: number;
  stunTimer: number;
  tauntTargetId?: string;
  mysticHealing?: {
    received: number;
    cap: number | null;
    firstLink: { sourceId: string; x: number; y: number; expiresAt: number };
  };
  // Telegraphing for heavy / boss attacks
  skillTimer: number;
  skillInterval: number;
  skillType?: string;
  telegraphTimer: number;
  telegraphMax: number;
  telegraphX: number;
  telegraphY: number;
  telegraphRadius: number;
  telegraphKind?: 'circle' | 'line' | 'capsule' | 'ring';
  telegraphStart?: { x: number; y: number };
  telegraphInnerRadius?: number;
  telegraphReaction?: number;
  telegraphNumber?: number;
  castId?: number;
  bossCast?: BossCast;
  phase2Triggered?: boolean;
  // KO animation
  dying: boolean;
  deathTimer: number;
  homeX: number;
  homeY: number;
}

export type DamageImpact = 'normal' | 'heavy' | 'critical';

export interface DamageSource {
  kind: 'hero' | 'tower' | 'ongoing' | 'reflect' | 'ally' | 'teammate' | 'defense' | 'card' | 'item' | 'unattributed';
  id: string;
  name: string;
}

export interface DamageAction {
  id: number;
  source: DamageSource;
  impact: DamageImpact;
  originX: number;
  originY: number;
}

export interface EnemyDamageEvent {
  id: number;
  actionId: number;
  source: DamageSource;
  targetId: string;
  targetName: string;
  x: number;
  y: number;
  actualDamage: number;
  hpBefore: number;
  hpAfter: number;
  killed: boolean;
  impact: DamageImpact;
  elapsed: number;
}

export interface ImpactPose {
  ageMs: number;
  holdMs: number;
  startedAtMs: number | null;
  dx: number;
  dy: number;
  time: number;
  animation: {
    facing: number;
    walkPhase: number;
    attackAnim: number;
    vx: number;
    vy: number;
    squashX?: number;
    squashY?: number;
  };
}

export interface CombatFeedback {
  clockMs: number;
  nextActionId: number;
  nextDamageId: number;
  lastNormalSoundMs: number;
  pendingContacts: Map<number, DamageImpact>;
}

export interface ProjectileEntity {
  id: string;
  fromPlayer: boolean;
  source?: EnemyDamageSource;
  damageAction?: DamageAction;
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetX: number;
  targetY: number;
  speed: number;
  damage: number;
  damageType: DamageType;
  piercesMagicImmunity: boolean;
  radius: number;
  aoeRadius: number;
  color: string;
  kind: 'arrow' | 'frost_wave' | 'boulder' | 'lightning' | 'fire_orb' | 'bagua_bolt';
  ttl: number;
  hitIds: string[];
  slowDuration?: number;
  armorShred?: number;
}

export interface GroundHazard {
  id: string;
  fromPlayer: boolean;
  kind: 'fire_oil' | 'bagua_field' | 'poison_pool' | 'thunder_strike' | 'slash_ring';
  damageAction?: DamageAction;
  x: number;
  y: number;
  radius: number;
  ttl: number;
  maxTtl: number;
  dps: number;
  tickTimer: number;
  color: string;
  piercesMagicImmunity?: boolean;
  slowPct?: number;
}

export interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  gravity: number;
  shape: 'circle' | 'spark' | 'ring' | 'slash';
  dangerImpact?: { skillType?: string; zone: import('./telegraph').DangerZone };
  angle: number;
}

export interface FloatingText {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  scale: number;
  life: number;
  maxLife: number;
  isCrit: boolean;
}

export interface DerivedHeroStats {
  maxHp: number;
  maxMp: number;
  hpRegen: number;
  mpRegen: number;
  atk: number;
  armor: number;
  moveSpeed: number;
  attackInterval: number;
  critChance: number;
  critMult: number;
  lifesteal: number;
  cleavePct: number;
  armorShred: number;
  cdrPct: number;
  skillAmp: number;
  str: number;
  agi: number;
  int: number;
  hasFourBeastsSet: boolean;
  hasDemonGodSet: boolean;
  hasExclusive: boolean;
  hasKunlunMirror: boolean;
  hasHaotianTower: boolean;
}

export interface HeroEntity {
  id: HeroId;
  name: string;
  title: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetX: number | null;
  targetY: number | null;
  attackTargetId: string | null;
  facing: number;
  level: number;
  xp: number;
  xpToNext: number;
  hp: number;
  mp: number;
  bonusStr: number;
  bonusAgi: number;
  bonusInt: number;
  derived: DerivedHeroStats;
  skillCooldowns: [number, number, number, number];
  attackTimer: number;
  attackAnim: number;
  impactPose?: ImpactPose;
  walkPhase: number;
  squashX: number;
  squashY: number;
  hitFlash: number;
  invulnTimer: number;
  silenceTimer?: number;
  hasteTimer: number;
  whirlwindTimer: number;
  whirlwindAction?: DamageAction;
  rage: number; // 0..100 for 横扫八荒无双槽
  musouTimer: number;
  dead: boolean;
  respawnTimer: number;
  activeBag: 0 | 1;
  bagSwapLock: number; // 0.3s anti-exploit lock
  bags: [(string | null)[], (string | null)[]];
  consumableCds: Record<string, number>;
  recallCd: number;
  spirits: BeastSpiritId[];
  spiritAttackTimer: number;
  jiangweiPassiveStacks: number;
  zhaoyunKillStacks: number;
  fazhengStealAtk: number;
  fazhengStealTimer: number;
  fazhengReversalCd: number;
  dashingTimer: number;
  dashVx: number;
  dashVy: number;
}

export interface KongmingEntity {
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  shield: number;
  qilinGuard: { remaining: number; expiresAt: number } | null;
  armor: number;
  level: number;
  fortifyLevel: number;
  invulnTimer: number;
  hitFlash: number;
  attackTimer: number;
  reflectPct: number;
  guanluBlessed: boolean;
  hurtAlertTimer: number;
}

export interface EnemyDamageSource {
  id: string;
  name: string;
}

export interface KongmingDamageTotal {
  source: EnemyDamageSource | null;
  hpDamage: number;
  shieldDamage: number;
}

export interface KongmingDamageEvent extends KongmingDamageTotal {
  elapsed: number;
}

export interface QuestProgress {
  quizAnswered: number;
  quizCorrect: number;
  quizMax: number;
  peltsTurnedIn: number;
  baihuSlain: boolean;
  xuanwuSlain: boolean;
  qinglongSlain: boolean;
  zhuqueSlain: boolean;
  qilinSlain: boolean;
  turtleEyeDone: boolean; // unlocks Black Market
  letter: 'missing' | 'carried' | 'delivered';
  quizOrder: number[];
  quizBandsAnswered: number[];
  newCityOpened: boolean;
  newCityLevel: number;
  guanluFourBeastsDone: boolean;
  guanluDemonGodDone: boolean;
  mirrorSlain: boolean;
  feiSlain: boolean;
  baSlain: boolean;
  waveSkipUsed: boolean;
  pendingSkip: number | null;
}

export interface BannerEvent {
  id: number;
  title: string;
  subtitle: string;
  tone: 'gold' | 'crimson' | 'jade' | 'purple';
  ttl: number;
}

export interface SoundEvent {
  type:
    | 'swing'
    | 'death'
    | 'contact'
    | 'contact_heavy'
    | 'warning'
    | 'danger_impact'
    | 'skill'
    | 'ultimate'
    | 'forge'
    | 'card'
    | 'gold'
    | 'alarm'
    | 'warning'
    | 'danger_impact'
    | 'boss'
    | 'heal'
    | 'bag_swap'
    | 'victory'
    | 'defeat'
    | 'level_up';
  weight?: number;
  actionId?: number;
}

export interface RunSummarySnapshot {
  outcome: 'victory' | 'defeat';
  heroId: HeroId;
  heroName: string;
  difficulty: DifficultyId;
  waveReached: number;
  totalWaves: number;
  kills: number;
  bossesSlain: number;
  elapsedSeconds: number;
  kongmingHpPct: number;
  kongmingTopDamageSource: KongmingDamageTotal | null;
  score: number;
  artifactsForged: number;
  beastsTamed: number;
}

export interface InputState {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  direction?: { x: number; y: number };
  mouseWorldX: number;
  mouseWorldY: number;
}

export interface ThunderInterrupt {
  castId: number;
  enemyId: string;
  targetName: string;
  actionId: number;
  killed: boolean;
  elapsed: number;
}

export interface GameState {
  seed: number;
  rngState: number;
  effects: { rngState: number };
  difficulty: DifficultyId;
  elapsed: number;
  timeScale: 1 | 1.5 | 2;
  hitstop: number;
  cameraX: number;
  cameraY: number;
  cameraTrauma: number;
  wave: number;
  totalWaves: number;
  waveState: 'countdown' | 'spawning' | 'fighting' | 'cleared';
  waveTimer: number;
  opening: OpeningOrder | null;
  openingFeedback: OpeningFeedback | null;
  spawnQueue: { delay: number; kind: string; isStealth?: boolean; isBoss?: boolean }[];
  gold: number;
  wood: number;
  elixir: number;
  maxElixir: number;
  mandateDeck: MandateCardId[];
  mandateHand: [MandateCardId, MandateCardId, MandateCardId];
  mandateVersion: number;
  mandateChoice: 0 | 1;
  mandateCds: Record<MandateCardId, number>;
  mandateLevel: number;
  nextCastId: number;
  thunderInterrupts: ThunderInterrupt[];
  kills: number;
  bossesSlain: number;
  artifactsForged: number;
  forgedItemIds: string[];
  comboCount: number;
  comboTimer: number;
  hero: HeroEntity;
  kongming: KongmingEntity;
  kongmingDamageHistory: KongmingDamageEvent[];
  towers: TowerEntity[];
  allies: AllySummon[];
  enemies: EnemyEntity[];
  projectiles: ProjectileEntity[];
  hazards: GroundHazard[];
  npcs: NpcEntity[];
  npcSession: { id: number; npcId: NpcEntity['id']; x: number; y: number } | null;
  nextNpcSessionId: number;
  wildRespawns: Record<string, number>;
  quests: QuestProgress;
  banners: BannerEvent[];
  nextBannerId: number;
  nextEntityId: number;
  assassinAlertTimer: number;
  assassinLastPos: { x: number; y: number } | null;
  particles: Particle[];
  particleCursor: number;
  floatingTexts: FloatingText[];
  floatingTextCursor: number;
  soundQueue: SoundEvent[];
  lastTelegraphHits: {
    sourceId: string; castId?: number; stage: number; targetId: string;
    hpDamage: number; shieldDamage: number; elapsed: number;
  }[];
  combatFeedback: CombatFeedback;
  enemyDamageEvents: EnemyDamageEvent[];
  outcome: 'playing' | 'victory' | 'defeat';
  summary: RunSummarySnapshot | null;
}

export interface HudSnapshot {
  difficulty: DifficultyId;
  wave: number;
  totalWaves: number;
  waveName: string;
  waveState: GameState['waveState'];
  waveTimer: number;
  openingAvailable: boolean;
  openingTowerReady: boolean;
  openingChoice: OpeningChoice | null;
  openingTowerKills: number;
  openingFeedback: OpeningFeedback | null;
  timeScale: 1 | 1.5 | 2;
  elapsed: number;
  gold: number;
  wood: number;
  elixir: number;
  maxElixir: number;
  mandateHand: [MandateCardId, MandateCardId, MandateCardId];
  mandateVersion: number;
  mandateChoice: 0 | 1;
  mandateCds: Record<MandateCardId, number>;
  mandateLevel: number;
  kills: number;
  comboCount: number;
  assassinAlert: boolean;
  kongming: {
    hp: number;
    maxHp: number;
    shield: number;
    armor: number;
    fortifyLevel: number;
    invulnTimer: number;
    hurtAlert: boolean;
    guanluBlessed: boolean;
  };
  hero: {
    id: HeroId;
    name: string;
    title: string;
    level: number;
    xp: number;
    xpToNext: number;
    hp: number;
    maxHp: number;
    mp: number;
    maxMp: number;
    atk: number;
    armor: number;
    str: number;
    agi: number;
    int: number;
    critChance: number;
    critMult: number;
    lifesteal: number;
    rage: number;
    musouTimer: number;
    invulnTimer: number;
    silenceTimer: number;
    dead: boolean;
    respawnTimer: number;
    skillCooldowns: [number, number, number, number];
    activeBag: 0 | 1;
    bags: [(string | null)[], (string | null)[]];
    consumableCds: Record<string, number>;
    recallCd: number;
    spirits: BeastSpiritId[];
    x: number;
    y: number;
    hasFourBeastsSet: boolean;
    hasDemonGodSet: boolean;
    hasExclusive: boolean;
  };
  towers: { id: string; name: string; level: number; maxLevel: number; hp: number; maxHp: number }[];
  quests: QuestProgress;
  activeBoss: { name: string; title: string; hp: number; maxHp: number; magicImmune: boolean; stage: number; betweenStages: boolean } | null;
  banners: BannerEvent[];
  nearbyNpcId: NpcEntity['id'] | null;
  outcome: GameState['outcome'];
  summary: RunSummarySnapshot | null;
}

export interface PersistentCodex {
  unlockedHeroes: HeroId[];
  slainBeasts: string[];
  forgedArtifacts: string[];
  bestWave: number;
  victories: number;
  fastestVictorySec: number | null;
  clearedDifficulties: DifficultyId[];
  bestScore: number;
}
