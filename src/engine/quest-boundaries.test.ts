import assert from 'node:assert/strict';
import test from 'node:test';
import { ITEMS, QUIZ_QUESTIONS, WAVES } from './data';
import {
  answerVillageQuiz, applyDamageToEnemy, buyShopItem, countItemInBags, createGameState, currentVillageQuestion,
  deliverMengdaLetter, forgeRecipe, recalcHeroStats, swapBags, fortifyKongming, interactGuanlu, openNpcSession, stepSimulation,
  triggerTurtleEye, turnInHunterPelts, useConsumableItem,
} from './simulation';
import type { GameState, NpcEntity } from './types';

const game = (seed = 12) => createGameState({ heroId: 'jiangwei', difficulty: 'standard', seed });
const idle = { up: false, down: false, left: false, right: false, mouseWorldX: 0, mouseWorldY: 0 };

function visit(s: GameState, id: NpcEntity['id'], offset = 0) {
  const npc = s.npcs.find(n => n.id === id)!;
  s.hero.x = npc.x + offset;
  s.hero.y = npc.y;
  return openNpcSession(s, id);
}

test('all question bands close stale sessions and pay only once, including skipped waves', () => {
  assert.deepEqual(QUIZ_QUESTIONS.map(q => q.options[q.correctIdx]), [
    '诸葛亮（孔明）', '白虎与玄武', '孟达', '兵书二十四篇', '昆仑镜', '直接用无敌衣与大还丹，无须切包',
  ]);
  const seen = new Set<number>();
  for (let seed = 1; seed <= 30; seed++) {
    for (const correct of [true, false]) {
      const s = game(seed);
      const start = s.gold;
      let rewards = 0;
      for (const wave of [3, 6, 9]) {
        s.wave = wave;
        const id = visit(s, 'village_chief')!;
        const q = currentVillageQuestion(s)!;
        const question = QUIZ_QUESTIONS[q];
        const choice = (question.correctIdx + Number(!correct)) % 3;
        const result = answerVillageQuiz(s, q, choice, id);
        assert.equal(result.ok, true);
        assert.equal(result.correct, correct);
        if (!correct) assert(result.message.includes(question.tip));
        seen.add(q);
        assert.equal(answerVillageQuiz(s, q, choice, id).ok, false);
        if (wave === 9) break;
        s.waveState = 'fighting';
        const skip = wave === 6;
        if (skip) s.quests.pendingSkip = 7;
        stepSimulation(s, idle, 1 / 60);
        assert.equal(s.wave, wave + 1 + Number(skip));
        assert.equal(s.npcSession, null);
        assert.equal(answerVillageQuiz(s, currentVillageQuestion(s)!, 0, id).ok, false);
        rewards += WAVES[wave - 1].rewardGold + (skip ? WAVES[wave].rewardGold : 0);
      }
      assert.equal(new Set(s.quests.quizOrder).size, s.quests.quizOrder.length);
      assert.equal(s.gold - start - rewards, correct ? 1200 : 0);
      assert.equal(s.kongming.maxHp, 8500);
      assert.equal(s.kongming.armor, 12);
    }
  }
  assert.equal(seen.size, 6);
});

test('NPC transactions need a live nearby hero and an active run', () => {
  for (const offset of [134, 135, 180, 219]) {
    const s = game();
    for (const n of s.npcs) assert.equal(visit(s, n.id, offset) !== null, offset < 135);
  }
  for (const cancel of ['move', 'dead', 'lost', 'ended']) {
    const s = game();
    const id = visit(s, 'mengda')!;
    s.quests.letter = 'carried';
    if (cancel === 'move') s.hero.y += 1;
    if (cancel === 'dead') s.hero.dead = true;
    if (cancel === 'lost') s.kongming.hp = 0;
    if (cancel === 'ended') s.outcome = 'victory';
    assert.equal(deliverMengdaLetter(s, id).ok, false);
    assert.equal(s.quests.letter, 'carried');
    assert.equal(s.npcSession, null);
  }
});

test('letter never sells, two pelts split overflow and regular loot still sells for 600', () => {
  assert.match(ITEMS.beast_pelt.description, /350 金.*3 木.*175 金/);
  assert.match(ITEMS.xuanwu_armor.description, /击败白虎和玄武/);
  for (const used of [0, 11, 12]) {
    const s = game();
    s.hero.bags.forEach((bag, i) => bag.fill(null).fill('steel_blade', 0, Math.max(0, used - 6 * i)));
    const g = s.gold, w = s.wood;
    for (const item of ['beast_pelt','yadan_letter','kunlun_mirror']) assert.equal(buyShopItem(s, item).ok, false);
    for (const [i, item] of ['yadan_letter','beast_pelt','beast_pelt','steel_blade'].entries()) {
      const e = s.enemies[i];
      Object.assign(e, { dropItemId: item, dropChance: 1, goldBounty: 0, woodBounty: 0, xpBounty: 0, wildCampId: undefined });
      applyDamageToEnemy(s, e, 1e8, 'pure', true);
      applyDamageToEnemy(s, e, 1e8, 'pure', true);
    }
    const kept = Math.min(2, 12 - used);
    assert.equal(s.quests.letter, 'carried');
    assert.equal(countItemInBags(s, 'beast_pelt'), kept);
    assert.equal(countItemInBags(s, 'yadan_letter'), 0);
    assert.equal(s.gold, g + (2 - kept) * 175 + (used ? 600 : 0));
    const hunter = visit(s, 'hunter')!;
    assert.equal(turnInHunterPelts(s, hunter).ok, !!kept);
    assert.equal(turnInHunterPelts(s, hunter).ok, false);
    assert.equal(s.gold, g + (2 - kept) * 175 + (used ? 600 : 0) + 350 * kept);
    assert.equal(s.wood, w + 3 * kept);
  }
});

test('both kills unlock the market independently of armor and reward only once', () => {
  for (let mask = 0; mask < 8; mask++) {
    const s = game();
    s.quests.baihuSlain = !!(mask & 1);
    s.quests.xuanwuSlain = !!(mask & 2);
    if (mask & 4) s.hero.bags[1][3] = 'xuanwu_armor';
    const id = visit(s, 'village_chief')!;
    const g = s.gold;
    assert.equal(triggerTurtleEye(s, id).ok, (mask & 3) === 3);
    assert.equal(triggerTurtleEye(s, id).ok, false);
    assert.equal(s.gold - g, (mask & 3) === 3 ? 1200 : 0);
  }
});

test('all 12 quick item combinations work across both bags', () => {
  for (const active of [0,1] as const) for (const holding of [0,1]) {
    for (const item of ['hp_elixir','invuln_cloak','kongming_aegis']) {
      const s = game();
      s.hero.bags.forEach(b => b.fill(null));
      s.hero.activeBag = active;
      s.hero.bags[holding][5] = item;
      assert.equal(useConsumableItem(s, item).ok, true);
      assert.equal(s.hero.activeBag, active);
      assert.equal(useConsumableItem(s, item).ok, false);
    }
  }
});

test('three fortifications and blessing charge once and honor order in all modes', () => {
  for (const difficulty of ['casual','standard','hell'] as const) for (const first of [true,false]) {
    const s = createGameState({ difficulty, heroId:'jiangwei', seed: 6 });
    const id = visit(s, 'guanlu')!;
    s.hero.bags[0].splice(2, 3, 'xuanwu_armor', 'qilin_heart', 'butian_stone');
    s.gold = 6600;
    s.wood = 90;
    recalcHeroStats(s);
    assert(forgeRecipe(s, 'rec_demon_god').ok);
    assert.deepEqual([s.gold, s.wood], [3600, 60]);
    const bless = () => interactGuanlu(s, 'demon_god', id).ok;
    assert(swapBags(s));
    assert.equal(bless(), false);
    assert.deepEqual([s.gold, s.wood, s.kongming.maxHp], [3600, 60, 8500]);
    for (let step = 0; step < 60; step++) stepSimulation(s, idle, 1/60);
    assert(swapBags(s));
    if (first) assert(bless());
    for (let i = 0; i < 3; i++) assert(fortifyKongming(s).ok);
    if (!first) assert(bless());
    assert.equal(bless(), false);
    assert.equal(fortifyKongming(s).ok, false);
    assert.deepEqual([s.gold,s.wood,s.kongming.maxHp,s.kongming.armor,s.kongming.reflectPct], [0,0,first ? 30850 : 45250,52,0.5]);
  }
});
