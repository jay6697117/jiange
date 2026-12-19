import assert from 'node:assert/strict';
import * as game from '../src/engine/simulation';
import { protectionRules } from '../src/engine/protection';
import type { GameState, EnemyEntity } from '../src/engine/types';

type Route = 'hero' | 'tower';
type Policy = 'off' | 'timed' | 'reactive';
type Expense = { tick: number; wave: number; item: string; gold: number; wood: number };
const input = { up: false, down: false, left: false, right: false, mouseWorldX: 1200, mouseWorldY: 1100 };
const distance = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

function pursue(state: GameState) {
  const { hero } = state;
  if (hero.dead) return;
  const targets = state.enemies.filter(e => !e.isWild && !e.dying && (e.policy === 'stealth_assassin' || e.policy === 'ranged_kiter'));
  const raiders = targets.filter(e => e.policy === 'stealth_assassin' && e.y > 960);
  const nearest = (raiders.length ? raiders : targets).reduce<EnemyEntity | undefined>(
    (best, e) => !best || distance(hero, e) < distance(hero, best) ? e : best, undefined);
  if (nearest) game.issueMoveOrder(state, nearest.x, nearest.y);
  else game.issueMoveOrder(state, 1200, 1210, true);
}

function play(state: GameState, policy: Policy, options: { route?: Route; noSpend?: boolean; stopAtFinale?: boolean; forkTick?: number } = {}) {
  const { hero: h, kongming: k } = state;
  const { route, noSpend, stopAtFinale, forkTick } = options;
  const expenses: Expense[] = [];
  const casts = [0, 0, 0, 0];
  let gold = 0, wood = 0, towers = 0, books = 0, aegis = 0, lastPrep = 1;
  let tick = forkTick ?? 0;
  const pay = (item: string, g: number, w: number, purchase: () => boolean) => {
    if (route && (gold + g > 24000 || wood + w > 160)) return false;
    const startGold = state.gold, startWood = state.wood;
    const paid = purchase();
    assert.equal(startGold - state.gold, paid ? g : 0);
    assert.equal(startWood - state.wood, paid ? w : 0);
    if (!paid) return false;
    gold += g;
    wood += w;
    expenses.push({ tick, wave: state.wave, item, gold: g, wood: w });
    return true;
  };
  const fortify = () => pay('fortify', 600 * (k.fortifyLevel + 1), 10 * (k.fortifyLevel + 1), () => game.fortifyKongming(state).ok);
  const book = () => { if (pay('int', 950, 0, () => game.buyAttributeTome(state, 'int').ok)) books++; };
  const cast = (slot: 0 | 1 | 3) => { if (game.castHeroSkill(state, slot).ok) casts[slot]++; };
  for (; tick < 108000 && state.outcome === 'playing'; tick++) {
    if (stopAtFinale && state.wave === 18 && state.waveState === 'spawning') break;
    const phase = tick % 60;
    if (route) {
      if (tick === 120) {
        const startGold = state.gold, startWood = state.wood;
        const bonus = Math.max(80, Math.round(state.waveTimer * 25));
        assert.ok('issueOpeningOrder' in game && typeof game.issueOpeningOrder === 'function', 'Opening orders must be integrated');
        assert.ok(game.issueOpeningOrder(state, route, 1).ok);
        if (route === 'tower') {
          towers++;
          gold += 450;
          wood += 4;
          expenses.push({ tick, wave: state.wave, item: 'tower_gate_l', gold: 450, wood: 4 });
        }
        assert.equal(state.gold, startGold + bonus - gold);
        assert.equal(state.wood, startWood - wood);
      }
      if (lastPrep < state.wave && state.waveState === 'countdown') {
        lastPrep = state.wave;
        if (k.fortifyLevel < 4) fortify();
        const tower = state.towers.slice().sort((a, b) => a.level - b.level)[0];
        if (towers < 6 && pay(tower.id, 450 * tower.level, 4 * tower.level, () => game.upgradeTower(state, tower.id).ok)) towers++;
        if (books < 12) book();
      }
      if (route === 'hero' && tick >= 240 && phase === 0) pursue(state);
    }
    if (phase === 0) cast(0);
    if (phase === 10 && !noSpend && forkTick === undefined) {
      const shopping = !route && state.waveState === 'countdown';
      if (shopping) fortify();
      if (k.hp < k.maxHp * .75 && game.useConsumableItem(state, 'kongming_aegis').ok) aegis++;
      if (shopping && state.gold >= 2250) book();
    }
    if (phase === 20 && policy !== 'off' && (policy === 'timed' || k.hp < k.maxHp * .93 || h.hp < h.derived.maxHp * .55 ||
      state.enemies.some(e => !e.isWild && !e.dying && distance(e, k) < 120))) cast(1);
    if (phase === 40) cast(3);
    game.stepSimulation(state, input, 1 / 60);
    state.soundQueue.length = 0;
  }
  assert.ok(tick < 108000, 'Simulation timed out');
  if (forkTick === undefined) assert.ok(casts[0] && casts[3]);
  else assert.ok(tick > forkTick && state.outcome !== 'playing');
  if (route) assert.ok(gold <= 24000 && wood <= 160 && towers <= 6 && books <= 12 && k.fortifyLevel <= 4);
  return { seed: state.seed, route, policy, noSpend, wave: state.wave, outcome: state.outcome, tick, casts,
    gold, wood, towers, books, aegis, fortify: k.fortifyLevel, hp: k.hp, shield: k.shield, rng: state.rngState, expenses };
}

const botCount = process.argv[5] ? Number(process.argv[5]) as 1 | 2 | 3 : undefined;
if (botCount !== undefined) assert.ok([1, 2, 3].includes(botCount));
const setup = (seed: number, difficulty: 'standard' | 'hell') => game.createGameState({ seed, heroId: 'jiangwei', difficulty, bonusGift: false, botCount });
const win = (result: ReturnType<typeof play>) => Number(result.outcome === 'victory');
const log = (value: unknown) => console.log(JSON.stringify(value));
const [mode, count = '30', start] = process.argv.slice(2);
const runs = Number(count);
assert.ok(Number.isInteger(runs) && runs > 0);
const begin = Number(start ?? (mode === 'standard' ? 131 : mode === 'hell' ? 101 : 161));
assert.ok(Number.isInteger(begin) && begin > 0);
if (mode === 'standard') {
  for (const route of ['hero', 'tower'] as const) {
    let previous = 0, limited = 0, losses = 0;
    for (let seed = begin; seed < begin + runs; seed++) {
      const pair = (enabled: boolean) => {
        protectionRules.standardQilin = enabled;
        const row = play(setup(seed, 'standard'), 'reactive', { route });
        log({ enabled, ...row });
        return win(row);
      };
      const [before, after] = seed % 2 ? [pair(false), pair(true)] : [pair(true), pair(false)].reverse();
      previous += before;
      limited += after;
      if (before && !after) losses++;
    }
    console.error({ route, begin, runs, previous, limited, losses });
    if (runs === 30 && (limited < 24 || losses > 3)) process.exitCode = 1;
  }
} else if (mode === 'hell') {
  const totals = { noSpend: 0, off: 0, timed: 0, reactive: 0 };
  for (let seed = begin; seed < begin + runs; seed++) {
    const order = ['noSpend', 'off', 'timed', 'reactive'] as const;
    for (const strategy of (seed % 2 ? order : [...order].reverse())) {
      const row = play(setup(seed, 'hell'), strategy === 'noSpend' ? 'timed' : strategy, { noSpend: strategy === 'noSpend' });
      log(row);
      totals[strategy] += win(row);
    }
  }
  console.error({ begin, runs, ...totals });
  if (runs === 30) {
    assert.ok(totals.noSpend <= 3 && totals.reactive >= 15 && totals.reactive >= totals.timed + 3);
  }
} else if (mode === 'fork') {
  const totals = { off: 0, timed: 0, reactive: 0 };
  let skipped = 0;
  for (let seed = begin; seed < begin + runs + skipped; seed++) {
    const base = setup(seed, 'hell');
    const prefix = play(base, 'timed', { stopAtFinale: true });
    if (base.outcome === 'defeat') {
      log({ prefix });
      assert.ok(++skipped <= runs * 4, 'Too few runs reached the final wave');
      continue;
    }
    assert.equal(base.wave, 18);
    assert.equal(base.waveState, 'spawning');
    assert.ok(base.spawnQueue.length > 0);
    const branches = [];
    for (const policy of ['off', 'timed', 'reactive'] as const) {
      const state = structuredClone(base);
      assert.deepEqual(state, base);
      const result = play(state, policy, { forkTick: prefix.tick });
      assert.equal(result.gold + result.wood + result.aegis, 0);
      branches.push(result);
      totals[policy] += win(result);
    }
    log({ prefix, guard: base.kongming.qilinGuard, skillCooldowns: base.hero.skillCooldowns, branches });
  }
  console.error({ begin, runs, skipped, ...totals });
  if (runs === 30) assert.ok(totals.reactive > totals.timed && totals.timed > totals.off);
} else throw new Error('Use node --import tsx scripts/jiangwei.ts standard|hell|fork [count] [firstSeed]');
