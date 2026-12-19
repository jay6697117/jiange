import assert from 'node:assert/strict';
import test from 'node:test';
import { addItemToBags, applyDamageToEnemy, castMandateCard, createGameState, stepSimulation } from './simulation';
import { EnemyEntity, GameState, InputState, ProjectileEntity } from './types';

const STEP = 1 / 60;
const INPUT: InputState = { up: false, down: false, left: false, right: false, mouseWorldX: 1200, mouseWorldY: 700 };

function createBattle(): GameState {
  const state = createGameState({ heroId: 'fazheng', difficulty: 'hell', seed: 1, bonusGift: false });
  state.wave = 15;
  state.waveState = 'fighting';
  state.waveTimer = 99;
  state.enemies = [];
  state.allies = [];
  state.towers = [];
  Object.assign(state.hero, { x: 1200, y: 1210, hp: 1029, attackTimer: 30 });
  Object.assign(state.kongming, { x: 1200, y: 1360, hp: 8500, shield: 0, attackTimer: 99 });
  return state;
}

function warning(overrides: Partial<EnemyEntity> = {}): EnemyEntity {
  return {
    id: 'boss_1069',
    templateId: 'boss_simayi',
    name: '司马懿',
    policy: 'boss_epic',
    x: 1200,
    y: 1031.6,
    vx: 0,
    vy: 0,
    radius: 34,
    hp: 209250,
    maxHp: 209250,
    atk: 588,
    baseArmor: 22,
    armorShred: 0,
    speed: 96,
    range: 100,
    attackInterval: 1.15,
    attackTimer: 0.4,
    goldBounty: 2867,
    woodBounty: 25,
    xpBounty: 3330,
    color: '#581C87',
    accentColor: '#FDE047',
    isBoss: true,
    isWild: false,
    magicImmune: true,
    waypointIdx: 3,
    facing: Math.PI / 2,
    walkPhase: 0,
    hitFlash: 0,
    attackAnim: 0,
    slowTimer: 0,
    burnTimer: 0,
    burnDps: 0,
    silenceTimer: 0,
    stunTimer: 0,
    skillTimer: 4.4,
    skillInterval: 4.4,
    skillType: 'meteor_silence',
    telegraphTimer: 0.001,
    telegraphMax: 0.72,
    telegraphX: 1200,
    telegraphY: 1210,
    telegraphRadius: 150,
    telegraphKind: 'circle',
    dying: false,
    deathTimer: 0,
    homeX: 1200,
    homeY: 150,
    ...overrides,
  };
}

function cavalry(overrides: Partial<EnemyEntity> = {}): EnemyEntity {
  return warning({
    id: 'mob_1036',
    templateId: 'cavalry_charger',
    name: '西凉铁骑',
    policy: 'cavalry_charger',
    x: 1200,
    y: 1360,
    radius: 20,
    hp: 1,
    maxHp: 16368,
    atk: 543,
    goldBounty: 201,
    woodBounty: 0,
    xpBounty: 408,
    isBoss: false,
    magicImmune: false,
    waypointIdx: 4,
    skillType: 'charge',
    telegraphY: 1360,
    telegraphRadius: 75,
    telegraphKind: 'line',
    ...overrides,
  });
}

function arrow(overrides: Partial<ProjectileEntity> = {}): ProjectileEntity {
  return {
    id: 'test-arrow',
    fromPlayer: false,
    x: 1200,
    y: 1360,
    vx: 0,
    vy: 0,
    targetX: 1200,
    targetY: 1360,
    speed: 370,
    damage: 100,
    damageType: 'physical',
    piercesMagicImmunity: false,
    radius: 10,
    aoeRadius: 0,
    color: '#FFFFFF',
    kind: 'arrow',
    ttl: 1,
    hitIds: [],
    ...overrides,
  };
}

test('both due warnings resolve before Fa Zheng counters, regardless of enemy storage order', () => {
  for (const reversed of [false, true]) {
    const state = createBattle();
    const boss = warning();
    const rider = cavalry({ x: 1450, y: 1100 });
    state.enemies = reversed ? [boss, rider] : [rider, boss];
    const startingGold = state.gold;

    stepSimulation(state, INPUT, STEP);

    assert.equal(state.kongming.hp, 7465);
    assert.equal(state.hero.fazhengReversalCd, 18);
    assert.equal(rider.x, 1200);
    assert.equal(rider.y, 1360);
    assert.ok(rider.dying);
    assert.equal(state.kills, 1);
    assert.equal(state.gold, startingGold + rider.goldBounty);
  }
});

test('a lethal warned batch counts every reflection before archiving defeat', () => {
  for (const reversed of [false, true]) {
    const state = createBattle();
    state.kongming.hp = 900;
    const boss = warning({ hp: 1, phase2Triggered: true });
    const rider = cavalry();
    state.enemies = reversed ? [boss, rider] : [rider, boss];

    stepSimulation(state, INPUT, STEP);

    assert.equal(state.kongming.hp, 0);
    assert.equal(state.outcome, 'defeat');
    assert.equal(state.summary?.kills, 2);
    assert.equal(state.summary?.bossesSlain, 1);
    assert.ok(boss.dying && rider.dying);
    assert.deepEqual(state.summary?.kongmingTopDamageSource, {
      source: { id: boss.id, name: boss.name },
      hpDamage: 538,
      shieldDamage: 0,
    });
  }
});

test('invulnerability blocks warned hits and their reflection', () => {
  const state = createBattle();
  state.hero.invulnTimer = 1;
  state.kongming.invulnTimer = 1;
  const boss = warning();
  state.enemies = [boss];

  stepSimulation(state, INPUT, STEP);

  assert.equal(state.kongming.hp, 8500);
  assert.equal(state.hero.fazhengReversalCd, 0);
  assert.equal(boss.hp, boss.maxHp);
});

test('a warning fully absorbed by shield still reflects pre-armor damage once', () => {
  const state = createBattle();
  state.hero.invulnTimer = 1;
  state.kongming.shield = 600;
  const boss = warning();
  state.enemies = [boss];

  stepSimulation(state, INPUT, STEP);

  assert.equal(state.kongming.shield, 62);
  assert.equal(state.kongming.hp, 8500);
  assert.equal(boss.hp, boss.maxHp - 93);
});

test('Fa Zheng revives after all the warned hits and does not reverse a lethal batch', () => {
  for (const reversed of [false, true]) {
    const state = createBattle();
    assert.ok(addItemToBags(state, 'revive_ankh'));
    const boss = warning();
    const rider = cavalry({ telegraphY: 1210 });
    state.enemies = reversed ? [boss, rider] : [rider, boss];

    stepSimulation(state, INPUT, STEP);

    assert.equal(state.hero.dead, false);
    assert.equal(state.hero.hp, state.hero.derived.maxHp);
    assert.equal(state.hero.fazhengReversalCd, 0);
    assert.equal(state.hero.invulnTimer, 2.4);
    assert.ok(state.hero.consumableCds.revive_ankh > 0);
  }
});

test('reflection rewards cannot revive Fa Zheng after a lethal batch without an ankh', () => {
  const state = createBattle();
  state.hero.hp = 300;
  state.enemies = [warning({ hp: 1, phase2Triggered: true })];
  const initialLevel = state.hero.level;

  stepSimulation(state, INPUT, STEP);

  assert.equal(state.kills, 1);
  assert.ok(state.hero.level > initialLevel);
  assert.equal(state.hero.dead, true);
  assert.equal(state.hero.hp, 0);
});

test('Fa Zheng counters once using the largest hero hit regardless of caster order', () => {
  for (const reversed of [false, true]) {
    const state = createBattle();
    state.hero.hp = 1000;
    state.hero.derived.armor = 0;
    state.kongming.invulnTimer = 1;
    const boss = warning({ id: 'z-boss', atk: 200 });
    const rider = cavalry({ id: 'a-rider', hp: 8000, atk: 150, telegraphY: 1210 });
    state.enemies = reversed ? [boss, rider] : [rider, boss];

    stepSimulation(state, INPUT, STEP);

    const expectedCounter = 450 * 4 + state.hero.derived.int * 10;
    assert.equal(state.hero.fazhengReversalCd, 18);
    assert.equal(boss.maxHp - boss.hp, expectedCounter);
    assert.equal(8000 - rider.hp, expectedCounter);
  }
});

test('a burned-out caster never lands and a stunned warning resumes only after thaw', () => {
  const state = createBattle();
  state.hero.invulnTimer = 1;
  const burned = warning({ hp: 1, burnTimer: 0.5, burnDps: 1000 });
  const frozen = cavalry({ hp: 2000, stunTimer: 1.5 * STEP });
  state.enemies = [burned, frozen];

  stepSimulation(state, INPUT, STEP);

  assert.ok(burned.dying);
  assert.equal(state.kongming.hp, 8500);
  assert.ok(frozen.telegraphTimer > 0);

  state.hitstop = 0;
  stepSimulation(state, INPUT, STEP);
  assert.equal(state.kongming.hp, 8003);
});

test('a projectile can hit the cavalry at its new position in the charge frame', () => {
  const state = createBattle();
  state.hero.invulnTimer = 1;
  state.kongming.invulnTimer = 1;
  const rider = cavalry({ x: 650, y: 900 });
  state.enemies = [rider];
  state.projectiles = [arrow({ fromPlayer: true })];

  stepSimulation(state, INPUT, STEP);

  assert.ok(rider.dying);
  assert.equal(state.kills, 1);
  assert.equal(state.projectiles.length, 0);
});

test('a ranged hit attributes the shield and capped HP damage after the archer dies', () => {
  const state = createBattle();
  state.kongming.hp = 20;
  state.kongming.shield = 30;
  const archer = cavalry({
    id: 'mob-archer',
    name: '魏军弓手',
    x: 1200,
    y: 1310,
    range: 160,
    atk: 100,
    hp: 2000,
    attackTimer: 0,
    telegraphTimer: 0,
  });
  state.enemies = [archer, warning({ id: 'idle', telegraphTimer: 0, stunTimer: 2 })];

  stepSimulation(state, INPUT, STEP);
  assert.equal(state.projectiles.length, 1);
  assert.equal(state.kongming.hp, 20);
  applyDamageToEnemy(state, archer, archer.hp, 'pure', true);
  assert.ok(archer.dying);
  for (let i = 0; i < 4 && state.outcome === 'playing'; i++) stepSimulation(state, INPUT, STEP);

  assert.equal(state.outcome, 'defeat');
  assert.deepEqual(state.summary?.kongmingTopDamageSource, {
    source: { id: archer.id, name: archer.name },
    hpDamage: 20,
    shieldDamage: 30,
  });
});

test('the last ten game seconds exclude old pressure and preserve unknown arrow sources', () => {
  const state = createBattle();
  state.hero.invulnTimer = 20;
  state.enemies = [warning()];
  stepSimulation(state, INPUT, STEP);
  assert.equal(state.kongming.hp, 7962);

  state.enemies = [warning({ id: 'idle', telegraphTimer: 0, stunTimer: 20 })];
  state.timeScale = 2;
  for (let i = 0; i < 105; i++) stepSimulation(state, INPUT, 0.05);
  state.kongming.hp = 20;
  state.projectiles = [arrow()];
  stepSimulation(state, INPUT, STEP);

  assert.equal(state.outcome, 'defeat');
  assert.deepEqual(state.summary?.kongmingTopDamageSource, { source: null, hpDamage: 20, shieldDamage: 0 });
});

test('lethal melee closes this step before another enemy can trigger a counter', () => {
  const s = createBattle();
  Object.assign(s.hero, { y: 1030, hp: 400 });
  s.kongming.hp = 1;
  const initialGold = s.gold;
  const attacker = (id: string, y: number, hp: number) => warning({
    id, y, hp, maxHp: hp, atk: 100, attackTimer: 0, isBoss: false,
    telegraphTimer: 0, skillType: undefined, goldBounty: 555,
  });
  s.enemies = [attacker('late', 1030, 1), attacker('fatal', 1320, 1000)];
  stepSimulation(s, INPUT, STEP);
  assert.equal(s.outcome, 'defeat');
  assert.equal(s.summary!.kills, s.kills);
  assert.equal(s.gold, initialGold);
  assert.equal(s.hero.fazhengReversalCd, 0);
});

test('lightning interrupts exactly the units struck by its blast', () => {
  for (const offset of [230,231,244,245]) {
    const s = createBattle();
    const target = warning({ id: 'near-caster', y: 1360 });
    const caster = warning({ id: 'caster', x: 1200 + offset, y: 1360, atk: 100, attackTimer: 10 });
    s.enemies = [target, caster];
    s.mandateHand[0] = 'sky_thunder';
    s.elixir = 10;
    assert(castMandateCard(s, 0).ok);
    assert.equal(caster.hp < caster.maxHp, offset <= 244);
    assert.equal(caster.telegraphTimer === 0, offset <= 244);
  }
});

test('counter damage and its hit sequence agree after swapping the enemy array', () => {
  function hitOrder(reverse: boolean) {
    const s = createBattle();
    s.hero.hp = 880;
    s.kongming.invulnTimer = 1;
    s.enemies = [warning({id:'z', x:1100, atk:200}), warning({id:'a', x:1300, atk:200})];
    if (reverse) s.enemies.reverse();
    stepSimulation(s, INPUT, STEP);
    assert.equal(s.hero.fazhengReversalCd, 18);
    const strikes = s.floatingTexts.filter(t => t.active && Math.abs(t.x - 1200) > 80);
    assert(strikes.length >= 2);
    return strikes.map(t => [t.text, Math.sign(t.x - 1200)]);
  }
  assert.deepEqual(hitOrder(false), hitOrder(true));
});

test('spawned units are visible to ground damage and arrows even without a distant charge', () => {
  for (const mode of ['oil','arrow']) for (const delay of [0, 0.001, 0.035]) {
    const s = createGameState({ heroId:'guanping',difficulty:'standard',seed:1 });
    s.wave = 2;
    s.waveState = 'spawning';
    s.spawnQueue = [{kind:'ranged_kiter',delay:0}];
    s.enemies = delay ? [cavalry({x:1200,y:750,telegraphY:750,telegraphTimer:delay})] : [];
    if (mode === 'oil') s.hazards.push({ id:'test-oil', kind:'fire_oil', fromPlayer:true, x:1200, y:150, radius:175, ttl:3, maxTtl:3, dps:430, tickTimer:0.001, color:'#FFF', slowPct:0.5 });
    else s.projectiles.push(arrow({ x:1165, y:150, fromPlayer:true, damage:1e5, damageType:'pure' }));
    stepSimulation(s,INPUT,STEP);
    const mob = s.enemies.find(e => e.policy === 'ranged_kiter')!;
    if (mode === 'oil') assert.deepEqual([mob.hp, mob.slowTimer], [66,0.75]);
    else {
      assert.equal(mob.dying,true);
      if (!delay) assert.equal(s.wave,3);
    }
  }
});

test('warned strike remains committed when counter or reflection kills its caster', () => {
  for (const counter of [true, false]) for (const reverse of [true,false]) {
    const s = createBattle();
    s.hero.hp = counter ? 400 : s.hero.derived.maxHp;
    s.hero.invulnTimer = counter ? 0 : 1;
    s.kongming.shield = 600;
    assert(castMandateCard(s, 0).ok);
    Object.assign(s.allies[0],{hp:1000,maxHp:1000,attackTimer:20});
    const primary = warning({id:'a',atk:100,hp:1,maxHp:1,phase2Triggered:true});
    const remote = warning({id:'b',x:260,y:150,telegraphX:260,telegraphY:150});
    s.enemies = reverse ? [primary,remote] : [remote,primary];
    stepSimulation(s,INPUT,STEP);
    assert.equal(s.kongming.shield,508);
    assert.equal(s.allies[0].hp,831);
    assert.equal(s.kills,1);
    assert.equal(s.hero.fazhengReversalCd,counter ? 18 : 0);
  }
});

test('oil on the gate kills the final casual archer and settles its wave in the spawning step', () => {
  const s = createGameState({heroId:'guanping',difficulty:'casual',seed:1});
  s.wave=2;
  s.waveState='spawning';
  s.spawnQueue=[{kind:'ranged_kiter',delay:0}];
  s.hazards.push({ id:'oil', kind:'fire_oil', fromPlayer:true, x:1200, y:150, radius:175, ttl:1, maxTtl:1, dps:430, tickTimer:0.001, color:'#FFF', slowPct:0.38 });
  const before=s.gold;
  stepSimulation(s, INPUT, STEP);
  assert.deepEqual([s.wave,s.kills,s.gold-before],[3,1,748]);
});
