import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateFinalDamage, computeArmorMultiplier } from './math';
import {
  addItemToBags,
  answerVillageQuiz,
  buyShopItem,
  castHeroSkill,
  castMandateCard,
  countItemInBags,
  createGameState,
  deliverMengdaLetter,
  forgeRecipe,
  interactGuanlu,
  stepSimulation,
  swapBags,
  triggerTurtleEye,
  useConsumableItem,
  warpToZone,
} from './simulation';
import { InputState } from './types';

const IDLE_INPUT: InputState = {
  up: false,
  down: false,
  left: false,
  right: false,
  mouseWorldX: 1200,
  mouseWorldY: 1000,
};

test('WC3 armor curve: positive reduction and negative armor shred amplification', () => {
  assert.equal(Number(computeArmorMultiplier(0).toFixed(3)), 1);
  // 10 armor -> 1 / 1.6 = 0.625
  assert.equal(Number(computeArmorMultiplier(10).toFixed(3)), 0.625);
  // Negative armor increases damage above 1.0, capped at 1.71
  const neg10 = computeArmorMultiplier(-10);
  assert.ok(neg10 > 1.4 && neg10 < 1.5, `Expected neg10 around 1.46, got ${neg10}`);
  assert.equal(computeArmorMultiplier(-80), 1.71);
});

test('magic immunity blocks standard magic but pure/piercing damage goes through', () => {
  const blocked = calculateFinalDamage({
    rawDamage: 500,
    damageType: 'magic',
    targetArmor: 10,
    targetMagicImmune: true,
    piercesMagicImmunity: false,
  });
  assert.equal(blocked.blockedByImmunity, true);
  assert.equal(blocked.damage, 0);

  const pierced = calculateFinalDamage({
    rawDamage: 500,
    damageType: 'pure',
    targetArmor: 30,
    targetMagicImmune: true,
    piercesMagicImmunity: true,
  });
  assert.equal(pierced.blockedByImmunity, false);
  assert.equal(pierced.damage, 500);
});

test('dual-bag swap recalculates stats from active bag only and enforces 0.3s lock', () => {
  const state = createGameState({ heroId: 'guanping', difficulty: 'standard', seed: 42 });
  const mainAtk = state.hero.derived.atk;
  // Swap to sub-bag (which only holds consumables, no steel_blade)
  assert.equal(swapBags(state), true);
  assert.equal(state.hero.activeBag, 1);
  assert.ok(state.hero.derived.atk < mainAtk, 'Sub-bag without steel_blade must lower ATK');
  // Immediate second swap blocked by 0.3s anti-exploit lock
  assert.equal(swapBags(state), false);
  // Advance 0.35s -> swap allowed again
  stepSimulation(state, IDLE_INPUT, 0.05);
  for (let i = 0; i < 7; i++) stepSimulation(state, IDLE_INPUT, 0.05);
  assert.equal(swapBags(state), true);
  assert.equal(state.hero.derived.atk, mainAtk);
});

test('forging tree consumes ingredients and produces Qinggang Sword and Demon God Set', () => {
  const state = createGameState({ heroId: 'zhaotong', difficulty: 'standard', seed: 7 });
  state.gold = 20000;
  state.wood = 200;

  // Buy second steel blade and forge armor_piercer
  assert.equal(buyShopItem(state, 'steel_blade').ok, true);
  assert.equal(forgeRecipe(state, 'rec_armor_piercer').ok, true);
  assert.equal(countItemInBags(state, 'armor_piercer'), 1);

  // Add baihu_helm + butian_stone -> forge Qinggang Sword
  addItemToBags(state, 'baihu_helm');
  addItemToBags(state, 'butian_stone');
  assert.equal(forgeRecipe(state, 'rec_qinggang').ok, true);
  assert.equal(countItemInBags(state, 'qinggang_sword'), 1);

  // Forge Demon God Set & verify Guanlu blessing Kongming
  addItemToBags(state, 'xuanwu_armor');
  addItemToBags(state, 'qilin_heart');
  addItemToBags(state, 'butian_stone');
  assert.equal(forgeRecipe(state, 'rec_demon_god').ok, true);
  assert.equal(state.hero.derived.hasDemonGodSet, true);
  const hpBefore = state.kongming.maxHp;
  const bless = interactGuanlu(state, 'demon_god');
  assert.equal(bless.ok, true);
  assert.ok(state.kongming.maxHp > hpBefore * 2, 'Guanlu must massively fortify Kongming');
});

test('quests: village quiz, turtle eye black market unlock, and Mengda new city', () => {
  const state = createGameState({ heroId: 'jiangwei', difficulty: 'standard', seed: 99 });
  const g0 = state.gold;
  const q1 = answerVillageQuiz(state, 0, 0); // correct
  assert.equal(q1.ok, true);
  assert.equal(q1.correct, true);
  assert.equal(state.gold, g0 + 1000);

  // Black market blocked before Turtle Eye
  state.gold = 5000;
  state.wood = 50;
  assert.equal(buyShopItem(state, 'revive_ankh').ok, false);

  // Complete Turtle Eye
  state.quests.baihuSlain = true;
  state.quests.xuanwuSlain = true;
  addItemToBags(state, 'xuanwu_armor');
  assert.equal(triggerTurtleEye(state).ok, true);
  assert.equal(state.quests.turtleEyeDone, true);
  assert.equal(buyShopItem(state, 'revive_ankh').ok, true);

  // Mengda New City delivery
  addItemToBags(state, 'yadan_letter');
  const deliver = deliverMengdaLetter(state);
  assert.equal(deliver.ok, true);
  assert.equal(state.quests.newCityOpened, true);
});

test('Clash Mandate cards, hero skills, consumables, and warping mutate state cleanly', () => {
  const state = createGameState({ heroId: 'fazheng', difficulty: 'standard', seed: 123 });
  state.elixir = 10;
  const cardRes = castMandateCard(state, 0); // xuanwu_taunt
  assert.equal(cardRes.ok, true);
  assert.equal(state.allies.some((a) => a.kind === 'xuanwu_card'), true);

  const skillRes = castHeroSkill(state, 1); // W silence field
  assert.equal(skillRes.ok, true);
  assert.ok(state.hero.skillCooldowns[1] > 0);

  const shieldRes = useConsumableItem(state, 'kongming_aegis');
  assert.equal(shieldRes.ok, true);
  assert.ok(state.kongming.invulnTimer >= 4.5);

  assert.equal(warpToZone(state, 'village'), true);
  assert.equal(state.hero.x, 385);
});

test('game survives opening seconds without input and reaches defeat when Kongming falls', () => {
  const state = createGameState({ heroId: 'guanping', difficulty: 'standard', seed: 777 });
  // Simulate 6 seconds idle -> hero & Kongming stay alive cleanly
  for (let i = 0; i < 120; i++) {
    stepSimulation(state, IDLE_INPUT, 0.05);
  }
  assert.equal(state.outcome, 'playing');
  assert.ok(state.kongming.hp > 0);
  assert.ok(state.hero.hp > 0);

  // Defeat reachability check: spawn lethal wave enemy next to Kongming
  state.kongming.hp = 10;
  state.kongming.shield = 0;
  state.kongming.invulnTimer = 0;
  state.enemies.push({
    id: 'test_assassin',
    templateId: 'stealth_assassin',
    name: '测试刺客',
    policy: 'stealth_assassin',
    x: state.kongming.x + 20,
    y: state.kongming.y,
    vx: 0,
    vy: 0,
    radius: 16,
    hp: 9999,
    maxHp: 9999,
    atk: 500,
    baseArmor: 0,
    armorShred: 0,
    speed: 120,
    range: 80,
    attackInterval: 0.2,
    attackTimer: 0.05,
    goldBounty: 10,
    woodBounty: 0,
    xpBounty: 10,
    color: '#5B21B6',
    accentColor: '#C4B5FD',
    isBoss: false,
    isWild: false,
    magicImmune: false,
    waypointIdx: 4,
    facing: 0,
    walkPhase: 0,
    hitFlash: 0,
    attackAnim: 0,
    slowTimer: 0,
    burnTimer: 0,
    burnDps: 0,
    silenceTimer: 0,
    stunTimer: 0,
    skillTimer: 99,
    skillInterval: 99,
    telegraphTimer: 0,
    telegraphMax: 0.5,
    telegraphX: 0,
    telegraphY: 0,
    telegraphRadius: 50,
    dying: false,
    deathTimer: 0,
    homeX: 0,
    homeY: 0,
  });

  for (let i = 0; i < 10; i++) {
    stepSimulation(state, IDLE_INPUT, 0.05);
  }
  assert.equal(state.outcome, 'defeat');
  assert.ok(state.summary !== null);
  assert.equal(state.summary?.outcome, 'defeat');
});
